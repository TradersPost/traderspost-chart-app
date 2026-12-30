import type { Ticker } from '@traderspost/sdk'
import type { Instrument } from '../traderspost/accounts.ts'
import { traderspost } from '../traderspost/client.ts'

/** What TradersPost lists a symbol as, or null for what it does not list, as an option or an index. */
export async function listedAs({
    symbol,
    assetClass,
}: Pick<Instrument, 'symbol' | 'assetClass'>): Promise<Ticker | null> {
    if (['index', 'option', 'index_options'].includes(assetClass)) {
        return null
    }
    const { data } = await traderspost.tickers.list({
        query: symbol,
        assetClass,
        includeContracts: assetClass === 'futures',
        limit: 20,
    })

    return (
        data.find(({ name }) => name === symbol) ??
        data.find(({ currentContract }) => currentContract?.name === symbol) ??
        null
    )
}
