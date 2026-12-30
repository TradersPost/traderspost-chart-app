// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { AccountMenu } from '../src/page/AccountMenu.tsx'
import type { Account } from '../src/traderspost/accounts.ts'
import { ACCOUNT } from './orders.ts'

const accountWith = (label: string, parts: Partial<Account> = {}): Account => ({
    ...ACCOUNT,
    key: label,
    label,
    ...parts,
})
const PAPER = accountWith('Alpaca Paper')
const FIRM = accountWith('Some Firm', {
    broker: 'Some Firm',
    brokerSlug: 'some-firm',
})
const LIVE = accountWith('Coinbase Live', {
    mode: 'live',
    brokerSlug: 'coinbase',
})
const onChoose = vi.fn()

beforeEach(() => {
    onChoose.mockClear()
    Element.prototype.scrollIntoView = () => {}
    render(
        <AccountMenu
            accounts={[PAPER, FIRM, LIVE]}
            chosen={PAPER}
            onChoose={onChoose}
        />,
    )
})
afterEach(cleanup)

const menu = () => screen.getByRole('combobox', { name: 'Account' })

test('shows the logo of each broker, or its first letter', async () => {
    expect(menu().querySelector('img')?.src).toContain('alpaca.svg')
    await userEvent.click(menu())

    const [live, paper, firm] = screen.getAllByRole('option')
    expect(live?.querySelector('img')?.src).toContain('coinbase.svg')
    expect(paper?.getAttribute('aria-selected')).toBe('true')
    expect(firm?.querySelector('img')).toBeNull()
    expect(firm?.textContent).toBe('SSome Firm')
})

test('is chosen from with the pointer', async () => {
    await userEvent.click(menu())
    await userEvent.click(screen.getByRole('option', { name: 'Coinbase Live' }))

    expect(onChoose).toHaveBeenCalledExactlyOnceWith(LIVE)
    expect(screen.queryByRole('listbox')).toBeNull()
})

test('is chosen from with the keyboard', async () => {
    await userEvent.tab()
    // Opens at the one that is chosen, with the live ones above it.
    await userEvent.keyboard('{ArrowDown}{ArrowUp}{Enter}')
    expect(onChoose).toHaveBeenLastCalledWith(LIVE)

    await userEvent.keyboard('{ArrowDown}s{Enter}')
    expect(onChoose).toHaveBeenLastCalledWith(FIRM)
})

test('closes without a choice', async () => {
    await userEvent.click(menu())
    await userEvent.keyboard('{ArrowDown}{Escape}')
    expect(screen.queryByRole('listbox')).toBeNull()
    expect(document.activeElement).toBe(menu())

    await userEvent.click(menu())
    await userEvent.click(document.body)
    expect(screen.queryByRole('listbox')).toBeNull()
    expect(onChoose).not.toHaveBeenCalled()
})
