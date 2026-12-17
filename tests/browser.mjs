import { chromium } from 'playwright-core'
import { preview } from 'vite'
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'

const server = await preview({ preview: { host: '127.0.0.1', port: 4186 } })
let browser
try {
  const errors = []
  await mkdir('.qa', { recursive: true })
  browser = await chromium.launch({
    channel: process.env.BROWSER_CHANNEL || 'chrome',
    args: ['--enable-unsafe-swiftshader'],
  })
  const p = await browser.newPage({ viewport: { width: 1366, height: 768 } })
  p.setDefaultTimeout(12000)
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  const click = (s) => p.locator(s).first().click()
  const inspect = async (name) => {
    await p.waitForTimeout(1400)
    await p.screenshot({ path: '.qa/' + name + '.jpg', quality: 92 })
  }
  await p.goto(server.resolvedUrls.local[0])
  await p.waitForSelector('footer')
  await inspect('main')
  await click('.shot .gold')
  await p.waitForSelector('footer', { state: 'hidden' })
  await p.waitForSelector('.person.reverse.active', { timeout: 45000 })
  assert.equal(await p.locator('.dialog').count(), 0)
  await inspect('break')
  await click('.mode')
  await click('.modes button:nth-child(3)')
  assert.match(await p.locator('.mode').innerText(), /九球/)
  await inspect('nine')
  await click('.views button:nth-child(2)')
  await inspect('orbit')
  await click('.views button:nth-child(3)')
  await inspect('top')
  await click('.status button')
  await p.waitForSelector('canvas.place')
  await p.waitForTimeout(1200)
  await p.mouse.click(435, 395)
  await p.waitForSelector('canvas:not(.place)')
  await inspect('place')
  await click('.mode')
  await click('.modes button:nth-child(4)')
  await p.waitForSelector('.training')
  await p.keyboard.press('Escape')
  await p.waitForSelector('.dialog')
  await p.keyboard.press('Escape')
  await p.mouse.move(670, 430)
  await p.mouse.down()
  await p.mouse.move(670, 553, { steps: 4 })
  await p.mouse.up()
  await p.waitForSelector('footer', { state: 'hidden' })
  await p.waitForSelector('footer', { timeout: 45000 })
  await p.setViewportSize({ width: 390, height: 844 })
  await inspect('small')
  await p.setViewportSize({ width: 1366, height: 768 })
  await p.context().setOffline(true)
  await p.goto(pathToFileURL('Real-Pool.html').href)
  await p.waitForSelector('.shot .gold')
  await inspect('offline')
  await click('.shot .gold')
  await p.waitForSelector('footer', { state: 'hidden' })
  assert.deepEqual(errors, [])
  console.log('Browser checks passed in ' + (await browser.version()))
} finally {
  await browser?.close()
  server.httpServer.close()
}
