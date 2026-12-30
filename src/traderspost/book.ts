// The orders and positions of the account that is shown: read once over REST, and changed by the stream from then on.
import type {
    Order,
    OrderModified,
    Position,
    PositionChange,
} from '@traderspost/sdk'
import { type Account, type Instrument, idOf } from './accounts.ts'
import { Balance } from './balance.ts'
import { traderspost } from './client.ts'
import type { Link, LiveStream } from './live.ts'
import {
    isWorking,
    keyOfPosition,
    orderTime,
    sized,
    withLegs,
} from './orders.ts'

/** A broker sends the fills of one order close together: they are looked up at once. */
const LOOKUP_MS = 400

/** What is known of a position: the stream says less of one than a read. */
export type HeldPosition = Pick<
    Position,
    'symbol' | 'assetClass' | 'side' | 'quantity' | 'averageEntryPrice'
> &
    Partial<Position>

const isSameSize = (one: HeldPosition, other: HeldPosition) =>
    one.quantity === other.quantity && one.side === other.side
const known = (position: HeldPosition): Partial<Position> =>
    Object.fromEntries(
        Object.entries(position).filter(([, value]) => value !== null),
    )

export class AccountBook {
    account!: Account
    ticker!: Instrument
    orders = new Map<string, Order>()
    positions = new Map<string, HeldPosition>()
    prices = new Map<string, number>()
    /** Of the read. */
    read: 'loading' | 'ready' | 'failed' = 'loading'
    error: unknown = null
    /** How changes arrive. `unsupported` is a broker that does not tell of them. */
    link: Link | 'unsupported' = 'connecting'
    balance: Balance
    #stream: LiveStream
    #stop = () => {}
    /** Whether the stream was away since the last read. */
    #hasGap = false
    #asked = 0
    #lookup: ReturnType<typeof setTimeout> | undefined
    #listeners = new Set<() => void>()
    /** What the stream changed while a read was on its way, which is newer than what the read brings. */
    #touched = new Set<string>()

    constructor(stream: LiveStream) {
        this.#stream = stream
        this.balance = new Balance(this, () => this.changed())
    }

