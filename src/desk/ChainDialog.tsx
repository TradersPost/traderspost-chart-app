import type { Instrument } from '@traderspost/accounts'
import { amountText, priceText } from '@traderspost/accounts/text'
import type { Quote } from '@traderspost/chart'
import type { OptionStrike, OptionType, OrderSide } from '@traderspost/sdk'
import { Fragment, useEffect, useLayoutEffect, useRef } from 'react'
import { AccountLine } from '../ui/AccountLine.tsx'
import { CloseButton } from '../ui/CloseButton.tsx'
import { Dialog } from '../ui/Dialog.tsx'
import { Pending } from '../ui/Pending.tsx'
import { useStore } from '../ui/use-store.ts'
import styles from './ChainDialog.module.css'
import type { OptionChain, StrikeRow } from './chain.ts'
import { awayText, dayText, expirationText } from './text.ts'

/** The quotes of all strikes come at once, and none is read before the next. */
const DRAW_MS = 50

/** As many as there is room for while they are read. */
const SOME_DATES = [1, 2, 3, 4, 5, 6, 7]

type Pick = (contract: Instrument, side: OrderSide, price: string) => void

/** The option chain: choose an expiration, then a price to buy or sell a contract at. */
export function ChainDialog({
    chain,
    quote,
    onPick,
    onClose,
}: {
    chain: OptionChain
    /** Of the stock or index. */
    quote: Quote
    onPick: Pick
    onClose: () => void
}) {
    useStore(chain)
    useStore(quote, DRAW_MS)
    useEffect(() => chain.open(), [chain])
    const { ticker, account, dates, rows, note, hasMore, isLoading } = chain
    const { price } = quote

    return (
        <Dialog
            id="chain"
            className={styles.chain ?? ''}
            aria-labelledby="chain-title"
            isLight
            onClose={onClose}
        >
            <header>
                <h2 id="chain-title">{ticker.symbol} options</h2>
                <span>{price === null ? '' : priceText(price)}</span>
                <CloseButton label="Close the options" onClick={onClose} />
            </header>
            <AccountLine account={account} />
            {dates.length === 0 && isLoading && (
                <div className={styles.dates} aria-hidden="true">
                    {SOME_DATES.map(key => (
                        <div key={key} className={styles.date}>
                            <b>
                                <Pending />
                            </b>
                            <span>
                                <Pending />
                            </span>
                        </div>
                    ))}
                </div>
            )}
            {dates.length > 0 && (
                <div
                    className={styles.dates}
                    role="radiogroup"
                    aria-label="Expiration"
                >
                    {dates.map(({ expirationDate, daysToExpiration }) => (
                        <label key={expirationDate} className={styles.date}>
                            <input
                                type="radio"
                                name="expiration"
                                value={expirationDate}
                                checked={expirationDate === chain.date}
                                onChange={() => chain.choose(expirationDate)}
                            />
                            <b>
                                {expirationText(
                                    expirationDate,
                                    daysToExpiration,
                                )}
                            </b>
                            <span>{awayText(daysToExpiration)}</span>
                        </label>
                    ))}
                </div>
            )}
            {rows.length === 0 ? (
                <div id="chain-rows" className={styles.rows}>
                    <p className={styles.none}>{note}</p>
                </div>
            ) : (
                <Strikes
                    // Another date starts in the middle again.
                    key={rows[0]?.call.symbol}
                    chain={chain}
                    price={price}
                    onPick={onPick}
                />
            )}
            <footer>
                <p className="help">
                    Choose an ask to buy or a bid to sell, and review the order
                    before it is sent. Shaded contracts are in the money.
                </p>
                {/* Its room stays, for the words beside it not to move. */}
                <button
                    type="button"
                    data-none={!(hasMore || isLoading) || undefined}
                    disabled={isLoading}
                    onClick={() => chain.showMore()}
                >
                    More strikes
                </button>
            </footer>
        </Dialog>
    )
}

