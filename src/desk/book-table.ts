import type { Order } from '@traderspost/sdk'
import { byId, el } from '../dom.ts'
import { amountText } from '../format.ts'
import type { Account, Instrument } from '../traderspost/accounts.ts'
import type { AccountBook, HeldPosition } from '../traderspost/book.ts'
import type { Capabilities } from '../traderspost/capabilities.ts'
import { hasCode, needsReconnect } from '../traderspost/errors.ts'
import { keyOfPosition, orderTime } from '../traderspost/orders.ts'
import { kept } from './kept.ts'
import type { Place } from './menus.ts'
import type { OrderEditor } from './order-editor.ts'
import type { PositionActions } from './position-actions.ts'
import {
    DURATION_NAMES,
    LINK_NOTES,
    orderText,
    positionText,
    priceOrNone,
    profitText,
    sideOf,
    sizeOf,
    statusOf,
    typeOf,
    waitsFor,
    wayOf,
    when,
    words,
} from './text.ts'
import type { Trader } from './trader.ts'

/** How far the price went from the average price, in the way of the position. */
function percentText(position: HeldPosition, price: number | null): string {
    const entry = Number(position.averageEntryPrice ?? 0)
    if (price === null || !(entry > 0)) {
        return ''
    }
    const percent =
        ((price - entry) / entry) * (position.side === 'short' ? -100 : 100)

    const text = Math.abs(percent).toFixed(2)

    return `${Number(text) === 0 ? '' : percent < 0 ? '−' : '+'}${text}%`
}

/** Why nothing is shown, and what to do about it. */
export function reasonOf(error: unknown, account: Account): string {
    if (needsReconnect(error)) {
        return `Reconnect ${account.broker} to see your positions and orders.`
    }
    if (hasCode(error, 'connection_account_disabled')) {
        return 'Enable this account in TradersPost to see your positions and orders.'
    }

    return 'Your positions and orders could not be loaded.'
}

interface Tab<T> {
    name: string
    /** The rest of its name, where there is room. */
    more?: string
    empty: string
    /** What will be here. */
    hint: string
    rows: () => T[]
    /** One that starts with # is of numbers. */
    heads: string[]
    cells: (row: T) => (Node | string)[]
    /** What a row says that is not of the row itself. */
    also?: (row: T) => string
    /** What can be done with all of them. */
    all?: [name: string, run: () => void]
}
type TabName = 'positions' | 'open' | 'past'

/** The tables under the chart. */
export class BookTable {
    tab: TabName = 'positions'
    book: AccountBook
    chart: (ticker: Instrument) => void
    capabilities: Capabilities
    // biome-ignore lint/suspicious/noExplicitAny: the rows of a tab only go into its own cells.
    tabs: Record<TabName, Tab<any>>
    drawn = ''
    /** The cells that follow the price, which change without the table being made again. */
    moving: (() => void)[] = []

