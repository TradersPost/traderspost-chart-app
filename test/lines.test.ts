import { expect, test } from 'vitest'
import type { Draft } from '../src/desk/ticket.ts'
import {
    entryLines,
    exitLines,
    orderLines,
    positionLine,
} from '../src/trades/lines.ts'
import { LONG, orderWith } from './orders.ts'

const linesOf = (
    parts: Parameters<typeof orderWith>[0],
    exited: typeof LONG | null = null,
) =>
    orderLines(orderWith(parts), {
        exited,
        canEdit: () => false,
        canTrade: true,
        profitAt: price => (price - 100) * 10,
    })

test('an order has a line for each price it waits at', () => {
    const lines = linesOf({
        type: 'stop_limit',
        stopPrice: '105',
        limitPrice: '106',
    })

    expect(lines.map(({ price, text }) => [price, text])).toEqual([
        [105, 'Buy 10 stop @ 105.00'],
        [106, 'Buy 10 limit @ 106.00'],
    ])
})

test('what gets out of a position says what it makes', () => {
    const [profit] = linesOf({ side: 'sell', limitPrice: '110' }, LONG)
    const [loss] = linesOf(
        { side: 'sell', type: 'stop', stopPrice: '95' },
        LONG,
    )

    expect(profit?.text).toBe('Take profit 10 @ 110.00')
    expect(profit?.profit?.text).toBe('+100.00')
    expect(loss?.text).toBe('Stop loss 10 @ 95.00')
    expect(loss?.profit?.text).toBe('−50.00')
})

test('a limit that gives up a loss is no take profit', () => {
    const [line] = linesOf({ side: 'sell', limitPrice: '90' }, LONG)

    expect(line?.text).toBe('Sell 10 limit @ 90.00')
    expect(line?.profit).toBeNull()
})

test('only what was not filled yet is still to come', () => {
    const [line] = linesOf({ limitPrice: '90', filledQuantity: '4' })

    expect(line?.text).toBe('Buy 6 limit @ 90.00')
})

test('nothing can be closed where trading is not allowed', () => {
    const line = positionLine(LONG, 12, { hasMore: false, canTrade: false })

    expect(line.exit).toBeNull()
    expect(line.text).toBe('Long 10 @ 100.00')
})

const DRAFT: Draft & { entry: number } = {
    symbol: 'AAPL',
    assetClass: 'us_equity',
    side: 'sell',
    quantity: 10,
    stop: null,
    limit: 100,
    entry: 100,
    valueCurrency: 'USD',
    hasExits: true,
    profit: 90,
    loss: null,
}

test('the entry of a new order stays between its exits', () => {
    const [entry] = entryLines({ ...DRAFT, loss: 104 }, 0.01)

    expect(entry?.handle?.between).toEqual({ low: 90, high: 104 })
})

test('an exit that is not set yet is a label on its side of the entry', () => {
    const [profit, loss] = exitLines(DRAFT, {
        step: 0.01,
        profitAt: price => (100 - price) * 10,
    })

    expect(profit?.profit?.text).toBe('+100.00')
    expect(loss).toMatchObject({ isGhost: true, price: 100, exit: null })
    // Up on the screen, as the stop loss of a sale is above it.
    expect(loss?.offset).toBeLessThan(0)
})
