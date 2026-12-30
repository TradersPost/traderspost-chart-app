import type { Order } from '@traderspost/sdk'
import { type ReactNode, useState } from 'react'
import { amountText } from '../format.ts'
import type { Account, Instrument } from '../traderspost/accounts.ts'
import type { AccountBook, HeldPosition } from '../traderspost/book.ts'
import { hasCode, needsReconnect } from '../traderspost/errors.ts'
import { keyOfPosition, orderTime } from '../traderspost/orders.ts'
import { InfoButton } from '../ui/InfoButton.tsx'
import { Pending } from '../ui/Pending.tsx'
import { useStore } from '../ui/use-store.ts'
import { BalanceStrip } from './BalanceStrip.tsx'
import styles from './BookPanel.module.css'
import type { Desk } from './desk.ts'
import { kept } from './kept.ts'
import type { Notice } from './notice.ts'
import { Side, Status } from './parts.tsx'
import { type Column, Table } from './Table.tsx'
import {
    DURATION_NAMES,
    LINK_NOTES,
    orderText,
    percentText,
    positionText,
    priceOrNone,
    profitText,
    sizeOf,
    typeOf,
    waitsFor,
    wayOf,
    when,
    words,
} from './text.ts'

/** Ticks come faster than anyone reads. */
const DRAW_MS = 50

const TABS = [
    { key: 'positions', name: 'Positions', more: '', all: 'Close all' },
    { key: 'open', name: 'Open', more: ' orders', all: 'Cancel all' },
    { key: 'past', name: 'Closed', more: ' orders', all: '' },
] as const

type Tab = (typeof TABS)[number]['key']

interface ListProps {
    desk: Desk
    /** Shows another symbol. */
    onChart: (ticker: Instrument) => void
}

/** The account under the chart: what it is worth, its positions and its orders. */
export function BookPanel({ desk, onChart }: ListProps) {
    const { book, trader } = desk
    useStore(book, DRAW_MS)
    const [tab, setTab] = useState<Tab>('positions')
    const [isFolded, setFolded] = useState(() => kept.is('book-folded'))
    const fold = (isOn: boolean) => {
        kept.keep('book-folded', isOn)
        setFolded(isOn)
    }
    const counts: Record<Tab, number> = {
        positions: book.positions.size,
        open: book.working.length,
        past: book.past.length,
    }
    const all = TABS.find(({ key }) => key === tab)?.all ?? ''
    const hasAll =
        all !== '' && counts[tab] > 0 && book.account.canTrade && !isFolded
    const List = LISTS[tab]

    return (
        <section
            className={styles.book}
            data-folded={isFolded}
            aria-label="Positions and orders"
        >
            <BalanceStrip balance={book.balance} />
            <div className={styles.bar}>
                <div className={styles.tabs} role="tablist">
                    {TABS.map(({ key, name, more }) => (
                        <button
                            key={key}
                            type="button"
                            role="tab"
                            aria-selected={key === tab}
                            onClick={() => {
                                setTab(key)
                                fold(false)
                            }}
                        >
                            {name}
                            <span className="wide">{more}</span>
                            {book.read !== 'failed' && key !== 'past' && (
                                <span className={styles.count}>
                                    {book.read === 'ready' ? (
                                        counts[key]
                                    ) : (
                                        <Pending width="1ch" />
                                    )}
                                </span>
                            )}
                        </button>
                    ))}
                </div>
                <NoticeText notice={desk.notice} />
                <span className={styles.link}>
                    {LINK_NOTES[book.link] ?? ''}
                </span>
                {book.link !== 'live' && (
                    <button type="button" onClick={() => book.load()}>
                        Refresh
                    </button>
                )}
                {hasAll && (
                    <button
                        type="button"
                        onClick={() =>
                            tab === 'open'
                                ? trader.cancelAll()
                                : trader.closeAll()
                        }
                    >
                        {all}
                    </button>
                )}
                <button
                    type="button"
                    aria-controls="book-rows"
                    aria-expanded={!isFolded}
                    onClick={() => fold(!isFolded)}
                >
                    {isFolded ? 'Show' : 'Hide'}
                </button>
            </div>
            <div id="book-rows" className={styles.rows} hidden={isFolded}>
                {counts[tab] > 0 ? (
                    <List desk={desk} onChart={onChart} />
                ) : (
                    <Nothing tab={tab} book={book} />
                )}
            </div>
        </section>
    )
}

