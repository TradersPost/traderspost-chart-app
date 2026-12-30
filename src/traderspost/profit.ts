import type { Position } from '@traderspost/sdk'
import type { Instrument } from './accounts.ts'

/** What of a position its profit goes by. An order that is not sent yet has that too. */
export type Measured = Pick<Instrument, 'symbol' | 'assetClass'> &
    Pick<Position, 'side' | 'quantity' | 'averageEntryPrice'> &
    Partial<Pick<Position, 'pointValue' | 'valueCurrency'>>

/** What a position makes at a price, or null when that cannot be told. */
export function profitAt(
    position: Measured,
    price: number | undefined,
): number | null {
    const isConverted =
        position.assetClass === 'forex' &&
        !position.symbol.endsWith(position.valueCurrency ?? '?')
    if (
        price === undefined ||
        position.averageEntryPrice == null ||
        position.pointValue == null ||
        isConverted
    ) {
        return null
    }

    return (
        (price - Number(position.averageEntryPrice)) *
        Number(position.quantity) *
        Number(position.pointValue) *
        (position.side === 'short' ? -1 : 1)
    )
}
