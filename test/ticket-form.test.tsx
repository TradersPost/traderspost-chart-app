// @vitest-environment jsdom
import { act, cleanup, render, screen } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import {
    type Account,
    AccountBook,
    type Capabilities,
    type LiveStream,
} from '@traderspost/accounts'
import { Market, Quote, type TradingChart } from '@traderspost/chart'
import type { Trader } from '@traderspost/orders'
import type { BrokerCapabilities, TradersPostClient } from '@traderspost/sdk'
import { StrictMode } from 'react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { priceMenu } from '../src/desk/menus.ts'
import { TicketForm } from '../src/desk/TicketForm.tsx'
import { ChartTicket } from '../src/desk/ticket.ts'
import { ACCOUNT } from './orders.ts'

vi.mock('../src/traderspost/client.ts', () => ({ traderspost: {} }))

const FULL = {
    supportedOrderTypes: ['market', 'limit', 'trailing_stop'],
    timeInForces: ['day', 'gtc'],
    defaultTimeInForce: 'day',
    bracketOrdersEnabled: true,
    extendedHours: false,
    optionsSupport: true,
} as unknown as BrokerCapabilities
const order = vi.fn()

beforeEach(() => {
    order.mockClear()
    vi.stubGlobal('matchMedia', () => ({ matches: true }))
})
afterEach(cleanup)

/** The form for AAPL at 100, at a broker that can do this. */
async function open(
    can: Partial<BrokerCapabilities> = {},
    account: Account = ACCOUNT,
) {
    const market = new Market({
        account,
        ticker: { symbol: 'AAPL', assetClass: 'us_equity', about: 'Apple' },
        timeframe: '5',
        isExtended: false,
    })
    const quote = new Quote({} as TradersPostClient)
    const book = new AccountBook(
        {} as TradersPostClient,
        {
            trading: new Set(),
            quotes: () => () => {},
        } as unknown as LiveStream,
    )
    book.account = account
    const ticket = new ChartTicket({
        charted: () => ({ market, quote }) as TradingChart,
        book,
        trader: { order } as unknown as Trader,
        capabilities: {
            of: async () => ({ ...FULL, ...can }),
            known: () => ({ ...FULL, ...can }),
        } as unknown as Capabilities,
    })
    render(
        <StrictMode>
            <TicketForm
                ticket={ticket}
                book={book}
                quote={quote}
                onAllow={() => {}}
                onHide={() => {}}
            />
        </StrictMode>,
    )
    await act(async () => {
        quote.traded({ time: 0, open: 100, high: 100, low: 100, close: 100 })
        ticket.follow()
        ticket.toggle(true)
    })

    return { ticket, market }
}

const field = (name: string) =>
    screen.getByRole<HTMLInputElement>('textbox', { name })
const names = (role: string) =>
    screen.getAllByRole(role).map(({ textContent }) => textContent)

test('offers what the broker takes, and nothing else', async () => {
    await open({ supportedOrderTypes: ['market', 'stop'] })

    expect(names('option')).toEqual([
        'Market',
        'Stop',
        'Day',
        expect.any(String),
    ])
    expect(field('Take profit')).toBeTruthy()
    cleanup()

    await open({ bracketOrdersEnabled: false })
    expect(screen.queryByRole('textbox', { name: 'Take profit' })).toBeNull()
    expect(
        screen.queryByRole('textbox', { name: 'Or risk at most' }),
    ).toBeNull()
})

test('sends what is typed to the review', async () => {
    await open()
    await userEvent.selectOptions(
        screen.getByRole('combobox', { name: 'Order type' }),
        'limit',
    )
    await userEvent.type(field('Limit price'), '99.5')
    await userEvent.type(field('Quantity'), '10')
    await userEvent.click(screen.getByRole('radio', { name: 'Sell' }))
    await userEvent.click(
        screen.getByRole('button', { name: 'Review sell order' }),
    )

    expect(order).toHaveBeenCalledOnce()
    expect(order.mock.calls[0]?.[0]).toMatchObject({
        side: 'sell',
        orderType: 'limit',
        limitPrice: '99.5',
        quantity: '10',
    })
})

test('works out the quantity until the person types one', async () => {
    await open()
    await userEvent.type(field('Stop loss'), '98')
    await userEvent.type(field('Or risk at most'), '100')
    expect(field('Quantity').value).toBe('50')

    // Without the risk the size stays.
    await userEvent.clear(field('Or risk at most'))
    expect(field('Quantity').value).toBe('50')

    await userEvent.type(field('Or risk at most'), '10')
    expect(field('Quantity').value).toBe('5')
    await userEvent.type(field('Quantity'), '7')
    expect(field('Quantity').value).toBe('57')
    expect(field('Or risk at most').value).toBe('')
})

test('takes no prices of one symbol along to another', async () => {
    const { ticket, market } = await open()
    await userEvent.type(field('Quantity'), '10')
    await userEvent.type(field('Stop loss'), '98')
    await act(async () => {
        market.choose({
            ticker: { symbol: 'MSFT', assetClass: 'us_equity', about: '' },
        })
        ticket.follow()
    })

    expect(screen.getByRole('heading').textContent).toBe('MSFT')
    expect(field('Quantity').value).toBe('')
    expect(field('Stop loss').value).toBe('')
})

test('cannot be sent from an account that may not trade', async () => {
    await open({}, { ...ACCOUNT, mode: 'live', canTrade: false })

    expect(screen.getByText(/may not trade with real money/)).toBeTruthy()
    expect(
        screen.getByRole<HTMLButtonElement>('button', {
            name: 'Sign in again to allow it',
        }).disabled,
    ).toBe(false)
    expect(
        screen
            .getByRole('button', { name: 'Review buy order' })
            .closest('fieldset:disabled'),
    ).not.toBeNull()
})

test('the chart offers only orders that wait, also with an option in the form', async () => {
    const { ticket } = await open({
        supportedOrderTypes: ['market', 'limit', 'stop'],
    })
    const offered = () =>
        priceMenu(ticket, 110, { x: 0, y: 0 }, () => {})
            .actions.filter(({ side }) => side !== undefined)
            .map(({ side, label }) => `${side} ${label}`)
    const waiting = offered()
    expect(waiting).toHaveLength(2)

    await act(async () =>
        ticket.pick(
            { symbol: 'AAPL 270115C100', assetClass: 'option', about: '' },
            'buy',
            '2.45',
        ),
    )

    expect(ticket.price).toBeNull()
    expect(offered()).toEqual(waiting)
})

test('a field is focused each time it is asked for', async () => {
    const { ticket } = await open()
    for (const _ of ['once', 'again']) {
        await act(async () => ticket.ask('loss'))
        expect(document.activeElement).toBe(field('Stop loss'))
        await act(async () => field('Quantity').focus())
    }
})

test('the chart offers an alert at a price, also when nothing can be ordered', async () => {
    const { ticket } = await open({ supportedOrderTypes: ['market'] })
    const onAlert = vi.fn()
    const at = (price: number) =>
        priceMenu(ticket, price, { x: 0, y: 0 }, onAlert).actions
    const [alert] = at(110)
    expect(at(110)).toHaveLength(1)
    expect(alert?.label).toBe('Price alert')
    alert?.run()
    expect(onAlert).toHaveBeenCalledOnce()
    // There is nothing to wait for at the price of now.
    expect(at(100)).toHaveLength(0)
})
