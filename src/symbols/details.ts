// All there is to know of one symbol: what it is, its prices as they move, and its last year.
import type { Quote, Ticker } from '@traderspost/sdk'
import { marketNow } from '../chart/market-hours.ts'
import { changeOf } from '../chart/quote.ts'
import {
    type Account,
    type Instrument,
    isSameInstrument,
    OWN_CLASSES,
} from '../traderspost/accounts.ts'
import { barOf, barsOf, type ChartBar } from '../traderspost/bars.ts'
import type { LiveStream } from '../traderspost/live.ts'
import { priceIn } from '../traderspost/quotes.ts'
import { Store } from '../traderspost/store.ts'
import { optionOf } from './search.ts'
import { listedAs } from './ticker.ts'

const YEAR_MS = 365 * 86_400_000
/** One for each day of a year and the day before it, for a market that never closes. */
const DAYS = 367

type Charted = { account: Account; ticker: Instrument }

/** The lowest and the highest price of some days, with the price now. */
export function rangeOf(
    days: ChartBar[],
    price: number | null,
): { low: number; high: number } | null {
    const prices = days.flatMap(({ low, high }) => [low, high])
    if (prices.length === 0) {
        return null
    }
    if (price !== null) {
        prices.push(price)
    }

    return { low: Math.min(...prices), high: Math.max(...prices) }
}

export class SymbolDetails extends Store {
    readonly symbol: string
    readonly assetClass: Instrument['assetClass']
    readonly account: Account
    /** Whether its chart is the one on the page. */
    readonly isCharted: boolean
    /** What the page calls it already. */
    readonly about: string
    /** Null until it is read, and for what TradersPost does not list, as an option. */
    ticker: Ticker | null = null
    /** Each day of the last year, the newest last. */
    days: ChartBar[] = []
    /** Where the days are from. */
    source = ''
    #isReading = true
    #isNaming = true
    quote: Partial<Quote> = {}
    #quotedAt: number | undefined
    #stream: LiveStream

    constructor(
        stream: LiveStream,
        { account, ticker }: Charted,
        { symbol, assetClass }: Pick<Instrument, 'symbol' | 'assetClass'>,
    ) {
        super()
        this.#stream = stream
        this.account = account
        this.symbol = symbol
        this.assetClass = assetClass
        this.isCharted = isSameInstrument(ticker, { symbol, assetClass })
        this.about = this.isCharted ? ticker.about : ''
    }

    /** Reads it, and gives how to stop its prices. */
    open(): () => void {
        this.#readTicker()
        this.#readDays()

        return this.#stream.quotes(this.account.id, [this.symbol], quote => {
            // A quote can leave out what did not change.
            const news = Object.entries(quote).filter(
                ([, value]) => value !== null,
            )
            this.quote = { ...this.quote, ...Object.fromEntries(news) }
            this.#quotedAt = quote.quotedAt?.getTime() ?? Date.now()
            this.changed()
        })
    }

    /** Whether some of it is still on its way. */
    get isLoading(): boolean {
        return this.#isNaming || this.#isReading
    }

    /** An option has no candles, and so no days. */
    get hasDays(): boolean {
        return !['option', 'index_options'].includes(this.assetClass)
    }

    /** The price now, or the newest close while there is no quote. */
    get price(): number | null {
        const { last = null, mark = null, bid = null, ask = null } = this.quote

        return (
            priceIn({ last, mark, bid, ask }) ?? this.days.at(-1)?.close ?? null
        )
    }

    get change(): ReturnType<typeof changeOf> | null {
        return this.price === null
            ? null
            : changeOf(
                  this.price,
                  // A quote of the night is still about the day before.
                  this.market === 'closed' ? undefined : this.#quotedAt,
                  this.days,
              )
    }

    /** Whether its market trades now. */
    get market(): ReturnType<typeof marketNow> {
        const newest = this.days.at(-1)

        return marketNow(
            this.assetClass,
            newest && new Date(newest.time).toISOString().slice(0, 10),
        )
    }

    /** What an exchange lists it as. A contract of a future is listed by its root too. */
    get expires(): string | null {
        const { ticker, symbol } = this
        const contract = [ticker?.currentContract, ticker?.nextContract].find(
            one => one?.name === symbol,
        )

        return (
            contract?.expirationDate ??
            ticker?.expirationDate ??
            optionOf(symbol)?.expires ??
            null
        )
    }

    async #readTicker(): Promise<void> {
        try {
            this.ticker = await listedAs(this)
        } catch (error) {
            console.error(error)
        }
        this.#isNaming = false
        this.changed()
    }

    /** From the account's broker, or from TradersPost when that has none. */
    async #readDays(): Promise<void> {
        const { symbol, assetClass } = this
        if (!this.hasDays) {
            this.#isReading = false
            this.changed()

            return
        }
        const [first, ...others] = this.account.feeds
        // As for the chart, TradersPost takes the place of a broker only with what it has.
        const feeds = OWN_CLASSES.includes(assetClass)
            ? [first, ...others]
            : [first]
        for (const feed of feeds) {
            try {
                const { data } = await barsOf(feed, {
                    symbol,
                    assetClass,
                    timeframe: '1d',
                    session: 'regular',
                    limit: DAYS,
                })
                const from = Date.now() - YEAR_MS
                this.days = data.map(barOf).filter(({ time }) => time >= from)
                this.source = feed.label
                break
            } catch (error) {
                console.warn(error)
            }
        }
        this.#isReading = false
        this.changed()
    }
}
