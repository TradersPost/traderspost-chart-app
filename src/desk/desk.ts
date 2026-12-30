// The account's positions and orders under the chart, the order form beside it, and the one way anything is sent: a confirmation.
import type { Order } from '@traderspost/sdk'
import type { Instrument } from '../traderspost/accounts.ts'
import type { AccountBook, HeldPosition } from '../traderspost/book.ts'
import {
    Capabilities,
    type EditableField,
    type OrderChange,
} from '../traderspost/capabilities.ts'
import { BalanceStrip } from './balance-strip.ts'
import { BookTable } from './book-table.ts'
import type { MenuAction, Place } from './menus.ts'
import { OrderEditor } from './order-editor.ts'
import { PositionActions } from './position-actions.ts'
import { Ticket, type TicketOptions } from './ticket.ts'
import { Trader } from './trader.ts'

export interface Desk {
    ticket: Ticket
    canEdit: (order: Order, field: EditableField) => boolean
    actionsOf: (position: HeldPosition) => MenuAction[]
    edit: (order: Order) => void
    /** Asks to cancel an order or to close a position. */
    exit: (what: { order: Order } | { position: HeldPosition }) => void
    modify: (order: Order, change: OrderChange, onEnd: () => void) => void
}

export function openDesk(
    book: AccountBook,
    {
        chart,
        minMove,
        onMore,
        ...forTicket
    }: TicketOptions & {
        /** Shows another symbol. */
        chart: (ticker: Instrument) => void
        /** The step the prices of an order go in. */
        minMove: (order: Order) => number
        /** Offers what else can be done with a position. */
        onMore: (position: HeldPosition, at: Place) => void
    },
): Desk {
    const trader = new Trader(book)
    const capabilities = new Capabilities(() => book.changed())
    const editor = new OrderEditor(book, capabilities, trader)
    const actions = new PositionActions(book, trader, capabilities, minMove)
    new BookTable(book, trader, chart, {
        capabilities,
        editor,
        actions,
        onMore,
    })
    new BalanceStrip(book)

    return {
        ticket: new Ticket(book, trader, capabilities, forTicket),
        canEdit: (order, field) =>
            capabilities.editable(book.account, order).includes(field),
        actionsOf: position => actions.of(position),
        edit: order => editor.open(order),
        exit: what =>
            'order' in what
                ? trader.cancel(what.order)
                : trader.close(what.position),
        modify: (order, change, onEnd) => trader.modify(order, change, onEnd),
    }
}
