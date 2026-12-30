import {
    type KeyboardEvent,
    type PointerEvent,
    useEffect,
    useRef,
    useState,
} from 'react'
import type { Account, Instrument } from '../traderspost/accounts.ts'
import styles from './SymbolPicker.module.css'
import { CLASS_NAMES, search } from './search.ts'

/** How long the person has to type on before it is searched. */
const PAUSE_MS = 120

/** The symbol box: suggestions while typing, and the asset class comes with the one picked. */
export function SymbolPicker({
    account,
    symbol,
    onPick,
}: {
    account: Account
    symbol: string
    onPick: (row: Instrument) => void
}) {
    /** What is typed, or null for the symbol that is shown. */
    const [typed, setTyped] = useState<string | null>(null)
    /** The suggestions, or null while the list is closed. `isOld` ones are for what was typed before. */
    const [found, setFound] = useState<{
        rows: Instrument[]
        isOld: boolean
    } | null>(null)
    const [active, setActive] = useState(0)
    const input = useRef<HTMLInputElement>(null)
    const list = useRef<HTMLDivElement>(null)
    const asked = useRef(0)
    const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
    const rows = found === null || found.isOld ? [] : found.rows

    useEffect(() => {
        if (found !== null) {
            list.current?.children[active]?.scrollIntoView({ block: 'nearest' })
        }
    }, [found, active])
    useEffect(() => () => clearTimeout(timer.current), [])

    const suggest = async (text: string): Promise<Instrument[]> => {
        const mine = ++asked.current
        try {
            const now = await search(text, account)
            if (mine === asked.current) {
                setFound({ rows: now, isOld: false })
                setActive(0)
            }

            return now
        } catch (error) {
            console.error(error)

            return []
        }
    }
    const type = (text: string) => {
        clearTimeout(timer.current)
        // What is on its way is for what was typed before.
        asked.current++
        setTyped(text)
        setFound(before => before && { ...before, isOld: true })
        timer.current = setTimeout(() => suggest(text), PAUSE_MS)
    }
    const close = () => {
        clearTimeout(timer.current)
        asked.current++
        setFound(null)
        setTyped(null)
    }
    const pick = (row: Instrument) => {
        input.current?.blur()
        onPick(row)
    }
    const press = async (event: KeyboardEvent) => {
        if (event.key === 'Escape') {
            input.current?.blur()
        } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault()
            if (rows.length > 0) {
                const step = event.key === 'ArrowDown' ? 1 : -1
                setActive((active + step + rows.length) % rows.length)
            }
        } else if (event.key === 'Enter') {
            event.preventDefault()
            clearTimeout(timer.current)
            // Typed faster than the suggestions came.
            const row = rows[active] ?? (await suggest(typed ?? symbol))[0]
            if (row !== undefined) {
                pick(row)
            }
        }
    }

    return (
        <div className={styles.picker}>
            <label htmlFor="symbol" className="hint">
                Symbol
            </label>
            <input
                ref={input}
                type="text"
                id="symbol"
                role="combobox"
                aria-expanded={found !== null}
                aria-controls="suggestions"
                aria-autocomplete="list"
                aria-activedescendant={
                    found === null ? undefined : `suggestion-${active}`
                }
                autoComplete="off"
                spellCheck={false}
                placeholder="Search symbols"
                value={typed ?? symbol}
                onChange={({ target }) => type(target.value)}
                onFocus={({ target }) => {
                    target.select()
                    suggest('')
                }}
                onBlur={close}
                onKeyDown={press}
            />
            {found !== null && (
                <div
                    ref={list}
                    id="suggestions"
                    className={styles.list}
                    role="listbox"
                    aria-label="Symbols"
                >
                    {found.rows.map((row, index) => (
                        <Suggestion
                            key={`${row.symbol} ${row.assetClass}`}
                            id={`suggestion-${index}`}
                            row={row}
                            isActive={index === active}
                            // Before the box loses the focus, which closes the list.
                            onPointerDown={event => {
                                event.preventDefault()
                                pick(row)
                            }}
                        />
                    ))}
                    {found.rows.length === 0 && (
                        <div className={styles.none}>
                            Nothing in {account.label} starts with “
                            {typed?.trim()}”. Another account may have it.
                        </div>
                    )}
                </div>
            )}
        </div>
    )
}

const Suggestion = ({
    id,
    row: { symbol, root, about, assetClass },
    isActive,
    onPointerDown,
}: {
    id: string
    row: Instrument
    isActive: boolean
    onPointerDown: (event: PointerEvent) => void
}) => (
    // biome-ignore lint/a11y/useFocusableInteractive: the focus stays in the box.
    <div
        id={id}
        className={styles.option}
        role="option"
        aria-selected={isActive}
        onPointerDown={onPointerDown}
    >
        <span className={styles.symbol}>{symbol}</span>
        <span className={styles.about}>
            {root ? `${root}: ${about}` : about}
        </span>
        <span className={styles.class}>
            {CLASS_NAMES[assetClass] ?? assetClass}
        </span>
    </div>
)
