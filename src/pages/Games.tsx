import { useEffect, useState } from 'react'
import { GameArt } from '../components/GameArt'
import { VolleySpotlight } from '../components/VolleySpotlight'
import { games } from '../data/games'
import { api } from '../lib/api'
import { Link } from '../lib/router'
import { useSession } from '../lib/session-context'
import '../styles/games.css'

interface ArcadeStatus { dailyLeft: number; daily: number; best: number; record: { name: string; score: number } | null }

export default function Games() {
  const userId = useSession().user?.id
  const [status, setStatus] = useState<Record<string, ArcadeStatus>>({})
  useEffect(() => {
    if (userId) api<{ games: Record<string, ArcadeStatus> }>('arcade.status').then(r => setStatus(r.games)).catch(() => {})
  }, [userId])
  const arcade = games.slice(1)
  return (
    <div>
      <VolleySpotlight />
      {userId && <div className="section-head arcade-section-head"><h2>Arcade</h2><Link to="/bolt" className="button small">Új módok a Dime-boltban</Link></div>}
      <div className="arcade-grid">
        {arcade.map(g => {
          const s = userId ? status[g.id] : undefined
          return (
            <a key={g.id} className="arcade-card" href={g.href}>
              <GameArt art={g.art} />
              <div className="arcade-copy">
                <div className="row">{g.tags.map(t => <span key={t} className="pill">{t}</span>)}<span className="pill gold">{g.reward}</span></div>
                <h3>{g.name}</h3>
                <p>{g.description}</p>
                {s && (
                  <div className="arcade-meta">
                    <span>Saját rekord: <b>{s.best}</b></span>
                    {s.record && <span>Csúcs: <b>{s.record.score}</b> ({s.record.name})</span>}
                    <span>Ma még: <b className="gold">{s.dailyLeft} ◆</b></span>
                  </div>
                )}
              </div>
            </a>
          )
        })}
        <Link to="/jatekok/mines" className="arcade-card">
          <div className="puzzle-art" aria-hidden="true"><span>1</span><span>⚑</span><span>2</span><span>◆</span><span>✹</span><span>1</span></div>
          <div className="arcade-copy"><span className="pill teal">Logika · Három szint</span><h3>Mines</h3>
            <p>Fejtsd meg a számokat, jelöld az aknákat, és fedd fel a biztonságos mezőket.</p></div>
        </Link>
      </div>
    </div>
  )
}
