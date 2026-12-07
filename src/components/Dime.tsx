import { useEffect, useRef, useState } from 'react'
import { dime } from '../lib/format'

export function DimeIcon({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" className="dime-icon">
      <path d="M12 2 21 9l-3.4 12H6.4L3 9Z" fill="#f6cc78" />
      <path d="M12 5.5 17.6 10l-2.2 8H8.6l-2.2-8Z" fill="#ffe7ad" />
      <path d="M12 5.5V18M6.4 10 12 13l5.6-3" stroke="#b7791f" strokeWidth="1.2" fill="none" />
    </svg>
  )
}

/** A number that counts towards its new value. */
export function Counter({ value }: { value: number }) {
  const [shown, setShown] = useState(value)
  const from = useRef(value)
  useEffect(() => {
    const start = performance.now()
    const begin = from.current
    let frame = 0
    const tick = (t: number) => {
      const p = Math.min(1, (t - start) / 700)
      const eased = 1 - Math.pow(1 - p, 3)
      const next = Math.round(begin + (value - begin) * eased)
      from.current = next
      setShown(next)
      if (p < 1) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [value])
  return <>{dime(shown)}</>
}

export function Amount({ value, size }: { value: number; size?: number }) {
  return <span className="amount"><DimeIcon size={size} />{dime(value)}</span>
}
