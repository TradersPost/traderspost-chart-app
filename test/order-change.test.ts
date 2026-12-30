import { expect, test } from 'vitest'
import { changeOf } from '../src/desk/order-change.ts'
import { orderWith } from './orders.ts'

test('only what is another value is changed', () => {
    const order = orderWith({ limitPrice: '100' })
    const values = (limitPrice: string, timeInForce = 'day') =>
        Object.entries({ quantity: '10', limitPrice, timeInForce })

    expect(changeOf(order, values('100.00'))).toBeNull()
    expect(changeOf(order, values(' 101.5 '))).toEqual({ limitPrice: '101.5' })
    expect(changeOf(order, values('100', 'gtc'))).toEqual({
        timeInForce: 'gtc',
    })
})
