import { describe, expect, it } from 'vitest'
import {
  aimDrag,
  defaultTuning,
  strokePower,
  readTuning,
  strikePower,
  PanFilter,
  MouseStroke,
  DRAW_LENGTH,
  REST_GAP,
  dragScale,
  MAX_DRAG,
} from '../src/stroke'

describe('鼠标运杆', () => {
  it('普通拖动同时调整水平和俯仰，精调和俯仰边界有效', () => {
    const a = aimDrag(0, 28, 12, -20, 1, false)
    expect(a.angle).toBeCloseTo(0.036)
    expect(a.pitch).toBeCloseTo(25.9)
    const fine = aimDrag(0, 28, 12, -20, 1, true)
    expect(fine.angle).toBeLessThan(a.angle)
    expect(fine.pitch).toBeGreaterThan(a.pitch)
    expect(aimDrag(0, 28, 0, 500, 1, false).pitch).toBe(44)
    expect(aimDrag(0, 28, 0, -500, 1, false).pitch).toBe(7)
  })
  it('向左横扫一圈时过滤轻微上下漂移，转为竖向拖动立刻恢复俯仰', () => {
    const pan = new PanFilter()
    let state = { angle: 0, pitch: 24 }
    for (let swipe = 0; swipe < 3; swipe++) {
      pan.reset()
      const dx = (-2 * Math.PI) / (0.003 * 300)
      for (let i = 0; i < 100; i++) {
        state = aimDrag(
          state.angle,
          state.pitch,
          dx,
          pan.filter(dx, i % 9 === 0 ? -1 : 0),
          1,
          false,
        )
      }
    }
    expect(state.angle).toBeCloseTo(-2 * Math.PI, 8)
    expect(state.pitch).toBe(24)
    expect(pan.filter(0, -12)).toBe(-12)
  })
  it.each([true, false])('触屏 %s 可独立调整距离、速度与用时对两种出杆方式的影响', (touch) => {
    const settings = defaultTuning(touch)
    for (const mode of ['release', 'swing'] as const) {
      const sample = (overrides = {}, ms = 150) =>
        strokePower(100, 0.8, ms, touch, { ...settings, ...overrides }, mode)
      expect(sample({ draw: 36 })).toBeGreaterThan(sample({ draw: 20 }))
      expect(sample({ distance: 90 })).toBeLessThan(sample())
      expect(sample({ travel: 130 })).toBeLessThan(sample())
      expect(sample({ speed: 140 })).toBeGreaterThan(sample())
      expect(sample({ time: 60 }, 300)).toBeLessThan(sample({ time: 60 }, 100))
      expect(sample({ time: 0 }, 300)).toBe(sample({ time: 0 }, 100))
    }
    expect(readTuning(touch, { speed: 0, draw: 999, travel: NaN })).toMatchObject({
      speed: 50,
      draw: 36,
      travel: 100,
    })
  })
  it('测速时长决定对末段加速的响应，后拉距离可调', () => {
    function stroke(window: number) {
      const cue = new MouseStroke(),
        tuning = { ...defaultTuning(false), draw: 34, window }
      expect(cue.update(MAX_DRAG, 0, false, tuning).back).toBeCloseTo(0.34)
      cue.update(60, 280, false, tuning)
      return cue.update(0, 320, false, tuning).power
    }
    expect(stroke(30)).toBeGreaterThan(stroke(150))
  })
  it('触屏满杆提高 15%，轻推和鼠标力度保持不变', () => {
    expect(strikePower(100, true)).toBeCloseTo(1.15)
    expect(strikePower(100, false)).toBe(1)
    expect(strikePower(75, true)).toBeGreaterThan(0.75)
    for (const p of [2, 20, 50]) expect(strikePower(p, true)).toBe(p / 100)
  })
  it('允许试运杆，在回到起点时只击一次', () => {
    const cue = new MouseStroke()
    expect(cue.update(190, 100).back).toBe(DRAW_LENGTH)
    expect(cue.update(16, 230).contact).toBe(false)
    expect(cue.update(95, 350).contact).toBe(false)
    const contact = cue.update(0, 450)
    expect(contact.contact).toBe(true)
    expect(contact.back).toBe(-REST_GAP)
    expect(cue.update(-8, 480).contact).toBe(false)
  })
  it('忽略不足起杆距离的手抖', () => {
    const cue = new MouseStroke()
    cue.update(9, 100)
    expect(cue.update(-4, 130).contact).toBe(false)
  })
  it('回杆距离相同时，击打速度决定力度，采样频率不改变力度', () => {
    function shot(ms: number, count: number) {
      const cue = new MouseStroke()
      let sample = cue.update(120, 500)
      for (let i = 1; i <= count; i++)
        sample = cue.update(120 - (120 * i) / count, 500 + (ms * i) / count)
      expect(sample.contact).toBe(true)
      return sample.power
    }
    expect(shot(450, 32)).toBeLessThan(shot(170, 32))
    expect(shot(170, 32)).toBe(shot(170, 6))
    expect(shot(50, 5)).toBe(100)
  })
  it('同速长拉比短拉更有力，试运杆只取最后一次后拉', () => {
    function shoot(distance: number, feint = false) {
      const cue = new MouseStroke()
      if (feint) {
        cue.update(170, 200)
        cue.update(16, 300)
      }
      cue.update(distance, 500)
      return cue.update(0, 500 + distance).power
    }
    expect(shoot(140)).toBeGreaterThan(shoot(45))
    expect(shoot(45, true)).toBe(shoot(45))
  })
  it('横屏、竖屏和鼠标可归一到相同行程', () => {
    const results = [
      [390, true],
      [844, true],
      [768, false],
    ].map(([h, touch]) => {
      const scale = dragScale(Number(h), Boolean(touch))
      const pixels = (0.8 * MAX_DRAG) / scale
      expect(pixels).toBeLessThan(Number(h) * 0.25)
      return Math.round(pixels * scale)
    })
    expect(new Set(results).size).toBe(1)
  })
  it('触屏轻滑即使末帧很快也不会变大力，长拉仍能满杆', () => {
    function touch(height: number, fraction: number, ms: number) {
      const stroke = new MouseStroke()
      const scale = dragScale(height, true)
      const draw = Math.round((MAX_DRAG * fraction) / scale)
      stroke.update(draw * scale, 100, true)
      return stroke.update(-3, 100 + ms, true).power
    }
    for (const height of [390, 844]) {
      expect(touch(height, 0.2, 10)).toBeLessThan(25)
      expect(touch(height, 0.6, 200)).toBeLessThan(touch(height, 0.6, 40))
      expect(touch(height, 1, 100)).toBeGreaterThanOrEqual(99)
    }
  })
  it('短暂停顿、重新回拉后丢弃早先的速度', () => {
    const cue = new MouseStroke()
    cue.update(135, 200)
    cue.update(42, 241)
    cue.update(81, 300)
    cue.update(21, 600)
    expect(cue.update(0, 730).power).toBeLessThan(15)
  })
})
