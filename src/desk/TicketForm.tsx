import type { AccountBook } from '@traderspost/accounts'
import { priceText } from '@traderspost/accounts/text'
import type { Quote } from '@traderspost/chart'
import { AccountLine, Button, CloseButton, useStore } from '@traderspost/react'
import { OrderForm } from '@traderspost/react/orders'
import styles from './TicketForm.module.css'
import type { ChartTicket } from './ticket.ts'

/** Ticks come faster than anyone reads. */
const DRAW_MS = 50

/** The order form beside the chart, with what is ordered above it. */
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
    useStore(quote, DRAW_MS)
    const { instrument, charted, price } = ticket

    return (
        <OrderForm
            id="ticket"
            className={styles.ticket}
            ticket={ticket}
            book={book}
            onAllow={onAllow}
            {...(ticket.why === 'index' && ticket.hasOptions
                ? {
                      why: 'An index cannot be traded. Choose one of its options.',
                  }
                : {})}
            onKeyDown={({ key }) => key === 'Escape' && onHide()}
        >
            <header>
                <h2>{instrument.symbol}</h2>
                <span>{price === null ? '' : priceText(price)}</span>
                <CloseButton label="Hide the order form" onClick={onHide} />
            </header>
            <AccountLine account={book.account} />
            {!ticket.isCharted && (
                <>
                    <p className={styles.about}>{instrument.about}</p>
                    <Button
                        look="link"
                        className={styles.back ?? ''}
                        onClick={() => ticket.trade(charted)}
                    >
                        Back to {charted.symbol}
                    </Button>
                </>
            )}
        </OrderForm>
    )
}
