// What is charted, and whose market data it is: that of the account's broker, and that of TradersPost when the broker has none or does not answer.
import {
    type Account,
    type Feed,
    type Instrument,
    OWN_CLASSES,
    type Timeframe,
} from '../traderspost/accounts.ts'
import {
    isAwayNow,
    isUnknownSymbol,
    needsReconnect,
} from '../traderspost/errors.ts'
import { Store } from '../traderspost/store.ts'

/** The timeframes of the chart: Vela's names, and the API's. */
export const TIMEFRAMES: Record<string, Timeframe> = {
    1: '1m',
    5: '5m',
    15: '15m',
    30: '30m',
    60: '1h',
    240: '4h',
    D: '1d',
    W: '1w',
    M: '1mo',
}

/** How long a broker that did not answer is left alone. */
const SLOW_MS = 60_000

/** What the person chooses. */
export interface Chosen {
    account: Account
    ticker: Instrument
    timeframe: string
    isExtended: boolean
}

export class Market extends Store implements Chosen {
    account: Account
    ticker: Instrument
    timeframe: string
    isExtended: boolean
    /** Where the bars come from. */
    feed: Feed
    /** Why they are not from the account's broker. */
    reason = ''
    /** Whether that is because it did not answer, which can be over the next time. */
    isAway = false
    /** How often the chart was tried again by itself. */
    retries = 0
    /** Until when a broker that did not answer is left alone, so that not every symbol waits for it. */
    #slowUntil = new Map<string, number>()

    constructor({ account, ticker, timeframe, isExtended }: Chosen) {
        super()
        this.account = account
        this.ticker = ticker
        this.timeframe = timeframe
        this.isExtended = isExtended
        this.feed = account.feeds[0]
        this.#chooseFeed()
    }

    choose(change: Partial<Chosen>): void {
        Object.assign(this, change)
        if (change.account !== undefined || change.ticker !== undefined) {
            this.#chooseFeed()
        }
        this.changed()
    }

    /** Starts over with the account's own feed, however slow it was. */
    startOver(): void {
        this.#slowUntil.delete(this.account.brokerId)
        this.#chooseFeed()
        this.changed()
    }

    /** An account's own market data first, and that of TradersPost when it has none. */
    #chooseFeed(): void {
        const { account } = this
        this.feed = account.feeds[0]
        this.isAway = false
        this.retries = 0
        this.reason =
            account.id === undefined || this.feed.account !== undefined
                ? ''
                : `${account.broker} does not share market data`
        const own = this.ownFeed
        if (
            own !== null &&
            (this.#slowUntil.get(account.brokerId) ?? 0) > Date.now()
        ) {
            this.#switchTo(own, this.awayText, true)
        }
    }

    get awayText(): string {
        return `${this.account.broker} is not answering`
    }

    /** TradersPost's own data in place of the broker's, or null where it has none of its kind. */
    get ownFeed(): Feed | null {
        const next = this.#nextFeed

        return next !== undefined &&
            OWN_CLASSES.includes(this.ticker.assetClass)
            ? next
            : null
    }

    get #nextFeed(): Feed | undefined {
        const { feeds } = this.account

        return feeds[feeds.indexOf(this.feed) + 1]
    }

    #switchTo(feed: Feed, reason: string, isAway: boolean): void {
        this.feed = feed
        this.reason = reason
        this.isAway = isAway
    }

    /** Goes to the next feed of the account, if there is one: false when no feed can answer for this one. */
    fallBack(error: unknown): boolean {
        const { account, feed, ticker } = this
        if (feed.account !== undefined && isAwayNow(error)) {
            const own = this.ownFeed
            if (own === null) {
                return false
            }
            this.#slowUntil.set(account.brokerId, Date.now() + SLOW_MS)
            this.#switchTo(own, this.awayText, true)
            this.changed()

            return true
        }
        const next = this.#nextFeed
        const reason = isUnknownSymbol(error)
            ? `${account.broker} has no ${ticker.symbol} data`
            : needsReconnect(error)
              ? `Reconnect ${account.broker} to use its own data`
              : ''
        if (next === undefined || reason === '') {
            return false
        }
        this.#switchTo(next, reason, false)
        this.changed()

        return true
    }
}
