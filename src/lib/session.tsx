import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { api, type ChatMessage, type Me, type Notice, type PublicUser } from './api'
import { showNotification } from './notify'
import { SessionContext, type Session, type SiteConfig, type Toast, type ToastKind } from './session-context'
import type { Equipment } from './shop'

interface SyncResult {
  user: Me
  messages: ChatMessage[]
  deleted: number[]
  notifications: Notice[]
  unread: number
  online: PublicUser[]
  announcement: string
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false)
  const [user, setUserState] = useState<Me | null>(null)
  const [config, setConfig] = useState<SiteConfig | null>(null)
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [notifications, setNotifications] = useState<Notice[]>([])
  const [unread, setUnread] = useState(0)
  const [online, setOnline] = useState<PublicUser[]>([])
  const [toasts, setToasts] = useState<Toast[]>([])
  const [welcome, setWelcome] = useState(false)
  const lastMessage = useRef(-1)
  const lastNotice = useRef(-1)
  const userId = useRef<number | null>(null)
  const syncing = useRef(false)
  const balanceRevision = useRef(0)
  const equipmentRevision = useRef(0)

  const dismissToast = useCallback((id: number) => setToasts(list => list.filter(t => t.id !== id)), [])
  const toast = useCallback((kind: ToastKind, title: string, body?: string) => {
    const id = Date.now() + Math.random()
    setToasts(list => [...list.slice(-3), { id, kind, title, body }])
    setTimeout(() => dismissToast(id), kind === 'error' ? 6000 : 4500)
  }, [dismissToast])

  const reset = useCallback(() => {
    lastMessage.current = -1
    lastNotice.current = -1
    setMessages([])
    setNotifications([])
    setUnread(0)
    setOnline([])
  }, [])

  const setUser = useCallback((next: Me | null) => {
    if ((next?.id ?? null) !== userId.current) reset()
    if (!next) setWelcome(false)
    userId.current = next?.id ?? null
    setUserState(next)
  }, [reset])

  const beginSession = useCallback((next: Me) => {
    setUser(next)
    setWelcome(true)
  }, [setUser])
  const closeWelcome = useCallback(() => setWelcome(false), [])

  const setBalance = useCallback((coins: number) => {
    balanceRevision.current++
    setUserState(u => (u && u.coins !== coins ? { ...u, coins } : u))
  }, [])

  const setEquipment = useCallback((equipment: Equipment) => {
    equipmentRevision.current++
    setUserState(u => u ? { ...u, equipment } : u)
  }, [])

  const refresh = useCallback(async () => {
    try {
      const data = await api<SiteConfig & { user: Me | null }>('config')
      const { user: me, ...site } = data
      setConfig(site)
      setUser(me)
    } catch {
      setConfig(c => c ?? { googleClientId: '', announcement: '', startingCoins: 1000, dailyBase: 200, achievements: {} })
    } finally {
      setReady(true)
    }
  }, [setUser])

  const sync = useCallback(async () => {
    if (userId.current === null || syncing.current) return
    syncing.current = true
    const revision = balanceRevision.current
    const equipmentAtStart = equipmentRevision.current
    try {
      const first = lastMessage.current < 0
      const data = await api<SyncResult>('sync', { after: lastMessage.current, nAfter: lastNotice.current })
      if (data.user.id !== userId.current) return
      const keepBalance = revision !== balanceRevision.current
      const keepEquipment = equipmentAtStart !== equipmentRevision.current
      setUserState(current => (keepBalance || keepEquipment) && current?.id === data.user.id
        ? { ...data.user, coins: keepBalance ? current.coins : data.user.coins,
          equipment: keepEquipment ? current.equipment : data.user.equipment }
        : data.user)
      setOnline(data.online)
      setUnread(data.unread)
      setConfig(c => (c ? { ...c, announcement: data.announcement } : c))
      if (data.messages.length || data.deleted.length) {
        setMessages(list => {
          const known = new Set(list.map(m => m.id))
          const gone = new Set(data.deleted)
          return [...list, ...data.messages.filter(m => !known.has(m.id))]
            .map(m => (gone.has(m.id) ? { ...m, deleted: true, body: '' } : m))
            .slice(-400)
        })
      }
      if (data.messages.length) {
        lastMessage.current = Math.max(lastMessage.current, ...data.messages.map(m => m.id))
        if (!first && document.hidden) {
          const fresh = data.messages.filter(m => m.user?.id !== data.user.id && m.kind === 'user')
          const last = fresh.at(-1)
          if (last && fresh.length === 1)
            showNotification(`${last.user?.displayName ?? 'Shape Volley'} a chatben`, last.body, '#/chat')
          else if (last)
            showNotification(`${fresh.length} új chatüzenet`, `${last.user?.displayName}: ${last.body}`, '#/chat')
        }
      } else if (first) {
        lastMessage.current = 0
      }
      if (data.notifications.length) {
        const firstNotes = lastNotice.current < 0
        lastNotice.current = Math.max(lastNotice.current, ...data.notifications.map(n => n.id))
        setNotifications(list => {
          const known = new Set(list.map(n => n.id))
          return [...data.notifications.filter(n => !known.has(n.id)), ...list].sort((a, b) => b.id - a.id).slice(0, 50)
        })
        if (!firstNotes) {
          for (const n of data.notifications) {
            toast(n.kind === 'gift' || n.kind === 'achievement' ? 'win' : 'info', n.title, n.body)
            if (document.hidden) showNotification(n.title, n.body, n.link)
          }
        }
      } else if (lastNotice.current < 0) {
        lastNotice.current = 0
      }
    } catch (error) {
      if ((error as { status?: number }).status === 401) setUser(null)
    } finally {
      syncing.current = false
    }
  }, [setUser, toast])

  // eslint-disable-next-line react-hooks/set-state-in-effect -- loads the session once on start
  useEffect(() => { refresh() }, [refresh])

  useEffect(() => {
    if (!user?.id) return
    sync()
    let timer = 0
    const loop = () => {
      timer = window.setTimeout(async () => {
        await sync()
        loop()
      }, document.hidden ? 9000 : 2500)
    }
    loop()
    const wake = () => { if (!document.hidden) sync() }
    document.addEventListener('visibilitychange', wake)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', wake)
    }
  }, [user?.id, sync])

  const logout = useCallback(async () => {
    try { await api('auth.logout') } finally { setUser(null) }
  }, [setUser])

  const markRead = useCallback(async () => {
    setUnread(0)
    setNotifications(list => list.map(n => ({ ...n, read: true })))
    try { await api('notifications.read') } catch { /* retried on next sync */ }
  }, [])

  const addMessage = useCallback((message: ChatMessage) => {
    setMessages(list => (list.some(m => m.id === message.id) ? list : [...list, message]))
  }, [])

  const loadOlder = useCallback(async () => {
    const oldest = messages[0]?.id
    if (!oldest) return false
    const data = await api<{ messages: ChatMessage[] }>('chat.history', { before: oldest })
    setMessages(list => {
      const known = new Set(list.map(m => m.id))
      return [...data.messages.filter(m => !known.has(m.id)), ...list]
    })
    return data.messages.length > 0
  }, [messages])

  const value: Session = useMemo(() => ({
    ready, user, config, messages, notifications, unread, online, toasts, welcome,
    setUser, beginSession, closeWelcome, setBalance, setEquipment, refresh, sync, logout, toast, dismissToast, markRead, addMessage, loadOlder,
  }), [ready, user, config, messages, notifications, unread, online, toasts, welcome, setUser, beginSession, closeWelcome,
    setBalance, setEquipment, refresh, sync, logout, toast, dismissToast, markRead, addMessage, loadOlder])

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>
}
