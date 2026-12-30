import type { ReactNode } from 'react'
import { useEffect } from 'react'
import { tradesWithStocks } from '../chart/market-hours.ts'
import { changeText } from '../chart/quote.ts'
import { amountText, priceText } from '../format.ts'
import { rangeOf, type SymbolDetails } from '../symbols/details.ts'
import { CLASS_NAMES, optionOf } from '../symbols/search.ts'
import type { Instrument } from '../traderspost/accounts.ts'
import { keyOfPosition } from '../traderspost/orders.ts'
import { CloseButton } from '../ui/CloseButton.tsx'
import { Dialog } from '../ui/Dialog.tsx'
import { useStore } from '../ui/use-store.ts'
import type { Detail } from './confirmation.ts'
import type { Desk } from './desk.ts'
import { Details, Figures } from './Facts.tsx'
import { Badge, Profit, Status } from './parts.tsx'
import styles from './SymbolDialog.module.css'
import { aboutText, dayText, priceOrNone, sizeOf } from './text.ts'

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
    const { isLoading, isCharted, account } = details
    const about = aboutOf(details)
    const close = () => desk.closeDetails()
    const chart = () => {
        close()
        onChart({ symbol, assetClass, about: ticker?.description ?? '' })
    }
    const today = days.at(-1)
    const now = details.market

    return (
        <Dialog
            id="symbol-details"
            aria-labelledby="symbol-title"
            isLight
            onClose={close}
        >
            <header className={styles.title}>
                <h2 id="symbol-title">{symbol}</h2>
                <CloseButton label="Close the symbol" onClick={close} />
            </header>
            <p className={styles.about}>{about}</p>
            <p className={styles.price}>
                <strong>{priceOrNone(price)}</strong>
                {price !== null &&
                    change !== null &&
                    change.before !== null && (
                        <span data-way={change.way}>
                            {changeText({ ...change, price })}
                        </span>
                    )}
                <span className={styles.market} data-now={now}>
                    {quote.status === 'delayed'
                        ? 'Delayed prices'
                        : MARKET_NAMES[now]}
                </span>
            </p>
            {quote.bid != null && quote.ask != null && (
                <Figures
                    figures={[
                        { name: 'Bid', value: priceText(quote.bid) },
                        { name: 'Ask', value: priceText(quote.ask) },
                        {
                            name: 'Spread',
                            value: priceText(
                                Number(
                                    (
                                        Number(quote.ask) - Number(quote.bid)
                                    ).toFixed(8),
                                ),
                            ),
                        },
                    ]}
                />
            )}
            {today !== undefined && (
                <>
                    <Range
                        name="Day"
                        range={rangeOf(
                            [today],
                            !change?.isNextDay ? price : null,
                        )}
                        price={price}
                    />
                    {days.length > 1 && (
                        <Range
                            name="Year"
                            range={rangeOf(days, price)}
                            price={price}
                        />
                    )}
                </>
            )}
            {isLoading && <p className={styles.about}>Loading its last year</p>}
            <Details details={factsOf(details)} />
            <Held details={details} desk={desk} />
            <div className="actions">
                {!isCharted && (
                    <button type="button" className="main" onClick={chart}>
                        Show the chart
                    </button>
                )}
                {isCharted && account.canTrade && !desk.ticket.isOpen && (
                    <button
                        type="button"
                        className="main"
                        onClick={() => {
                            close()
                            desk.ticket.toggle(true)
                        }}
                    >
                        Trade {symbol}
                    </button>
                )}
            </div>
        </Dialog>
    )
}

/** What it is, in one line. */
function aboutOf({ symbol, assetClass, ticker }: SymbolDetails): ReactNode {
    const option = optionOf(symbol)
    const name =
        option === null
            ? ticker?.description
            : `${option.root} ${amountText(option.strike)} ${option.kind}`

    return [name, CLASS_NAMES[assetClass], ticker?.exchange]
        .filter(Boolean)
        .join(' · ')
}

/** Where the price is between the lowest and the highest. */
function Range({
    name,
    range,
    price,
}: {
    name: string
    range: ReturnType<typeof rangeOf>
    price: number | null
}) {
    if (range === null) {
        return null
    }
    const { low, high } = range
    const part =
        price === null || high === low ? null : (price - low) / (high - low)

    return (
        <div className={styles.range}>
            <span className={styles.about}>{name}</span>
            <span>
                <span className="hint">Low </span>
                {priceText(low)}
            </span>
            <span className={styles.bar}>
                {part !== null && (
                    <i
                        style={{
                            left: `${Math.min(1, Math.max(0, part)) * 100}%`,
                        }}
                    />
                )}
            </span>
            <span>
                <span className="hint">High </span>
                {priceText(high)}
            </span>
        </div>
    )
}

/** What is known of it. What is not is left out. */
export function factsOf(details: SymbolDetails): Detail[] {
    const { symbol, assetClass, ticker, quote, days, change, source } = details
    const today = days.at(-1)
    const step = quote.minMove ?? ticker?.minMove ?? null
    const worth = Number(quote.pointValue ?? ticker?.pointValue ?? 1)
    const { expires } = details
    const next = ticker?.nextContract?.name
    const facts: [name: string, value: string | null | undefined][] = [
        ['Open', today && !change?.isNextDay ? priceText(today.open) : null],
        [
            'Close before',
            change?.before == null ? null : priceText(change.before),
        ],
        ['Volume', today?.volume ? volumeText(today.volume) : null],
        [
            tradesWithStocks(assetClass) || assetClass === 'futures'
                ? 'Expires'
                : '',
            expires && dayText(expires),
        ],
        ['Next contract', next !== symbol ? next : null],
        ['Smallest move', step && amountText(step)],
        // Only where it is not simply the price.
        ['A move of 1 is worth', worth === 1 ? null : amountText(worth)],
        [
            'The smallest move is worth',
            worth === 1 || step === null
                ? null
                : priceText(Number((worth * Number(step)).toFixed(8))),
        ],
        ['Daily prices from', source],
    ]

    return facts.flatMap(([name, value]) => (value ? [{ name, value }] : []))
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
