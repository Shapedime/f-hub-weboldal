import { useEffect, useRef, useState } from 'react'
import { BlackjackDecisionBar, BlackjackPayout, BlackjackStake, type BlackjackAction as Action } from '../components/BlackjackRound'
import { DimeIcon } from '../components/Dime'
import { Icon } from '../components/Icons'
import { PlayingCard as Card } from '../components/PlayingCard'
import { api, ApiError } from '../lib/api'
import { dime, signed } from '../lib/format'
import { Link } from '../lib/router'
import { useSession } from '../lib/session-context'
import '../styles/casino.css'

interface Hand { cards: number[]; bet: number; total: number; soft: boolean; doubled: boolean; done: boolean; result: string | null; returned: number; fromSplit: boolean }
interface Game {
  phase: 'insurance' | 'player' | 'done'
  bet: number
  hands: Hand[]
  active: number
  turn: string | null
  dealer: (number | null)[]
  dealerTotal: number
  dealerSoft: boolean
  insurance: number
  insuranceReturned: number
  wagered: number
  returned: number
  options: Action[]
  shoeLeft: number
  shoeSize: number
}
interface Reply { game: Game | null; balance: number; shoeLeft: number }

const CHIPS = [2, 20, 100, 500, 2500]
const MIN_BET = 2
const MAX_BET = 10000
const RESULT: Record<string, string> = { win: 'Nyert', lose: 'Vesztett', push: 'Döntetlen', bust: 'Besokallt', blackjack: 'BLACKJACK!', surrender: 'Feladva' }

const value = (c: number) => { const r = c % 13; return r === 0 ? 11 : r >= 9 ? 10 : r + 1 }

/** Basic strategy for 6 decks, dealer stands on soft 17, double after split, late surrender. */
function basicStrategy(cards: number[], up: number, options: Action[]): Action {
  let total = 0, aces = 0
  for (const c of cards) { const v = value(c); total += v; if (v === 11) aces++ }
  while (total > 21 && aces) { total -= 10; aces-- }
  const soft = aces > 0
  const can = (a: Action) => options.includes(a)
  if (can('split')) {
    const p = value(cards[0])
    if (p === 11 || p === 8 || (p === 9 && ![7, 10, 11].includes(up)) || (p === 7 && up <= 7) || (p === 6 && up <= 6)
      || (p === 4 && (up === 5 || up === 6)) || ((p === 2 || p === 3) && up <= 7)) return 'split'
  }
  if (can('surrender') && !soft && ((total === 16 && up >= 9) || (total === 15 && up === 10))) return 'surrender'
  if (soft) {
    if (total >= 19) return 'stand'
    if (total === 18) return up >= 3 && up <= 6 && can('double') ? 'double' : up >= 9 ? 'hit' : 'stand'
    const from = ({ 17: 3, 16: 4, 15: 4, 14: 5, 13: 5 } as Record<number, number>)[total] ?? 99
    return up >= from && up <= 6 && can('double') ? 'double' : 'hit'
  }
  if (total >= 17) return 'stand'
  if (total >= 13) return up <= 6 ? 'stand' : 'hit'
  if (total === 12) return up >= 4 && up <= 6 ? 'stand' : 'hit'
  if (total === 11) return up <= 10 && can('double') ? 'double' : 'hit'
  if (total === 10) return up <= 9 && can('double') ? 'double' : 'hit'
  if (total === 9) return up >= 3 && up <= 6 && can('double') ? 'double' : 'hit'
  return 'hit'
}

