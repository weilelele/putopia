// Regression for direct arrivals: real entry/provider, development-only in-memory services.
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
const output = '/private/tmp/putopia-initiation-direct-entry'
await mkdir(output, { recursive: true })
const browser = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true })
const routes = ['feed', 'intel', 'devices', 'worlds', 'detail', 'profile']
const errors = []
const url = (screen, role = 'applicant', history = false) => `http://127.0.0.1:3105/dev/feed-compose-layout?screen=${screen}&role=${role}${history ? '&paid=1' : ''}`
try {
  for (const invitedRole of ['guest', 'applicant']) for (const route of routes) {
    // Each route starts without any previous Dashboard visit or in-memory UI history.
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } })
    const page = await context.newPage()
    page.on('pageerror', error => errors.push(error.message))
    await page.goto(url(route, invitedRole), { waitUntil: 'networkidle' })
    const dock = page.locator('[data-initiation-floating]')
    assert.equal(await page.locator('[data-initiation-source]').count(), 0)
    await dock.waitFor({ state: 'visible' })
    assert.equal(await dock.count(), 1, `direct ${route} arrival has exactly one invitation`)
    await page.reload({ waitUntil: 'networkidle' })
    await dock.waitFor({ state: 'visible' })
    const rect = await dock.boundingBox()
    const nav = await page.locator('.bottom-nav:visible').boundingBox()
    assert.ok(Math.abs(rect.x + rect.width - 390) <= 1)
    assert.ok(Math.abs(rect.y + rect.height - nav.y) <= 1)
    if (route === 'feed' && invitedRole === 'applicant') {
      const controls = page.locator('[data-qa-controls]')
      await controls.getByRole('button', { name: 'dashboard', exact: true }).click()
      const source = page.locator('[data-initiation-source]')
      await source.waitFor({ state: 'visible' })
      await dock.waitFor({ state: 'detached' })
      await source.evaluate(el => {
        const spacer = document.createElement('div')
        spacer.style.minHeight = '1200px'
        spacer.style.flexShrink = '0'
        spacer.dataset.qaSpacer = 'true'
        el.closest('section').before(spacer)
      })
      await dock.waitFor({ state: 'visible' })
      await source.scrollIntoViewIfNeeded()
      await dock.waitFor({ state: 'detached' })
      await controls.getByRole('button', { name: 'intel', exact: true }).click()
      await dock.waitFor({ state: 'visible' })
      await controls.getByRole('button', { name: 'devices', exact: true }).click()
      await dock.waitFor({ state: 'visible' })
      await page.setViewportSize({ width: 1440, height: 900 })
      await dock.waitFor({ state: 'visible' })
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    }
    await context.close()
  }
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } })
  const page = await context.newPage()
  page.on('pageerror', error => errors.push(error.message))
  // Current membership identity suppresses the entry even with no payment history.
  for (const member of ['voyager', 'architect']) for (const route of routes) {
    await page.goto(url(route, member), { waitUntil: 'networkidle' })
    assert.equal(await page.locator('[data-initiation-floating]').count(), 0)
    await page.reload({ waitUntil: 'networkidle' })
    assert.equal(await page.locator('[data-initiation-floating]').count(), 0)
  }
  // Refunded / past-payment Applicants must still receive the invitation.
  await page.goto(url('feed', 'applicant', true), { waitUntil: 'networkidle' })
  await page.locator('[data-initiation-floating]').waitFor({ state: 'visible' })
  assert.equal(await page.locator('[data-qa-history]').textContent(), 'past-payment')
  await page.reload({ waitUntil: 'networkidle' })
  await page.locator('[data-initiation-floating]').waitFor({ state: 'visible' })
  for (const route of ['initiation', 'task']) {
    await page.goto(url(route), { waitUntil: 'networkidle' })
    assert.equal(await page.locator('[data-initiation-floating]').count(), 0)
  }
  await page.goto(url('dashboard'), { waitUntil: 'networkidle' })
  await page.waitForFunction(() => document.querySelector('[data-initiation-source]')?.getAttribute('data-attention') === 'invite')
  assert.equal(await page.locator('[data-initiation-floating]').count(), 0)
  assert.deepEqual(errors, [])
  await writeFile(`${output}/result.json`, JSON.stringify({ passed: true, directRoutes: routes, checks: ['fresh context without Dashboard visit', 'refresh retains entry', 'single flush-right dock above tabs', 'Dashboard visibility hides and restores dock', 'cross-page persistence', 'desktop width', 'Voyager/Architect direct arrivals and refreshes stay hidden', 'past-payment Applicant still shows invitation', 'task and destination exclusions'], errors }, null, 2))
  console.log('Direct role-based entry checks passed for Guest/Applicant/Voyager/Architect across all six browsing routes.')
  await context.close()
} catch (error) {
  console.error(error)
  process.exitCode = 1
} finally { await browser.close() }
