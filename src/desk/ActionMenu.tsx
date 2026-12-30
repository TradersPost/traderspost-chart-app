import { SideBadge } from '@traderspost/react'
import { type KeyboardEvent, useLayoutEffect, useRef } from 'react'
import styles from './ActionMenu.module.css'
import type { Menu } from './menus.ts'

/** How far it stays from the edge of the page. */
const EDGE = 8

/** A list of actions at a place of the page. */
export function ActionMenu({
    menu: { title, actions, placed },
    onClose,
}: {
    menu: Menu
    onClose: () => void
}) {
    const ref = useRef<HTMLDivElement>(null)
    useLayoutEffect(() => {
        const node = ref.current
        if (node === null) {
            return
        }
        node.showPopover()
        const { width, height } = node.getBoundingClientRect()
        const [left, top] = placed(width, height)
        const within = (at: number, room: number) =>
            `${Math.max(EDGE, Math.min(at, room - EDGE))}px`
        node.style.left = within(left, innerWidth - width)
        node.style.top = within(top, innerHeight - height)
        node.querySelector<HTMLElement>('button:enabled')?.focus()

        return () => node.hidePopover()
    }, [placed])
    const move = (event: KeyboardEvent<HTMLDivElement>) => {
        const ways: Record<string, number> = { ArrowDown: 1, ArrowUp: -1 }
        const way = ways[event.key]
        if (way !== undefined) {
            event.preventDefault()
            const buttons = [
                ...event.currentTarget.querySelectorAll<HTMLElement>(
                    'button:enabled',
                ),
            ]
            const next =
                buttons.indexOf(document.activeElement as HTMLElement) + way
            buttons.at(next % buttons.length)?.focus()
        }
    }

    return (
        <div
            ref={ref}
            className={styles.menu}
            popover="auto"
            role="menu"
            tabIndex={-1}
            aria-label="Actions"
            onKeyDown={move}
            onToggle={() => {
                // A click elsewhere or Escape hid it.
                if (ref.current?.matches(':popover-open') === false) {
                    onClose()
                }
            }}
        >
            <p>{title}</p>
            {actions.map(({ label, side, why = '', run }) => (
                <button
                    key={`${side} ${label}`}
                    type="button"
                    role="menuitem"
                    disabled={why !== ''}
                    onClick={() => {
                        onClose()
                        run()
                    }}
                >
                    {side !== undefined && <SideBadge side={side} />}
                    {label}
                    {why !== '' && <span className={styles.why}>{why}</span>}
                </button>
            ))}
        </div>
    )
}
