import {
    type FocusEvent,
    Fragment,
    type KeyboardEvent,
    useEffect,
    useRef,
    useState,
} from 'react'
import type { Account } from '../traderspost/accounts.ts'
import { BrokerLogo } from '../ui/BrokerLogo.tsx'
import { CONNECT_PAGE } from '../ui/brokers.ts'
import styles from './AccountMenu.module.css'

const MODES = [
    ['live', 'Live accounts'],
    ['paper', 'Paper accounts'],
] as const

/** The menu of the accounts, each with the logo of its broker. It works as a `<select>` does, which can show no pictures. */
export function AccountMenu({
    accounts,
    chosen,
    onChoose,
}: {
    accounts: Account[]
    chosen: Account
    onChoose: (account: Account) => void
}) {
    /** In the order they are shown. */
    const rows = MODES.flatMap(([mode]) =>
        accounts.filter(one => one.mode === mode),
    )
    /** The one the keyboard is at, or null while the menu is closed. */
    const [active, setActive] = useState<number | null>(null)
    const isOpen = active !== null
    const button = useRef<HTMLButtonElement>(null)
    useEffect(() => {
        if (active !== null) {
            document
                .getElementById(`account-${active}`)
                ?.scrollIntoView({ block: 'nearest' })
        }
    }, [active])

    const open = () => setActive(rows.indexOf(chosen))
    const close = () => setActive(null)
    const choose = (account: Account | undefined) => {
        close()
        if (account !== undefined && account !== chosen) {
            onChoose(account)
        }
    }
    /** The next account that starts with a letter. */
    const find = (letter: string) => {
        const from = (active ?? rows.indexOf(chosen)) + 1
        const next = [...rows.keys()]
            .map(step => (from + step) % rows.length)
            .find(index =>
                rows[index]?.label
                    .toLowerCase()
                    .startsWith(letter.toLowerCase()),
            )
        if (next !== undefined) {
            setActive(next)
        }
    }
    const press = (event: KeyboardEvent) => {
        const { key } = event
        const last = rows.length - 1
        const moves: Record<string, number> = {
            ArrowDown: Math.min((active ?? 0) + 1, last),
            ArrowUp: Math.max((active ?? 0) - 1, 0),
            Home: 0,
            End: last,
        }
        const move = moves[key]
        if (move !== undefined) {
            event.preventDefault()
            isOpen ? setActive(move) : open()
        } else if (key === 'Enter' || key === ' ') {
            event.preventDefault()
            isOpen ? choose(rows[active]) : open()
        } else if (/^[\p{L}\p{N}]$/u.test(key) && !event.metaKey) {
            find(key)
        }
    }

    return (
        // biome-ignore lint/a11y/noStaticElementInteractions: it only closes the menu, for what is in it.
        <div
            className={styles.account}
            onBlur={({ currentTarget, relatedTarget }: FocusEvent) => {
                if (!currentTarget.contains(relatedTarget as Node | null)) {
                    close()
                }
            }}
            onKeyDown={event => {
                if (event.key === 'Escape' && isOpen) {
                    event.preventDefault()
                    close()
                    button.current?.focus()
                }
            }}
        >
            <span id="account-label" className="hint">
                Account
            </span>
            <button
                ref={button}
                id="account"
                type="button"
                role="combobox"
                className={styles.button}
                aria-labelledby="account-label"
                aria-haspopup="listbox"
                aria-expanded={isOpen}
                aria-controls="accounts"
                aria-activedescendant={isOpen ? `account-${active}` : undefined}
                onClick={({ currentTarget }) => {
                    // Safari does not do that by itself.
                    currentTarget.focus()
                    isOpen ? close() : open()
                }}
                onKeyDown={press}
            >
                <BrokerLogo slug={chosen.brokerSlug} name={chosen.broker} />
                <span className={styles.name}>{chosen.label}</span>
            </button>
            {isOpen && (
                // biome-ignore lint/a11y/noStaticElementInteractions: it only keeps the focus at the button, without which the menu closes.
                <div
                    className={styles.menu}
                    onMouseDown={event => event.preventDefault()}
                >
                    <div id="accounts" role="listbox" aria-label="Accounts">
                        {MODES.map(([mode, title]) => (
                            <Fragment key={mode}>
                                {rows.some(one => one.mode === mode) && (
                                    <div
                                        className={styles.title}
                                        role="presentation"
                                    >
                                        {title}
                                    </div>
                                )}
                                {rows.map(
                                    (one, index) =>
                                        one.mode === mode && (
                                            // biome-ignore lint/a11y/useFocusableInteractive lint/a11y/useKeyWithClickEvents: the focus and the keys stay at the button.
                                            <div
                                                key={one.key}
                                                id={`account-${index}`}
                                                className={styles.option}
                                                role="option"
                                                aria-selected={one === chosen}
                                                data-active={
                                                    index === active ||
                                                    undefined
                                                }
                                                onPointerMove={() =>
                                                    setActive(index)
                                                }
                                                onClick={() => choose(one)}
                                            >
                                                <BrokerLogo
                                                    slug={one.brokerSlug}
                                                    name={one.broker}
                                                />
                                                <span className={styles.name}>
                                                    {one.label}
                                                </span>
                                            </div>
                                        ),
                                )}
                            </Fragment>
                        ))}
                    </div>
                    <a
                        className={styles.connect}
                        href={CONNECT_PAGE}
                        target="_blank"
                        rel="noreferrer"
                    >
                        Connect another broker
                    </a>
                </div>
            )}
        </div>
    )
}
