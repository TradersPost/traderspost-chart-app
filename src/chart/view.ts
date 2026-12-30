// The chart itself: Vela with the bars of what is in `market`, another feed when the first one fails, and the tries after that.
import { createTheme, Vela } from '@luxalgo/vela'
import { type ChartBar, PAGE_BARS } from '../traderspost/bars.ts'
import { isAwayNow } from '../traderspost/errors.ts'
import type { LiveStream } from '../traderspost/live.ts'
import type { Market } from './market.ts'
import { loadOlderOnScroll } from './older.ts'
import { assetClasses, type ChartProvider, providerOf } from './provider.ts'
import type { Quote } from './quote.ts'
import { type ChartStatus, problemOf } from './status.ts'

/** How long a broker has for the first bars of a chart when TradersPost has them too. */
const PATIENCE_MS = 8_000
/** When a chart that only the broker has is tried again by itself. */
const RETRY_MS = [5_000, 15_000, 30_000]

interface ChartViewOptions {
    stream: LiveStream
    market: Market
    quote: Quote
    status: ChartStatus
    /** The chart is there, once: what draws on it can be added. */
    onCreated: (chart: Vela) => void
    /** Something else is about to be charted. */
    onSwitch: () => void
    /** A bar of the charted symbol came or changed. */
    onBar: (bar: ChartBar) => void
}

export class ChartView {
    #on: ChartViewOptions
    /** Where the chart goes, or null while the page has no place for it. */
    #element: HTMLElement | null = null
    #chart: Vela | null = null
    #older = { reset: () => {} }
    #providers = new Map<string, ChartProvider>()
    /** The provider, market and timeframe that are shown. */
    #shown = ''
    /** The market whose price is in the header. */
    #quoted = ''
    #tries = 0

    constructor(options: ChartViewOptions) {
        this.#on = options
    }

    /** Puts the chart in the page, and gives how to take it out again. */
    mount(element: HTMLElement): () => void {
        this.#element = element
        this.show()

        return () => {
            this.#element = null
            this.#chart?.destroy()
            this.#chart = null
            this.#providers.clear()
            this.#shown = ''
            this.#quoted = ''
        }
    }

    /** Charts what is in `market`, unless that is there already. */
    show(): void {
        const { market, quote, status } = this.#on
        if (this.#element === null) {
            return
        }
        const { account, feed, ticker, timeframe } = market
        const session =
            ticker.assetClass === 'us_equity' && market.isExtended
                ? 'extended'
                : 'regular'
        assetClasses.set(ticker.symbol, ticker.assetClass)
        // Vela keeps the bars it has by provider and symbol, and knows nothing of stock hours.
        const provider = `${feed.name}${session === 'extended' ? 'extended' : ''}`
        const instrument = [feed.name, ticker.symbol, ticker.assetClass].join()
        const wanted = [provider, instrument, timeframe].join()
        // Two accounts can have the same feed.
        if (wanted === this.#shown) {
            return
        }
        this.#shown = wanted
        this.#on.onSwitch()
        status.set({ link: 'loading', problem: null })
        if (instrument !== this.#quoted) {
            this.#quoted = instrument
            quote.load(account, feed, ticker)
        }
        this.#providers.get(provider)?.forget()
        const next = {
            symbol: `${provider}:${ticker.symbol}`,
            timeframe,
            // Vela reads nothing again for a market it was asked for before, so each try asks for one bar more.
            bars: PAGE_BARS + this.#tries,
        }
        this.#chart ??= this.#create(this.#element, next)
        this.#older.reset()
        if (!this.#providers.has(provider)) {
            const data = this.#provider(provider, session)
            this.#providers.set(provider, data)
            this.#chart.data.registerProvider(provider, data)
        }
        this.#chart.setMarket(next)
    }

    /** Starts over with the account's own feed. */
    retry(): void {
        this.#tries++
        this.#shown = ''
        this.#quoted = ''
        this.#on.market.startOver()
        this.show()
    }

    #create(
        element: HTMLElement,
        first: { symbol: string; timeframe: string; bars: number },
    ): Vela {
        const chart = new Vela(element, {
            ...first,
            live: true,
            theme: createTheme({
                base: 'dark',
                accent: '#33a5f2',
                colors: { background: '#0e141a' },
            }),
        })
        chart.renderer.applyConfig({
            timeScale: {
                timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
            },
        })
        this.#on.onCreated(chart)
        this.#older = loadOlderOnScroll(chart, isLoadingOlder =>
            this.#on.status.set({ isLoadingOlder }),
        )
        if (matchMedia('(width <= 640px)').matches) {
            // The drawing tools take a seventh of a phone's width. Its own button brings them back.
            element.querySelector<HTMLElement>('.vela-dtb-collapse')?.click()
        }

        return chart
    }

    #provider(name: string, session: 'regular' | 'extended'): ChartProvider {
        const { stream, market, quote, status } = this.#on
        const { feed } = market
        const isShown = () => this.#shown.startsWith(`${name},`)

        return providerOf(stream, feed, session, {
            onBar: bar => {
                if (isShown()) {
                    quote.traded(bar)
                    this.#on.onBar(bar)
                }
            },
            onLink: link => status.set({ link }),
            onFailure: error => {
                if (isShown()) {
                    this.#failed(error)
                }
            },
            patience: () =>
                feed.account !== undefined && market.ownFeed !== null
                    ? PATIENCE_MS
                    : null,
        })
    }

    #failed(error: unknown): void {
        const { market, status } = this.#on
        const { feed, retries } = market
        if (market.fallBack(error)) {
            // Vela is still in the read that failed.
            setTimeout(() => this.show())

            return
        }
        const wait =
            feed.account !== undefined && isAwayNow(error)
                ? RETRY_MS[retries]
                : undefined
        status.set({
            link: 'none',
            problem: problemOf(error, market, wait !== undefined),
        })
        if (wait === undefined) {
            return
        }
        const failed = this.#shown
        setTimeout(() => {
            // Not when something else is charted by now, or it was tried by hand.
            if (this.#shown === failed && status.problem !== null) {
                this.retry()
                market.retries = retries + 1
            }
        }, wait)
    }
}
