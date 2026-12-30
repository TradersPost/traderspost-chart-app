import type { Order } from '@traderspost/sdk'
import type { Account } from '../src/traderspost/accounts.ts'
import type { HeldPosition } from '../src/traderspost/book.ts'

/** An order for a test, with only what matters to it. */
export const orderWith = (parts: Partial<Order>): Order =>
    ({
        id: 'order',
        symbol: 'AAPL',
        assetClass: 'us_equity',
        side: 'buy',
        type: 'limit',
        status: 'new',
        quantity: '10',
        filledQuantity: '0',
        notional: null,
        limitPrice: null,
        stopPrice: null,
        trailType: null,
        trailPrice: null,
        trailPercent: null,
        timeInForce: 'day',
        averageFillPrice: null,
        createdAt: new Date('2027-01-04T15:00:00Z'),
        submittedAt: null,
        filledAt: null,
        canceledAt: null,
        expiredAt: null,
        failedAt: null,
        replacedAt: null,
        parentOrderId: null,
        legs: [],
        ...parts,
    }) as Order

export const LONG: HeldPosition = {
    symbol: 'AAPL',
    assetClass: 'us_equity',
    side: 'long',
    quantity: '10',
    averageEntryPrice: '100',
    pointValue: '1',
    valueCurrency: 'USD',
}

export const ACCOUNT: Account = {
    key: 'account1',
    id: 'one',
    broker: 'Broker',
    brokerId: 'broker',
    brokerSlug: 'alpaca',
    mode: 'paper',
    enabled: true,
    isLocked: false,
    canTrade: true,
    label: 'Paper',
    classes: ['us_equity'],
    feeds: [{ name: 'traderspost', label: 'TradersPost' }],
}
