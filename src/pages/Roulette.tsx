import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Amount, DimeIcon } from '../components/Dime'
import { Icon } from '../components/Icons'
import { api } from '../lib/api'
import { dime, signed } from '../lib/format'
import { Link } from '../lib/router'
import { useSession } from '../lib/session-context'
import '../styles/casino.css'

// European wheel order, clockwise from zero.
const ORDER = [0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26]
const RED = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36])
const CHIPS = [1, 5, 25, 100, 500, 2500]
const TABLE_MAX = 20000
const range = (a: number, b: number, step = 1) => Array.from({ length: Math.floor((b - a) / step) + 1 }, (_, i) => a + i * step)
const color = (n: number) => (n === 0 ? 'green' : RED.has(n) ? 'red' : 'black')

type Kind = 'straight' | 'split' | 'street' | 'corner' | 'line' | 'dozen' | 'column' | 'red' | 'black' | 'odd' | 'even' | 'low' | 'high'
interface Bet { kind: Kind; n?: number[]; v?: number; amount: number }
interface Spin { number: number; color: string; wager: number; returned: number; balance: number }
interface Stats { recent: number[]; counts: number[]; sample: number; totalSpins: number; mine: { spins: number; wagered: number; returned: number } }

const LABELS: Record<Kind, string> = {
  straight: 'Szám', split: 'Split', street: 'Street', corner: 'Corner', line: 'Six line', dozen: 'Tucat', column: 'Oszlop',
  red: 'Piros', black: 'Fekete', odd: 'Páratlan', even: 'Páros', low: '1–18', high: '19–36',
}

function cover(bet: Omit<Bet, 'amount'>): number[] {
  switch (bet.kind) {
    case 'dozen': return range((bet.v! - 1) * 12 + 1, bet.v! * 12)
    case 'column': return range(bet.v!, 33 + bet.v!, 3)
    case 'red': return [...RED]
    case 'black': return range(1, 36).filter(n => !RED.has(n))
    case 'odd': return range(1, 35, 2)
    case 'even': return range(2, 36, 2)
    case 'low': return range(1, 18)
    case 'high': return range(19, 36)
    default: return bet.n!
  }
}

function keyOf(bet: Omit<Bet, 'amount'>) {
  return bet.kind + ':' + (bet.n ? bet.n.join('-') : bet.v ?? '')
}

