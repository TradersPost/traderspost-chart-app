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
import { Badge } from '@traderspost/ui/badge'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@traderspost/ui/tabs'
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
        <Tabs
            value={tab}
            onValueChange={setTab}
            render={<section aria-label="Positions and orders" />}
            className={styles.book}
            data-folded={isFolded}
        >
            <BalanceStrip book={book} />
            <div className={styles.bar}>
                <TabsList className={styles.tabs}>
                    {TABS.map(({ key, name, more }) => (
                        // A click on the one that is open shows its rows again too.
                        <TabsTrigger
                            key={key}
                            value={key}
                            onClick={() => fold(false)}
                        >
                            <span>
                                {name}
                                <span className="wide">{more}</span>
                            </span>
                            {book.read !== 'failed' && key !== 'past' && (
                                <Badge
                                    variant="secondary"
                                    className={styles.count}
                                >
                                    {book.read === 'ready' ? (
                                        counts[key]
                                    ) : (
                                        <Pending width="1ch" />
                                    )}
                                </Badge>
                            )}
                        </TabsTrigger>
                    ))}
                </TabsList>
                <NoticeText notice={desk.notice} />
                <span className={styles.link}>
                    {LINK_NOTES[book.link] ?? ''}
                </span>
                {book.link !== 'live' && (
                    <Button size="small" onClick={() => book.load()}>
                        Refresh
                    </Button>
                )}
                {hasAll && (
                    <Button
                        size="small"
                        onClick={() =>
                            tab === 'open'
                                ? trader.cancelAll()
                                : trader.closeAll()
                        }
                    >
                        {all}
                    </Button>
                )}
                <Button
                    size="small"
                    aria-controls="book-rows"
                    aria-expanded={!isFolded}
                    onClick={() => fold(!isFolded)}
                >
                    {isFolded ? 'Show' : 'Hide'}
                </Button>
            </div>
            <TabsContent
                id="book-rows"
                value={tab}
                className={styles.rows}
                hidden={isFolded}
            >
                <List desk={desk} onChart={onChart} />
            </TabsContent>
        </Tabs>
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
