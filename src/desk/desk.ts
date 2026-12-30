// What can be done with the account: its orders and positions, the order form, and the one way anything is sent, a confirmation.
import type { Order } from '@traderspost/sdk'
import type { Market } from '../chart/market.ts'
import type { Quote } from '../chart/quote.ts'
import { SymbolDetails } from '../symbols/details.ts'
import type { Instrument } from '../traderspost/accounts.ts'
import type { AccountBook, HeldPosition } from '../traderspost/book.ts'
import {
    Capabilities,
    type EditableField,
} from '../traderspost/capabilities.ts'
import type { LiveStream } from '../traderspost/live.ts'
import { isWorking } from '../traderspost/orders.ts'
import { Store } from '../traderspost/store.ts'
import { minMoveOf } from '../trades/steps.ts'
import { OptionChain } from './chain.ts'
import { Confirmation } from './confirmation.ts'
import { type Menu, type Place, positionMenu, priceMenu } from './menus.ts'
import { Notice } from './notice.ts'
import { PositionActions } from './position-actions.ts'
import { Ticket } from './ticket.ts'
import { Trader } from './trader.ts'

export class Desk extends Store {
    readonly book: AccountBook
    readonly capabilities: Capabilities
    readonly confirmation: Confirmation
    readonly notice = new Notice()
    readonly trader: Trader
    readonly actions: PositionActions
    readonly ticket: Ticket
    /** What is open over the page. */
    editing: Order | null = null
    chain: OptionChain | null = null
    menu: Menu | null = null
    /** Whose details are shown: an order or a symbol. */
    order: Order | null = null
    symbol: SymbolDetails | null = null
    #stream: LiveStream
    #market: Market

    constructor(
        stream: LiveStream,
        market: Market,
        quote: Quote,
        book: AccountBook,
    ) {
        super()
        this.#stream = stream
        this.#market = market
        this.book = book
        this.capabilities = new Capabilities(() => book.changed())
        this.confirmation = new Confirmation(book, this.notice)
        this.trader = new Trader(book, this.confirmation)
        this.actions = new PositionActions(
            book,
            this.trader,
            this.capabilities,
            order => minMoveOf(market, quote, book, order),
        )
        this.ticket = new Ticket({
            market,
            quote,
            book,
            trader: this.trader,
            capabilities: this.capabilities,
        })
        book.onChange(() => this.#readCapabilities())
    }

    /** What the broker takes for all that is in the account, as its orders and positions show what can be done with them. */
    #readCapabilities(): void {
        const { account, positions, orders } = this.book
        const classes = new Set([
            ...[...positions.values()].map(({ assetClass }) => assetClass),
            ...[...orders.values()]
                .filter(isWorking)
                .map(({ assetClass }) => assetClass),
        ])
        for (const assetClass of classes) {
            if (this.capabilities.known(account, assetClass) === null) {
                this.capabilities.of(account, assetClass).catch(console.error)
            }
        }
    }

    canEdit(order: Order, field: EditableField): boolean {
        return this.capabilities
            .editable(this.book.account, order)
            .includes(field)
    }

    edit(order: Order | null): void {
        this.editing = order
        this.order = null
        this.changed()
    }

    showOrder(order: Order): void {
        this.closeDetails()
        this.order = order
        this.changed()
    }

    /** Of the charted symbol, or of another one. */
    showSymbol(
        { symbol, assetClass }: Pick<Instrument, 'symbol' | 'assetClass'> = this
            .#market.ticker,
    ): void {
        this.closeDetails()
        this.symbol = new SymbolDetails(this.#stream, this.#market, {
            symbol,
            assetClass,
        })
        this.changed()
    }

    closeDetails(): void {
        this.order = null
        this.symbol = null
        this.changed()
    }

    openChain(): void {
        const { account, ticker } = this.#market
        this.chain = new OptionChain(this.#stream, account, ticker)
        this.changed()
    }

    closeChain(): void {
        this.chain = null
        this.changed()
    }

    offerOrders(price: number, at: Place): void {
        this.#show(priceMenu(this.ticket, price, at))
    }

    offerActions(position: HeldPosition, at: Place): void {
        this.#show(positionMenu(position, this.actions.of(position), at))
    }

    #show(menu: Menu): void {
        this.menu = menu.actions.length > 0 ? menu : null
        this.changed()
    }

    closeMenu(): void {
        this.menu = null
        this.changed()
    }
}
