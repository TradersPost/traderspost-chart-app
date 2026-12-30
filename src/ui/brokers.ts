/** The live list, which this one follows. */
export const BROKERS_PAGE = 'https://traderspost.io/connections'

/** Where a customer connects one. */
export const CONNECT_PAGE =
    'https://app.traderspost.io/app/trading/brokers/choose'

/** The brokers, exchanges and platforms of prop firms that TradersPost connects to, by the slug the API has for them. The most used come first, much as on that page. This is only to show them. */
export const BROKERS: Record<string, string> = {
    tradovate: 'Tradovate',
    ninjatrader: 'NinjaTrader',
    ts: 'TradeStation',
    alpaca: 'Alpaca',
    ibkr: 'Interactive Brokers',
    projectx: 'ProjectX',
    robinhood: 'Robinhood',
    tastytrade: 'tastytrade',
    webull: 'Webull',
    etrade: 'E*TRADE',
    tradier: 'Tradier',
    coinbase: 'Coinbase',
    kraken: 'Kraken',
    binance: 'Binance',
    oanda: 'OANDA',
    publiccom: 'Public.com',
    'crypto-com': 'Crypto.com',
    bybit: 'Bybit',
}

const FOLDER = '../assets/brokers/'
/** Each file is named by the slug of its broker, so a new logo only has to be put there. */
const LOGOS = import.meta.glob<string>('../assets/brokers/*.svg', {
    eager: true,
    query: '?url',
    import: 'default',
})

/** The address of a logo, or undefined for a broker without one here. */
export const logoOf = (slug: string): string | undefined =>
    LOGOS[`${FOLDER}${slug}.svg`]
