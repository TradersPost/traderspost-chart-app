// Bars over REST: a page at a time, from the newest one back.
import type {
    Bar,
    BarList,
    BarSessionChoice,
    BarTimeframe,
    TickerAssetClass,
} from '@traderspost/sdk'
import type { Feed } from './accounts.ts'
import { traderspost } from './client.ts'

export const MAX_BARS = 2000
/** How many bars a chart starts with, and how many more it gets each time it is scrolled near its first one. */
export const PAGE_BARS = 500

/** A bar as a chart draws it. */
export interface ChartBar {
    time: number
    open: number
    high: number
    low: number
    close: number
    volume?: number
}

/** The API writes prices as text, which loses nothing. A chart needs no more than a number has. */
export const barOf = (bar: Bar): ChartBar => ({
    time: bar.time.getTime(),
    open: Number(bar.open),
    high: Number(bar.high),
    low: Number(bar.low),
    close: Number(bar.close),
    ...(bar.volume === null ? {} : { volume: Number(bar.volume) }),
})

export interface BarsAsked {
    symbol: string
    assetClass?: TickerAssetClass | undefined
    timeframe: BarTimeframe
    session: BarSessionChoice
    limit: number
    /** Only what is before this moment. */
    end?: number | undefined
}

export function barsOf(
    feed: Feed,
    { symbol, assetClass, timeframe, session, limit, end }: BarsAsked,
): Promise<BarList> {
    const asked = {
        symbol,
        timeframe,
        session,
        limit,
        ...(assetClass === undefined ? {} : { assetClass }),
        ...(end === undefined ? {} : { end: new Date(end).toISOString() }),
    }

    return feed.account === undefined
        ? traderspost.bars.listMarketData({ source: 'traderspost', ...asked })
        : traderspost.bars.list({ id: feed.account, ...asked })
}

type Page = (asked: {
    limit: number
    end?: number | undefined
}) => Promise<BarList>

/** The bars of one symbol and timeframe read so far. Older ones are read page by page, each once. */
export class History {
    bars = new Map<number, ChartBar>()
    /** Where the next older page ends: undefined before the first one, null when there is none. */
    olderEnd: number | null | undefined = undefined
    #queue: Promise<unknown> = Promise.resolve()
    #readPage: Page

    constructor(readPage: Page) {
        this.#readPage = readPage
    }

    keep(bar: ChartBar): void {
        this.bars.set(bar.time, bar)
    }

    read({
        from,
        to = Infinity,
        limit = PAGE_BARS,
    }: {
        from?: number
        to?: number
        limit?: number
    }): Promise<ChartBar[]> {
        return this.#inTurn(async () => {
            for (;;) {
                const found = this.#sorted().filter(({ time }) => time < to)
                const isEnough =
                    from === undefined
                        ? found.length >= limit
                        : typeof this.olderEnd === 'number' &&
                          this.olderEnd <= from
                if (isEnough || this.olderEnd === null) {
                    return from === undefined
                        ? found.slice(-limit)
                        : found.filter(({ time }) => time >= from)
                }
                await this.#older(
                    from === undefined ? limit - found.length : MAX_BARS,
                )
            }
        })
    }

    /** The bars since the newest one here, that one included: what a closed stream missed. */
    newest(): Promise<ChartBar[]> {
        return this.#inTurn(async () => {
            const last = this.#sorted().at(-1)?.time ?? 0
            const missed: ChartBar[] = []
            let end: number | undefined
            do {
                const page = await this.#readPage({
                    limit: end === undefined ? 3 : MAX_BARS,
                    end,
                })
                missed.unshift(...page.data.map(barOf))
                end = page.olderEnd?.getTime()
            } while (last > 0 && end !== undefined && end > last)
            const added = missed.filter(({ time }) => time >= last)
            for (const bar of added) {
                this.keep(bar)
            }

            return added
        })
    }

    /** One read at a time, so that two do not ask for the same page. */
    #inTurn<T>(read: () => Promise<T>): Promise<T> {
        const turn = this.#queue.then(read)
        this.#queue = turn.catch(() => {})

        return turn
    }

    #sorted(): ChartBar[] {
        return [...this.bars.values()].sort((a, b) => a.time - b.time)
    }

    async #older(limit: number): Promise<void> {
        const page = await this.#readPage({
            limit: Math.min(limit, MAX_BARS),
            end: this.olderEnd ?? undefined,
        })
        for (const bar of page.data) {
            this.keep(barOf(bar))
        }
        this.olderEnd = page.olderEnd?.getTime() ?? null
    }
}
