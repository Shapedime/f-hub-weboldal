import { useEffect, useState } from 'react'
import { Avatar } from '../components/Avatar'
import { Amount } from '../components/Dime'
import { api, type PublicUser } from '../lib/api'
import { Link } from '../lib/router'
import { useSession } from '../lib/session-context'
import '../styles/home.css'
import '../styles/profile.css'

type Row = PublicUser & { value: number }
interface Boards { rich: Row[]; coders: Row[]; winners: Row[]; volley: Row[] }

const TABS = [
  { id: 'volley', label: '🏐 Beach Volley', unit: 'győzelem' },
  { id: 'rich', label: '💰 Leggazdagabbak', unit: 'dime' },
  { id: 'winners', label: '🎰 Legnagyobb nyerés', unit: 'dime' },
  { id: 'coders', label: '🐍 Legjobb kódolók', unit: 'feladat' },
] as const

export default function Leaderboard() {
  const { user } = useSession()
  const [boards, setBoards] = useState<Boards | null>(null)
  const [tab, setTab] = useState<(typeof TABS)[number]['id']>('volley')
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true
    let pending = false
    const refresh = async () => {
      if (pending || document.hidden) return
      pending = true
      try {
        const reply = await api<Boards>('economy.leaderboard')
        if (active) { setBoards(reply); setError('') }
      } catch (e) { if (active) setError((e as Error).message) } finally { pending = false }
    }
    refresh()
    const timer = setInterval(refresh, 12000)
    window.addEventListener('focus', refresh)
    return () => { active = false; clearInterval(timer); window.removeEventListener('focus', refresh) }
  }, [])
  const rows = boards?.[tab] ?? []
  const current = TABS.find(t => t.id === tab)!
  const podium = rows.slice(0, 3)
  return (
    <div>
      <header className="page-head">
        <div>
          <span className="eyebrow">Dicsőségfal</span>
          <h1>Ranglista</h1>
          <p>Kik a Shape Volley legjobbjai? A ranglista élőben frissül.</p>
        </div>
        <div className="tabs">{TABS.map(t => <button key={t.id} className={tab === t.id ? 'active' : ''} onClick={() => setTab(t.id)}>{t.label}</button>)}</div>
      </header>
      {podium.length > 0 && (
        <div className="podium">
          {[podium[1], podium[0], podium[2]].map((u, i) => u && (
            <Link key={u.id} to={'/profil/' + encodeURIComponent(u.username)} className={'podium-spot s' + [2, 1, 3][i]}>
              <Avatar user={u} size={[64, 84, 56][i]} ring />
              <b>{u.displayName}</b>
              {current.unit === 'dime' ? <Amount value={u.value} /> : <span className="amount">{u.value} {current.unit}</span>}
              <div className="step">{[2, 1, 3][i]}</div>
            </Link>
          ))}
        </div>
      )}
      <div className="card">
        {error && <p className="error-text" role="alert">{error}</p>}
        {!boards && !error && <p className="empty muted">Ranglista betöltése…</p>}
        {boards && rows.length === 0 && (
          <div className="empty">
            {tab === 'volley' ? <><p>Még nincs elszámolt online győzelem.</p><Link to="/jatekok" className="button primary">Indulás a pályára</Link></> : 'Itt még nincs senki. Légy te az első!'}
          </div>
        )}
        <ol className="board">
          {rows.map((u, i) => (
            <li key={u.id} className={u.id === user?.id ? 'me' : ''}>
              <span className={'place p' + (i + 1)}>{i + 1}</span>
              <Avatar user={u} size={36} />
              <Link to={'/profil/' + encodeURIComponent(u.username)}><b>{u.displayName}</b><small>@{u.username}</small></Link>
              {current.unit === 'dime' ? <Amount value={u.value} /> : <span className="amount">{u.value} {current.unit}</span>}
            </li>
          ))}
        </ol>
      </div>
    </div>
  )
}
