import { useEffect, useState } from 'react'
import { GameArt } from '../components/GameArt'
import { Icon } from '../components/Icons'
import { games } from '../data/games'
import { api } from '../lib/api'
import { useSession } from '../lib/session-context'
import '../styles/games.css'

interface ArcadeStatus { dailyLeft: number; daily: number; best: number; record: { name: string; score: number } | null }

export default function Games() {
  const { user } = useSession()
  const [status, setStatus] = useState<Record<string, ArcadeStatus>>({})
  useEffect(() => {
    if (user) api<{ games: Record<string, ArcadeStatus> }>('arcade.status').then(r => setStatus(r.games)).catch(() => {})
  }, [user])
  const [featured, ...rest] = games
  return (
    <div>
      <header className="page-head">
        <div>
          <span className="eyebrow">Játékterem</span>
          <h1>Játékok</h1>
          <p>Egy 3D-s sportjáték és három gyors arcade játék. Az arcade játékokkal Dime-ot is kereshetsz, naponta játékonként legfeljebb 400-at.</p>
        </div>
      </header>
      <a className="featured-game" href={import.meta.env.BASE_URL + featured.href}>
        <GameArt art={featured.art} />
        <div className="featured-copy">
          <div className="row">{featured.tags.map(t => <span key={t} className="pill">{t}</span>)}</div>
          <h2>{featured.name}</h2>
          <p>{featured.description}</p>
          <span className="button primary large"><Icon name="play" size={18} /> Játék indítása</span>
        </div>
      </a>
      <div className="arcade-grid">
        {rest.map(g => {
          const s = status[g.id]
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
      </div>
    </div>
  )
}
