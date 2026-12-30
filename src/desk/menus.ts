import { priceText, TYPE_NAMES } from '@traderspost/accounts/text'
import type { Place } from '@traderspost/chart'
import type { Menu } from '@traderspost/orders/text'
import type { OrderSide } from '@traderspost/sdk'
import type { ChartTicket } from './ticket.ts'

/** The orders that wait at a price of the chart. One on the other side of the market would fill at once or be refused, and is not offered. */
export function priceMenu(
    ticket: ChartTicket,
    price: number,
    { x, y }: Place,
    onAlert: () => void,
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
        actions: [
            ...orders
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
            // It waits for a rise or a fall from the price of now.
            ...(priceNow === null || priceNow === price
                ? []
                : [{ label: 'Price alert', run: onAlert }]),
        ],
        placed: (width, height) => [x - width - 16, y - height / 2],
    }
}
