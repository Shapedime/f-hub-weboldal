import { useEffect, useRef, useState } from 'react'
import { DimeIcon } from '../../components/Dime'
import { Icon } from '../../components/Icons'
import { games } from '../../data/games'
import { api } from '../../lib/api'
import { Link } from '../../lib/router'
import { useSession } from '../../lib/session-context'
import type { ShopItem } from '../../lib/shop'
import '../../styles/arcade.css'
import Drop from './Drop'
import Memory from './Memory'
import Reflex from './Reflex'

const HOW: Record<string, string[]> = {
  reflex: ['30 másodperced van.', 'Kattints (vagy koppints) a felvillanó célpontokra, mielőtt eltűnnek.', 'Minden találat 1 pont, egy pont 2 Dime-ot ér.'],
  drop: ['Irányítsd a robotot egérrel, ujjal vagy a ← → nyilakkal.', 'Kerüld a türkiz blokkokat, és gyűjtsd az aranyszínű Dime-okat (+5 pont).', 'Minden túlélt másodperc 1 pont, 2 pont 1 Dime-ot ér.'],
  memory: ['Fordíts fel két kártyát. A megtalált párok nyitva maradnak.', 'A három szinten 6, 8 és 12 párt keresel. Szintenként befejezheted a játékot vagy továbbmehetsz.', 'Minél kevesebb lépésből végzel, annál több pontot kapsz. 10 pont 1 Dime-ot ér.'],
}

export default function Arcade({ game, mode }: { game: string; mode: string }) {
  const meta = games.find(g => g.id === game && !g.external)
  const { setBalance, toast } = useSession()
  const [phase, setPhase] = useState<'intro' | 'playing' | 'over'>('intro')
  const [round, setRound] = useState(0)
  const [modes, setModes] = useState<ShopItem[] | null>(null)
  const [modeError, setModeError] = useState('')
  const [starting, setStarting] = useState(false)
  const [outcome, setOutcome] = useState<{ score: number; reward: number; dailyLeft: number } | null>(null)
  const token = useRef('')
  const startPending = useRef(false)
  const selected = modes?.find(item => item.id === mode)

  useEffect(() => {
    let active = true
    api<{ items: ShopItem[] }>('shop.status').then(reply => {
      if (active) setModes(reply.items.filter(item => item.game === game))
    }).catch((e: Error) => { if (active) setModeError(e.message) })
    return () => { active = false }
  }, [game])

  if (!meta) return <div className="card signin-first"><h1>Nincs ilyen játék.</h1><Link to="/jatekok" className="button">Vissza</Link></div>
  if (mode && !selected?.ownedAt) {
    const loading = modes === null && !modeError
    return <div className="card signin-first">
      <h1>{loading ? 'Játékmód betöltése…' : selected?.name ?? 'Játékmód'}</h1>
      {!loading && <><p className={modeError ? 'error-text' : 'muted'}>{modeError || (selected ? 'Ezt a játékmódot a Dime-boltban oldhatod fel.' : 'Ez a játékmód nem található.')}</p>
        <div className="row"><Link to="/bolt" className="button primary">Dime-bolt</Link><Link to={'/jatekok/' + game} className="button">Alapjáték</Link></div></>}
    </div>
  }

  const start = async () => {
    if (startPending.current) return
    startPending.current = true
    setStarting(true)
    try {
      token.current = (await api<{ token: string }>('arcade.start', { game, mode })).token
      setOutcome(null)
      setRound(r => r + 1)
      setPhase('playing')
    } catch (e) { toast('error', (e as Error).message) } finally { startPending.current = false; setStarting(false) }
  }

  const end = async (score: number) => {
    setPhase('over')
    try {
      const r = await api<{ score: number; reward: number; balance: number; dailyLeft: number }>('arcade.finish', { token: token.current, score: Math.max(0, Math.floor(score)) })
      setOutcome(r)
      setBalance(r.balance)
      if (r.reward > 0) toast('win', `+${r.reward} Dime!`, `${meta.name}: ${r.score} pont`)
    } catch (e) {
      setOutcome({ score: Math.floor(score), reward: 0, dailyLeft: 0 })
      toast('error', (e as Error).message)
    }
  }

  const Game = game === 'reflex' ? Reflex : game === 'drop' ? Drop : Memory
  return (
    <div className={'arcade arcade-' + game}>
      <header className="page-head compact">
        <div>
          <Link to="/jatekok" className="back-link">← Játékok</Link>
          <h1>{meta.name}</h1>
          {selected && <p>{selected.name}</p>}
        </div>
        <span className="pill gold">{meta.reward}</span>
      </header>
      <div className="arcade-stage">
        {phase === 'playing' && <Game key={round} mode={mode} onEnd={end} />}
        {phase !== 'playing' && (
          <div className="arcade-overlay">
            {phase === 'intro' ? (
              <>
                <h2>{selected ? selected.name : meta.tagline}</h2>
                <ul>{(selected ? [selected.description, 'A pontok a játék szokásos szabályai szerint váltódnak Dime-ra.'] : HOW[game]).map(line => <li key={line}>{line}</li>)}</ul>
                <button className="button primary large" disabled={starting} onClick={start}><Icon name="play" size={18} /> Indítás</button>
              </>
            ) : (
              <>
                <h2>Vége!</h2>
                {outcome ? (
                  <>
                    <p className="final-score">{outcome.score} <small>pont</small></p>
                    <p className="final-reward"><DimeIcon size={22} /> +{outcome.reward} Dime</p>
                    {outcome.dailyLeft === 0 && <p className="muted">Mára elérted ennek a játéknak a napi jutalomplafonját. Holnap újra kereshetsz vele!</p>}
                  </>
                ) : <div className="spinner" />}
                <button className="button primary large" onClick={start} disabled={!outcome || starting}><Icon name="refresh" size={18} /> Újra</button>
              </>
            )}
          </div>
        )}
      </div>
      {phase !== 'playing' && modes && (
        <section className="card arcade-modes"><div className="card-head"><h2>Játékmódok</h2><Link to="/bolt" className="button small">Dime-bolt</Link></div>
          <div className="row">
            {mode && <Link className="button small" to={'/jatekok/' + game}>Alapjáték</Link>}
            {modes.filter(item => item.ownedAt && item.id !== mode).map(item =>
              <Link className="button small" key={item.id} to={'/jatekok/' + game + '/' + item.id}>{item.name}</Link>)}
            {!modes.some(item => item.ownedAt) && <span className="muted">Ehhez a játékhoz három változatot oldhatsz fel.</span>}
          </div>
        </section>
      )}
    </div>
  )
}
