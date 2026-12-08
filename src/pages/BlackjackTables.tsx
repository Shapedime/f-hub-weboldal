import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { Icon } from '../components/Icons'
import { PlayingCard } from '../components/PlayingCard'
import { api, ApiError } from '../lib/api'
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
  betWindow: number
  dealer: (number | null)[]
  players: Player[]
  active: { id: number; hand: number } | null
  options: { action: Move; cost: number }[]
  turn: string
  seconds: number
  round: string
  balance: number
}
interface Snapshot { table: Table; betEnds: number; turnEnds: number }

const PATH = '/kaszino/blackjack'
const LABEL: Record<Move, string> = { hit: 'Lapot kérek', stand: 'Megállok', split: 'Splitelés', double: 'Duplázás',
  surrender: 'Feladás', insure: 'Kérek biztosítást', decline: 'Nem kérek biztosítást' }
const RESULTS: Record<string, string> = { blackjack: 'Blackjack', win: 'Nyert', push: 'Döntetlen', lose: 'Vesztett',
  bust: 'Besokallt', surrender: 'Feladva' }
const CHIPS = [2, 20, 50, 100, 250]

const TABLE_STATUS = {
  connecting: { tone: 'closed', icon: 'refresh', title: 'Kapcsolódás az asztalhoz',
    text: 'A következő kapcsolódáskor az asztal magától frissül.' },
  dealing: { tone: 'closed', icon: 'lock', title: 'Tét lezárva · Osztás következik',
    text: 'Az osztó a rögzített tétekhez oszt lapot.' },
  full: { tone: 'closed', icon: 'lock', title: 'Az asztal megtelt',
    text: 'Várhatsz itt egy szabad helyre, vagy választhatsz másik asztalt.' },
  open: { tone: 'open', icon: 'coins', title: 'Most tehetsz tétet',
    text: 'Az első rögzített tét indítja a 10 másodperces visszaszámlálást.' },
  countdown: { tone: 'countdown', icon: 'bolt', title: 'Fut a tétidő',
    text: 'A visszaszámlálás végéig rögzítheted vagy módosíthatod a téted.' },
  playing: { tone: 'playing', icon: 'play', title: 'Leosztás folyamatban',
    text: 'A következő körre az elszámolás után lehet tétet tenni.' },
}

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
        const reply = await api<{ tables: LobbyTable[] }>('bjtable.lobby', {}, 6000)
        if (active) { setTables(reply.tables); setError('') }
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
        {tables.map(t => {
          const full = t.members.length >= t.capacity
          const state = t.playing ? 'playing' : t.betRemaining ? 'countdown' : full ? 'closed' : 'open'
          const caption = t.playing ? 'Kör folyamatban' : t.betRemaining ? 'Fut a tétidő' : full ? 'Minden hely foglalt' : 'Nyitott asztal'
          const canJoin = !t.playing && !full && !current
          return (
            <section className={'card bjt-lobby-card ' + state} key={t.id}>
              <div className="card-head"><h2>{t.name}</h2><span className="pill">{t.members.length}/{t.capacity} hely</span></div>
              <span className="bjt-table-tag">{caption}</span>
              <ul>{t.members.map(person => <li key={person.id}>{person.name}</li>)}</ul>
              {canJoin && !t.joined ? (
                <button type="button" className="button primary" disabled={busy} onClick={() => enter('join', { table: t.id })}>Leülök</button>
              ) : (
                <Link to={PATH + '/' + t.id} className={'button' + (t.joined ? ' primary' : '')}>
                  {t.joined ? 'Vissza az asztalhoz' : 'Megnézem az asztalt'}
                </Link>
              )}
            </section>
          )
        })}
      </div>
      <form className="card bjt-create" onSubmit={create}>
        <label className="field"><span>Új asztal neve</span><input value={name} onChange={event => setName(event.target.value)} maxLength={30} required /></label>
        <button className="button" type="submit" disabled={busy || Boolean(current)}>Asztal nyitása</button>
      </form>
    </div>
  )
}

