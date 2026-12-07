import type { CSSProperties } from 'react'
import { asset } from '../lib/api'

interface Props {
  user: { displayName: string; avatar: string; accent: string; online?: boolean } | null | undefined
  size?: number
  ring?: boolean
}

export function Avatar({ user, size = 36, ring }: Props) {
  const initials = (user?.displayName || '?').trim().split(/\s+/).map(p => p[0]).join('').slice(0, 2).toUpperCase()
  const style = { width: size, height: size, '--accent': user?.accent || '#f6cc78', fontSize: size * 0.38 } as CSSProperties
  return (
    <span className={'avatar' + (ring ? ' ring' : '')} style={style}>
      {user?.avatar ? <img src={asset(user.avatar)} alt="" loading="lazy" /> : <span>{initials}</span>}
      {user?.online && <i className="online-dot" aria-label="online" />}
    </span>
  )
}
