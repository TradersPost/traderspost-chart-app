import type { HeldPosition } from '@traderspost/accounts'
import { positionText, priceText, TYPE_NAMES } from '@traderspost/accounts/text'
import type { Place } from '@traderspost/chart'
import type { PositionAction } from '@traderspost/orders'
import { actionText } from '@traderspost/orders/text'
import type { OrderSide } from '@traderspost/sdk'
import type { ChartTicket } from './ticket.ts'

/** One with a `why` cannot be chosen, and says so. */
export interface MenuAction {
    label: string
    /** Of the order it starts. */
    side?: OrderSide
    why?: string
    run: () => void
}

export interface Menu {
    title: string
    actions: MenuAction[]
    /** Its left and top edge, from its width and height. */
    placed: (width: number, height: number) => [left: number, top: number]
}

/** The orders that wait at a price of the chart. One on the other side of the market would fill at once or be refused, and is not offered. */
export function priceMenu(
    ticket: ChartTicket,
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
    actions: PositionAction[],
    { x, y }: Place,
): Menu => ({
    title: positionText(position),
    actions: actions.map(action => {
        const [label, why] = actionText(action)

        return { label, why, run: action.run }
    }),
    placed: () => [x - 20, y + 14],
})
