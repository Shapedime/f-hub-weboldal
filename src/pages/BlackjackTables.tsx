import { useEffect, useRef, useState, type FormEvent } from 'react'
import { PlayingCard } from '../components/PlayingCard'
import { api } from '../lib/api'
import { dime, signed } from '../lib/format'
import { Link, navigate } from '../lib/router'
import { useSession } from '../lib/session-context'
import '../styles/casino.css'
import '../styles/blackjack-tables.css'

interface Seat { id: number; name: string; bet: number }
interface Summary { id: number; name: string; capacity: number; members: Seat[]; joined: boolean }
interface LobbyTable extends Summary { playing: boolean; betRemaining: number }
interface Hand { cards: number[]; total: number; bet: number; done: boolean; result: string | null }
interface Player { id: number; name: string; hands: Hand[]; insurance: number; insuranceReturned: number; net: number | null }
type Move = 'hit' | 'stand' | 'split' | 'double' | 'surrender' | 'insure' | 'decline'
interface Table extends Summary {
  phase: 'lobby' | 'insurance' | 'player' | 'done'
  betRemaining: number
  betDuration: number
  dealer: (number | null)[]
  players: Player[]
  active: { id: number; hand: number } | null
  options: { action: Move; cost: number }[]
  turn: string
  seconds: number
  round: string
  balance: number
}

const PATH = '/kaszino/blackjack'
const LABEL: Record<Move, string> = { hit: 'Lapot kérek', stand: 'Megállok', split: 'Splitelés', double: 'Duplázás',
  surrender: 'Feladás', insure: 'Kérek biztosítást', decline: 'Nem kérek biztosítást' }
const RESULTS: Record<string, string> = { blackjack: 'Blackjack', win: 'Nyert', push: 'Döntetlen', lose: 'Vesztett',
  bust: 'Besokallt', surrender: 'Feladva' }

export default function BlackjackTables({ table }: { table?: number }) {
  return table ? <SharedTable key={table} id={table} /> : <Lobby />
}

function Lobby() {
  const [tables, setTables] = useState<LobbyTable[]>([])
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const current = tables.find(t => t.joined)
  useEffect(() => {
    let active = true
    let pending = false
    const poll = async () => {
      if (pending) return
      pending = true
      try {
        const reply = await api<{ tables: LobbyTable[] }>('bjtable.lobby')
        if (active) setTables(reply.tables)
      } catch (e) { if (active) setError((e as Error).message) } finally { pending = false }
    }
    poll()
    const timer = setInterval(poll, 2500)
    return () => { active = false; clearInterval(timer) }
  }, [])

  async function enter(action: 'create' | 'join', body: object) {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      const { id } = await api<{ id: number }>('bjtable.' + action, body)
      navigate(PATH + '/' + id)
    } catch (e) { setError((e as Error).message) } finally { setBusy(false) }
  }
  function create(event: FormEvent) { event.preventDefault(); enter('create', { name }) }

  return (
    <div className="bjt">
      <header className="page-head compact">
        <div><Link to="/kaszino" className="back-link">← Kaszinó</Link><h1>Blackjack-asztalok</h1>
          <p>Válassz asztalt, nézd meg, kik ülnek ott, és játsszatok egy közös osztó ellen.</p></div>
        <Link to={PATH + '/egyeni'} className="button">Egyéni blackjack</Link>
      </header>
      {error && <p className="error-text" role="alert">{error}</p>}
      <div className="bjt-lobby">
        {tables.map(t => (
          <section className="card bjt-lobby-card" key={t.id}>
            <div className="card-head"><h2>{t.name}</h2><span className="pill teal">{t.members.length}/{t.capacity} hely</span></div>
            <p className={t.betRemaining ? 'gold' : 'muted'}>{t.playing ? 'Leosztás folyamatban' :
              t.betRemaining ? 'Nyitott tétidő · kb. ' + Math.ceil(t.betRemaining / 1000) + ' mp' : 'Várakozás az első tétre'}</p>
            <ul>{t.members.map(person => <li key={person.id}>{person.name}</li>)}</ul>
            {t.members.length === 0 && <p className="muted">Szabad asztal</p>}
            <button type="button" className="button primary" disabled={busy || (!t.joined && (t.playing || t.members.length >= t.capacity || Boolean(current)))}
              onClick={() => t.joined ? navigate(PATH + '/' + t.id) : enter('join', { table: t.id })}>
              {t.joined ? 'Vissza az asztalhoz' : t.playing ? 'Leosztás folyamatban' : t.members.length >= t.capacity ? 'Megtelt' : 'Leülök'}
            </button>
          </section>
        ))}
      </div>
      <form className="card bjt-create" onSubmit={create}>
        <label className="field"><span>Új asztal neve</span><input value={name} onChange={event => setName(event.target.value)} maxLength={30} required /></label>
        <button className="button" type="submit" disabled={busy || Boolean(current)}>Asztal nyitása</button>
      </form>
    </div>
  )
}

