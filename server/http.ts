import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { attachRooms } from './rooms'

export function createPool(filename: string, origin: string) {
  const http = createServer(async (req, res) => {
    const url = req.url?.split('?')[0] ?? ''
    if (req.method !== 'GET' && req.method !== 'HEAD') return res.writeHead(405).end()
    if (url === '/api/health') {
      try {
        if (rooms.health())
          return res.writeHead(200, { 'Content-Type': 'application/json' }).end('{"ok":true}')
      } catch {
        /* avoid leaking DB paths */
      }
      return res.writeHead(503).end()
    }
    const path = url === '/' ? '/index.html' : url
    if (!/^\/(index\.html|rack\.svg|assets\/[\w.-]+\.(css|js|svg|wav))$/.test(path))
      return res.writeHead(404).end()
    try {
      const body = await readFile('dist-online' + path)
      const type = path.endsWith('.js')
        ? 'text/javascript'
        : path.endsWith('.css')
          ? 'text/css'
          : path.endsWith('.svg')
            ? 'image/svg+xml'
            : path.endsWith('.wav')
              ? 'audio/wav'
              : 'text/html'
      res.writeHead(200, {
        'Content-Type': type,
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'no-referrer',
      })
      res.end(body)
    } catch {
      res.writeHead(404).end()
    }
  })
  const rooms = attachRooms(http, filename, origin)
  return { http, close: rooms.close }
}
