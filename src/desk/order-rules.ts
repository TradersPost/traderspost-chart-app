// What the fields of the order form come to: the order that is sent, the lines on the chart, the size by risk and what is wrong with it.
// Only functions of what they are given, so that each rule can be tested by itself.
import type {
    AssetClass,
    BrokerCapabilities,
    CreateOrderInput,
    OrderSide,
    OrderType,
    TickerAssetClass,
    TimeInForceInput,
} from '@traderspost/sdk'
import { moneyText } from '../format.ts'
import type { Instrument } from '../traderspost/accounts.ts'
import type { HeldPosition } from '../traderspost/book.ts'
import { profitAt } from '../traderspost/profit.ts'
import { floorText, signedText } from './text.ts'

/** What is in the form, as it was typed. */
export interface OrderFields {
    side: OrderSide
    type: string
    quantity: string
    /** The most the order may lose, which the quantity is then worked out from. */
    risk: string
    stop: string
    limit: string
    trail: 'amount' | 'percent'
    distance: string
    profit: string
    loss: string
    duration: string
    isExtended: boolean
}

export const EMPTY: OrderFields = {
    side: 'buy',
    type: '',
    quantity: '',
    risk: '',
    stop: '',
    limit: '',
    trail: 'amount',
    distance: '',
    profit: '',
    loss: '',
    duration: '',
    isExtended: false,
}

/** The prices of an order that is being written, by the name of their field. */
export type DraftPrice = 'stop' | 'limit' | 'profit' | 'loss'

/** The order that is being written. */
export interface Draft {
    symbol: string
    assetClass: TickerAssetClass
    side: OrderSide
    quantity: number | null
    stop: number | null
    limit: number | null
    /** Where it gets in, or null for the price of the moment. */
    entry: number | null
    hasExits: boolean
    profit: number | null
    loss: number | null
}

export const hasStop = (type: string) => ['stop', 'stop_limit'].includes(type)
export const hasLimit = (type: string) => ['limit', 'stop_limit'].includes(type)
export const hasTrail = (type: string) => type === 'trailing_stop'

/** What the broker takes with an order for this. */
export const extrasOf = (
    can: BrokerCapabilities | null,
    { assetClass }: Instrument,
) => ({
    hasExits: can?.bracketOrdersEnabled === true,
    hasExtended: can?.extendedHours === true && assetClass === 'us_equity',
})

/** The order as the API takes it. Only what the form shows is in it. */
export function inputOf(
    { symbol, assetClass }: Instrument,
    fields: OrderFields,
    { hasExits, hasExtended }: ReturnType<typeof extrasOf>,
): CreateOrderInput {
    const { side, type, trail, isExtended } = fields
    const text = (name: DraftPrice | 'quantity' | 'distance') =>
        fields[name].trim()

    return {
        symbol,
        assetClass: assetClass as AssetClass,
        side,
        orderType: type as OrderType,
        quantity: text('quantity'),
        timeInForce: fields.duration as TimeInForceInput,
        ...(hasLimit(type) && text('limit')
            ? { limitPrice: text('limit') }
            : {}),
        ...(hasStop(type) && text('stop') ? { stopPrice: text('stop') } : {}),
        ...(hasTrail(type)
            ? trail === 'percent'
                ? { trailType: 'percent', trailPercent: text('distance') }
                : { trailType: 'amount', trailAmount: text('distance') }
            : {}),
        ...(hasExtended && isExtended ? { extendedHours: true } : {}),
        ...(hasExits && text('profit')
            ? { takeProfit: { limitPrice: text('profit') } }
            : {}),
        ...(hasExits && text('loss')
            ? { stopLoss: { stopPrice: text('loss') } }
            : {}),
    }
}

/** The number in a field, or null while there is none above zero. */
const numberIn = (text: string): number | null =>
    Number(text) > 0 ? Number(text) : null

export function draftOf(
    { symbol, assetClass }: Instrument,
    fields: OrderFields,
    hasExits: boolean,
): Draft {
    const stop = hasStop(fields.type) ? numberIn(fields.stop) : null
    const limit = hasLimit(fields.type) ? numberIn(fields.limit) : null

    return {
        symbol,
        assetClass,
        side: fields.side,
        quantity: numberIn(fields.quantity),
        stop,
        limit,
        entry: limit ?? stop,
        hasExits,
        profit: hasExits ? numberIn(fields.profit) : null,
        loss: hasExits ? numberIn(fields.loss) : null,
    }
}

/** What the rules go by besides the form. What is not known is null. */
export interface Known {
    can: BrokerCapabilities | null
    /** The price of the symbol. */
    price: number | null
    /** What a move of 1 is worth for one of it. */
    pointValue: number | null
    buyingPower: number | null
    /** What is held of it already. */
    held: HeldPosition | undefined
}

/** The price an order gets in at. */
const entryOf = (draft: Draft, type: string, { price }: Known) =>
    hasStop(type) || hasLimit(type) ? draft.entry : price

/** What one of it makes from the entry to a price, or null when that cannot be told in dollars. */
function unitProfit(
    { symbol, assetClass, side }: Draft,
    entry: number | null,
    price: number | null,
    { pointValue }: Known,
): number | null {
    const isInDollars = assetClass !== 'crypto' || /USD[TC]?$/.test(symbol)

    return entry === null || price === null || !isInDollars
        ? null
        : profitAt(
              {
                  symbol,
                  assetClass,
                  side: side === 'buy' ? 'long' : 'short',
                  quantity: '1',
                  averageEntryPrice: String(entry),
                  pointValue: pointValue === null ? null : String(pointValue),
                  valueCurrency: 'USD',
              },
              price,
          )
}

