import type { BrokerCapabilities } from '@traderspost/sdk'
import { expect, test } from 'vitest'
import {
    draftOf,
    EMPTY,
    inputOf,
    type Known,
    type OrderFields,
    summaryOf,
    worthOf,
} from '../src/desk/order-rules.ts'
import type { Instrument } from '../src/traderspost/accounts.ts'
import { LONG } from './orders.ts'

const AAPL: Instrument = { symbol: 'AAPL', assetClass: 'us_equity', about: '' }
const BTC: Instrument = { symbol: 'BTC-USD', assetClass: 'crypto', about: '' }
const ALL = { hasExits: true, hasExtended: true }

const fieldsWith = (parts: Partial<OrderFields>): OrderFields => ({
    ...EMPTY,
    type: 'market',
    duration: 'day',
    ...parts,
})

const summary = (
    parts: Partial<OrderFields>,
    known: Partial<Known> = {},
    instrument = AAPL,
) => {
    const fields = fieldsWith(parts)

    return summaryOf(draftOf(instrument, fields, true), fields, {
        can: null,
        price: 100,
        pointValue: 1,
        buyingPower: 10_000,
        held: undefined,
        ...known,
    })
}

test('sends only the prices its type has', () => {
    const typed = { quantity: ' 5 ', limit: '99', stop: '101', distance: '2' }

    expect(inputOf(AAPL, fieldsWith({ ...typed, type: 'limit' }), ALL)).toEqual(
        {
            symbol: 'AAPL',
            assetClass: 'us_equity',
            side: 'buy',
            orderType: 'limit',
            quantity: '5',
            timeInForce: 'day',
            limitPrice: '99',
        },
    )
    expect(
        inputOf(
            AAPL,
            fieldsWith({ ...typed, type: 'trailing_stop', trail: 'percent' }),
            ALL,
        ),
    ).toMatchObject({ trailType: 'percent', trailPercent: '2' })
})

test('sends no exits and no extended hours where the broker takes none', () => {
    const fields = fieldsWith({ profit: '110', loss: '90', isExtended: true })

    expect(inputOf(AAPL, fields, ALL)).toMatchObject({
        extendedHours: true,
        takeProfit: { limitPrice: '110' },
        stopLoss: { stopPrice: '90' },
    })
    const input = inputOf(AAPL, fields, { hasExits: false, hasExtended: false })
    expect(input).not.toHaveProperty('extendedHours')
    expect(input).not.toHaveProperty('takeProfit')
    expect(input).not.toHaveProperty('stopLoss')
})

test('buys as many as lose no more than the risk', () => {
    expect(summary({ risk: '100', loss: '97' }).quantity).toBe('33')
    // For a sell order the stop loss is above.
    expect(summary({ side: 'sell', risk: '100', loss: '104' }).quantity).toBe(
        '25',
    )
    // The entry is the price of the order, and not that of the moment.
    expect(
        summary({ type: 'limit', limit: '98', risk: '100', loss: '96' })
            .quantity,
    ).toBe('50')
})

test('sizes coins in parts, as far as the broker takes them', () => {
    const can = {
        supportsFractional: true,
        fractionalMaxDecimals: 2,
    } as BrokerCapabilities

    expect(summary({ risk: '10', loss: '97' }, { can }, BTC).quantity).toBe(
        '3.33',
    )
})

test('says why a risk gives no quantity', () => {
    const noteOf = (...given: Parameters<typeof summary>) => {
        const { quantity, sizeNote } = summary(...given)
        expect(quantity).toBe('')

        return sizeNote
    }

    expect(noteOf({ risk: 'x' })).toMatch(/as a number/)
    expect(noteOf({ risk: '100' })).toMatch(/Set a stop loss/)
    expect(noteOf({ risk: '100', loss: '103' })).toMatch(/has to be below/)
    expect(noteOf({ risk: '1', loss: '97' })).toMatch(/would lose about 3\.00/)
    expect(noteOf({ risk: '100', loss: '97' }, { price: null })).toMatch(
        /Set the price of the order/,
    )
})

test('says what the exits come to', () => {
    const { profit, loss, sums } = summary({
        quantity: '10',
        profit: '106',
        loss: '98',
    })

    expect(profit).toBe(60)
    expect(loss).toBe(-20)
    expect(sums).toContainEqual(['Reward to risk', '3 to 1'])
    expect(sums).toContainEqual(['Estimated value', '1,000.00'])
})

test('warns of an exit on the wrong side', () => {
    const { warning, profit } = summary({
        quantity: '1',
        profit: '95',
        loss: '105',
    })

    expect(warning).toBe(
        'The take profit has to be above the price of the order. The stop loss has to be below the price of the order.',
    )
    expect(profit).toBeNull()
})

test('warns when an order costs more than there is, but not when it gets out', () => {
    const known = { buyingPower: 500 }

    expect(summary({ quantity: '10' }, known).warning).toMatch(
        /needs about 1,000\.00/,
    )
    expect(
        summary({ quantity: '10', side: 'sell' }, { ...known, held: LONG })
            .warning,
    ).toBe('')
})

test('has no worth in dollars for a pair that is not in dollars', () => {
    const fields = fieldsWith({ quantity: '2' })
    const known = {
        can: null,
        price: 100,
        pointValue: 1,
        buyingPower: null,
        held: undefined,
    }
    const at = (symbol: string) =>
        worthOf(draftOf({ ...BTC, symbol }, fields, true), 'market', known)(103)

    expect(at('BTC-USD')).toBe(6)
    expect(at('ETH-BTC')).toBeNull()
})
