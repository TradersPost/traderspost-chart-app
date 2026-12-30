import type {
    AssetClass,
    BrokerCapabilities,
    CreateOrderInput,
    OrderSide,
    OrderType,
    TickerAssetClass,
    TimeInForceInput,
} from '@traderspost/sdk'
import { byId, el } from '../dom.ts'
import { moneyText, priceText } from '../format.ts'
import type { Account, Instrument } from '../traderspost/accounts.ts'
import type { AccountBook, HeldPosition } from '../traderspost/book.ts'
import type { Capabilities } from '../traderspost/capabilities.ts'
import { messageOf } from '../traderspost/errors.ts'
import { keyOfPosition } from '../traderspost/orders.ts'
import { kept } from './kept.ts'
import {
    DURATION_NAMES,
    floorText,
    MODE_NAMES,
    positionText,
    priceOrNone,
    profitCell,
    profitText,
    signedText,
    TYPE_NAMES,
    wayOf,
    words,
} from './text.ts'
import type { Trader } from './trader.ts'

const LOADING = 'Loading'

type DraftExit = 'profit' | 'loss'
/** The prices of an order that is being written, by the name of their field. */
export type DraftPrice = 'stop' | 'limit' | DraftExit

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
    valueCurrency: 'USD'
    hasExits: boolean
    profit: number | null
    loss: number | null
}

interface TicketFields {
    side: RadioNodeList
    type: HTMLSelectElement
    quantity: HTMLInputElement
    risk: HTMLInputElement
    stop: HTMLInputElement
    limit: HTMLInputElement
    trail: HTMLSelectElement
    distance: HTMLInputElement
    duration: HTMLSelectElement
    extended: HTMLInputElement
    profit: HTMLInputElement
    loss: HTMLInputElement
}

export interface TicketOptions {
    openChain: (account: Account, ticker: Instrument) => void
    onDraft: () => void
    /** The price of the charted symbol, or null when it is not known. */
    priceNow: () => number | null
    /** What a move of 1 is worth for one of it, or null when it is not known. */
    pointValue: () => number | null
}

/** The order form of the charted symbol. It offers what the broker takes for its asset class. */
export class Ticket {
    form = byId<HTMLFormElement>('ticket')
    book: AccountBook
    trader: Trader
    capabilities: Capabilities
    account!: Account
    charted!: Instrument
    /** What the broker takes, or null while it is not known. */
    can: BrokerCapabilities | null = null
    /** Why nothing can be ordered, or empty. */
    why = ''
    wasOpen: boolean
    sizedFor: Account | undefined
    shown = ''
    #on: TicketOptions
    /** What is ordered: the charted symbol, or an option that was picked from its chain. */
    instrument: Instrument | null = null

    constructor(
        book: AccountBook,
        trader: Trader,
        capabilities: Capabilities,
        options: TicketOptions,
    ) {
        this.#on = options
        this.capabilities = capabilities
        this.book = book
        this.trader = trader
        this.form.addEventListener('input', ({ target }) => {
            // One of the two is the size, and the last one typed is meant.
            if ((target as HTMLInputElement).name === 'quantity') {
                this.elements.risk.value = ''
            }
            this.draw()
        })
        this.form.addEventListener('submit', event => {
            event.preventDefault()
            const draft = this.draft()
            this.trader.order(
                this.body(),
                () => {
                    // They are lines of the order now, and not of the next one.
                    for (const name of [
                        'stop',
                        'limit',
                        'profit',
                        'loss',
                    ] as const) {
                        this.setPrice(name, null)
                    }
                },
                { worth: this.worthOf(draft) },
            )
        })
        byId('trade').addEventListener('click', () => {
            this.toggle()
            kept.keep(
                'ticket-open',
                document.body.classList.contains('ticket-open'),
            )
        })
        const hide = () => {
            this.toggle(false)
            kept.keep('ticket-open', false)
            byId('trade').focus()
        }
        this.form.addEventListener('keydown', event => {
            if (event.key === 'Escape') {
                hide()
            }
        })
        // On a phone the form covers the chart, which is what the page is opened for.
        this.wasOpen =
            kept.is('ticket-open') && matchMedia('(width > 800px)').matches
        byId('options').addEventListener('click', () =>
            options.openChain(this.account, this.charted),
        )
        byId('ticket-back').addEventListener('click', () =>
            this.trade(this.charted),
        )
        byId('ticket-hide').addEventListener('click', hide)
        book.onChange(() => this.drawHeld())
    }

