import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { preview } from 'vite'

const server = process.argv[2]
  ? null
  : await preview({ preview: { host: '127.0.0.1', port: 4188, strictPort: true } })
const url = process.argv[2] || server.resolvedUrls.local[0]
let browser
try {
  browser = await chromium.launch({
    channel: process.env.BROWSER_CHANNEL || 'chrome',
    args: ['--enable-unsafe-swiftshader'],
  })
  for (const touch of [false, true]) {
    const viewport = touch ? { width: 844, height: 390 } : { width: 1366, height: 768 }
    const page = await browser.newPage({ viewport, isMobile: touch, hasTouch: touch })
    const errors = []
    page.on('pageerror', (error) => errors.push(error.message))
    page.on('websocket', () => errors.push('Unexpected WebSocket'))
    page.on('response', (r) => {
      if (r.status() >= 400) errors.push(r.status() + ' ' + r.url())
    })
    const input = await page.context().newCDPSession(page)
    const select = (selector) => (touch ? page.tap(selector) : page.click(selector))
    const wait = (selector) => page.waitForSelector(selector)
    const weakShot = async () => {
      await select('.shot .gold')
      await wait('.lock-notice')
      if (touch) {
        for (const [type, y] of [
          ['touchStart', 190],
          ['touchMove', 197],
          ['touchEnd', null],
        ]) {
          await input.send('Input.dispatchTouchEvent', {
            type,
            touchPoints: y ? [{ x: 420, y }] : [],
          })
        }
      } else {
        await page.mouse.move(680, 380)
        await page.mouse.down()
        await page.mouse.move(680, 393)
        await page.mouse.up()
      }
      await page.waitForSelector('footer', { state: 'hidden' })
    }
    await page.goto(url)
    await wait('.lobby')
    await page.reload()
    await select('[data-mode="8"]')
    await select('[data-player="practice"]')
    await select('.launch')
    await wait('footer')
    await select('[title="游戏设置"]')
    await page.getByLabel(touch ? '触控出杆方式' : '鼠标出杆方式').selectOption('release')
    await select('.dialog .close')
    await weakShot()
    await wait('footer')
    await select('.mode')
    await select('[data-mode="9"]')
    await select('[data-player="local"]')
    await select('.launch')
    // Five misses alternate turns until the opener's third consecutive foul.
    for (let i = 0; i < 5; i++) {
      if (i) {
        await wait('.placement-actions')
        // Let the camera switch from the shot follow view to overhead placement.
        await page.waitForTimeout(1200)
        if (touch) await page.touchscreen.tap(380, 195)
        else await page.mouse.click(575, 395)
        await select('.placement-actions .gold')
      }
      await weakShot()
    }
    await wait('.overlay .gold')
    assert.match(await page.locator('.overlay').innerText(), /连续三次犯规/)
    await select('.overlay .gold')
    await wait('footer')
    await wait('.person.reverse.active')
    assert.deepEqual(await page.locator('.person b').allInnerTexts(), ['0', '1'])
    await select('.mode')
    await select('[data-mode="chase"]')
    await select('[data-player="bot"]')
    await select('.count button:first-child')
    await select('.launch')
    await weakShot()
    await wait('.person.reverse.active')
    await wait('.status:has-text("电脑瞄准中")')
    await wait('.status.feedback')
    assert.deepEqual(errors, [])
    console.log(touch ? 'Touch' : 'Desktop', 'standalone checks passed', url)
    await page.close()
  }
} finally {
  await browser?.close()
  server?.httpServer.close()
}
