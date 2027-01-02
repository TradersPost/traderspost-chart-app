// What waits for the API is as large before the answer as after it, so that nothing moves under the pointer.
import { expect, type Locator, type Page, test } from '@playwright/test'

/** Holds every answer of the API back until the function it gives is called. */
async function hold(page: Page): Promise<() => void> {
    let release = () => {}
    const released = new Promise<void>(resolve => {
        release = resolve
    })
    await page.route('**/v1/**', async route => {
        await released
        await route.fallback()
    })

    return release
}

async function expectSteady(
    page: Page,
    dialog: Locator,
    open: () => Promise<void>,
    done: Locator,
): Promise<void> {
    const release = await hold(page)
    await open()
    await expect(dialog.locator('[data-pending]').first()).toBeVisible()
    // It grows to its size when it opens, which is no answer that moves it.
    await dialog.evaluate(node =>
        Promise.all(node.getAnimations().map(({ finished }) => finished)),
    )
    const before = await dialog.boundingBox()
    release()
    await expect(done).toBeVisible()
    await expect(dialog.locator('[data-pending]')).toHaveCount(0)

    expect(await dialog.boundingBox()).toEqual(before)
}

for (const [device, width, height] of [
    ['a desktop', 1440, 900],
    ['a phone', 393, 800],
] as const) {
    test(`nothing moves when the answers come on ${device}`, async ({
        page,
    }) => {
        await page.setViewportSize({ width, height })
        await page.goto('/?symbol=AAPL&asset-class=us_equity&timeframe=5')
        await page
            .getByRole('button', { name: 'Sign in to TradersPost' })
            .click()
        await page.getByRole('link', { name: 'Allow' }).click()
        await expect(page.locator('#status')).toBeVisible()
        await page.getByRole('combobox', { name: 'Account' }).click()
        await page.getByRole('option', { name: 'Alpaca Paper' }).click()
        await expect(page.locator('#price')).toBeVisible()

        const symbol = page.getByRole('dialog', { name: 'AAPL', exact: true })
        await expectSteady(
            page,
            symbol,
            () =>
                page
                    .getByRole('button', { name: 'Details: AAPL' })
                    .first()
                    .click(),
            symbol.getByText('Apple'),
        )
        await page.keyboard.press('Escape')

        const chain = page.getByRole('dialog', { name: 'AAPL options' })
        await expectSteady(
            page,
            chain,
            () => page.getByRole('button', { name: 'Options' }).click(),
            chain.getByRole('radio').first(),
        )
        await page.keyboard.press('Escape')

        const form = page.getByRole('form', { name: 'Order form' })
        if (!(await form.isVisible())) {
            await page
                .getByRole('button', { name: 'Trade', exact: true })
                .click()
        }
        await form.getByRole('textbox', { name: 'Quantity' }).fill('1')
        await form.getByRole('textbox', { name: 'Take profit' }).fill('100000')
        const review = page.getByRole('dialog', { name: 'Review your order' })
        await expectSteady(
            page,
            review,
            () => form.getByRole('button', { name: /^Review/ }).click(),
            review.getByRole('button', { name: 'Send buy order' }),
        )
    })
}
