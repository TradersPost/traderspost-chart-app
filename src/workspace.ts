// Everything behind the page of a customer who is signed in: the live stream, what is charted, the account and what is done in it.
// It knows nothing of React. The page in `src/page` draws what is in here and calls it.
import type { Scope } from '@traderspost/sdk'
import { readLink, writeLink } from './chart/link.ts'
import { type Chosen, Market } from './chart/market.ts'
import { Quote } from './chart/quote.ts'
import { ChartStatus } from './chart/status.ts'
import { ChartView } from './chart/view.ts'
import { Desk } from './desk/desk.ts'
import { kept } from './desk/kept.ts'
import { type Account, accountsOf } from './traderspost/accounts.ts'
import { AccountBook } from './traderspost/book.ts'
import { LiveStream } from './traderspost/live.ts'
import { followQuotes } from './traderspost/quotes.ts'
import { TradeOverlay } from './trades/overlay.ts'
import { minMoveOf, pointValueOf } from './trades/steps.ts'

/** Whether the person hid the trades on the chart. */
const TRADES_HIDDEN = 'trades-hidden'

/** Opens the stream, and reads the accounts and what to chart. */
export async function openWorkspace(scopes: Scope[]): Promise<Workspace> {
    const stream = new LiveStream()
    await stream.open()
    const accounts = await accountsOf(stream, scopes)

    return new Workspace(stream, accounts, await readLink(accounts))
}

export class Workspace {
    readonly accounts: [Account, ...Account[]]
    readonly market: Market
    readonly quote = new Quote()
    readonly status = new ChartStatus()
    readonly book: AccountBook
    readonly desk: Desk
    readonly view: ChartView
    readonly overlay: TradeOverlay

    constructor(
        stream: LiveStream,
        accounts: [Account, ...Account[]],
        chosen: Chosen,
    ) {
        this.accounts = accounts
        const market = new Market(chosen)
        this.market = market
        this.book = new AccountBook(stream)
        this.desk = new Desk(stream, market, this.quote, this.book)
        this.overlay = this.#overlay()
        this.view = new ChartView({
            stream,
            market,
            quote: this.quote,
            status: this.status,
            onCreated: chart => this.overlay.addTo(chart),
            // A price of the symbol before means nothing here.
            onSwitch: () => this.overlay.untap(),
            onBar: ({ close }) => {
                if (!stream.quoting.has(market.account.id ?? '')) {
                    this.book.priced(market.ticker.symbol, close)
                }
            },
        })
        followQuotes(stream, this.book)
        this.#show()
    }

    /** The person chose something else to look at. */
    choose(change: Partial<Chosen>): void {
        this.market.choose(change)
        this.#show()
    }

    get hasTrades(): boolean {
        return this.overlay.isOn
    }

    showTrades(isOn: boolean): void {
        kept.keep(TRADES_HIDDEN, !isOn)
        this.overlay.toggle(isOn)
    }

    #show(): void {
        const { account, ticker } = this.market
        writeLink(this.market)
        this.book.follow(account, ticker)
        this.desk.ticket.follow()
        this.view.show()
    }

    /** The trades on the chart, and what is done with them there. */
    #overlay(): TradeOverlay {
        const { market, quote, book, desk } = this
        const { ticket, trader } = desk
        const overlay = new TradeOverlay(book, {
            canEdit: (order, field) => desk.canEdit(order, field),
            minMove: order => minMoveOf(market, quote, book, order),
            pointValue: () => pointValueOf(market, quote),
            onEdit: (order, change) =>
                change === null
                    ? desk.edit(order)
                    : trader.modify(order, change, () => overlay.putBack()),
            onExit: what =>
                'order' in what
                    ? trader.cancel(what.order)
                    : trader.close(what.position),
            hasMore: position => desk.actions.of(position).length > 0,
            // A menu opens after the click, which would otherwise count as one outside of it and close it.
            onMore: (position, at) =>
                setTimeout(() => desk.offerActions(position, at)),
            canAdd: () => ticket.startable().length > 0,
            onAdd: (price, at) => {
                overlay.untap()
                setTimeout(() => desk.offerOrders(price, at))
            },
            draft: () => {
                const { draft } = ticket
                const entry = draft?.entry ?? quote.price

                return draft === null || entry === null
                    ? null
                    : { ...draft, entry }
            },
            setDraft: (name, price) => ticket.setPrice(name, price),
            askDraft: name => ticket.ask(name),
        })
        overlay.toggle(!kept.is(TRADES_HIDDEN))
        ticket.onChange(() => overlay.draw())
        quote.onChange(() => {
            // The lines of a new order go by the price.
            if (ticket.isOpen) {
                overlay.draw()
            }
        })

        return overlay
    }
}
