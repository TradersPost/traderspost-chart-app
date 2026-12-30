// @vitest-environment jsdom
import type { Bar, BarList } from '@traderspost/sdk'
import { expect, test, vi } from 'vitest'
import { History } from '../src/traderspost/bars.ts'

const MINUTE = 60_000

/** A feed with a bar for each minute from 0 to `count`. */
function feedOf(count: number) {
    return vi.fn(
        async ({
            limit,
            end = Infinity,
        }: {
            limit: number
            end?: number | undefined
        }) => {
            const last = Math.min(count, end / MINUTE)
            const first = Math.max(0, last - limit)
            const data = Array.from({ length: last - first }, (_, i) => ({
                time: new Date((first + i) * MINUTE),
                open: '1',
                high: '1',
                low: '1',
                close: String(first + i),
                volume: null,
            })) as Bar[]

            return {
                data,
                olderEnd: first === 0 ? null : new Date(first * MINUTE),
            } as BarList
        },
    )
}

test('older pages follow each other without a gap, and none is read twice', async () => {
    const feed = feedOf(1_000)
    const history = new History(feed)

    expect(await history.read({ limit: 300 })).toHaveLength(300)
    const bars = await history.read({ limit: 700 })

    expect(bars.map(({ close }) => close)).toEqual(
        Array.from({ length: 700 }, (_, i) => 300 + i),
    )
    expect(feed.mock.calls.map(([{ limit }]) => limit)).toEqual([300, 400])
})

test('stops at the first bar there is', async () => {
    const feed = feedOf(50)
    const history = new History(feed)

    expect(await history.read({ limit: 500 })).toHaveLength(50)
    await history.read({ limit: 1_000 })
    expect(feed).toHaveBeenCalledTimes(1)
})

test('reads that come together share their pages', async () => {
    const feed = feedOf(1_000)
    const history = new History(feed)
    await Promise.all([
        history.read({ limit: 300 }),
        history.read({ limit: 300 }),
    ])

    expect(feed).toHaveBeenCalledTimes(1)
})

test('catches up on what a closed stream missed', async () => {
    const history = new History(feedOf(100))
    await history.read({ limit: 10 })
    const later = new History(feedOf(120))
    later.bars = history.bars

    const missed = await later.newest()

    expect(missed.map(({ close }) => close)).toEqual(
        Array.from({ length: 21 }, (_, i) => 99 + i),
    )
})