function NoticeText({ notice }: { notice: Notice }) {
    useStore(notice)

    return <output className={styles.notice}>{notice.text}</output>
}

/** What a list says while there is nothing in it. */
const EMPTY: Record<Tab, [title: string, hint: string]> = {
    positions: [
        'No open positions',
        'What you buy or sell short is here, with its profit as the price moves.',
    ],
    open: [
        'No open orders',
        'Orders that wait for their price are here and on the chart.',
    ],
    past: [
        'No closed orders',
        'Orders that filled, were canceled or were refused are here.',
    ],
}

function Nothing({ tab, book }: { tab: Tab; book: AccountBook }) {
    if (book.read === 'failed') {
        return (
            <p className={styles.none}>{reasonOf(book.error, book.account)}</p>
        )
    }
    if (book.read !== 'ready') {
        return (
            <div className={styles.waiting} aria-busy>
                <span className="hint">Loading</span>
                {['9ch', '7ch', '8ch'].map(width => (
                    <p key={width}>
                        <Pending width={width} />
                        <Pending width="4ch" />
                        <Pending width="7ch" />
                        <Pending width="7ch" />
                    </p>
                ))}
            </div>
        )
    }
    const [title, hint] = EMPTY[tab]

    return (
        <div className={styles.none}>
            <strong>{title}</strong>
            <p>{hint}</p>
        </div>
    )
}

/** Why nothing is shown, and what to do about it. */
function reasonOf(error: unknown, account: Account): string {
    if (needsReconnect(error)) {
        return `Reconnect ${account.broker} to see your positions and orders.`
    }
    if (hasCode(error, 'connection_account_disabled')) {
        return 'Enable this account in TradersPost to see your positions and orders.'
    }

    return 'Your positions and orders could not be loaded.'
}

function Positions({ desk, onChart }: ListProps) {
    const { book, trader, actions } = desk
    const columns: Column<HeldPosition>[] = [
        symbolColumn(onChart),
        SIDE,
        {
            name: 'Quantity',
            isNumber: true,
            cell: ({ quantity }) => amountText(quantity),
        },
        {
            name: 'Average price',
            isNumber: true,
            cell: position => priceOrNone(position.averageEntryPrice),
        },
        {
            name: 'Price',
            isNumber: true,
            cell: position => priceOrNone(book.priceOf(position)),
        },
        {
            name: 'Open profit',
            isNumber: true,
            cell: position => (
                <span data-way={wayOf(book.profitOf(position))}>
                    {profitText(book.profitOf(position))}
                    <span className={styles.percent}>
                        {percentText(position, book.priceOf(position))}
                    </span>
                </span>
            ),
        },
        {
            name: '',
            cell: position => (
                <Actions>
                    <InfoButton
                        label={position.symbol}
                        onClick={() => desk.showSymbol(position)}
                    />
                    {actions.of(position).length > 0 && (
                        <button
                            type="button"
                            title="More"
                            aria-label={`More: ${positionText(position)}`}
                            onClick={({ currentTarget }) => {
                                const { left, top } =
                                    currentTarget.getBoundingClientRect()
                                desk.offerActions(position, {
                                    x: left,
                                    y: top + 8,
                                })
                            }}
                        >
                            ⋯
                        </button>
                    )}
                    {book.account.canTrade && (
                        <button
                            type="button"
                            aria-label={`Close: ${positionText(position)}`}
                            onClick={() => trader.close(position)}
                        >
                            Close
                        </button>
                    )}
                </Actions>
            ),
        },
    ]

    return (
        <Table
            columns={columns}
            rows={[...book.positions.values()].sort((a, b) =>
                a.symbol.localeCompare(b.symbol),
            )}
            keyOfRow={keyOfPosition}
            onOpen={position => desk.showSymbol(position)}
        />
    )
}

