// The mock behind the real SDK: what it answers is read by the SDK as an answer of TradersPost is.
import { createClient, type TradersPostClient } from '@traderspost/sdk'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { type Mock, startMock } from '../mock/server.ts'
import { Session } from '../src/traderspost/session.ts'

const REDIRECT = 'http://127.0.0.1:8899/'

let mock: Mock
let client: TradersPostClient
let id: string

function storage(): Storage {
    const kept = new Map<string, string>()

    return {
        getItem: (key: string) => kept.get(key) ?? null,
        setItem: (key: string, value: string) => void kept.set(key, value),
        removeItem: (key: string) => void kept.delete(key),
    } as Storage
}

/** Signs in as the app does, and allows it on the page of the mock. */
async function signIn(): Promise<Session> {
    const session = new Session(mock.url, {
        tab: storage(),
        browser: storage(),
    })
    const page = await fetch(await session.start(REDIRECT, false))
    const [, allow = ''] = /href="([^"]+)">Allow/.exec(await page.text()) ?? []
    await session.finish(allow.replaceAll('&amp;', '&'))

    return session
}

beforeEach(async () => {
    mock = await startMock()
    const session = await signIn()
    client = createClient({
        baseUrl: mock.url,
        tokenProvider: () => session.token(),
    })
    id = mock.accounts.paper.id
})
afterEach(() => mock.close())

const buy = { symbol: 'BTC-USD', assetClass: 'crypto', side: 'buy' } as const

test('a preview sends nothing', async () => {
    const { order, estimated } = await client.orders.previewCreate({
        id,
        body: { ...buy, orderType: 'market', quantity: '0.5' },
    })

    expect(order?.id).toBeNull()
    expect(Number(estimated?.notional)).toBeGreaterThan(0)
    expect((await client.orders.list({ id })).data).toEqual([])
})

test('an entry that fills opens a position and starts its exits', async () => {
    await client.orders.create({
        id,
        body: {
            ...buy,
            orderType: 'market',
            quantity: '0.5',
            takeProfit: { limitPrice: '900000' },
            stopLoss: { stopPrice: '1' },
        },
    })
    const [position] = (await client.positions.list({ id })).data
    const [order] = (await client.orders.list({ id, status: 'open' })).data

    expect(position).toMatchObject({ side: 'long', quantity: '0.5' })
    expect(order?.status).toBe('filled')
    expect(order?.legs.map(({ status }) => status)).toEqual(['new', 'new'])
})

test('an order can be changed and canceled', async () => {
    const { order } = await client.orders.create({
        id,
        body: { ...buy, orderType: 'limit', quantity: '1', limitPrice: '10' },
    })
    const orderId = order.id ?? ''
    const changed = await client.orders.modify({
        id,
        orderId,
        body: { limitPrice: '20' },
    })
    await client.orders.cancel({ id, orderId })

    expect(changed.order.limitPrice).toBe('20')
    expect(mock.accounts.paper.broker.order(orderId)?.status).toBe('canceled')
})

test('closing a position gets the account back to cash', async () => {
    await client.orders.create({
        id,
        body: { ...buy, orderType: 'market', quantity: '1' },
    })
    await client.positions.close({ id, symbol: 'BTC-USD' })
    const account = await client.connectionAccounts.getBrokerAccount({ id })

    expect((await client.positions.list({ id })).data).toEqual([])
    expect(account.equity).toBe(account.cash)
})

test('live trading needs a permission of its own', async () => {
    await expect(
        client.orders.create({
            id: mock.accounts.live.id,
            body: { ...buy, orderType: 'market', quantity: '1' },
        }),
    ).rejects.toMatchObject({ status: 403 })
})

test('pages of bars join without a gap', async () => {
    const asked = { id, symbol: 'AAPL', timeframe: '5m' } as const
    const newest = await client.bars.list({ ...asked, limit: 100 })
    const older = await client.bars.list({
        ...asked,
        limit: 100,
        end: newest.olderEnd?.toISOString() ?? '',
    })
    const both = await client.bars.list({ ...asked, limit: 200 })
    const times = [...older.data, ...newest.data].map(({ time }) => +time)

    expect(times).toEqual(both.data.map(({ time }) => +time))
})

test('changes come over the stream, in order', async () => {
    const seen: string[] = []
    const stream = client.stream({
        subscriptions: [{ channels: ['orders', 'positions'], accounts: [id] }],
    })
    const isDone = new Promise<void>(resolve =>
        stream.on('*', event => {
            if (event.type === 'subscribed') {
                mock.accounts.paper.broker.send({
                    symbol: 'BTC-USD',
                    side: 'buy',
                    order_type: 'market',
                    quantity: '1',
                })
            } else if (event.type === 'order') {
                seen.push(`${event.type} ${event.seq} ${event.order.status}`)
            } else if (event.type === 'position') {
                seen.push(`${event.type} ${event.seq}`)
                resolve()
            }
        }),
    )
    const running = stream.start()
    await isDone
    stream.close()
    await running

    expect(seen).toEqual(['order 1 new', 'order 2 filled', 'position 1'])
})
