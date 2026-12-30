// @vitest-environment jsdom
import { expect, test } from 'vitest'
import { factsOf, historyOf, linkedTo } from '../src/desk/OrderDialog.tsx'
import { orderWith } from './orders.ts'

test('says only what the order has', () => {
    const names = factsOf(
        orderWith({ limitPrice: '99.5', fees: '1.2', feeCurrency: 'USD' }),
    ).map(({ name, value }) => `${name}: ${value}`)

    expect(names).toContain('Limit price: 99.50')
    expect(names).toContain('Fees: 1.20 USD')
    expect(names.join()).not.toMatch(/Stop price|Strike|Your ID/)
})

test('tells what happened from first to last', () => {
    const at = (hour: number) => new Date(Date.UTC(2027, 0, 4, hour))

    expect(
        historyOf(
            orderWith({
                status: 'rejected',
                createdAt: at(15),
                submittedAt: at(16),
                failedAt: at(17),
            }),
        ).map(({ name }) => name),
    ).toEqual(['Created', 'Accepted', 'Rejected'])
})

test('finds the entry, the other exit, and the order it replaced', () => {
    const entry = orderWith({ id: 'entry' })
    const profit = orderWith({ id: 'profit', parentOrderId: 'entry' })
    const loss = orderWith({
        id: 'loss',
        parentOrderId: 'entry',
        replaces: 'old',
    })
    const old = orderWith({ id: 'old' })
    const all = [entry, profit, loss, old, orderWith({ id: 'other' })]
    const idsWith = (one: typeof entry) =>
        linkedTo(one, all).map(({ id }) => id)

    expect(idsWith(entry)).toEqual(['profit', 'loss'])
    expect(idsWith(loss)).toEqual(['entry', 'profit', 'old'])
})
