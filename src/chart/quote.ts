import type { Account, Feed, Instrument } from '../traderspost/accounts.ts'
import { barOf, barsOf, type ChartBar } from '../traderspost/bars.ts'
import { traderspost } from '../traderspost/client.ts'
import { Store } from '../traderspost/store.ts'

const DAY = 86_400_000

/** As many decimals as the price has, for its change too. */
const priceText = (amount: number, price = amount): string =>
    amount.toLocaleString(undefined, {
        minimumFractionDigits: 2,
        maximumFractionDigits: price < 10 ? 5 : 2,
    })

/** What is known of the charted symbol: its price, the change since the close before, and how its prices go. */
export class Quote extends Store {
    /** The newest day with trades, to know a holiday by. */
    lastDay: string | undefined
    /** The broker sends the prices late, as one does without the exchange's realtime data. */
    isDelayed = false
    /** The step of its prices, when the broker says. */
    minMove: string | undefined
    /** What a move of 1 is worth for one unit, when the broker says. */
    pointValue: string | undefined
    #asked = 0
    #closes: ChartBar[] | null = null
    #last: { price: number; at: number } | null = null

    async load(
        account: Account,
        feed: Feed,
        ticker: Instrument,
    ): Promise<void> {
        const mine = ++this.#asked
        this.#closes = null
        this.#last = null
        this.lastDay = undefined
        this.isDelayed = false
        this.minMove = undefined
        this.pointValue = undefined
        this.changed()
        this.#ask(account, feed, ticker, mine)
        try {
            const { data } = await barsOf(feed, {
                symbol: ticker.symbol,
                assetClass: ticker.assetClass,
                timeframe: '1d',
                session: 'regular',
                limit: 2,
            })
            if (mine === this.#asked && data.length > 0) {
                this.#closes = data.map(barOf)
                this.lastDay = data.at(-1)?.time.toISOString().slice(0, 10)
                this.changed()
            }
        } catch {
            // The chart says what is wrong.
        }
    }

    /** The bars do not say that they are late, the broker's quote does. */
    async #ask(
        { id }: Account,
        feed: Feed,
        { symbol, assetClass }: Instrument,
        mine: number,
    ): Promise<void> {
        if (id === undefined || assetClass === 'index') {
            return
        }
        try {
            const quote = await traderspost.quotes.get({
                id,
                symbol,
                assetClass,
            })
            if (mine === this.#asked) {
                this.isDelayed =
                    feed.account !== undefined && quote.status === 'delayed'
                this.minMove = quote.minMove ?? undefined
                this.pointValue = quote.pointValue ?? undefined
                this.changed()
            }
        } catch (error) {
            console.error(error)
        }
    }

    traded(bar: ChartBar): void {
        this.#last = { price: bar.close, at: Date.now() }
        this.changed()
    }

    /** The price now, or null. */
    get price(): number | null {
        return this.#last?.price ?? this.#closes?.at(-1)?.close ?? null
    }

    /** As the page shows it, or null while there is no close to compare the price with. */
    get text(): { price: string; change: string; way: string } | null {
        const today = this.#closes?.at(-1)
        if (today === undefined) {
            return null
        }
        const price = this.#last?.price ?? today.close
        // Before the market opens the newest day is the one before.
        const isNextDay =
            this.#last !== null && this.#last.at - today.time >= DAY
        const before = isNextDay ? today : this.#closes?.at(-2)
        if (before === undefined) {
            return { price: priceText(price), change: '', way: '' }
        }
        const change = price - before.close
        const sign = change < 0 ? '−' : '+'
        const percent = Math.abs((change / before.close) * 100).toFixed(2)

        return {
            price: priceText(price),
            change: `${sign}${priceText(Math.abs(change), price)} (${sign}${percent}%)`,
            way: change > 0 ? 'up' : change < 0 ? 'down' : '',
        }
    }
}