    constructor(
        book: AccountBook,
        trader: Trader,
        chart: (ticker: Instrument) => void,
        {
            capabilities,
            editor,
            actions,
            onMore,
        }: {
            capabilities: Capabilities
            editor: OrderEditor
            actions: PositionActions
            onMore: (position: HeldPosition, at: Place) => void
        },
    ) {
        this.book = book
        this.chart = chart
        this.capabilities = capabilities
        const canTrade = () => book.account.canTrade
        this.tabs = {
            positions: {
                name: 'Positions',
                empty: 'No open positions',
                hint: 'What you buy or sell short is here, with its profit as the price moves.',
                rows: () =>
                    [...book.positions.values()].sort((a, b) =>
                        a.symbol.localeCompare(b.symbol),
                    ),
                heads: [
                    'Symbol',
                    'Side',
                    '#Quantity',
                    '#Average price',
                    '#Price',
                    '#Open profit',
                    '',
                ],
                cells: (position: HeldPosition) => [
                    this.symbolOf(position),
                    sideOf(position),
                    amountText(position.quantity),
                    priceOrNone(position.averageEntryPrice),
                    this.follows(position, 'price'),
                    this.follows(position, 'profit'),
                    el(
                        'span',
                        { className: 'row-actions' },
                        actions.of(position).length > 0
                            ? this.button(
                                  'More',
                                  positionText(position),
                                  event => {
                                      const { left, top } = (
                                          event.currentTarget as HTMLElement
                                      ).getBoundingClientRect()
                                      onMore(
                                          book.positions.get(
                                              keyOfPosition(position),
                                          ) ?? position,
                                          { x: left, y: top + 8 },
                                      )
                                  },
                              )
                            : null,
                        canTrade()
                            ? this.button('Close', positionText(position), () =>
                                  trader.close(position),
                              )
                            : null,
                    ),
                ],
                all: ['Close all', () => trader.closeAll()],
            },
            open: {
                name: 'Open',
                more: ' orders',
                empty: 'No open orders',
                hint: 'Orders that wait for their price are here and on the chart.',
                rows: () => book.working,
                also: (order: Order) => trader.nameOf(order),
                heads: [
                    'Symbol',
                    'Side',
                    'Type',
                    '#Quantity',
                    '#Price',
                    'Duration',
                    'Status',
                    '',
                ],
                cells: (order: Order) => [
                    this.symbolOf(order),
                    sideOf(order),
                    trader.nameOf(order),
                    Number(order.filledQuantity) > 0
                        ? `${amountText(order.filledQuantity)} of ${sizeOf(order)}`
                        : sizeOf(order),
                    waitsFor(order),
                    DURATION_NAMES[order.timeInForce] ??
                        words(order.timeInForce),
                    statusOf(order),
                    el(
                        'span',
                        { className: 'row-actions' },
                        capabilities.editable(book.account, order).length > 0
                            ? this.button('Edit', orderText(order), () =>
                                  editor.open(
                                      book.orders.get(order.id ?? '') ?? order,
                                  ),
                              )
                            : null,
                        canTrade()
                            ? this.button('Cancel', orderText(order), () =>
                                  trader.cancel(order),
                              )
                            : null,
                    ),
                ],
                all: ['Cancel all', () => trader.cancelAll()],
            },
            past: {
                name: 'Closed',
                more: ' orders',
                empty: 'No closed orders',
                hint: 'Orders that filled, were canceled or were refused are here.',
                rows: () => book.past,
                heads: [
                    'Symbol',
                    'Side',
                    'Type',
                    '#Quantity',
                    '#Average fill',
                    'Status',
                    'Time',
                ],
                cells: (order: Order) => [
                    this.symbolOf(order),
                    sideOf(order),
                    typeOf(order),
                    sizeOf(order),
                    priceOrNone(order.averageFillPrice),
                    el(
                        'span',
                        {},
                        statusOf(order),
                        order.rejectReason
                            ? el('span', {
                                  className: 'reason',
                                  textContent: order.rejectReason,
                                  title: order.rejectReason,
                              })
                            : null,
                    ),
                    when(orderTime(order)),
                ],
            },
        }
        byId('book-tabs').append(
            ...Object.entries(this.tabs).map(([key, { name, more = '' }]) =>
                el(
                    'button',
                    {
                        type: 'button',
                        role: 'tab',
                        id: `tab-${key}`,
                        data: { tab: key },
                        onclick: () => {
                            this.tab = key as TabName
                            document.body.classList.remove('book-folded')
                            kept.keep('book-folded', false)
                            this.draw()
                        },
                    },
                    name,
                    el('span', { className: 'wide', textContent: more }),
                    el('span', { className: 'count' }),
                ),
            ),
        )
        byId('book-all').addEventListener('click', () =>
            this.tabs[this.tab].all?.[1](),
        )
        byId('book-refresh').addEventListener('click', () => book.load())
        byId('book-fold').addEventListener('click', () => {
            kept.keep(
                'book-folded',
                document.body.classList.toggle('book-folded'),
            )
            this.draw()
        })
        document.body.classList.toggle('book-folded', kept.is('book-folded'))
        // Ticks come faster than anyone reads.
        let isDue = false
        book.onChange(() => {
            if (!isDue) {
                isDue = true
                setTimeout(() => {
                    isDue = false
                    this.draw()
                }, 50)
            }
        })
    }

    symbolOf({
        symbol,
        assetClass,
    }: {
        symbol: string
        assetClass: Instrument['assetClass']
    }): HTMLElement {
        return this.button(symbol, `Show the chart of ${symbol}`, () =>
            this.chart({ symbol, assetClass, about: '' }),
        )
    }

    button(
        text: string,
        about: string,
        onclick: (event: MouseEvent) => void,
    ): HTMLElement {
        const isMore = text === 'More'
        const node = el('button', {
            type: 'button',
            textContent: isMore ? '⋯' : text,
            title: isMore ? text : '',
            onclick,
        })
        node.setAttribute('aria-label', `${text}: ${about}`)
        node.dataset.focus = `${text} ${about}`

        return node
    }