export default function Roulette() {
  const { user, setBalance, toast } = useSession()
  const [chip, setChip] = useState(25)
  const [bets, setBets] = useState<Record<string, Bet>>({})
  const [history, setHistory] = useState<{ key: string; amount: number; bet: Bet }[]>([])
  const [lastBets, setLastBets] = useState<Record<string, Bet> | null>(null)
  const [hover, setHover] = useState<number[]>([])
  const [spinning, setSpinning] = useState(false)
  const [result, setResult] = useState<Spin | null>(null)
  const [stats, setStats] = useState<Stats | null>(null)
  const [myLast, setMyLast] = useState<number[]>([])
  const wheel = useRef<SVGGElement>(null)
  const ball = useRef<SVGGElement>(null)
  const angles = useRef({ wheel: 0, ball: 0 })

  const total = useMemo(() => Object.values(bets).reduce((s, b) => s + b.amount, 0), [bets])
  const loadStats = useCallback(() => api<Stats>('roulette.stats').then(setStats).catch(() => {}), [])
  useEffect(() => { loadStats() }, [loadStats])

  // Idle drift of the wheel.
  useEffect(() => {
    if (spinning) return
    let frame = 0
    let last = performance.now()
    const tick = (t: number) => {
      angles.current.wheel = (angles.current.wheel + (t - last) * 0.006) % 360
      last = t
      wheel.current?.setAttribute('transform', `rotate(${angles.current.wheel})`)
      ball.current?.setAttribute('transform', `rotate(${angles.current.ball + angles.current.wheel})`)
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [spinning])

  const place = (bet: Omit<Bet, 'amount'>) => {
    if (spinning) return
    if (result) setResult(null)
    if (total + chip > TABLE_MAX) return toast('error', `Az asztali limit ${dime(TABLE_MAX)} Dime pörgetésenként.`)
    if (user && total + chip > user.coins) return toast('error', 'Nincs elég Dime-od erre a tétre.')
    const key = keyOf(bet)
    setBets(b => ({ ...b, [key]: { ...bet, amount: (b[key]?.amount ?? 0) + chip } }))
    setHistory(h => [...h, { key, amount: chip, bet: { ...bet, amount: chip } }])
  }

  const undo = () => {
    const last = history.at(-1)
    if (!last || spinning) return
    setHistory(h => h.slice(0, -1))
    setBets(b => {
      const next = { ...b }
      const left = (next[last.key]?.amount ?? 0) - last.amount
      if (left > 0) next[last.key] = { ...next[last.key], amount: left }
      else delete next[last.key]
      return next
    })
  }

  const clear = () => { if (!spinning) { setBets({}); setHistory([]) } }
  const repeat = () => {
    if (!lastBets || spinning) return
    const sum = Object.values(lastBets).reduce((s, b) => s + b.amount, 0)
    if (user && sum > user.coins) return toast('error', 'Nincs elég Dime-od az előző tétekhez.')
    setResult(null)
    setBets(lastBets)
    setHistory(Object.entries(lastBets).map(([key, bet]) => ({ key, amount: bet.amount, bet })))
  }

  const animate = (number: number) => new Promise<void>(resolve => {
    const index = ORDER.indexOf(number)
    const pocket = ((index + 0.5) / 37) * 360
    const w0 = angles.current.wheel
    const w1 = w0 + 360 * 3 + 90 + Math.random() * 180
    const b0 = angles.current.ball
    // The ball is drawn inside the wheel group's frame of reference; it ends in the pocket.
    let b1 = pocket
    while (b1 > b0 - 360 * 6) b1 -= 360
    const duration = 6200
    const start = performance.now()
    const easeOut = (t: number) => 1 - Math.pow(1 - t, 3)
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration)
      const w = w0 + (w1 - w0) * easeOut(t)
      const b = b0 + (b1 - b0) * (1 - Math.pow(1 - t, 2.2))
      const drop = t < 0.62 ? 0 : Math.min(1, (t - 0.62) / 0.3)
      const bounce = drop > 0 && drop < 1 ? Math.abs(Math.sin(drop * Math.PI * 3)) * (1 - drop) * 6 : 0
      const r = 89 - drop * 31 + bounce
      angles.current = { wheel: w % 360, ball: b }
      wheel.current?.setAttribute('transform', `rotate(${w})`)
      ball.current?.setAttribute('transform', `rotate(${b + w})`)
      ball.current?.firstElementChild?.setAttribute('cy', String(-r))
      if (t < 1) requestAnimationFrame(tick)
      else { angles.current.ball = b % 360; resolve() }
    }
    requestAnimationFrame(tick)
  })

  const spin = async () => {
    if (!total || spinning) return
    setSpinning(true)
    setResult(null)
    const placed = bets
    try {
      const r = await api<Spin>('roulette.spin', { bets: Object.values(placed) })
      setBalance(r.balance + r.wager - r.returned)
      await animate(r.number)
      setResult(r)
      setBalance(r.balance)
      setMyLast(l => [r.number, ...l].slice(0, 12))
      setLastBets(placed)
      setBets({})
      setHistory([])
      if (r.returned > 0) toast('win', `${r.number} ${color(r.number) === 'red' ? 'piros' : color(r.number) === 'black' ? 'fekete' : 'zöld'}: nyertél ${dime(r.returned)} Dime-ot!`, `Nettó: ${signed(r.returned - r.wager)}`)
      loadStats()
    } catch (e) {
      toast('error', (e as Error).message)
    } finally {
      setSpinning(false)
    }
  }

  const winning = result ? new Set(Object.values(lastBets ?? {}).filter(b => cover(b).includes(result.number)).map(keyOf)) : new Set<string>()
  const highlight = new Set(hover)
  const zoneProps = (bet: Omit<Bet, 'amount'>) => ({
    onClick: () => place(bet),
    onMouseEnter: () => setHover(cover(bet)),
    onMouseLeave: () => setHover([]),
    onFocus: () => setHover(cover(bet)),
    onBlur: () => setHover([]),
  })
  const chipOn = (bet: Omit<Bet, 'amount'>) => {
    const placed = bets[keyOf(bet)]
    return placed ? <ChipStack amount={placed.amount} /> : null
  }

  const zone = (cls: string, bet: Omit<Bet, 'amount'>) => (
    <span className={'zone ' + cls}>
      <button {...zoneProps(bet)} aria-label={`${LABELS[bet.kind]} ${bet.n?.join('-')}`} />
      {chipOn(bet)}
    </span>
  )

  const counts = stats?.counts ?? []
  const ranked = counts.map((c, n) => [n, c]).sort((a, b) => b[1] - a[1])

  return (
    <div className="roulette">
      <header className="page-head compact">
        <div>
          <Link to="/kaszino" className="back-link">← Kaszinó</Link>
          <h1>Európai rulett</h1>
        </div>
        <div className="row">
          <span className="pill gold">Ház előnye 2,70%</span>
          <span className="pill">Asztali limit {dime(TABLE_MAX)} ◆</span>
        </div>
      </header>

      <div className="roulette-top">
        <div className="wheel-wrap">
          <svg viewBox="-110 -110 220 220" className="wheel" role="img" aria-label={result ? `Az eredmény: ${result.number}` : 'Rulettkerék'}>
            <defs>
              <radialGradient id="wood" r=".7"><stop offset=".6" stopColor="#6b4222" /><stop offset="1" stopColor="#2f1b0b" /></radialGradient>
              <radialGradient id="cone" r=".6"><stop offset="0" stopColor="#d8b25a" /><stop offset=".5" stopColor="#8a5a22" /><stop offset="1" stopColor="#4a2d10" /></radialGradient>
            </defs>
            <circle r="108" fill="url(#wood)" />
            <circle r="96" fill="#1c1209" stroke="#c9a54b" strokeWidth="1.5" />
            <g ref={wheel}>
              {ORDER.map((n, i) => {
                const a0 = (i / 37) * Math.PI * 2, a1 = ((i + 1) / 37) * Math.PI * 2, mid = (a0 + a1) / 2
                const p = (a: number, r: number) => `${(Math.sin(a) * r).toFixed(2)} ${(-Math.cos(a) * r).toFixed(2)}`
                const fill = n === 0 ? '#0f9d58' : RED.has(n) ? '#c81e1e' : '#14161c'
                return (
                  <g key={n}>
                    <path d={`M${p(a0, 86)} A86 86 0 0 1 ${p(a1, 86)} L${p(a1, 62)} A62 62 0 0 0 ${p(a0, 62)}Z`} fill={fill} stroke="#c9a54b" strokeWidth=".5" />
                    <path d={`M${p(a0, 62)} A62 62 0 0 1 ${p(a1, 62)} L${p(a1, 54)} A54 54 0 0 0 ${p(a0, 54)}Z`} fill={result?.number === n && !spinning ? '#fde68a' : '#2a1a0c'} stroke="#c9a54b" strokeWidth=".4" />
                    <text x={Math.sin(mid) * 77} y={-Math.cos(mid) * 77} transform={`rotate(${(mid * 180) / Math.PI} ${Math.sin(mid) * 77} ${-Math.cos(mid) * 77})`}
                      textAnchor="middle" dominantBaseline="central" fontSize="7.2" fontWeight="700" fill="#fff">{n}</text>
                  </g>
                )
              })}
              <circle r="54" fill="url(#cone)" />
              {[0, 1, 2, 3].map(i => <path key={i} transform={`rotate(${i * 90})`} d="M-3 -12 0 -46 3 -12Z" fill="#e9c46a" />)}
              <circle r="13" fill="#e9c46a" stroke="#7a4b14" />
            </g>
            <g ref={ball}><circle cx="0" cy="-89" r="4.2" fill="#f8fafc" stroke="#94a3b8" strokeWidth=".6" /></g>
          </svg>
          {result && !spinning && (
            <div className={'result-badge ' + result.color}>
              <b>{result.number}</b>
              <span>{result.returned > 0 ? <>+{dime(result.returned)} ◆</> : 'Nincs nyerés'}</span>
            </div>
          )}
        </div>

        <aside className="card roulette-side">
          <h2>Legutóbbi számok</h2>
          <div className="history-strip">
            {(stats?.recent ?? []).map((n, i) => <span key={i} className={'num ' + color(n)}>{n}</span>)}
            {!stats?.recent.length && <span className="muted">Még nem volt pörgetés.</span>}
          </div>
          {stats && stats.sample >= 37 && (
            <div className="hotcold">
              <div><small>🔥 Forró</small>{ranked.slice(0, 4).map(([n, c]) => <span key={n} className={'num ' + color(n)} title={`${c}×`}>{n}</span>)}</div>
              <div><small>❄️ Hideg</small>{ranked.slice(-4).reverse().map(([n, c]) => <span key={n} className={'num ' + color(n)} title={`${c}×`}>{n}</span>)}</div>
              <p className="fineprint">Az utolsó {stats.sample} pörgetés alapján. Minden pörgetés független: a kerék nem emlékszik.</p>
            </div>
          )}
          {stats && stats.mine.spins > 0 && (
            <div className="stats mine">
              <div className="stat"><small>Pörgetéseid</small><b>{stats.mine.spins}</b></div>
              <div className="stat"><small>Visszatérülés</small><b>{((100 * stats.mine.returned) / Math.max(1, stats.mine.wagered)).toFixed(1)}%</b></div>
            </div>
          )}
          {myLast.length > 0 && <p className="fineprint">Saját eredményeid: {myLast.join(', ')}</p>}
        </aside>
      </div>

      <div className="felt-wrap">
        <div className="felt">
          <div className={'cell zero' + (highlight.has(0) ? ' hl' : '') + (result?.number === 0 ? ' won' : '')}>
            <button className="zone-main" {...zoneProps({ kind: 'straight', n: [0] })} aria-label="0">0</button>
            {chipOn({ kind: 'straight', n: [0] })}
          </div>
          {[3, 2, 1].map(row => range(row, 33 + row, 3).map(n => {
            const col = (n - 1 - ((n - 1) % 3)) / 3
            const r = 3 - (((n - 1) % 3) + 1)
            return (
              <div key={n} className={`cell ${color(n)}` + (highlight.has(n) ? ' hl' : '') + (result?.number === n ? ' won' : '')} style={{ gridColumn: col + 2, gridRow: r + 1 }}>
                <button className="zone-main" {...zoneProps({ kind: 'straight', n: [n] })} aria-label={String(n)}><span>{n}</span></button>
                {chipOn({ kind: 'straight', n: [n] })}
                {n <= 33 && zone('z-right', { kind: 'split', n: [n, n + 3] })}
                {n % 3 !== 0 && zone('z-top', { kind: 'split', n: [n, n + 1] })}
                {n % 3 !== 0 && n <= 33 && zone('z-corner', { kind: 'corner', n: [n, n + 1, n + 3, n + 4] })}
                {n % 3 === 1 && zone('z-bottom', { kind: 'street', n: [n, n + 1, n + 2] })}
                {n % 3 === 1 && n <= 31 && zone('z-bottom-corner', { kind: 'line', n: range(n, n + 5) })}
                {n <= 3 && zone('z-left', { kind: 'split', n: [0, n] })}
              </div>
            )
          }))}
          {[3, 2, 1].map((v, i) => (
            <div key={'c' + v} className="cell outside col-bet" style={{ gridColumn: 14, gridRow: i + 1 }}>
              <button className="zone-main" {...zoneProps({ kind: 'column', v })}>2:1</button>
              {chipOn({ kind: 'column', v })}
            </div>
          ))}
          {[1, 2, 3].map(v => (
            <div key={'d' + v} className="cell outside" style={{ gridColumn: `${2 + (v - 1) * 4} / span 4`, gridRow: 4 }}>
              <button className="zone-main" {...zoneProps({ kind: 'dozen', v })}>{['1st', '2nd', '3rd'][v - 1]} 12</button>
              {chipOn({ kind: 'dozen', v })}
            </div>
          ))}
          {(['low', 'even', 'red', 'black', 'odd', 'high'] as Kind[]).map((kind, i) => (
            <div key={kind} className={'cell outside ' + kind} style={{ gridColumn: `${2 + i * 2} / span 2`, gridRow: 5 }}>
              <button className="zone-main" {...zoneProps({ kind })} aria-label={LABELS[kind]}>
                {kind === 'red' || kind === 'black' ? <i className={'diamond ' + kind} /> : { low: '1–18', even: 'PÁROS', odd: 'PÁRATLAN', high: '19–36' }[kind as string]}
              </button>
              {chipOn({ kind })}
            </div>
          ))}
        </div>
      </div>

      <div className="rack">
        <div className="chips" role="radiogroup" aria-label="Zseton értéke">
          {CHIPS.map(c => (
            <button key={c} role="radio" aria-checked={chip === c} className={'chip-btn v' + c + (chip === c ? ' selected' : '')} onClick={() => setChip(c)}
              disabled={user ? c > user.coins : false}>
              {c >= 1000 ? c / 1000 + 'K' : c}
            </button>
          ))}
        </div>
        <div className="rack-info">
          <small>Össztét</small>
          <b><DimeIcon /> {dime(total)}</b>
        </div>
        <div className="rack-actions">
          <button className="button small" onClick={undo} disabled={!history.length || spinning}><Icon name="undo" size={16} /> Vissza</button>
          <button className="button small" onClick={clear} disabled={!total || spinning}><Icon name="trash" size={16} /> Törlés</button>
          <button className="button small" onClick={repeat} disabled={!lastBets || spinning || total > 0}><Icon name="refresh" size={16} /> Ismétlés</button>
          <button className="button primary large spin-btn" onClick={spin} disabled={!total || spinning}>
            {spinning ? 'Pörög…' : 'PÖRGETÉS'}
          </button>
        </div>
      </div>
      {result && !spinning && lastBets && (
        <div className="card bet-results">
          <h2>Az előző pörgetés: <span className={'num ' + result.color}>{result.number}</span></h2>
          <ul>
            {Object.entries(lastBets).map(([key, b]) => (
              <li key={key} className={winning.has(key) ? 'win' : ''}>
                <span>{LABELS[b.kind]} {b.n ? b.n.join('-') : b.v ?? ''}</span>
                <Amount value={b.amount} size={13} />
                <b>{winning.has(key) ? `+${dime(b.amount * Math.floor(36 / cover(b).length))}` : '–'}</b>
              </li>
            ))}
          </ul>
        </div>
      )}
      <Payouts />
    </div>
  )

}

