// An invented broker with one account: it takes orders, fills them at the invented prices and tells of every change. No order leaves this file.
import { randomUUID } from 'node:crypto'
import { type Listing, listingOf, priceAt } from './market.ts'

export interface MockOrder {
    id: string | null
    symbol: string
    asset_class: string
    side: 'buy' | 'sell'
    type: string
    status: string
    quantity: string
    filled_quantity: string
    limit_price: string | null
    stop_price: string | null
    trail_type: 'amount' | 'percent' | null
    trail_price: string | null
    trail_percent: string | null
    time_in_force: string
    extended_hours: boolean
    average_fill_price: string | null
    created_at: string
    submitted_at: string
    filled_at: string | null
    canceled_at: string | null
    parent_order_id: string | null
    legs: MockOrder[]
    [field: string]: unknown
}

export interface MockPosition {
    symbol: string
    asset_class: string
    side: 'long' | 'short'
    quantity: string
    average_entry_price: string
}

export type Change =
    | { type: 'order'; order: MockOrder; event: string }
    | { type: 'position'; position: MockPosition; closed: boolean }

/** A request the broker does not take. */
export class Refused extends Error {
    readonly field: string

    constructor(field: string, message: string) {
        super(message)
        this.field = field
    }
}

type Input = Record<string, unknown>

const START_CASH = 100_000
const text = (value: unknown): string | null =>
    value === undefined || value === null || value === '' ? null : String(value)
/** Without the noise a sum of fractions gets. */
const exact = (value: number): number => Number(value.toFixed(8))
const isOpen = ({ status }: MockOrder): boolean =>
    ['new', 'held'].includes(status)

/** A broker takes no price between two steps of the symbol. */
function checkSteps(listing: Listing | undefined, input: Input): void {
    const step = Number(listing?.minMove ?? 0)
    for (const field of ['limit_price', 'stop_price']) {
        const steps = Number(input[field] ?? 0) / step
        if (step > 0 && Math.abs(steps - Math.round(steps)) > 1e-6) {
            throw new Refused(field, `The price must be in steps of ${step}.`)
        }
    }
}

export class MockBroker {
    #orders = new Map<string, MockOrder>()
    #positions = new Map<string, MockPosition>()
    #cash = START_CASH
    /** The best price a trailing stop has seen. */
    #best = new Map<string, number>()
    #onChange: (change: Change) => void

    constructor(onChange: (change: Change) => void) {
        this.#onChange = onChange
    }