    get elements(): TicketFields {
        return this.form.elements as unknown as TicketFields
    }

    toggle(
        isOpen = !document.body.classList.contains('ticket-open'),
        hasFocus = true,
    ): void {
        document.body.classList.toggle('ticket-open', isOpen)
        byId('trade').setAttribute('aria-expanded', String(isOpen))
        this.#on.onDraft()
        if (isOpen && hasFocus) {
            this.elements.quantity.focus()
        }
    }

    value(name: keyof TicketFields): string {
        return this.elements[name].value.trim()
    }

    async follow(account: Account, ticker: Instrument): Promise<void> {
        const shown = [account.id, ticker.assetClass, ticker.symbol].join()
        byId('trade').hidden = account.id === undefined
        if (account.id === undefined) {
            this.toggle(false)
        } else if (this.wasOpen) {
            this.toggle(true, false)
        }
        this.wasOpen = false
        if (shown === this.shown) {
            return
        }
        this.shown = shown
        this.account = account
        this.charted = ticker
        this.offerOptions()
        await this.trade(ticker)
    }

    /** The chain of a stock or an index, when the broker trades its options. */
    async offerOptions(): Promise<void> {
        const { shown, account, charted } = this
        byId('options').hidden = true
        const isIndex = charted.assetClass === 'index'
        if (
            account.id === undefined ||
            !(isIndex || charted.assetClass === 'us_equity')
        ) {
            return
        }
        try {
            const can = await this.capabilities.of(
                account,
                isIndex ? 'index_options' : 'option',
            )
            if (shown === this.shown) {
                byId('options').hidden = !(isIndex
                    ? can.indexOptionsSupport
                    : can.optionsSupport)
                if (
                    isIndex &&
                    can.indexOptionsSupport &&
                    this.instrument === charted
                ) {
                    this.why =
                        'An index cannot be traded. Choose one of its options.'
                    this.draw()
                }
            }
        } catch (error) {
            console.error(error)
        }
    }

    /** An option at the price that was picked. */
    async pick(
        contract: Instrument,
        side: OrderSide,
        price: string,
    ): Promise<void> {
        this.toggle(true)
        await this.trade(contract)
        const { elements } = this
        if (this.instrument !== contract || this.can === null) {
            return
        }
        elements.side.value = side
        if (price !== '' && this.can.supportedOrderTypes.includes('limit')) {
            elements.type.value = 'limit'
            elements.limit.value = price
        }
        this.draw()
        elements.quantity.focus()
    }

    /** The types of order that can be started at a price of the chart. */
    startable(): ('limit' | 'stop')[] {
        const { account, charted } = this
        if (
            this.account?.id === undefined ||
            !account.enabled ||
            !account.canTrade ||
            account.isLocked ||
            charted.assetClass === 'index'
        ) {
            return []
        }
        const can = this.capabilities.known(account, charted.assetClass)

        return (['limit', 'stop'] as const).filter(
            type => can?.supportedOrderTypes.includes(type) === true,
        )
    }

    /** An order for the charted symbol at a price of the chart. */
    async start(
        side: OrderSide,
        type: 'limit' | 'stop',
        price: number,
    ): Promise<void> {
        const { charted } = this
        this.toggle(true)
        if (this.instrument !== charted) {
            await this.trade(charted)
        }
        const { elements } = this
        if (this.instrument !== charted || this.can === null) {
            return
        }
        const isTurned = elements.side.value !== side
        elements.side.value = side
        elements.type.value = type
        elements.limit.value = type === 'limit' ? String(price) : ''
        elements.stop.value = type === 'stop' ? String(price) : ''
        // Exits of an order the other way are no exits of this one, and those of another price can be on its wrong side.
        for (const name of ['profit', 'loss'] as const) {
            const exit = Number(this.value(name))
            const isUp = (name === 'profit') === (side === 'buy')
            if (isTurned || (isUp ? exit <= price : exit >= price)) {
                elements[name].value = ''
            }
        }
        this.draw()
        elements.quantity.focus()
    }

