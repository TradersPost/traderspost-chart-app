// What is charted, in the address of the page: a chart can be linked, bookmarked and reloaded. Without a link it is that of the last visit.
import type { TickerAssetClass } from '@traderspost/sdk'
import { search } from '../symbols/search.ts'
import type { Account, Instrument } from '../traderspost/accounts.ts'
import { market, TIMEFRAMES } from './market.ts'

const LAST_CHART = 'last-chart'

/** Puts what the link asks for in `market`, as far as the customer has it. */
export async function readLink(
    accounts: [Account, ...Account[]],
): Promise<void> {
    const asked = new URLSearchParams(
        location.search || (localStorage.getItem(LAST_CHART) ?? ''),
    )
    market.account =
        accounts.find(({ key }) => key === asked.get('account')) ?? accounts[0]
    const timeframe = asked.get('timeframe') ?? ''
    if (timeframe in TIMEFRAMES) {
        market.timeframe = timeframe
    }
    market.isExtended = asked.get('hours') === 'extended'
    market.ticker = await tickerOf(
        asked.get('symbol')?.trim().toUpperCase() ?? '',
        asked.get('asset-class') as TickerAssetClass | null,
    )
}

async function tickerOf(
    symbol: string,
    assetClass: TickerAssetClass | null,
): Promise<Instrument> {
    const known = symbol === '' ? [] : await search(symbol)
    const exact = known.find(
        row =>
            row.symbol === symbol &&
            (assetClass === null || row.assetClass === assetClass),
    )
    if (exact !== undefined) {
        return exact
    }
    if (symbol !== '' && assetClass !== null) {
        return { symbol, assetClass, about: '' }
    }
    const first = known[0] ?? (await search(''))[0]
    if (first === undefined) {
        throw new Error('This account has no symbols to chart.')
    }

    return first
}

export function writeLink(): void {
    const { account, ticker, timeframe, isExtended } = market
    const link = new URLSearchParams({
        account: account.key,
        symbol: ticker.symbol,
        'asset-class': ticker.assetClass,
        timeframe,
        hours: isExtended ? 'extended' : 'regular',
    }).toString()
    history.replaceState(null, '', `?${link}`)
    localStorage.setItem(LAST_CHART, link)
}
