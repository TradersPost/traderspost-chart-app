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

/** Whether an order takes the profit or stops the loss of the position it gets out of, `exited`. Null for any other order. */
export function exitKind(
    order: Order,
    exited: Pick<Position, 'side' | 'averageEntryPrice'> | null,
): 'profit' | 'loss' | null {
    if (exited === null) {
        return null
    }
    if (order.stopPrice !== null) {
        return 'loss'
    }
    const entry = exited.averageEntryPrice ?? null
    // A limit that gives up a loss is no take profit.
    const isProfit =
        order.type === 'limit' &&
        (entry === null ||
            (exited.side === 'long'
                ? Number(order.limitPrice) > Number(entry)
                : Number(order.limitPrice) < Number(entry)))

    return isProfit ? 'profit' : null
}

/** The orders that still work in an order and its exits: the entry of a bracket can be filled while its exits wait. */
export const workingIn = (order: Order): Order[] =>
    withLegs(order).filter(isWorking)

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
