import type { BrokerCapabilities, OrderSide } from '@traderspost/sdk'
import type { Market } from '../chart/market.ts'
import type { Quote } from '../chart/quote.ts'
import {
    type Account,
    type Instrument,
    isSameInstrument,
} from '../traderspost/accounts.ts'
import type { AccountBook, HeldPosition } from '../traderspost/book.ts'
import type { Capabilities } from '../traderspost/capabilities.ts'
import { messageOf } from '../traderspost/errors.ts'
import { keyOfPosition } from '../traderspost/orders.ts'
import { Store } from '../traderspost/store.ts'
import { pointValueOf } from '../trades/steps.ts'
import { kept } from './kept.ts'
import {
    type Draft,
    type DraftPrice,
    draftOf,
    EMPTY,
    extrasOf,
    inputOf,
    type Known,
    type OrderFields,
    type Summary,
    summaryOf,
    worthOf,
} from './order-rules.ts'
import type { Trader } from './trader.ts'

const LOADING = 'Loading'

interface TicketOptions {
    market: Market
    quote: Quote
    book: AccountBook
    trader: Trader
    capabilities: Capabilities
}

/** The order that is being written: for the charted symbol, or for an option that was picked from its chain. */
export class Ticket extends Store {
    isOpen = false
    fields: OrderFields = EMPTY
    /** What is ordered. */
    instrument: Instrument
    /** What the broker takes, or null when that is not known. While it is read, this is that of the symbol before. */
    can: BrokerCapabilities | null = null
    /** Why nothing can be ordered, or empty. */
    why = LOADING
    /** Whether the charted symbol has options to choose from. */
    hasOptions = false
    /** The field the person is to type in next, until the form went there. */
    focus: keyof OrderFields | null = null
    #on: TicketOptions
    #followed: { account: Account; ticker: Instrument } | null = null
    #wasOpen: boolean
    #sizedFor: Account | undefined

    constructor(options: TicketOptions) {
        super()
        this.#on = options
        this.instrument = options.market.ticker
        // On a phone the form covers the chart, which is what the page is opened for.
        this.#wasOpen =
            kept.is('ticket-open') && matchMedia('(width > 800px)').matches
    }

