// The built app in a browser, against the mock: the ways through it that have to work.
import { test as base, expect, type Page } from '@playwright/test'

const CHART = '/?symbol=BTC-USD&asset-class=crypto&timeframe=1'

/** Fails a test when the page logs an error, as one the security policy stops. */
const test = base.extend<{ noErrors: undefined }>({
    noErrors: [
        async ({ page }, use) => {
            const errors: string[] = []
            page.on('pageerror', error => errors.push(error.message))
            page.on('console', message => {
                if (message.type() === 'error') {
                    errors.push(message.text())
                }
            })
            await use(undefined)
            expect(errors).toEqual([])
        },
        { auto: true },
    ],
})

async function signIn(page: Page, { isLive = false } = {}): Promise<void> {
    await page.goto(CHART)
    if (isLive) {
        await page.getByLabel('Also allow trading with real money').check()
    }
    await page.getByRole('button', { name: 'Sign in to TradersPost' }).click()
    await page.getByRole('link', { name: 'Allow' }).click()
    await expect(page.locator('#status')).toHaveText('Live')
}

/** Signs out, and waits until the page that is loaded after it is there. */
async function signOut(page: Page): Promise<void> {
    await page.getByRole('button', { name: 'Sign out' }).click()
    await expect(
        page.getByRole('button', { name: 'Sign in to TradersPost' }),
    ).toBeVisible()
}

const choose = (page: Page, account: string) =>
    page.getByLabel('Account', { exact: true }).selectOption({ label: account })

/** Opens the order form and fills it in. */
async function order(page: Page, fields: Record<string, string>) {
    const form = page.getByRole('form', { name: 'Order form' })
    if (!(await form.isVisible())) {
        await page.getByRole('button', { name: 'Trade', exact: true }).click()
    }
    for (const [label, value] of Object.entries(fields)) {
        const name = { name: label, exact: true }
        await (label === 'Order type'
            ? form.getByRole('combobox', name).selectOption({ label: value })
            : form.getByRole('textbox', name).fill(value))
    }
    await form.getByRole('button', { name: /^Review/ }).click()
}

const confirm = (page: Page, action: string | RegExp) =>
    page.getByRole('dialog').getByRole('button', { name: action }).click()

test('signs in, comes back to the linked chart and signs out', async ({
    page,
}) => {
    await signIn(page)

    await expect(page).toHaveTitle('BTC-USD chart | TradersPost')
    await expect(page.locator('#price')).toHaveText(/^[\d,.]+$/)
    expect(page.url()).not.toContain('code=')

    await signOut(page)
})

test('says so when access is refused', async ({ page }) => {
    await page.goto('/')
    await page.getByRole('button', { name: 'Sign in to TradersPost' }).click()
    await page.getByRole('link', { name: 'Refuse' }).click()

    await expect(page.getByRole('alert')).toHaveText(
        'You did not allow access, so nothing was connected.',
    )
})

test('charts the symbol that is searched', async ({ page }) => {
    await signIn(page)
    await page.getByLabel('Symbol').fill('eth')
    await page.getByRole('option', { name: 'ETH-USD' }).click()

    await expect(page).toHaveTitle('ETH-USD chart | TradersPost')
    await expect(page.locator('#status')).toHaveText('Live')
})

test('buys, shows the position and closes it', async ({ page }) => {
    await signIn(page)
    await choose(page, 'Mock Broker Paper')
    await order(page, { 'Order type': 'Market', Quantity: '0.5' })
    await confirm(page, /buy/i)
    const position = page.locator('#book-rows tr', { hasText: 'BTC-USD' })
    await expect(position).toContainText('0.5')

    await position.getByRole('button', { name: /^Close/ }).click()
    await confirm(page, 'Close position')
    await expect(position).toHaveCount(0)
})

test('sends nothing without a yes, and cancels what waits', async ({
    page,
}) => {
    await signIn(page)
    await choose(page, 'Mock Broker Paper')
    const limit = {
        'Order type': 'Limit',
        Quantity: '1',
        'Limit price': '1000',
    }
    await order(page, limit)
    await confirm(page, 'Go back')
    await page.getByRole('tab', { name: /Open orders/ }).click()
    const waiting = page.locator('#book-rows tr', { hasText: 'BTC-USD' })
    await expect(waiting).toHaveCount(0)

    await order(page, limit)
    await confirm(page, /buy/i)
    await expect(waiting).toHaveCount(1)
    await waiting.getByRole('button', { name: /^Cancel/ }).click()
    await confirm(page, 'Cancel order')
    await expect(waiting).toHaveCount(0)
})

test('trades live only when that was allowed', async ({ page }) => {
    await signIn(page)
    await choose(page, 'Mock Broker Live')
    await page.getByRole('button', { name: 'Trade', exact: true }).click()
    await expect(
        page.getByRole('button', { name: 'Sign in again to allow it' }),
    ).toBeVisible()

    await signOut(page)
    await signIn(page, { isLive: true })
    await choose(page, 'Mock Broker Live')
    await order(page, { 'Order type': 'Market', Quantity: '0.1' })
    await expect(page.getByRole('dialog')).toContainText(
        'This is a live account and uses real money.',
    )
    await confirm(page, 'Go back')
})
