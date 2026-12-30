// The sign-in of the app, against the mock.
import { type Mock, startMock } from '@traderspost/mock'
import { createClient, type TradersPostClient } from '@traderspost/sdk'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { Session } from '../src/traderspost/session.ts'

const REDIRECT = 'http://127.0.0.1:8899/'

let mock: Mock
let client: TradersPostClient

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
})
afterEach(() => mock.close())

const sent = (broker: string) =>
    client.orders.create({
        id: mock.at(broker).id,
        body: {
            symbol: 'BTC-USD',
            assetClass: 'crypto',
            side: 'buy',
            orderType: 'market',
            quantity: '1',
        },
    })

test('who signs in without live trading can only trade on paper', async () => {
    expect((await sent('traderspost')).order.id).not.toBeNull()
    await expect(sent('coinbase')).rejects.toMatchObject({ status: 403 })
})