export default function Blackjack() {
  const { user, setBalance, toast } = useSession()
  const [game, setGame] = useState<Game | null>(null)
  const [bet, setBet] = useState(20)
  const [staging, setStaging] = useState(false)
  const [announceResult, setAnnounceResult] = useState(false)
  const [busy, setBusy] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const [loadError, setLoadError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [shown, setShown] = useState(99)
  const [hint, setHint] = useState(() => localStorage.getItem('sv-bj-hint') === 'on')
  const [shoe, setShoe] = useState({ left: 312, size: 312 })
  const [session, setSession] = useState({ hands: 0, net: 0 })
  const sending = useRef(false)
  const dealButton = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    let active = true
    api<Reply>('blackjack.state', {}, 6000).then(r => {
      if (!active) return
      setGame(r.game)
      if (r.game) setBet(Math.max(MIN_BET, r.game.bet - (r.game.bet % 2)))
      setShoe({ left: r.shoeLeft, size: 312 })
      setBalance(r.balance)
      setLoaded(true)
    }).catch(e => { if (active) setLoadError((e as Error).message) })
    return () => { active = false }
  }, [attempt, setBalance])

  // Reveal the dealer's cards one by one once the round is over.
  const dealerCards = game?.dealer ?? []
  const revealing = game?.phase === 'done' && shown < dealerCards.length
  useEffect(() => {
    if (!revealing) return
    const t = setTimeout(() => setShown(s => s + 1), shown === 1 ? 450 : 320)
    return () => clearTimeout(t)
  }, [revealing, shown])

  const apply = (r: Reply, animate: boolean) => {
    const g = r.game
    setShoe({ left: r.shoeLeft, size: g?.shoeSize ?? 312 })
    setBalance(r.balance)
    setGame(g)
    setStaging(false)
    setAnnounceResult(animate && g?.phase === 'done')
    if (animate && g?.phase === 'done') {
      setShown(window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 99 : 1)
      const net = g.returned - g.wagered
      setSession(s => ({ hands: s.hands + 1, net: s.net + net }))
    } else {
      setShown(99)
    }
  }

  const send = async (action: 'deal' | 'act', body: object) => {
    if (!loaded || sending.current || revealing) return
    sending.current = true
    setBusy(true)
    try {
      apply(await api<Reply>('blackjack.' + action, body, 8000), true)
    } catch (e) {
      if (e instanceof ApiError && [0, 402, 409].includes(e.status)) {
        const latest = await api<Reply>('blackjack.state', {}, 6000).catch(() => null)
        if (latest) apply(latest, false)
      }
      toast('error', (e as Error).message)
    } finally {
      sending.current = false
      setBusy(false)
    }
  }

  const toggleHint = () => {
    localStorage.setItem('sv-bj-hint', hint ? 'off' : 'on')
    setHint(!hint)
  }

  const playing = game && game.phase !== 'done'
  const finished = game?.phase === 'done' && !revealing
  const active = game && game.phase === 'player' ? game.hands[game.active] : null
  const up = game?.dealer[0] != null ? value(game.dealer[0]) : 0
  const advice = hint && active && game ? basicStrategy(active.cards, up, game.options) : null
  const visibleDealer = game?.phase === 'done'
    ? shown === 1 ? [dealerCards[0], null] : dealerCards.slice(0, shown)
    : dealerCards
  const dealerTotal = (() => {
    if (!game) return null
    if (game.phase !== 'done') return game.dealerTotal
    let t = 0, a = 0
    for (const c of visibleDealer) { if (c === null) continue; const v = value(c); t += v; if (v === 11) a++ }
    while (t > 21 && a) { t -= 10; a-- }
    return t
  })()
  const coins = user?.coins ?? 0
  const maxBet = Math.floor(Math.min(MAX_BET, coins) / 2) * 2
  const wager = Math.min(bet, maxBet)
  const choosingBet = loaded && !busy && !revealing
  const chooseBet = (amount: number) => { setBet(amount); setStaging(true) }
  const moves = game?.options.map(action => {
    const cost = action === 'double' || action === 'split' ? active?.bet ?? 0 : action === 'insure' ? Math.floor(game.bet / 2) : 0
    return { action, cost, disabled: cost > coins }
  }) ?? []

  return (
    <div className={'blackjack' + (playing ? ' bj-dock-clearance' : '')}>
      <header className="page-head compact">
        <div>
          <Link to="/kaszino/blackjack" className="back-link">← Blackjack-asztalok</Link>
          <h1>Egyéni blackjack</h1>
        </div>
        <div className="row">
          <span className="pill teal">6 pakli</span>
          <span className="pill">Osztó megáll minden 17-en</span>
          <span className="pill gold">Blackjack 3:2</span>
        </div>
      </header>

      {!playing && <section className="bj-controls" aria-label="Egyéni tét">
        {!loaded ? (
          loadError ? <div className="row" role="alert">
            <span>{loadError}</span>
            <button type="button" className="button" onClick={() => { setLoadError(''); setAttempt(n => n + 1) }}>Újrapróbálom</button>
          </div> : <p className="row muted" role="status"><span className="spinner" /> Asztal betöltése…</p>
        ) : (
          <>
            {revealing && <p className="muted" role="status">Az osztó felfedi a lapjait…</p>}
            <div className="bet-row">
              <div className="chips">
                {CHIPS.map(c => (
                  <button key={c} className={'chip-btn v' + c} onClick={() => chooseBet(wager + c)}
                    disabled={!choosingBet || wager + c > maxBet} aria-label={`+${dime(c)} Dime a téthez`}>
                    {c >= 1000 ? c / 1000 + 'K' : c}
                  </button>
                ))}
              </div>
              <div className="rack-info"><small>{game ? 'Következő tét' : 'Tét'}</small><b><DimeIcon /> {dime(wager)}</b></div>
              <button className="button small" onClick={() => chooseBet(MIN_BET)} disabled={!choosingBet || wager <= MIN_BET}>Minimum</button>
              <button className="button small" onClick={() => chooseBet(Math.min(maxBet, wager * 2))} disabled={!choosingBet || wager >= maxBet}>×2</button>
              <button ref={dealButton} className="button primary large" onClick={() => { setBet(wager); send('deal', { bet: wager }) }}
                disabled={!choosingBet || wager < MIN_BET}>{game ? 'Új leosztás' : 'Osztás'}</button>
            </div>
            {!revealing && (maxBet < MIN_BET
              ? <p className="muted">Egy új leosztáshoz legalább 2 ◆ kell. <Link to="/" className="back-link">Napi bónusz és Dime-szerzés</Link></p>
              : wager < bet && <p className="muted">A következő tétet az egyenlegedhez igazítottuk.</p>)}
          </>
        )}
      </section>}
      <div className="bj-table">
        <div className="shoe" title="A cipőben lévő lapok">
          <span style={{ height: `${(100 * shoe.left) / shoe.size}%` }} />
          <small>{shoe.left} lap</small>
        </div>
        <section className="dealer-zone">
          <div className="zone-label">Osztó {game && <b className="total">{dealerTotal}{(game.phase !== 'done' || shown === 1) ? '+?' : ''}</b>}</div>
          <div className="cards">
            {visibleDealer.map((c, i) => <Card key={i + '-' + (c === null ? 'x' : c)} card={c} delay={!game || game.phase === 'done' ? 0 : i * 160} />)}
            {!game && <div className="pcard ghost" />}
          </div>
          <p className="table-rule">BLACKJACK 3:2 · AZ OSZTÓ MINDEN 17-EN MEGÁLL · BIZTOSÍTÁS 2:1</p>
        </section>

        <section className="player-zone">
          {!playing && staging ? <BlackjackStake value={wager} label="Következő tét" /> : game ? (
            <div className={'hands n' + game.hands.length}>
              {game.hands.map((h, i) => (
                <div key={i} className={'hand' + (game.phase === 'player' && i === game.active ? ' active' : '') + (finished && h.result ? ' ' + h.result : '')}>
                  <div className="zone-label">{i + 1}. kéz {game.phase === 'player' && (i === game.active ? ' · Ez van soron' : h.done ? ' · Kész' : ' · Vár')}</div>
                  <div className="cards">{h.cards.map((c, j) => <Card key={j + '-' + c} card={c} delay={j < 2 && !h.fromSplit ? j * 320 + 160 : 0} />)}</div>
                  <div className="hand-info">
                    <b className="total">{h.soft && h.total < 21 ? `${h.total - 10}/${h.total}` : h.total}</b>
                    <span className="hand-bet"><DimeIcon size={13} /> {dime(h.bet)}{h.doubled && ' ×2'}</span>
                  </div>
                  {finished && h.result && <div className={'verdict ' + h.result}>{RESULT[h.result]}{h.returned > 0 && <small>+{dime(h.returned)}</small>}</div>}
                </div>
              ))}
            </div>
          ) : (
            <div className="bet-spot"><span>Tedd meg a téted</span></div>
          )}
          {!staging && game && game.insurance > 0 && <p className="insurance-note">Biztosítás: {dime(game.insurance)} ◆ {game.phase === 'done' && (game.insuranceReturned ? `→ kifizetve ${dime(game.insuranceReturned)} ◆` : '→ elveszett')}</p>}
        </section>
      </div>

      {finished && game && <BlackjackPayout key={game.turn} wagered={game.wagered} returned={game.returned} balance={coins} autoOpen={announceResult}
        onNext={wager < MIN_BET ? undefined : () => {
          dealButton.current?.focus({ preventScroll: true })
          dealButton.current?.scrollIntoView({ block: 'center' })
        }} />}
      {playing && game && (
        <BlackjackDecisionBar title={game.phase === 'insurance' ? 'Biztosítási döntés' : 'Te következel'}
          detail={game.phase === 'insurance' ? 'Az osztó ászt mutat.' : `${game.active + 1}. kéz · ${active?.total ?? 0} pont`}
          cards={active?.cards} moves={moves} busy={busy} advice={advice} onMove={action => send('act', { action, turn: game.turn ?? '' })} />
      )}
      <div className="bj-foot">
        <label className="switch"><input type="checkbox" checked={hint} onChange={toggleHint} /> <span>Alapstratégia-tipp</span></label>
        {session.hands > 0 && <span className="muted">Ebben a menetben: {session.hands} leosztás, <b className={session.net >= 0 ? 'green' : 'red'}>{signed(session.net)} ◆</b></span>}
      </div>

      <details className="card payouts">
        <summary><Icon name="info" size={18} /> Szabályok és statisztika</summary>
        <ul className="rules">
          <li>6 pakli francia kártya (312 lap). A 75%-nál lévő vágókártya után újrakeverés.</li>
          <li>Cél: 21-hez közelebb kerülni, mint az osztó, túllépés nélkül. A figurák 10-et, az ász 1-et vagy 11-et ér.</li>
          <li>Az osztó minden 17-en megáll (lágy 17-en is). Ász vagy tízes felfordított lapnál megnézi, van-e blackjackje.</li>
          <li>Blackjack (ász + tízes az első két lapból) 3:2-t fizet; sima nyerés 1:1. Biztosítás 2:1.</li>
          <li>A tétek páros, egész Dime-összegek, így a fél tét is pontosan elszámolható.</li>
          <li>Duplázás bármely két lapra, splitelés után is. Split legfeljebb 4 kézig; split ászok egy-egy lapot kapnak.</li>
          <li>Késői feladás: az első döntésnél feladhatod a leosztást, ekkor a téted felét visszakapod.</li>
        </ul>
        <p className="muted">Tökéletes alapstratégiával a ház előnye ezeknél a szabályoknál ≈ 0,35%: 12 millió szimulált leosztásból mértük a saját motorunkon (elméleti érték: 0,3–0,4%). Kapcsold be az „Alapstratégia-tipp”-et, és a matematikailag legjobb lépés kiemelve jelenik meg.</p>
      </details>
    </div>
  )
}