function SharedTable({ id }: { id: number }) {
  const { user, setBalance } = useSession()
  const [table, setTable] = useState<Table | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [bet, setBet] = useState(20)
  const [betTime, setBetTime] = useState({ remaining: 0, sampledAt: 0 })
  const changing = useRef(false)
  const revision = useRef(0)
  useEffect(() => {
    let active = true
    let pending = false
    const poll = async () => {
      if (pending || changing.current) return
      const expected = revision.current
      pending = true
      try {
        const next = await api<Table>('bjtable.state', { table: id })
        if (active && expected === revision.current) {
          setTable(next)
          setBetTime({ remaining: next.betRemaining, sampledAt: performance.now() })
          setBalance(next.balance)
        }
      } catch (e) { if (active) setError((e as Error).message) } finally { pending = false }
    }
    poll()
    const timer = setInterval(poll, 1200)
    return () => { active = false; clearInterval(timer) }
  }, [id, setBalance])

  async function send(action: 'act' | 'join' | 'leave' | 'bet', body: object = {}) {
    if (changing.current) return
    changing.current = true
    revision.current++
    setBusy(true)
    setError('')
    try {
      const result = await api<Table>('bjtable.' + action, { table: id, ...body })
      if (action === 'leave') navigate(PATH)
      else {
        const next = action === 'join' ? await api<Table>('bjtable.state', { table: id }) : result
        setTable(next)
        setBetTime({ remaining: next.betRemaining, sampledAt: performance.now() })
        setBalance(next.balance)
      }
    } catch (e) { setError((e as Error).message) } finally { changing.current = false; setBusy(false) }
  }

  const active = table?.active && table.players.find(player => player.id === table.active?.id)
  const ownTurn = active && active.id === user?.id
  const playing = table?.phase === 'player' || table?.phase === 'insurance'
  const ownBet = table?.members.find(seat => seat.id === user?.id)?.bet ?? 0
  const players = table?.players.filter(player => playing || table.members.some(seat => seat.id === player.id)) ?? []
  const waiting = table?.members.filter(seat => !players.some(player => player.id === seat.id)) ?? []
  return (
    <div className="bjt">
      <header className="page-head compact">
        <div>{!table?.joined && <Link to={PATH} className="back-link">← Asztalok</Link>}
          <h1>{table?.name ?? 'Blackjack-asztal'}</h1>
          <p>Öt hely és egy közös osztó</p></div>
        {table?.joined && <button className="button" onClick={() => send('leave')} disabled={busy}>Felállok</button>}
      </header>
      {error && <p className="error-text" role="alert">{error}</p>}
      {table ? (
        <>
          {!playing && <BetTimer sample={betTime} duration={table.betDuration} />}
          <div className="bj-table bjt-felt" aria-label="Közös blackjack-asztal">
            <div className="dealer-zone"><div className="zone-label">Osztó</div>
              <div className="cards" key={table.round}>{table.dealer.length ?
                table.dealer.map((card, i) => <PlayingCard key={i + ':' + card} card={card} delay={i * 65} />) :
                <div className="bjt-deck" aria-hidden="true">♠</div>}</div>
              <div className="bjt-rule">Blackjack 3:2 · Az osztó minden 17-en megáll</div>
            </div>
            <div className="bjt-seats">
              {players.map(player => (
                <section key={player.id} className={'bjt-seat' + (active?.id === player.id ? ' current' : '')}>
                  <h2>{player.name}{player.id === user?.id && ' · Te'}</h2>
                  {!playing && table.members.some(seat => seat.id === player.id && seat.bet > 0) &&
                    <p className="gold">Következő tét {dime(table.members.find(seat => seat.id === player.id)?.bet ?? 0)} ◆</p>}
                  {player.hands.map((hand, n) => (
                    <div className={'hand' + (active?.id === player.id && table.active?.hand === n ? ' active' : '')} key={n}>
                      <p className="zone-label">{n + 1}. kéz · {hand.total} pont<br />{dime(hand.bet)} ◆</p>
                      <div className="cards" key={table.round}>{hand.cards.map((card, i) => <PlayingCard key={i + ':' + card} card={card} delay={i * 75} />)}</div>
                      {hand.result && <span className={'verdict ' + hand.result}>{RESULTS[hand.result]}</span>}
                    </div>
                  ))}
                  {player.insurance > 0 && <p className="muted">Biztosítás {dime(player.insurance)} ◆
                    {player.net !== null && ' · Kifizetve ' + dime(player.insuranceReturned) + ' ◆'}</p>}
                  {player.net !== null && <p className="bjt-net">Eredmény <b>{signed(player.net)} ◆</b></p>}
                </section>
              ))}
              {waiting.map(person => (
                <div className="bjt-seat" key={person.id}><b>{person.name}{person.id === user?.id && ' · Te'}</b>
                  <p className={person.bet ? 'gold' : 'muted'}>{person.bet ? dime(person.bet) + ' ◆ tét' :
                    playing ? 'Kimaradt ebből a körből' : 'Tétre vár'}</p></div>
              ))}
              {Array.from({ length: Math.max(0, table.capacity - waiting.length - players.length) }, (_, i) =>
                <div className="bjt-seat open" key={'open' + i}>Szabad hely</div>,
              )}
            </div>
          </div>
          <div className={'card bjt-controls' + (!playing ? ' betting' : ownTurn ? ' act-now' : '')}>
            <p aria-live="polite">
              {active ? (ownTurn ? table.phase === 'insurance' ? 'Az osztó ászt mutat. Kérsz biztosítást?'
                : 'Te jössz, ' + ((table.active?.hand ?? 0) + 1) + '. kéz' : active.name + ' van soron')
                : ownBet ? 'Rögzített téted ' + dime(ownBet) + ' ◆' : 'Tegyél tétet a következő leosztáshoz.'}
            </p>
            {active && <span className="pill">{table.seconds} mp</span>}
            <div className="row">
              {table.options.map(({ action, cost }) => <button key={action} className="button primary" disabled={busy || table.seconds === 0}
                onClick={() => send('act', { action, turn: table.turn })}>{LABEL[action]}{cost > 0 && ' · ' + dime(cost) + ' ◆'}</button>)}
              {!table.joined && !playing && table.members.length < table.capacity &&
                <button className="button primary" disabled={busy} onClick={() => send('join')}>Leülök</button>}
              {!table.joined && playing && <span className="muted">A következő körre ülhetsz le.</span>}
            </div>
            {table.joined && !playing && (
              <form className="bjt-bet" onSubmit={event => { event.preventDefault(); send('bet', { bet, round: table.round }) }}>
                <label className="field"><span>Tét Dime-ban</span><input type="number" step={2} min={2} max={10000} required value={bet}
                  onChange={event => setBet(Number(event.target.value))} /></label>
                <button className="button primary" disabled={busy} type="submit">{ownBet ? 'Tét módosítása' : 'Tét rögzítése'}</button>
                {ownBet > 0 && <button className="button" disabled={busy} type="button" onClick={() => send('bet', { bet: 0, round: table.round })}>Tét törlése</button>}
              </form>
            )}
          </div>
          <details className="card payouts">
            <summary>A közös asztal szabályai</summary>
            <p>Az első tét 10 másodperces visszaszámlálást indít. A lejáratkor az osztó automatikusan oszt azoknak, akiknek van érvényes tétjük és elég Dime-juk. A tétek 2 és 10&nbsp;000 közötti páros összegek.</p>
            <p>A blackjack 3:2-t, a biztosítás 2:1-et fizet. Egy döntésre 40 másodperc jut. Ha az idő lejár, a soron lévő kéz megáll, a biztosítási döntés pedig kimarad. Távozáskor a kezeid megállnak és a kör végén elszámoljuk őket.</p>
          </details>
        </>
      ) : !error && <div className="loading-screen"><div className="spinner" /></div>}
    </div>
  )
}

function BetTimer({ sample, duration }: { sample: { remaining: number; sampledAt: number }; duration: number }) {
  const [tick, setTick] = useState(0)
  useEffect(() => {
    if (!sample.remaining) return
    const timer = setInterval(() => setTick(performance.now()), 75)
    return () => clearInterval(timer)
  }, [sample])
  const remaining = Math.max(0, sample.remaining - Math.max(0, tick - sample.sampledAt))
  const running = Boolean(sample.remaining)
  return (
    <div className={'bjt-clock' + (running ? ' running' : '')}>
      <div>
        <h2>{running ? 'Tétidő' : 'Várakozás az első tétre'}</h2>
        <p>{running ? 'A szerver az idő lejártakor oszt.' : 'Az első rögzített tét után mindenkinek 10 másodperce van beszállni.'}</p>
      </div>
      {running && <>
        <strong className="bjt-count">{Math.ceil(remaining / 1000)} <small>mp</small></strong>
        <progress aria-label="Hátralévő tétidő" max={duration} value={remaining} />
      </>}
    </div>
  )
}