    get #account(): Account {
        return this.#on.market.account
    }

    get charted(): Instrument {
        return this.#on.market.ticker
    }

    get isReady(): boolean {
        return this.can !== null && this.why === ''
    }

    get isLoading(): boolean {
        return this.why === LOADING
    }

    /** What the broker takes with this order. */
    get extras() {
        return extrasOf(this.can, this.instrument)
    }

    /** Whether an amount to risk can be given instead of a quantity: that needs a stop loss and the price now. */
    get canRisk(): boolean {
        return this.isCharted && this.extras.hasExits
    }

    get held(): HeldPosition | undefined {
        return this.#on.book.positions.get(keyOfPosition(this.instrument))
    }

    get #known(): Known {
        const { market, quote, book } = this.#on

        return {
            can: this.can,
            price: this.price,
            pointValue: pointValueOf(market, quote),
            buyingPower: book.balance.now?.buyingPower ?? null,
            held: this.held,
        }
    }

    /** Whether the order is for the charted symbol, and not for one of its options. */
    get isCharted(): boolean {
        return isSameInstrument(this.instrument, this.charted)
    }

    /** The price on the chart, whatever is ordered. */
    get chartedPrice(): number | null {
        return this.#on.quote.price
    }

    /** The price of what is ordered, or null: that of an option is only in its chain. */
    get price(): number | null {
        return this.isCharted ? this.#on.quote.price : null
    }

    get summary(): Summary {
        if (!this.isReady || !this.isCharted) {
            return {
                quantity: this.fields.quantity,
                sizeNote: '',
                warning: '',
                profit: null,
                loss: null,
                sums: [],
            }
        }
        const draft = draftOf(
            this.instrument,
            this.fields,
            this.extras.hasExits,
        )

        return summaryOf(draft, this.fields, this.#known)
    }

    /** The fields with the quantity the risk allows. */
    get #sized(): OrderFields {
        return { ...this.fields, quantity: this.summary.quantity }
    }

    /** The order for the chart to draw: null when there is none. */
    get draft(): Draft | null {
        return this.isOpen && this.isReady && this.isCharted
            ? draftOf(this.instrument, this.#sized, this.extras.hasExits)
            : null
    }

    set(change: Partial<OrderFields>): void {
        const { risk, quantity } = change
        this.fields = {
            ...this.fields,
            // One of the two is the size, and the last one typed is meant. The size stays when the risk is taken out.
            ...(quantity === undefined ? {} : { risk: '' }),
            ...(risk?.trim() === '' ? { quantity: this.summary.quantity } : {}),
            ...change,
        }
        this.changed()
    }

    setPrice(name: DraftPrice, price: number | null): void {
        this.set({ [name]: String(price ?? '') })
    }

    ask(field: keyof OrderFields): void {
        this.focus = field
        this.changed()
    }

    /** Opens or closes the form because the person said so, which is kept for the next visit. */
    toggle(isOpen = !this.isOpen): void {
        kept.keep('ticket-open', isOpen)
        this.#open(isOpen)
    }

    #open(isOpen: boolean): void {
        this.isOpen = isOpen
        this.focus = isOpen ? 'quantity' : null
        this.changed()
    }

    /** Goes along with what is charted. */
    follow(): void {
        const { account, ticker } = this.#on.market
        if (account.id === undefined) {
            this.isOpen = false
        } else if (this.#wasOpen) {
            this.isOpen = true
        }
        this.#wasOpen = false
        if (this.#isFollowing(account, ticker)) {
            this.changed()

            return
        }
        this.#followed = { account, ticker }
        this.#findOptions()
        this.trade(ticker)
    }

    #isFollowing(account: Account, ticker: Instrument): boolean {
        return (
            this.#followed?.account === account &&
            isSameInstrument(this.#followed.ticker, ticker)
        )
    }

    /** The chain of a stock or an index, when the broker trades its options. */
    async #findOptions(): Promise<void> {
        const { account, ticker } = this.#on.market
        this.hasOptions = false
        const isIndex = ticker.assetClass === 'index'
        if (
            account.id === undefined ||
            !(isIndex || ticker.assetClass === 'us_equity')
        ) {
            return
        }
        try {
            const can = await this.#on.capabilities.of(
                account,
                isIndex ? 'index_options' : 'option',
            )
            if (!this.#isFollowing(account, ticker)) {
                return
            }
            this.hasOptions = isIndex
                ? can.indexOptionsSupport
                : can.optionsSupport
            if (isIndex && this.hasOptions && this.isCharted) {
                this.why =
                    'An index cannot be traded. Choose one of its options.'
            }
            this.changed()
        } catch (error) {
            console.error(error)
        }
    }

    /** Starts an order for something else. */
    async trade(instrument: Instrument): Promise<void> {
        const account = this.#account
        this.instrument = instrument
        // A price or a size of one symbol is wrong for another. What to risk is not, in the same account.
        this.fields = {
            ...EMPTY,
            risk: this.#sizedFor === account ? this.fields.risk : '',
            type: this.can?.supportedOrderTypes[0] ?? '',
            duration: this.can?.defaultTimeInForce ?? '',
        }
        this.#sizedFor = account
        this.why = LOADING
        this.changed()
        if (account.id === undefined) {
            return
        }
        if (instrument.assetClass === 'index') {
            this.can = null
            this.why = 'An index cannot be traded.'
            this.changed()

            return
        }
        const isStill = () =>
            isSameInstrument(this.instrument, instrument) &&
            this.#account === account
        try {
            const can = await this.#on.capabilities.of(
                account,
                instrument.assetClass,
            )
            if (isStill()) {
                this.#offer(can, account)
            }
        } catch (error) {
            if (isStill()) {
                this.can = null
                this.why = messageOf(error)
                this.changed()
            }
        }
    }

    #offer(can: BrokerCapabilities, account: Account): void {
        this.can = can
        this.why =
            can.supportedOrderTypes.length === 0
                ? `${account.broker} does not trade ${this.instrument.symbol} through TradersPost.`
                : !account.canTrade
                  ? 'This app may not trade with real money yet.'
                  : !account.enabled
                    ? 'Enable this account in TradersPost to trade.'
                    : account.isLocked
                      ? 'New entries are locked for this account. You can still close positions.'
                      : ''
        this.fields = {
            ...this.fields,
            type: can.supportedOrderTypes[0] ?? '',
            duration: can.defaultTimeInForce,
        }
        this.changed()
    }

    /** An option at the price that was picked. */
    async pick(
        contract: Instrument,
        side: OrderSide,
        price: string,
    ): Promise<void> {
        this.#open(true)
        await this.trade(contract)
        if (this.instrument !== contract || !this.isReady) {
            return
        }
        const isLimit =
            price !== '' &&
            this.can?.supportedOrderTypes.includes('limit') === true
        this.set({ side, ...(isLimit ? { type: 'limit', limit: price } : {}) })
        this.ask('quantity')
    }

    /** The types of order that can be started at a price of the chart. */
    startable(): ('limit' | 'stop')[] {
        const account = this.#account
        const { assetClass } = this.charted
        if (
            account.id === undefined ||
            !account.enabled ||
            !account.canTrade ||
            account.isLocked ||
            assetClass === 'index'
        ) {
            return []
        }
        const can = this.#on.capabilities.known(account, assetClass)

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
        this.#open(true)
        if (!this.isCharted) {
            await this.trade(charted)
        }
        if (this.charted !== charted || !this.isCharted || !this.isReady) {
            return
        }
        const { fields } = this
        // Exits of an order the other way are no exits of this one, and those of another price can be on its wrong side.
        const exitOf = (name: 'profit' | 'loss') => {
            const exit = Number(fields[name])
            const isUp = (name === 'profit') === (side === 'buy')
            const isWrong = isUp ? exit <= price : exit >= price

            return fields.side !== side || isWrong ? '' : fields[name]
        }
        this.set({
            side,
            type,
            limit: type === 'limit' ? String(price) : '',
            stop: type === 'stop' ? String(price) : '',
            profit: exitOf('profit'),
            loss: exitOf('loss'),
        })
        this.ask('quantity')
    }

    /** Asks the person to look at the order and to send it. */
    review(): void {
        const { instrument, draft } = this
        const fields = this.#sized
        this.#on.trader.order(
            inputOf(instrument, fields, this.extras),
            // They are lines of the order now, and not of the next one.
            () => this.set({ stop: '', limit: '', profit: '', loss: '' }),
            draft === null
                ? {}
                : { worth: worthOf(draft, fields.type, this.#known) },
        )
    }
}
