import type { Order, Position, PositionChange } from '@traderspost/sdk'

/** An order that is over. The set of statuses is open, and one that is not known counts as working. */
const OVER = new Set<string>([
    'filled',
    'executed',
    'canceled',
    'partially_filled_canceled',
    'rejected',
    'expired',
    'replaced',
    'failed',
    'error',
    'broken',
    'removed',
    'ignored',
])

export const isWorking = (order: Order): boolean =>
    order.status !== 'draft' &&
    !OVER.has(order.status) &&
    [
        order.filledAt,
        order.canceledAt,
        order.expiredAt,
        order.failedAt,
        order.replacedAt,
    ].every(end => end === null)

export const orderTime = (order: Order): number =>
    (
        order.filledAt ??
        order.canceledAt ??
        order.failedAt ??
        order.expiredAt ??
        order.submittedAt ??
        order.createdAt
    )?.getTime() ?? 0

export const withLegs = (order: Order): Order[] => [
    order,
    ...order.legs.flatMap(withLegs),
]

export const keyOfPosition = ({
    symbol,
    assetClass,
}: {
    symbol: string
    assetClass?: string | undefined
}): string => `${assetClass} ${symbol}`

/** The size of a short is written as a negative number. Its side says that too. */
export const sized = <T extends Position | PositionChange>(position: T): T => ({
    ...position,
    quantity: String(Math.abs(Number(position.quantity))),
})
