import type { BrokerCapabilities, ConnectionAccount } from '@traderspost/sdk'
import { expect, test, vi } from 'vitest'
import { accountsOf } from '../src/traderspost/accounts.ts'
import { LiveStream } from '../src/traderspost/live.ts'

type Can = Pick<
    BrokerCapabilities,
    'assetClasses' | 'historicalBarAssetClasses' | 'liveBarAssetClasses'
>
const brokers: Record<string, Can> = {
    'no bars': {
        assetClasses: ['futures'],
        historicalBarAssetClasses: [],
        liveBarAssetClasses: [],
    },
    'only past bars': {
        assetClasses: ['index_options'],
        historicalBarAssetClasses: ['index_options', 'index'],
        liveBarAssetClasses: [],
    },
    'all bars': {
        assetClasses: ['crypto'],
        historicalBarAssetClasses: ['crypto'],
        liveBarAssetClasses: ['crypto'],
    },
}

vi.mock('../src/traderspost/client.ts', () => ({
    traderspost: {
        connectionAccounts: {
            async *listAll() {
                for (const name of Object.keys(brokers)) {
                    yield {
                        id: name,
                        name,
                        broker: name,
                        brokerId: name,
                        brokerSlug: name,
                        mode: 'paper',
                    } as ConnectionAccount
                }
            },
        },
        brokers: {
            getCapabilities: async ({ id }: { id: string }) => brokers[id],
        },
    },
}))

test('offers what a broker trades, and charts what it has bars of', async () => {
    const accounts = await accountsOf(new LiveStream(), [])

    expect(
        accounts.map(({ broker, classes, feeds }) => [
            broker,
            classes,
            feeds.map(({ label }) => label),
        ]),
    ).toEqual([
        ['no bars', ['futures'], ['TradersPost']],
        [
            'only past bars',
            ['index_options', 'index'],
            ['only past bars', 'TradersPost'],
        ],
        // It has a stream, and not for this account.
        ['all bars', ['crypto'], ['TradersPost']],
    ])
})
