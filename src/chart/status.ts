// Whether the chart is there and its prices move, in the words of a trader.
import { isAwayNow, isUnknownSymbol, messageOf } from '../traderspost/errors.ts'
import { Store } from '../traderspost/store.ts'
import type { Market } from './market.ts'
import { marketNow } from './market-hours.ts'
import type { Quote } from './quote.ts'

export type ChartLink =
    'loading' | 'connecting' | 'live' | 'polled' | 'lost' | 'none' | 'elsewhere'

/** Why a chart cannot be shown, and what to do about it. */
export interface Problem {
    title: string
    text: string
    canRetry: boolean
}

export class ChartStatus extends Store {
    link: ChartLink = 'loading'
    /** Shown instead of the chart. */
    problem: Problem | null = null
    isLoadingOlder = false

    set(
        change: Partial<
            Pick<ChartStatus, 'link' | 'problem' | 'isLoadingOlder'>
        >,
    ): void {
        Object.assign(this, change)
        this.changed()
    }
}

const WAITING: Partial<Record<ChartLink, [text: string, kind: string]>> = {
    loading: ['Loading', ''],
    connecting: ['Connecting', 'wait'],
    lost: ['Reconnecting', 'wait'],
    none: ['No data', ''],
    elsewhere: ['Live in another tab', ''],
}
const OPEN = {
    open: 'Live',
    pre: 'Live · Pre-market',
    post: 'Live · After hours',
}

/** A quiet symbol is live: it just has not traded. */
export function statusText(
    link: ChartLink,
    {
        ticker: { assetClass },
        isExtended,
    }: Pick<Market, 'ticker' | 'isExtended'>,
    { lastDay, isDelayed }: Pick<Quote, 'lastDay' | 'isDelayed'>,
): [text: string, kind: string] {
    const waiting = WAITING[link]
    if (waiting !== undefined) {
        return waiting
    }
    const now = marketNow(assetClass, lastDay)
    const hasMore = assetClass === 'us_equity' && isExtended
    if (now === 'closed' || (now !== 'open' && !hasMore)) {
        return ['Market closed', '']
    }
    if (isDelayed) {
        return ['Delayed prices', 'wait']
    }

    return link === 'polled'
        ? ['Updates every 5 seconds', '']
        : [OPEN[now], 'live']
}

/** Why there is no chart, and the way out of it. `isTriedAgain` says that it is tried again without a click. */
export function problemOf(
    error: unknown,
    {
        ticker,
        feed,
        reason,
        isAway,
        awayText,
    }: Pick<Market, 'ticker' | 'feed' | 'reason' | 'isAway' | 'awayText'>,
    isTriedAgain: boolean,
): Problem {
    if (isUnknownSymbol(error)) {
        const [before, after] =
            reason === '' ? ['', ''] : [`${reason}, and `, ' either']

        return {
            title: `No market data for ${ticker.symbol}`,
            text: `${before}${feed.label} has none for this symbol${after}. Choose another symbol or account.`,
            canRetry: isAway,
        }
    }

    return {
        title: 'This chart could not be loaded',
        text:
            isAwayNow(error) && feed.account !== undefined
                ? `${awayText}.${isTriedAgain ? ' The chart is tried again by itself.' : ' Try again later.'}`
                : messageOf(error),
        canRetry: true,
    }
}
