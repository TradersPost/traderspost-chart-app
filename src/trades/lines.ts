import type { Order } from '@traderspost/sdk'
import type { Draft, DraftPrice } from '../desk/ticket.ts'
import { amountText, capitalized, moneyText, priceText } from '../format.ts'
import type { HeldPosition } from '../traderspost/book.ts'
import type { EditableField } from '../traderspost/capabilities.ts'

export const COLORS = {
    up: '#089981',
    down: '#f23645',
    order: '#33a5f2',
    text: '#ffffff',
    card: '#151f27',
    line: '#233644',
}
export const FONT = '12px ui-sans-serif, system-ui, sans-serif'
/** The arrow of a fill, and how far it stays from its bar. */
export const ARROW = { width: 10, height: 9, gap: 5 }

/** What a button on the chart is for. One of these is there. */
export interface Exit {
    order?: Order
    position?: HeldPosition
    draft?: DraftPrice
    /** The price to start an order at. */
    add?: number
    /** The position to do something else with. */
    more?: HeldPosition
}

/** What a label is dragged for: the price of an order that was sent, or of the one that is being written. */
export interface Drag {
    order?: Order
    field?: 'stopPrice' | 'limitPrice'
    draft?: DraftPrice
    step?: number
    between?: { low: number; high: number }
    isUp?: boolean
    entry?: number
}

interface Pill {
    text: string
    color: string
}

/** A line at a price, with its label. */
export interface Line extends Pill {
    price: number
    /** How far from its price the label is drawn. */
    offset?: number
    /** Only a label, for a price that is not set yet. */
    isGhost?: boolean
    isDashed: boolean
    exit: Exit | null
    more?: Exit | null
    handle?: Drag | null
    profit: Pill | null
}

/** What was bought or sold. */
export interface Fill {
    time: number
    price: number
    isBuy: boolean
    text: string
}

export function positionLine(
    position: HeldPosition,
    profit: number | null,
    { hasMore, canTrade }: { hasMore: boolean; canTrade: boolean },
): Line {
    return {
        exit: canTrade ? { position } : null,
        more: hasMore ? { more: position } : null,
        price: Number(position.averageEntryPrice),
        isDashed: false,
        color: position.side === 'short' ? COLORS.down : COLORS.up,
        text: `${capitalized(position.side)} ${amountText(position.quantity)} @ ${priceText(position.averageEntryPrice ?? '')}`,
        profit: profitPill(profit),
    }
}

export const profitPill = (profit: number | null): Pill | null =>
    profit === null
        ? null
        : {
              // No currency sign: the API does not say the currency of every broker.
              text: `${profit < 0 ? '−' : '+'}${moneyText(profit)}`,
              color: profit < 0 ? COLORS.down : COLORS.up,
          }

/**
 * A line for each price an order waits at: a stop limit order has two. `canEdit(field)` says whether it can be dragged, `exited` is the
 * position the order gets out of, or null, and `profitAt(price)` what that makes.
 */
