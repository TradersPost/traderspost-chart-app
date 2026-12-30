import { byId, el } from '../dom.ts'
import { capitalized, priceText } from '../format.ts'
import type { HeldPosition } from '../traderspost/book.ts'
import { type Parts, positionText, TYPE_NAMES } from './text.ts'
import type { Ticket } from './ticket.ts'

/** One with a `why` cannot be chosen, and says so. */
export interface MenuAction {
    parts: Parts
    why?: string
    run: () => void
}

/** A place of the page. */
export interface Place {
    x: number
    y: number
}

/** A list of actions at a place of the page. Each is `{ parts, why, run }`: one with a `why` cannot be chosen, and says so. */
export class Menu {
    menu = byId('menu')

    constructor() {
        this.menu.onkeydown = event => {
            const way = (
                { ArrowDown: 1, ArrowUp: -1 } as Record<string, number>
            )[event.key]
            if (way !== undefined) {
                event.preventDefault()
                const buttons = [
                    ...this.menu.querySelectorAll<HTMLElement>(
                        'button:enabled',
                    ),
                ]
                const next =
                    buttons.indexOf(document.activeElement as HTMLElement) + way
                buttons.at(next % buttons.length)?.focus()
            }
        }
    }

    /** `placed` gives the left and top edge from the width and height. */
    show(
        title: string,
        actions: MenuAction[],
        placed: (width: number, height: number) => [left: number, top: number],
    ): void {
        const { menu } = this
        menu.replaceChildren(
            el('p', { textContent: title }),
            ...actions.map(({ parts, why = '', run }) => {
                const button = el(
                    'button',
                    { type: 'button', role: 'menuitem', disabled: why !== '' },
                    ...parts,
                    why === ''
                        ? null
                        : el('span', { className: 'reason', textContent: why }),
                )
                button.addEventListener('click', () => {
                    menu.hidePopover()
                    run()
                })

                return button
            }),
        )
        menu.showPopover()
        const { width, height } = menu.getBoundingClientRect()
        const [left, top] = placed(width, height)
        menu.style.left = `${Math.max(8, Math.min(left, innerWidth - width - 8))}px`
        menu.style.top = `${Math.max(8, Math.min(top, innerHeight - height - 8))}px`
        menu.querySelector<HTMLElement>('button:enabled')?.focus()
    }
}

/** The orders that wait at a price of the chart. One on the other side of the market would fill at once or be refused, and is not offered. */
export class PriceMenu extends Menu {
    ticket: Ticket

    constructor(ticket: Ticket) {
        super()
        this.ticket = ticket
    }

    open(price: number, priceNow: number | null, { x, y }: Place): void {
        const { ticket } = this
        const types = ticket.startable()
        const orders: ['buy' | 'sell', 'limit' | 'stop', isAbove: boolean][] = [
            ['buy', 'limit', false],
            ['sell', 'stop', false],
            ['sell', 'limit', true],
            ['buy', 'stop', true],
        ]
        const offered = orders.filter(
            ([, type, isAbove]) =>
                types.includes(type) &&
                (priceNow === null || price > priceNow === isAbove),
        )
        if (offered.length === 0) {
            return
        }
        this.show(
            `${ticket.charted.symbol} at ${priceText(price)}`,
            offered.map(([side, type]) => ({
                parts: [
                    el('span', {
                        className: 'side',
                        textContent: capitalized(side),
                        data: { way: side === 'buy' ? 'up' : 'down' },
                    }),
                    ` ${TYPE_NAMES[type]} order`,
                ],
                run: () => ticket.start(side, type, price),
            })),
            (width, height) => [x - width - 16, y - height / 2],
        )
    }
}

/** What can be done with a position besides closing it. */
export class PositionMenu extends Menu {
    actionsOf: (position: HeldPosition) => MenuAction[]

    constructor(actionsOf: (position: HeldPosition) => MenuAction[]) {
        super()
        this.actionsOf = actionsOf
    }

    open(position: HeldPosition, { x, y }: Place): void {
        this.show(positionText(position), this.actionsOf(position), () => [
            x - 20,
            y + 14,
        ])
    }
}