function ChipStack({ amount }: { amount: number }) {
  const top = [...CHIPS].reverse().find(c => c <= amount) ?? 1
  return <span className={'placed-chip v' + top}>{amount >= 1000 ? (amount / 1000).toFixed(amount % 1000 ? 1 : 0) + 'K' : amount}</span>
}

function Payouts() {
  const rows: [string, number, string][] = [
    ['Egy szám (straight)', 1, '35:1'], ['Két szám (split)', 2, '17:1'], ['Három szám (street)', 3, '11:1'], ['Négy szám (corner)', 4, '8:1'],
    ['Hat szám (six line)', 6, '5:1'], ['Tucat / oszlop', 12, '2:1'], ['Piros/fekete, páros/páratlan, 1–18/19–36', 18, '1:1'],
  ]
  return (
    <details className="card payouts">
      <summary><Icon name="info" size={18} /> Szabályok, kifizetések és esélyek</summary>
      <p className="muted">Európai rulett egy darab nullával: 37 zseb. Egy <i>k</i> számot fedő tét 36/<i>k</i> − 1 szorzót fizet. A nyerés esélye <i>k</i>/37, ezért minden tét várható visszatérülése 36/37 = 97,30%, a ház előnye 2,70%. A 0-n minden külső tét veszít. Tipp: tét kattintással, a kis sávokra kattintva splitet, sarkot, sort fogadhatsz.</p>
      <div className="scroll-x">
        <table className="table">
          <thead><tr><th>Tét</th><th>Fedett számok</th><th>Kifizetés</th><th>Nyerési esély</th></tr></thead>
          <tbody>
            {rows.map(([name, k, pay]) => (
              <tr key={name}><td>{name}</td><td>{k}</td><td><b>{pay}</b></td><td>{((100 * k) / 37).toFixed(2)}%</td></tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  )
}
