// The details of an order and of a symbol.
import { expect, test } from '@playwright/test'

test('shows all of an order and follows it, and what the symbol is', async ({
    page,
}) => {
    await page.goto('/?symbol=BTC-USD&asset-class=crypto&timeframe=1')
    await page.getByRole('button', { name: 'Sign in to TradersPost' }).click()
    await page.getByRole('link', { name: 'Allow' }).click()
    await expect(page.locator('#status')).toHaveText('Live')
    await page.getByRole('combobox', { name: 'Account' }).click()
    await page.getByRole('option', { name: 'TradersPost Paper' }).click()
    await page.getByRole('button', { name: 'Trade', exact: true }).click()
    const form = page.getByRole('form', { name: 'Order form' })
    await form
        .getByRole('combobox', { name: 'Order type' })
        .selectOption({ label: 'Limit' })
    await form.getByRole('textbox', { name: 'Quantity' }).fill('1')
    await form.getByRole('textbox', { name: 'Limit price' }).fill('1000')
    await form.getByRole('button', { name: /^Review/ }).click()
    await page.getByRole('dialog').getByRole('button', { name: /buy/i }).click()

    await page.getByRole('tab', { name: /Open orders/ }).click()
    await page.locator('#book-rows').getByText('Limit', { exact: true }).click()
    const order = page.getByRole('dialog', { name: 'Limit order' })
    await expect(order).toContainText('Limit price1,000.00')
    await expect(order).toContainText('Working')
    await order.getByRole('button', { name: 'Cancel order' }).click()
    await page
        .getByRole('dialog', { name: /^Cancel/ })
        .getByRole('button', { name: 'Cancel order' })
        .click()
    await expect(order).toContainText('Canceled')

    await order.getByRole('button', { name: 'About BTC-USD' }).click()
    const symbol = page.getByRole('dialog', { name: 'BTC-USD' })
    await expect(symbol).toContainText('Bitcoin · Crypto')
    await expect(symbol).toContainText('Ask')
    await expect(symbol).toContainText('Year')
    await page.keyboard.press('Escape')
    await expect(symbol).toBeHidden()
})
