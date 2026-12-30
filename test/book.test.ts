// @vitest-environment jsdom
import { beforeEach, expect, test, vi } from 'vitest'
import { AccountBook } from '../src/traderspost/book.ts'
import type { LiveStream } from '../src/traderspost/live.ts'
import { profitAt } from '../src/traderspost/profit.ts'
import { priceIn } from '../src/traderspost/quotes.ts'
import { ACCOUNT, LONG, orderWith } from './orders.ts'

vi.mock('../src/traderspost/client.ts', () => ({ traderspost: {} }))

let book: AccountBook

beforeEach(() => {
    book = new AccountBook({ trading: new Set() } as unknown as LiveStream)
    book.account = ACCOUNT
})

test('a profit goes by the side, the size and the worth of a point', () => {
    const future = { ...LONG, quantity: '2', pointValue: '50' }

    expect(profitAt(LONG, 103)).toBe(30)
    expect(profitAt(future, 103)).toBe(300)
    expect(profitAt({ ...future, side: 'short' }, 103)).toBe(-300)
})

test('a profit that cannot be worked out is what the broker said', () => {
    const unknown = { ...LONG, pointValue: null, unrealizedPl: '12.5' }
    book.priced('AAPL', 103)

    expect(book.profitOf(unknown)).toBe(12.5)
    expect(book.profitOf(LONG)).toBe(30)
})

test('knows which orders get out of a position', () => {
    const stop = orderWith({ id: 's', side: 'sell', stopPrice: '95' })
    const more = orderWith({ id: 'm', limitPrice: '95' })
    const turn = orderWith({ id: 't', side: 'sell', quantity: '20' })
    book.positions.set('us_equity AAPL', LONG)
    book.keepOrders([stop, more, turn])

    expect(book.exitedBy(stop)?.quantity).toBe('10')
    expect(book.exitedBy(more)).toBeNull()
    // More than is held turns the position around.
    expect(book.exitedBy(turn)).toBeNull()
})

test('an exit of an entry that waits is not one of the position', () => {
    const entry = orderWith({ id: 'entry', limitPrice: '90' })
    const exit = orderWith({
        id: 'exit',
        side: 'sell',
        status: 'held',
        stopPrice: '85',
        parentOrderId: 'entry',
    })
    book.positions.set('us_equity AAPL', LONG)
    book.keepOrders([entry, exit])

    expect(book.exitsOf(LONG)).toEqual([])
})

test('an answer to a change does not undo what the stream told since', () => {
    const before = orderWith({ limitPrice: '90' })
    const told = orderWith({ limitPrice: '92', filledQuantity: '5' })
    book.keepOrders([before])
    book.keepOrders([told])
    book.modified(before, {
        previousOrderId: 'order',
        orderId: 'order',
        order: orderWith({ limitPrice: '92' }),
    } as Parameters<AccountBook['modified']>[1])

    expect(book.orders.get('order')).toBe(told)
})

test('a quote is worth its last trade, unless the market has passed it', () => {
    const quote = { last: '100', bid: '99', ask: '101', mark: '100' }

    expect(priceIn(quote)).toBe(100)
    expect(priceIn({ ...quote, bid: '102', ask: '103' })).toBe(102)
    expect(priceIn({ ...quote, bid: '96', ask: '97' })).toBe(97)
    expect(priceIn({ ...quote, last: null, mark: null })).toBe(99)
    expect(priceIn({ last: null, mark: null, bid: null, ask: null })).toBeNull()
})
