// Everything that changes something at the broker. Each call has a preview in the SDK: it is asked first, shown, and sent when confirmed.
import type { CreateOrderInput, Order } from '@traderspost/sdk'
import { el } from '../dom.ts'
import { amountText, priceText } from '../format.ts'
import type { AccountBook, HeldPosition } from '../traderspost/book.ts'
import type { EditableField, OrderChange } from '../traderspost/capabilities.ts'
import { traderspost } from '../traderspost/client.ts'
import { NotSentError } from '../traderspost/errors.ts'
import { exitKind, keyOfPosition, workingIn } from '../traderspost/orders.ts'
import {
    Confirmation,
    type Figure,
    outcome,
    type Preview,
    type Told,
} from './confirmation.ts'
import {
    durationText,
    EXIT_NAMES,
    FIELD_NAMES,
    fieldText,
    fieldValue,
    floorText,
    headOf,
    orderParts,
    orderText,
    type Parts,
    plural,
    positionText,
    priceOrNone,
    profitCell,
    profitText,
    type Row,
    typeOf,
    waitsFor,
    wayOf,
} from './text.ts'

/** One thing to do in the account with this `id`: `P` is what its preview answers and `R` what the call itself does. */
interface Action<P, R> {
    title: string
    preview: (id: string) => Promise<P>
    /** The SDK never sends it twice by itself, and gives it an idempotency key. */
    send: (id: string) => Promise<R>
    lines: (preview: P) => Preview
    told: (result: R, isShown: boolean) => string | Told
    onEnd?: (() => void) | undefined
    /** Why it cannot be sent anymore, or null: what was asked for can be over by the time of the answer. */
    check?: (() => string | null) | undefined
}

/** What is said of an order that is not written in the form. */
interface About {
    title?: string
    action?: string
    rows?: Row[]
    cautions?: string[]
    check?: () => string | null
    /** What the order makes at a price, or null when that is not known. */
    worth?: (price: number) => number | null
}

/** What an order waits for, and how long. */
const aboutOf = (order: Order, name = typeOf(order)): string =>
    [
        waitsFor(order) === '–' ? name : `${name} at ${waitsFor(order)}`,
        durationText(order),
    ].join(' · ')

/** An exit that goes with an order. */
function figureOf(
    leg: Order,
    worth: (price: number) => number | null = () => null,
): Figure {
    const price = leg.stopPrice ?? leg.limitPrice
    const profit = price === null ? null : worth(Number(price))

    return {
        name:
            leg.stopPrice === null && leg.limitPrice !== null
                ? EXIT_NAMES.profit
                : EXIT_NAMES.loss,
        value: waitsFor(leg),
        note: profit === null ? '' : profitText(profit),
        way: wayOf(profit),
    }
}

export class Trader {
    book: AccountBook
    #confirmation: Confirmation

    constructor(book: AccountBook) {
        this.book = book
        this.#confirmation = new Confirmation(book)
    }

