import {
    AlertDialog,
    Button,
    ChainDialog,
    SignalToasts,
    useStore,
} from '@traderspost/react'
import {
    ChartGridView,
    ChartToolbar,
    SymbolDialog,
} from '@traderspost/react/chart'
import {
    ActionMenu,
    OrderDialog,
    OrderEditor,
    ReviewDialog,
} from '@traderspost/react/orders'
import { useEffect, useRef } from 'react'
import { BookPanel } from '../desk/BookPanel.tsx'
import type { Desk } from '../desk/desk.ts'
import { TicketForm } from '../desk/TicketForm.tsx'
import { symbols } from '../traderspost/client.ts'
import { goToSignIn } from '../traderspost/sign-in.ts'
import type { Arrival } from '../welcome/arrival.ts'
import type { Workspace } from '../workspace.ts'
import { Header } from './Header.tsx'
import styles from './TradingPage.module.css'
import { WatchlistColumn } from './WatchlistColumn.tsx'

/** The page of a customer who is signed in: the chart, the account under it and the order form beside it. */
export function TradingPage({
    workspace,
    arrival,
}: {
    workspace: Workspace
    arrival: Arrival
}) {
    const { grid, book, desk } = workspace
    useStore(grid)
    const { chart } = workspace
    const { market, quote } = chart
    const { ticket } = desk
    useStore(market)
    useStore(desk)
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
                <ChartGridView
                    grid={grid}
                    toolbar={active => (
                        <ChartToolbar
                            chart={active}
                            find={(typed, one) => symbols.find(typed, one)}
                        />
                    )}
                />
                {market.account.id !== undefined && (
                    <BookPanel
                        desk={desk}
                        onChart={ticker => workspace.choose({ ticker })}
                    />
                )}
                {workspace.isWatching && (
                    <WatchlistColumn workspace={workspace} />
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
    const { ticket, book, trader, capabilities } = desk
    useStore(workspace.grid)
    const { market, quote } = workspace.chart
    useStore(desk)
    // The option chain shows the price of what is charted.
    useStore(quote, 50)
    const { editing, chain, menu, order, symbol } = desk

    return (
        <>
            {menu !== null && (
                <ActionMenu menu={menu} onClose={() => desk.closeMenu()} />
            )}
            {order !== null && (
                <OrderDialog
                    key={order.id}
                    order={order}
                    book={book}
                    trader={trader}
                    capabilities={capabilities}
                    onOrder={one => desk.showOrder(one)}
                    onSymbol={one => desk.showSymbol(one)}
                    onEdit={one => desk.edit(one)}
                    onClose={() => desk.closeDetails()}
                />
            )}
            {symbol !== null && (
                <SymbolDialog
                    key={symbol.symbol}
                    details={symbol}
                    book={book}
                    nameOf={one => desk.nameOf(one)}
                    onOrder={one => desk.showOrder(one)}
                    onClose={() => desk.closeDetails()}
                >
                    {!symbol.isCharted ? (
                        <Button
                            look="main"
                            size="large"
                            className={styles.wide ?? ''}
                            onClick={() => {
                                desk.closeDetails()
                                workspace.choose({
                                    ticker: {
                                        symbol: symbol.symbol,
                                        assetClass: symbol.assetClass,
                                        about: symbol.ticker?.description ?? '',
                                    },
                                })
                            }}
                        >
                            Show the chart
                        </Button>
                    ) : (
                        market.account.canTrade &&
                        !ticket.isOpen && (
                            <Button
                                look="main"
                                size="large"
                                className={styles.wide ?? ''}
                                onClick={() => {
                                    desk.closeDetails()
                                    ticket.toggle(true)
                                }}
                            >
                                Trade {symbol.symbol}
                            </Button>
                        )
                    )}
                </SymbolDialog>
            )}
            {editing !== null && (
                <OrderEditor
                    order={editing}
                    book={book}
                    trader={trader}
                    capabilities={capabilities}
                    onClose={() => desk.edit(null)}
                />
            )}
            {chain !== null && (
                <ChainDialog
                    chain={chain}
                    price={quote.price}
                    onPick={(contract, side, price) => {
                        desk.closeChain()
                        ticket.pick(contract, side, price)
                    }}
                    onClose={() => desk.closeChain()}
                />
            )}
            {desk.isAlerting && (
                <AlertDialog
                    alerts={workspace.alerts}
                    instrument={market.ticker}
                    price={quote.price}
                    onClose={() => desk.closeAlerts()}
                />
            )}
            <ReviewDialog confirmation={desk.confirmation} />
            <SignalToasts
                signals={workspace.signals}
                onSymbol={one =>
                    workspace.choose({ ticker: { ...one, about: '' } })
                }
            />
        </>
    )
}
