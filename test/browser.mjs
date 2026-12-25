// Run with npm run test:browser. All inputs are generated, including the microphone.
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { readFile } from 'node:fs/promises'
import { unzipSync } from 'fflate'

const url = new URL('../docs/index.html', import.meta.url).href
let browser
before(async () => {
  browser = await chromium.launch({
    channel: 'chrome',
    args: [
      '--use-fake-device-for-media-stream',
      '--use-fake-ui-for-media-stream',
      '--disable-background-networking',
    ],
  })
})
after(async () => browser?.close())

async function studio(t) {
  const ctx = await browser.newContext()
  const errors = []
  ctx.setDefaultTimeout(6000)
  ctx.on('weberror', (e) => errors.push(e.error().message))
  ctx.on('request', (req) => {
    if (/^https?:/.test(req.url())) errors.push(req.url())
  })
  t.after(async () => {
    await ctx.close()
    assert.deepEqual(errors, [])
  })
  const launch = async () => {
    const p = await ctx.newPage()
    await p.goto(url)
    await p.locator('.record:enabled').waitFor()
    return p
  }
  return { launch, page: await launch() }
}
const click = (p, name) => p.getByRole('button', { name, exact: true }).click()
const status = (p, text) => p.locator('.status').filter({ hasText: text }).waitFor()
async function saved(p) {
  await p.locator('.studio[aria-busy=false]').waitFor()
  assert.equal(
    await p
      .locator('.fine')
      .textContent()
      .then((s) => s.trim()),
    'Saved in this browser',
  )
}
async function noCountdown(p) {
  await click(p, 'Settings')
  await p.locator('dialog select').nth(1).selectOption({ label: 'Off' })
  await click(p, 'Done')
  await saved(p)
}
async function record(p, expected) {
  await p.keyboard.press('r')
  await status(p, 'Recording')
  await p.waitForTimeout(1100)
  await p.keyboard.press('r')
  await status(p, expected)
}
async function saveFile(p, button) {
  const [dl] = await Promise.all([p.waitForEvent('download'), click(p, button)])
  return readFile(await dl.path())
}
test('Keyboard recording, retakes, shortest trim, export and WAV reimport', async (t) => {
  const { page: p } = await studio(t)
  await p.keyboard.press('r')
  await status(p, 'Start in 3')
  await p.keyboard.press('Escape')
  await status(p, 'Ready')
  await noCountdown(p)
  await record(p, 'Take 1')
  await record(p, 'Take 2')
  await click(p, '2 takes')
  await click(p, 'Use take')
  await click(p, 'Done')
  await status(p, 'Take 1')
  await click(p, 'Trim')
  await p.locator('dialog input[type=range]').last().press('Home')
  await click(p, 'Done')
  await saved(p)
  await p.reload()
  await status(p, 'Take 1')
  await click(p, 'Export')
  const wav = await saveFile(p, 'Combined WAV')
  assert.equal(wav.toString('ascii', 0, 4), 'RIFF')
  assert.equal(wav.length, 44 + 48000 * 0.08 * 2)
  const files = unzipSync(await saveFile(p, 'Individual WAVs · ZIP'))
  assert.deepEqual(Object.keys(files), ['01-The-hook.wav'])
  assert.deepEqual(Buffer.from(files['01-The-hook.wav']), wav)
  await click(p, 'Close')
  await click(p, 'Next part')
  await p
    .locator('.takebar input')
    .setInputFiles({ name: 'sample.wav', mimeType: 'audio/wav', buffer: wav })
  await status(p, 'Take 1')
  assert.match(await p.locator('.summary').innerText(), /2 of 5/)
})
test('A stale tab can save a separate copy without overwriting a newer recording', async (t) => {
  const { page: p, launch } = await studio(t)
  await noCountdown(p)
  const other = await launch()
  await record(p, 'Take 1')
  await other.keyboard.press('ArrowRight')
  await click(other, 'Save a copy')
  await other
    .locator('header .project')
    .getByText(/\(copy\)/)
    .waitFor()
  await saved(other)
  await p.reload()
  await p.locator('.record:enabled').waitFor()
  await click(p, 'My scripts')
  assert.equal(await p.locator('dialog .entry').count(), 2)
  await p.locator('dialog .entry').filter({ hasNotText: '(copy)' }).click()
  await status(p, 'Take 1')
  assert.match(await p.locator('.summary').innerText(), /1 of 5/)
})
test('Phone script import, desktop restore of an off-screen part', async (t) => {
  const { page: p } = await studio(t)
  await p.setViewportSize({ width: 320, height: 680 })
  await click(p, 'New script')
  await p.locator('dialog input[type=file]').setInputFiles({
    name: 'draft.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from(Array.from({ length: 60 }, (_, i) => 'Line ' + (i + 1)).join('\n\n')),
  })
  await click(p, 'Create 60 parts')
  await p.locator('.partbtn').click()
  await p.locator('dialog .entry').filter({ hasText: 'Line 48' }).click()
  assert.equal(await p.locator('.words').innerText(), 'Line 48')
  assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await p.setViewportSize({ width: 1200, height: 720 })
  await saved(p)
  await p.reload()
  await p.locator('.record:enabled').waitFor()
  await p.waitForFunction(() => {
    const item = document.querySelector('nav [aria-current]')
    const nav = document.querySelector('nav').getBoundingClientRect()
    const rect = item.getBoundingClientRect()
    return item.textContent.includes('Line 48') && rect.top >= nav.top && rect.bottom <= nav.bottom
  })
})