    /** For the account that is shown now, whatever is shown by the time of the answer. */
    ask<P, R>({
        title,
        preview,
        send,
        lines,
        told,
        onEnd,
        check,
    }: Action<P, R>): void {
        const { account } = this.book
        const { id } = account
        if (id === undefined) {
            return
        }
        this.#confirmation.ask(account, {
            title,
            onEnd,
            preview: async () => lines(await preview(id)),
            send: async () => {
                const why = check?.() ?? null
                if (why !== null) {
                    throw new NotSentError(why)
                }

                return told(await send(id), account === this.book.account)
            },
        })
    }

    #keep(id: string, order: Order): void {
        if (id === this.book.account.id) {
            this.book.sent(order)
        }
    }

    order(body: CreateOrderInput, onSent: () => void, about: About = {}): void {
        const { rows = [], cautions = [] } = about
        this.ask({
            title: about.title ?? 'Review your order',
            check: about.check,
            preview: id => traderspost.orders.previewCreate({ id, body }),
            send: async id => {
                const sent = await traderspost.orders.create({ id, body })
                this.#keep(id, sent.order)

                return sent
            },
            lines: ({ order, estimated, warnings, blockedBy: blocked }) => ({
                head: order === null ? null : headOf(order),
                about: order === null ? '' : aboutOf(order),
                figures:
                    order === null
                        ? []
                        : [
                              order.type !== 'market' ||
                              estimated?.price == null
                                  ? null
                                  : {
                                        name: 'Estimated price',
                                        value: priceText(estimated.price),
                                    },
                              estimated?.notional == null
                                  ? null
                                  : {
                                        name: 'Estimated value',
                                        value: priceText(estimated.notional),
                                    },
                              ...order.legs.map(leg =>
                                  figureOf(leg, about.worth),
                              ),
                          ],
                rows,
                warnings: [...warnings, ...cautions],
                blocked,
                tone: order?.side ?? '',
                action:
                    about.action ??
                    (order === null ? '' : `Send ${order.side} order`),
            }),
            told: ({ order, warnings }) => {
                onSent()

                return [`Order sent: ${orderText(order)}.`, ...warnings].join(
                    ' ',
                )
            },
        })
    }

    /** Closes a part of a position with a market order. */
    reduce(position: HeldPosition, quantity: string): void {
        const left = floorText(Number(position.quantity) - Number(quantity), 9)
        const exits = this.book
            .exitsOf(position)
            .filter(order => Number(order.quantity) > Number(left))
        this.atMarket(position, quantity, {
            title: 'Close half of this position?',
            action: `Close ${amountText(quantity)}`,
            rows: [
                ['Open now', positionText(position)],
                ['Stays open', amountText(left)],
            ],
            cautions: exits.map(
                order =>
                    `This order stays as it is, for more than is left: ${orderText(order)}. Change its quantity after.`,
            ),
        })
    }

    /** Closes a position and opens the same the other way, with one market order. */
    reverse(position: HeldPosition): void {
        const other = position.side === 'long' ? 'short' : 'long'
        this.atMarket(position, floorText(2 * Number(position.quantity), 9), {
            title: 'Reverse this position?',
            action: `Reverse to ${other}`,
            rows: [
                ['Open now', positionText(position)],
                ['Open after', positionText({ ...position, side: other })],
            ],
            cautions: this.book
                .exitsOf(position)
                .map(
                    order =>
                        `This order stays open and would add to the new position: ${orderText(order)}. Cancel it first.`,
                ),
        })
    }

    /** An order against a position. It is not sent when the position changed meanwhile: it could then open a new one. */
    atMarket(position: HeldPosition, quantity: string, about: About): void {
        const { symbol, assetClass } = position
        const { account } = this.book
        this.order(
            {
                symbol,
                assetClass,
                side: position.side === 'long' ? 'sell' : 'buy',
                orderType: 'market',
                quantity,
            },
            () => {},
            {
                ...about,
                check: () => {
                    const now = this.book.positions.get(keyOfPosition(position))
                    const isSame =
                        account === this.book.account &&
                        now?.side === position.side &&
                        Number(now.quantity) === Number(position.quantity)

                    return isSame
                        ? null
                        : 'Your position changed in the meantime. Nothing was sent.'
                },
            },
        )
    }

    modify(order: Order, change: OrderChange, onEnd?: () => void): void {
        const orderId = order.id ?? ''
        const fields = Object.entries(change) as [EditableField, string][]
        const changes = fields.map(
            ([field, value]) =>
                `${FIELD_NAMES[field]}: ${fieldText(field, fieldValue(order, field))} to ${fieldText(field, value)}`,
        )
        this.ask({
            title: 'Change this order?',
            preview: id =>
                traderspost.orders.previewModify({ id, orderId, body: change }),
            send: id =>
                traderspost.orders.modify({ id, orderId, body: change }),
            onEnd,
            lines: ({ warnings }) => ({
                head: headOf(order),
                about: aboutOf(order, this.nameOf(order)),
                rows: [
                    ...fields.map(
                        ([field, value]): Row => [
                            FIELD_NAMES[field],
                            el('s', {
                                textContent: fieldText(
                                    field,
                                    fieldValue(order, field),
                                ),
                            }),
                            el('span', {
                                className: 'to',
                                textContent: ' to ',
                            }),
                            el('strong', {
                                textContent: fieldText(field, value),
                            }),
                        ],
                    ),
                ],
                warnings,
                tone: 'main',
                action: 'Change order',
            }),
            told: (result, isShown) => {
                if (isShown) {
                    this.book.modified(order, result)
                }

                return [
                    `Change sent: ${changes.join(', ')}.`,
                    ...result.warnings,
                ].join(' ')
            },
        })
    }

    cancel(order: Order): void {
        const orderId = order.id ?? ''
        this.ask({
            title: 'Cancel this order?',
            preview: id => traderspost.orders.previewCancel({ id, orderId }),
            send: id => traderspost.orders.cancel({ id, orderId }),
            lines: () => ({
                head: headOf(order),
                about: aboutOf(order, this.nameOf(order)),
                rows: [
                    Number(order.filledQuantity) > 0
                        ? [
                              'Already filled',
                              `${amountText(order.filledQuantity)}, which stays`,
                          ]
                        : null,
                ],
                tone: 'danger',
                action: 'Cancel order',
            }),
            told: () => `Cancel sent: ${orderText(order)}.`,
        })
    }

    /** What an order does, as the chart calls it too. */
    nameOf(order: Order): string {
        const kind = exitKind(order, this.book.exitedBy(order))

        return kind === null ? typeOf(order) : EXIT_NAMES[kind]
    }

    cancelAll(): void {
        // The answer names the order the broker is asked to cancel, which takes its exits with it.
        const working = new Map<string | null, Order[]>()
        const ordersIn = (ids: string[]) =>
            ids.flatMap(id => working.get(id) ?? [])
        const nameOf = (id: string) =>
            working.get(id)?.map(orderText).join(' and ') || id
        this.ask({
            title: 'Cancel all open orders?',
            preview: id => traderspost.orders.previewCancelAll({ id }),
            send: id => traderspost.orders.cancelAll({ id }),
            lines: ({ wouldCancel }) => {
                for (const order of wouldCancel) {
                    const found = workingIn(order)
                    working.set(order.id, found.length > 0 ? found : [order])
                }
                const orders = [...working.values()].flat()

                return {
                    list: orders.map(order =>
                        orderParts(order, this.nameOf(order)),
                    ),
                    tone: 'danger',
                    blocked:
                        orders.length === 0
                            ? ['There are no open orders.']
                            : [],
                    action: `Cancel ${plural(orders.length, 'order')}`,
                }
            },
            told: result =>
                outcome(
                    `Cancel sent for ${plural(ordersIn(result.canceledOrderIds).length || result.canceledOrderIds.length, 'order')}.`,
                    {
                        stopped: result.stopped,
                        failed: result.failed.map(
                            ({ orderId: id, message }) =>
                                `${nameOf(id)}: ${message}`,
                        ),
                        unknown: result.unknownOrderIds.map(nameOf),
                        left: result.notAttemptedOrderIds.map(nameOf),
                    },
                ),
        })
    }

    profitNow(position: HeldPosition): number | null {
        return this.book.profitOf(
            this.book.positions.get(keyOfPosition(position)) ?? position,
        )
    }

    /** Of all of them, or null when that of one is not known. */
    openProfit(positions: HeldPosition[]): Figure | null {
        const profits = positions
            .map(position => this.profitNow(position))
            .filter(profit => profit !== null)
        const sum = profits.reduce((all, profit) => all + profit, 0)

        return profits.length < positions.length
            ? null
            : { name: 'Open profit', value: profitText(sum), way: wayOf(sum) }
    }

    close(position: HeldPosition): void {
        const { symbol, assetClass } = position
        this.ask({
            title: 'Close this position?',
            preview: id =>
                traderspost.positions.previewClose({ id, symbol, assetClass }),
            send: async id => {
                const sent = await traderspost.positions.close({
                    id,
                    symbol,
                    assetClass,
                })
                this.#keep(id, sent.order)

                return sent
            },
            lines: ({ wouldClose: found }) => ({
                head: headOf(found),
                about: `Closes with a market order to ${found.side === 'short' ? 'buy' : 'sell'}`,
                figures: [
                    {
                        name: 'Average price',
                        value: priceOrNone(found.averageEntryPrice),
                    },
                    {
                        name: 'Price now',
                        value: priceOrNone(this.book.priceOf(found)),
                    },
                    this.openProfit([position]),
                ],
                tone: 'danger',
                action: 'Close position',
            }),
            told: () => `Closing order sent: ${positionText(position)}.`,
        })
    }

    closeAll(): void {
        this.ask({
            title: 'Close all positions?',
            preview: id => traderspost.positions.previewCloseAll({ id }),
            send: id => traderspost.positions.closeAll({ id }),
            lines: ({ wouldClose: positions, count }) => ({
                about: count === 0 ? '' : 'Closes with market orders',
                figures: count < 2 ? [] : [this.openProfit(positions)],
                list: positions.map(
                    (position): Parts => [
                        el('span', {}, ...headOf(position)),
                        profitCell(this.profitNow(position)),
                    ],
                ),
                tone: 'danger',
                blocked: count === 0 ? ['There are no open positions.'] : [],
                action: `Close ${plural(count, 'position')}`,
            }),
            told: result =>
                outcome(
                    `Closing orders sent for ${plural(result.closed.length, 'position')}.`,
                    {
                        stopped: result.stopped,
                        failed: result.failed.map(
                            ({ position, message, mayHaveBeenSent: maybe }) =>
                                `${position.symbol}: ${message}${maybe ? ' Its order may have been sent.' : ''}`,
                        ),
                        unknown: result.unknownSymbols,
                        left: result.notAttemptedSymbols,
                    },
                ),
        })
    }
}
