import type { AccountBook } from '@traderspost/accounts'
import {
    DURATION_NAMES,
    positionText,
    priceOrNone,
    priceText,
    TYPE_NAMES,
    words,
} from '@traderspost/accounts/text'
import type { Quote } from '@traderspost/chart'
import {
    hasLimit,
    hasStop,
    hasTrail,
    type OrderFields,
} from '@traderspost/orders'
import {
    sizeText,
    sumsOf,
    warningText,
    whyText,
} from '@traderspost/orders/text'
import { type SubmitEvent, useLayoutEffect, useRef } from 'react'
import { AccountLine } from '../ui/AccountLine.tsx'
import { CloseButton } from '../ui/CloseButton.tsx'
import { Check, NumberField, SelectField } from '../ui/Field.tsx'
import { useStore } from '../ui/use-store.ts'
import { Profit } from './parts.tsx'
import styles from './TicketForm.module.css'
import type { ChartTicket } from './ticket.ts'

/** Ticks come faster than anyone reads. */
const DRAW_MS = 50

const SIDES = [
    ['buy', 'Buy'],
    ['sell', 'Sell'],
] as const

/** The order form. It offers what the broker takes for what is ordered. */
export function TicketForm({
    ticket,
    book,
    quote,
    onAllow,
    onHide,
}: {
    ticket: ChartTicket
    book: AccountBook
    quote: Quote
    /** Asks to trade with real money too. */
    onAllow: () => void
    onHide: () => void
}) {
    useStore(ticket)
    useStore(book, DRAW_MS)
    useStore(quote, DRAW_MS)
    const form = useRef<HTMLFormElement>(null)
    const { fields, instrument, can, isReady, focus } = ticket
    const { account } = book
    const isLoading = ticket.why === 'loading'
    const why =
        ticket.why === 'index' && ticket.hasOptions
            ? 'An index cannot be traded. Choose one of its options.'
            : whyText(ticket, account)
    // After the fields can be typed in, and each time it is asked for, also twice for the same one.
    useLayoutEffect(() => {
        if (focus !== null) {
            const field = form.current?.elements.namedItem(focus)
            if (field instanceof HTMLElement) {
                field.focus()
            }
            ticket.focus = isReady ? null : focus
        }
    })

    return (
        <form
            ref={form}
            id="ticket"
            className={styles.ticket}
            aria-label="Order form"
            onSubmit={(event: SubmitEvent) => {
                event.preventDefault()
                ticket.review()
            }}
            onKeyDown={({ key }) => key === 'Escape' && onHide()}
        >
            <header>
                <h2>{instrument.symbol}</h2>
                <span>
                    {ticket.price === null ? '' : priceText(ticket.price)}
                </span>
                <CloseButton label="Hide the order form" onClick={onHide} />
            </header>
            <AccountLine account={account} />
            {!ticket.isCharted && (
                <>
                    <p className={styles.about}>{instrument.about}</p>
                    <button
                        type="button"
                        className={`link ${styles.back}`}
                        onClick={() => ticket.trade(ticket.charted)}
                    >
                        Back to {ticket.charted.symbol}
                    </button>
                </>
            )}
            <Held ticket={ticket} book={book} />
            <p className={styles.why} role="status">
                {isLoading ? <span className="hint">{why}</span> : why}
            </p>
            {can !== null && !isLoading && !account.canTrade && (
                <button type="button" className="link" onClick={onAllow}>
                    Sign in again to allow it
                </button>
            )}
            {/* An empty form says nothing the line above it does not. */}
            {(isLoading || (can?.supportedOrderTypes.length ?? 0) > 0) && (
                <fieldset className={styles.fields} disabled={!isReady}>
                    <Fields ticket={ticket} />
                    <div className={styles.send}>
                        <button type="submit" data-side={fields.side}>
                            Review {fields.side} order
                        </button>
                    </div>
                </fieldset>
            )}
        </form>
    )
}

/** What is held of it already, as an order the other way gets out of that. */
function Held({
    ticket: { held },
    book,
}: {
    ticket: ChartTicket
    book: AccountBook
}) {
    return (
        held !== undefined && (
            <p className={styles.held}>
                <span>
                    {positionText(held).replace(` ${held.symbol}`, '')} at{' '}
                    {priceOrNone(held.averageEntryPrice)}
                </span>
                <Profit amount={book.profitOf(held)} />
            </p>
        )
    )
}

