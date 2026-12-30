import {
    type ReactNode,
    type Ref,
    useEffect,
    useReducer,
    useState,
} from 'react'
import icon from '../assets/traderspost-icon.svg'
import logo from '../assets/traderspost-logo.svg'
import { TIMEFRAMES } from '../chart/market.ts'
import { statusText } from '../chart/status.ts'
import { SymbolPicker } from '../symbols/SymbolPicker.tsx'
import { CLASS_NAMES } from '../symbols/search.ts'
import type { Account } from '../traderspost/accounts.ts'
import { signOut } from '../traderspost/signed-in.ts'
import { Check } from '../ui/Field.tsx'
import { useStore } from '../ui/use-store.ts'
import { CONNECT_PAGE } from '../welcome/brokers.ts'
import type { Workspace } from '../workspace.ts'
import styles from './Header.module.css'

export const Brand = () => (
    <picture className={styles.brand}>
        <source media="(max-width: 1100px)" srcSet={icon} />
        <img src={logo} alt="TradersPost" />
    </picture>
)

export const SignOutButton = () => (
    <button type="button" className="link" onClick={() => signOut()}>
        Sign out
    </button>
)

export const HeaderRow = ({ children }: { children: ReactNode }) => (
    <div className={styles.row}>{children}</div>
)

/** Whose chart it is, of what, and how: each choice is there at once. */
export function Header({
    workspace,
    tradeButton,
}: {
    workspace: Workspace
    tradeButton: Ref<HTMLButtonElement>
}) {
    const { accounts, market, desk, view } = workspace
    const { ticket } = desk
    useStore(market)
    useStore(ticket)
    const { account, ticker, timeframe, isExtended } = market
    const hasAccount = account.id !== undefined
    const [hasTrades, setHasTrades] = useState(workspace.hasTrades)

    return (
        <header>
            <HeaderRow>
                <Brand />
                <SymbolPicker
                    account={account}
                    symbol={ticker.symbol}
                    onPick={picked => workspace.choose({ ticker: picked })}
                />
                <Price workspace={workspace} />
                <div className={styles.name}>
                    {[ticker.about, CLASS_NAMES[ticker.assetClass]]
                        .filter(Boolean)
                        .join(' · ')}
                </div>
                <div className={styles.whose}>
                    {hasAccount ? (
                        <AccountPicker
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
                    <SignOutButton />
                </div>
            </HeaderRow>
            <HeaderRow>
                <fieldset className={styles.timeframes}>
                    <legend className="hint">Timeframe</legend>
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
                            className="link"
                            title={market.reason}
                            onClick={() => view.retry()}
                        >
                            Try {account.broker} again
                        </button>
                    )}
                </div>
                <StatusText workspace={workspace} />
            </HeaderRow>
        </header>
    )
}

/** The price of the symbol and its change since the close before. */
function Price({ workspace: { quote } }: { workspace: Workspace }) {
    useStore(quote)
    const { text } = quote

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

const MODES = [
    ['live', 'Live accounts'],
    ['paper', 'Paper accounts'],
] as const

function AccountPicker({
    accounts,
    chosen,
    onChoose,
}: {
    accounts: Account[]
    chosen: Account
    onChoose: (account: Account) => void
}) {
    return (
        <div className={styles.account}>
            <label htmlFor="account" className="hint">
                Account
            </label>
            <select
                id="account"
                value={chosen.key}
                onChange={({ target }) =>
                    onChoose(
                        accounts.find(({ key }) => key === target.value) ??
                            chosen,
                    )
                }
            >
                {MODES.map(([mode, title]) => {
                    const own = accounts.filter(one => one.mode === mode)

                    return (
                        own.length > 0 && (
                            <optgroup key={mode} label={title}>
                                {own.map(({ key, label }) => (
                                    <option key={key} value={key}>
                                        {label}
                                    </option>
                                ))}
                            </optgroup>
                        )
                    )
                })}
            </select>
        </div>
    )
}

/** A market opens and closes without a message. */
const LOOK_AGAIN_MS = 15_000

function StatusText({
    workspace: { status, market, quote },
}: {
    workspace: Workspace
}) {
    useStore(status)
    useStore(market)
    useStore(quote)
    const [, lookAgain] = useReducer((count: number) => count + 1, 0)
    useEffect(() => {
        const timer = setInterval(lookAgain, LOOK_AGAIN_MS)

        return () => clearInterval(timer)
    }, [])
    const [text, kind] = statusText(status.link, market, quote)

    return <StatusLight text={text} kind={kind} />
}

export const StatusLight = ({ text, kind }: { text: string; kind: string }) => (
    <output id="status" className={styles.status} data-kind={kind}>
        {text}
    </output>
)
