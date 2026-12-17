import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'

const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || 'chrome',
  args: ['--enable-unsafe-swiftshader'],
})
try {
  await mkdir('.qa', { recursive: true })
  const p = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 2,
  })
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  p.setDefaultTimeout(12000)
  const input = await p.context().newCDPSession(p)
  const fingers = (type, ...points) =>
    input.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: points.map(([x, y], id) => ({ x, y, id })),
    })
  const tap = (selector) => p.locator(selector).first().tap()
  const shot = async (name) => {
    await p.waitForTimeout(750)
    await p.screenshot({ path: '.qa/mobile-' + name + '.jpg', quality: 92, scale: 'css' })
  }
  const layout = async () => {
    for (const selector of [
      '.mode',
      '[title="游戏设置"]',
      '.score',
      '.dial',
      '.views',
      '.shot',
      '.guide-switch',
    ]) {
      const b = await p.locator(selector).boundingBox()
      const { width, height } = p.viewportSize()
      assert.ok(
        b && b.x >= 0 && b.y >= 0 && b.x + b.width <= width + 1 && b.y + b.height <= height + 1,
        selector + ' outside screen',
      )
    }
  }
  async function checkShotControls() {
    const guide = await p.locator('.guide-switch').boundingBox()
    const tools = await p.locator('.touch-tools').boundingBox()
    assert.ok(tools.y + tools.height < guide.y)
    for (const mode of ['短线', '长线', '关闭']) {
      await tap('.guide-switch')
      assert.ok((await p.locator('.guide-switch').innerText()).includes(mode))
    }
    assert.equal(await p.locator('.lift').count(), 0)
    await tap('.english .dial')
    const slider = p.getByLabel('球杆仰角')
    assert.equal(await slider.inputValue(), '0')
    const range = await slider.boundingBox()
    await slider.tap({ position: { x: range.width * 0.85, y: 20 } })
    assert.ok(Number(await slider.inputValue()) > 10)
    const dial = p.locator('.spin-panel .dial')
    const box = await dial.boundingBox()
    assert.ok(box.width > 200 && box.height === box.width)
    await dial.tap({ position: { x: box.width * 0.74, y: box.height * 0.29 } })
    assert.match(await p.locator('.spin-panel h2').innerText(), /右塞高杆/)
    await shot('spin-' + p.viewportSize().width)
    await tap('.spin-panel .gold')
    assert.match(await p.locator('.english strong').innerText(), /右塞高杆/)
    await tap('.touch-tools button:nth-child(2)')
    assert.equal(await slider.count(), 0)
    await tap('.english .dial')
    assert.equal(await slider.inputValue(), '0')
    await tap('.spin-panel .gold')
  }
  async function checkPlacement(x, y, head) {
    const confirm = p.getByRole('button', { name: '确认摆放' })
    await p.waitForSelector('canvas.place')
    await p.waitForTimeout(800)
    assert.ok(await confirm.isDisabled())
    await p.touchscreen.tap(x, y)
    assert.ok(await confirm.isEnabled())
    // A second tap on the cloth only changes the preview.
    await p.touchscreen.tap(x + 18, y + 8)
    await p.waitForSelector('canvas.place')
    await shot(head ? 'place-head' : 'place-any')
    await p.getByRole('button', { name: '重选' }).tap()
    assert.ok(await confirm.isDisabled())
    await p.touchscreen.tap(x, y)
    await p.touchscreen.tap(head ? 195 : 620, head ? 422 : 195)
    assert.ok(await confirm.isDisabled(), 'invalid placement must discard stale preview')
    await p.touchscreen.tap(x, y)
    await confirm.tap()
    await p.waitForSelector('canvas:not(.place)')
    await p.waitForSelector('.shot')
    await p.waitForTimeout(700)
  }
  await p.goto(process.argv[2] || pathToFileURL('菜鸟桌球.html').href)
  await p.waitForSelector('.lobby')
  await shot('lobby')
  await tap('[data-mode="chase"]')
  await tap('[data-player="bot"]')
  await shot('chase')
  await tap('.heading button')
  await p.waitForSelector('dialog[open]')
  await shot('rules')
  await tap('dialog .close')
  await tap('[data-mode="8"]')
  await tap('[data-player="local"]')
  await tap('.launch')
  await p.waitForSelector('main.touch footer')
  await shot('portrait')
  await layout()
  await tap('.status button')
  await checkPlacement(195, 590, true)
  await checkShotControls()
  await tap('.touch-tools button')
  assert.equal(await p.locator('.touch-tools button').first().getAttribute('aria-pressed'), 'true')
  await fingers('touchStart', [180, 460])
  await fingers('touchMove', [230, 410])
  await fingers('touchEnd')
  assert.ok(await p.locator('footer').isVisible())
  await tap('.touch-tools button:nth-child(2)')
  await tap('.shot .gold')
  await fingers('touchStart', [190, 430])
  await fingers('touchMove', [192, 510])
  await p.waitForSelector('.lock-notice')
  assert.ok(Number(await p.locator('.meter').getAttribute('aria-valuenow')) > 0)
  await fingers('touchStart', [192, 510], [190, 390])
  await fingers('touchMove', [192, 550], [190, 350])
  await fingers('touchEnd')
  await p.waitForSelector('.lock-notice', { state: 'hidden' })
  assert.ok(await p.locator('footer').isVisible(), 'pinch should cancel a pending stroke')
  await tap('.touch-tools button:nth-child(2)')
  // A quick short flick must not produce a hard break, even if all the
  // forward travel lands in one touchmove event.
  await tap('.shot .gold')
  await fingers('touchStart', [195, 430])
  await fingers('touchMove', [195, 463])
  await fingers('touchMove', [195, 406])
  await fingers('touchEnd')
  const power = await p.locator('.feedback').innerText()
  assert.ok(Number(power.match(/(\d+)%/)?.[1]) <= 23, power)
  await tap('.mode')
  await p.waitForSelector('.lobby', { timeout: 3000 })
  await tap('[data-mode="9"]')
  await tap('[data-player="practice"]')
  await tap('.launch')
  await p.waitForSelector('.training')
  await tap('.training')
  await tap('.trial-actions button')
  await p.getByLabel('选择调校参数').selectOption('time')
  await p.getByLabel('用时影响').fill('20')
  await shot('tune')
  await tap('.shot button')
  await fingers('touchStart', [195, 480])
  await fingers('touchMove', [195, 630])
  await fingers('touchMove', [195, 470])
  await fingers('touchEnd')
  await p.waitForSelector('.reading')
  await tap('.trial-actions button')
  await p.waitForSelector('footer')
  await tap('.trial-actions button:last-child')
  await tap('[aria-label="关闭调校"]')
  await tap('.shot button')
  await fingers('touchStart', [195, 520])
  await fingers('touchMove', [196, 642])
  await shot('draw')
  await fingers('touchMove', [195, 601])
  await fingers('touchMove', [194, 550])
  await fingers('touchMove', [196, 500])
  await fingers('touchEnd')
  await p.waitForSelector('footer', { state: 'hidden' })
  await p.waitForSelector('footer', { timeout: 40000 })
  await p.setViewportSize({ width: 844, height: 390 })
  await tap('.mode')
  await tap('[data-mode="chase"]')
  await tap('[data-player="bot"]')
  await shot('chase-landscape')
  for (const selector of ['.values', '.launch', '.resume']) {
    const box = await p.locator(selector).boundingBox()
    assert.ok(box && box.y >= 0 && box.y + box.height <= 390, selector + ' outside landscape menu')
  }
  await tap('[data-mode="8"]')
  await tap('[data-player="practice"]')
  await shot('lobby-landscape')
  await tap('.launch')
  await shot('landscape')
  await tap('.training')
  await tap('.trial-actions button')
  await shot('tune-landscape')
  await tap('.trial-actions button:last-child')
  await tap('[aria-label="关闭调校"]')
  await p.setViewportSize({ width: 568, height: 320 })
  await checkShotControls()
  await p.setViewportSize({ width: 844, height: 390 })
  await layout()
  await checkShotControls()
  await tap('[title="游戏设置"]')
  assert.equal(await p.locator('.dialog').getByLabel('球杆仰角').count(), 0)
  await p.getByRole('button', { name: '运杆调校' }).tap()
  assert.equal(await p.getByLabel('距离影响').inputValue(), '50')
  await p.getByRole('button', { name: '返回设置' }).tap()
  await p.getByLabel('触控出杆方式').selectOption('release')
  await tap('.dialog .close')
  await tap('[title="俯视球桌"]')
  await shot('overhead')
  await tap('.shot .gold')
  await fingers('touchStart', [300, 195])
  await fingers('touchMove', [245, 195])
  await p.waitForFunction(
    () => Number(document.querySelector('.meter')?.getAttribute('aria-valuenow')) > 5,
  )
  await fingers('touchEnd')
  await p.waitForSelector('footer', { state: 'hidden' })
  await tap('.mode')
  await tap('[data-mode="9"]')
  await tap('[data-player="local"]')
  await tap('.launch')
  await tap('.shot .gold')
  // A deliberately weak break gives the next player ball in hand anywhere.
  await fingers('touchStart', [420, 190])
  await fingers('touchMove', [420, 197])
  await fingers('touchEnd')
  await checkPlacement(380, 195, false)
  assert.deepEqual(errors, [])
  console.log('Touch checks passed:', await browser.version(), p.url())
} finally {
  await browser.close()
}
