// @vitest-environment jsdom
import './dialogs.ts'
import { cleanup, render, screen } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { StrictMode } from 'react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { ConfirmDialog } from '../src/desk/ConfirmDialog.tsx'
import { Confirmation, type Preview } from '../src/desk/confirmation.ts'
import { Notice } from '../src/desk/notice.ts'
import type { AccountBook } from '../src/traderspost/book.ts'
import { ACCOUNT, orderWith } from './orders.ts'

vi.mock('../src/traderspost/client.ts', () => ({ traderspost: {} }))

const PREVIEW: Preview = {
    head: orderWith({}),
    action: 'Send buy order',
    tone: 'buy',
}
const book = { link: 'live', load: vi.fn() }
let notice: Notice
let confirmation: Confirmation

beforeEach(() => {
    book.load.mockClear()
    notice = new Notice()
    confirmation = new Confirmation(book as unknown as AccountBook, notice)
    render(
        <StrictMode>
            <ConfirmDialog confirmation={confirmation} />
        </StrictMode>,
    )
})
afterEach(cleanup)

const ask = (
    send: () => Promise<string>,
    preview: Partial<Preview> = {},
    account = ACCOUNT,
) =>
    confirmation.ask(account, {
        title: 'Review your order',
        preview: async () => ({ ...PREVIEW, ...preview }),
        send,
    })

const sendButton = () => screen.findByRole('button', { name: 'Send buy order' })

test('sends once, however often the button is pressed', async () => {
    let finish = (_: string) => {}
    const send = vi.fn(
        () =>
            new Promise<string>(resolve => {
                finish = resolve
            }),
    )
    ask(send)
    await userEvent.dblClick(await sendButton())
    confirmation.send()

    expect(send).toHaveBeenCalledOnce()
    // The answer has to be waited for.
    expect(
        screen.getByRole<HTMLButtonElement>('button', { name: 'Go back' })
            .disabled,
    ).toBe(true)
    confirmation.close()
    expect(confirmation.asked).not.toBeNull()

    finish('Order sent.')
    await vi.waitFor(() => expect(notice.text).toBe('Order sent.'))
    expect(screen.queryByRole('dialog')).toBeNull()
})

test('sends nothing when the person goes back', async () => {
    const send = vi.fn()
    ask(send)
    await sendButton()
    await userEvent.click(screen.getByRole('button', { name: 'Go back' }))

    expect(screen.queryByRole('dialog')).toBeNull()
    await confirmation.send()
    expect(send).not.toHaveBeenCalled()
})

test('cannot be sent when the broker would not take it', async () => {
    ask(vi.fn(), { blocked: ['The market is closed.'] })

    expect((await screen.findByRole('alert')).textContent).toContain(
        'The market is closed.',
    )
    await vi.waitFor(() =>
        expect(screen.getByRole('button', { name: 'Close' })).toBeTruthy(),
    )
    expect(screen.queryByRole('button', { name: 'Send buy order' })).toBeNull()
})

test('cannot be sent again after no answer came', async () => {
    const send = vi.fn(async () => {
        throw new TypeError('Failed to fetch')
    })
    ask(send)
    await userEvent.click(await sendButton())

    expect((await screen.findByRole('alert')).textContent).toMatch(
        /not clear if this went through/,
    )
    expect(screen.queryByRole('button', { name: 'Send buy order' })).toBeNull()
    expect(book.load).toHaveBeenCalled()
})

test('says that a live account uses real money', async () => {
    ask(vi.fn(), {}, { ...ACCOUNT, mode: 'live' })
    await sendButton()

    expect(screen.getByRole('dialog').textContent).toContain('uses real money')
})
