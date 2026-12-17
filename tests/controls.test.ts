import { describe, expect, it } from 'vitest'
import { intent, MouseStroke, DRAW_LENGTH, REST_GAP } from '../src/stroke'

describe('鼠标运杆', () => {
  it('用累计位移区分手抖、转向和后拉', () => {
    for (const [dx, dy] of [
      [1, 1],
      [4, 2],
      [-2, 6],
      [5, 7],
    ])
      expect(intent(dx, dy, false)).toBe('pending')
    expect(intent(5, 10, false)).toBe('power')
    expect(intent(-17, 2, false)).toBe('rotate')
    expect(intent(3, 0, true)).toBe('rotate')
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
  it('短暂停顿、重新回拉后丢弃早先的速度', () => {
    const cue = new MouseStroke()
    cue.update(135, 200)
    cue.update(42, 241)
    cue.update(81, 300)
    cue.update(21, 600)
    expect(cue.update(0, 730).power).toBeLessThan(15)
  })
})
