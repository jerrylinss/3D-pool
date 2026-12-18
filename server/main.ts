import { mkdirSync } from 'node:fs'
import { createPool } from './http'

const port = Number(process.env.PORT || 5188)
const origin = 'http://127.0.0.1:' + port
mkdirSync('data', { recursive: true, mode: 0o700 })
const pool = createPool('data/pool.sqlite', origin)
pool.http.listen(port, '127.0.0.1', () => console.log('好友房本机联调 ' + origin))
process.once('SIGINT', () => void pool.close())
process.once('SIGTERM', () => void pool.close())
