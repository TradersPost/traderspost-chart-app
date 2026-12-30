// The page of a customer who is signed in: it puts the chart, the account's orders and positions, and the order form together.
import type { Scope } from '@traderspost/sdk'
import { chooseFeed } from './chart/feed.ts'
import { readLink, writeLink } from './chart/link.ts'
import { market, TIMEFRAMES } from './chart/market.ts'
import { Quote } from './chart/quote.ts'
import { ChartView } from './chart/view.ts'
import { OptionChain } from './desk/chain.ts'
import { type Desk, openDesk } from './desk/desk.ts'
import { PositionMenu, PriceMenu } from './desk/menus.ts'
import { byId, el } from './dom.ts'
import { symbolPicker } from './symbols/picker.ts'
import { CLASS_NAMES } from './symbols/search.ts'
import {
    type Account,
    accountsOf,
    type Instrument,
} from './traderspost/accounts.ts'
import { AccountBook } from './traderspost/book.ts'
import { LiveStream } from './traderspost/live.ts'
import { followQuotes } from './traderspost/quotes.ts'
import { TradeOverlay } from './trades/overlay.ts'
import { minMoveOf, pointValueNow } from './trades/steps.ts'

/** Whether the user hid the trades on the chart, kept in this browser. */
const TRADES_HIDDEN = 'chart-trades-hidden'

export async function start(scopes: Scope[]): Promise<void> {
    const stream = new LiveStream()
    await stream.open()
    const accounts = await accountsOf(stream, scopes)
    offerTimeframes()
    offerAccounts(accounts)
    await readLink(accounts)
    chooseFeed()

    const book = new AccountBook(stream)
    const quote = new Quote(() => ticked())
    const chain = new OptionChain({
        quotesOf: (account, symbols, onQuote) =>
            stream.quotes(account.id, symbols, onQuote),
        priceNow: () => quote.price,
        onPick: (contract, side, price) =>
            desk.ticket.pick(contract, side, price),
    })
    const desk: Desk = openDesk(book, {
        chart: ticker => chartTicker(ticker),
        openChain: (account, ticker) => chain.open(account, ticker),
        onDraft: () => overlay.draw(),
        minMove: order => minMoveOf(book, order),
        onMore: (position, at) => positionMenu.open(position, at),
        priceNow: () => quote.price,
        pointValue: pointValueNow,
    })
    /** The price of the charted symbol moved. */
    const ticked = () => {
        desk.ticket.tick()
        chain.tick()
    }
    const priceMenu = new PriceMenu(desk.ticket)
    const positionMenu = new PositionMenu(desk.actionsOf)
    const overlay: TradeOverlay = new TradeOverlay(book, {
        canEdit: desk.canEdit,
        minMove: order => minMoveOf(book, order),
        onEdit: (order, change) =>
            change === null
                ? desk.edit(order)
                : desk.modify(order, change, () => overlay.putBack()),
        onExit: desk.exit,
        hasMore: position => desk.actionsOf(position).length > 0,
        // Not within the click itself, as below.
        onMore: (position, at) =>
            setTimeout(() => positionMenu.open(position, at)),
        draft: () => {
            const draft = desk.ticket.draft()
            const entry = draft?.entry ?? quote.price

            return draft === null || entry === null ? null : { ...draft, entry }
        },
        setDraft: (name, price) => desk.ticket.setPrice(name, price),
        askDraft: name => desk.ticket.elements[name].focus(),
        pointValue: pointValueNow,
        canAdd: () => desk.ticket.startable().length > 0,
        onAdd: (price, at) => {
            overlay.untap()
            // Not within the click itself, which would count as one outside the menu and close it.
            setTimeout(() => priceMenu.open(price, quote.price, at))
        },
    })
    const view = new ChartView(stream, quote, {
        onCreated: chart => overlay.addTo(chart),
        // A price of the symbol before means nothing here.
        onSwitch: () => overlay.untap(),
        onBar: bar => {
            ticked()
            if (!stream.quoting.has(book.account.id ?? '')) {
                book.priced(book.ticker.symbol, bar.close)
            }
        },
        redraw: () => show(),
    })
    followQuotes(stream, book)

    /** Shows what is in `market`. */
    const show = () => {
        const { account, ticker } = market
        drawHeader()
        writeLink()
        book.follow(account, ticker)
        desk.ticket.follow(account, ticker)
        view.show()
    }
    const chartTicker = (ticker: Instrument) => {
        market.ticker = ticker
        chooseFeed()
        show()
    }
    const showTrades = byId<HTMLInputElement>('show-trades')
    showTrades.checked = localStorage.getItem(TRADES_HIDDEN) !== 'yes'
    overlay.toggle(showTrades.checked)
    show()

    symbolPicker(chartTicker)
    showTrades.addEventListener('change', () => {
        localStorage.setItem(TRADES_HIDDEN, showTrades.checked ? 'no' : 'yes')
        overlay.toggle(showTrades.checked)
    })
    byId('timeframes').addEventListener('change', event => {
        market.timeframe = (event.target as HTMLInputElement).value
        show()
    })
    byId('extended').addEventListener('change', event => {
        market.isExtended = (event.target as HTMLInputElement).checked
        show()
    })
    byId('account').addEventListener('change', event => {
        const { value } = event.target as HTMLSelectElement
        market.account =
            accounts.find(({ key }) => key === value) ?? market.account
        chooseFeed()
        show()
    })
    byId('retry').addEventListener('click', () => view.retry())
    byId('feed-retry').addEventListener('click', () => view.retry())
}

function offerTimeframes(): void {
    byId('timeframes').append(
        ...Object.entries(TIMEFRAMES).map(([value, label]) =>
            el(
                'label',
                {},
                el('input', { type: 'radio', name: 'timeframe', value }),
                label,
            ),
        ),
    )
}

function offerAccounts(accounts: [Account, ...Account[]]): void {
    for (const [mode, title] of [
        ['live', 'Live accounts'],
        ['paper', 'Paper accounts'],
    ] as const) {
        const options = accounts
            .filter(account => account.mode === mode)
            .map(({ key, label }) => new Option(label, key))
        if (options.length > 0) {
            byId('account').append(el('optgroup', { label: title }, ...options))
        }
    }
    byId('account-picker').hidden = accounts[0].id === undefined
}

/** The symbol, the account and where the market data is from. */
function drawHeader(): void {
    const { account, feed, ticker, timeframe, isExtended, isAway, reason } =
        market
    document.title = `${ticker.symbol} chart | TradersPost`
    byId<HTMLSelectElement>('account').value = account.key
    byId<HTMLInputElement>('symbol').value = ticker.symbol
    byId('name').textContent = [ticker.about, CLASS_NAMES[ticker.assetClass]]
        .filter(Boolean)
        .join(' · ')
    byId('feed').textContent = feed.label
    byId('feed-retry').hidden = !isAway
    byId('feed-retry').textContent = `Try ${account.broker} again`
    byId('feed-retry').title = reason
    for (const input of byId('timeframes').querySelectorAll('input')) {
        input.checked = input.value === timeframe
    }
    byId<HTMLInputElement>('extended').checked = isExtended
    byId('hours').hidden = ticker.assetClass !== 'us_equity'
    byId('trades').hidden = account.id === undefined
}
