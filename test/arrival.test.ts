import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { ChartStatus } from '../src/chart/status.ts'
import { Arrival } from '../src/welcome/arrival.ts'

const BROKERS = [
    { slug: 'alpaca', name: 'Alpaca' },
    { slug: 'tradovate', name: 'Tradovate' },
]

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

test('lights up each broker when it is read', () => {
    const arrival = new Arrival(true)
    arrival.found(BROKERS)
    arrival.connected('tradovate')

    expect(arrival.brokers.map(({ isConnected }) => isConnected)).toEqual([
        false,
        true,
    ])
})

test('flies when the page is there, but not before the last broker was seen', () => {
    const arrival = new Arrival(true)
    vi.advanceTimersByTime(5_000)
    arrival.found(BROKERS)
    arrival.connected('alpaca')
    arrival.ready(new ChartStatus(), () => null)
    vi.advanceTimersByTime(300)
    expect(arrival.phase).toBe('waiting')

    vi.advanceTimersByTime(300)
    expect(arrival.phase).toBe('flying')
    arrival.land()
    expect(arrival.phase).toBe('landing')
})

test('is over at once when the chart has a problem', () => {
    const arrival = new Arrival(true)
    const status = new ChartStatus()
    arrival.ready(status, () => null)
    status.set({ problem: { title: '', text: '', canRetry: false } })
    expect(arrival.phase).toBe('over')
})

test('does not start again after it was skipped', () => {
    const arrival = new Arrival(true)
    arrival.end()
    arrival.ready(new ChartStatus(), () => null)
    vi.advanceTimersByTime(5_000)
    arrival.land()

    expect(arrival.phase).toBe('over')
})
