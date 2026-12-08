import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { BlackjackClock, BlackjackDecisionBar, BlackjackPayout, BlackjackStake, type BlackjackAction } from '../components/BlackjackRound'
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
interface Hand { cards: number[]; total: number; bet: number; done: boolean; result: string | null; returned: number }
interface Player {
  id: number
  name: string
  hands: Hand[]
  insurance: number
  insuranceReturned: number
  net: number | null
  settlement: { wagered: number; returned: number } | null
}
interface Table extends Summary {
  phase: 'lobby' | 'insurance' | 'player' | 'done'
  betRemaining: number
  betDuration: number
  betWindow: number
  dealer: (number | null)[]
  dealerTotal: number | null
  players: Player[]
  active: { id: number; hand: number } | null
  options: { action: BlackjackAction; cost: number }[]
  turn: string
  seconds: number
  turnDeadline: number
  turnRemaining: number
  turnDuration: number
  round: string
  balance: number
}
interface Snapshot { table: Table; betEnds: number; turnEnds: number; announceResult: boolean }

const PATH = '/kaszino/blackjack'
const RESULTS: Record<string, string> = { blackjack: 'Blackjack', win: 'Nyert', push: 'Döntetlen', lose: 'Vesztett',
  bust: 'Besokallt', surrender: 'Feladva' }
const CHIPS = [2, 20, 50, 100, 250]
const ROUND_STEPS = ['Tétidő', 'Leosztás', 'Kifizetés']

const TABLE_STATUS = {
  connecting: { tone: 'closed', icon: 'refresh', title: 'Kapcsolódás az asztalhoz',
    text: 'A következő kapcsolódáskor az asztal magától frissül.' },
  dealing: { tone: 'playing', icon: 'lock', title: 'A tétidő véget ért',
    text: 'Az osztó a rögzített tétekhez oszt lapot.' },
  full: { tone: 'closed', icon: 'lock', title: 'Az asztal megtelt',
    text: 'Várhatsz itt egy szabad helyre, vagy választhatsz másik asztalt.' },
  open: { tone: 'open', icon: 'coins', title: 'Most tehetsz tétet',
    text: 'Az első rögzített tét indítja a 10 másodperces visszaszámlálást.' },
  countdown: { tone: 'countdown', icon: 'bolt', title: 'Elindult a tétidő',
    text: 'A visszaszámlálás végéig rögzítheted vagy módosíthatod a téted.' },
  playing: { tone: 'playing', icon: 'play', title: 'Leosztás folyamatban',
    text: 'A következő körre az elszámolás után lehet tétet tenni.' },
  done: { tone: 'settled', icon: 'check', title: 'Véget ért a kör',
    text: 'A tétek elszámolása kész. Már megteheted a következő téted.' },
}

export default function BlackjackTables({ table }: { table?: number }) {
  return table ? <SharedTable key={table} id={table} /> : <Lobby />
}

