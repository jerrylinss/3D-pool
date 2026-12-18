import { onMounted, onBeforeUnmount, shallowReactive } from 'vue'
import type { Socket } from 'socket.io-client'
import {
  defaultRules,
  type Aim,
  type Entry,
  type Action,
  type State,
  type Ticket,
  type Seat,
} from '../shared/room'

export const hasRooms = import.meta.env.MODE === 'online'
const storage = 'pool.seat'
export function useRoom(apply: (state: State, first: boolean) => void, exit: () => void) {
  let socket: Socket | undefined
  let lineKey = 0
  let lastFrame = '',
    sentAt = -Infinity
  const net = shallowReactive({
    draft: defaultRules,
    remote: null as Aim | null,
    receivedAt: 0,
    line: null as { key: number; seat: Seat; id: number } | null,
    open: false,
    ticket: null as Ticket | null,
    state: null as State | null,
    pending: false,
    connected: false,
    error: '',
    get active(): boolean {
      return !!this.state?.match
    },
    get paused(): boolean {
      return !this.connected || !this.state?.present.every(Boolean)
    },
    get waiting(): boolean {
      return (
        this.active &&
        (this.paused || this.pending || this.ticket?.seat !== this.state?.match?.turn)
      )
    },
    get invitation(): string {
      const t = this.ticket
      return t?.invite && !this.state?.joined
        ? location.origin + '/#join=' + t.id + '.' + t.invite
        : ''
    },
  })
  function remember() {
    try {
      if (net.ticket) sessionStorage.setItem(storage, JSON.stringify(net.ticket))
      else sessionStorage.removeItem(storage)
    } catch {
      /* no automatic recovery without browser storage */
    }
  }
  function clear(reason = '') {
    socket?.removeAllListeners().disconnect()
    socket = undefined
    if (net.active) exit()
    net.remote = net.line = null
    net.ticket = net.state = null
    net.connected = net.pending = false
    net.error = reason
    net.open = !!reason
    remember()
  }
  function leave() {
    if (net.ticket) socket?.emit('leave')
    clear()
  }
  async function enter(entry: Entry) {
    if (import.meta.env.MODE !== 'online' || net.pending || net.ticket) return
    net.open = net.pending = true
    net.error = ''
    try {
      const { io } = await import('socket.io-client')
      if (!net.open) return
      const client = io({ transports: ['websocket'], reconnectionAttempts: 12, forceNew: true })
      socket = client
      client.on('connect', () => {
        const t = net.ticket
        client
          .timeout(6000)
          .emit(
            'enter',
            t ? { type: 'resume', id: t.id, token: t.token } : entry,
            (err: Error | null, reply: Ticket | string) => {
              if (client !== socket || !client.connected) return
              if (err || typeof reply === 'string')
                return clear(err ? '连接超时，请重试' : String(reply))
              net.ticket = { ...reply, invite: reply.invite ?? t?.invite }
              remember()
              net.connected = true
              net.pending = false
              net.error = ''
              if (entry.type === 'join') history.replaceState(null, '', location.pathname)
            },
          )
      })
      client.on('state', (data: State) => {
        if (!net.ticket || data.id !== net.ticket.id) return
        const first = !net.active
        net.receivedAt = performance.now()
        net.remote = null
        lastFrame = ''
        net.state = data
        if (data.joined && net.ticket.invite) {
          net.ticket = { ...net.ticket, invite: undefined }
          remember()
        }
        if (data.match) {
          net.open = false
          apply(data, first)
        }
      })
      client.on('aim', (a: Aim) => {
        if (
          net.active &&
          net.state?.revision === a.revision &&
          net.state?.match?.turn !== net.ticket?.seat
        )
          net.remote = a
      })
      client.on('line', ({ id, seat }: { id: number; seat: Seat }) => {
        net.line = { key: ++lineKey, id, seat }
      })
      client.on('closed', () => clear('房间已结束，请重新建房'))
      client.on('disconnect', (reason) => {
        net.connected = net.pending = false
        if (reason === 'io server disconnect') clear('座位已在其他页面恢复或连接已关闭')
      })
      client.on('connect_error', () => {
        if (!net.ticket) clear('无法连接对局服务，请检查网络')
      })
      client.io.on('reconnect_failed', () => {
        if (socket === client) net.error = '重连失败，请刷新当前页面'
      })
    } catch {
      clear('无法加载联机服务，请刷新重试')
    }
  }
  function send(action: Action) {
    if (!net.state || !socket?.connected || net.pending || net.paused) return
    net.error = ''
    net.pending = true
    const client = socket
    client
      .timeout(6000)
      .emit(
        'action',
        { revision: net.state.revision, action },
        (err: Error | null, reason: string) => {
          if (client !== socket) return
          net.pending = false
          if (err && client.connected) client.disconnect().connect()
          else net.error = reason || ''
        },
      )
  }
  function broadcast(aim: Aim, now: number) {
    if (!socket?.connected || now - sentAt < 50) return
    const frame = JSON.stringify(aim)
    if (frame === lastFrame && now - sentAt < 800) return
    sentAt = now
    lastFrame = frame
    socket.volatile.emit('aim', aim)
  }
  function say(id: number) {
    if (socket?.connected && net.active && !net.paused) socket.emit('line', id)
  }
  function ready() {
    if (net.state) send({ type: 'ready', guide: net.state.guide })
  }
  function openInvitation() {
    if (!hasRooms || net.ticket || net.pending) return
    const match = location.hash.match(/^#join=([a-f0-9]{20})\.([a-f0-9]{48})$/)
    let ticket: Ticket | undefined
    try {
      ticket = JSON.parse(sessionStorage.getItem(storage) || 'null')
    } catch {
      /* empty seat */
    }
    if (match && ticket?.id !== match[1])
      void enter({ type: 'join', id: match[1], invite: match[2] })
    else if (ticket) {
      if (match) history.replaceState(null, '', location.pathname)
      void enter({ type: 'resume', id: ticket.id, token: ticket.token })
      net.ticket = ticket
    }
  }
  onMounted(() => {
    if (!hasRooms) return
    openInvitation()
    window.addEventListener('hashchange', openInvitation)
  })
  onBeforeUnmount(() => {
    window.removeEventListener('hashchange', openInvitation)
    socket?.disconnect()
  })
  return { net, enter, leave, send, ready, broadcast, say }
}
