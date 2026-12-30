// The option chain of the charted stock or index: pick an expiration, then a price to buy or sell a contract at.
import type {
    OptionExpirations,
    OptionStrike,
    OptionStrikes,
    OptionType,
    OrderSide,
    Quote,
} from '@traderspost/sdk'
import { byId, el } from '../dom.ts'
import { amountText, priceText } from '../format.ts'
import { type Account, type Instrument, idOf } from '../traderspost/accounts.ts'
import { traderspost } from '../traderspost/client.ts'
import { messageOf } from '../traderspost/errors.ts'
import { expirationText, MODE_NAMES } from './text.ts'

/** Strikes nearest the price: the first look is one read of quotes, as the API quotes 25 symbols at once. */
const FEW = 12
const MANY = 36
const QUOTES_AT_ONCE = 25

const dayText = (date: string) =>
    new Intl.DateTimeFormat(undefined, {
        dateStyle: 'medium',
        timeZone: 'UTC',
    }).format(new Date(`${date}T00:00:00Z`))

const awayText = (days: number): string =>
    days === 0 ? 'Today' : days === 1 ? '1 day' : `${days} days`

/** A row of the table with its strike. */
interface StrikeRow {
    strike: number
    node: HTMLTableRowElement
}

/** The buttons with the prices of a contract. */
interface Cells {
    bid: HTMLButtonElement
    ask: HTMLButtonElement
}

interface ChainOptions {
    /** Streams quotes and gives how to stop. */
    quotesOf: (
        account: Account,
        symbols: string[],
        onQuote: (quote: Quote) => void,
    ) => () => void
    /** The price of the underlying. */
    priceNow: () => number | null
    onPick: (contract: Instrument, side: OrderSide, price: string) => void
}

export class OptionChain {
    account!: Account
    ticker!: Instrument
    dialog = byId<HTMLDialogElement>('chain')
    on: ChainOptions
    asked = 0
    stop = () => {}
    cells = new Map<string, Cells>()
    rows: StrikeRow[] = []
    /** Where the price of the underlying is among the strikes. */
    now = el('tr', { className: 'now' })
    date = ''

    constructor(on: ChainOptions) {
        this.on = on
        byId('chain-close').addEventListener('click', () => this.dialog.close())
        this.dialog.addEventListener(
            'click',
            ({ target, clientX, clientY }) => {
                const { left, right, top, bottom } =
                    this.dialog.getBoundingClientRect()
                const isInside =
                    clientX >= left &&
                    clientX <= right &&
                    clientY >= top &&
                    clientY <= bottom
                if (target === this.dialog && !isInside) {
                    this.dialog.close()
                }
            },
        )
        this.dialog.addEventListener('close', () => {
            this.asked++
            this.stop()
        })
        byId('chain-dates').addEventListener('change', event => {
            this.date = (event.target as HTMLInputElement).value
            this.load(FEW)
        })
        byId('chain-more').addEventListener('click', () => this.load(MANY))
    }

    async open(account: Account, ticker: Instrument): Promise<void> {
        this.account = account
        this.ticker = ticker
        const mine = ++this.asked
        byId('chain-title').textContent = `${ticker.symbol} options`
        byId('chain-account').textContent = account.label
        byId('chain-mode').textContent = MODE_NAMES[account.mode] ?? ''
        byId('chain-mode').dataset.mode = account.mode
        byId('chain-dates').replaceChildren()
        this.tell('Loading')
        this.dialog.showModal()
        this.tick()
        try {
            const { data } = await this.expirations()
            if (mine !== this.asked) {
                return
            }
            if (data.length === 0) {
                this.tell(`There are no options on ${ticker.symbol}.`)

                return
            }
            this.date = data[0]?.expirationDate ?? ''
            byId('chain-dates').replaceChildren(
                ...data.map(
                    ({ expirationDate: date, daysToExpiration: days }) =>
                        el(
                            'label',
                            {},
                            el('input', {
                                type: 'radio',
                                name: 'expiration',
                                value: date,
                                checked: date === this.date,
                            }),
                            el('b', {}, expirationText(date, days)),
                            el('span', {}, awayText(days)),
                        ),
                ),
            )
            await this.load(FEW)
        } catch (error) {
            if (mine === this.asked) {
                this.tell(messageOf(error))
            }
        }
    }

    expirations(): Promise<OptionExpirations> {
        return traderspost.options.listExpirations({
            id: idOf(this.account),
            symbol: this.ticker.symbol,
        })
    }

    strikes(
        optionType: OptionType,
        expirationDate: string,
        strikeCount: number,
    ): Promise<OptionStrikes> {
        return traderspost.options.listStrikes({
            id: idOf(this.account),
            symbol: this.ticker.symbol,
            expirationDate,
            optionType,
            strikeCount,
        })
    }

    tell(text: string): void {
        this.stop()
        this.stop = () => {}
        this.rows = []
        byId('chain-more').hidden = true
        byId('chain-rows').inert = false
        byId('chain-rows').replaceChildren(
            el('p', { className: 'none', textContent: text }),
        )
    }

    async load(count: number): Promise<void> {
        const mine = ++this.asked
        const { date } = this
        if (this.rows.length === 0) {
            this.tell('Loading')
        }
        // What is there stays until the next is, but nothing of it can be picked.
        byId('chain-rows').inert = true
        byId('chain-more').hidden = true
        try {
            const [calls, puts] = await Promise.all([
                this.strikes('call', date, count),
                this.strikes('put', date, count),
            ])
            if (mine !== this.asked) {
                return
            }
            this.stop()
            this.draw(calls.data, puts.data, date)
            byId('chain-more').hidden = count === MANY || !calls.truncated
            const symbols = [...this.cells.keys()]
            this.stop = this.on.quotesOf(this.account, symbols, quote =>
                this.quoted(quote),
            )
            await this.quote(symbols, mine)
        } catch (error) {
            if (mine === this.asked) {
                this.tell(messageOf(error))
            }
        }
    }

