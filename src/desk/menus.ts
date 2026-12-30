import type { OrderSide } from '@traderspost/sdk'
import { priceText } from '../format.ts'
import type { HeldPosition } from '../traderspost/book.ts'
import { positionText, TYPE_NAMES } from './text.ts'
import type { Ticket } from './ticket.ts'

/** One with a `why` cannot be chosen, and says so. */
export interface MenuAction {
    label: string
    /** Of the order it starts. */
    side?: OrderSide
    why?: string
    run: () => void
}

/** A place of the page. */
export interface Place {
    x: number
    y: number
}

export interface Menu {
    title: string
    actions: MenuAction[]
    /** Its left and top edge, from its width and height. */
    placed: (width: number, height: number) => [left: number, top: number]
}

/** The orders that wait at a price of the chart. One on the other side of the market would fill at once or be refused, and is not offered. */
export function priceMenu(
    ticket: Ticket,
    price: number,
    { x, y }: Place,
): Menu {
    const types = ticket.startable()
    const { chartedPrice: priceNow } = ticket
    const orders: [OrderSide, 'limit' | 'stop', isAbove: boolean][] = [
        ['buy', 'limit', false],
        ['sell', 'stop', false],
        ['sell', 'limit', true],
        ['buy', 'stop', true],
    ]

    return {
        title: `${ticket.charted.symbol} at ${priceText(price)}`,
        actions: orders
            .filter(
                ([, type, isAbove]) =>
                    types.includes(type) &&
                    (priceNow === null || price > priceNow === isAbove),
            )
            .map(([side, type]) => ({
                label: `${TYPE_NAMES[type]} order`,
                side,
                run: () => ticket.start(side, type, price),
            })),
        placed: (width, height) => [x - width - 16, y - height / 2],
    }
}

/** What can be done with a position besides closing it. */
export const positionMenu = (
    position: HeldPosition,
    actions: MenuAction[],
    { x, y }: Place,
): Menu => ({
    title: positionText(position),
    actions,
    placed: () => [x - 20, y + 14],
})
