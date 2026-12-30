// What an account is worth. No stream carries balances: they are read once, move with the live prices of the open positions, and are read
// again after the stream told of a fill, a close or another change of an order. Nothing is read on a timer.

import type { BrokerAccount } from '@traderspost/sdk'
import { idOf } from './accounts.ts'
import type { AccountBook, HeldPosition } from './book.ts'
import { traderspost } from './client.ts'
import { hasCode } from './errors.ts'

type Timer = ReturnType<typeof setTimeout>

/** What the account is worth now. What the broker does not report is null. */
export interface Worth {
    value: number
    day: number | null
    dayPercent: number | null
    open: number | null
    cash: number | null
    buyingPower: number | null
}

/** A broker needs a moment to book a fill, and some need longer than others. */
const READ_AFTER_MS = [2_000, 10_000]

export class Balance {
    state: 'loading' | 'ready' | 'unreported' | 'failed' = 'loading'
    /** What the broker said last. */
    told: BrokerAccount | null = null
    /** Whether the equity the broker tells has the open profit in it. */
    isWhole = true
    /** The price each position had when the balance was read, by its key. */
    marks = new Map<string, number>()
    /** What positions made that changed or closed since the balance was read. */
    settled = 0
    asked = 0
    timers: Timer[] = []
    book: AccountBook
    onChange: () => void

    /** `onChange` is called after every read. */
    constructor(book: AccountBook, onChange: () => void) {
        this.book = book
        this.onChange = onChange
    }

    /** Another account, of which nothing is known yet. */
    clear(): void {
        this.asked++
        this.timers.forEach(clearTimeout)
        this.state = 'loading'
        this.told = null
        this.marks.clear()
        this.settled = 0
    }

    /** `isFresh` says that the positions were read just now too: the prices the broker gave with them are those of the balance. */
    async load(isFresh = false): Promise<void> {
        this.timers.forEach(clearTimeout)
        const mine = ++this.asked
        const { account } = this.book
        try {
            const [told, can] = await Promise.all([
                traderspost.connectionAccounts.getBrokerAccount({
                    id: idOf(account),
                }),
                traderspost.brokers.getCapabilities({ id: account.brokerId }),
            ])
            if (mine !== this.asked) {
                return
            }
            this.told = told
            this.isWhole = can.equityIncludesOpenPl
            this.settled = 0
            this.marks.clear()
            for (const [key, position] of this.book.positions) {
                this.mark(
                    key,
                    isFresh && position.currentPrice != null
                        ? Number(position.currentPrice)
                        : this.book.priceOf(position),
                )
            }
            this.state = 'ready'
        } catch (error) {
            if (mine !== this.asked) {
                return
            }
            if (hasCode(error, 'broker_account_not_reported')) {
                this.state = 'unreported'
            } else {
                console.error(error)
                // The last balance stays, and says that it is old.
                this.state = 'failed'
            }
        }
        this.onChange()
    }

    mark(key: string, price: number | null): void {
        if (price === null) {
            this.marks.delete(key)
        } else {
            this.marks.set(key, price)
        }
    }

    /** Reads it again soon: once when most brokers have booked the change, and once for the slow ones. */
    loadSoon(): void {
        if (this.state === 'unreported') {
            return
        }
        this.timers.forEach(clearTimeout)
        const { account } = this.book
        const later: Timer[] = READ_AFTER_MS.map(wait =>
            setTimeout(() => {
                if (account === this.book.account) {
                    // Only its own timer is over.
                    const rest = this.timers.filter(timer => timer !== later[0])
                    this.timers = []
                    this.load()
                    this.timers = rest
                }
            }, wait),
        )
        this.timers = later
    }

    /** What a position adds to the equity the broker told. Nothing when that cannot be worked out: the next read has it. */
    movedBy([key, position]: [string, HeldPosition]): number {
        if ((position.valueCurrency ?? 'USD') !== 'USD') {
            return 0
        }
        if (!this.isWhole) {
            return this.book.profitOf(position) ?? 0
        }
        const price = this.book.priceOf(position)
        if (price === null || position.pointValue == null) {
            return 0
        }
        if (!this.marks.has(key)) {
            this.marks.set(key, price)
        }

        return (
            (price - (this.marks.get(key) ?? price)) *
            Number(position.quantity) *
            Number(position.pointValue) *
            (position.side === 'short' ? -1 : 1)
        )
    }

    get moved(): number {
        return [...this.book.positions].reduce(
            (sum, entry) => sum + this.movedBy(entry),
            0,
        )
    }

    /** Runs a change of the positions: what a closed one made stays in the balance, and a new one starts from its price now. `isTold` draws it after. */
    keep(change: () => void, isTold = false): void {
        const before = this.moved
        const old = new Map(this.book.positions)
        change()
        for (const key of new Set([
            ...old.keys(),
            ...this.book.positions.keys(),
        ])) {
            const was = old.get(key)
            const now = this.book.positions.get(key)
            if (was?.quantity !== now?.quantity || was?.side !== now?.side) {
                this.mark(
                    key,
                    now === undefined ? null : this.book.priceOf(now),
                )
            }
        }
        this.settled += before - this.moved
        if (isTold) {
            this.onChange()
        }
    }

    /** Null before the first read. */
    get now(): Worth | null {
        const { told, book } = this
        if (told === null) {
            return null
        }
        const numberOf = (value: string | null | undefined) =>
            value == null ? null : Number(value)
        const value = Number(told.equity) + this.settled + this.moved
        const before = numberOf(told.previousEquity)
        const profits = [...book.positions.values()].map(p => book.profitOf(p))

        return {
            value,
            day: before === null ? null : value - before,
            dayPercent:
                before !== null && before > 0
                    ? (100 * (value - before)) / before
                    : null,
            open: profits.includes(null)
                ? numberOf(told.unrealizedPl)
                : profits.reduce<number>(
                      (sum, profit) => sum + (profit ?? 0),
                      0,
                  ),
            cash: numberOf(told.cash),
            buyingPower: numberOf(told.buyingPower?.stock),
        }
    }
}
