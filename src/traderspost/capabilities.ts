import type {
    AssetClass,
    BrokerCapabilities,
    ModifiableOrderField,
    ModifyOrderInput,
    Order,
    TickerAssetClass,
    TimeInForce,
} from '@traderspost/sdk'
import type { Account } from './accounts.ts'
import { traderspost } from './client.ts'

/** The fields of an order that can be changed, as the SDK names them in a change. */
export type EditableField =
    | 'quantity'
    | 'limitPrice'
    | 'stopPrice'
    | 'trailAmount'
    | 'trailPercent'
    | 'timeInForce'
export type OrderChange = Pick<ModifyOrderInput, EditableField>

/** The same fields as the API names them in what a broker can do. */
const API_NAMES: Record<EditableField, ModifiableOrderField> = {
    quantity: 'quantity',
    limitPrice: 'limit_price',
    stopPrice: 'stop_price',
    trailAmount: 'trail_amount',
    trailPercent: 'trail_percent',
    timeInForce: 'time_in_force',
}

function pricesOf(order: Order): EditableField[] {
    switch (order.type) {
        case 'limit':
            return ['limitPrice']
        case 'stop':
            return ['stopPrice']
        case 'stop_limit':
            return ['stopPrice', 'limitPrice']
        case 'trailing_stop':
            return [
                order.trailType === 'percent' ? 'trailPercent' : 'trailAmount',
            ]
        default:
            return []
    }
}

/** What each broker takes, for each asset class. Read once. */
export class Capabilities {
    /** Goes up whenever a broker's are read, as the tables show what they allow. */
    version = 0
    #reading = new Map<string, Promise<BrokerCapabilities>>()
    #known = new Map<string, BrokerCapabilities>()
    #onKnown: () => void

    constructor(onKnown: () => void) {
        this.#onKnown = onKnown
    }

    of(
        { brokerId }: Account,
        assetClass: TickerAssetClass,
    ): Promise<BrokerCapabilities> {
        const key = `${brokerId} ${assetClass}`
        let reading = this.#reading.get(key)
        if (reading === undefined) {
            reading = traderspost.brokers.getCapabilities({
                id: brokerId,
                assetClass: assetClass as AssetClass,
            })
            this.#reading.set(key, reading)
            reading.then(
                can => {
                    this.#known.set(key, can)
                    this.version++
                    this.#onKnown()
                },
                // Asked again the next time.
                () => this.#reading.delete(key),
            )
        }

        return reading
    }

    known(
        { brokerId }: Account,
        assetClass: TickerAssetClass,
    ): BrokerCapabilities | null {
        return this.#known.get(`${brokerId} ${assetClass}`) ?? null
    }

    /** What is known by now, or null: it is then read, and `onKnown` called. */
    now(
        account: Account,
        assetClass: TickerAssetClass,
    ): BrokerCapabilities | null {
        const can = this.known(account, assetClass)
        if (can === null) {
            this.of(account, assetClass).catch(console.error)
        }

        return can
    }

    /** The fields of an open order that can be changed. None until the broker's capabilities are read. */
    editable(account: Account, order: Order): EditableField[] {
        const can = this.now(account, order.assetClass)
        if (
            can === null ||
            order.id === null ||
            !account.enabled ||
            !account.canTrade ||
            can.nonModifiableOrderTypes.includes(order.type) ||
            can.nonModifiableOrderStatuses.includes(order.status)
        ) {
            return []
        }
        const has: EditableField[] = [
            ...(order.notional === null ? ['quantity' as const] : []),
            ...pricesOf(order),
            ...(can.supportedModifyTimeInForces.length > 0
                ? ['timeInForce' as const]
                : []),
        ]

        return has.filter(field =>
            can.supportedModifyFields.includes(API_NAMES[field]),
        )
    }

    durations(account: Account, order: Order): TimeInForce[] {
        return (
            this.known(account, order.assetClass)
                ?.supportedModifyTimeInForces ?? []
        )
    }
}
