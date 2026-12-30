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

/** Strikes nearest the price: the first look is one read of quotes, as the API quotes 25 symbols at once. */
const FEW = 12
const MANY = 36
const QUOTES_AT_ONCE = 25

const dayText = (date: string) =>
    new Intl.DateTimeFormat(undefined, {
        dateStyle: 'medium',
        timeZone: 'UTC',
    }).format(new Date(`${date}T00:00:00Z`))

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
        byId('chain-date').addEventListener('change', () => this.load(FEW))
        byId('chain-more').addEventListener('click', () => this.load(MANY))
    }

    async open(account: Account, ticker: Instrument): Promise<void> {
        this.account = account
        this.ticker = ticker
        const mine = ++this.asked
        byId('chain-title').textContent = `${ticker.symbol} options`
        byId('chain-account').textContent = account.label
        byId('chain-date').replaceChildren()
        this.tell('Loading')
        this.dialog.showModal()
        try {
            const { data } = await this.expirations()
            if (mine !== this.asked) {
                return
            }
            if (data.length === 0) {
                this.tell(`There are no options on ${ticker.symbol}.`)

                return
            }
            byId('chain-date').replaceChildren(
                ...data.map(
                    ({ expirationDate: date, daysToExpiration: days }) =>
                        new Option(
                            `${dayText(date)} (${days === 1 ? '1 day' : `${days} days`})`,
                            date,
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
        byId('chain-more').hidden = true
        byId('chain-rows').replaceChildren(
            el('p', { className: 'none', textContent: text }),
        )
    }

    async load(count: number): Promise<void> {
        const mine = ++this.asked
        const date = byId<HTMLSelectElement>('chain-date').value
        this.tell('Loading')
        try {
            const [calls, puts] = await Promise.all([
                this.strikes('call', date, count),
                this.strikes('put', date, count),
            ])
            if (mine !== this.asked) {
                return
            }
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
        const now = this.on.priceNow()
        const row = (call: OptionStrike) => {
            const put = putOf.get(keyOf(call))
            const strike = Number(call.price)
            const node = document.createElement('tr')
            const head = Object.assign(document.createElement('th'), {
                scope: 'row',
                textContent: `${amountText(call.price)}${roots.size > 1 ? ` ${call.root}` : ''}`,
            })
            node.append(
                ...this.sides(call, 'call', date, now !== null && strike < now),
                head,
                ...this.sides(put, 'put', date, now !== null && strike > now),
            )

            return node
        }
        const table = document.createElement('table')
        table.innerHTML =
            '<thead><tr><th scope="colgroup" colspan="2">Calls</th><th></th><th scope="colgroup" colspan="2">Puts</th></tr>' +
            '<tr><th scope="col">Bid</th><th scope="col">Ask</th><th scope="col">Strike</th><th scope="col">Bid</th><th scope="col">Ask</th></tr></thead><tbody></tbody>'
        const [body] = table.tBodies
        body?.append(...calls.map(row))
        byId('chain-rows').replaceChildren(table)
        body?.rows[Math.floor(calls.length / 2)]?.scrollIntoView({
            block: 'center',
        })
    }

    /** The bid sells the contract and the ask buys it. */
    sides(
        contract: OptionStrike | undefined,
        type: OptionType,
        date: string,
        isInTheMoney: boolean,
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
            cell.classList.toggle('in-the-money', isInTheMoney)
            if (contract === undefined || symbol === null) {
                return cell
            }
            const about = `${this.ticker.symbol} ${dayText(date)} ${amountText(contract.price)} ${type}`
            const button = Object.assign(document.createElement('button'), {
                type: 'button',
                className: 'link',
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
