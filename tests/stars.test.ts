import { describe, expect, it, vi } from 'vitest'
import { PerspectiveCamera, Scene, Texture } from 'three'
import { pocketStars } from '../src/scene/stars'
import { ball, geometry } from '../src/model'
import { events, step } from '../src/physics'

vi.mock('../src/scene/materials', () => ({ canvas: () => new Texture() }))

describe('袋口星光', () => {
  it.each([8, 9] as const)('%s 号桌同时落袋，按袋心和球号各发一次事件', (table) => {
    const { pockets } = geometry(table)
    const balls = pockets.map((p, id) => ball(id, p.x * 0.995, p.z * 0.995))
    const shot = events()
    const hits: unknown[] = []
    for (let i = 0; i < 120; i++) {
      step(balls, table, shot, (kind, _, x, z, id) => {
        if (kind === 'pot') hits.push({ id, x, z })
      })
    }
    expect(hits).toEqual(pockets.map(({ x, z }, id) => ({ id, x, z })))
    expect(shot.pots).toEqual([0, 1, 2, 3, 4, 5])
  })
  it('各簇星光独立播放，暂停时定格，结束后复用并可在重开时清除', () => {
    const scene = new Scene()
    const camera = new PerspectiveCamera(48, 1.8)
    camera.position.set(0, 1, 2)
    const stars = pocketStars(scene)
    stars.burst(0.68, 0)
    stars.update(0.21, camera, 768)
    const first = scene.children[0]
    expect(first.position.x).toBe(0.68)
    expect(first.children.filter((s) => s.visible)).toHaveLength(7)
    const position = first.children[1].position.clone()
    stars.update(0, camera, 768)
    expect(first.children[1].position).toEqual(position)
    stars.burst(-0.68, 0)
    stars.update(0.51, camera, 768)
    expect(first.visible).toBe(false)
    expect(scene.children[1].visible).toBe(true)
    stars.burst(0.64, 1.27)
    stars.update(0.05, camera, 768)
    expect(scene.children).toHaveLength(2)
    expect(first.position.z).toBe(1.27)
    expect(first.visible).toBe(true)
    stars.clear()
    expect(scene.children.some((g) => g.visible)).toBe(false)
  })
})
