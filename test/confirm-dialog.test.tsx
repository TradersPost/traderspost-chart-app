// @vitest-environment jsdom
import './dialogs.ts'
import { cleanup, render, screen } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import type { AccountBook } from '@traderspost/accounts'
import { Trader } from '@traderspost/orders'
import type { TradersPostClient } from '@traderspost/sdk'
import { StrictMode } from 'react'
import { afterEach, expect, test, vi } from 'vitest'
import { ConfirmDialog } from '../src/desk/ConfirmDialog.tsx'
import { ACCOUNT, orderWith } from './orders.ts'

const create = vi.fn()
const onSent = vi.fn()

afterEach(() => {
    cleanup()
    vi.clearAllMocks()
})

/** Asks for an order that the broker would take, unless it says otherwise. */
function ask(blockedBy: string[] = [], account = ACCOUNT): Trader {
    const client = {
        orders: {
            previewCreate: async () => ({
                order: orderWith({}),
                estimated: null,
                warnings: [],
                blockedBy,
            }),
            create,
        },
    }
    const book = { account, link: 'live', load: vi.fn(), sent: vi.fn() }
    const trader = new Trader(
        client as unknown as TradersPostClient,
        book as unknown as AccountBook,
        { onSent },
    )
    render(
        <StrictMode>
            <ConfirmDialog confirmation={trader.confirmation} />
        </StrictMode>,
    )
    trader.order({ symbol: 'AAPL', side: 'buy', orderType: 'limit' })

    return trader
}

const sendButton = () => screen.findByRole('button', { name: 'Send buy order' })

test('sends once, however often the button is pressed', async () => {
    let finish = (_: unknown) => {}
    create.mockReturnValue(
        new Promise(resolve => {
            finish = resolve
        }),
    )
    ask()
    await userEvent.dblClick(await sendButton())

    expect(create).toHaveBeenCalledOnce()
    // The answer has to be waited for.
    expect(
        screen.getByRole<HTMLButtonElement>('button', { name: 'Go back' })
            .disabled,
    ).toBe(true)

    finish({ order: orderWith({}), warnings: [] })
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(onSent).toHaveBeenCalledOnce()
})

test('sends nothing when the person goes back', async () => {
    ask()
    await sendButton()
    await userEvent.click(screen.getByRole('button', { name: 'Go back' }))

    expect(screen.queryByRole('dialog')).toBeNull()
    expect(create).not.toHaveBeenCalled()
})

test('has no button to send what the broker would not take', async () => {
    ask(['The market is closed.'])

    expect(await screen.findByText('The market is closed.')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Close' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Send buy order' })).toBeNull()
})

test('has no button to send it again after no answer came', async () => {
    create.mockRejectedValue(new TypeError('Failed to fetch'))
    ask()
    await userEvent.click(await sendButton())

    expect(
        await screen.findByText(/not clear if this went through/),
    ).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Send buy order' })).toBeNull()
})

test('says that a live account uses real money', async () => {
    ask([], { ...ACCOUNT, mode: 'live' })
    await sendButton()

    expect(screen.getByRole('dialog').textContent).toContain('uses real money')
})
