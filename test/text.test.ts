import { expect, test } from 'vitest'
import { floorText, orderText, profitText } from '../src/desk/text.ts'
import { orderWith } from './orders.ts'

test('a quantity is cut and never rounded up', () => {
    expect(floorText(2.9999, 0)).toBe('2')
    expect(floorText(0.1 + 0.2, 1)).toBe('0.3')
    expect(floorText(0.123456789, 6)).toBe('0.123456')
    expect(floorText(0.0000001, 6)).toBe('0')
    expect(floorText(100, 2)).toBe('100')
})

test('an order is told in one line', () => {
    expect(orderText(orderWith({ limitPrice: '99.5' }))).toBe(
        'Buy 10 AAPL, limit 99.50',
    )
    expect(orderText(orderWith({ type: 'market', side: 'sell' }))).toBe(
        'Sell 10 AAPL, market',
    )
})

test('a profit always has its sign', () => {
    expect(profitText(1234.5)).toBe('+1,234.50')
    expect(profitText(-3)).toBe('−3.00')
    expect(profitText(null)).toBe('–')
})
