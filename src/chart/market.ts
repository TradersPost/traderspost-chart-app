import type {
    Account,
    Feed,
    Instrument,
    Timeframe,
} from '../traderspost/accounts.ts'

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

/** What is charted. */
export interface Market {
    account: Account
    /** Where its bars come from. */
    feed: Feed
    /** Why they are not from the account's broker. */
    reason: string
    /** Whether that is because it did not answer, which can be over the next time. */
    isAway: boolean
    /** The newest day with trades, to know a holiday by. */
    lastDay: string | undefined
    /** The step of its prices, when the broker says. */
    minMove: string | undefined
    /** What a move of 1 is worth for one unit, when the broker says. */
    pointValue: string | undefined
    ticker: Instrument
    timeframe: string
    isExtended: boolean
    /** How often the chart was tried again by itself. */
    retries: number
}

/** The account, the feed and the ticker are there once the page has started. */
export const market = {
    reason: '',
    isAway: false,
    lastDay: undefined,
    minMove: undefined,
    pointValue: undefined,
    timeframe: '5',
    isExtended: false,
    retries: 0,
} as unknown as Market