export function orderLines(
    order: Order,
    {
        canEdit,
        canTrade,
        exited,
        profitAt,
    }: {
        canEdit: (field: EditableField) => boolean
        canTrade: boolean
        exited: HeldPosition | null
        profitAt: (price: number) => number | null
    },
): Line[] {
    const left = Number(order.quantity) - Number(order.filledQuantity)
    const size =
        order.notional === null
            ? amountText(left)
            : `$${priceText(order.notional)}`
    const entry = exited?.averageEntryPrice ?? null
    // A limit that gives up a loss is no take profit.
    const isProfit =
        exited !== null &&
        order.type === 'limit' &&
        (entry === null ||
            (exited.side === 'long'
                ? Number(order.limitPrice) > Number(entry)
                : Number(order.limitPrice) < Number(entry)))
    const isLoss = exited !== null && order.stopPrice !== null
    const nameOf = (kind: string) =>
        isProfit
            ? `Take profit ${size}`
            : isLoss
              ? `Stop loss ${kind === 'limit' ? 'limit ' : ''}${size}`
              : `${capitalized(order.side)} ${size} ${kind}`

    return (
        [
            ['stop', 'stopPrice'],
            ['limit', 'limitPrice'],
        ] as const
    ).flatMap(([kind, field]): Line[] => {
        const price = order[field]
        if (price === null) {
            return []
        }

        return [
            {
                price: Number(price),
                isDashed: true,
                color: isProfit
                    ? COLORS.up
                    : isLoss
                      ? COLORS.down
                      : COLORS.order,
                exit: order.id === null || !canTrade ? null : { order },
                handle: canEdit(field) ? { order, field } : null,
                text: `${canEdit(field) ? '↕ ' : ''}${nameOf(kind)} @ ${priceText(price)}`,
                profit:
                    isProfit || (isLoss && kind === 'stop')
                        ? profitPill(profitAt(Number(price)))
                        : null,
            },
        ]
    })
}

/** How far the labels of exits that are not set yet stay from the price they start at. */
export const GHOST_GAP = 11

/** The prices the order that is being written waits for, which are dragged like those of an order that was sent. */
export const entryLines = (draft: Draft, step: number): Line[] =>
    (['stop', 'limit'] as const).flatMap(name => {
        const price = draft[name]

        return price === null
            ? []
            : [
                  {
                      price,
                      isDashed: true,
                      color: COLORS.order,
                      exit: { draft: name },
                      handle: { draft: name, step, between: roomOf(draft) },
                      text: `↕ New ${draft.side} ${name} @ ${priceText(price)}`,
                      profit: null,
                  },
              ]
    })

/** Between which of its exits the entry of an order stays. */
export function roomOf({ side, profit, loss }: Draft): {
    low: number
    high: number
} {
    const [low, high] = side === 'buy' ? [loss, profit] : [profit, loss]

    return { low: low ?? 0, high: high ?? Infinity }
}

/** The exits of the order that is being written: a line for each that is set, and a label to drag one from for each that is not. */
export function exitLines(
    draft: Draft & { entry: number },
    {
        step,
        profitAt,
    }: { step: number; profitAt: (price: number) => number | null },
): Line[] {
    return (['profit', 'loss'] as const).map(name => {
        const price = draft[name]
        const isUp = (name === 'profit') === (draft.side === 'buy')
        const title = name === 'profit' ? 'take profit' : 'stop loss'

        return {
            price: price ?? draft.entry,
            offset: price === null ? (isUp ? -GHOST_GAP : GHOST_GAP) : 0,
            isGhost: price === null,
            isDashed: true,
            color: name === 'profit' ? COLORS.up : COLORS.down,
            exit: price === null ? null : { draft: name },
            handle: { draft: name, isUp, entry: draft.entry, step },
            text:
                price === null
                    ? `↕ Add ${title}`
                    : `↕ New ${title} @ ${priceText(price)}`,
            profit:
                price === null || draft.quantity === null
                    ? null
                    : profitPill(profitAt(price)),
        }
    })
}

/** What an exit button is on, to tell whether it is still the same one. */
export const keyOfExit = (exit: Exit | null | undefined): string | undefined =>
    exit?.add !== undefined
        ? 'add'
        : exit?.more !== undefined
          ? `more ${exit.more.symbol}`
          : exit?.order !== undefined
            ? `order ${exit.order.id}`
            : exit?.position !== undefined
              ? `position ${exit.position.symbol}`
              : exit?.draft

export const fillOf = (order: Order): Fill => ({
    time: order.filledAt?.getTime() ?? 0,
    price: Number(order.averageFillPrice),
    isBuy: order.side === 'buy',
    text: `${order.side === 'buy' ? 'Bought' : 'Sold'} ${amountText(order.filledQuantity)} @ ${priceText(order.averageFillPrice ?? '')}`,
})