    /** The quotes now: the stream only tells of the next change. */
    async quote(symbols: string[], mine: number): Promise<void> {
        for (let i = 0; i < symbols.length; i += QUOTES_AT_ONCE) {
            try {
                const { data } = await traderspost.quotes.list({
                    id: idOf(this.account),
                    symbols: symbols.slice(i, i + QUOTES_AT_ONCE).join(),
                })
                if (mine !== this.asked) {
                    return
                }
                for (const quote of data) {
                    this.quoted(quote)
                }
            } catch (error) {
                // A contract can be picked without its price.
                console.error(error)

                return
            }
        }
    }

    quoted({ symbol, bid, ask }: Quote): void {
        const cells = this.cells.get(symbol)
        for (const [name, price] of [
            ['bid', bid],
            ['ask', ask],
        ] as const) {
            if (cells !== undefined && price !== null) {
                cells[name].textContent = priceText(price)
                cells[name].dataset.price = price
            }
        }
    }

    draw(calls: OptionStrike[], puts: OptionStrike[], date: string): void {
        this.cells.clear()
        const roots = new Set(calls.map(({ root }) => root))
        const keyOf = ({ root, price }: OptionStrike) => `${root} ${price}`
        const putOf = new Map(puts.map(put => [keyOf(put), put]))
        const row = (call: OptionStrike) => {
            const put = putOf.get(keyOf(call))
            const node = document.createElement('tr')
            const head = Object.assign(document.createElement('th'), {
                scope: 'row',
                textContent: `${amountText(call.price)}${roots.size > 1 ? ` ${call.root}` : ''}`,
            })
            node.append(
                ...this.sides(call, 'call', date),
                head,
                ...this.sides(put, 'put', date),
            )

            return { strike: Number(call.price), node }
        }
        const table = document.createElement('table')
        table.innerHTML =
            '<thead><tr><th scope="colgroup" colspan="2">Calls</th><th></th><th scope="colgroup" colspan="2">Puts</th></tr>' +
            '<tr><th scope="col">Bid</th><th scope="col">Ask</th><th scope="col">Strike</th><th scope="col">Bid</th><th scope="col">Ask</th></tr></thead><tbody></tbody>'
        const [body] = table.tBodies
        this.rows = calls.map(row)
        body?.append(...this.rows.map(({ node }) => node))
        byId('chain-rows').inert = false
        byId('chain-rows').replaceChildren(table)
        this.tick()
        this.center(table)
    }

    /** The price of the underlying, above and between the strikes, and what it puts in the money. */
    tick(): void {
        if (!this.dialog.open) {
            return
        }
        const price = this.on.priceNow()
        byId('chain-price').textContent = price === null ? '' : priceText(price)
        const [first] = this.rows
        if (price === null || first === undefined) {
            this.now.remove()

            return
        }
        for (const { strike, node } of this.rows) {
            node.dataset.money =
                strike < price ? 'call' : strike > price ? 'put' : ''
        }
        this.now.replaceChildren(
            el(
                'td',
                { colSpan: 5 },
                el('span', {}, `${this.ticker.symbol} ${priceText(price)}`),
            ),
        )
        const above = this.rows.find(({ strike }) => strike >= price)?.node
        if (above === undefined) {
            first.node.parentElement?.append(this.now)
        } else if (above.previousElementSibling !== this.now) {
            above.before(this.now)
        }
    }

    /** Scrolls to the strikes around the price, with a whole row at the top. */
    center(table: HTMLTableElement): void {
        const box = byId('chain-rows')
        const middle = this.now.isConnected
            ? this.now
            : this.rows[Math.floor(this.rows.length / 2)]?.node
        if (middle === undefined) {
            return
        }
        const headHeight = table.tHead?.offsetHeight ?? 0
        const half = (box.clientHeight - headHeight) / 2
        const top = this.rows.find(
            ({ node }) => middle.offsetTop - node.offsetTop <= half,
        )
        box.scrollTop = (top?.node.offsetTop ?? 0) - headHeight
    }

    /** The bid sells the contract and the ask buys it. */
    sides(
        contract: OptionStrike | undefined,
        type: OptionType,
        date: string,
    ): HTMLElement[] {
        const cells: Partial<Cells> = {}
        const symbol = contract?.symbol ?? null
        const nodes = (
            [
                ['bid', 'sell'],
                ['ask', 'buy'],
            ] as const
        ).map(([name, side]) => {
            const cell = document.createElement('td')
            cell.className = type
            if (contract === undefined || symbol === null) {
                return cell
            }
            const about = `${this.ticker.symbol} ${dayText(date)} ${amountText(contract.price)} ${type}`
            const button = Object.assign(document.createElement('button'), {
                type: 'button',
                className: side,
                textContent: '–',
                title: `${side === 'buy' ? 'Buy' : 'Sell'} ${about}`,
                onclick: () => {
                    this.dialog.close()
                    this.on.onPick(
                        {
                            symbol,
                            assetClass:
                                this.ticker.assetClass === 'index'
                                    ? 'index_options'
                                    : 'option',
                            about,
                        },
                        side,
                        button.dataset.price ?? '',
                    )
                },
            })
            cells[name] = button
            cell.append(button)

            return cell
        })
        if (symbol !== null) {
            this.cells.set(symbol, cells as Cells)
        }

        return nodes
    }
}