    /** `position` is looked up again each time, as the stream puts a new one in its place. */
    follows(position: HeldPosition, kind: 'price' | 'profit'): HTMLElement {
        const cell = el('span')
        const key = keyOfPosition(position)
        this.moving.push(() => {
            const now = this.book.positions.get(key)
            if (now === undefined) {
                return
            }
            const profit = kind === 'profit' ? this.book.profitOf(now) : null
            cell.textContent =
                kind === 'profit'
                    ? profitText(profit)
                    : priceOrNone(this.book.priceOf(now))
            cell.dataset.way = wayOf(profit)
            if (kind === 'profit') {
                cell.append(
                    el('span', {
                        className: 'percent',
                        textContent: percentText(now, this.book.priceOf(now)),
                    }),
                )
            }
        })

        return cell
    }

    draw(): void {
        const { book } = this
        byId('book').hidden = !book.hasAccount
        const isFolded = document.body.classList.contains('book-folded')
        byId('book-fold').textContent = isFolded ? 'Show' : 'Hide'
        byId('book-fold').setAttribute('aria-expanded', String(!isFolded))
        const { rows, heads, cells, also, empty, hint, all } =
            this.tabs[this.tab]
        const found = rows()
        for (const [key, tab] of Object.entries(this.tabs)) {
            const node = byId(`tab-${key}`)
            node.setAttribute('aria-selected', String(key === this.tab))
            node.querySelector('.count')?.replaceChildren(
                book.read === 'ready' && key !== 'past'
                    ? String(tab.rows().length)
                    : '',
            )
        }
        byId('book-link').textContent = LINK_NOTES[book.link] ?? ''
        byId('book-refresh').hidden = book.link === 'live'
        byId('book-all').hidden =
            all === undefined || found.length === 0 || !book.account.canTrade
        byId('book-all').textContent = all?.[0] ?? ''

        const drawn = JSON.stringify([
            this.tab,
            book.read,
            book.account?.id,
            this.capabilities.version,
            also === undefined ? null : found.map(also),
            found.map(
                ({ unrealizedPl, currentPrice, marketValue, ...row }) => row,
            ),
        ])
        if (drawn !== this.drawn) {
            this.drawn = drawn
            this.moving = []
            const focused = (document.activeElement as HTMLElement | null)
                ?.dataset.focus
            byId('book-rows').replaceChildren(
                found.length === 0
                    ? book.read === 'ready'
                        ? el(
                              'div',
                              { className: 'none' },
                              el('strong', { textContent: empty }),
                              el('p', { textContent: hint }),
                          )
                        : el('p', {
                              className: 'none',
                              textContent:
                                  book.read === 'failed'
                                      ? reasonOf(book.error, book.account)
                                      : 'Loading',
                          })
                    : this.table(heads, found.map(cells)),
            )
            if (focused !== undefined) {
                byId('book-rows')
                    .querySelector<HTMLElement>(
                        `[data-focus="${CSS.escape(focused)}"]`,
                    )
                    ?.focus()
            }
        }
        for (const move of this.moving) {
            move()
        }
    }

    table(heads: string[], rows: (Node | string)[][]): HTMLElement {
        const classes = heads.map(
            head =>
                `${head.startsWith('#') ? 'number ' : ''}is-${head.replace('#', '').toLowerCase().replace(' ', '-') || 'actions'}`,
        )

        return el(
            'table',
            // On a phone the rows are cards, and a browser then no longer takes this for a table by itself.
            { role: 'table' },
            el(
                'thead',
                { role: 'rowgroup' },
                el(
                    'tr',
                    { role: 'row' },
                    ...heads.map((head, i) =>
                        el('th', {
                            scope: 'col',
                            role: 'columnheader',
                            className: classes[i] ?? '',
                            textContent: head.replace('#', ''),
                        }),
                    ),
                ),
            ),
            el(
                'tbody',
                { role: 'rowgroup' },
                ...rows.map(row =>
                    el(
                        'tr',
                        { role: 'row' },
                        ...row.map((cell, i) =>
                            el(
                                'td',
                                { role: 'cell', className: classes[i] ?? '' },
                                cell,
                            ),
                        ),
                    ),
                ),
            ),
        )
    }
}
