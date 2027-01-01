// Everything behind the page of a customer who is signed in: the live stream, what is charted, the account and what is done in it.
// It knows nothing of React. The page in `src/page` draws what is in here and calls it.

import { indicators } from 'virtual:traderspost-library'
import {
    type Account,
    AccountBook,
    FillWatch,
    type Instrument,
    type LiveStream,
    openAccounts,
    PriceAlerts,
    type ReadingBrokers,
    Signals,
    Watchlist,
} from '@traderspost/accounts'
import { alertSignal, fillSignal } from '@traderspost/accounts/text'
import {
    ChartGrid,
    type Chosen,
    followLink,
    readLink,
    TradingChart,
    writeLink,
} from '@traderspost/chart'
import type { Scope } from '@traderspost/sdk'
import { Desk } from './desk/desk.ts'
import { kept } from './desk/kept.ts'
// The chart gets more indicators before the first one is built.
import './indicators.ts'
import { theme } from './theme.ts'
import { symbols, traderspost } from './traderspost/client.ts'

/** Whether the person hid the trades on the chart. */
const TRADES_HIDDEN = 'trades-hidden'
const WATCHLIST_OPEN = 'watchlist-open'

/** What the watchlist of somebody new has. */
const FIRST_WATCHED: Instrument[] = [
    { symbol: 'AAPL', assetClass: 'us_equity', about: 'Apple Inc.' },
    { symbol: 'NVDA', assetClass: 'us_equity', about: 'NVIDIA Corporation' },
    { symbol: 'BTC-USD', assetClass: 'crypto', about: 'Bitcoin' },
    { symbol: 'ETH-USD', assetClass: 'crypto', about: 'Ethereum' },
]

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
    const added = new URLSearchParams(location.search).get('indicator')
    const workspace = new Workspace(
        stream,
        accounts,
        await readLink({ accounts, symbols }),
    )
    if (added !== null) {
        workspace.show(added)
    }
    followLink({ accounts, symbols }, chosen => workspace.follow(chosen))

    return workspace
}

export class Workspace {
    readonly accounts: [Account, ...Account[]]
    readonly book: AccountBook
    /** One chart, or several side by side. */
    readonly grid: ChartGrid
    readonly desk: Desk
    readonly watchlist: Watchlist
    readonly alerts: PriceAlerts
    /** Tells what happened: an order that filled, or a price that was reached. */
    readonly signals = new Signals()
    #first: TradingChart
    #active: TradingChart

    constructor(
        stream: LiveStream,
        accounts: [Account, ...Account[]],
        chosen: Chosen,
    ) {
        this.accounts = accounts
        this.book = new AccountBook(traderspost, stream)
        const make = (options: Chosen & { key?: string }) =>
            new TradingChart({
                client: traderspost,
                stream,
                book: this.book,
                ...options,
            })
        this.#first = make(chosen)
        this.#active = this.#first
        this.alerts = new PriceAlerts(stream, {
            onReached: reached => this.signals.tell(alertSignal(reached)),
        })
        this.watchlist = new Watchlist(traderspost, stream, {
            start: FIRST_WATCHED,
        })
        new FillWatch(this.book, (order, quantity, account) =>
            this.signals.tell(fillSignal(order, quantity, account)),
        )
        this.desk = new Desk(
            stream,
            () => this.chart,
            this.book,
            price => this.#alertAt(price),
        )
        this.#connect(this.#first)
        this.grid = new ChartGrid({
            first: this.#first,
            make: options => {
                const chart = make(options)
                this.#connect(chart)

                return chart
            },
        })
        this.grid.onChange(() => {
            // The order form is always about the chart that is worked with.
            if (this.#active !== this.grid.active) {
                this.#active = this.grid.active
                this.#follow()
            }
        })
        this.desk.ticket.onChange(() => this.#drawTrades())
        this.alerts.onChange(() => this.#drawTrades())
        theme.onChange(() => {
            for (const chart of this.grid.all) {
                chart.setLight(theme.isLight)
            }
        })
        this.#follow()
    }

    /** The chart that is worked with: with several, the one that was clicked last. */
    get chart(): TradingChart {
        return this.#active
    }

    /** The person chose something else to look at. */
    choose(change: Partial<Chosen>): void {
        this.grid.choose(change)
        this.#follow()
    }

    /** The address of the page says something else now. */
    follow(chosen: Chosen): void {
        this.#first.choose(chosen)
        this.#follow()
    }

    /** Puts an indicator of the person on the chart, by the name of its file, as `?indicator=` in the address asks for. */
    show(indicator: string): void {
        const { tools } = this.#first
        if (!Object.hasOwn(indicators, indicator)) {
            return
        }
        // What was on the chart comes back first.
        const stop = tools.onChange(() => {
            if (tools.vela !== null) {
                stop()
                const isThere = tools.indicators.some(
                    ({ title }) => title === indicators[indicator]?.name,
                )
                if (!isThere) {
                    tools.add(`own.${indicator}`)
                }
            }
        })
    }

    #follow(): void {
        const { account } = this.chart.market
        // The address has the first chart, and the others are remembered with their places.
        writeLink(this.#first.market)
        this.watchlist.follow(account)
        this.alerts.follow(account)
        this.desk.ticket.follow()
    }

    #alertAt(price: number): void {
        const { market, quote } = this.chart
        if (quote.price !== null) {
            this.alerts.add(market.ticker, price, quote.price)
        }
    }

    get hasTrades(): boolean {
        return this.#first.overlay.isOn
    }

    showTrades(isOn: boolean): void {
        kept.keep(TRADES_HIDDEN, !isOn)
        for (const { overlay } of this.grid.all) {
            overlay.toggle(isOn)
        }
    }

    /** Whether the watchlist is beside the chart. */
    isWatching =
        matchMedia('(width > 800px)').matches &&
        kept.is(WATCHLIST_OPEN, matchMedia('(width > 1300px)').matches)

    showWatchlist(isOn = !this.isWatching): void {
        this.isWatching = isOn
        kept.keep(WATCHLIST_OPEN, isOn)
        this.desk.changed()
    }

    #drawTrades(): void {
        for (const { overlay } of this.grid.all) {
            overlay.draw()
        }
    }

    /** What is done with the trades on a chart. */
    #connect(chart: TradingChart): void {
        const { desk, alerts } = this
        const { overlay, quote, market } = chart
        const { ticket, trader } = desk
        const isActive = () => this.chart === chart
        overlay.connect({
            alerts: () => alerts.of(market.ticker),
            onAlertExit: id => alerts.remove(id),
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
            canAdd: () => quote.price !== null,
            onAdd: (price, at) => {
                overlay.untap()
                this.grid.activate(chart)
                setTimeout(() => desk.offerOrders(price, at))
            },
            draft: () => {
                const { drawn } = ticket
                const entry = drawn?.entry ?? quote.price

                return !isActive() || drawn === null || entry === null
                    ? null
                    : { ...drawn, entry }
            },
            setDraft: (name, price) => ticket.setPrice(name, price),
            askDraft: name => ticket.ask(name),
        })
        overlay.toggle(!kept.is(TRADES_HIDDEN))
        chart.setLight(theme.isLight)
        quote.onChange(() => {
            // The lines of a new order go by the price.
            if (ticket.isOpen && isActive()) {
                overlay.draw()
            }
        })
    }
}