function SharedTable({ id }: { id: number }) {
  const { user, setBalance, toast } = useSession()
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null)
  const [loadError, setLoadError] = useState('')
  const [busy, setBusy] = useState(false)
  const [bet, setBet] = useState('20')
  const [tick, setTick] = useState(0)
  const changing = useRef(false)
  const revision = useRef(0)
  const table = snapshot?.table

  const apply = useCallback((next: Table) => {
    const now = performance.now()
    setSnapshot(previous => {
      const betEnds = now + next.betRemaining
      return {
        table: next,
        betEnds: next.betWindow && previous?.table.betWindow === next.betWindow
          ? Math.min(previous.betEnds, betEnds) : betEnds,
        turnEnds: now + next.seconds * 1000,
      }
    })
    setTick(now)
    setLoadError('')
    setBalance(next.balance)
  }, [setBalance])

  useEffect(() => {
    let active = true
    let pending = false
    const poll = async () => {
      if (pending || changing.current) return
      const expected = revision.current
      pending = true
      try {
        const next = await api<Table>('bjtable.state', { table: id }, 6000)
        if (active && expected === revision.current) apply(next)
      } catch (e) {
        if (active && expected === revision.current) setLoadError((e as Error).message)
      } finally { pending = false }
    }
    poll()
    const timer = setInterval(poll, 1000)
    window.addEventListener('focus', poll)
    return () => { active = false; clearInterval(timer); window.removeEventListener('focus', poll) }
  }, [id, apply])

  const timing = Boolean(table?.betWindow || table?.active)
  useEffect(() => {
    if (!timing) return
    const timer = setInterval(() => setTick(performance.now()), 80)
    return () => clearInterval(timer)
  }, [timing])

  async function refresh() {
    try {
      apply(await api<Table>('bjtable.state', { table: id }, 6000))
    } catch (e) {
      setLoadError((e as Error).message)
    }
  }

  async function send(action: 'act' | 'join' | 'leave' | 'bet', body: object = {}) {
    if (changing.current || !table || loadError) return
    if ((action === 'bet' || action === 'join') && table.betWindow && snapshot.betEnds <= performance.now()) return
    changing.current = true
    revision.current++
    setBusy(true)
    try {
      const result = await api<Table>('bjtable.' + action, { table: id, ...body }, 8000)
      if (action === 'leave') navigate(PATH)
      else if (action === 'join') await refresh()
      else apply(result)
    } catch (e) {
      if (e instanceof ApiError && [0, 402, 409].includes(e.status)) {
        await refresh()
        if (e.status === 409 && action === 'bet') {
          toast('info', 'A téted nem változott', 'Az asztal állapota közben frissült.')
          return
        }
      }
      toast('error', (e as Error).message)
    } finally { changing.current = false; setBusy(false) }
  }

  const active = table?.active && table.players.find(player => player.id === table.active?.id)
  const ownTurn = active && active.id === user?.id
  const playing = table?.phase === 'player' || table?.phase === 'insurance'
  const ownBet = table?.members.find(seat => seat.id === user?.id)?.bet ?? 0
  const remaining = table?.betWindow && snapshot ? Math.max(0, snapshot.betEnds - tick) : 0
  const closed = Boolean(table?.betWindow && !remaining)
  const full = Boolean(table && table.members.length >= table.capacity)
  const canJoin = table && !table.joined && !full && !playing && !closed
  const canBet = table?.joined && !playing && !closed
  const turnSeconds = table?.active && snapshot ? Math.ceil(Math.max(0, snapshot.turnEnds - tick) / 1000) : 0
  const maxBet = Math.floor(Math.min(10000, table?.balance ?? 0) / 2) * 2
  const stake = Number(bet)
  const players = table?.players.filter(player => playing || table.members.some(seat => seat.id === player.id)) ?? []
  const waiting = table?.members.filter(seat => !players.some(player => player.id === seat.id)) ?? []
  const windowBody = { round: table?.round ?? '', betWindow: table?.betWindow ?? 0 }

  let status = TABLE_STATUS.open
  if (loadError) status = TABLE_STATUS.connecting
  else if (closed) status = TABLE_STATUS.dealing
  else if (ownTurn && table) status = {
    ...TABLE_STATUS.playing, title: 'Te következel',
    text: table.phase === 'insurance' ? 'Az osztó ászt mutat. Kérsz biztosítást?'
      : ((table.active?.hand ?? 0) + 1) + '. kéz van soron.',
  }
  else if (playing) status = {
    ...TABLE_STATUS.playing, text: active ? active.name + ' van soron. ' + TABLE_STATUS.playing.text : TABLE_STATUS.playing.text,
  }
  else if (full && !table?.joined) status = TABLE_STATUS.full
  else if (remaining > 0) status = table?.joined ? TABLE_STATUS.countdown : {
    ...TABLE_STATUS.countdown, text: 'Még leülhetsz és tehetsz tétet a visszaszámlálás végéig.',
  }
  else if (!table?.joined) status = { ...TABLE_STATUS.open, title: 'Most leülhetsz' }

  return (
    <div className="bjt">
      <header className="page-head compact">
        <div>{!table?.joined && <Link to={PATH} className="back-link">← Asztalok</Link>}
          <h1>{table?.name ?? 'Blackjack-asztal'}</h1>
          <p>Öt hely és egy közös osztó</p></div>
        {table?.joined && <button className="button" onClick={() => send('leave')} disabled={busy || Boolean(loadError)}>Felállok</button>}
      </header>
      {loadError && <p className="error-text" role="status">{loadError} Az asztal újracsatlakozik.</p>}
      {table ? (
        <>
          <section className={'bjt-phase ' + status.tone}>
            <div className="bjt-phase-symbol">
              <Icon name={status.icon} size={25} />
            </div>
            <div className="bjt-phase-copy" role="status">
              <h2>{status.title}</h2>
              <p>{status.text}</p>
            </div>
            {!loadError && (remaining > 0 || playing) && (
              <strong className="bjt-count" aria-label={(playing ? 'Döntési idő ' + turnSeconds : 'Tétidő ' + Math.ceil(remaining / 1000)) + ' másodperc'}>
                {playing ? turnSeconds : Math.ceil(remaining / 1000)} <small>mp</small>
              </strong>
            )}
            {!loadError && remaining > 0 && <progress aria-label="Hátralévő tétidő" max={table.betDuration} value={remaining} />}
            {!loadError && ownBet > 0 && !playing && (
              <p className="bjt-receipt" role="status"><Icon name="check" size={18} /> Téted rögzítve <strong>{dime(ownBet)} ◆</strong></p>
            )}
            {canJoin && <button className="button primary bjt-join" disabled={busy || Boolean(loadError)} onClick={() => send('join')}>Leülök</button>}
          </section>
          {canBet && (
            <form className="card bjt-bet" onSubmit={event => {
              event.preventDefault()
              if (stake >= 2 && stake <= maxBet && stake % 2 === 0) send('bet', { bet: stake, ...windowBody })
            }}>
              <div className="bjt-presets" aria-label="Gyakori tétek" role="group">
                {CHIPS.map(chip => <button key={chip} type="button" className="bjt-chip" aria-pressed={stake === chip}
                  aria-label={dime(chip) + ' Dime kiválasztása'} disabled={busy || Boolean(loadError) || chip > maxBet}
                  onClick={() => setBet(String(chip))}>{chip}</button>)}
              </div>
              <label className="field"><span>Tét Dime-ban</span>
                <input type="number" step={2} min={2} max={maxBet} required value={bet}
                  disabled={busy || Boolean(loadError) || maxBet < 2}
                  onChange={event => setBet(event.target.value)} />
              </label>
              <button className="button primary" disabled={busy || Boolean(loadError) || stake < 2 || stake > maxBet || stake % 2 !== 0}
                type="submit">{ownBet ? 'Tét módosítása' : 'Tét rögzítése'}</button>
              {ownBet > 0 && <button className="button" disabled={busy || Boolean(loadError)} type="button"
                onClick={() => send('bet', { bet: 0, ...windowBody })}>Tét törlése</button>}
              {maxBet < 2 ? <p className="bjt-bet-note">A legkisebb tét 2 ◆. <Link to="/" className="back-link">Dime-szerzés</Link></p>
                : stake > maxBet ? <p className="bjt-bet-note">Most legfeljebb {dime(maxBet)} ◆ a téted.</p>
                  : stake >= 2 && stake % 2 !== 0 && <p className="bjt-bet-note">Páros összeget adj meg a tétedhez.</p>}
            </form>
          )}
          {ownTurn && (
            <div className="card bjt-controls act-now">
              {table.options.map(({ action, cost }) => <button key={action} className="button primary" disabled={busy || Boolean(loadError) || !turnSeconds}
                onClick={() => send('act', { action, turn: table.turn })}>{LABEL[action]}{cost > 0 && ' · ' + dime(cost) + ' ◆'}</button>)}
            </div>
          )}
          <div className="bj-table bjt-felt" aria-label="Közös blackjack-asztal">
            <div className="dealer-zone"><div className="zone-label">{table.phase === 'done' ? 'Előző leosztás · osztó' : 'Osztó'}</div>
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
                    playing || closed ? 'Kimaradt ebből a körből' : 'Tétre vár'}</p></div>
              ))}
              {Array.from({ length: Math.max(0, table.capacity - waiting.length - players.length) }, (_, i) =>
                <div className="bjt-seat open" key={'open' + i}>Szabad hely</div>,
              )}
            </div>
          </div>
          <details className="card payouts">
            <summary>A közös asztal szabályai</summary>
            <p>Az első tét 10 másodperces visszaszámlálást indít. A lejáratkor az osztó automatikusan oszt azoknak, akiknek van érvényes tétjük és elég Dime-juk. A tétek 2 és 10&nbsp;000 közötti páros összegek.</p>
            <p>A blackjack 3:2-t, a biztosítás 2:1-et fizet. Egy döntésre 40 másodperc jut. Ha az idő lejár, a soron lévő kéz megáll, a biztosítási döntés pedig kimarad. Távozáskor a kezeid megállnak és a kör végén elszámoljuk őket.</p>
          </details>
        </>
      ) : !loadError && <div className="loading-screen" role="status" aria-label="Asztal betöltése"><div className="spinner" /></div>}
    </div>
  )
}
