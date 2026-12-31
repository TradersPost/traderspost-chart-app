// What was added to the chart: the watchlist, alerts, several charts, the theme and the chart tools.
import { expect, type Page, test } from '@playwright/test'

async function open(page: Page): Promise<void> {
    await page.goto('/?symbol=BTC-USD&asset-class=crypto&timeframe=1')
    await page.getByRole('button', { name: 'Sign in to TradersPost' }).click()
    await page.getByRole('link', { name: 'Allow' }).click()
    await expect(page.locator('#status')).toHaveText('Live')
}

/** The sign-in belongs to its tab, so a reload keeps it. */
async function reload(page: Page): Promise<void> {
    await page.reload()
    // The market of a stock is closed at night.
    await expect(page.locator('#status')).toHaveText(/^(Live|Market closed)$/)
}

test('charts a symbol of the watchlist, and keeps the list', async ({
    page,
}) => {
    await open(page)
    const list = page.locator('#watchlist')
    if (!(await list.isVisible())) {
        await page.getByRole('button', { name: 'Watchlist' }).click()
    }
    await list.getByText('NVDA').click()
    await expect(page).toHaveTitle('NVDA chart | TradersPost')

    await list.getByRole('button', { name: 'Hide the watchlist' }).click()
    await expect(list).toBeHidden()
    await reload(page)
    await expect(list).toBeHidden()
})

test('tells when a price is reached', async ({ page }) => {
    await open(page)
    await expect(page.locator('#price')).toHaveText(/^[\d,.]+$/)
    await page.getByRole('button', { name: 'Alerts', exact: true }).click()
    const dialog = page.getByRole('dialog')
    await dialog.getByRole('textbox').fill('900000')
    await dialog.getByRole('button', { name: 'Set alert' }).click()
    await expect(dialog).toContainText('900,000')
    await page.keyboard.press('Escape')
    await reload(page)
    await page.getByRole('button', { name: 'Alerts', exact: true }).click()
    await expect(page.getByRole('dialog')).toContainText('900,000')
})

test('tells when an order fills', async ({ page }) => {
    await open(page)
    await page.getByRole('combobox', { name: 'Account', exact: true }).click()
    await page.getByRole('option', { name: 'TradersPost Paper' }).click()
    await page.getByRole('button', { name: 'Trade', exact: true }).click()
    const form = page.getByRole('form', { name: 'Order form' })
    await form.getByRole('textbox', { name: 'Quantity' }).fill('0.5')
    await form.getByRole('button', { name: /^Review/ }).click()
    await page.getByRole('dialog').getByRole('button', { name: /buy/i }).click()
    await expect(
        page.getByRole('status', { name: 'News of your orders and alerts' }),
    ).toContainText('BTC-USD')
})

test('the header and the order form go along with the chart that is clicked', async ({
    page,
}) => {
    await page.setViewportSize({ width: 1500, height: 900 })
    await open(page)
    await page
        .getByRole('radio', { name: 'Two side by side' })
        .check({ force: true })
    const charts = page.locator('.tp-grid > *')
    await expect(charts).toHaveCount(2)
    await charts.nth(1).click()
    await page.getByLabel('Symbol', { exact: true }).fill('eth')
    await page.getByRole('option', { name: 'ETH-USD' }).click()
    await expect(page).toHaveTitle('ETH-USD chart | TradersPost')
    await charts.nth(0).click()
    await expect(page).toHaveTitle('BTC-USD chart | TradersPost')
})

test('the light theme and an indicator are there again after a reload', async ({
    page,
}) => {
    await open(page)
    await page.getByRole('button', { name: 'Settings', exact: true }).click()
    await page.getByRole('radio', { name: 'Light' }).check({ force: true })
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: /^Indicators/ }).click()
    const dialog = page.getByRole('dialog')
    await dialog.getByRole('searchbox').fill('RSI')
    await dialog
        .getByRole('button', { name: /RSI|Relative/ })
        .first()
        .click()
    await page.keyboard.press('Escape')
    await reload(page)
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
    await page.getByRole('button', { name: /^Indicators/ }).click()
    await expect(
        page
            .getByRole('dialog')
            .getByRole('button', { name: /^Remove .*(RSI|Relative)/ }),
    ).toHaveCount(1)
})

test('In Play, of @traderspost/indicators, is in the list and is there again after a reload', async ({
    page,
}) => {
    await open(page)
    await page.getByRole('button', { name: /^Indicators/ }).click()
    const dialog = page.getByRole('dialog')
    await dialog.getByRole('searchbox').fill('In Play')
    await dialog
        .getByRole('button', { name: /In Play/ })
        .first()
        .click()
    await page.keyboard.press('Escape')
    await reload(page)
    await page.getByRole('button', { name: /^Indicators/ }).click()
    await expect(
        page
            .getByRole('dialog')
            .getByRole('button', { name: /^Remove In Play/ }),
    ).toHaveCount(1)
})