    async trade(ticker: Instrument): Promise<void> {
        const { account } = this
        this.instrument = ticker
        // A price or a size of one symbol is wrong for another. What to risk is not, in the same account.
        const risk = this.sizedFor === account ? this.value('risk') : ''
        this.sizedFor = account
        this.form.reset()
        this.elements.risk.value = risk
        byId('ticket-symbol').textContent = ticker.symbol
        byId('ticket-about').textContent =
            ticker === this.charted ? '' : ticker.about
        byId('ticket-back').hidden = ticker === this.charted
        byId('ticket-back').textContent = `Back to ${this.charted.symbol}`
        byId('ticket-account').textContent = account.label
        byId('ticket-mode').textContent = MODE_NAMES[account.mode] ?? ''
        byId('ticket-mode').dataset.mode = account.mode
        this.can = null
        byId('ticket-allow').hidden = true
        this.why = LOADING
        this.draw()
        if (account.id === undefined) {
            return
        }
        if (ticker.assetClass === 'index') {
            this.why = 'An index cannot be traded.'
            this.draw()

            return
        }
        const isShown = () =>
            this.instrument === ticker && this.account === account
        try {
            const can = await this.capabilities.of(account, ticker.assetClass)
            if (isShown()) {
                this.offer(can, account, ticker)
            }
        } catch (error) {
            if (isShown()) {
                this.why = messageOf(error)
                this.draw()
            }
        }
    }

    offer(can: BrokerCapabilities, account: Account, ticker: Instrument): void {
        this.can = can
        this.why =
            can.supportedOrderTypes.length === 0
                ? `${account.broker} does not trade ${ticker.symbol} through TradersPost.`
                : !account.canTrade
                  ? 'This app may not trade with real money yet.'
                  : !account.enabled
                    ? 'Enable this account in TradersPost to trade.'
                    : account.isLocked
                      ? 'New entries are locked for this account. You can still close positions.'
                      : ''
        byId('ticket-allow').hidden = account.canTrade
        const { type, duration } = this.elements
        type.replaceChildren(
            ...can.supportedOrderTypes.map(
                one => new Option(TYPE_NAMES[one] ?? words(one), one),
            ),
        )
        duration.replaceChildren(
            ...can.timeInForces
                .filter(one => one !== 'gtd')
                .map(one => new Option(DURATION_NAMES[one] ?? words(one), one)),
        )
        duration.value = can.defaultTimeInForce
        byId('ticket-extended').hidden =
            !can.extendedHours || ticker.assetClass !== 'us_equity'
        byId('ticket-exits').hidden = !can.bracketOrdersEnabled
        this.draw()
    }

    body(): CreateOrderInput {
        const { elements } = this
        const type = elements.type.value as OrderType
        const { symbol, assetClass } = this.instrument ?? this.charted
        const has = (name: 'limit' | 'stop') =>
            !byId(`field-${name}`).hidden && this.value(name)

        return {
            symbol,
            assetClass: assetClass as AssetClass,
            side: elements.side.value as OrderSide,
            orderType: type,
            quantity: this.value('quantity'),
            timeInForce: elements.duration.value as TimeInForceInput,
            ...(has('limit') ? { limitPrice: this.value('limit') } : {}),
            ...(has('stop') ? { stopPrice: this.value('stop') } : {}),
            ...(type === 'trailing_stop'
                ? elements.trail.value === 'percent'
                    ? {
                          trailType: 'percent',
                          trailPercent: this.value('distance'),
                      }
                    : {
                          trailType: 'amount',
                          trailAmount: this.value('distance'),
                      }
                : {}),
            ...(!byId('ticket-extended').hidden && elements.extended.checked
                ? { extendedHours: true }
                : {}),
            ...(!byId('ticket-exits').hidden && this.value('profit')
                ? { takeProfit: { limitPrice: this.value('profit') } }
                : {}),
            ...(!byId('ticket-exits').hidden && this.value('loss')
                ? { stopLoss: { stopPrice: this.value('loss') } }
                : {}),
        }
    }

    draw(): void {
        const { elements } = this
        const type = elements.type.value
        const fields = {
            limit: ['limit', 'stop_limit'].includes(type),
            stop: ['stop', 'stop_limit'].includes(type),
            distance: type === 'trailing_stop',
        }
        for (const [name, isShown] of Object.entries(fields) as [
            keyof typeof fields,
            boolean,
        ][]) {
            byId(`field-${name}`).hidden = !isShown
            // A hidden field that is required would hold the form without a word.
            elements[name].required = isShown
        }
        this.size()
        byId('ticket-why').textContent = this.why
        byId<HTMLFieldSetElement>('ticket-fields').disabled =
            this.can === null || this.why !== ''
        // An empty form says nothing the line above it does not.
        byId('ticket-fields').hidden =
            this.why !== LOADING &&
            (this.can?.supportedOrderTypes.length ?? 0) === 0
        byId('ticket-send').textContent = `Review ${elements.side.value} order`
        byId('ticket-send').dataset.side = elements.side.value
        const price =
            this.instrument === this.charted ? this.#on.priceNow() : null
        byId('ticket-price').textContent =
            price === null ? '' : priceText(price)
        this.drawHeld()
        this.#on.onDraft()
    }

