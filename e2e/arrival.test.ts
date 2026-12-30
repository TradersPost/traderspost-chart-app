// What is shown once after a sign-in. The other tests ask for less motion, and so never see it.
import { expect, type Page, test } from '@playwright/test'

/** The ID of Tradovate in the mock. */
const TRADOVATE = '00000000-0000-4000-8000-000000000114'

test.use({ contextOptions: { reducedMotion: 'no-preference' } })

const scene = (page: Page) => page.locator('canvas[class*="scene"]')

async function signIn(page: Page): Promise<void> {
    await page.goto('/?symbol=BTC-USD&asset-class=crypto&timeframe=1')
    await page.getByRole('button', { name: 'Sign in to TradersPost' }).click()
    await page.getByRole('link', { name: 'Allow' }).click()
}

test('shows the brokers, then the chart, and nothing on a reload', async ({
    page,
}) => {
    // One broker answers late, so that the scene waits for as long as this looks at the others.
    let answer = () => {}
    const isSeen = new Promise<void>(resolve => {
        answer = resolve
    })
    await page.route(`**/v1/brokers/${TRADOVATE}/capabilities*`, route =>
        isSeen.then(() => route.continue()),
    )
    await signIn(page)
    await expect(
        page.getByRole('listitem').filter({ hasText: 'Alpaca' }),
    ).toContainText('Connected')
    answer()
    // It hovers for a chart that is late, which takes a while on a slow computer.
    await expect(scene(page)).toBeHidden({ timeout: 10_000 })
    await expect(page.locator('#status')).toHaveText('Live')

    let wasShown = false
    await page.exposeFunction('seen', () => {
        wasShown = true
    })
    await page.addInitScript(() =>
        new MutationObserver(() => {
            if (document.querySelector('canvas[class*="scene"]') !== null) {
                Reflect.get(window, 'seen')()
            }
        }).observe(document, { childList: true, subtree: true }),
    )
    await page.reload()
    await expect(page.locator('#status')).toHaveText('Live')
    expect(wasShown).toBe(false)
})

test('goes to the chart at once on a key', async ({ page }) => {
    // Without bars it would hover for a while.
    await page.route('**/v1/bars?*', () => {})
    await signIn(page)
    await expect(scene(page)).toBeVisible()
    await page.keyboard.press('Escape')

    await expect(scene(page)).toBeHidden({ timeout: 300 })
})

test('does not wait for a chart that is late', async ({ page }) => {
    await page.route('**/v1/bars?*', () => {})
    await signIn(page)
    await expect(scene(page)).toBeVisible()

    await expect(scene(page)).toBeHidden({ timeout: 10_000 })
    await expect(page.locator('#account')).toBeVisible()
})

test('makes way for what went wrong', async ({ page }) => {
    await page.route('**/v1/brokers/*/capabilities*', route =>
        route.fulfill({ status: 500, json: {} }),
    )
    await signIn(page)

    await expect(page.getByRole('alert')).toContainText(
        'Charts could not be loaded',
        { timeout: 15_000 },
    )
    await expect(scene(page)).toBeHidden()
})
