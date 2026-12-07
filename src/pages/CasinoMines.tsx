import { useEffect, useRef, useState, type FormEvent } from 'react'
import { api, ApiError } from '../lib/api'
import { dime, signed } from '../lib/format'
import { newRequestId } from '../lib/request-id'
import { Link } from '../lib/router'
import { useSession } from '../lib/session-context'
import '../styles/mines.css'

interface Round {
  id: string
  bet: number
  count: number
  opened: number[]
  phase: 'active' | 'cashed' | 'lost' | 'cleared'
  returned: number
  hit: number | null
  cash: number
  next: number | null
  nextCash: number | null
  board: number[]
}
interface Reply { round: Round | null; balance: number }
const percent = new Intl.NumberFormat('hu', { style: 'percent', maximumFractionDigits: 2 })

export default function CasinoMines() {
  const { user, setBalance } = useSession()
  const [round, setRound] = useState<Round | null>(null)
  const [bet, setBet] = useState(25)
  const [count, setCount] = useState(3)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [ready, setReady] = useState(false)
  const pending = useRef(false)
  const startId = useRef('')
  const active = round?.phase === 'active'

  useEffect(() => {
    let live = true
    api<Reply>('mines.state').then(reply => {
      if (!live) return
      setRound(reply.round)
      if (reply.round) { setBet(reply.round.bet); setCount(reply.round.count) }
      setReady(true)
    }).catch((e: Error) => { if (live) setError(e.message) })
    return () => { live = false }
  }, [])

  async function send(action: string, data: object) {
    if (pending.current) return
    pending.current = true
    setBusy(true)
    setError('')
    try {
      const reply = await api<Reply>('mines.' + action, data)
      setRound(reply.round)
      setBalance(reply.balance)
      if (action === 'start') startId.current = ''
    } catch (e) {
      setError((e as Error).message)
      if (e instanceof ApiError && e.status > 0 && e.status < 500) {
        startId.current = ''
        if (e.status === 409) {
          const current = await api<Reply>('mines.state').catch(() => null)
          if (current) { setRound(current.round); setBalance(current.balance) }
        }
      }
    } finally { pending.current = false; setBusy(false) }
  }

  function start(event: FormEvent) {
    event.preventDefault()
    startId.current ||= newRequestId()
    send('start', { bet, count, request: startId.current })
  }

  return (
    <div className="mines">
      <header className="page-head compact">
        <div><Link to="/kaszino" className="back-link">← Kaszinó</Link><h1>Mines</h1>
          <p>Fedj fel biztonságos mezőket, és vedd fel a Dime-ot, mielőtt aknára lépsz.</p></div>
        <Link to="/jatekok/mines" className="button">Aknakereső tét nélkül</Link>
      </header>
      {error && <p className="error-text" role="alert">{error}</p>}
      <div className="card mines-play">
        <form className="mines-bet" onSubmit={start}>
          <label className="field"><span>Tét Dime-ban</span><input type="number" min={5} max={2000} step={1} required value={bet}
            disabled={active || busy} onChange={event => setBet(Number(event.target.value))} /></label>
          <label className="field"><span>Aknák száma</span><select value={count} disabled={active || busy} onChange={event => setCount(Number(event.target.value))}>
            {Array.from({ length: 12 }, (_, i) => <option key={i + 1}>{i + 1}</option>)}
          </select></label>
          <button type="submit" className="button primary" disabled={!ready || active || busy || bet > (user?.coins ?? 0)}>Új kör</button>
        </form>
        <div className="mines-board cash-mines">
          {Array.from({ length: 25 }, (_, i) => {
            const opened = round?.opened.includes(i)
            const mine = round?.board.includes(i)
            const hit = round?.hit === i
            return <button key={i} type="button" className={'mine-cell' + (opened ? ' gem' : '') + (mine ? ' mine' : '') + (hit ? ' hit' : '')}
              disabled={!active || busy || opened} aria-label={(i + 1) + '. mező' + (mine ? ' · Akna' : opened ? ' · Dime' : '')}
              onClick={() => round && send('reveal', { round: round.id, opened: round.opened.length, cell: i })}>
              {mine ? '✹' : opened ? '◆' : ''}
            </button>
          })}
        </div>
        {active && round ? (
          <div className="mines-cash">
            <p className="mines-status" aria-live="polite">
              {round.opened.length} biztonságos mező · {percent.format(round.next ?? 0)} esély a következőre
              <br /><small>A következő találatnál felvehető <b>{dime(round.nextCash ?? 0)} ◆</b></small>
            </p>
            <button type="button" className="button teal large" disabled={busy || !round.opened.length}
              onClick={() => send('cash', { round: round.id, opened: round.opened.length })}>Felveszem · {dime(round.cash)} ◆</button>
          </div>
        ) : round && (
          <p className="mines-status" role="status">{round.phase === 'lost' ? 'Aknára léptél.' : round.phase === 'cleared' ? 'Az összes biztonságos mezőt felfedted.' : 'Kifizetve.'}
            {' '}A kör eredménye <b>{signed(round.returned - round.bet)} ◆</b></p>
        )}
      </div>
      <details className="card payouts">
        <summary>Szabályok, esélyek és kifizetések</summary>
        <p>A szerver a kör elején egyenletesen választja ki az aknákat a 25 mezőből. Bármely találat után dönthetsz a kifizetésről. Egy akna elveszi a tétet. Ha minden biztonságos mezőt felfedsz, a szerver automatikusan fizet.</p>
        <p>A kifizetés a tét 97%-a osztva az addigi találatsorozat esélyével, lefelé kerekítve és legfeljebb 500&nbsp;000 Dime-ig. A névleges visszafizetési arány 97%, amit a kerekítés és a plafon csökkenthet. A kijelzett kifizetés a tétet is tartalmazza.</p>
      </details>
    </div>
  )
}
