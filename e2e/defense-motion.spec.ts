import { test, expect } from '@playwright/test'

test('zone defense and pre-snap motion draw, persist, and print', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'New Play', exact: true }).click()

  await page.getByRole('combobox', { name: 'Defense' }).selectOption('1-3-1')
  await expect(page.locator('svg.field [data-defender]')).toHaveCount(5)

  await page.locator('[data-player-id]').filter({ hasText: /^Z$/ }).click()
  await page.getByRole('button', { name: '〰 Add motion' }).click()
  const field = page.locator('svg.field')
  const box = (await field.boundingBox())!
  // Z lines up wide left on the line of scrimmage (y=55 of 85); motion toward the middle
  await field.click({ position: { x: box.width * 0.3, y: box.height * (55 / 85) } })
  await expect(page.locator('path[data-motion]')).toHaveCount(1)
  await page.getByRole('button', { name: 'Go', exact: true }).click()
  await expect(page.locator('path[data-route]')).toHaveAttribute('d', /^M 30 55 L 30 20$/)

  await page.reload()
  await expect(page.locator('svg.field [data-defender]')).toHaveCount(5)
  await expect(page.locator('path[data-motion]')).toHaveCount(1)

  await page.getByRole('button', { name: 'Print', exact: true }).click()
  await expect(page.locator('.print-page [data-defender]')).toHaveCount(5)
  await expect(page.locator('.print-page path[data-motion]')).toHaveCount(1)
})
