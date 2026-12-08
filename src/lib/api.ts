import type { Equipment } from './shop'

export type Role = 'user' | 'admin'

export interface PublicUser {
  id: number
  username: string
  displayName: string
  role: Role
  accent: string
  avatar: string
  online?: boolean
}

export interface Me extends PublicUser {
  email: string | null
  coins: number
  bio: string
  hasPassword: boolean
  equipment?: Equipment
  google: boolean
  dailyReady: boolean
  dailyStreak: number
  mutedUntil: number
  muted: boolean
}

export interface ChatMessage {
  id: number
  kind: 'user' | 'system'
  body: string
  deleted: boolean
  at: number
  user: (PublicUser & { avatar: string }) | null
}

export interface Notice {
  id: number
  kind: string
  title: string
  body: string
  link: string
  read: boolean
  at: number
}

export class ApiError extends Error {
  status: number
  constructor(message: string, status: number) {
    super(message)
    this.status = status
  }
}

const base = import.meta.env.BASE_URL

export function asset(path: string) {
  return path ? base + path : ''
}

export async function api<T = Record<string, unknown>>(action: string, body: object = {}, timeoutMs = 0): Promise<T> {
  const controller = timeoutMs ? new AbortController() : undefined
  const timer = controller && window.setTimeout(() => controller.abort(), timeoutMs)
  try {
    let res: Response
    try {
      res = await fetch(`${base}api/index.php?a=${action}`, {
        method: 'POST',
        credentials: 'same-origin',
        signal: controller?.signal,
        headers: { 'Content-Type': 'application/json', 'X-SV': '1' },
        body: JSON.stringify(body),
      })
    } catch {
      throw new ApiError('Nincs kapcsolat a szerverrel.', 0)
    }
    let data: unknown = null
    try { data = await res.json() } catch {
      if (controller?.signal.aborted) throw new ApiError('Nincs kapcsolat a szerverrel.', 0)
    }
    if (!res.ok) {
      const message = (data as { error?: string } | null)?.error || `Szerverhiba (${res.status}).`
      throw new ApiError(message, res.status)
    }
    return data as T
  } finally {
    window.clearTimeout(timer)
  }
}