function Lobby() {
  const { toast } = useSession()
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
    } catch (e) { toast('error', (e as Error).message) } finally { setBusy(false) }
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
  const [expiredWindow, setExpiredWindow] = useState(0)
  const changing = useRef(false)
  const revision = useRef(0)
  const mounted = useRef(false)
  const betForm = useRef<HTMLFormElement>(null)
  const table = snapshot?.table

  const apply = useCallback((next: Table) => {
    const now = performance.now()
    setSnapshot(previous => {
      const betEnds = now + next.betRemaining
      const turnEnds = now + (next.turnRemaining ?? next.seconds * 1000)
      return {
        table: next,
        announceResult: next.phase === 'done' && Boolean(previous && (
          previous.table.phase !== 'done' || previous.table.round !== next.round || previous.announceResult
        )),
        betEnds: next.betWindow && previous?.table.betWindow === next.betWindow
          ? Math.min(previous.betEnds, betEnds) : betEnds,
        turnEnds: next.turnDeadline && previous?.table.turnDeadline === next.turnDeadline
          ? Math.min(previous.turnEnds, turnEnds) : turnEnds,
      }
    })
    setLoadError('')
    setBalance(next.balance)
  }, [setBalance])

  useEffect(() => {
    mounted.current = true
    let active = true
    let pending = false
    let timer: ReturnType<typeof setTimeout>
    const schedule = (wait: number) => {
      if (active) timer = setTimeout(poll, document.hidden ? 7000 : wait)
    }
    const poll = async () => {
      clearTimeout(timer)
      if (pending) return
      if (changing.current) { schedule(220); return }
      const expected = revision.current
      let delay = 1400
      pending = true
      try {
        const next = await api<Table>('bjtable.state', { table: id }, 6000)
        if (active && expected === revision.current) apply(next)
        if (next.betWindow) delay = Math.min(750, Math.max(100, next.betRemaining + 35))
        else if (next.active) delay = Math.min(850, Math.max(100, (next.turnRemaining ?? next.seconds * 1000) + 35))
      } catch (e) {
        if (active && expected === revision.current) setLoadError((e as Error).message)
        delay = 2300
      } finally { pending = false; schedule(delay) }
    }
    const wake = () => { if (!document.hidden) poll() }
    poll()
    window.addEventListener('focus', wake)
    document.addEventListener('visibilitychange', wake)
    return () => {
      mounted.current = false
      active = false
      clearTimeout(timer)
      window.removeEventListener('focus', wake)
      document.removeEventListener('visibilitychange', wake)
    }
  }, [id, apply])

  const windowId = table?.betWindow ?? 0
  const betEnds = snapshot?.betEnds ?? 0
  useEffect(() => {
    if (!windowId) return
    const timer = setTimeout(() => setExpiredWindow(windowId), Math.max(0, betEnds - performance.now()))
    return () => clearTimeout(timer)
  }, [windowId, betEnds])

  async function refresh() {
    try {
      const next = await api<Table>('bjtable.state', { table: id }, 6000)
      if (mounted.current) apply(next)
    } catch (e) {
      if (mounted.current) setLoadError((e as Error).message)
    }
  }

  async function send(action: 'act' | 'join' | 'leave' | 'bet', body: object = {}) {
    if (changing.current || !table || loadError) return
    if ((action === 'bet' || action === 'join') && table.betWindow && snapshot.betEnds <= performance.now()) return
    if (action === 'act' && snapshot.turnEnds <= performance.now()) return
    changing.current = true
    revision.current++
    setBusy(true)
    try {
      const result = await api<Table>('bjtable.' + action, { table: id, ...body }, 8000)
      if (!mounted.current) return
      if (action === 'leave') navigate(PATH)
      else if (action === 'join') await refresh()
      else apply(result)
    } catch (e) {
      if (!mounted.current) return
      if (e instanceof ApiError && [0, 402, 403, 409].includes(e.status)) {
        await refresh()
        if (!mounted.current) return
        if (e.status === 409 && action === 'bet') {
          toast('info', 'A téted nem változott', 'Az asztal állapota közben frissült.')
          return
        }
      }
      toast('error', (e as Error).message)
    } finally {
      changing.current = false
      if (mounted.current) setBusy(false)
    }
  }

  const active = table?.active && table.players.find(player => player.id === table.active?.id)
  const ownTurn = Boolean(active && active.id === user?.id)
  const playing = table?.phase === 'player' || table?.phase === 'insurance'
  const settled = table?.phase === 'done'
  const ownBet = table?.members.find(seat => seat.id === user?.id)?.bet ?? 0
  const closed = Boolean(windowId && (windowId === expiredWindow || !table?.betRemaining))
  const countdown = windowId > 0 && !closed
  const full = Boolean(table && table.members.length >= table.capacity)
  const canJoin = table && !table.joined && !full && !playing && !closed
  const canBet = table?.joined && !playing && !closed
  const maxBet = Math.floor(Math.min(10000, table?.balance ?? 0) / 2) * 2
  const stake = Number(bet)
  const handsByPlayer = new Map(table?.players.map(player => [player.id, player]))
  const seats = table?.members.map(member => ({ member, player: handsByPlayer.get(member.id) })) ?? []
  if (playing && table) {
    for (const player of table.players) {
      if (!seats.some(({ member }) => member.id === player.id)) {
        seats.push({ member: { id: player.id, name: player.name, bet: 0 }, player })
      }
    }
  }
  const windowBody = { round: table?.round ?? '', betWindow: table?.betWindow ?? 0 }
  const ownSettlement = settled && user ? handsByPlayer.get(user.id)?.settlement : null
  const activeHand = active && table?.active ? active.hands[table.active.hand] : null
  const activeDetail = table?.phase === 'insurance' ? 'Biztosítási döntés' : activeHand
    ? `${(table?.active?.hand ?? 0) + 1}. kéz · ${activeHand.total} pont` : undefined
  const roundStep = playing || closed ? 1 : settled && !countdown ? 2 : 0

  let status = TABLE_STATUS.open
  if (loadError) status = TABLE_STATUS.connecting
  else if (closed) status = TABLE_STATUS.dealing
  else if (ownTurn && table) status = {
    ...TABLE_STATUS.playing, title: 'Te következel',
    text: table.phase === 'insurance' ? 'Az osztó ászt mutat. Kérsz biztosítást?'
      : ((table.active?.hand ?? 0) + 1) + '. kéz van soron.',
  }
  else if (playing) status = {
    ...TABLE_STATUS.playing, title: active ? active.name + ' következik' : TABLE_STATUS.playing.title,
  }
  else if (countdown) status = table?.joined ? TABLE_STATUS.countdown : {
    ...TABLE_STATUS.countdown, text: full ? 'Minden hely foglalt. Nézőként követheted a leosztást.'
      : 'Még leülhetsz és tehetsz tétet a visszaszámlálás végéig.',
  }
  else if (settled) status = table?.joined ? TABLE_STATUS.done : {
    ...TABLE_STATUS.done, text: full ? 'A tétek elszámolása kész. Minden hely foglalt.'
      : 'A tétek elszámolása kész. Most leülhetsz a következő körhöz.',
  }
  else if (full && !table?.joined) status = TABLE_STATUS.full
  else if (!table?.joined) status = { ...TABLE_STATUS.open, title: 'Most leülhetsz' }

  return (
    <div className={'bjt' + (playing ? ' bj-dock-clearance' : '')}>
      <header className="page-head compact bjt-table-head">
        <div>{!table?.joined && <Link to={PATH} className="back-link">← Asztalok</Link>}
          <h1>{table?.name ?? 'Blackjack-asztal'}</h1>
          {table && <p>{table.members.length}/{table.capacity} hely foglalt</p>}</div>
        {table?.joined && <button className="button" onClick={() => send('leave')} disabled={busy || Boolean(loadError)}>Felállok</button>}
      </header>
      {loadError && <p className="error-text" role="status">{loadError} Az asztal újracsatlakozik.</p>}
      {table ? (
        <>
          <section className={'bjt-phase ' + status.tone}>
            <ol className="bjt-round-steps" aria-label="A kör állapota">
              {ROUND_STEPS.map((label, index) => (
                <li key={label} aria-current={roundStep === index ? 'step' : undefined}>
                  {index < roundStep ? <Icon name="check" size={15} /> : <span aria-hidden="true">{index + 1}</span>}{label}
                </li>
              ))}
            </ol>
            <div className="bjt-phase-symbol">
              <Icon name={status.icon} size={25} />
            </div>
            <div className="bjt-phase-copy" aria-live={playing ? 'off' : 'polite'} aria-atomic="true">
              <h2>{status.title}</h2>
              <p>{status.text}</p>
            </div>
            {!loadError && countdown && <BlackjackClock clock={{ ends: betEnds, duration: table.betDuration }} label="Hátralévő tétidő" />}
            {!loadError && ownBet > 0 && !playing && (
              <p className="bjt-receipt" role="status"><Icon name="check" size={18} /> Téted rögzítve <strong>{dime(ownBet)} ◆</strong></p>
            )}
            {canJoin && <button className="button primary bjt-join" disabled={busy || Boolean(loadError)} onClick={() => send('join')}>Leülök</button>}
          </section>
          {canBet && (
            <form className="card bjt-bet" ref={betForm} tabIndex={-1} aria-label="Tét megadása" onSubmit={event => {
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
          {playing && active && (
            <BlackjackDecisionBar title={ownTurn ? 'Te következel' : active.name + ' következik'}
              detail={activeDetail} cards={ownTurn ? activeHand?.cards : undefined} busy={busy || Boolean(loadError)}
              clock={snapshot ? { ends: snapshot.turnEnds, duration: table.turnDuration ?? 40000 } : undefined}
              moves={table.options} onMove={action => send('act', { action, turn: table.turn })} />
          )}
          <div className="bj-table bjt-felt" aria-label="Közös blackjack-asztal">
            <div className="dealer-zone"><div className="zone-label">
              {settled ? 'Előző leosztás · osztó' : 'Osztó'} {table.dealerTotal != null && <span className="total">
                {table.dealerTotal}{playing && ' + ?'}
              </span>}
            </div>
              <div className="cards" key={table.round}>{table.dealer.length ?
                table.dealer.map((card, i) => <PlayingCard key={i + ':' + card} card={card} delay={i * 65} />) :
                <div className="bjt-deck" aria-hidden="true">♠</div>}</div>
              <div className="bjt-rule">Blackjack 3:2 · Az osztó minden 17-en megáll</div>
            </div>
            <div className="bjt-seats">
              {seats.map(({ member, player }) => (
                <TableSeat key={member.id} member={member} player={player} round={table.round}
                  currentHand={table.active?.id === member.id ? table.active.hand : null}
                  own={member.id === user?.id} playing={playing} />
              ))}
              {Array.from({ length: Math.max(0, table.capacity - seats.length) }, (_, i) =>
                <div className="bjt-seat open" key={'open' + i}>Szabad hely</div>,
              )}
            </div>
          </div>
          {ownSettlement && (
            <BlackjackPayout key={table.round} {...ownSettlement} balance={table.balance}
              autoOpen={Boolean(snapshot?.announceResult)} onNext={canBet && !loadError ? () => {
                betForm.current?.focus({ preventScroll: true })
                betForm.current?.scrollIntoView({ block: 'center' })
              } : undefined} />
          )}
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

function TableSeat({ member, player, round, currentHand, own, playing }: {
  member: Seat; player?: Player; round: string; currentHand: number | null; own: boolean; playing: boolean
}) {
  const current = currentHand !== null
  return (
    <section className={'bjt-seat' + (current ? ' current' : '') + (own ? ' yours' : '')}
      aria-current={current ? 'true' : undefined}>
      <h2>{member.name}{own && ' · Te'}</h2>
      {playing && player && <span className="bjt-seat-status">
        {current ? 'Soron' : player.hands.every(hand => hand.done) ? 'Kész' : 'Várakozik'}
      </span>}
      {member.bet > 0 && <BlackjackStake value={member.bet} />}
      {!player && !member.bet && <p className="muted">{playing ? 'Kimaradt ebből a körből' : 'Tétre vár'}</p>}
      {!member.bet && player?.hands.map((hand, i) => (
        <div className={'hand' + (currentHand === i ? ' active' : '')} key={i}>
          <p className="zone-label">{i + 1}. kéz · {hand.total} pont<br />{dime(hand.bet)} ◆</p>
          <div className="cards" key={round}>{hand.cards.map((card, n) => (
            <PlayingCard key={n + ':' + card} card={card} delay={Math.min(n, 2) * 55} />
          ))}</div>
          {hand.result && <span className={'verdict ' + hand.result}>
            {RESULTS[hand.result]}{hand.returned > 0 && ' · ' + dime(hand.returned) + ' ◆'}
          </span>}
        </div>
      ))}
      {!member.bet && !!player?.insurance && <p className="muted">Biztosítás {dime(player.insurance)} ◆
        {player.net !== null && ' · Kifizetve ' + dime(player.insuranceReturned) + ' ◆'}</p>}
      {!member.bet && player?.net != null && <p className="bjt-net">Eredmény <b>{signed(player.net)} ◆</b></p>}
    </section>
  )
}
