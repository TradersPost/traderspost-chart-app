// The small pieces that say what an order or a position is, the same everywhere.

import {
    capitalized,
    profitText,
    statusOf,
    wayOf,
    wayOfSide,
} from '@traderspost/accounts/text'
import type { Order } from '@traderspost/sdk'
import styles from './parts.module.css'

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
