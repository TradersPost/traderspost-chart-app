import { useEffect } from 'react'
import { changeText } from '../chart/quote.ts'
import { amountText, priceText } from '../format.ts'
import { rangeOf, type SymbolDetails } from '../symbols/details.ts'
import { CLASS_NAMES, optionOf } from '../symbols/search.ts'
import { type Instrument, OWN_CLASSES } from '../traderspost/accounts.ts'
import { keyOfPosition } from '../traderspost/orders.ts'
import { CloseButton } from '../ui/CloseButton.tsx'
import { Dialog } from '../ui/Dialog.tsx'
import { Pending } from '../ui/Pending.tsx'
import { useStore } from '../ui/use-store.ts'
import type { Detail } from './confirmation.ts'
import type { Desk } from './desk.ts'
import { Details, Figures } from './Facts.tsx'
import { Badge, Profit, Status } from './parts.tsx'
import styles from './SymbolDialog.module.css'
import { aboutText, dayText, sizeOf } from './text.ts'

/** Ticks come faster than anyone reads. */
const DRAW_MS = 50

const MARKET_NAMES = {
    open: 'Market open',
    pre: 'Pre-market',
    post: 'After hours',
    closed: 'Market closed',
}

/** All there is to know of a symbol: its price as it moves, its day and its year, what it is, and what the account has in it. */
export function SymbolDialog({
    details,
    desk,
    onChart,
}: {
    details: SymbolDetails
    desk: Desk
    onChart: (ticker: Instrument) => void
}) {
    useStore(details, DRAW_MS)
    useEffect(() => details.open(), [details])
    const { symbol, assetClass, ticker, quote, price, change, days } = details
    const { isLoading, isCharted, account, hasDays } = details
    const close = () => desk.closeDetails()
    const chart = () => {
        close()
        onChart({ symbol, assetClass, about: ticker?.description ?? '' })
    }
    const today = days.at(-1)
    const now = details.market
    /** What is not known is on its way, or there is none. */
    const orNone = (value: string | null | undefined) =>
        value ?? (isLoading ? null : '–')
    const { bid = null, ask = null } = quote
    const spread =
        bid === null || ask === null
            ? null
            : Number((Number(ask) - Number(bid)).toFixed(8))
    const textOf = (amount: string | number | null) =>
        orNone(amount === null ? null : priceText(amount))
    const canOpenForm = isCharted && account.canTrade && !desk.ticket.isOpen

    return (
        <Dialog
            id="symbol-details"
            aria-labelledby="symbol-title"
            aria-busy={isLoading}
            isLight
            onClose={close}
        >
            <header className={styles.title}>
                <h2 id="symbol-title">{symbol}</h2>
                <span className={styles.market} data-now={now}>
                    {quote.status === 'delayed'
                        ? 'Delayed prices'
                        : MARKET_NAMES[now]}
                </span>
                <CloseButton label="Close the symbol" onClick={close} />
            </header>
            <p className={styles.about}>
                <About details={details} />
            </p>
            <p className={styles.price}>
                <strong>{textOf(price) ?? <Pending width="6ch" />}</strong>
                {price !== null && change !== null && change.before !== null ? (
                    <span data-way={change.way}>
                        {changeText({ ...change, price })}
                    </span>
                ) : (
                    isLoading && hasDays && <Pending width="13ch" />
                )}
            </p>
            <Figures
                figures={[
                    { name: 'Bid', value: textOf(bid) },
                    { name: 'Ask', value: textOf(ask) },
                    { name: 'Spread', value: textOf(spread) },
                ]}
            />
            {hasDays && (
                <>
                    <Range
                        name="Day"
                        range={rangeOf(
                            today === undefined ? [] : [today],
                            change?.isNextDay ? null : price,
                        )}
                        price={price}
                        orNone={orNone}
                    />
                    <Range
                        name="Year"
                        range={days.length > 1 ? rangeOf(days, price) : null}
                        price={price}
                        orNone={orNone}
                    />
                </>
            )}
            <Details
                details={factsOf(details).map(({ name, value }) => ({
                    name,
                    value: orNone(value),
                }))}
            />
            <Held details={details} desk={desk} />
            {(!isCharted || canOpenForm) && (
                <div className="actions">
                    <button
                        type="button"
                        className="main"
                        onClick={() => {
                            if (isCharted) {
                                close()
                                desk.ticket.toggle(true)
                            } else {
                                chart()
                            }
                        }}
                    >
                        {isCharted ? `Trade ${symbol}` : 'Show the chart'}
                    </button>
                </div>
            )}
        </Dialog>
    )
}

