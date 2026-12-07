import { useId } from 'react'

export function Mark({ size = 34 }: { size?: number }) {
  // Each mark needs its own gradient ids: a hidden copy (e.g. the sidebar on mobile) would otherwise blank the others.
  const id = useId().replace(/:/g, '')
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" className="mark">
      <defs>
        <linearGradient id={`${id}a`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ffe3a3" />
          <stop offset=".55" stopColor="#f6b94c" />
          <stop offset="1" stopColor="#d9771f" />
        </linearGradient>
        <linearGradient id={`${id}b`} x1="0" y1="1" x2="1" y2="0">
          <stop offset="0" stopColor="#2dd4bf" />
          <stop offset="1" stopColor="#8b5cf6" />
        </linearGradient>
      </defs>
      <path d="M32 3 59 23 49 57H15L5 23Z" fill={`url(#${id}b)`} opacity=".9" />
      <path d="M32 11 51 25 44 50H20L13 25Z" fill={`url(#${id}a)`} />
      <path d="M32 11v39M13 25l19 8 19-8M20 50l12-17 12 17" stroke="#7a3d0a" strokeOpacity=".35" strokeWidth="2" fill="none" />
    </svg>
  )
}

export function Wordmark() {
  return (
    <span className="wordmark">
      <Mark />
      <span>Shape <b>Volley</b></span>
    </span>
  )
}
