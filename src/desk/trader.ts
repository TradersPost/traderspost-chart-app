// Everything that changes something at the broker. Each call has a preview in the SDK: it is asked first, shown, and sent when confirmed.
import type { CreateOrderInput, Order } from '@traderspost/sdk'
import { el } from '../dom.ts'
import { amountText, priceText } from '../format.ts'
import type { AccountBook, HeldPosition } from '../traderspost/book.ts'
import type { EditableField, OrderChange } from '../traderspost/capabilities.ts'
import { traderspost } from '../traderspost/client.ts'
import { NotSentError } from '../traderspost/errors.ts'
import { keyOfPosition } from '../traderspost/orders.ts'
import {
    Confirmation,
    outcome,
    type Preview,
    type Told,
} from './confirmation.ts'
import {
    durationRow,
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
    priceRows,
    profitCell,
    type Row,
    trailText,
    typeOf,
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
                rows:
                    order === null
                        ? []
                        : [
                              ['Order type', typeOf(order)],
                              ...priceRows(order),
                              durationRow(order),
                              ...order.legs.map(
                                  (leg): Row => [
                                      leg.stopPrice === null && leg.limitPrice
                                          ? 'Take profit'
                                          : 'Stop loss',
                                      leg.stopPrice === null
                                          ? leg.limitPrice === null
                                              ? (trailText(leg) ?? '')
                                              : priceText(leg.limitPrice)
                                          : `${priceText(leg.stopPrice)}${leg.limitPrice === null ? '' : `, limit ${priceText(leg.limitPrice)}`}`,
                                  ],
                              ),
                              order.type !== 'market' ||
                              estimated?.price == null
                                  ? null
                                  : [
                                        'Estimated price',
                                        priceText(estimated.price),
                                    ],
                              estimated?.notional == null
                                  ? null
                                  : [
                                        'Estimated value',
                                        priceText(estimated.notional),
                                    ],
                              ...rows,
                          ],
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
                rows: [
                    ['Order type', typeOf(order)],
                    ...fields.map(
                        ([field, value]): Row => [
                            FIELD_NAMES[field],
                            el('s', {
                                textContent: fieldText(
                                    field,
                                    fieldValue(order, field),
                                ),
                            }),
                            ' ',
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
                rows: [
                    ['Order type', typeOf(order)],
                    ...priceRows(order),
                    durationRow(order),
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

    cancelAll(): void {
        const named = new Map<string | null, string>()
        const nameOf = (id: string) => named.get(id) ?? id
        this.ask({
            title: 'Cancel all open orders?',
            preview: id => traderspost.orders.previewCancelAll({ id }),
            send: id => traderspost.orders.cancelAll({ id }),
            lines: ({ wouldCancel: orders, count }) => {
                orders.forEach(order => {
                    named.set(order.id, orderText(order))
                })

                return {
                    list: orders.map(orderParts),
                    tone: 'danger',
                    blocked: count === 0 ? ['There are no open orders.'] : [],
                    action: `Cancel ${plural(count, 'order')}`,
                }
            },
            told: result =>
                outcome(
                    `Cancel sent for ${plural(result.canceledOrderIds.length, 'order')}.`,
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
                rows: [
                    ['Average price', priceOrNone(found.averageEntryPrice)],
                    ['Price now', priceOrNone(this.book.priceOf(found))],
                    ['Open profit', profitCell(this.book.profitOf(position))],
                    [
                        'Closes with',
                        `Market order to ${found.side === 'short' ? 'buy' : 'sell'}`,
                    ],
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
                rows: count === 0 ? [] : [['Closes with', 'Market orders']],
                list: positions.map(
                    (position): Parts => [
                        el('span', {}, ...headOf(position)),
                        profitCell(
                            this.book.profitOf(
                                this.book.positions.get(
                                    keyOfPosition(position),
                                ) ?? position,
                            ),
                        ),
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
