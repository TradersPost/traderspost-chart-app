import { isWorking } from '@traderspost/accounts'
import { amountText, capitalized, priceText } from '@traderspost/chart'
import type { Order } from '@traderspost/sdk'
import { CLASS_NAMES } from '../symbols/search.ts'
import { AccountLine } from '../ui/AccountLine.tsx'
import { CloseButton } from '../ui/CloseButton.tsx'
import { Dialog } from '../ui/Dialog.tsx'
import { useStore } from '../ui/use-store.ts'
import type { Detail } from './confirmation.ts'
import type { Desk } from './desk.ts'
import { Details, Figures } from './Facts.tsx'
import styles from './OrderDialog.module.css'
import { Head, Status } from './parts.tsx'
import {
    aboutText,
    dayText,
    durationText,
    momentText,
    priceOrNone,
    trailText,
    words,
} from './text.ts'

/** All there is to know of an order, and what can still be done with it. It changes as the order does. */
export function OrderDialog({
    order: shown,
    desk,
}: {
    order: Order
    desk: Desk
}) {
    const { book, trader, capabilities } = desk
    useStore(book)
    // The broker may have dropped it from its list by now.
    const order = book.orders.get(shown.id ?? '') ?? shown
    const { account } = book
    const isOpen = isWorking(order)
    const canEdit = isOpen && capabilities.editable(account, order).length > 0
    const linked = linkedTo(order, [...book.orders.values()])
    const hasFill = Number(order.filledQuantity) > 0

    return (
        <Dialog
            id="order"
            aria-labelledby="order-title"
            isLight
            onClose={() => desk.closeDetails()}
        >
            <header className={styles.title}>
                <h2 id="order-title">{trader.nameOf(order)} order</h2>
                <Status order={order} />
                <CloseButton
                    label="Close the order"
                    onClick={() => desk.closeDetails()}
                />
            </header>
            <AccountLine account={account} />
            <p className="head">
                <Head one={order} />
            </p>
            <button
                type="button"
                className="link"
                onClick={() => desk.showSymbol(order)}
            >
                About {order.symbol}
            </button>
            {order.rejectReason && (
                <p className={styles.why}>{order.rejectReason}</p>
            )}
            <Figures
                figures={[
                    {
                        name: 'Filled',
                        value: hasFill
                            ? `${amountText(order.filledQuantity)}${filledPart(order)}`
                            : 'Nothing yet',
                    },
                    {
                        name: 'Average fill',
                        value: priceOrNone(order.averageFillPrice),
                    },
                ].slice(0, hasFill ? 2 : isOpen ? 1 : 0)}
            />
            <Details details={factsOf(order)} />
            <h3 className={styles.part}>History</h3>
            <ol className={styles.history}>
                {historyOf(order).map(({ name, at }) => (
                    <li key={name}>
                        <span>{name}</span>
                        <time dateTime={at.toISOString()}>
                            {momentText(at)}
                        </time>
                    </li>
                ))}
            </ol>
            {linked.length > 0 && (
                <>
                    <h3 className={styles.part}>Orders with it</h3>
                    <ul className={styles.linked}>
                        {linked.map(one => (
                            <li key={one.id}>
                                <button
                                    type="button"
                                    onClick={() => desk.showOrder(one)}
                                >
                                    <span>
                                        {capitalized(one.side)}{' '}
                                        {aboutText(
                                            one,
                                            trader.nameOf(one),
                                        ).toLowerCase()}
                                    </span>
                                    <Status order={one} />
                                </button>
                            </li>
                        ))}
                    </ul>
                </>
            )}
            <div className="actions">
                {canEdit && (
                    <button type="button" onClick={() => desk.edit(order)}>
                        Edit
                    </button>
                )}
                {isOpen && account.canTrade && (
                    <button type="button" onClick={() => trader.cancel(order)}>
                        Cancel order
                    </button>
                )}
            </div>
        </Dialog>
    )
}

/** An order in dollars has no quantity to compare with. */
const filledPart = ({ notional, quantity, filledQuantity }: Order): string =>
    notional === null && Number(filledQuantity) < Number(quantity)
        ? ` of ${amountText(quantity)}`
        : ''

/** What the order says of itself, without what it has not. */
export function factsOf(order: Order): Detail[] {
    const { limitPrice, stopPrice, strikePrice, fees } = order
    const facts: [name: string, value: string | null | undefined][] = [
        ['Kind', CLASS_NAMES[order.assetClass]],
        ['Limit price', limitPrice && priceText(limitPrice)],
        ['Stop price', stopPrice && priceText(stopPrice)],
        ['Trails by', trailText(order)?.replace(' trail', '')],
        [
            'Strike',
            strikePrice &&
                `${priceText(strikePrice)} ${order.optionType ?? ''}`.trim(),
        ],
        ['Expires', order.expirationDate && dayText(order.expirationDate)],
        ['Duration', durationText(order)],
        [
            'Works until',
            order.goodUntilDate &&
                dayText(order.goodUntilDate.toISOString().slice(0, 10)),
        ],
        [
            'Fees',
            fees &&
                [priceText(fees), order.feeCurrency].filter(Boolean).join(' '),
        ],
        ['Order ID', order.id],
        ['Your ID', order.clientOrderId],
    ]

    return facts.flatMap(([name, value]) => (value ? [{ name, value }] : []))
}

/** What happened to it and when, the oldest first. */
export function historyOf(order: Order): { name: string; at: Date }[] {
    const events: [name: string, at: Date | null | undefined][] = [
        ['Created', order.createdAt],
        ['Accepted', order.submittedAt],
        ['Filled', order.filledAt],
        ['Replaced by another order', order.replacedAt],
        ['Canceled', order.canceledAt],
        ['Expired', order.expiredAt],
        [
            words(order.status === 'rejected' ? 'rejected' : 'failed'),
            order.failedAt,
        ],
    ]

    return events
        .flatMap(([name, at]) => (at ? [{ name, at }] : []))
        .sort((a, b) => a.at.getTime() - b.at.getTime())
}

/** Its entry, its exits, the other exit, and the order it took the place of or that took its place. */
export function linkedTo(order: Order, orders: Order[]): Order[] {
    const { id, parentOrderId: parent, replaces, replacedBy } = order

    return orders.filter(
        one =>
            one.id !== id &&
            ((one.parentOrderId !== null && one.parentOrderId === id) ||
                (parent !== null &&
                    (one.id === parent || one.parentOrderId === parent)) ||
                (one.id !== null && [replaces, replacedBy].includes(one.id))),
    )
}
