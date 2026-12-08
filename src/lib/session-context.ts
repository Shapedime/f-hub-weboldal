import { createContext, useContext } from 'react'
import type { ChatMessage, Me, Notice, PublicUser } from './api'
import type { Equipment } from './shop'

export interface Achievement {
  icon: string
  title: string
  description: string
  bonus: number
}

export interface SiteConfig {
  googleClientId: string
  announcement: string
  startingCoins: number
  dailyBase: number
  volley?: { chapters: number[]; onlineWin: number; onlineDaily: number }
  achievements: Record<string, Achievement>
}

export type ToastKind = 'info' | 'success' | 'error' | 'win'

export interface Toast {
  id: number
  kind: ToastKind
  title: string
  body?: string
}

export interface Session {
  ready: boolean
  user: Me | null
  config: SiteConfig | null
  messages: ChatMessage[]
  notifications: Notice[]
  unread: number
  online: PublicUser[]
  toasts: Toast[]
  welcome: boolean
  setUser: (user: Me | null) => void
  beginSession: (user: Me) => void
  closeWelcome: () => void
  setBalance: (coins: number) => void
  setEquipment: (equipment: Equipment) => void
  refresh: () => Promise<void>
  sync: () => Promise<void>
  logout: () => Promise<void>
  toast: (kind: ToastKind, title: string, body?: string) => void
  dismissToast: (id: number) => void
  markRead: () => Promise<void>
  addMessage: (message: ChatMessage) => void
  loadOlder: () => Promise<boolean>
}

export const SessionContext = createContext<Session | null>(null)

export function useSession() {
  const session = useContext(SessionContext)
  if (!session) throw new Error('SessionProvider missing')
  return session
}
