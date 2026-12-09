// Real components with in-memory services only; no production requests or writes.
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
const output = process.argv[2] ?? '/private/tmp/putopia-role-layout'
await mkdir(output, { recursive: true })
const browser = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true })
const context = await browser.newContext({ viewport: { width: 390, height: 844 } })
const page = await context.newPage()
const errors = []
page.on('pageerror', error => errors.push(error.message))
const controls = page.locator('[data-qa-controls]')
const source = page.locator('[data-initiation-source]')
const dock = page.locator('[data-initiation-floating]')
const compose = page.getByRole('button', { name: 'Share an update', exact: true })
const screen = async name => { await controls.getByRole('button', { name, exact: true }).click() }
const role = value => page.getByLabel('Preview role', { exact: true }).selectOption(value)
const animation = locator => locator.locator('svg').evaluate(el => ({ name: getComputedStyle(el).animationName, count: getComputedStyle(el).animationIterationCount }))
try {
  await page.goto('http://127.0.0.1:3105/dev/feed-compose-layout', { waitUntil: 'networkidle' })
  await source.waitFor({ state: 'visible' })
  assert.equal(await dock.count(), 0)
  assert.equal((await animation(source)).count, 'infinite')
  await page.waitForTimeout(4000)
  assert.equal((await animation(source)).count, 'infinite')
  await screen('feed'); await compose.waitFor({ state: 'visible' }); await dock.waitFor({ state: 'visible' })
  const c = await compose.boundingBox(), d = await dock.boundingBox(), nav = await page.locator('.bottom-nav:visible').boundingBox()
  assert.ok(c.y + c.height < d.y)
  assert.equal(await compose.evaluate(el => getComputedStyle(el).position), 'relative')
  assert.ok(Math.abs(d.x + d.width - 390) <= 1)
  assert.ok(Math.abs(d.y + d.height - nav.y) <= 1)
  await compose.click(); await page.locator('dialog[open]').waitFor(); await page.keyboard.press('Escape')
  await screen('detail'); await page.getByLabel('Reply to Ryo Tanaka', { exact: true }).waitFor()
  assert.equal(await compose.count(), 0)
  await dock.waitFor({ state: 'visible' })
  for (const member of ['voyager', 'architect']) { await role(member); await dock.waitFor({ state: 'detached' }) }
  await role('applicant'); await dock.waitFor({ state: 'visible' })
  await role('voyager')
  await controls.getByRole('button', { name: 'New package update', exact: true }).click()
  await screen('dashboard')
  await page.waitForFunction(() => document.querySelector('[data-initiation-source]')?.getAttribute('data-attention') === 'update')
  assert.equal((await animation(source)).count, 'infinite')
  assert.equal((await source.textContent()).trim(), 'VOYAGER INITIATION')
  assert.equal(await dock.count(), 0)
  for (const width of [320, 390, 1440]) {
    await page.setViewportSize({ width, height: 844 })
    assert.equal((await source.boundingBox()).height, 88)
  }
  await page.setViewportSize({ width: 390, height: 844 })
  await page.emulateMedia({ reducedMotion: 'reduce' }); assert.equal((await animation(source)).name, 'none')
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await controls.getByRole('button', { name: 'Mark update viewed', exact: true }).click()
  await page.waitForFunction(() => !document.querySelector('[data-initiation-source]')?.hasAttribute('data-attention'))
  assert.equal((await animation(source)).name, 'none')
  await role('architect'); assert.equal((await animation(source)).name, 'none')
  await role('applicant'); assert.equal(await source.getAttribute('data-attention'), 'invite')
  await screen('feed'); await dock.waitFor({ state: 'visible' })
  await page.getByLabel('Auth loading', { exact: true }).check(); await dock.waitFor({ state: 'detached' })
  await page.getByLabel('Auth loading', { exact: true }).uncheck(); await dock.waitFor({ state: 'visible' })
  await controls.getByRole('button', { name: 'Toggle notification outage', exact: true }).click()
  await dock.waitFor({ state: 'visible' })
  await role('voyager'); await dock.waitFor({ state: 'detached' })
  await role('guest'); await dock.waitFor({ state: 'visible' })
  await page.emulateMedia({ reducedMotion: 'reduce' }); assert.equal((await animation(dock)).name, 'none')
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  for (const width of [320, 390, 1440]) { await page.setViewportSize({ width, height: 844 }); assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)) }
  await page.setViewportSize({ width: 390, height: 844 })
  await page.evaluate(() => {
    const sizes = [...document.querySelectorAll('main *, [data-initiation-floating] *, .bottom-nav *')].map(el => ({ el, font: parseFloat(getComputedStyle(el).fontSize), line: parseFloat(getComputedStyle(el).lineHeight) }))
    for (const { el, font, line } of sizes) { el.style.fontSize = `${font * 2}px`; if (Number.isFinite(line)) el.style.lineHeight = `${line * 2}px` }
  })
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  assert.deepEqual(errors, [])
  await writeFile(`${output}/result.json`, JSON.stringify({ passed: true, checks: ['Guest/Applicant invite', 'Voyager/Architect hidden', 'role downgrade restores invitation', 'loading suppresses flash', 'notification outage independent', 'Feed list compose and detail replies', '88px update arrow and reading reset', 'reduced motion', '320/390/1440px and enlarged text'], errors }, null, 2))
  console.log('Role visibility, Feed placement and unread-arrow checks passed.')
} finally { await browser.close() }
