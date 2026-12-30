import { expect, test } from 'vitest'
import {
    expirationText,
    floorText,
    orderText,
    profitText,
    waitsFor,
    when,
} from '../src/desk/text.ts'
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

test('the price an order waits for is told, whatever its type', () => {
    const waits = (parts: Parameters<typeof orderWith>[0]) =>
        waitsFor(orderWith(parts))

    expect(waits({ limitPrice: '99.5' })).toBe('99.50')
    expect(waits({ stopPrice: '95', limitPrice: '94' })).toBe(
        '95.00, limit 94.00',
    )
    expect(waits({ trailType: 'percent', trailPercent: '2' })).toBe('2% trail')
    expect(waits({ type: 'market' })).toBe('–')
})

test('a time has its day only when it was not today', () => {
    const now = new Date(2027, 0, 4, 15)

    expect(when(new Date(2027, 0, 4, 9, 30).getTime(), now)).not.toMatch(/Jan/)
    expect(when(new Date(2027, 0, 3, 9, 30).getTime(), now)).toMatch(/Jan 3/)
    expect(when(new Date(2026, 11, 3, 9, 30).getTime(), now)).toMatch(/2026/)
    expect(when(0, now)).toBe('–')
})

test('an expiration has its year when the same day of this year is in the list too', () => {
    expect(expirationText('2027-01-15', 16)).not.toMatch(/2027/)
    expect(expirationText('2028-01-21', 387)).toMatch(/2028/)
})
