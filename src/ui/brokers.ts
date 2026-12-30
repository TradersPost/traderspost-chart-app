/** The live list, which this one follows. */
export const BROKERS_PAGE = 'https://traderspost.io/connections'

/** Where a customer connects one. */
export const CONNECT_PAGE =
    'https://app.traderspost.io/app/trading/brokers/choose'

/** The brokers, exchanges and platforms of prop firms that TradersPost connects to, by the slug the API has for them. This is only to show them. */
export const BROKERS: Record<string, string> = {
    alpaca: 'Alpaca',
    ibkr: 'Interactive Brokers',
    robinhood: 'Robinhood',
    ts: 'TradeStation',
    tastytrade: 'tastytrade',
    tradovate: 'Tradovate',
    coinbase: 'Coinbase',
    webull: 'Webull',
    kraken: 'Kraken',
    etrade: 'E*TRADE',
    ninjatrader: 'NinjaTrader',
    tradier: 'Tradier',
    publiccom: 'Public.com',
    projectx: 'ProjectX',
    oanda: 'OANDA',
    binance: 'Binance',
    bybit: 'Bybit',
    'crypto-com': 'Crypto.com',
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
