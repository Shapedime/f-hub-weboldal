import { useRef, useState } from 'react'
import { DimeIcon } from '../../components/Dime'
import { Icon } from '../../components/Icons'
import { games } from '../../data/games'
import { api } from '../../lib/api'
import { Link } from '../../lib/router'
import { useSession } from '../../lib/session-context'
import '../../styles/arcade.css'
import Drop from './Drop'
import Memory from './Memory'
import Reflex from './Reflex'

const HOW: Record<string, string[]> = {
  reflex: ['30 másodperced van.', 'Kattints (vagy koppints) a felvillanó célpontokra, mielőtt eltűnnek.', 'Minden találat 1 pont, egy pont 2 Dime-ot ér.'],
  drop: ['Irányítsd a robotot egérrel, ujjal vagy a ← → nyilakkal.', 'Kerüld a türkiz blokkokat, és gyűjtsd az aranyszínű Dime-okat (+5 pont).', 'Minden túlélt másodperc 1 pont, 2 pont 1 Dime-ot ér.'],
  memory: ['Fordíts fel két kártyát. A megtalált párok nyitva maradnak.', 'A három szinten 6, 8 és 12 párt keresel. Szintenként befejezheted a játékot vagy továbbmehetsz.', 'Minél kevesebb lépésből végzel, annál több pontot kapsz. 10 pont 1 Dime-ot ér.'],
}

export default function Arcade({ game }: { game: string }) {
  const meta = games.find(g => g.id === game && !g.external)
  const { setBalance, toast } = useSession()
  const [phase, setPhase] = useState<'intro' | 'playing' | 'over'>('intro')
  const [round, setRound] = useState(0)
  const [outcome, setOutcome] = useState<{ score: number; reward: number; dailyLeft: number } | null>(null)
  const token = useRef('')

  if (!meta) return <div className="card signin-first"><h1>Nincs ilyen játék.</h1><Link to="/jatekok" className="button">Vissza</Link></div>

  const start = async () => {
    try {
      token.current = (await api<{ token: string }>('arcade.start', { game })).token
      setOutcome(null)
      setRound(r => r + 1)
      setPhase('playing')
    } catch (e) { toast('error', (e as Error).message) }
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
        </div>
        <span className="pill gold">{meta.reward}</span>
      </header>
      <div className="arcade-stage">
        {phase === 'playing' && <Game key={round} onEnd={end} />}
        {phase !== 'playing' && (
          <div className="arcade-overlay">
            {phase === 'intro' ? (
              <>
                <h2>{meta.tagline}</h2>
                <ul>{HOW[game].map(line => <li key={line}>{line}</li>)}</ul>
                <button className="button primary large" onClick={start}><Icon name="play" size={18} /> Indítás</button>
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
                <button className="button primary large" onClick={start} disabled={!outcome}><Icon name="refresh" size={18} /> Újra</button>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