    /** What is held of it already, as an order the other way gets out of that. */
    drawHeld(): void {
        const held =
            this.instrument === null
                ? undefined
                : this.book.positions.get(keyOfPosition(this.instrument))
        byId('ticket-held').replaceChildren(
            ...(held === undefined
                ? []
                : [
                      el('span', {
                          textContent: `${positionText(held).replace(` ${held.symbol}`, '')} at ${priceOrNone(held.averageEntryPrice)}`,
                      }),
                      profitCell(this.book.profitOf(held)),
                  ]),
        )
    }

    /** The price an order gets in at, as far as that is known. */
    entryOf(draft: Draft): number | null {
        const hasOwnPrice = ['limit', 'stop', 'stop_limit'].includes(
            this.elements.type.value,
        )

        return hasOwnPrice ? draft.entry : this.#on.priceNow()
    }

    /** What the order that is written makes at a price. */
    worthOf(draft: Draft | null): (price: number) => number | null {
        const entry = draft === null ? null : this.entryOf(draft)

        return price => {
            const unit =
                draft === null || entry === null
                    ? null
                    : this.unitProfit(draft, entry, price)

            return unit === null || draft?.quantity == null
                ? null
                : unit * draft.quantity
        }
    }

    /** The price moved, which the size and the labels of a new order go by. */
    tick(): void {
        if (document.body.classList.contains('ticket-open')) {
            this.draw()
        }
    }

    /** What one of the charted symbol makes from the entry to a price, or null when that cannot be told in dollars. */
    unitProfit(
        { symbol, assetClass, side }: Draft,
        entry: number,
        price: number,
    ): number | null {
        const isInDollars = assetClass !== 'crypto' || /USD[TC]?$/.test(symbol)

        return isInDollars
            ? this.book.profitAt(
                  {
                      symbol,
                      assetClass,
                      side: side === 'buy' ? 'long' : 'short',
                      quantity: '1',
                      averageEntryPrice: String(entry),
                      pointValue: this.#on.pointValue(),
                      valueCurrency: 'USD',
                  } as HeldPosition,
                  price,
              )
            : null
    }

    /** Sizes the order by what it may lose, and says what its exits and its size come to. */
    size(): void {
        const { elements } = this
        const draft = this.draft()
        const canRisk =
            this.instrument === this.charted &&
            !byId('ticket-exits').hidden &&
            this.can !== null
        byId('field-risk').hidden = !canRisk
        byId('ticket-size').textContent = ''
        byId('ticket-sums').replaceChildren()
        byId('ticket-warn').textContent = ''
        this.comesTo('profit', null)
        this.comesTo('loss', null)
        if (draft === null) {
            return
        }
        const entry = this.entryOf(draft)
        const worth = (price: number | null) =>
            entry === null || price === null
                ? null
                : this.unitProfit(draft, entry, price)
        const loss = worth(draft.loss)
        const profit = worth(draft.profit)
        if (canRisk && this.value('risk') !== '') {
            const [quantity, why] = this.sizeFor({
                risk: Number(this.value('risk')),
                draft,
                entry,
                loss,
            })
            elements.quantity.value = quantity
            byId('ticket-size').textContent = why
        }
        const quantity = Number(this.value('quantity'))
        const warnings = this.wrongSides(draft, entry)
        const isSized = quantity > 0
        byId('ticket-warn').textContent = [
            ...warnings,
            isSized ? this.shortOf(draft, entry, quantity) : '',
        ]
            .filter(Boolean)
            .join(' ')
        this.comesTo(
            'profit',
            isSized && profit !== null && profit > 0 ? profit * quantity : null,
        )
        this.comesTo(
            'loss',
            isSized && loss !== null && loss < 0 ? loss * quantity : null,
        )
        const isPaidFor = ['us_equity', 'crypto'].includes(draft.assetClass)
        const power = this.book.balance.now?.buyingPower ?? null
        byId('ticket-sums').append(
            ...(
                [
                    isSized && isPaidFor && entry !== null
                        ? ['Estimated value', moneyText(quantity * entry)]
                        : null,
                    isPaidFor && power !== null
                        ? ['Buying power', signedText(power)]
                        : null,
                    loss === null || profit === null || loss >= 0 || profit <= 0
                        ? null
                        : [
                              'Reward to risk',
                              `${(profit / -loss).toLocaleString(undefined, { maximumFractionDigits: 2 })} to 1`,
                          ],
                ] as ([string, string] | null)[]
            )
                .filter(row => row !== null)
                .map(([name, textContent]) =>
                    el(
                        'div',
                        {},
                        el('dt', { textContent: name }),
                        el('dd', { textContent }),
                    ),
                ),
        )
    }

