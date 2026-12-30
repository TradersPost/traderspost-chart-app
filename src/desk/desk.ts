// What can be done with the account: its orders and positions, the order form, and the one way anything is sent, a confirmation.

import {
    type AccountBook,
    Capabilities,
    type EditableField,
    type HeldPosition,
    type Instrument,
    isWorking,
    type LiveStream,
    Notice,
    OptionChain,
    Store,
} from '@traderspost/accounts'
import {
    minMoveOf,
    type Place,
    SymbolDetails,
    type TradingChart,
} from '@traderspost/chart'
import { type Confirmation, PositionActions, Trader } from '@traderspost/orders'
import {
    type Menu,
    nameOf,
    positionMenu,
    sentText,
} from '@traderspost/orders/text'
import type { Order } from '@traderspost/sdk'
import { traderspost } from '../traderspost/client.ts'
import { priceMenu } from './menus.ts'
import { ChartTicket } from './ticket.ts'

export class Desk extends Store {
    readonly book: AccountBook
    readonly capabilities: Capabilities
    readonly notice = new Notice()
    readonly trader: Trader
    readonly actions: PositionActions
    readonly ticket: ChartTicket
    /** What is open over the page. */
    editing: Order | null = null
    chain: OptionChain | null = null
    menu: Menu | null = null
    /** Whether the price alerts are open. */
    isAlerting = false
    /** Whose details are shown: an order or a symbol. */
    order: Order | null = null
    symbol: SymbolDetails | null = null
    #stream: LiveStream
    #charted: () => TradingChart
    #onAlert: (price: number) => void

    constructor(
        stream: LiveStream,
        /** The chart that is worked with: with several, the one that was clicked last. */
        charted: () => TradingChart,
        book: AccountBook,
        /** Sets an alert at a price of that chart. */
        onAlert: (price: number) => void,
    ) {
        super()
        this.#stream = stream
        this.#charted = charted
        this.#onAlert = onAlert
        this.book = book
        this.capabilities = new Capabilities(traderspost, () => book.changed())
        this.trader = new Trader(traderspost, book, {
            onSent: (what, sent) => this.notice.say(sentText(what, sent)),
        })
        this.actions = new PositionActions({
            book,
            trader: this.trader,
            capabilities: this.capabilities,
            minMoveOf: order =>
                minMoveOf(charted().market, charted().quote, book, order),
        })
        this.ticket = new ChartTicket({
            charted,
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

    /** The one way anything is sent. */
    get confirmation(): Confirmation {
        return this.trader.confirmation
    }

    /** What an order does, as the chart calls it too. */
    nameOf(order: Order): string {
        return nameOf({ order, exit: this.trader.exitOf(order) })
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
        {
            symbol,
            assetClass,
        }: Pick<Instrument, 'symbol' | 'assetClass'> = this.#charted().market
            .ticker,
    ): void {
        this.closeDetails()
        this.symbol = new SymbolDetails(
            traderspost,
            this.#stream,
            this.#charted().market,
            {
                symbol,
                assetClass,
            },
        )
        this.changed()
    }

    closeDetails(): void {
        this.order = null
        this.symbol = null
        this.changed()
    }

    openChain(): void {
        const { account, ticker } = this.#charted().market
        this.chain = new OptionChain(traderspost, this.#stream, account, ticker)
        this.changed()
    }

    openAlerts(): void {
        this.isAlerting = true
        this.changed()
    }

    closeAlerts(): void {
        this.isAlerting = false
        this.changed()
    }

    closeChain(): void {
        this.chain = null
        this.changed()
    }

    offerOrders(price: number, at: Place): void {
        this.#show(
            priceMenu(this.ticket, price, at, () => this.#onAlert(price)),
        )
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
