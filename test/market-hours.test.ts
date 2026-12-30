import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { marketNow } from '../src/chart/market-hours.ts'

beforeEach(() => void vi.useFakeTimers())
afterEach(() => void vi.useRealTimers())

const stocksAt = (time: string, lastDay?: string) => {
    vi.setSystemTime(time)

    return marketNow('us_equity', lastDay)
}

test('stocks trade by the clock of New York, in winter and in summer', () => {
    expect(stocksAt('2027-01-04T14:29:00Z')).toBe('pre')
    expect(stocksAt('2027-01-04T14:30:00Z')).toBe('open')
    expect(stocksAt('2027-01-04T21:00:00Z')).toBe('post')
    expect(stocksAt('2027-07-06T13:30:00Z')).toBe('open')
    expect(stocksAt('2027-07-06T20:00:00Z')).toBe('post')
    expect(stocksAt('2027-01-09T16:00:00Z')).toBe('closed')
})

test('a weekday without a bar of its own is a holiday', () => {
    expect(stocksAt('2027-01-04T16:00:00Z', '2026-12-31')).toBe('closed')
    expect(stocksAt('2027-01-04T16:00:00Z', '2027-01-04')).toBe('open')
})

test('futures rest for an hour each day and over the weekend', () => {
    const futuresAt = (time: string) => {
        vi.setSystemTime(time)

        return marketNow('futures', undefined)
    }

    expect(futuresAt('2027-01-04T21:59:00Z')).toBe('open')
    expect(futuresAt('2027-01-04T22:30:00Z')).toBe('closed')
    expect(futuresAt('2027-01-04T23:00:00Z')).toBe('open')
    expect(futuresAt('2027-01-08T22:00:00Z')).toBe('closed')
    expect(futuresAt('2027-01-10T23:00:00Z')).toBe('open')
})

test('crypto never closes', () => {
    vi.setSystemTime('2027-01-09T03:00:00Z')

    expect(marketNow('crypto', undefined)).toBe('open')
})
