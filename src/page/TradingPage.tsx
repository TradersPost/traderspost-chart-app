import type { Problem } from '@traderspost/chart'
import { useEffect, useRef } from 'react'
import { ProblemText, Stage } from '../chart/Stage.tsx'
import { ActionMenu } from '../desk/ActionMenu.tsx'
import { BookPanel } from '../desk/BookPanel.tsx'
import { ChainDialog } from '../desk/ChainDialog.tsx'
import { ConfirmDialog } from '../desk/ConfirmDialog.tsx'
import type { Desk } from '../desk/desk.ts'
import { OrderDialog } from '../desk/OrderDialog.tsx'
import { OrderEditor } from '../desk/OrderEditor.tsx'
import { SymbolDialog } from '../desk/SymbolDialog.tsx'
import { TicketForm } from '../desk/TicketForm.tsx'
import { goToSignIn } from '../traderspost/sign-in.ts'
import { useStore } from '../ui/use-store.ts'
import type { Arrival } from '../welcome/arrival.ts'
import type { Workspace } from '../workspace.ts'
import {
    Brand,
    Header,
    HeaderRow,
    SignOutButton,
    StatusLight,
} from './Header.tsx'
import styles from './TradingPage.module.css'

/** The page of a customer who is signed in: the chart, the account under it and the order form beside it. */
export function TradingPage({
    workspace,
    arrival,
}: {
    workspace: Workspace
    arrival: Arrival
}) {
    const { chart, book, desk } = workspace
    const { market, quote } = chart
    const { ticket } = desk
    useStore(market)
    useStore(ticket)
    useStore(arrival)
    const tradeButton = useRef<HTMLButtonElement>(null)
    const { symbol } = market.ticker
    useEffect(() => {
        document.title = `${symbol} chart | TradersPost`
    }, [symbol])

    return (
        <div className={styles.page} data-arrival={arrival.phase}>
            <Header workspace={workspace} tradeButton={tradeButton} />
            <main>
                <Stage workspace={workspace} />
                {market.account.id !== undefined && (
                    <BookPanel
                        desk={desk}
                        onChart={ticker => workspace.choose({ ticker })}
                    />
                )}
                {ticket.isOpen && (
                    <TicketForm
                        ticket={ticket}
                        book={book}
                        quote={quote}
                        onAllow={() =>
                            goToSignIn(true).catch((error: unknown) => {
                                console.error(error)
                                desk.notice.say(
                                    'TradersPost could not be reached. Try again.',
                                )
                            })
                        }
                        onHide={() => {
                            ticket.toggle(false)
                            tradeButton.current?.focus()
                        }}
                    />
                )}
            </main>
            <Dialogs desk={desk} workspace={workspace} />
        </div>
    )
}

/** What is open over the page. */
function Dialogs({ desk, workspace }: { desk: Desk; workspace: Workspace }) {
    useStore(desk)
    const { editing, chain, menu, order, symbol } = desk

    return (
        <>
            {menu !== null && (
                <ActionMenu menu={menu} onClose={() => desk.closeMenu()} />
            )}
            {order !== null && (
                <OrderDialog key={order.id} order={order} desk={desk} />
            )}
            {symbol !== null && (
                <SymbolDialog
                    key={symbol.symbol}
                    details={symbol}
                    desk={desk}
                    onChart={ticker => workspace.choose({ ticker })}
                />
            )}
            {editing !== null && (
                <OrderEditor
                    order={editing}
                    desk={desk}
                    onChange={change => {
                        desk.edit(null)
                        desk.trader.modify(editing, change)
                    }}
                    onClose={() => desk.edit(null)}
                />
            )}
            {chain !== null && (
                <ChainDialog
                    chain={chain}
                    quote={workspace.chart.quote}
                    onPick={(contract, side, price) => {
                        desk.closeChain()
                        desk.ticket.pick(contract, side, price)
                    }}
                    onClose={() => desk.closeChain()}
                />
            )}
            <ConfirmDialog confirmation={desk.confirmation} />
        </>
    )
}

/** The page before the accounts are read, or with why they could not be. */
export const WaitingPage = ({ problem }: { problem: Problem | null }) => (
    <div className={styles.page}>
        <header>
            <HeaderRow>
                <Brand />
                <div className={styles.end}>
                    <SignOutButton />
                </div>
                <StatusLight
                    {...(problem === null
                        ? { text: 'Connecting', kind: 'wait' }
                        : { text: 'No data', kind: '' })}
                />
            </HeaderRow>
        </header>
        <main>
            {problem !== null && (
                <ProblemText
                    problem={problem}
                    onRetry={() => location.reload()}
                />
            )}
        </main>
    </div>
)
