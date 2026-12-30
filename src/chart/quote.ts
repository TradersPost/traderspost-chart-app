import { byId } from '../dom.ts'
import type { Feed, Instrument } from '../traderspost/accounts.ts'
import { barOf, barsOf, type ChartBar } from '../traderspost/bars.ts'
import { traderspost } from '../traderspost/client.ts'
import { market } from './market.ts'
import { status } from './status.ts'

const DAY = 86_400_000

/** As many decimals as the price has, for its change too. */
const priceText = (amount: number, price = amount): string =>
    amount.toLocaleString(undefined, {
        minimumFractionDigits: 2,
        maximumFractionDigits: price < 10 ? 5 : 2,
    })

/** The price of the symbol and its change since the close before. */
export class Quote {
    asked = 0
    closes: ChartBar[] | null = null
    last: { price: number; at: number } | null = null
    onTold: () => void

    /** `onTold` is called when more is known of the symbol than its bars tell. */
    constructor(onTold: () => void) {
        this.onTold = onTold
    }

    async load(feed: Feed, ticker: Instrument): Promise<void> {
        const mine = ++this.asked
        this.closes = null
        this.last = null
        this.checkDelay(feed, ticker, mine)
        market.lastDay = undefined
        byId('quote').hidden = true
        try {
            const { data } = await barsOf(feed, {
                symbol: ticker.symbol,
                assetClass: ticker.assetClass,
                timeframe: '1d',
                session: 'regular',
                limit: 2,
            })
            if (mine === this.asked && data.length > 0) {
                this.closes = data.map(barOf)
                market.lastDay = data.at(-1)?.time.toISOString().slice(0, 10)
                status.draw()
                this.draw()
                this.onTold()
            }
        } catch {
            // The chart says what is wrong.
        }
    }

    /** The bars do not say that they are late, the broker's quote does. */
    async checkDelay(
        feed: Feed,
        { symbol, assetClass }: Instrument,
        mine: number,
    ): Promise<void> {
        status.isDelayed = false
        market.minMove = undefined
        market.pointValue = undefined
        const { id } = market.account
        if (id === undefined || assetClass === 'index') {
            return
        }
        try {
            const quote = await traderspost.quotes.get({
                id,
                symbol,
                assetClass,
            })
            if (mine === this.asked) {
                status.isDelayed =
                    feed.account !== undefined && quote.status === 'delayed'
                market.minMove = quote.minMove ?? undefined
                market.pointValue = quote.pointValue ?? undefined
                status.draw()
                this.onTold()
            }
        } catch (error) {
            console.error(error)
        }
    }

    /** The price now, or null. */
    get price(): number | null {
        return this.last?.price ?? this.closes?.at(-1)?.close ?? null
    }

    traded(bar: ChartBar): void {
        this.last = { price: bar.close, at: Date.now() }
        this.draw()
    }

    draw(): void {
        const today = this.closes?.at(-1)
        if (today === undefined) {
            return
        }
        const price = this.last?.price ?? today.close
        // Before the market opens the newest day is the one before.
        const isNextDay = this.last !== null && this.last.at - today.time >= DAY
        const before = isNextDay ? today : this.closes?.at(-2)
        byId('price').textContent = priceText(price)
        const change = before === undefined ? 0 : price - before.close
        const sign = change < 0 ? '−' : '+'
        byId('change').textContent =
            before === undefined
                ? ''
                : `${sign}${priceText(Math.abs(change), price)} (${sign}${Math.abs((change / before.close) * 100).toFixed(2)}%)`
        byId('change').dataset.way =
            change > 0 ? 'up' : change < 0 ? 'down' : ''
        byId('quote').hidden = false
    }
}
