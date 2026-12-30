import type { Ticker, TickerAssetClass } from '@traderspost/sdk'
import type { Account, Instrument } from '../traderspost/accounts.ts'
import { traderspost } from '../traderspost/client.ts'

/** Suggested before anything is typed, as far as the account can chart them. */
const POPULAR: Instrument[] = [
    { symbol: 'AAPL', assetClass: 'us_equity', about: 'Apple' },
    { symbol: 'SPY', assetClass: 'us_equity', about: 'S&P 500 ETF' },
    { symbol: 'QQQ', assetClass: 'us_equity', about: 'Nasdaq 100 ETF' },
    { symbol: 'NVDA', assetClass: 'us_equity', about: 'Nvidia' },
    { symbol: 'TSLA', assetClass: 'us_equity', about: 'Tesla' },
    { symbol: 'BTC-USD', assetClass: 'crypto', about: 'Bitcoin' },
    { symbol: 'ETH-USD', assetClass: 'crypto', about: 'Ethereum' },
    { symbol: 'EUR/USD', assetClass: 'forex', about: 'Euro / US Dollar' },
    {
        symbol: 'GBP/USD',
        assetClass: 'forex',
        about: 'British Pound / US Dollar',
    },
    {
        symbol: 'USD/JPY',
        assetClass: 'forex',
        about: 'US Dollar / Japanese Yen',
    },
]
const POPULAR_FUTURES = ['ES', 'NQ', 'CL', 'GC']
/** The tickers of the API have no indexes. */
const INDEXES: Instrument[] = [
    { symbol: 'SPX', assetClass: 'index', about: 'S&P 500' },
    { symbol: 'NDX', assetClass: 'index', about: 'Nasdaq 100' },
    { symbol: 'RUT', assetClass: 'index', about: 'Russell 2000' },
    { symbol: 'VIX', assetClass: 'index', about: 'Volatility' },
]
const INDEX_OPTION_ROOTS = /^(SPXW?|NDXP?|RUTW?|VIXW?|DJX|XSP)$/
export const CLASS_NAMES: Partial<Record<TickerAssetClass, string>> = {
    us_equity: 'Stock',
    crypto: 'Crypto',
    futures: 'Future',
    forex: 'Forex',
    index: 'Index',
    option: 'Option',
    index_options: 'Index option',
}

/** An account with nothing to chart offers what its broker trades: the chart then says why it is empty. */
const isOffered =
    ({ classes }: Account) =>
    ({ assetClass }: Instrument): boolean =>
        classes.length === 0 || classes.includes(assetClass)

const rowOf = (ticker: Ticker): Instrument => ({
    symbol: ticker.currentContract?.name ?? ticker.name,
    assetClass: ticker.assetClass,
    about: ticker.description ?? '',
    root: ticker.currentContract ? ticker.name : undefined,
})

/** The current contract of each: it changes every few months. */
let futures: Promise<Instrument[][]> | undefined
async function popularFutures({ classes }: Account): Promise<Instrument[]> {
    if (!classes.includes('futures')) {
        return []
    }
    futures ??= Promise.all(
        POPULAR_FUTURES.map(async root => {
            const { data } = await traderspost.tickers.list({
                query: root,
                assetClass: 'futures',
                limit: 5,
            })

            return data.filter(({ name }) => name === root).map(rowOf)
        }),
    ).catch(error => {
        futures = undefined
        throw error
    })

    return (await futures).flat()
}

/** The symbols of an account that fit what was typed, the exact one first. */
export async function search(
    text: string,
    account: Account,
): Promise<Instrument[]> {
    const typed = text.trim().toUpperCase()
    if (typed === '') {
        return [
            ...POPULAR,
            ...(await popularFutures(account)),
            ...INDEXES,
        ].filter(isOffered(account))
    }
    const option = /^([A-Z.]+) (\d{6})([CP])([\d.]+)$/.exec(typed)
    if (option !== null) {
        const [, root = '', date = '', side, strike] = option

        return [
            {
                symbol: typed,
                assetClass: INDEX_OPTION_ROOTS.test(root)
                    ? 'index_options'
                    : 'option',
                about: `${root} ${strike} ${side === 'C' ? 'call' : 'put'}, 20${date.replace(/(..)(..)(..)/, '$1-$2-$3')}`,
            },
        ]
    }
    const find = async (query: string) => {
        const { data } = await traderspost.tickers.list({
            query,
            limit: 20,
            ...(account.id === undefined
                ? {}
                : { connectionAccountId: account.id }),
            // ESH2027 is a contract; ES is listed with its current one.
            includeContracts: /\d/.test(query),
        })

        return data
    }
    // BTCUSD and EURUSD are listed as BTC-USD and EUR/USD.
    const pair = /^([A-Z]{3,5})[-/]?(USDT|USDC|USD|EUR|JPY|GBP)$/.exec(typed)
    const queries = new Set([
        typed,
        ...(pair === null
            ? []
            : [`${pair[1]}-${pair[2]}`, `${pair[1]}/${pair[2]}`]),
    ])
    const tickers = (await Promise.all([...queries].map(find))).flat()
    const found = [
        ...INDEXES.filter(({ symbol }) => symbol.startsWith(typed)),
        ...tickers.map(rowOf),
    ]
    const plain = (symbol: string) => symbol.replace(/[-/]/g, '')
    const rank = ({ symbol, root }: Instrument) =>
        [symbol, root ?? ''].includes(typed)
            ? 0
            : plain(symbol) === plain(typed)
              ? 1
              : 2

    return [
        ...new Map(
            found
                .filter(isOffered(account))
                .map(row => [`${row.symbol}|${row.assetClass}`, row]),
        ).values(),
    ].sort((a, b) => rank(a) - rank(b))
}