/** What it is, in one line. */
function About({ details }: { details: SymbolDetails }) {
    const { symbol, assetClass, ticker, about, isLoading } = details
    const option = optionOf(symbol)
    const name =
        option === null
            ? ticker?.description || about
            : `${option.root} ${amountText(option.strike)} ${option.kind}`
    const known = [name, CLASS_NAMES[assetClass], ticker?.exchange]

    return name || !isLoading ? (
        known.filter(Boolean).join(' · ')
    ) : (
        <Pending width="26ch" />
    )
}

/** Where the price is between the lowest and the highest. */
function Range({
    name,
    range,
    price,
    orNone,
}: {
    name: string
    range: ReturnType<typeof rangeOf>
    price: number | null
    orNone: (value: string | null) => string | null
}) {
    const { low, high } = range ?? { low: null, high: null }
    const part =
        price === null || low === null || high === low
            ? null
            : (price - low) / (high - low)
    const end = (label: string, amount: number | null) => (
        <span>
            <span className="hint">{label} </span>
            {orNone(amount === null ? null : priceText(amount)) ?? (
                <Pending width="7ch" />
            )}
        </span>
    )

    return (
        <div className={styles.range}>
            <span className={styles.about}>{name}</span>
            {end('Low', low)}
            <span className={styles.bar} data-none={part === null || undefined}>
                {part !== null && (
                    <i
                        style={{
                            left: `${Math.min(1, Math.max(0, part)) * 100}%`,
                        }}
                    />
                )}
            </span>
            {end('High', high)}
        </div>
    )
}

/** What there is to know of its kind, each null while it is not known: which ones there are does not wait for them. */
export function factsOf(details: SymbolDetails): Detail[] {
    const { assetClass, ticker, quote, days, change, source, hasDays } = details
    const today = days.at(-1)
    const step = quote.minMove ?? ticker?.minMove ?? null
    const worth = quote.pointValue ?? ticker?.pointValue ?? null
    const { expires } = details
    // Others are priced by the piece, and do not expire.
    const isContract =
        !OWN_CLASSES.includes(assetClass) && assetClass !== 'index'
    const ofDays: [name: string, value: string | null][] = [
        [
            'Open',
            today === undefined || change?.isNextDay
                ? null
                : priceText(today.open),
        ],
        [
            'Close before',
            change?.before == null ? null : priceText(change.before),
        ],
        ['Volume', today?.volume ? volumeText(today.volume) : null],
    ]
    const ofContracts: typeof ofDays = [
        ['Expires', expires && dayText(expires)],
        ['Smallest move', step && amountText(step)],
        ['A move of 1 is worth', worth && amountText(worth)],
        [
            'The smallest move is worth',
            worth === null || step === null
                ? null
                : priceText(Number((Number(worth) * Number(step)).toFixed(8))),
        ],
    ]

    return [
        ...(hasDays ? ofDays : []),
        ...(isContract ? ofContracts : []),
        ...(hasDays ? [['Daily prices from', source || null] as const] : []),
    ].map(([name, value]) => ({ name, value }))
}

const volumeText = (volume: number): string =>
    volume.toLocaleString(undefined, {
        notation: volume >= 1_000_000 ? 'compact' : 'standard',
        maximumFractionDigits: 2,
    })

/** The position and the open orders in it. */
function Held({ details, desk }: { details: SymbolDetails; desk: Desk }) {
    const { book, trader } = desk
    useStore(book, DRAW_MS)
    const key = keyOfPosition(details)
    const position = book.positions.get(key)
    const orders = book.working.filter(order => keyOfPosition(order) === key)

    return (
        (position !== undefined || orders.length > 0) && (
            <>
                <h3 className={styles.part}>In this account</h3>
                {position !== undefined && (
                    <p className={styles.row}>
                        <span>
                            <Badge side={position.side} />{' '}
                            {amountText(position.quantity)}
                            {position.averageEntryPrice !== null && (
                                <span className={styles.about}>
                                    {' '}
                                    at {priceText(position.averageEntryPrice)}
                                </span>
                            )}
                        </span>
                        <Profit amount={book.profitOf(position)} />
                    </p>
                )}
                {orders.map(order => (
                    <button
                        key={order.id}
                        type="button"
                        className={styles.row}
                        onClick={() => desk.showOrder(order)}
                    >
                        <span>
                            <Badge side={order.side} /> {sizeOf(order)}
                            <span className={styles.about}>
                                {' '}
                                {aboutText(
                                    order,
                                    trader.nameOf(order),
                                ).toLowerCase()}
                            </span>
                        </span>
                        <Status order={order} />
                    </button>
                ))}
            </>
        )
    )
}