    #listen(): void {
        this.#stop()
        this.#stop = () => {}
        const { id } = this.account
        if (id === undefined || !this.#stream.trading.has(id)) {
            this.link = 'unsupported'

            return
        }
        this.#stop = this.#stream.trades(id, {
            link: link => {
                this.link = link
                this.#hasGap ||= link === 'lost' || link === 'elsewhere'
                this.changed()
                if (this.#hasGap && link === 'live') {
                    this.#hasGap = false
                    this.load()
                }
            },
            orders: all => this.keepOrders(all),
            positions: all =>
                this.balance.keep(() => this.keepPositions(all), true),
            order: order => {
                this.keepOrders([order])
                this.balance.loadSoon()
            },
            position: change => {
                this.balance.keep(() => this.changePosition(change), true)
                this.balance.loadSoon()
            },
            missed: () => this.load(),
        })
    }

    onChange(listener: () => void): void {
        this.#listeners.add(listener)
    }

    changed(): void {
        for (const listener of this.#listeners) {
            listener()
        }
    }

    follow(account: Account, ticker: Instrument): void {
        const isSameAccount = this.account === account
        const isSameTicker =
            this.ticker?.symbol === ticker.symbol &&
            this.ticker.assetClass === ticker.assetClass
        this.account = account
        this.ticker = ticker
        if (!isSameAccount) {
            this.#asked++
            clearTimeout(this.#lookup)
            this.orders.clear()
            this.positions.clear()
            this.prices.clear()
            this.balance.clear()
            this.link = 'connecting'
            this.#hasGap = false
            this.#listen()
            this.load()
        } else if (!isSameTicker) {
            this.loadSymbol()
            this.changed()
        }
    }

    get hasAccount(): boolean {
        return this.account?.id !== undefined
    }

    /** The position an order gets out of: one that is held, or that of the entry it waits for. Null when it is no exit. */
    exitedBy(order: Order): HeldPosition | null {
        if (order.notional !== null) {
            return null
        }
        const side = order.side === 'buy' ? 'short' : 'long'
        const quantity = String(
            Number(order.quantity) - Number(order.filledQuantity),
        )
        const held = this.positions.get(keyOfPosition(order))
        // An order for more than is held turns the position around.
        if (held?.side === side && Number(quantity) <= Number(held.quantity)) {
            return { ...held, quantity }
        }
        const entry = this.orders.get(order.parentOrderId ?? '')

        return entry === undefined || entry.side === order.side
            ? null
            : {
                  symbol: order.symbol,
                  assetClass: order.assetClass,
                  side,
                  quantity,
                  averageEntryPrice:
                      entry.averageFillPrice ??
                      entry.limitPrice ??
                      entry.stopPrice,
                  pointValue: null,
              }
    }

    /** The working orders that get out of a position that is held. */
    exitsOf(position: HeldPosition): Order[] {
        const key = keyOfPosition(position)

        return this.working.filter(
            order =>
                keyOfPosition(order) === key &&
                order.side === (position.side === 'long' ? 'sell' : 'buy') &&
                !this.isForAnother(order),
        )
    }

    /** An exit that waits for an entry of its own to fill. */
    isForAnother(order: Order): boolean {
        const entry = this.orders.get(order.parentOrderId ?? '')

        return entry !== undefined && isWorking(entry)
    }

    get working(): Order[] {
        return this.newestFirst(isWorking)
    }

    get past(): Order[] {
        return this.newestFirst(order => !isWorking(order))
    }

    newestFirst(wanted: (order: Order) => boolean): Order[] {
        return [...this.orders.values()]
            .filter(order => order.status !== 'draft' && wanted(order))
            .sort((a, b) => orderTime(b) - orderTime(a))
    }

    /** The orders in the charted symbol, which can be older than the newest ones of the account. */
    async #ordersInSymbol(id: string): Promise<Order[]> {
        const { symbol, assetClass } = this.ticker
        if (assetClass === 'index') {
            return []
        }
        const { data } = await traderspost.orders.list({
            id,
            status: 'all',
            symbols: symbol,
            assetClasses: assetClass,
            limit: 100,
        })

        return data
    }

    async load(): Promise<void> {
        const { id } = this.account
        if (id === undefined) {
            this.read = 'ready'
            this.changed()

            return
        }
        const mine = ++this.#asked
        this.read = this.orders.size + this.positions.size ? 'ready' : 'loading'
        this.#touched.clear()
        this.changed()
        try {
            const [positions, open, all, charted] = await Promise.all([
                traderspost.positions.list({ id, limit: 100 }),
                traderspost.orders.list({ id, status: 'open', limit: 100 }),
                // Not `closed`: some brokers then leave out what is older than a day.
                traderspost.orders.list({ id, status: 'all', limit: 100 }),
                this.#ordersInSymbol(id),
            ])
            if (mine !== this.#asked) {
                return
            }
            // The stream says less of a position than the read does.
            for (const position of positions.data.map(sized)) {
                const key = keyOfPosition(position)
                const now = this.positions.get(key)
                if (
                    now !== undefined &&
                    this.#touched.has(key) &&
                    isSameSize(now, position)
                ) {
                    this.positions.set(key, { ...position, ...known(now) })
                }
            }
            this.balance.keep(() =>
                this.replace(
                    this.positions,
                    positions.data.map(p => [
                        keyOfPosition(p),
                        sized(p) as HeldPosition,
                    ]),
                ),
            )
            this.replace(
                this.orders,
                [...all.data, ...charted, ...open.data]
                    .flatMap(withLegs)
                    .flatMap(order =>
                        order.id === null ? [] : [[order.id, order]],
                    ),
            )
            this.read = 'ready'
            this.error = null
            this.balance.load(true)
        } catch (error) {
            if (mine !== this.#asked) {
                return
            }
            // What was read before may no longer be so.
            this.orders.clear()
            this.positions.clear()
            this.read = 'failed'
            this.error = error
        }
        this.changed()
    }

    replace<T>(kept: Map<string, T>, entries: [string, T][]): void {
        const read = new Map(entries)
        for (const key of kept.keys()) {
            if (!read.has(key) && !this.#touched.has(key)) {
                kept.delete(key)
            }
        }
        for (const [key, value] of read) {
            if (!this.#touched.has(key)) {
                kept.set(key, value)
            }
        }
    }

    /** The older orders in the charted symbol, for its fills. */
    async loadSymbol(): Promise<void> {
        const { account } = this
        if (account.id === undefined) {
            return
        }
        try {
            const orders = await this.#ordersInSymbol(account.id)
            if (account === this.account) {
                for (const order of orders.flatMap(withLegs)) {
                    if (order.id !== null && !this.orders.has(order.id)) {
                        this.orders.set(order.id, order)
                    }
                }
                this.changed()
            }
        } catch (error) {
            console.error(error)
        }
    }

    keepOrders(rows: Order[]): void {
        for (const order of rows.flatMap(withLegs)) {
            if (order.id !== null) {
                this.orders.set(order.id, order)
                this.#touched.add(order.id)
            }
        }
        this.changed()
    }

    /** An order as it was sent, unless the stream already told more of it. */
    sent(order: Order): void {
        for (const one of withLegs(order)) {
            if (one.id !== null && !this.orders.has(one.id)) {
                this.orders.set(one.id, one)
            }
        }
        this.changed()
    }

    /** An order after a change that was sent. `before` is the order it was asked for. */
    modified(
        before: Order,
        { previousOrderId: previous, orderId: id, order }: OrderModified,
    ): void {
        const now = this.orders.get(previous)
        if (id !== previous) {
            // The broker works a new order in its place.
            if (now === before) {
                this.orders.delete(previous)
            }
            this.sent({ ...before, ...order, id, legs: [] })
        } else if (now === before) {
            // Not when the stream already told more of it.
            this.orders.set(id, {
                ...before,
                quantity: order.quantity,
                limitPrice: order.limitPrice,
                stopPrice: order.stopPrice,
                trailPrice: order.trailPrice,
                trailPercent: order.trailPercent,
                timeInForce: order.timeInForce,
            })
            this.changed()
        }
    }

    keepPositions(rows: Position[]): void {
        const read = new Map(rows.map(p => [keyOfPosition(p), sized(p)]))
        for (const key of this.positions.keys()) {
            if (!read.has(key)) {
                this.positions.delete(key)
                this.#touched.add(key)
            }
        }
        for (const [key, position] of read) {
            const before = this.positions.get(key)
            this.positions.set(
                key,
                // The stream leaves out what a broker prices with a quote.
                before !== undefined && isSameSize(before, position)
                    ? { ...before, ...known(position) }
                    : position,
            )
            // One the stream says less of is left to the read.
            if (position.averageEntryPrice !== null) {
                this.#touched.add(key)
            }
        }
        this.changed()
    }

    changePosition(change: PositionChange): void {
        const key = keyOfPosition(change)
        this.#touched.add(key)
        if (change.closed) {
            this.positions.delete(key)
            this.changed()

            return
        }
        const before = this.positions.get(key)
        const position: HeldPosition = {
            ...before,
            ...(sized(change) as unknown as HeldPosition),
            averageEntryPrice:
                change.averageEntryPrice ?? before?.averageEntryPrice ?? null,
            unrealizedPl: null,
        }
        this.positions.set(key, position)
        this.changed()
        if (
            (change.averageEntryPrice ?? null) === null ||
            (before?.pointValue ?? null) === null
        ) {
            this.lookUpPositions()
        }
    }

    /** The stream told that a position changed and not all of it: read once what it is now. */
    lookUpPositions(): void {
        clearTimeout(this.#lookup)
        const { account } = this
        this.#lookup = setTimeout(async () => {
            const told = new Map(this.positions)
            try {
                const { data } = await traderspost.positions.list({
                    id: idOf(account),
                    limit: 100,
                })
                if (account !== this.account) {
                    return
                }
                for (const position of data.map(sized)) {
                    const key = keyOfPosition(position)
                    // Not one that changed again meanwhile.
                    if (
                        told.has(key) &&
                        told.get(key) === this.positions.get(key)
                    ) {
                        this.positions.set(key, position)
                    }
                }
                this.changed()
            } catch (error) {
                console.error(error)
            }
        }, LOOKUP_MS)
    }

    priced(symbol: string, price: number): void {
        if (this.prices.get(symbol) !== price) {
            this.prices.set(symbol, price)
            this.changed()
        }
    }

    priceOf(position: HeldPosition): number | null {
        return (
            this.prices.get(position.symbol) ??
            (position.currentPrice == null
                ? null
                : Number(position.currentPrice))
        )
    }

    /** The open profit at the live price, or what the broker said when that cannot be worked out here. */
    profitOf(position: HeldPosition): number | null {
        return (
            this.profitAt(position, this.prices.get(position.symbol)) ??
            (position.unrealizedPl == null
                ? null
                : Number(position.unrealizedPl))
        )
    }

    /** What a position makes at a price, or null when that cannot be told. */
    profitAt(position: HeldPosition, price: number | undefined): number | null {
        const isConverted =
            position.assetClass === 'forex' &&
            !position.symbol.endsWith(position.valueCurrency ?? '?')
        if (
            price === undefined ||
            position.averageEntryPrice == null ||
            position.pointValue == null ||
            isConverted
        ) {
            return null
        }

        return (
            (price - Number(position.averageEntryPrice)) *
            Number(position.quantity) *
            Number(position.pointValue) *
            (position.side === 'short' ? -1 : 1)
        )
    }
}