function Strikes({
    chain,
    price,
    onPick,
}: {
    chain: OptionChain
    price: number | null
    onPick: Pick
}) {
    const { rows, isBusy, ticker, prices } = chain
    useStore(prices, DRAW_MS)
    const box = useRef<HTMLDivElement>(null)
    useLayoutEffect(() => {
        if (box.current !== null && rows.length > 0) {
            center(box.current)
        }
    }, [rows])
    // The price of the stock is a row between the strikes.
    const above =
        price === null ? null : rows.findIndex(({ strike }) => strike >= price)
    const now = price !== null && (
        <tr className={styles.now} data-now>
            <td colSpan={5}>
                <span>
                    {ticker.symbol} {priceText(price)}
                </span>
            </td>
        </tr>
    )

    return (
        <div ref={box} id="chain-rows" className={styles.rows} inert={isBusy}>
            <table>
                <thead>
                    <tr>
                        <th scope="colgroup" colSpan={2}>
                            Calls
                        </th>
                        <th />
                        <th scope="colgroup" colSpan={2}>
                            Puts
                        </th>
                    </tr>
                    <tr>
                        <th scope="col">Bid</th>
                        <th scope="col">Ask</th>
                        <th scope="col">Strike</th>
                        <th scope="col">Bid</th>
                        <th scope="col">Ask</th>
                    </tr>
                </thead>
                <tbody>
                    {rows.map((row, index) => (
                        <Fragment key={row.name}>
                            {index === above && now}
                            <Strike
                                chain={chain}
                                row={row}
                                price={price}
                                onPick={onPick}
                            />
                        </Fragment>
                    ))}
                    {above === -1 && now}
                </tbody>
            </table>
        </div>
    )
}

/** Scrolls to the strikes around the price, with a whole row at the top. */
function center(box: HTMLElement): void {
    const table = box.querySelector('table')
    const rows = [...(table?.tBodies[0]?.rows ?? [])]
    const middle =
        rows.find(row => 'now' in row.dataset) ??
        rows[Math.floor(rows.length / 2)]
    if (middle === undefined) {
        return
    }
    const headHeight = table?.tHead?.offsetHeight ?? 0
    const half = (box.clientHeight - headHeight) / 2
    const top = rows.find(row => middle.offsetTop - row.offsetTop <= half)
    box.scrollTop = (top?.offsetTop ?? 0) - headHeight
}

function Strike({
    chain,
    row: { name, strike, call, put },
    price,
    onPick,
}: {
    chain: OptionChain
    row: StrikeRow
    price: number | null
    onPick: Pick
}) {
    const inMoney =
        price === null || strike === price
            ? undefined
            : strike < price
              ? 'call'
              : 'put'
    const cells = (contract: OptionStrike | undefined, type: OptionType) =>
        (['bid', 'ask'] as const).map(kind => (
            <td key={kind} data-in-money={type === inMoney || undefined}>
                {contract?.symbol != null && (
                    <PriceButton
                        chain={chain}
                        contract={contract}
                        type={type}
                        kind={kind}
                        onPick={onPick}
                    />
                )}
            </td>
        ))

    return (
        <tr>
            {cells(call, 'call')}
            <th scope="row">{name}</th>
            {cells(put, 'put')}
        </tr>
    )
}

/** The bid sells the contract and the ask buys it. */
function PriceButton({
    chain,
    contract,
    type,
    kind,
    onPick,
}: {
    chain: OptionChain
    contract: OptionStrike
    type: OptionType
    kind: 'bid' | 'ask'
    onPick: Pick
}) {
    const { ticker, date } = chain
    const price = chain.prices.of(contract, kind)
    const side = kind === 'ask' ? 'buy' : 'sell'
    const about = `${ticker.symbol} ${dayText(date)} ${amountText(contract.price)} ${type}`

    return (
        <button
            type="button"
            data-side={price === null ? undefined : side}
            title={`${side === 'buy' ? 'Buy' : 'Sell'} ${about}`}
            onClick={() =>
                onPick(
                    {
                        symbol: contract.symbol ?? '',
                        assetClass:
                            ticker.assetClass === 'index'
                                ? 'index_options'
                                : 'option',
                        about,
                    },
                    side,
                    price ?? '',
                )
            }
        >
            {price === null ? '–' : priceText(price)}
        </button>
    )
}
