import { beforeEach, expect, test, vi } from 'vitest'
import { Quote } from '../src/chart/quote.ts'
import { ACCOUNT } from './orders.ts'

const { quote, tickers, bars } = vi.hoisted(() => ({
    quote: vi.fn(),
    tickers: vi.fn(),
    bars: vi.fn(),
}))
vi.mock('../src/traderspost/client.ts', () => ({
    traderspost: {
        quotes: { get: quote },
        tickers: { list: tickers },
        bars: { listMarketData: bars, list: bars },
    },
}))

const MNQ = { symbol: 'MNQH2027', assetClass: 'futures', about: '' } as const
const FEED = { name: 'traderspost', label: 'TradersPost' }

beforeEach(() => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    bars.mockResolvedValue({ data: [] })
    tickers.mockReset().mockResolvedValue({
        data: [{ name: 'MNQH2027', minMove: '0.25', pointValue: '2' }],
    })
})

test('knows the step of a contract when the broker has no quotes', async () => {
    quote.mockRejectedValue(new Error('This broker does not support quotes.'))
    const charted = new Quote()
    charted.load(ACCOUNT, FEED, MNQ)

    await vi.waitFor(() => expect(charted.minMove).toBe('0.25'))
    expect(charted.pointValue).toBe('2')
})

test('goes by the broker when it says the step', async () => {
    quote.mockResolvedValue({ minMove: '0.5', pointValue: '5' })
    const charted = new Quote()
    charted.load(ACCOUNT, FEED, MNQ)

    await vi.waitFor(() => expect(charted.minMove).toBe('0.5'))
    expect(tickers).not.toHaveBeenCalled()
})

test('stops waiting for a price that does not come', async () => {
    bars.mockRejectedValue(new Error('none'))
    const charted = new Quote()
    const loaded = charted.load(ACCOUNT, FEED, MNQ)
    expect(charted.isLoading).toBe(true)
    await loaded

    expect(charted.isLoading).toBe(false)
    expect(charted.text).toBeNull()
})
