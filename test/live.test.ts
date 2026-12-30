// @vitest-environment jsdom
import type { StreamEvent } from '@traderspost/sdk'
import { beforeEach, expect, test, vi } from 'vitest'
import { LiveStream } from '../src/traderspost/live.ts'

/** The stream of the SDK, of which a test says the events. */
const { sdk } = vi.hoisted(() => ({
    sdk: {
        say: (_event: unknown) => {},
        resync: vi.fn(),
        unsubscribe: vi.fn(),
        subscribe: vi.fn(),
    },
}))
vi.mock('../src/traderspost/client.ts', () => ({
    traderspost: {
        stream: () => ({
            on: (_type: string, listener: (event: unknown) => void) => {
                sdk.say = listener
            },
            subscribe: (request: unknown) => {
                sdk.subscribe(request)

                return { id: 1, unsubscribe: sdk.unsubscribe }
            },
            resync: sdk.resync,
            start: () => new Promise(() => {}),
        }),
    },
}))

const on = {
    orders: vi.fn(),
    positions: vi.fn(),
    order: vi.fn(),
    position: vi.fn(),
    missed: vi.fn(),
    link: vi.fn(),
}
const say = (event: Record<string, unknown>) =>
    sdk.say({
        endpoint: 'trading',
        connectionAccountId: 'one',
        ...event,
    } as unknown as StreamEvent)
const snapshot = (parts: Record<string, unknown>) =>
    say({
        type: 'snapshot',
        stream: 'orders',
        seq: 5,
        part: 1,
        parts: 1,
        reason: 'subscribe',
        ...parts,
    })

beforeEach(() => {
    vi.clearAllMocks()
    new LiveStream().trades('one', on)
})

test('a snapshot in parts is told when it is whole', () => {
    snapshot({ parts: 2, data: ['a'] })
    expect(on.orders).not.toHaveBeenCalled()
    snapshot({ part: 2, parts: 2, data: ['b'] })

    expect(on.orders).toHaveBeenCalledWith(['a', 'b'])
})

test('a number that was skipped is a change that was missed', () => {
    snapshot({ data: [] })
    say({ type: 'order', seq: 6, order: 'six' })
    expect(on.missed).not.toHaveBeenCalled()
    say({ type: 'order', seq: 8, order: 'eight' })

    expect(on.order).toHaveBeenCalledTimes(2)
    expect(on.missed).toHaveBeenCalledTimes(1)
    expect(sdk.resync).toHaveBeenCalledTimes(1)
})

test('orders and positions are numbered on their own', () => {
    snapshot({ data: [] })
    snapshot({ stream: 'positions', seq: 40, data: [] })
    say({ type: 'order', seq: 6, order: {} })
    say({ type: 'position', seq: 41, position: {} })

    expect(on.missed).not.toHaveBeenCalled()
})

test('what is of another account is not told', () => {
    say({ type: 'order', seq: 1, order: {}, connectionAccountId: 'two' })

    expect(on.order).not.toHaveBeenCalled()
})

test('a connection that is lost and back starts to count anew', () => {
    snapshot({ data: [] })
    say({ type: 'stream.reconnecting' })
    expect(on.link).toHaveBeenLastCalledWith('lost')
    say({
        type: 'subscribed',
        accounts: [{ connectionAccountId: 'one', state: 'active' }],
    })
    expect(on.link).toHaveBeenLastCalledWith('live')
    say({ type: 'order', seq: 90, order: {} })

    expect(on.missed).not.toHaveBeenCalled()
})

test('a broker that streams no quotes leaves them to TradersPost', () => {
    const onQuote = vi.fn()
    new LiveStream().quotes('one', ['ESH2027'], onQuote)

    expect(sdk.subscribe).toHaveBeenLastCalledWith(
        expect.objectContaining({
            sources: ['traderspost'],
            symbols: ['ESH2027'],
        }),
    )
    const data = { symbol: 'ESH2027', last: '7469' }
    sdk.say({
        endpoint: 'market',
        type: 'quote',
        source: { source: 'traderspost' },
        data,
    })
    expect(onQuote).toHaveBeenCalledWith(data)
})
