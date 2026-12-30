import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { providerOf } from '../src/chart/provider.ts'
import type { LiveStream } from '../src/traderspost/live.ts'

const { list } = vi.hoisted(() => ({ list: vi.fn() }))
vi.mock('../src/traderspost/client.ts', () => ({
    traderspost: { bars: { list } },
}))

const PAGE = {
    data: [
        {
            time: new Date(0),
            open: '1',
            high: '1',
            low: '1',
            close: '1',
            volume: null,
        },
    ],
    olderEnd: null,
}

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

test('a read that ends after its symbol was left gives no price', async () => {
    let answer = (_: typeof PAGE) => {}
    list.mockImplementation(
        () =>
            new Promise(resolve => {
                answer = resolve
            }),
    )
    const onBar = vi.fn()
    const drawn = vi.fn()
    const provider = providerOf(
        { charting: new Set() } as unknown as LiveStream,
        { name: 'one', label: 'Broker', account: 'one' },
        'regular',
        { onBar, onLink: () => {}, onFailure: () => {}, patience: () => null },
    )
    const stop = provider.subscribe?.('AAPL', '5', drawn)

    await vi.advanceTimersByTimeAsync(5_000)
    answer(PAGE)
    await vi.advanceTimersByTimeAsync(0)
    expect(onBar).toHaveBeenCalledOnce()

    await vi.advanceTimersByTimeAsync(5_000)
    stop?.()
    answer(PAGE)
    await vi.advanceTimersByTimeAsync(0)
    expect(onBar).toHaveBeenCalledOnce()
    expect(drawn).toHaveBeenCalledOnce()
})
