// Everything behind the page of a customer who is signed in: the live stream, what is charted, the account and what is done in it.
// It knows nothing of React. The page in `src/page` draws what is in here and calls it.

import {
    type Account,
    AccountBook,
    type LiveStream,
    openAccounts,
    type ReadingBrokers,
} from '@traderspost/accounts'
import {
    type Chosen,
    readLink,
    TradingChart,
    writeLink,
} from '@traderspost/chart'
import type { Scope } from '@traderspost/sdk'
import { Desk } from './desk/desk.ts'
import { kept } from './desk/kept.ts'
import { symbols, traderspost } from './traderspost/client.ts'

/** Whether the person hid the trades on the chart. */
const TRADES_HIDDEN = 'trades-hidden'

/** Opens the stream, and reads the accounts and what to chart. */
export async function openWorkspace(
    scopes: Scope[],
    reading?: ReadingBrokers,
): Promise<Workspace> {
    const { stream, accounts } = await openAccounts(
        traderspost,
        scopes,
        reading,
    )

    return new Workspace(
        stream,
        accounts,
        await readLink({ accounts, symbols }),
    )
}

export class Workspace {
    readonly accounts: [Account, ...Account[]]
    readonly book: AccountBook
    readonly chart: TradingChart
    readonly desk: Desk

    constructor(
        stream: LiveStream,
        accounts: [Account, ...Account[]],
        chosen: Chosen,
    ) {
        this.accounts = accounts
        this.book = new AccountBook(traderspost, stream)
        this.chart = new TradingChart({
            client: traderspost,
            stream,
            book: this.book,
            ...chosen,
        })
        const { market, quote } = this.chart
        this.desk = new Desk(stream, market, quote, this.book)
        this.#connect()
        writeLink(market)
        this.desk.ticket.follow()
    }

    /** The person chose something else to look at. */
    choose(change: Partial<Chosen>): void {
        this.chart.choose(change)
        writeLink(this.chart.market)
        this.desk.ticket.follow()
    }

    get hasTrades(): boolean {
        return this.chart.overlay.isOn
    }

    showTrades(isOn: boolean): void {
        kept.keep(TRADES_HIDDEN, !isOn)
        this.chart.overlay.toggle(isOn)
    }

    /** What is done with the trades on the chart. */
    #connect(): void {
        const { desk } = this
        const { overlay, quote } = this.chart
        const { ticket, trader } = desk
        overlay.connect({
            canEdit: (order, field) => desk.canEdit(order, field),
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
                const { drawn } = ticket
                const entry = drawn?.entry ?? quote.price

                return drawn === null || entry === null
                    ? null
                    : { ...drawn, entry }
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
    }
}
