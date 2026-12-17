import { expect, it } from 'vitest'
import { contactClip } from '../src/impacts'

it('按碰撞速度选择击杆、碰球、进袋录音', () => {
  expect([1, 6].map((v) => contactClip('cue', v))).toEqual(['cueSoft', 'cueFirm'])
  expect([0.3, 2, 5].map((v) => contactClip('ball', v))).toEqual(['ballSoft', 'ball', 'ballFirm'])
  expect([0, 3].map((v) => contactClip('pot', v))).toEqual(['pocket', 'pocketFast'])
  expect(contactClip('rail', 3)).toBe('cueSoft')
})
