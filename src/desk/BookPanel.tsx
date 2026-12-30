import type { Instrument, Notice } from '@traderspost/accounts'
import { LINK_NOTES, orderText, positionText } from '@traderspost/accounts/text'
import {
    BalanceStrip,
    Button,
    InfoButton,
    OpenOrdersTable,
    PastOrdersTable,
    Pending,
    PositionsTable,
    useStore,
} from '@traderspost/react'
import { useState } from 'react'
import styles from './BookPanel.module.css'
import type { Desk } from './desk.ts'
import { kept } from './kept.ts'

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
            <BalanceStrip book={book} />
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
                <List desk={desk} onChart={onChart} />
            </div>
        </section>
    )
}

function NoticeText({ notice }: { notice: Notice }) {
    useStore(notice)

    return <output className={styles.notice}>{notice.text}</output>
}

function Positions({ desk, onChart }: ListProps) {
    const { book, trader, actions } = desk

    return (
        <PositionsTable
            book={book}
            onSymbol={one => onChart({ ...one, about: '' })}
            onOpen={position => desk.showSymbol(position)}
            actions={position => (
                <>
                    <InfoButton
                        label={position.symbol}
                        onClick={() => desk.showSymbol(position)}
                    />
                    {actions.of(position).length > 0 && (
                        <Button
                            size="small"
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
                        </Button>
                    )}
                    {book.account.canTrade && (
                        <Button
                            size="small"
                            aria-label={`Close: ${positionText(position)}`}
                            onClick={() => trader.close(position)}
                        >
                            Close
                        </Button>
                    )}
                </>
            )}
        />
    )
}

function OpenOrders({ desk, onChart }: ListProps) {
    const { book, trader, capabilities } = desk

    return (
        <OpenOrdersTable
            book={book}
            nameOf={order => desk.nameOf(order)}
            onSymbol={one => onChart({ ...one, about: '' })}
            onOpen={order => desk.showOrder(order)}
            actions={order => (
                <>
                    <InfoButton
                        label={orderText(order)}
                        onClick={() => desk.showOrder(order)}
                    />
                    {capabilities.editable(book.account, order).length > 0 && (
                        <Button
                            size="small"
                            aria-label={`Edit: ${orderText(order)}`}
                            onClick={() => desk.edit(order)}
                        >
                            Edit
                        </Button>
                    )}
                    {book.account.canTrade && (
                        <Button
                            size="small"
                            aria-label={`Cancel: ${orderText(order)}`}
                            onClick={() => trader.cancel(order)}
                        >
                            Cancel
                        </Button>
                    )}
                </>
            )}
        />
    )
}

const PastOrders = ({ desk, onChart }: ListProps) => (
    <PastOrdersTable
        book={desk.book}
        onSymbol={one => onChart({ ...one, about: '' })}
        onOpen={order => desk.showOrder(order)}
        actions={order => (
            <InfoButton
                label={orderText(order)}
                onClick={() => desk.showOrder(order)}
            />
        )}
    />
)

const LISTS = { positions: Positions, open: OpenOrders, past: PastOrders }
