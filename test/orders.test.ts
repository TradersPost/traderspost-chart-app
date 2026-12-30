import { expect, test } from 'vitest'
import { exitKind, workingIn } from '../src/traderspost/orders.ts'
import { LONG, orderWith } from './orders.ts'

test('the exits of a filled entry are what still works', () => {
    const profit = orderWith({ id: 'profit', limitPrice: '110' })
    const loss = orderWith({ id: 'loss', type: 'stop', stopPrice: '95' })
    const entry = orderWith({
        id: 'entry',
        status: 'filled',
        filledAt: new Date(),
        legs: [profit, loss],
    })

    expect(workingIn(entry)).toEqual([profit, loss])
    expect(workingIn({ ...entry, legs: [] })).toEqual([])
})

test('an order is an exit only of a position it gets out of', () => {
    const profit = orderWith({ side: 'sell', limitPrice: '110' })
    const loss = orderWith({ side: 'sell', type: 'stop', stopPrice: '95' })

    expect(exitKind(profit, LONG)).toBe('profit')
    expect(exitKind(loss, LONG)).toBe('loss')
    expect(exitKind(profit, null)).toBeNull()
    expect(exitKind({ ...profit, limitPrice: '90' }, LONG)).toBeNull()
})
