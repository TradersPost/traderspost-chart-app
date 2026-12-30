import type { Order } from '@traderspost/sdk'
import { beforeEach, expect, test, vi } from 'vitest'
import { Confirmation } from '../src/desk/confirmation.ts'
import { Notice } from '../src/desk/notice.ts'
import { Trader } from '../src/desk/trader.ts'
import type { AccountBook } from '../src/traderspost/book.ts'
import { ACCOUNT, LONG, orderWith } from './orders.ts'

/** What the broker says to whatever is sent. */
const broker = vi.hoisted(() => ({ order: null as Order | null }))
vi.mock('../src/traderspost/client.ts', () => {
    const answer = async () => ({ order: broker.order, warnings: [] })
    const preview = async () => ({
        order: null,
        wouldClose: LONG,
        warnings: [],
        blockedBy: [],
    })

    return {
        traderspost: {
            orders: {
                previewCreate: preview,
                create: answer,
                previewModify: preview,
                modify: answer,
            },
            positions: { previewClose: preview, close: answer },
        },
    }
})

const book = {
    account: ACCOUNT,
    positions: new Map(),
    orders: new Map(),
    link: 'live',
    load: vi.fn(),
    sent: vi.fn(),
    modified: vi.fn(),
    priceOf: () => 100,
    profitOf: () => 0,
    exitedBy: () => null,
}
const onSent = vi.fn()

beforeEach(() => vi.clearAllMocks())

test.each<[string, (trader: Trader) => void]>([
    [
        'a new order',
        trader =>
            trader.order(
                { symbol: 'AAPL', side: 'buy', orderType: 'market' },
                onSent,
            ),
    ],
    ['a change', trader => trader.modify(orderWith({}), { limitPrice: '101' })],
    ['a close', trader => trader.close(LONG)],
])('%s that the broker rejects is not told as sent', async (_, start) => {
    broker.order = orderWith({
        status: 'rejected',
        rejectReason: 'Not enough buying power.',
    })
    const notice = new Notice()
    const say = vi.spyOn(notice, 'say')
    const confirmation = new Confirmation(
        book as unknown as AccountBook,
        notice,
    )
    start(new Trader(book as unknown as AccountBook, confirmation))
    await vi.waitFor(() => expect(confirmation.asked?.step).toBe('ready'))
    await confirmation.send()

    expect(confirmation.asked?.notes).toEqual([
        {
            kind: 'stop',
            title: 'This was not accepted',
            texts: ['Not enough buying power.'],
        },
    ])
    expect(say).not.toHaveBeenCalled()
    expect(onSent).not.toHaveBeenCalled()
    expect(book.sent).not.toHaveBeenCalled()
    expect(book.modified).not.toHaveBeenCalled()
    expect(book.load).toHaveBeenCalledOnce()
})
