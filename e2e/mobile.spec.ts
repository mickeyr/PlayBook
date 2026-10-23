import { test, expect } from '@playwright/test'

test.describe('phone layout', () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true })

  test('field fills the screen, plays live in a drawer, print view does not scroll sideways', async ({ page }) => {
    await page.goto('/')
    const noSideScroll = () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)

    // Sidebar starts off-screen; the toolbar button slides it in.
    const sidebar = page.locator('.sidebar')
    await expect(sidebar).not.toBeInViewport()
    await page.getByRole('button', { name: 'Open play list' }).tap()
    await expect(sidebar).toBeInViewport()
    await page.getByRole('button', { name: 'New Play', exact: true }).tap()
    // Picking a play closes the drawer and shows the field.
    await expect(sidebar).not.toBeInViewport()

    const field = page.locator('svg.field')
    const box = (await field.boundingBox())!
    expect(box.width).toBeGreaterThan(340)
    expect(await noSideScroll()).toBe(true)

    // Selecting a player puts the route controls below the field, full width.
    await page.locator('[data-player-id]').filter({ hasText: /^Z$/ }).tap()
    const controls = (await page.locator('.route-controls').boundingBox())!
    expect(controls.y).toBeGreaterThan(box.y + box.height - 1)
    expect(controls.width).toBeGreaterThan(340)

    await page.getByRole('button', { name: 'Print', exact: true }).tap()
    await expect(page.locator('.print-page')).toHaveCount(1)
    expect(await noSideScroll()).toBe(true)
    const card = (await page.locator('.print-play-card svg.field').boundingBox())!
    expect(card.width).toBeLessThanOrEqual(375)
  })
})

test.describe('touch editing', () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true })

  test('tap to select, tap to add a point, delete it with the button, rename with the pencil', async ({ page }) => {
    await page.goto('/')
    await page.getByRole('button', { name: 'Open play list' }).tap()
    await page.getByRole('button', { name: 'New Play', exact: true }).tap()

    const z = page.locator('[data-player-id]').filter({ hasText: /^Z$/ })
    const zBefore = (await z.boundingBox())!
    await z.tap()
    // A tap must select without nudging the player.
    const zAfter = (await z.boundingBox())!
    expect(Math.abs(zAfter.x - zBefore.x)).toBeLessThan(1)
    await expect(page.getByRole('heading', { name: /Z route/i })).toBeVisible()

    const field = page.locator('svg.field')
    const box = (await field.boundingBox())!
    await field.tap({ position: { x: box.width * 0.5, y: box.height * 0.2 } })
    await expect(page.locator('[data-waypoint-index]')).toHaveCount(1)

    await page.locator('[data-waypoint-index="0"]').tap()
    await page.getByRole('button', { name: 'Delete point' }).tap()
    await expect(page.locator('[data-waypoint-index]')).toHaveCount(0)
    await page.getByRole('button', { name: 'Done' }).tap()
    await expect(page.locator('.route-controls')).toHaveCount(0)

    await page.getByRole('button', { name: 'Open play list' }).tap()
    await page.getByRole('button', { name: 'Rename New Play 1' }).tap()
    await page.locator('.rename-input').fill('Thumb Special')
    await page.keyboard.press('Enter')
    await expect(page.getByText('Thumb Special', { exact: true })).toBeVisible()
  })
})
