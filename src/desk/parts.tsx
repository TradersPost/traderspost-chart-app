// The small pieces that say what an order or a position is, the same everywhere.

import type { HeldPosition } from '@traderspost/accounts'
import {
    amountText,
    capitalized,
    profitText,
    sizeOf,
    statusOf,
    wayOf,
    wayOfSide,
} from '@traderspost/accounts/text'
import type { Order } from '@traderspost/sdk'
import styles from './parts.module.css'

export const Badge = ({ side }: { side: string }) => (
    <span className={styles.badge} data-side={wayOfSide(side)}>
        {capitalized(side)}
    </span>
)

/** An order or a position by its side, size and symbol. */
export const Head = ({ one }: { one: Order | HeldPosition }) => (
    <>
        <Badge side={one.side} />{' '}
        {'notional' in one
            ? sizeOf(one)
            : amountText(Math.abs(Number(one.quantity)))}{' '}
        {one.symbol}
    </>
)

export const Side = ({ side }: { side: string }) => (
    <span className={styles.side} data-way={wayOfSide(side)}>
        {capitalized(side)}
    </span>
)

export const Profit = ({ amount }: { amount: number | null }) => (
    <span data-way={wayOf(amount)}>{profitText(amount)}</span>
)

export function Status({ order }: { order: Order }) {
    const [name, state] = statusOf(order)

    return (
        <span className={styles.status} data-state={state}>
            {name}
        </span>
    )
}
