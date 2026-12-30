import { CLASS_NAMES } from '@traderspost/accounts/text'
import { TIMEFRAMES } from '@traderspost/chart'
import {
    AccountMenu,
    CONNECT_PAGE,
    Logo,
    Pending,
    StatusLight,
    SymbolPicker,
    useStore,
} from '@traderspost/react'
import { useChartStatus } from '@traderspost/react/chart'
import { type Ref, useState } from 'react'
import { symbols } from '../traderspost/client.ts'
import { signIn } from '../traderspost/sign-in.ts'
import { Check } from '../ui/Field.tsx'
import { InfoButton } from '../ui/InfoButton.tsx'
import type { Workspace } from '../workspace.ts'
import styles from './Header.module.css'

/** The logo, or only its sign where the header is full. */
export const Brand = () => (
    <>
        <Logo className={styles.words ?? ''} />
        <Logo className={styles.sign ?? ''} isIcon />
    </>
)

/** Whose chart it is, of what, and how: each choice is there at once. */
export function Header({
    workspace,
    tradeButton,
}: {
    workspace: Workspace
    tradeButton: Ref<HTMLButtonElement>
}) {
    const { accounts, chart, desk } = workspace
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
                    <button
                        type="button"
                        className={`tp-link ${styles.picked}`}
                        onClick={() => ticket.toggle(true)}
                    >
                        Option: {ticket.instrument.about}
                    </button>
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
                        <button
                            type="button"
                            id="options"
                            aria-haspopup="dialog"
                            onClick={() => desk.openChain()}
                        >
                            Options
                        </button>
                    )}
                    {hasAccount && (
                        <button
                            type="button"
                            id="trade"
                            ref={tradeButton}
                            className={styles.trade}
                            aria-controls="ticket"
                            aria-expanded={ticket.isOpen}
                            onClick={() => ticket.toggle()}
                        >
                            Trade
                        </button>
                    )}
                    <button
                        type="button"
                        className="tp-link"
                        onClick={() => signIn.end()}
                    >
                        Sign out
                    </button>
                </div>
            </div>
            <div className={styles.row}>
                <fieldset className={styles.timeframes}>
                    <legend className="tp-hint">Timeframe</legend>
                    {Object.entries(TIMEFRAMES).map(([value, label]) => (
                        <label key={value}>
                            <input
                                type="radio"
                                name="timeframe"
                                value={value}
                                checked={value === timeframe}
                                onChange={() =>
                                    workspace.choose({ timeframe: value })
                                }
                            />
                            {label}
                        </label>
                    ))}
                </fieldset>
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
                <div className={styles.data}>
                    <span className="wide">Market data from </span>
                    {market.feed.label}{' '}
                    {market.isAway && (
                        <button
                            type="button"
                            className="tp-link"
                            title={market.reason}
                            onClick={() => chart.retry()}
                        >
                            Try {account.broker} again
                        </button>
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
