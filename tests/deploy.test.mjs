import { spawnSync, execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { expect, it, vi } from 'vitest'
import { verifyPublic } from '../scripts/bt.mjs'

const script = fileURLToPath(new URL('../scripts/bt.mjs', import.meta.url))

it('从发布机校验 IP 首页和资源，拒绝替代页面和错误响应', async () => {
  const expected = createHash('sha256').update('game').digest('hex')
  const site = { ip: '203.0.113.1', hashes: { 'index.html': expected, 'rack.svg': expected } }
  const fetch = vi.spyOn(globalThis, 'fetch')
  try {
    fetch.mockImplementation(async () => new Response('game'))
    expect(await verifyPublic(site)).toBe('http://203.0.113.1/')
    expect(fetch.mock.calls.map(([url]) => url)).toEqual([
      'http://203.0.113.1/',
      'http://203.0.113.1/rack.svg',
    ])
    expect(fetch.mock.calls[0][1].redirect).toBe('error')
    fetch.mockResolvedValueOnce(new Response('placeholder'))
    await expect(verifyPublic(site)).rejects.toThrow(/内容不匹配/)
    fetch.mockResolvedValueOnce(new Response('blocked', { status: 403 }))
    await expect(verifyPublic(site)).rejects.toThrow(/HTTP 403/)
  } finally {
    fetch.mockRestore()
  }
})

const run = (cwd, target, ...args) =>
  spawnSync(process.execPath, [script, ...args, '--dry-run'], {
    cwd,
    encoding: 'utf8',
    env: { ...process.env, BT_SSH: target, BT_PUBLIC_IP: '', BT_IP_READY: 'no' },
  })

it('回滚预演不依赖本地构建，并拒绝将 SSH 选项当作主机', () => {
  expect(run(tmpdir(), 'my-server', 'rollback').status).toBe(0)
  expect(run(tmpdir(), '-V', 'rollback').status).toBe(1)
  expect(run(tmpdir(), 'user@host', 'delete').status).toBe(1)
})

it('尚未确认接入条件时，公网命令在读取发布包和建立 SSH 连接前终止', () => {
  const result = spawnSync(process.execPath, [script, 'deploy-ip'], {
    cwd: tmpdir(),
    encoding: 'utf8',
    env: { ...process.env, BT_SSH: 'my-server', BT_PUBLIC_IP: '203.0.113.1', BT_IP_READY: 'no' },
  })
  expect(result.status).toBe(1)
  expect(result.stderr).toContain('BT_IP_READY=yes')
})

it.skipIf(process.platform !== 'win32')('宝塔发布只接受站点静态文件', () => {
  const dir = mkdtempSync(join(tmpdir(), 'cnpool-bt-'))
  try {
    mkdirSync(join(dir, 'dist/assets'), { recursive: true })
    for (const path of ['index.html', 'rack.svg', 'assets/index-A1.js', 'assets/index-B2.css']) {
      writeFileSync(join(dir, 'dist', path), 'test')
    }
    const pack = () => {
      execFileSync('tar.exe', ['-a', '-cf', 'cnpool-static.zip', '-C', 'dist', '.'], { cwd: dir })
      return run(dir, 'user@host', 'deploy')
    }
    expect(pack().stdout).toContain('SHA-256')
    writeFileSync(join(dir, 'dist/.env'), 'test')
    expect(pack().status).toBe(1)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
