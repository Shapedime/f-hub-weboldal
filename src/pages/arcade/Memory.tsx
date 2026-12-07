import { useEffect, useRef, useState, type CSSProperties } from 'react'

const CARDS = [
  { icon: '🏐', name: 'Röplabda', sky: '#094557', glow: '#9de3f7' },
  { icon: '🌊', name: 'Hullámtörő', sky: '#164e63', glow: '#67e8f9' },
  { icon: '🏝️', name: 'Pálmasziget', sky: '#135552', glow: '#5eead4' },
  { icon: '🧃', name: 'Gyümölcslé', sky: '#752d59', glow: '#f9a8d4' },
  { icon: '🏆', name: 'Aranykupa', sky: '#6f4130', glow: '#fde68a' },
  { icon: '🪁', name: 'Papírsárkány', sky: '#473887', glow: '#c4b5fd' },
  { icon: '🎧', name: 'Fejhallgató', sky: '#6c2b43', glow: '#fda4af' },
  { icon: '🛟', name: 'Mentőöv', sky: '#76361d', glow: '#fdba74' },
  { icon: '🐚', name: 'Kagyló', sky: '#6e4358', glow: '#fecdd3' },
  { icon: '🦀', name: 'Homoki rák', sky: '#7c333d', glow: '#fca5a5' },
  { icon: '⛵', name: 'Vitorlás', sky: '#163f7a', glow: '#93c5fd' },
  { icon: '🪼', name: 'Medúza', sky: '#47317d', glow: '#ddd6fe' },
]

const LEVELS = [
  { name: 'Part', pairs: 6, columns: 4, points: 330 },
  { name: 'Öböl', pairs: 8, columns: 4, points: 400 },
  { name: 'Nyílt víz', pairs: 12, columns: 6, points: 470 },
]

function shuffle(pairs: number) {
  const values = Array.from({ length: pairs }, (_, i) => i)
  const deck = [...values, ...values]
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[deck[i], deck[j]] = [deck[j], deck[i]]
  }
  return deck
}

export default function Memory({ onEnd }: { onEnd: (score: number) => void }) {
  const [level, setLevel] = useState(0)
  const [points, setPoints] = useState(0)
  const [cleared, setCleared] = useState(false)
  const last = level === LEVELS.length - 1

  return (
    <div className="memory">
      <MemoryBoard key={level} level={level} onClear={score => { setPoints(points + score); setCleared(true) }} />
      {cleared && (
        <div className="memory-result" role="status">
          <strong>{last ? 'Mindhárom szint kész!' : 'Szint teljesítve!'} · {points} pont</strong>
          <div className="row">
            {!last && <button className="button primary" onClick={() => { setCleared(false); setLevel(level + 1) }}>Következő szint</button>}
            <button className={'button' + (last ? ' primary' : '')} onClick={() => onEnd(points)}>Befejezem</button>
          </div>
        </div>
      )}
    </div>
  )
}

function MemoryBoard({ level, onClear }: { level: number; onClear: (points: number) => void }) {
  const rules = LEVELS[level]
  const [deck] = useState(() => shuffle(rules.pairs))
  const [open, setOpen] = useState<number[]>([])
  const [found, setFound] = useState<Set<number>>(new Set())
  const [moves, setMoves] = useState(0)
  const [seconds, setSeconds] = useState(0)
  const started = useRef(0)
  const flipTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const locked = useRef(false)
  const complete = found.size === rules.pairs

  useEffect(() => {
    started.current = performance.now()
    const timer = setInterval(() => setSeconds(Math.floor((performance.now() - started.current) / 1000)), 250)
    return () => clearInterval(timer)
  }, [])

  useEffect(() => () => clearTimeout(flipTimer.current), [])

  const flip = (i: number) => {
    if (locked.current || open.includes(i) || found.has(deck[i])) return
    const next = [...open, i]
    setOpen(next)
    if (next.length < 2) return
    const [a, b] = next
    const matched = deck[a] === deck[b]
    locked.current = true
    setMoves(moves + 1)
    flipTimer.current = setTimeout(() => {
      if (matched) {
        const updated = new Set(found).add(deck[a])
        setFound(updated)
        if (updated.size === rules.pairs) {
          const elapsed = (performance.now() - started.current) / 1000
          onClear(Math.max(60, Math.round(rules.points - (moves + 1 - rules.pairs) * 11 - elapsed * 2)))
        }
      }
      setOpen([])
      locked.current = false
    }, matched ? 510 : 800)
  }

  return (
    <>
      <div className="memory-hud">
        <b>{level + 1}/{LEVELS.length} · {rules.name}</b>
        <span>{moves} lépés</span><span>{found.size}/{rules.pairs} pár</span>
        {!complete && <span>{seconds} mp</span>}
      </div>
      <div className="memory-grid" style={{ '--columns': rules.columns } as CSSProperties}>
        {deck.map((id, i) => {
          const card = CARDS[id]
          const matched = found.has(id)
          const up = open.includes(i) || matched
          const label = up ? card.name + (matched ? ', megtalált pár' : '') : 'Lefordított kártya ' + (i + 1)
          return (
            <button key={i} className={'mem-card' + (up ? ' up' : '') + (matched ? ' found' : '')}
              onClick={() => flip(i)} aria-label={label} aria-disabled={matched || open.length === 2 || up}>
              <span className="mem-inner" aria-hidden="true">
                <span className="mem-back" />
                <span className="mem-front" style={{ '--sky': card.sky, '--glow': card.glow } as CSSProperties}>
                  <span className="mem-icon">{card.icon}</span>
                  <span className="mem-title">{card.name}</span>
                </span>
              </span>
            </button>
          )
        })}
      </div>
    </>
  )
}
