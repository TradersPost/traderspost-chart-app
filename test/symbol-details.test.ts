import type { Quote } from '@traderspost/sdk'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { SymbolDetails } from '../src/symbols/details.ts'
import type { Account, Instrument } from '../src/traderspost/accounts.ts'
import type { LiveStream } from '../src/traderspost/live.ts'
import { ACCOUNT } from './orders.ts'

const { tickers, own, broker } = vi.hoisted(() => ({
    tickers: vi.fn(),
    own: vi.fn(),
    broker: vi.fn(),
}))
vi.mock('../src/traderspost/client.ts', () => ({
    traderspost: {
        tickers: { list: tickers },
        bars: { listMarketData: own, list: broker },
    },
}))

const dayWith = (date: string, close: string) => ({
    time: new Date(`${date}T00:00:00Z`),
    open: '100',
    high: '120',
    low: '90',
    close,
    volume: '1000',
})
const DAYS = {
    data: [dayWith('2027-01-04', '100'), dayWith('2027-01-05', '110')],
}

let quoted: (quote: Partial<Quote>) => void
const stream = {
    quotes: (_: string, __: string[], onQuote: typeof quoted) => {
        quoted = onQuote

        return () => {}
    },
} as unknown as LiveStream

async function open(
    ticker: Pick<Instrument, 'symbol' | 'assetClass'>,
    account: Account = ACCOUNT,
): Promise<SymbolDetails> {
    const details = new SymbolDetails(
        stream,
        { account, ticker: { ...ticker, about: '' } },
        ticker,
    )
    details.open()
    await vi.waitFor(() => expect(details.isLoading).toBe(false))

    return details
}

beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    tickers.mockResolvedValue({ data: [] })
    own.mockResolvedValue(DAYS)
    vi.spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
})

const AAPL = { symbol: 'AAPL', assetClass: 'us_equity' } as const

test.each([
    // In New York: the night after the newest day, and before the next opens.
    ['2027-01-06T06:00:00Z', 100, 11],
    ['2027-01-06T13:00:00Z', 110, 1],
])('at %s the change is since %d', async (now, before, change) => {
    vi.setSystemTime(new Date(now))
    const details = await open(AAPL)
    quoted({ last: '111', quotedAt: new Date(now) })

    expect(details.change).toMatchObject({ before, change })
})

test('a quote that leaves out a price keeps the one before', async () => {
    const details = await open(AAPL)
    quoted({ last: '111', bid: '110.9', ask: '111.1' })
    quoted({ last: null, bid: '111', ask: null })

    expect(details.quote).toMatchObject({
        last: '111',
        bid: '111',
        ask: '111.1',
    })
})

test('takes the days of TradersPost when the broker has none', async () => {
    broker.mockRejectedValue(new Error('none'))
    const details = await open(AAPL, {
        ...ACCOUNT,
        feeds: [
            { name: 'one', label: 'Broker', account: 'one' },
            { name: 'traderspost', label: 'TradersPost' },
        ],
    })

    expect(details.source).toBe('TradersPost')
    expect(details.price).toBe(110)
})

test('asks the only source of an account for a future too', async () => {
    const details = await open(
        { symbol: 'ESH2027', assetClass: 'futures' },
        { ...ACCOUNT, feeds: [{ name: 'traderspost', label: 'TradersPost' }] },
    )

    expect(details.days).toHaveLength(2)
})

test('knows when a contract and an option expire', async () => {
    tickers.mockResolvedValue({
        data: [
            {
                name: 'ES',
                expirationDate: null,
                currentContract: {
                    name: 'ESH2027',
                    expirationDate: '2027-03-19',
                },
                nextContract: null,
            },
        ],
    })
    const future = await open({ symbol: 'ESH2027', assetClass: 'futures' })
    await vi.waitFor(() => expect(future.expires).toBe('2027-03-19'))
    const option = await open({
        symbol: 'AAPL 270115C340',
        assetClass: 'option',
    })

    expect(option.expires).toBe('2027-01-15')
})
