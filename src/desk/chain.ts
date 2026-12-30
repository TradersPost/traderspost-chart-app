// The option chain of a stock or an index: its expirations, the strikes of one of them, and their prices as they move.
import type {
    OptionExpiration,
    OptionStrike,
    OptionType,
    Quote,
} from '@traderspost/sdk'
import { amountText } from '../format.ts'
import { type Account, type Instrument, idOf } from '../traderspost/accounts.ts'
import { traderspost } from '../traderspost/client.ts'
import { messageOf } from '../traderspost/errors.ts'
import type { LiveStream } from '../traderspost/live.ts'
import { Store } from '../traderspost/store.ts'

/** Strikes nearest the price: the first look is one read of quotes, as the API quotes 25 symbols at once. */
const FEW = 12
const MANY = 36
const QUOTES_AT_ONCE = 25

/** The contracts at one strike. */
export interface StrikeRow {
    /** Its price, with the root when there are contracts of several. */
    name: string
    strike: number
    call: OptionStrike
    put: OptionStrike | undefined
}

/** The puts beside the calls of the same strike and root. */
export function strikeRows(
    calls: OptionStrike[],
    puts: OptionStrike[],
): StrikeRow[] {
    const hasRoots = new Set(calls.map(({ root }) => root)).size > 1
    const keyOf = ({ root, price }: OptionStrike) => `${root} ${price}`
    const putOf = new Map(puts.map(put => [keyOf(put), put]))

    return calls.map(call => ({
        name: `${amountText(call.price)}${hasRoots ? ` ${call.root}` : ''}`,
        strike: Number(call.price),
        call,
        put: putOf.get(keyOf(call)),
    }))
}

/** The prices of the contracts. They move all the time, so what shows them can wait a moment and the rest of the chain does not. */
class ContractPrices extends Store {
    #of = new Map<string, Pick<Quote, 'bid' | 'ask'>>()

    /** The price of a contract, or null while it is not known. */
    of({ symbol }: OptionStrike, kind: 'bid' | 'ask'): string | null {
        return this.#of.get(symbol ?? '')?.[kind] ?? null
    }

    quoted(quotes: Quote[]): void {
        for (const { symbol, bid, ask } of quotes) {
            const before = this.#of.get(symbol)
            this.#of.set(symbol, {
                bid: bid ?? before?.bid ?? null,
                ask: ask ?? before?.ask ?? null,
            })
        }
        this.changed()
    }

    clear(): void {
        this.#of.clear()
        this.changed()
    }
}

export class OptionChain extends Store {
    account: Account
    ticker: Instrument
    dates: OptionExpiration[] = []
    /** The expiration that is shown. */
    date = ''
    rows: StrikeRow[] = []
    /** Said while there are no rows. */
    note = 'Loading'
    /** The rows of another date are on their way: nothing of these can be picked. */
    isBusy = false
    hasMore = false
    readonly prices = new ContractPrices()
    #stream: LiveStream
    #asked = 0
    #stop = () => {}

    constructor(stream: LiveStream, account: Account, ticker: Instrument) {
        super()
        this.#stream = stream
        this.account = account
        this.ticker = ticker
    }

    /** Reads the chain, and gives how to stop its prices. */
    open(): () => void {
        this.#read()

        return () => {
            this.#asked++
            this.#stop()
        }
    }

    choose(date: string): void {
        this.date = date
        this.#load(FEW)
    }

    showMore(): void {
        this.#load(MANY)
    }

    async #read(): Promise<void> {
        const mine = ++this.#asked
        try {
            const { data } = await traderspost.options.listExpirations({
                id: idOf(this.account),
                symbol: this.ticker.symbol,
            })
            if (mine !== this.#asked) {
                return
            }
            const [first] = data
            if (first === undefined) {
                this.#say(`There are no options on ${this.ticker.symbol}.`)

                return
            }
            this.dates = data
            this.choose(first.expirationDate)
        } catch (error) {
            if (mine === this.#asked) {
                this.#say(messageOf(error))
            }
        }
    }

    #say(note: string): void {
        this.#stop()
        this.rows = []
        this.hasMore = false
        this.isBusy = false
        this.note = note
        this.changed()
    }

    #strikes(optionType: OptionType, strikeCount: number) {
        return traderspost.options.listStrikes({
            id: idOf(this.account),
            symbol: this.ticker.symbol,
            expirationDate: this.date,
            optionType,
            strikeCount,
        })
    }

    async #load(count: number): Promise<void> {
        const mine = ++this.#asked
        // What is there stays until the next is.
        this.isBusy = true
        this.hasMore = false
        this.note = 'Loading'
        this.changed()
        try {
            const [calls, puts] = await Promise.all([
                this.#strikes('call', count),
                this.#strikes('put', count),
            ])
            if (mine !== this.#asked) {
                return
            }
            this.#stop()
            this.prices.clear()
            this.rows = strikeRows(calls.data, puts.data)
            this.isBusy = false
            this.hasMore = count !== MANY && calls.truncated
            this.changed()
            const symbols = this.rows
                .flatMap(({ call, put }) => [call.symbol, put?.symbol])
                .filter(symbol => symbol != null)
            this.#stop = this.#stream.quotes(this.account.id, symbols, quote =>
                this.prices.quoted([quote]),
            )
            await this.#quote(symbols, mine)
        } catch (error) {
            if (mine === this.#asked) {
                this.#say(messageOf(error))
            }
        }
    }

    /** The quotes now: the stream only tells of the next change. */
    async #quote(symbols: string[], mine: number): Promise<void> {
        for (let i = 0; i < symbols.length; i += QUOTES_AT_ONCE) {
            try {
                const { data } = await traderspost.quotes.list({
                    id: idOf(this.account),
                    symbols: symbols.slice(i, i + QUOTES_AT_ONCE).join(),
                })
                if (mine !== this.#asked) {
                    return
                }
                this.prices.quoted(data)
            } catch (error) {
                // A contract can be picked without its price.
                console.error(error)

                return
            }
        }
    }
}
