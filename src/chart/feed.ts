// Which market data a chart shows: that of the account's broker, and that of TradersPost when the broker has none or does not answer.
import { type Feed, OWN_CLASSES } from '../traderspost/accounts.ts'
import {
    isAwayNow,
    isUnknownSymbol,
    messageOf,
    needsReconnect,
} from '../traderspost/errors.ts'
import { market } from './market.ts'
import { explain, status } from './status.ts'

/** How long a broker that did not answer is left alone. */
const SLOW_MS = 60_000

/** An account's own market data first, and that of TradersPost when it has none. */
export function chooseFeed(): void {
    const { account } = market
    market.feed = account.feeds[0]
    market.isAway = false
    market.retries = 0
    market.reason =
        account.id === undefined || market.feed.account !== undefined
            ? ''
            : `${account.broker} does not share market data`
    const own = ownFeed()
    if (own !== null && (slowUntil.get(account.brokerId) ?? 0) > Date.now()) {
        useInstead(own, awayText(), true)
    }
}

/** Until when a broker that did not answer is left alone, so that not every symbol waits for it. */
export const slowUntil = new Map<string, number>()
export const awayText = () => `${market.account.broker} is not answering`

/** TradersPost's own data in place of the broker's, or null where it has none of its kind. */
export function ownFeed(): Feed | null {
    const { account, feed, ticker } = market
    const next = account.feeds[account.feeds.indexOf(feed) + 1]

    return next !== undefined && OWN_CLASSES.includes(ticker.assetClass)
        ? next
        : null
}

export function useInstead(feed: Feed, reason: string, isAway: boolean): void {
    Object.assign(market, { feed, reason, isAway })
}

/** The next feed of the account, if there is one: false when no feed can answer for this one. */
export function fallBack(error: unknown): boolean {
    const { account, feed, ticker } = market
    if (feed.account !== undefined && isAwayNow(error)) {
        const own = ownFeed()
        if (own === null) {
            return false
        }
        slowUntil.set(account.brokerId, Date.now() + SLOW_MS)
        useInstead(own, awayText(), true)

        return true
    }
    const next = account.feeds[account.feeds.indexOf(feed) + 1]
    const reason = isUnknownSymbol(error)
        ? `${account.broker} has no ${ticker.symbol} data`
        : needsReconnect(error)
          ? `Reconnect ${account.broker} to use its own data`
          : ''
    if (next === undefined || reason === '') {
        return false
    }
    useInstead(next, reason, false)

    return true
}

/** Why there is no chart, and the way out of it. `isTriedAgain` says that it is tried again without a click. */
export function explainFailure(error: unknown, isTriedAgain: boolean): void {
    if (isUnknownSymbol(error)) {
        explain(
            `No market data for ${market.ticker.symbol}`,
            `${market.reason === '' ? '' : `${market.reason}, and `}${market.feed.label} has none for this symbol${market.reason === '' ? '' : ' either'}. Choose another symbol or account.`,
            market.isAway,
        )
    } else if (isAwayNow(error) && market.feed.account !== undefined) {
        explain(
            'This chart could not be loaded',
            `${awayText()}.${isTriedAgain ? ' The chart is tried again by itself.' : ' Try again later.'}`,
            true,
        )
    } else {
        explain('This chart could not be loaded', messageOf(error), true)
    }
    status.set('none')
}
