import { test, expect } from '@playwright/test'

for (const layout of [4, 6] as const) {
  test(`layout-${layout} keeps two columns in print media`, async ({ page }) => {
    await page.goto('/')
    const newPlay = page.getByRole('button', { name: 'New Play', exact: true })
    for (let i = 0; i < layout; i++) await newPlay.click()
    await page.getByRole('button', { name: 'Print', exact: true }).click()
    await page.getByLabel(new RegExp(`${layout} per page`, 'i')).click()
    await page.setViewportSize({ width: 800, height: 900 })
    await page.emulateMedia({ media: 'print' })
    const cols = await page
      .locator('.print-page')
      .first()
      .evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(' ').length)
    expect(cols).toBe(2)
  })
}

test('wristband cards are exactly 4.5in x 2.5in in print media', async ({ page }) => {
  await page.goto('/')
  const newPlay = page.getByRole('button', { name: 'New Play', exact: true })
  for (let i = 0; i < 9; i++) await newPlay.click()
  await page.getByRole('button', { name: 'Print', exact: true }).click()
  await page.getByLabel(/wristband cards/i).click()
  await page.emulateMedia({ media: 'print' })
  const size = await page.locator('.wb-card').first().evaluate((el) => {
    const r = el.getBoundingClientRect()
    return { w: r.width, h: r.height }
  })
  expect(Math.abs(size.w - 4.5 * 96)).toBeLessThan(1)
  expect(Math.abs(size.h - 2.15 * 96)).toBeLessThan(1)
  await expect(page.locator('.wb-card')).toHaveCount(2)
  await expect(page.locator('.wb-cell')).toHaveCount(9)
})

test('layout-6 page fits the portrait printable height', async ({ page }) => {
  await page.goto('/')
  const newPlay = page.getByRole('button', { name: 'New Play', exact: true })
  for (let i = 0; i < 6; i++) await newPlay.click()
  await page.getByRole('button', { name: 'Print', exact: true }).click()
  await page.getByLabel(/6 per page/i).click()
  await page.emulateMedia({ media: 'print' })
  const box = await page.locator('.print-page').first().evaluate((el) => {
    const r = el.getBoundingClientRect()
    const cards = [...el.querySelectorAll('.print-play-card')].map((c) => c.getBoundingClientRect().bottom)
    return { h: r.height, pageBottom: r.bottom, lastCardBottom: Math.max(...cards) }
  })
  expect(Math.abs(box.h - 9.8 * 96)).toBeLessThan(2)
  expect(box.lastCardBottom).toBeLessThanOrEqual(box.pageBottom + 1)
})

test('wristband large keeps the exact 4.5in x 2.15in card with a 2x2 grid', async ({ page }) => {
  await page.goto('/')
  const newPlay = page.getByRole('button', { name: 'New Play', exact: true })
  for (let i = 0; i < 5; i++) await newPlay.click()
  await page.getByRole('button', { name: 'Print', exact: true }).click()
  await page.getByLabel(/wristband large/i).click()
  await page.emulateMedia({ media: 'print' })
  const size = await page.locator('.wb-card').first().evaluate((el) => {
    const r = el.getBoundingClientRect()
    return { w: r.width, h: r.height, cols: getComputedStyle(el).gridTemplateColumns.split(' ').length }
  })
  expect(Math.abs(size.w - 4.5 * 96)).toBeLessThan(1)
  expect(Math.abs(size.h - 2.15 * 96)).toBeLessThan(1)
  expect(size.cols).toBe(2)
  await expect(page.locator('.wb-card')).toHaveCount(2)
  await expect(page.locator('.wb-cell')).toHaveCount(5)
})

test('layout-1 prints landscape with the diagram filling the page', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'New Play', exact: true }).click()
  await page.getByRole('button', { name: 'Print', exact: true }).click()
  await page.getByLabel(/1 per page/i).click()
  const pageRule = await page.locator('.print-view style').evaluate((el) => el.textContent ?? '')
  expect(pageRule).toContain('letter landscape')
  await page.emulateMedia({ media: 'print' })
  const box = await page.locator('.print-page').first().evaluate((el) => {
    const r = el.getBoundingClientRect()
    const svg = el.querySelector('svg.field')!.getBoundingClientRect()
    return { h: r.height, svgH: svg.height }
  })
  expect(Math.abs(box.h - 7.3 * 96)).toBeLessThan(2)
  // the field should claim most of the page height, not sit in a band at the top
  expect(box.svgH).toBeGreaterThan(box.h * 0.6)
})
