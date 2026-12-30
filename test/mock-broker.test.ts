import { expect, test } from 'vitest'
import { MockBroker } from '../mock/broker.ts'
import { listingOf } from '../mock/market.ts'

test('holds a future on margin, and pays for a stock', () => {
    const broker = new MockBroker(() => {})
    const buy = (symbol: string) =>
        broker.send({
            symbol,
            side: 'buy',
            order_type: 'market',
            quantity: '1',
        })

    buy(listingOf('MES')?.contract ?? '')
    expect(broker.account().cash).toBe('100000.00')

    buy('AAPL')
    expect(Number(broker.account().cash)).toBeLessThan(100_000)
    expect(Number(broker.account().equity)).toBeCloseTo(100_000, -2)
})
