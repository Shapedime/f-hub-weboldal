import { useEffect, useState } from 'react'
import { Avatar } from '../components/Avatar'
import { BallSlots } from '../components/BallSlots'
import { Amount, DimeIcon } from '../components/Dime'
import { GameArt } from '../components/GameArt'
import { Icon } from '../components/Icons'
import { VolleySpotlight } from '../components/VolleySpotlight'
import { games } from '../data/games'
import { api, type Me, type PublicUser } from '../lib/api'
import { clock } from '../lib/format'
import { Link } from '../lib/router'
import { useSession } from '../lib/session-context'
import '../styles/home.css'

const features = [
  { to: '/kaszino', icon: '🎡', title: 'Kaszinó', text: 'Rulett, blackjack, Mines és labdás slot, látható esélyekkel.', tone: 'gold' },
  { to: '/kodolas', icon: '🐍', title: 'Kódolás', text: '19 Python-feladat a Hello Worldtől az ultra giga mega pro szintig.', tone: 'teal' },
  { to: '/jatekok', icon: '🕹️', title: 'Játékok', text: 'Beach Volley 3D-ben és három arcade játék Dime-jutalommal.', tone: 'pink' },
  { to: '/chat', icon: '💬', title: 'Csoportchat', text: 'Beszélgess élőben mindenkivel, aki épp fent van.', tone: 'violet' },
]

function greeting() {
  const h = new Date().getHours()
  if (h < 5) return 'Jó éjszakát'
  if (h < 10) return 'Jó reggelt'
  if (h < 18) return 'Szia'
  return 'Jó estét'
}

export default function Home() {
  const { user } = useSession()
  return (
    <div className="home">
      <VolleySpotlight />
      {user && <div className="daily-rewards-grid"><BallSlots key={user.id} daily /><MemberHero user={user} /></div>}
      <section className="feature-grid">
        {features.map(f => (
          <Link key={f.to} to={f.to} className={'feature ' + f.tone}>
            <span className="feature-icon">{f.icon}</span>
            <h3>{f.title}</h3>
            <p>{f.text}</p>
            <span className="feature-go">Megnyitás <Icon name="play" size={14} /></span>
          </Link>
        ))}
      </section>
      <section>
        <div className="section-head">
          <h2>Kiemelt játékok</h2>
          <Link to="/jatekok" className="button ghost small">Összes játék</Link>
        </div>
        <div className="mini-games">
          {games.slice(1).map(g => (
            <a key={g.id} href={g.external ? import.meta.env.BASE_URL + g.href : g.href} className="mini-game">
              <GameArt art={g.art} />
              <div><b>{g.name}</b><small>{g.tagline}</small></div>
            </a>
          ))}
        </div>
      </section>
      {user && <MemberPanels />}
    </div>
  )
}

function MemberHero({ user }: { user: Me }) {
  const { setUser, toast, config } = useSession()
  const [busy, setBusy] = useState(false)
  const claim = async () => {
    setBusy(true)
    try {
      const r = await api<{ amount: number; streak: number; user: Me }>('economy.daily')
      setUser(r.user)
      toast('win', `+${r.amount} Dime napi bónusz!`, `${r.streak} napos sorozat 🔥`)
    } catch (e) { toast('error', (e as Error).message) } finally { setBusy(false) }
  }
  const nextStreak = Math.min(user.dailyStreak, 6)
  return (
    <section className="daily-member card">
      <div className="hero-copy">
        <span className="eyebrow">{user.role === 'admin' ? '👑 Admin' : 'Játékos'}</span>
        <h2>{greeting()}, <span className="shine">{user.displayName}</span>!</h2>
        <p>Egyenleged <Amount value={user.coins} size={18} /></p>
        <div className="row home-wallet-links">
          <Link to="/bolt" className="button small"><Icon name="shop" size={18} /> Dime-bolt</Link>
          <Link to="/eredmenyek" className="button small"><Icon name="trophy" size={18} /> Eredményeim</Link>
        </div>
      </div>
      <div className={'daily-card' + (user.dailyReady ? ' ready' : '')}>
        <div className="daily-top"><Icon name="gift" size={26} /><b>Napi bónusz</b></div>
        <div className="streak" aria-label={`${user.dailyStreak} napos sorozat`}>
          {Array.from({ length: 7 }, (_, i) => <i key={i} className={i < (user.dailyReady ? nextStreak : user.dailyStreak) ? 'on' : ''} />)}
        </div>
        {user.dailyReady ? (
          <>
            <p>Ma: <b className="gold">+{(config?.dailyBase ?? 200) + nextStreak * 50} Dime</b></p>
            <button className="button primary block" onClick={claim} disabled={busy}><DimeIcon /> Felveszem a napi bónuszt</button>
          </>
        ) : (
          <p className="muted">Mára felvetted. Holnap +50 Dime sorozatbónusz jár ({user.dailyStreak} napos sorozat 🔥).</p>
        )}
      </div>
    </section>
  )
}

function MemberPanels() {
  const { messages, online } = useSession()
  const [top, setTop] = useState<(PublicUser & { value: number })[]>([])
  useEffect(() => {
    api<{ rich: (PublicUser & { value: number })[] }>('economy.leaderboard').then(r => setTop(r.rich.slice(0, 5))).catch(() => {})
  }, [])
  const recent = messages.filter(m => !m.deleted).slice(-6)
  return (
    <section className="grid three panels">
      <div className="card">
        <div className="card-head"><h2>Élő chat</h2><Link to="/chat" className="button ghost small">Megnyitás</Link></div>
        <ul className="chat-preview">
          {recent.length === 0 && <li className="muted">Még csend van. Írj valamit!</li>}
          {recent.map(m => (
            <li key={m.id} className={m.kind}>
              {m.user ? <Avatar user={m.user} size={26} /> : <span className="sys">★</span>}
              <p><b>{m.user?.displayName ?? 'Rendszer'}</b> {m.body}</p>
              <small>{clock(m.at)}</small>
            </li>
          ))}
        </ul>
      </div>
      <div className="card">
        <div className="card-head"><h2>Leggazdagabbak</h2><Link to="/ranglista" className="button ghost small">Ranglista</Link></div>
        <ol className="top-list">
          {top.map((u, i) => (
            <li key={u.id}>
              <span className={'place p' + (i + 1)}>{i + 1}</span>
              <Avatar user={u} size={30} />
              <Link to={'/profil/' + encodeURIComponent(u.username)}>{u.displayName}</Link>
              <Amount value={u.value} size={14} />
            </li>
          ))}
        </ol>
      </div>
      <div className="card">
        <div className="card-head"><h2>Most online</h2><span className="pill teal">{online.length} fő</span></div>
        <div className="online-cloud">
          {online.map(u => (
            <Link key={u.id} to={'/profil/' + encodeURIComponent(u.username)} title={u.displayName}>
              <Avatar user={u} size={42} />
              <small>{u.displayName}</small>
            </Link>
          ))}
        </div>
      </div>
    </section>
  )
}
