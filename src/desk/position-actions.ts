import type { BrokerCapabilities, Order } from '@traderspost/sdk'
import { amountText } from '../format.ts'
import type { AccountBook, HeldPosition } from '../traderspost/book.ts'
import type { Capabilities } from '../traderspost/capabilities.ts'
import type { MenuAction } from './menus.ts'
import { floorText } from './text.ts'
import type { Trader } from './trader.ts'

/** The quick actions of a position, as far as its broker takes them, and why one is not there right now. */
export class PositionActions {
    book: AccountBook
    trader: Trader
    capabilities: Capabilities
    /** The step the prices of an order go in. */
    minMove: (order: Order) => number

    constructor(
        book: AccountBook,
        trader: Trader,
        capabilities: Capabilities,
        minMove: (order: Order) => number,
    ) {
        this.book = book
        this.trader = trader
        this.capabilities = capabilities
        this.minMove = minMove
    }

    of(position: HeldPosition): MenuAction[] {
        const { account } = this.book
        const can = this.capabilities.now(account, position.assetClass)
        if (!account.enabled || !account.canTrade || can === null) {
            return []
        }
        const hasMarket = can.supportedOrderTypes.includes('market')
        const isNetted = can.nettingAssetClasses.includes(position.assetClass)

        return [
            ...(hasMarket ? [this.half(position, can)] : []),
            // Elsewhere the broker refuses one order that goes through flat, and two could leave the account in between.
            ...(hasMarket && isNetted ? [this.reverse(position)] : []),
            ...(can.supportedModifyFields.includes('stop_price')
                ? [this.breakeven(position)]
                : []),
        ]
    }

    half(position: HeldPosition, can: BrokerCapabilities): MenuAction {
        const held = Number(position.quantity)
        const isInParts = can.supportsFractional && !Number.isInteger(held)
        const quantity = floorText(
            held / 2,
            position.assetClass === 'crypto' || isInParts
                ? Math.min(can.fractionalMaxDecimals, 8)
                : 0,
        )

        return {
            parts: ['Close half'],
            why:
                Number(quantity) === 0
                    ? `${amountText(held)} cannot be split.`
                    : '',
            run: () => this.trader.reduce(position, quantity),
        }
    }

    reverse(position: HeldPosition): MenuAction {
        const isLong = position.side === 'long'

        return {
            parts: [`Reverse to ${isLong ? 'short' : 'long'}`],
            why: this.book.account.isLocked
                ? 'New entries are locked for this account.'
                : '',
            run: () => this.trader.reverse(position),
        }
    }

    /** The stop loss of the position goes to its average price, on the side that loses nothing. */
    breakeven(position: HeldPosition): MenuAction {
        const parts = ['Move stop loss to breakeven']
        const stops = this.book
            .exitsOf(position)
            .filter(({ type }) => ['stop', 'stop_limit'].includes(type))
        const [stop] = stops
        if (stop === undefined || stops.length > 1) {
            return {
                parts,
                why:
                    stops.length === 0
                        ? 'This position has no stop loss order.'
                        : 'It has more than one stop loss. Drag them on the chart.',
                run: () => {},
            }
        }
        const editable = this.capabilities.editable(this.book.account, stop)
        const entry = Number(position.averageEntryPrice)
        const price = this.book.priceOf(position)
        const isLong = position.side === 'long'
        const step = this.minMove(stop)
        // A hair is given, so that a price on a step counts as on it.
        const steps = isLong
            ? Math.ceil(entry / step - 1e-6)
            : Math.floor(entry / step + 1e-6)
        const target = Number((steps * step).toFixed(10))
        const isBetter = (one: number, other: number) =>
            isLong ? one > other : one < other
        const why =
            position.averageEntryPrice == null || price === null
                ? 'Its price is not known yet.'
                : !isBetter(price, target)
                  ? 'The price has to be past your average price first.'
                  : !isBetter(target, Number(stop.stopPrice))
                    ? 'Your stop loss is already there or better.'
                    : !editable.includes('stopPrice') ||
                        (stop.type === 'stop_limit' &&
                            !editable.includes('limitPrice'))
                      ? 'The broker does not take changes to this order now.'
                      : ''
        // Its limit keeps its distance, or the order could not fill.
        const limit =
            stop.type === 'stop_limit'
                ? {
                      limitPrice: String(
                          Number(
                              (
                                  target +
                                  Number(stop.limitPrice) -
                                  Number(stop.stopPrice)
                              ).toFixed(10),
                          ),
                      ),
                  }
                : {}

        return {
            parts,
            why,
            run: () =>
                this.trader.modify(stop, {
                    stopPrice: String(target),
                    ...limit,
                }),
        }
    }
}