    /** Says under an exit what it comes to. */
    comesTo(name: DraftExit, profit: number | null): void {
        const node = byId(`ticket-${name}`)
        node.textContent = profit === null ? '' : profitText(profit)
        node.dataset.way = wayOf(profit)
    }

    /** The exits on the wrong side of the price, where a broker refuses them or fills them at once. */
    wrongSides(draft: Draft, entry: number | null): string[] {
        if (entry === null) {
            return []
        }
        const isBuy = draft.side === 'buy'
        // With an amount to risk, the line under it says so.
        const loss = this.value('risk') === '' ? draft.loss : null

        return (
            [
                ['take profit', draft.profit, isBuy],
                ['stop loss', loss, !isBuy],
            ] as const
        ).flatMap(([name, price, isAbove]) =>
            price === null || (isAbove ? price > entry : price < entry)
                ? []
                : [
                      `The ${name} has to be ${isAbove ? 'above' : 'below'} the price of the order.`,
                  ],
        )
    }

    /** The quantity that loses at most `risk` at the stop loss, and why there is none. `loss` is what one of it loses there. */
    sizeFor({
        risk,
        draft,
        entry,
        loss,
    }: {
        risk: number
        draft: Draft
        entry: number | null
        loss: number | null
    }): [quantity: string, why: string] {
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
        const quantity = this.roundDown(risk / -loss, draft.assetClass)

        return quantity === '0'
            ? [
                  '',
                  `The smallest order would lose about ${moneyText(-loss / 10 ** this.decimalsOf(draft.assetClass))}. Risk more, or move the stop loss closer.`,
              ]
            : [quantity, '']
    }

    /** Only coins are sized in parts: a broker takes no exits with a part of a share. */
    decimalsOf(assetClass: TickerAssetClass): number {
        return assetClass === 'crypto' && this.can?.supportsFractional === true
            ? Math.min(this.can.fractionalMaxDecimals, 8)
            : 0
    }

    roundDown(quantity: number, assetClass: TickerAssetClass): string {
        return floorText(quantity, this.decimalsOf(assetClass))
    }

    /** What to say when an order costs more than there is. Only what adds to a position costs: the margin of futures is not known here. */
    shortOf(draft: Draft, entry: number | null, quantity: number): string {
        const power = this.book.balance.now?.buyingPower ?? null
        if (
            entry === null ||
            power === null ||
            !['us_equity', 'crypto'].includes(draft.assetClass)
        ) {
            return ''
        }
        const held = this.book.positions.get(keyOfPosition(draft))
        const isReducing =
            held !== undefined &&
            (held.side === 'long') === (draft.side === 'sell')
        const added = quantity - (isReducing ? Number(held.quantity) : 0)
        const cost = added * entry

        return cost > power
            ? `This needs about ${moneyText(cost)}, more than your buying power of ${signedText(power)}.`
            : ''
    }

    /** The order that is being written, for the chart: null when there is none. */
    draft(): Draft | null {
        const isShown =
            document.body.classList.contains('ticket-open') &&
            this.instrument === this.charted &&
            this.can !== null &&
            this.why === ''
        if (!isShown) {
            return null
        }
        const { elements } = this
        const priceIn = (name: 'stop' | 'limit' | 'quantity' | DraftExit) =>
            Number(this.value(name)) > 0 ? Number(this.value(name)) : null
        const type = elements.type.value
        const stop = ['stop', 'stop_limit'].includes(type)
            ? priceIn('stop')
            : null
        const limit = ['limit', 'stop_limit'].includes(type)
            ? priceIn('limit')
            : null
        const hasExits = !byId('ticket-exits').hidden

        return {
            symbol: this.charted.symbol,
            assetClass: this.charted.assetClass,
            side: elements.side.value as OrderSide,
            quantity: priceIn('quantity'),
            stop,
            limit,
            entry: limit ?? stop,
            valueCurrency: 'USD',
            hasExits,
            profit: hasExits ? priceIn('profit') : null,
            loss: hasExits ? priceIn('loss') : null,
        }
    }

    setPrice(name: DraftPrice, price: number | null): void {
        this.elements[name].value = String(price ?? '')
        this.draw()
    }
}
