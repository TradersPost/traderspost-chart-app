// The brokers of the invented accounts. Each takes what the real one takes through TradersPost, so that the order form differs by broker as it does
// for a customer. No request goes to any of them.

export interface MockBrokerInfo {
    id: string
    slug: string
    name: string
    /** The types of order it takes, by asset class. What is not in it is not traded there. */
    orderTypes: Record<string, string[]>
    /** The asset classes whose orders can have a take profit and a stop loss. */
    brackets: string[]
    durations: string[]
    isWithoutMarketData?: boolean
}

const NO_TRAILING = ['market', 'limit', 'stop', 'stop_limit']
const ALL_TYPES = [...NO_TRAILING, 'trailing_stop']

const idOf = (count: number) => `00000000-0000-4000-8000-0000000001${count}`

/** The paper broker of TradersPost. It takes brackets here, which it does not in TradersPost, so that all of the app can be tried in one account. */
export const TRADERSPOST: MockBrokerInfo = {
    id: idOf(10),
    slug: 'traderspost',
    name: 'TradersPost',
    orderTypes: {
        us_equity: NO_TRAILING,
        crypto: NO_TRAILING,
        option: ['market', 'limit'],
        futures: NO_TRAILING,
    },
    brackets: ['us_equity', 'crypto', 'futures'],
    durations: ['day', 'gtc'],
}

export const COINBASE: MockBrokerInfo = {
    id: idOf(11),
    slug: 'coinbase',
    name: 'Coinbase',
    orderTypes: { crypto: ['market', 'limit', 'stop_limit'] },
    brackets: [],
    durations: ['gtc', 'ioc', 'fok'],
}

export const ALPACA: MockBrokerInfo = {
    id: idOf(12),
    slug: 'alpaca',
    name: 'Alpaca',
    orderTypes: {
        us_equity: ALL_TYPES,
        crypto: ['market', 'limit', 'stop_limit'],
        option: NO_TRAILING,
    },
    brackets: ['us_equity'],
    durations: ['day', 'gtc'],
}

export const TRADESTATION: MockBrokerInfo = {
    id: idOf(13),
    slug: 'ts',
    name: 'TradeStation',
    orderTypes: {
        us_equity: ALL_TYPES,
        option: ALL_TYPES,
        futures: ALL_TYPES,
    },
    brackets: ['us_equity', 'futures'],
    durations: ['day', 'gtc'],
}

/** It shares no market data, so its chart is of TradersPost's. The mock has futures there, of which TradersPost has no candles yet. */
export const TRADOVATE: MockBrokerInfo = {
    id: idOf(14),
    slug: 'tradovate',
    name: 'Tradovate',
    orderTypes: { futures: ALL_TYPES },
    brackets: ['futures'],
    durations: ['day', 'gtc', 'ioc', 'fok'],
    isWithoutMarketData: true,
}

export const BROKERS = [TRADERSPOST, COINBASE, ALPACA, TRADESTATION, TRADOVATE]

/** What the account of a broker streams. */
export const channelsOf = (slug: string): string[] => [
    ...(BROKERS.find(one => one.slug === slug)?.isWithoutMarketData
        ? []
        : ['bars', 'quotes']),
    'orders',
    'positions',
]
