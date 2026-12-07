import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from 'react'
import { api, ApiError } from '../lib/api'
import { dime, signed } from '../lib/format'
import { newRequestId } from '../lib/request-id'
import { useSession } from '../lib/session-context'
import '../styles/slots.css'

const SYMBOLS = [
  { icon: '🏐', name: 'Röplabda' }, { icon: '⚾', name: 'Baseball' }, { icon: '🎾', name: 'Teniszlabda' },
  { icon: '🏈', name: 'Amerikai foci' }, { icon: '🏀', name: 'Kosárlabda' }, { icon: '⚽', name: 'Focilabda' },
]
const percentage = new Intl.NumberFormat('hu', { style: 'percent', maximumFractionDigits: 4 })
interface Spin { symbols: number[]; payout: number; bet: number; at: number }
interface Rules { daily: Spin | null; history: Spin[]; weights: number[]; triple: number[]; dailyTriple: number[]; dailyPair: number }

export function BallSlots({ daily = false }: { daily?: boolean }) {
  const { user, setBalance } = useSession()
  const [state, setState] = useState<Rules | null>(null)
  const [result, setResult] = useState<Spin | null>(null)
  const [bet, setBet] = useState(25)
  const [spinning, setSpinning] = useState(false)
  const [error, setError] = useState('')
  const pending = useRef(false)
  const request = useRef('')
  const active = useRef(false)
  const alarm = useRef<ReturnType<typeof setTimeout>>(undefined)

  useEffect(() => {
    active.current = true
    let cancelled = false
    async function load() {
      if (pending.current) return
      try {
        const reply = await api<Rules>('slot.state')
        if (!cancelled && !pending.current) {
          setState(reply)
          setResult(daily ? reply.daily : reply.history[0] ?? null)
        }
      } catch (e) { if (!cancelled) setError((e as Error).message) }
    }
    load()
    const timer = daily ? setInterval(load, 60000) : undefined
    return () => { cancelled = true; active.current = false; clearTimeout(alarm.current); clearInterval(timer) }
  }, [daily])

  async function play(event: FormEvent) {
    event.preventDefault()
    if (pending.current || !state || (daily && state.daily)) return
    pending.current = true
    setError('')
    setSpinning(true)
    request.current ||= newRequestId()
    try {
      const { spin, balance } = await api<{ spin: Spin; balance: number }>(daily ? 'slot.daily' : 'slot.spin', { bet, request: request.current })
      request.current = ''
      setBalance(balance)
      if (!active.current) return
      const duration = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 780
      alarm.current = setTimeout(() => {
        setResult(spin)
        setState(current => current && (daily ? { ...current, daily: spin } : { ...current, history: [spin, ...current.history].slice(0, 10) }))
        setSpinning(false)
        pending.current = false
      }, duration)
    } catch (e) {
      if (!active.current) return
      if (e instanceof ApiError && e.status > 0 && e.status < 500) request.current = ''
      setError((e as Error).message)
      setSpinning(false)
      pending.current = false
    }
  }

  const numbers = result?.symbols ?? [0, 5, 4]
  return (
    <section className={'slot-machine' + (daily ? ' daily-slot' : '')} aria-label={daily ? 'Napi ingyenes pörgetés' : 'Labdás slot'}>
      {daily && <h2>Napi ingyenes pörgetés</h2>}
      <div className={'slot-reels' + (spinning ? ' spinning' : '')} role="img" aria-label={spinning ? 'Pörög' : numbers.map(n => SYMBOLS[n].name).join(', ')}>
        {numbers.map((symbol, i) => <div className="slot-reel" key={i} style={{ '--delay': i * 75 + 'ms' } as CSSProperties}>
          <span className="slot-symbol" aria-hidden="true">{SYMBOLS[symbol].icon}</span>
          {spinning && <div className="slot-strip" aria-hidden="true">
            {[...SYMBOLS, ...SYMBOLS].map((face, index) => <span key={index}>{face.icon}</span>)}
          </div>}
        </div>)}
      </div>
      <form className="slot-controls" onSubmit={play}>
        {!daily && <label className="field"><span>Tét Dime-ban</span><input type="number" min={5} max={250} step={1} required value={bet}
          disabled={spinning} onChange={event => setBet(Number(event.target.value))} /></label>}
        <button className="button large slot-spin" type="submit"
          disabled={spinning || !state || (daily ? Boolean(state.daily) : bet > (user?.coins ?? 0))}>
          {spinning ? 'Pörög…' : daily && state?.daily ? 'Ma már pörgettél' : daily ? 'Ingyenes pörgetés' : 'Pörgetés'}
        </button>
      </form>
      {error && <p className="error-text" role="alert">{error}</p>}
      <p className="slot-result" aria-live="polite">{!spinning && (result ? (
        daily ? (result.payout ? '+' + dime(result.payout) + ' ◆ nyeremény' : 'Ez a pörgetés 0 Dime-ot adott.')
          : 'A pörgetés eredménye ' + signed(result.payout - result.bet) + ' ◆'
      ) : daily ? 'Három röplabda · 4000 ◆' : 'Három röplabda · 300× tét')}</p>
      {state && <SlotRules state={state} daily={daily} />}
      {!daily && Boolean(state?.history.length) && <details className="slot-rules">
        <summary>Utolsó pörgetések</summary>
        <ul className="slot-history">{state?.history.map((spin, i) => <li key={spin.at + ':' + i}>
          <span>{spin.symbols.map(n => SYMBOLS[n].icon).join(' ')}</span><b>{signed(spin.payout - spin.bet)} ◆</b>
        </li>)}</ul>
      </details>}
    </section>
  )
}

function SlotRules({ state, daily }: { state: Rules; daily: boolean }) {
  const stops = state.weights.reduce((sum, n) => sum + n, 0)
  const combinations = stops ** 3
  const triples = state.weights.reduce((sum, n) => sum + n ** 3, 0)
  const pairs = state.weights.reduce((sum, n) => sum + 3 * n ** 2 * (stops - n), 0)
  const distinct = combinations - triples - pairs
  const rtp = (pairs + state.weights.reduce((sum, n, i) => sum + n ** 3 * state.triple[i], 0)) / combinations
  return (
    <details className="slot-rules">
      <summary>Esélyek és kifizetések</summary>
      <p>A szerver három független húzást végez. Minden tárcsán {stops} pozíció van.
        {daily ? ' Budapesti idő szerint naponta egyszer ingyen pörgethetsz.' : ' A visszafizetési arány ' + percentage.format(rtp) + ', a kifizetés a tétet is tartalmazza.'}</p>
      <table className="table">
        <thead><tr><th>Eredmény</th><th>Esély</th><th>Kifizetés</th></tr></thead>
        <tbody>
          {SYMBOLS.map((face, i) => <tr key={face.name}><td>3× {face.icon} {face.name}</td>
            <td>{percentage.format(state.weights[i] ** 3 / combinations)}</td>
            <td>{daily ? dime(state.dailyTriple[i]) + ' ◆' : state.triple[i] + '×'}</td></tr>)}
          <tr><td>Pontosan két egyforma</td><td>{percentage.format(pairs / combinations)}</td><td>{daily ? state.dailyPair + ' ◆' : '1×'}</td></tr>
          <tr><td>Három különböző</td><td>{percentage.format(distinct / combinations)}</td><td>0</td></tr>
        </tbody>
      </table>
    </details>
  )
}
