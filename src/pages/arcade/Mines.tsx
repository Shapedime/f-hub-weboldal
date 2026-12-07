import { useState, type CSSProperties } from 'react'
import { Link } from '../../lib/router'
import '../../styles/mines.css'

const LEVELS = [
  { name: 'Kezdő', size: 7, mines: 7 },
  { name: 'Haladó', size: 9, mines: 12 },
  { name: 'Szakértő', size: 12, mines: 25 },
]
type Phase = 'ready' | 'playing' | 'won' | 'lost'
interface Board {
  phase: Phase
  mines: Set<number>
  open: Set<number>
  flags: Set<number>
  hit: number | null
}

function fresh(): Board {
  return { phase: 'ready', mines: new Set(), open: new Set(), flags: new Set(), hit: null }
}

function neighbors(index: number, size: number) {
  const y = Math.floor(index / size), x = index % size
  const positions: number[] = []
  for (let r = Math.max(0, y - 1); r <= Math.min(size - 1, y + 1); r++) {
    for (let c = Math.max(0, x - 1); c <= Math.min(size - 1, x + 1); c++) {
      if (r !== y || c !== x) positions.push(r * size + c)
    }
  }
  return positions
}

function createMines(size: number, count: number, first: number) {
  const safe = new Set([first, ...neighbors(first, size)])
  const pool = Array.from({ length: size * size }, (_, i) => i).filter(i => !safe.has(i))
  const mines = new Set<number>()
  for (let i = 0; i < count; i++) {
    const pick = i + Math.floor(Math.random() * (pool.length - i))
    mines.add(pool[pick])
    pool[pick] = pool[i]
  }
  return mines
}

export default function Mines() {
  const [level, setLevel] = useState(0)
  const [board, setBoard] = useState(fresh)
  const [tool, setTool] = useState<'open' | 'flag'>('open')
  const { size, mines: count } = LEVELS[level]
  const ended = board.phase === 'won' || board.phase === 'lost'
  const around = (i: number) => neighbors(i, size)
  const countNear = (i: number, mines: Set<number>) => around(i).filter(cell => mines.has(cell)).length

  function reset(nextLevel = level) {
    setLevel(nextLevel)
    setBoard(fresh())
    setTool('open')
  }

  function flag(i: number) {
    if (ended || board.open.has(i)) return
    const flags = new Set(board.flags)
    if (!flags.delete(i)) {
      if (flags.size >= count) return
      flags.add(i)
    }
    setBoard({ ...board, flags })
  }

  function reveal(i: number) {
    if (ended || board.flags.has(i)) return
    const mines = board.phase === 'ready' ? createMines(size, count, i) : board.mines
    let pending = [i]
    if (board.open.has(i)) {
      const adjacent = around(i)
      if (adjacent.filter(cell => board.flags.has(cell)).length !== countNear(i, mines)) return
      pending = adjacent.filter(cell => !board.flags.has(cell))
    }
    const open = new Set(board.open)
    while (pending.length) {
      const cell = pending.pop()!
      if (open.has(cell) || board.flags.has(cell)) continue
      if (mines.has(cell)) {
        setBoard({ ...board, mines, open, hit: cell, phase: 'lost' })
        return
      }
      open.add(cell)
      if (countNear(cell, mines) === 0) pending.push(...around(cell))
    }
    const won = open.size === size * size - count
    setBoard({ ...board, mines, open, phase: won ? 'won' : 'playing' })
  }

  return (
    <div className="mines">
      <header className="page-head compact">
        <div><Link to="/jatekok" className="back-link">← Játékok</Link><h1>Mines</h1>
          <p>Találd meg a biztonságos mezőket a szomszédos aknák száma alapján.</p></div>
      </header>
      <div className="card mines-play">
        <div className="row">
          {LEVELS.map((rule, i) => <button key={rule.name} className={'button small' + (i === level ? ' primary' : '')}
            aria-pressed={i === level} onClick={() => reset(i)}>{rule.name} · {rule.size}×{rule.size}</button>)}
        </div>
        <div className="mines-toolbar">
          <div className="row">
            <button className={'button small' + (tool === 'open' ? ' teal' : '')} onClick={() => setTool('open')} aria-pressed={tool === 'open'}>Felfedés</button>
            <button className={'button small' + (tool === 'flag' ? ' teal' : '')} onClick={() => setTool('flag')} aria-pressed={tool === 'flag'}>Zászlózás</button>
          </div>
          <button className="button small" onClick={() => reset()}>Új tábla</button>
        </div>
        <p className="mines-status" aria-live="polite">
          {board.phase === 'won' ? 'Sikerült! Minden biztonságos mezőt felfedtél.'
            : board.phase === 'lost' ? 'Aknára léptél. A tábla megmutatja a többi aknát.'
            : (count - board.flags.size) + ' zászló maradt · ' + board.open.size + '/' + (size * size - count) + ' biztonságos mező'}
        </p>
        <div className="mines-board" style={{ '--columns': size } as CSSProperties}>
          {Array.from({ length: size * size }, (_, i) => {
            const up = board.open.has(i), flagged = board.flags.has(i), mine = ended && board.mines.has(i)
            const adjacent = up ? countNear(i, board.mines) : 0
            const state = mine ? 'akna' : up ? (adjacent ? adjacent + ' szomszédos akna' : 'üres') : flagged ? 'zászló' : 'zárt'
            return <button key={i} type="button" className={'mine-cell' + (up ? ' open n' + adjacent : '') +
              (mine ? ' mine' : '') + (i === board.hit ? ' hit' : '')}
              aria-disabled={ended} aria-label={(Math.floor(i / size) + 1) + '. sor, ' + (i % size + 1) + '. oszlop, ' + state}
              onClick={() => tool === 'flag' ? flag(i) : reveal(i)}
              onContextMenu={event => { event.preventDefault(); flag(i) }}>
              {mine ? '✹' : flagged ? '⚑' : adjacent || ''}
            </button>
          })}
        </div>
      </div>
      <details className="card payouts">
        <summary>Hogyan működik?</summary>
        <p>Az első kattintás és a körülötte lévő mezők biztonságosak. A számok az érintkező nyolc mező aknáit jelzik. Jobb kattintással vagy a zászlózó eszközzel jelölhetsz. Ha egy nyitott szám körül már ugyanannyi zászló van, amennyit jelez, a számra kattintva egyszerre felfedheted a többi szomszédot.</p>
      </details>
    </div>
  )
}
