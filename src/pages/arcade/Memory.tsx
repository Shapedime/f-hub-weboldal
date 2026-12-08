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
  { icon: '🗼', name: 'Jelzőtorony', sky: '#752d59', glow: '#ffc0cb' },
  { icon: '🧭', name: 'Iránytű', sky: '#5e461d', glow: '#fbea9d' },
  { icon: '🐠', name: 'Trópusi hal', sky: '#165965', glow: '#89e6fd' },
  { icon: '🛶', name: 'Kenu', sky: '#62413b', glow: '#ffd0a6' },
  { icon: '🪸', name: 'Korall', sky: '#692941', glow: '#ffac9e' },
  { icon: '⚓', name: 'Horgony', sky: '#233e60', glow: '#d8e6ff' },
]

const LEVELS = [
  { name: 'Part', pairs: 6, columns: 4, points: 330 },
  { name: 'Öböl', pairs: 8, columns: 4, points: 400 },
  { name: 'Nyílt víz', pairs: 12, columns: 6, points: 470 },
]
const DEEP_LEVELS = [
  { name: 'Zátony', pairs: 10, columns: 5, points: 330 },
  { name: 'Tengerfenék', pairs: 14, columns: 6, points: 400 },
  { name: 'Mélység', pairs: 18, columns: 6, points: 470 },
]

function shuffle(deck: number[]) {
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[deck[i], deck[j]] = [deck[j], deck[i]]
  }
  return deck
}

export default function Memory({ onEnd, mode = '' }: { onEnd: (score: number) => void; mode?: string }) {
  const [level, setLevel] = useState(0)
  const [points, setPoints] = useState(0)
  const [cleared, setCleared] = useState(false)
  const [expired, setExpired] = useState(false)
  const levels = mode === 'memory-deep' ? DEEP_LEVELS : LEVELS
  const last = level === levels.length - 1

  return (
    <div className="memory">
      <MemoryBoard key={level} level={level} rules={levels[level]} mode={mode}
        onClear={score => { setPoints(points + score); setCleared(true) }} onTimeout={() => setExpired(true)} />
      {expired && (
        <div className="memory-result" role="status">
          <strong>Lejárt a párkeresési idő. Az előző szintek pontszáma {points}.</strong>
          <button className="button primary" onClick={() => onEnd(points)}>Befejezem</button>
        </div>
      )}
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

function MemoryBoard({ level, rules, mode, onClear, onTimeout }: {
  level: number; rules: typeof LEVELS[number]; mode: string; onClear: (points: number) => void; onTimeout: () => void
}) {
  const [deck, setDeck] = useState(() => {
    const values = Array.from({ length: rules.pairs }, (_, i) => i)
    return shuffle([...values, ...values])
  })
  const [open, setOpen] = useState<number[]>([])
  const [found, setFound] = useState<Set<number>>(new Set())
  const [moves, setMoves] = useState(0)
  const [seconds, setSeconds] = useState(0)
  const [secondsLeft, setSecondsLeft] = useState(8)
  const [expired, setExpired] = useState(false)
  const started = useRef(0)
  const flipTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const locked = useRef(false)
  const nextPair = useRef(0)
  const finished = useRef(false)
  const onExpiry = useRef(onTimeout)
  useEffect(() => { onExpiry.current = onTimeout }, [onTimeout])
  const complete = found.size === rules.pairs

  useEffect(() => {
    started.current = performance.now()
    nextPair.current = started.current + 8000
    const timer = setInterval(() => {
      if (finished.current) return
      const current = performance.now()
      setSeconds(Math.floor((current - started.current) / 1000))
      if (mode === 'memory-sprint') {
        setSecondsLeft(Math.max(0, Math.ceil((nextPair.current - current) / 1000)))
        if (nextPair.current <= current) {
          finished.current = true
          clearTimeout(flipTimer.current)
          setExpired(true)
          onExpiry.current()
        }
      }
    }, 100)
    return () => clearInterval(timer)
  }, [mode])

  useEffect(() => () => clearTimeout(flipTimer.current), [])

  const flip = (i: number, timeStamp: number) => {
    if (finished.current || locked.current || open.includes(i) || found.has(deck[i])) return
    const next = [...open, i]
    setOpen(next)
    if (next.length < 2) return
    const [a, b] = next
    const matched = deck[a] === deck[b]
    if (matched) nextPair.current = timeStamp + 8000
    locked.current = true
    setMoves(moves + 1)
    flipTimer.current = setTimeout(() => {
      if (matched) {
        const updated = new Set(found).add(deck[a])
        setFound(updated)
        if (updated.size === rules.pairs) {
          finished.current = true
          const elapsed = (performance.now() - started.current) / 1000
          onClear(Math.max(60, Math.round(rules.points - (moves + 1 - rules.pairs) * 11 - elapsed * 2)))
        }
      } else if (mode === 'memory-shift') {
        const movable = deck.map((_, n) => n).filter(n => n !== a && n !== b && !found.has(deck[n]))
        if (movable.length >= 2) {
          const firstIndex = Math.floor(Math.random() * movable.length)
          const first = movable.splice(firstIndex, 1)[0]
          const second = movable.find(n => deck[n] !== deck[first])
          if (second !== undefined) {
            const changed = [...deck]
            ;[changed[first], changed[second]] = [changed[second], changed[first]]
            setDeck(changed)
          }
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
        {!complete && <span>{mode === 'memory-sprint' ? secondsLeft + ' mp a párra' : seconds + ' mp'}</span>}
      </div>
      <div className="memory-grid" style={{ '--columns': rules.columns } as CSSProperties}>
        {deck.map((id, i) => {
          const card = CARDS[id]
          const matched = found.has(id)
          const up = open.includes(i) || matched
          const label = up ? card.name + (matched ? ', megtalált pár' : '') : 'Lefordított kártya ' + (i + 1)
          return (
            <button key={i} className={'mem-card' + (up ? ' up' : '') + (matched ? ' found' : '')}
              onClick={event => flip(i, event.timeStamp)} aria-label={label} aria-disabled={expired || matched || open.length === 2 || up}>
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
