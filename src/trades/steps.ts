import { market } from '../chart/market.ts'
import type { AccountBook } from '../traderspost/book.ts'
import { keyOfPosition } from '../traderspost/orders.ts'
import type { Stepped } from './overlay.ts'

/** The step the prices of an order go in: as the broker says, or as fine as the prices of the order are written. */
export function minMoveOf(book: AccountBook, order: Stepped): number {
    const { symbol, assetClass } = order
    const position = book.positions.get(keyOfPosition(order))
    const isCharted =
        symbol === market.ticker.symbol &&
        assetClass === market.ticker.assetClass
    const said = Number(
        (isCharted ? market.minMove : undefined) ?? position?.minMove ?? 0,
    )
    if (said > 0) {
        return said
    }
    const decimals = [order.limitPrice, order.stopPrice].map(
        price => price?.split('.')[1]?.length ?? 0,
    )

    return 10 ** -Math.max(2, ...decimals)
}

/** What a move of 1 is worth for one of the charted symbol: as the broker says, and 1 for what is priced by the piece. Null when it is not known. */
export function pointValueNow(): number | null {
    if (market.pointValue !== undefined) {
        return Number(market.pointValue)
    }

    return ['us_equity', 'crypto', 'forex'].includes(market.ticker.assetClass)
        ? 1
        : null
}
