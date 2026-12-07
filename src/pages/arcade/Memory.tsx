import { useEffect, useRef, useState } from 'react'

function shuffle() {
  const cards = [...SHAPES.keys(), ...SHAPES.keys()]
  for (let i = cards.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [cards[i], cards[j]] = [cards[j], cards[i]] }
  return cards
}

const SHAPES: { d: string; color: string }[] = [
  { d: 'M50 15a35 35 0 1 1 0 70a35 35 0 1 1 0-70Z', color: '#f472b6' },
  { d: 'M20 20h60v60H20Z', color: '#60a5fa' },
  { d: 'M50 14 86 82H14Z', color: '#34d399' },
  { d: 'M50 10 90 50 50 90 10 50Z', color: '#f6cc78' },
  { d: 'M50 10l11 26 28 3-21 19 6 28-24-15-24 15 6-28-21-19 28-3Z', color: '#a78bfa' },
  { d: 'M30 15h40l20 35-20 35H30L10 50Z', color: '#fb923c' },
  { d: 'M50 85 15 50a20 20 0 0 1 35-25 20 20 0 0 1 35 25Z', color: '#f87171' },
  { d: 'M40 10h20v30h30v20H60v30H40V60H10V40h30Z', color: '#2dd4bf' },
]

export default function Memory({ onEnd }: { onEnd: (score: number) => void }) {
  const [deck] = useState(shuffle)
  const [open, setOpen] = useState<number[]>([])
  const [found, setFound] = useState<Set<number>>(new Set())
  const [moves, setMoves] = useState(0)
  const [seconds, setSeconds] = useState(0)
  const started = useRef(0)
  const finished = useRef(false)

  useEffect(() => {
    started.current = performance.now()
    const t = setInterval(() => setSeconds(Math.floor((performance.now() - started.current) / 1000)), 250)
    return () => clearInterval(t)
  }, [])

  const flip = (i: number) => {
    if (open.length === 2 || open.includes(i) || found.has(deck[i])) return
    const next = [...open, i]
    setOpen(next)
    if (next.length === 2) {
      setMoves(m => m + 1)
      const [a, b] = next
      if (deck[a] === deck[b]) {
        const all = new Set(found).add(deck[a])
        setTimeout(() => {
          setFound(all)
          setOpen([])
          if (all.size === SHAPES.length && !finished.current) {
            finished.current = true
            const secs = (performance.now() - started.current) / 1000
            setTimeout(() => onEnd(Math.max(100, Math.round(1200 - (moves + 1) * 30 - secs * 8))), 500)
          }
        }, 350)
      } else {
        setTimeout(() => setOpen([]), 750)
      }
    }
  }

  return (
    <div className="memory">
      <div className="memory-hud"><b>{moves} lépés</b><b>{found.size}/8 pár</b><b>{seconds} mp</b></div>
      <div className="memory-grid">
        {deck.map((shape, i) => {
          const up = open.includes(i) || found.has(shape)
          return (
            <button key={i} className={'mem-card' + (up ? ' up' : '') + (found.has(shape) ? ' found' : '')} onClick={() => flip(i)} aria-label={up ? 'felfordított kártya' : 'lefordított kártya'}>
              <span className="mem-inner">
                <span className="mem-back" />
                <span className="mem-front"><svg viewBox="0 0 100 100"><path d={SHAPES[shape].d} fill={SHAPES[shape].color} /></svg></span>
              </span>
            </button>
          )
        })}
      </div>
    </div>
  )
}