/** What the order makes at a price. */
export function worthOf(
    draft: Draft,
    type: string,
    known: Known,
): (price: number) => number | null {
    const entry = entryOf(draft, type, known)

    return price => {
        const unit = unitProfit(draft, entry, price, known)

        return unit === null || draft.quantity === null
            ? null
            : unit * draft.quantity
    }
}

/** What the form says of the order. */
export interface Summary {
    /** What is in the field, or what the risk allows. */
    quantity: string
    /** Why the risk gives no quantity. */
    sizeNote: string
    warning: string
    /** What the exits come to. */
    profit: number | null
    loss: number | null
    sums: [name: string, text: string][]
}

/** Sizes the order by what it may lose, and says what its exits and its size come to. */
export function summaryOf(
    draft: Draft,
    fields: OrderFields,
    known: Known,
): Summary {
    const entry = entryOf(draft, fields.type, known)
    const loss = unitProfit(draft, entry, draft.loss, known)
    const profit = unitProfit(draft, entry, draft.profit, known)
    const hasRisk = draft.hasExits && fields.risk.trim() !== ''
    const [quantity, sizeNote] = hasRisk
        ? sizeFor(Number(fields.risk), draft, entry, loss, known)
        : [fields.quantity, '']
    const size = Number(quantity)
    const isSized = size > 0
    const isPaidFor = ['us_equity', 'crypto'].includes(draft.assetClass)
    const sums: (Summary['sums'][number] | null)[] = [
        isSized && isPaidFor && entry !== null
            ? ['Estimated value', moneyText(size * entry)]
            : null,
        isPaidFor && known.buyingPower !== null
            ? ['Buying power', signedText(known.buyingPower)]
            : null,
        loss === null || profit === null || loss >= 0 || profit <= 0
            ? null
            : [
                  'Reward to risk',
                  `${(profit / -loss).toLocaleString(undefined, { maximumFractionDigits: 2 })} to 1`,
              ],
    ]

    return {
        quantity,
        sizeNote,
        warning: [
            // With an amount to risk, its note says that of the stop loss.
            ...wrongSides(hasRisk ? { ...draft, loss: null } : draft, entry),
            isSized && isPaidFor ? shortOf(draft, entry, size, known) : '',
        ]
            .filter(Boolean)
            .join(' '),
        profit: isSized && profit !== null && profit > 0 ? profit * size : null,
        loss: isSized && loss !== null && loss < 0 ? loss * size : null,
        sums: sums.filter(row => row !== null),
    }
}

/** The exits on the wrong side of the price, where a broker refuses them or fills them at once. */
function wrongSides(
    { side, profit, loss }: Draft,
    entry: number | null,
): string[] {
    if (entry === null) {
        return []
    }
    const exits = [
        ['take profit', profit, side === 'buy'],
        ['stop loss', loss, side !== 'buy'],
    ] as const

    return exits.flatMap(([name, price, isAbove]) =>
        price === null || (isAbove ? price > entry : price < entry)
            ? []
            : [
                  `The ${name} has to be ${isAbove ? 'above' : 'below'} the price of the order.`,
              ],
    )
}

/** The quantity that loses at most `risk` at the stop loss, and why there is none. `loss` is what one of it loses there. */
function sizeFor(
    risk: number,
    draft: Draft,
    entry: number | null,
    loss: number | null,
    { can }: Known,
): [quantity: string, why: string] {
    if (!(risk > 0)) {
        return ['', 'Enter the amount as a number.']
    }
    if (draft.loss === null) {
        return ['', 'Set a stop loss price to get the quantity.']
    }
    if (entry === null) {
        return ['', 'Set the price of the order to get the quantity.']
    }
    if (loss === null) {
        return [
            '',
            `What a move of ${draft.symbol} is worth is not known here. Enter the quantity instead.`,
        ]
    }
    if (loss >= 0) {
        return [
            '',
            `The stop loss has to be ${draft.side === 'buy' ? 'below' : 'above'} the price of the order.`,
        ]
    }
    // Only coins are sized in parts: a broker takes no exits with a part of a share.
    const decimals =
        draft.assetClass === 'crypto' && can?.supportsFractional === true
            ? Math.min(can.fractionalMaxDecimals, 8)
            : 0
    const quantity = floorText(risk / -loss, decimals)

    return quantity === '0'
        ? [
              '',
              `The smallest order would lose about ${moneyText(-loss / 10 ** decimals)}. Risk more, or move the stop loss closer.`,
          ]
        : [quantity, '']
}

/** What to say when an order costs more than there is. Only what adds to a position costs: the margin of futures is not known here. */
function shortOf(
    { side }: Draft,
    entry: number | null,
    quantity: number,
    { buyingPower, held }: Known,
): string {
    if (entry === null || buyingPower === null) {
        return ''
    }
    const isReducing =
        held !== undefined && (held.side === 'long') === (side === 'sell')
    const added = quantity - (isReducing ? Number(held.quantity) : 0)
    const cost = added * entry

    return cost > buyingPower
        ? `This needs about ${moneyText(cost)}, more than your buying power of ${signedText(buyingPower)}.`
        : ''
}
