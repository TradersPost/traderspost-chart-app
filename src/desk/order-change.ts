import type { Order } from '@traderspost/sdk'
import type { EditableField, OrderChange } from '../traderspost/capabilities.ts'
import { fieldValue } from './text.ts'

/** What of the values that were typed is another one than the order has, or null when that is nothing. */
export function changeOf(
    order: Order,
    values: Iterable<[field: string, value: string]>,
): OrderChange | null {
    const changed = [...values]
        .map(
            ([field, value]) => [field as EditableField, value.trim()] as const,
        )
        .filter(([field, value]) => {
            const before = fieldValue(order, field)

            // 100 and 100.00 are the same price.
            return field === 'timeInForce'
                ? value !== before
                : value !== before && Number(value) !== Number(before)
        })

    return changed.length === 0 ? null : Object.fromEntries(changed)
}