function OpenOrders({ desk, onChart }: ListProps) {
    const { book, trader, capabilities } = desk
    const columns: Column<Order>[] = [
        symbolColumn(onChart),
        SIDE,
        { name: 'Type', cell: order => trader.nameOf(order) },
        {
            name: 'Quantity',
            isNumber: true,
            cell: order =>
                Number(order.filledQuantity) > 0
                    ? `${amountText(order.filledQuantity)} of ${sizeOf(order)}`
                    : sizeOf(order),
        },
        { name: 'Price', isNumber: true, cell: waitsFor },
        {
            name: 'Duration',
            cell: ({ timeInForce }) =>
                DURATION_NAMES[timeInForce] ?? words(timeInForce),
        },
        { name: 'Status', cell: order => <Status order={order} /> },
        {
            name: '',
            cell: order => (
                <Actions>
                    <InfoButton
                        label={orderText(order)}
                        onClick={() => desk.showOrder(order)}
                    />
                    {capabilities.editable(book.account, order).length > 0 && (
                        <button
                            type="button"
                            aria-label={`Edit: ${orderText(order)}`}
                            onClick={() => desk.edit(order)}
                        >
                            Edit
                        </button>
                    )}
                    {book.account.canTrade && (
                        <button
                            type="button"
                            aria-label={`Cancel: ${orderText(order)}`}
                            onClick={() => trader.cancel(order)}
                        >
                            Cancel
                        </button>
                    )}
                </Actions>
            ),
        },
    ]

    return (
        <Table
            columns={columns}
            rows={book.working}
            keyOfRow={idOfOrder}
            onOpen={order => desk.showOrder(order)}
        />
    )
}

function PastOrders({ desk, onChart }: ListProps) {
    const { book } = desk
    const columns: Column<Order>[] = [
        symbolColumn(onChart),
        SIDE,
        { name: 'Type', cell: typeOf },
        { name: 'Quantity', isNumber: true, cell: sizeOf },
        {
            name: 'Average fill',
            isNumber: true,
            cell: order => priceOrNone(order.averageFillPrice),
        },
        {
            name: 'Status',
            cell: order => (
                <>
                    <Status order={order} />
                    {order.rejectReason && (
                        <span
                            className={styles.reason}
                            title={order.rejectReason}
                        >
                            {order.rejectReason}
                        </span>
                    )}
                </>
            ),
        },
        { name: 'Time', cell: order => when(orderTime(order)) },
        {
            name: '',
            cell: order => (
                <Actions>
                    <InfoButton
                        label={orderText(order)}
                        onClick={() => desk.showOrder(order)}
                    />
                </Actions>
            ),
        },
    ]

    return (
        <Table
            columns={columns}
            rows={book.past}
            keyOfRow={idOfOrder}
            onOpen={order => desk.showOrder(order)}
        />
    )
}

const LISTS = { positions: Positions, open: OpenOrders, past: PastOrders }

const idOfOrder = ({ id }: Order) => id ?? ''

const SIDE: Column<{ side: string }> = {
    name: 'Side',
    cell: ({ side }) => <Side side={side} />,
}

const symbolColumn = (
    onChart: ListProps['onChart'],
): Column<Pick<Instrument, 'symbol' | 'assetClass'>> => ({
    name: 'Symbol',
    cell: ({ symbol, assetClass }) => (
        <button
            type="button"
            className={styles.symbol}
            aria-label={`${symbol}: Show the chart of ${symbol}`}
            onClick={() => onChart({ symbol, assetClass, about: '' })}
        >
            {symbol}
        </button>
    ),
})

const Actions = ({ children }: { children: ReactNode }) => (
    <span className={styles.actions}>{children}</span>
)
