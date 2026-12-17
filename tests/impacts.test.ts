import { expect, it } from 'vitest'
import { impactSamples } from '../src/impacts'

it.each([44100, 48000])('%i Hz 杆头短击，进袋有延迟落底和衰减的回弹声', (rate) => {
  function render(kind: 'cue' | 'pot', speed: number) {
    const samples = new Float32Array(Math.ceil(rate * 0.33))
    impactSamples(samples, rate, kind, speed, () => 0.5)
    return (start: number, end: number) =>
      Math.max(...samples.slice(start * rate, end * rate).map(Math.abs))
  }
  const cue = render('cue', 4),
    pot = render('pot', 1)
  expect(cue(0, 0.01)).toBeGreaterThan(0.3)
  expect(cue(0.05, 0.33)).toBeLessThan(0.002)
  expect(pot(0, 0.01)).toBeGreaterThan(0.1)
  expect(pot(0.05, 0.08)).toBeLessThan(0.01)
  expect(pot(0.09, 0.11)).toBeGreaterThan(0.4)
  expect(pot(0.15, 0.17)).toBeGreaterThan(0.15)
  expect(pot(0.31, 0.33)).toBeLessThan(0.002)
  expect(render('pot', 6)(0.06, 0.08)).toBeGreaterThan(0.4)
})