    /** Fills what the price has reached. */
    tick(): void {
        for (const order of [...this.#orders.values()]) {
            if (order.status === 'new' && this.#isReached(order)) {
                this.#fill(order)
            }
        }
    }

    // ------------------------------------------------------------------------------------------------------ what is there

    /** The orders with their exits in them, the newest first. */
    orders({
        isOnlyOpen = false,
        symbols = [],
    }: {
        isOnlyOpen?: boolean
        symbols?: string[]
    } = {}): MockOrder[] {
        return [...this.#orders.values()]
            .filter(
                order =>
                    order.parent_order_id === null &&
                    (symbols.length === 0 || symbols.includes(order.symbol)) &&
                    (!isOnlyOpen || [order, ...order.legs].some(isOpen)),
            )
            .reverse()
    }

    order(id: string): MockOrder | undefined {
        return this.#orders.get(id)
    }

    positions() {
        return [...this.#positions.values()].map(position =>
            this.#priced(position),
        )
    }

    position(symbol: string) {
        const found = this.#positions.get(symbol)

        return found === undefined ? undefined : this.#priced(found)
    }

    account() {
        const open = this.positions().reduce(
            (sum, { unrealized_pl: profit }) => sum + Number(profit),
            0,
        )
        const equity = exact(this.#cash + this.#cost() + open).toFixed(2)

        return {
            type: 'margin',
            currency: 'USD',
            cash: this.#cash.toFixed(2),
            equity,
            previous_equity: START_CASH.toFixed(2),
            unrealized_pl: open.toFixed(2),
            buying_power: {
                stock: Math.max(0, this.#cash).toFixed(2),
                options: Math.max(0, this.#cash).toFixed(2),
                day_trading: '0',
            },
            balances: [],
            opened_at: null,
        }
    }

    // ------------------------------------------------------------------------------------------------------- what is asked

    /** The order as it would be sent, with its exits. Nothing is kept of it. */
    draft(input: Input): MockOrder {
        const listing = listingOf(String(input.symbol))
        if (listing === undefined) {
            throw new Refused('symbol', 'This broker does not have the symbol.')
        }
        if (!(Number(input.quantity) > 0)) {
            throw new Refused('quantity', 'The quantity must be above 0.')
        }
        const type = String(input.order_type)
        const limit = text(input.limit_price)
        const stop = text(input.stop_price)
        if (type.includes('limit') && !(Number(limit) > 0)) {
            throw new Refused('limit_price', 'The limit price must be above 0.')
        }
        if (['stop', 'stop_limit'].includes(type) && !(Number(stop) > 0)) {
            throw new Refused('stop_price', 'The stop price must be above 0.')
        }
        checkSteps(listing, input)
        const side = input.side === 'sell' ? 'sell' : 'buy'
        const now = new Date().toISOString()
        const order: MockOrder = {
            id: null,
            symbol: String(input.symbol),
            asset_class: listing.assetClass,
            side,
            type,
            status: 'draft',
            quantity: String(input.quantity),
            filled_quantity: '0',
            notional: null,
            limit_price: limit,
            stop_price: stop,
            trail_type: (text(input.trail_type) as 'amount' | null) ?? null,
            trail_price: text(input.trail_amount),
            trail_percent: text(input.trail_percent),
            time_in_force: text(input.time_in_force) ?? 'day',
            extended_hours: input.extended_hours === true,
            average_fill_price: null,
            reject_reason: null,
            created_at: now,
            submitted_at: now,
            filled_at: null,
            canceled_at: null,
            expired_at: null,
            failed_at: null,
            replaced_at: null,
            instruction: side === 'buy' ? 'buy_to_open' : 'sell_to_close',
            order_class: 'simple',
            estimated_quantity: null,
            good_until_date: null,
            client_order_id: null,
            underlying_symbol: null,
            strike_price: null,
            option_type: null,
            expiration_date: null,
            fees: null,
            fee_currency: null,
            parent_order_id: null,
            replaces: null,
            replaced_by: null,
            legs: [],
        }
        order.legs = this.#exitsOf(order, input)
        order.order_class = ['simple', 'oto', 'bracket'][order.legs.length]

        return order
    }

    send(input: Input): MockOrder {
        const order = this.draft(input)
        this.#keep(order, 'new', null)
        for (const leg of order.legs) {
            this.#keep(leg, 'held', order.id)
        }
        this.#tell(order, 'new')
        if (this.#isReached(order)) {
            this.#fill(order)
        }

        return order
    }

    modify(order: MockOrder, input: Input): MockOrder {
        checkSteps(listingOf(order.symbol), input)
        for (const [field, value] of Object.entries(input)) {
            order[field === 'trail_amount' ? 'trail_price' : field] = value
        }
        this.#tell(order, 'replaced')

        return order
    }

    /** What an order would be after a change that is only looked at. */
    static changed(order: MockOrder, input: Input): MockOrder {
        checkSteps(listingOf(order.symbol), input)
        const { trail_amount: trail = order.trail_price, ...rest } = input

        return { ...order, ...rest, trail_price: text(trail) }
    }

    cancel(order: MockOrder): void {
        for (const one of [order, ...order.legs].filter(isOpen)) {
            one.status = 'canceled'
            one.canceled_at = new Date().toISOString()
            this.#tell(one, 'canceled')
        }
    }

    close(symbol: string): MockOrder {
        const position = this.#positions.get(symbol)
        if (position === undefined) {
            throw new Refused('symbol', 'There is no open position in it.')
        }

        return this.send({
            symbol,
            side: position.side === 'long' ? 'sell' : 'buy',
            order_type: 'market',
            quantity: position.quantity,
        })
    }

    // -------------------------------------------------------------------------------------------------------------- inside

    #keep(order: MockOrder, status: string, parent: string | null): void {
        order.id = randomUUID()
        order.status = status
        order.parent_order_id = parent
        this.#orders.set(order.id, order)
    }

    #exitsOf(order: MockOrder, input: Input): MockOrder[] {
        const profit = input.take_profit as Input | undefined
        const loss = input.stop_loss as Input | undefined
        const exit = (type: string, prices: Input) =>
            this.draft({
                symbol: order.symbol,
                side: order.side === 'buy' ? 'sell' : 'buy',
                order_type: type,
                quantity: order.quantity,
                time_in_force: order.time_in_force,
                ...prices,
            })

        return [
            ...(profit ? [exit('limit', profit)] : []),
            ...(loss ? [exit('stop', loss)] : []),
        ]
    }

    #isReached(order: MockOrder): boolean {
        const price = priceAt(order.symbol)
        const isBuy = order.side === 'buy'
        const isUnder = (limit: string | null) =>
            isBuy ? price <= Number(limit) : price >= Number(limit)
        const isPast = (stop: number) => (isBuy ? price >= stop : price <= stop)
        switch (order.type) {
            case 'market':
                return true
            case 'limit':
                return isUnder(order.limit_price)
            case 'stop':
                return isPast(Number(order.stop_price))
            case 'stop_limit':
                return (
                    isPast(Number(order.stop_price)) &&
                    isUnder(order.limit_price)
                )
            default:
                return isPast(this.#trailed(order, price))
        }
    }

    /** Where a trailing stop is by now. */
    #trailed(order: MockOrder, price: number): number {
        const isBuy = order.side === 'buy'
        const id = order.id ?? ''
        const best = (isBuy ? Math.min : Math.max)(
            this.#best.get(id) ?? price,
            price,
        )
        this.#best.set(id, best)
        const distance =
            order.trail_type === 'percent'
                ? (best * Number(order.trail_percent)) / 100
                : Number(order.trail_price)

        return isBuy ? best + distance : best - distance
    }

    #fill(order: MockOrder): void {
        const price = priceAt(order.symbol)
        order.status = 'filled'
        order.filled_quantity = order.quantity
        order.average_fill_price = String(price)
        order.filled_at = new Date().toISOString()
        this.#tell(order, 'filled')
        this.#trade(order, price)
        // The exits of an entry start to work, and one that fills ends the other.
        for (const leg of order.legs) {
            leg.status = 'new'
            this.#tell(leg, 'new')
        }
        const entry = this.#orders.get(order.parent_order_id ?? '')
        for (const other of entry?.legs.filter(isOpen) ?? []) {
            this.cancel(other)
        }
    }

    #trade(order: MockOrder, price: number): void {
        const { symbol } = order
        const before = this.#positions.get(symbol)
        const worth = Number(listingOf(symbol)?.pointValue ?? 1)
        const held =
            Number(before?.quantity ?? 0) * (before?.side === 'short' ? -1 : 1)
        const average = Number(before?.average_entry_price ?? 0)
        const traded = Number(order.quantity) * (order.side === 'sell' ? -1 : 1)
        const now = exact(held + traded)
        const isAdding = held === 0 || held > 0 === traded > 0
        const entry = isAdding
            ? (held * average + traded * price) / now
            : held > 0 === now > 0
              ? average
              : price
        // A future is held on margin: only what it made or lost changes the cash.
        const booked =
            order.asset_class === 'futures' ? now * entry - held * average : 0
        this.#cash = exact(this.#cash + (booked - traded * price) * worth)
        const position: MockPosition = {
            symbol,
            asset_class: order.asset_class,
            side: now < 0 ? 'short' : 'long',
            quantity: String(Math.abs(now)),
            average_entry_price: String(exact(entry)),
        }
        if (now === 0) {
            this.#positions.delete(symbol)
        } else {
            this.#positions.set(symbol, position)
        }
        this.#onChange({ type: 'position', position, closed: now === 0 })
    }

    /** What the open positions were paid with. */
    #cost(): number {
        const paid = [...this.#positions.values()].filter(
            ({ asset_class: assetClass }) => assetClass !== 'futures',
        )

        return paid.reduce(
            (sum, { symbol, side, quantity, average_entry_price: price }) =>
                sum +
                Number(quantity) *
                    Number(price) *
                    Number(listingOf(symbol)?.pointValue ?? 1) *
                    (side === 'short' ? -1 : 1),
            0,
        )
    }

    #priced(position: MockPosition) {
        const price = priceAt(position.symbol)
        const { pointValue = '1', minMove = '0.01' } =
            listingOf(position.symbol) ?? {}
        const profit =
            (price - Number(position.average_entry_price)) *
            Number(position.quantity) *
            Number(pointValue) *
            (position.side === 'short' ? -1 : 1)

        return {
            ...position,
            current_price: String(price),
            unrealized_pl: profit.toFixed(2),
            value_currency: 'USD',
            point_value: pointValue,
            min_move: minMove,
        }
    }

    #tell(order: MockOrder, event: string): void {
        this.#onChange({ type: 'order', order, event })
    }
}
