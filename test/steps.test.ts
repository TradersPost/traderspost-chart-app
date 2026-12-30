import { expect, test } from 'vitest'
import type { Market } from '../src/chart/market.ts'
import type { Quote } from '../src/chart/quote.ts'
import type { AccountBook } from '../src/traderspost/book.ts'
import { minMoveOf } from '../src/trades/steps.ts'

const coin = { symbol: 'DOGE-USD', assetClass: 'crypto' as const }
const stepAt = (price: number, minMove?: string) =>
    minMoveOf(
        { ticker: coin } as Market,
        { price, minMove } as Quote,
        { positions: new Map() } as AccountBook,
        { ...coin, limitPrice: null, stopPrice: null },
    )

test('steps as the broker says, and as fine as the price of a coin worth cents', () => {
    expect(stepAt(0.0735, '0.0005')).toBe(0.0005)
    expect(stepAt(0.0735)).toBeCloseTo(0.0001, 10)
    expect(stepAt(61839.123)).toBe(0.01)
})
