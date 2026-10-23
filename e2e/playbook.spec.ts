import { test, expect } from '@playwright/test'

test('draw play, persist across reload, print view renders', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'New Play', exact: true }).click()

  const z = page.locator('[data-player-id]').filter({ hasText: /^Z$/ })
  await z.click()
  await page.getByRole('button', { name: 'Post', exact: true }).click()
  await expect(page.locator('path[data-route]')).toHaveCount(1)

  // add a manual waypoint by clicking open field (well clear of the Post route,
  const field = page.locator('svg.field')
  const fieldBox = (await field.boundingBox())!
  await field.click({ position: { x: fieldBox.width * 0.5, y: fieldBox.height * 0.2 } })
  // route still renders (waypoint added to the existing route, not a new one)
  await expect(page.locator('path[data-route]')).toHaveCount(1)

  // drag QB
  const qb = page.locator('[data-player-id]').filter({ hasText: /^QB$/ })
  const box = (await qb.boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + 60, box.y - 40, { steps: 5 })
  await page.mouse.up()

  // rename
  await page.getByText('New Play 1', { exact: true }).dblclick()
  await page.locator('.rename-input').fill('Z Post Special')
  await page.keyboard.press('Enter')

  // persistence
  await page.reload()
  await expect(page.getByText('Z Post Special', { exact: true })).toBeVisible()
  await expect(page.locator('path[data-route]')).toHaveCount(1)

  // print view
  await page.getByRole('button', { name: 'Print', exact: true }).click()
  await expect(page.locator('.print-page')).toHaveCount(1)
  await expect(page.locator('.print-page path[data-route]')).toHaveCount(1)
})

test('drag and drop reorders plays', async ({ page }) => {
  await page.goto('/')
  const newPlay = page.getByRole('button', { name: 'New Play', exact: true })
  await newPlay.click()
  await newPlay.click()
  await newPlay.click()

  const items = page.locator('.play-list li')
  await expect(items).toHaveCount(3)
  await expect(items.nth(0)).toContainText('New Play 1')

  await items.nth(0).dragTo(items.nth(2))

  await expect(items.nth(0)).toContainText('New Play 2')
  await expect(items.nth(2)).toContainText('New Play 1')

  await page.reload()
  await expect(page.locator('.play-list li').nth(2)).toContainText('New Play 1')
})

test('share link renders a view-only playbook that can be imported', async ({ page }) => {
  await page.goto('/')
  const newPlay = page.getByRole('button', { name: 'New Play', exact: true })
  await newPlay.click()
  await newPlay.click()

  await page.evaluate(() => {
    ;(window as unknown as { __copied?: string }).__copied = undefined
    navigator.clipboard.writeText = (t: string) => {
      ;(window as unknown as { __copied?: string }).__copied = t
      return Promise.resolve()
    }
  })
  page.once('dialog', (d) => d.accept())
  await page.getByRole('button', { name: 'Share', exact: true }).click()
  await expect.poll(() => page.evaluate(() => (window as unknown as { __copied?: string }).__copied)).toBeDefined()
  const url = (await page.evaluate(() => (window as unknown as { __copied?: string }).__copied))!
  expect(url).toContain('#pb=')

  await page.evaluate(() => localStorage.clear())
  await page.goto(url)
  await expect(page.getByText(/Shared playbook — 2 plays/)).toBeVisible()
  await expect(page.locator('.print-page')).toHaveCount(2)

  page.once('dialog', (d) => d.accept('From a friend'))
  await page.getByRole('button', { name: 'Save as new playbook' }).click()
  await expect(page.locator('.play-list li')).toHaveCount(2)
  // it lands as its own playbook, leaving the existing ones alone
  await expect(page.getByLabel('Playbook')).toHaveValue(
    (await page.getByLabel('Playbook').locator('option').last().getAttribute('value')) ?? '',
  )
  await expect(page.getByLabel('Playbook').locator('option')).toContainText(['From a friend'])
})

test('Play animates a receiver to the end of their route', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'New Play', exact: true }).click()
  const z = page.locator('[data-player-id]').filter({ hasText: /^Z$/ })
  await z.click()
  await page.getByRole('button', { name: 'Go', exact: true }).click()
  await page.getByRole('button', { name: 'Done', exact: true }).click()

  const marker = z.locator('circle[stroke]')
  const startCy = Number(await marker.getAttribute('cy'))
  await page.getByRole('button', { name: 'Playback speed' }).click() // 2x
  await page.getByRole('button', { name: 'Play', exact: true }).click()
  await expect(page.locator('[data-ball-live]')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Replay' })).toBeVisible({ timeout: 15000 })
  const endCy = Number(await marker.getAttribute('cy'))
  expect(endCy).toBeLessThan(startCy - 10)
  await expect(z.locator('circle[opacity]')).toHaveCount(1) // ghost at the start spot
})

test('multiple playbooks stay separate and survive a reload', async ({ page }) => {
  await page.goto('/')
  const newPlay = page.getByRole('button', { name: 'New Play', exact: true })
  await newPlay.click()
  await newPlay.click()
  await expect(page.locator('.play-list li')).toHaveCount(2)

  page.once('dialog', (d) => d.accept('Week 2'))
  await page.getByRole('button', { name: 'New 5v5', exact: true }).click()
  await expect(page.locator('.play-list li')).toHaveCount(0)
  await newPlay.click()
  await expect(page.locator('.play-list li')).toHaveCount(1)

  const picker = page.getByLabel('Playbook')
  await expect(picker.locator('option')).toHaveCount(2)

  await page.reload()
  await expect(page.getByLabel('Playbook')).toHaveValue(await picker.inputValue())
  await expect(page.locator('.play-list li')).toHaveCount(1)

  // switch back to the first playbook and find its two plays intact
  const firstId = await page.getByLabel('Playbook').locator('option').first().getAttribute('value')
  await page.getByLabel('Playbook').selectOption(firstId!)
  await expect(page.locator('.play-list li')).toHaveCount(2)
})

test('a 7v7 play carries seven players through to the wristband', async ({ page }) => {
  await page.goto('/')
  page.once('dialog', (d) => d.accept('Seven'))
  await page.getByRole('button', { name: 'New 7v7', exact: true }).click()
  await page.getByRole('button', { name: 'New Play', exact: true }).click()

  const players = page.locator('[data-player-id]')
  await expect(players).toHaveCount(7)
  await expect(players.filter({ hasText: /^H$/ })).toHaveCount(1)
  await expect(players.filter({ hasText: /^A$/ })).toHaveCount(1)

  await page.getByLabel('Formation').selectOption('Quads Right')
  await expect(players).toHaveCount(7)

  await players.filter({ hasText: /^A$/ }).click()
  await page.getByRole('button', { name: 'Go', exact: true }).click()
  await expect(page.locator('path[data-route]')).toHaveCount(1)

  await page.getByRole('button', { name: 'Print', exact: true }).click()
  await page.getByLabel(/wristband cards/i).click()
  await page.emulateMedia({ media: 'print' })
  await expect(page.locator('.wb-cell')).toHaveCount(1)
  await expect(page.locator('.wb-cell [data-player-id]')).toHaveCount(7)
})
