import type { Order } from '@traderspost/sdk'
import { byId, el } from '../dom.ts'
import { amountText, priceText } from '../format.ts'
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
    trailText,
    typeOf,
    wayOf,
    when,
    words,
} from './text.ts'
import type { Trader } from './trader.ts'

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
    rows: () => T[]
    /** One that starts with # is of numbers. */
    heads: string[]
    cells: (row: T) => (Node | string)[]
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
                rows: () => book.working,
                heads: [
                    'Symbol',
                    'Side',
                    'Type',
                    '#Filled',
                    '#Stop',
                    '#Limit',
                    'Duration',
                    'Status',
                    '',
                ],
                cells: (order: Order) => [
                    this.symbolOf(order),
                    sideOf(order),
                    typeOf(order),
                    `${amountText(order.filledQuantity)} of ${sizeOf(order)}`,
                    order.stopPrice === null
                        ? (trailText(order) ?? '–')
                        : priceText(order.stopPrice),
                    priceOrNone(order.limitPrice),
                    DURATION_NAMES[order.timeInForce] ??
                        words(order.timeInForce),
                    words(order.status),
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
                        words(order.status),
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
        const node = el('button', {
            type: 'button',
            className: 'link',
            textContent: text,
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
        })

        return cell
    }

    draw(): void {
        const { book } = this
        byId('book').hidden = !book.hasAccount
        const isFolded = document.body.classList.contains('book-folded')
        byId('book-fold').textContent = isFolded ? 'Show' : 'Hide'
        byId('book-fold').setAttribute('aria-expanded', String(!isFolded))
        const { rows, heads, cells, empty, all } = this.tabs[this.tab]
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
                    ? el('p', {
                          className: 'none',
                          textContent:
                              book.read === 'failed'
                                  ? reasonOf(book.error, book.account)
                                  : book.read === 'loading'
                                    ? 'Loading'
                                    : empty,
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
        const isNumber = heads.map(head => head.startsWith('#'))

        return el(
            'table',
            {},
            el(
                'thead',
                {},
                el(
                    'tr',
                    {},
                    ...heads.map((head, i) =>
                        el('th', {
                            scope: 'col',
                            className: isNumber[i] === true ? 'number' : '',
                            textContent: head.replace('#', ''),
                        }),
                    ),
                ),
            ),
            el(
                'tbody',
                {},
                ...rows.map(row =>
                    el(
                        'tr',
                        {},
                        ...row.map((cell, i) =>
                            el(
                                'td',
                                {
                                    className:
                                        isNumber[i] === true ? 'number' : '',
                                },
                                cell,
                            ),
                        ),
                    ),
                ),
            ),
        )
    }
}
