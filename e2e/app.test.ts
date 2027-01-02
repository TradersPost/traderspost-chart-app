// The built app in a browser, against the mock: the ways through it that have to work.
import { readFileSync } from 'node:fs'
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
        await page
            .getByRole('checkbox', {
                name: 'Also allow trading with real money',
            })
            .check()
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

async function choose(page: Page, account: string): Promise<void> {
    await page.getByRole('combobox', { name: 'Account', exact: true }).click()
    await page.getByRole('option', { name: account }).click()
}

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
    await page.getByLabel('Symbol', { exact: true }).fill('eth')
    await page.getByRole('option', { name: 'ETH-USD' }).click()

    await expect(page).toHaveTitle('ETH-USD chart | TradersPost')
    await expect(page.locator('#status')).toHaveText('Live')
})

test('the demo starts with the chart that was open last, and a link with its own', async ({
    page,
}) => {
    await signIn(page)
    await page.getByLabel('Symbol', { exact: true }).fill('nvda')
    await page.getByRole('option', { name: /^NVDA/ }).first().click()
    await expect(page).toHaveTitle('NVDA chart | TradersPost')

    // The one that `npm run demo` names.
    const address = /Open (\S+)/.exec(
        readFileSync('mock/start.ts', 'utf8'),
    )?.[1]
    expect(address).toBe('http://127.0.0.1:8899')
    await page.goto('/')
    await expect(page).toHaveTitle('NVDA chart | TradersPost')
    await page.goto(CHART)
    await expect(page).toHaveTitle('BTC-USD chart | TradersPost')
})

test('buys, shows the position and closes it', async ({ page }) => {
    await signIn(page)
    await choose(page, 'TradersPost Paper')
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
    await choose(page, 'TradersPost Paper')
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

test('says what an order can lose and make, and cancels its exits', async ({
    page,
}) => {
    await signIn(page)
    await choose(page, 'TradersPost Paper')
    const form = page.getByRole('form', { name: 'Order form' })
    await page.getByRole('button', { name: 'Trade', exact: true }).click()
    await form.getByRole('textbox', { name: 'Quantity' }).fill('0.5')
    await form.getByRole('textbox', { name: 'Take profit' }).fill('1')
    await expect(form).toContainText(
        'The take profit has to be above the price of the order.',
    )

    await order(page, { 'Take profit': '900000', 'Stop loss': '1000' })
    const dialog = page.getByRole('dialog')
    await expect(dialog).toContainText(/Take profit900,000\.00\+[\d,.]+/)
    await expect(dialog).toContainText(/Stop loss1,000\.00−[\d,.]+/)
    await confirm(page, /buy/i)

    await page.getByRole('tab', { name: /Open orders/ }).click()
    const rows = page.getByRole('table').getByRole('row')
    await expect(rows.filter({ hasText: 'Take profit' })).toHaveCount(1)
    await expect(rows.filter({ hasText: 'Stop loss' })).toHaveCount(1)
    await page.getByRole('button', { name: 'Cancel all' }).click()
    await confirm(page, 'Cancel 2 orders')
    await expect(page.getByRole('status')).toContainText([
        'Cancel sent for 2 orders.',
    ])
    await expect(page.getByText('No open orders')).toBeVisible()
})

test('orders an option from its chain', async ({ page }) => {
    await signIn(page)
    await page.goto('/?symbol=AAPL&asset-class=us_equity&timeframe=15')
    await choose(page, 'TradersPost Paper')
    await page.getByRole('button', { name: 'Options' }).click()
    const chain = page.getByRole('dialog', { name: 'AAPL options' })
    // Eight weeks, and then months whose number depends on the day.
    await expect(chain.getByRole('radio').nth(7)).toBeAttached()
    await expect(
        chain.getByRole('row', { name: /^AAPL [\d.]+$/ }),
    ).toBeVisible()

    await chain.getByRole('radio').nth(1).check()
    // The strikes of the date before stay until those of this one are there.
    await expect(chain.locator('#chain-rows')).not.toHaveAttribute('inert')
    const ask = chain.getByTitle(/^Buy AAPL .* call$/).nth(5)
    await expect(ask).toHaveText(/^[\d.]+$/)
    const contract = await ask.getAttribute('title')
    await ask.click()

    await expect(chain).toBeHidden()
    const form = page.getByRole('form', { name: 'Order form' })
    await expect(form).toContainText(contract?.replace('Buy ', '') ?? '')
    await expect(form.getByRole('radio', { name: 'Buy' })).toBeChecked()

    const picked = page.getByRole('button', { name: /^Option: AAPL .* call$/ })
    await expect(picked).toBeHidden()
    await form.getByRole('button', { name: 'Hide the order form' }).click()
    await expect(picked).toHaveText(`Option: ${contract?.replace('Buy ', '')}`)
    await picked.click()
    await expect(form.getByRole('radio', { name: 'Buy' })).toBeChecked()
    await form.getByRole('button', { name: 'Back to AAPL' }).click()
    await form.getByRole('button', { name: 'Hide the order form' }).click()
    await expect(picked).toBeHidden()
})

test('trades live only when that was allowed', async ({ page }) => {
    await signIn(page)
    await choose(page, 'Coinbase Live')
    await page.getByRole('button', { name: 'Trade', exact: true }).click()
    await expect(
        page.getByRole('button', { name: 'Sign in again to allow it' }),
    ).toBeVisible()

    await signOut(page)
    await signIn(page, { isLive: true })
    await choose(page, 'Coinbase Live')
    await order(page, { 'Order type': 'Market', Quantity: '0.1' })
    await expect(page.getByRole('dialog')).toContainText(
        'This is a live account and uses real money.',
    )
    await confirm(page, 'Go back')
})

test('a symbol is picked on release, so that a finger can scroll the list', async ({
    page,
}) => {
    await signIn(page)
    const box = page.getByRole('combobox', {
        name: 'Symbol',
        exact: true,
    })
    await box.click()
    await page.getByRole('option', { name: /^ETH-USD/ }).hover()
    await page.mouse.down()
    await expect(page.getByRole('listbox', { name: 'Symbols' })).toBeVisible()
    await expect(box).toHaveValue('BTC-USD')
    await page.mouse.up()
    await expect(box).toHaveValue('ETH-USD')
})