type TextField = Exclude<keyof OrderFields, 'side' | 'trail' | 'isExtended'>

function Fields({ ticket }: { ticket: ChartTicket }) {
    const { fields, can, canRisk, summary } = ticket
    const { hasExits, hasExtended } = ticket.extras
    const { type } = fields
    const sums = sumsOf(ticket)
    /** The name and the value of a field, and what typing in it does. */
    const bind = (name: TextField) => ({
        name,
        value: name === 'quantity' ? summary.quantity : fields[name],
        onChange: ({
            target,
        }: {
            target: HTMLInputElement | HTMLSelectElement
        }) => ticket.set({ [name]: target.value }),
    })

    return (
        <>
            <div className={styles.sides} role="radiogroup" aria-label="Side">
                {SIDES.map(([value, label]) => (
                    <label key={value} data-side={value}>
                        <input
                            type="radio"
                            name="side"
                            value={value}
                            checked={fields.side === value}
                            onChange={() => ticket.set({ side: value })}
                        />
                        {label}
                    </label>
                ))}
            </div>
            <SelectField
                label="Order type"
                {...bind('type')}
                options={(can?.supportedOrderTypes ?? []).map(one => [
                    one,
                    TYPE_NAMES[one] ?? words(one),
                ])}
            />
            {(hasStop(type) || hasLimit(type)) && (
                <div className={styles.pair}>
                    {hasStop(type) && (
                        <NumberField
                            label="Stop price"
                            {...bind('stop')}
                            required
                        />
                    )}
                    {hasLimit(type) && (
                        <NumberField
                            label="Limit price"
                            {...bind('limit')}
                            required
                        />
                    )}
                </div>
            )}
            {hasTrail(type) && (
                <div className={styles.pair}>
                    <SelectField
                        label="Trail by"
                        name="trail"
                        value={fields.trail}
                        onChange={({ target }) =>
                            ticket.set({
                                trail:
                                    target.value === 'percent'
                                        ? 'percent'
                                        : 'amount',
                            })
                        }
                        options={[
                            ['amount', 'Price distance'],
                            ['percent', 'Percent'],
                        ]}
                    />
                    <NumberField
                        label="Distance"
                        {...bind('distance')}
                        required
                    />
                </div>
            )}
            <div className={styles.pair}>
                <NumberField label="Quantity" {...bind('quantity')} required />
                {canRisk && (
                    <NumberField
                        label="Or risk at most"
                        {...bind('risk')}
                        placeholder="Optional"
                        aria-describedby="ticket-size"
                    />
                )}
            </div>
            <p id="ticket-size" className={styles.size} role="status">
                {sizeText(ticket)}
            </p>
            {hasExits && (
                <div className={styles.pair}>
                    <div>
                        <NumberField
                            label="Take profit"
                            {...bind('profit')}
                            placeholder="Optional"
                            aria-describedby="ticket-profit"
                        />
                        <ComesTo id="ticket-profit" amount={summary.profit} />
                    </div>
                    <div>
                        <NumberField
                            label="Stop loss"
                            {...bind('loss')}
                            placeholder="Optional"
                            aria-describedby="ticket-loss"
                        />
                        <ComesTo id="ticket-loss" amount={summary.loss} />
                    </div>
                </div>
            )}
            <SelectField
                label="Duration"
                {...bind('duration')}
                options={(can?.timeInForces ?? [])
                    .filter(one => one !== 'gtd')
                    .map(one => [one, DURATION_NAMES[one] ?? words(one)])}
            />
            {hasExtended && (
                <Check
                    label="Also outside regular hours"
                    name="isExtended"
                    checked={fields.isExtended}
                    onChange={({ target }) =>
                        ticket.set({ isExtended: target.checked })
                    }
                />
            )}
            {sums.length > 0 && (
                <dl className={styles.sums}>
                    {sums.map(([name, text]) => (
                        <div key={name}>
                            <dt>{name}</dt>
                            <dd>{text}</dd>
                        </div>
                    ))}
                </dl>
            )}
            <p className={styles.warning} role="status">
                {warningText(ticket)}
            </p>
        </>
    )
}

/** What an exit comes to, under its field. */
const ComesTo = ({ id, amount }: { id: string; amount: number | null }) => (
    <span id={id} className={styles.comesTo}>
        {amount !== null && <Profit amount={amount} />}
    </span>
)
