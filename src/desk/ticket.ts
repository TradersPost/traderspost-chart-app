import type {
    Account,
    AccountBook,
    Capabilities,
    Instrument,
} from '@traderspost/accounts'
import { isSameInstrument } from '@traderspost/accounts'
import { type Market, pointValueOf, type Quote } from '@traderspost/chart'
import {
    type Draft,
    type OrderFields,
    Ticket,
    type Trader,
} from '@traderspost/orders'
import type { OrderSide } from '@traderspost/sdk'
import { kept } from './kept.ts'

interface ChartTicketOptions {
    market: Market
    quote: Quote
    book: AccountBook
    trader: Trader
    capabilities: Capabilities
}

/** The order form beside the chart: for the charted symbol, or for an option that was picked from its chain. */
export class ChartTicket extends Ticket {
    isOpen = false
    /** Whether the charted symbol has options to choose from. */
    hasOptions = false
    /** The field the person is to type in next, until the form went there. */
    focus: keyof OrderFields | null = null
    #market: Market
    #quote: Quote
    #capabilities: Capabilities
    #followed: { account: Account; ticker: Instrument } | null = null
    #wasOpen: boolean

    constructor({
        market,
        quote,
        book,
        trader,
        capabilities,
    }: ChartTicketOptions) {
        // The price of an option is only in its chain.
        const ofCharted =
            (value: () => number | null) => (instrument: Instrument) =>
                isSameInstrument(instrument, market.ticker) ? value() : null
        super(
            {
                book,
                trader,
                capabilities,
                priceOf: ofCharted(() => quote.price),
                pointValueOf: ofCharted(() => pointValueOf(market, quote)),
            },
            market.ticker,
        )
        this.#market = market
        this.#quote = quote
        this.#capabilities = capabilities
        // On a phone the form covers the chart, which is what the page is opened for.
        this.#wasOpen =
            kept.is('ticket-open') && matchMedia('(width > 800px)').matches
    }

    get charted(): Instrument {
        return this.#market.ticker
    }

    /** Whether the order is for the charted symbol, and not for one of its options. */
    get isCharted(): boolean {
        return isSameInstrument(this.instrument, this.charted)
    }

    /** The price on the chart, whatever is ordered. */
    get chartedPrice(): number | null {
        return this.#quote.price
    }

    /** The order for the chart to draw: null when there is none. */
    get drawn(): Draft | null {
        return this.isOpen && this.isCharted ? this.draft : null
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
        const { account, ticker } = this.#market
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
        const { account, ticker } = this.#market
        this.hasOptions = false
        const isIndex = ticker.assetClass === 'index'
        if (
            account.id === undefined ||
            !(isIndex || ticker.assetClass === 'us_equity')
        ) {
            return
        }
        try {
            const can = await this.#capabilities.of(
                account,
                isIndex ? 'index_options' : 'option',
            )
            if (this.#isFollowing(account, ticker)) {
                this.hasOptions = isIndex
                    ? can.indexOptionsSupport
                    : can.optionsSupport
                this.changed()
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
        const { account } = this.#market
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
        const can = this.#capabilities.known(account, assetClass)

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
}
