import { CLASS_NAMES } from '@traderspost/accounts/text'
import { TIMEFRAMES } from '@traderspost/chart'
import {
    AccountMenu,
    Button,
    Check,
    CONNECT_PAGE,
    InfoButton,
    Pending,
    Segments,
    SettingsButton,
    StatusLight,
    SymbolPicker,
    useStore,
} from '@traderspost/react'
import { GridSwitch, useChartStatus } from '@traderspost/react/chart'
import { type Ref, useState } from 'react'
import { theme } from '../theme.ts'
import { symbols } from '../traderspost/client.ts'
import { signIn } from '../traderspost/sign-in.ts'
import type { Workspace } from '../workspace.ts'
import { Brand } from './Brand.tsx'
import styles from './Header.module.css'

/** Whose chart it is, of what, and how: each choice is there at once. */
export function Header({
    workspace,
    tradeButton,
}: {
    workspace: Workspace
    tradeButton: Ref<HTMLButtonElement>
}) {
    const { accounts, grid, desk, signals } = workspace
    useStore(grid)
    useStore(desk)
    const { chart } = workspace
    const { market } = chart
    const { ticket } = desk
    useStore(market)
    useStore(ticket)
    const { account, ticker, timeframe, isExtended } = market
    const hasAccount = account.id !== undefined
    const [hasTrades, setHasTrades] = useState(workspace.hasTrades)

    return (
        <header>
            <div className={styles.row}>
                <Brand />
                <SymbolPicker
                    account={account}
                    symbol={ticker.symbol}
                    find={(typed, one) => symbols.find(typed, one)}
                    onPick={picked => workspace.choose({ ticker: picked })}
                />
                <InfoButton
                    label={ticker.symbol}
                    onClick={() => desk.showSymbol()}
                />
                <Price workspace={workspace} />
                {ticket.isOpen || ticket.isCharted ? (
                    <div className={styles.name}>
                        {[ticker.about, CLASS_NAMES[ticker.assetClass]]
                            .filter(Boolean)
                            .join(' · ')}
                    </div>
                ) : (
                    // The chart is that of the stock: only the hidden form says what would be traded.
                    <Button
                        look="link"
                        className={styles.picked ?? ''}
                        onClick={() => ticket.toggle(true)}
                    >
                        Option: {ticket.instrument.about}
                    </Button>
                )}
                <div className={styles.whose}>
                    {hasAccount ? (
                        <AccountMenu
                            accounts={accounts}
                            chosen={account}
                            onChoose={one => workspace.choose({ account: one })}
                        />
                    ) : (
                        <a
                            className={styles.connect}
                            href={CONNECT_PAGE}
                            target="_blank"
                            rel="noreferrer"
                        >
                            Connect a broker to trade
                        </a>
                    )}
                    {ticket.hasOptions && (
                        <Button
                            id="options"
                            aria-haspopup="dialog"
                            onClick={() => desk.openChain()}
                        >
                            Options
                        </Button>
                    )}
                    {hasAccount && (
                        <Button
                            id="trade"
                            ref={tradeButton}
                            look={ticket.isOpen ? 'plain' : 'main'}
                            aria-controls="ticket"
                            aria-expanded={ticket.isOpen}
                            onClick={() => ticket.toggle()}
                        >
                            Trade
                        </Button>
                    )}
                    <SettingsButton theme={theme} signals={signals} />
                    <Button look="link" onClick={() => signIn.end()}>
                        Sign out
                    </Button>
                </div>
            </div>
            <div className={styles.row}>
                <Segments
                    label="Timeframe"
                    name="timeframe"
                    className={styles.timeframes ?? ''}
                    value={timeframe}
                    options={Object.entries(TIMEFRAMES)}
                    onChoose={value => workspace.choose({ timeframe: value })}
                />
                {ticker.assetClass === 'us_equity' && (
                    <Check
                        label="Extended hours"
                        checked={isExtended}
                        onChange={({ target }) =>
                            workspace.choose({ isExtended: target.checked })
                        }
                    />
                )}
                {hasAccount && (
                    <Check
                        label="My trades"
                        checked={hasTrades}
                        onChange={({ target }) => {
                            setHasTrades(target.checked)
                            workspace.showTrades(target.checked)
                        }}
                    />
                )}
                <div className={styles.tools}>
                    <Button
                        size="small"
                        aria-haspopup="dialog"
                        onClick={() => desk.openAlerts()}
                    >
                        Alerts
                    </Button>
                    <Button
                        size="small"
                        aria-controls="watchlist"
                        aria-expanded={workspace.isWatching}
                        onClick={() => workspace.showWatchlist()}
                    >
                        Watchlist
                    </Button>
                </div>
                <div className={styles.charts}>
                    <GridSwitch grid={grid} />
                </div>
                <div className={styles.data}>
                    <span className="wide">Market data from </span>
                    {market.feed.label}{' '}
                    {market.isAway && (
                        <Button
                            look="link"
                            title={market.reason}
                            onClick={() => chart.retry()}
                        >
                            Try {account.broker} again
                        </Button>
                    )}
                </div>
                <ChartLight workspace={workspace} />
            </div>
        </header>
    )
}

/** The price of the symbol and its change since the close before. */
function Price({ workspace }: { workspace: Workspace }) {
    const { quote } = workspace.chart
    useStore(quote)
    const { text, isLoading } = quote
    if (text === null && isLoading) {
        return (
            <div className={styles.quote} aria-busy>
                <span className={styles.price}>
                    <Pending width="6ch" />
                </span>
                <Pending width="13ch" />
            </div>
        )
    }

    return (
        text !== null && (
            <div className={styles.quote}>
                <span id="price" className={styles.price}>
                    {text.price}
                </span>
                <span data-way={text.way}>{text.change}</span>
            </div>
        )
    )
}

/** Apart, so that a price only draws this again. */
function ChartLight({ workspace }: { workspace: Workspace }) {
    const [text, kind] = useChartStatus(workspace.chart)

    return <StatusLight text={text} kind={kind} />
}
