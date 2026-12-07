import { useEffect, useState } from 'react'
import { Avatar } from '../components/Avatar'
import { Amount, DimeIcon } from '../components/Dime'
import { GameArt } from '../components/GameArt'
import { Icon } from '../components/Icons'
import { Mark } from '../components/Logo'
import { games } from '../data/games'
import { api, type Me, type PublicUser } from '../lib/api'
import { clock } from '../lib/format'
import { Link } from '../lib/router'
import { useSession } from '../lib/session-context'
import '../styles/home.css'

const features = [
  { to: '/kaszino', icon: '🎡', title: 'Kaszinó', text: 'Európai rulett és blackjack a valódi szabályokkal és esélyekkel.', tone: 'gold' },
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
      {user ? <MemberHero user={user} /> : <GuestHero />}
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
          {games.map(g => (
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

function GuestHero() {
  const { config } = useSession()
  return (
    <section className="hero guest">
      <div className="hero-copy">
        <span className="eyebrow"><Icon name="spark" size={14} /> Új: ShapeVerse 2.0</span>
        <h1>Játssz. Kódolj. <span className="shine">Kockáztass.</span></h1>
        <p>A ShapeVerse a te játékuniverzumod: 3D röplabda, arcade játékok, rulett, blackjack, Python-kihívások és csoportchat, egyetlen fiókkal és saját virtuális valutával, a <b className="gold">Dime</b>-mal.</p>
        <div className="row">
          <Link to="/belepes/regisztracio" className="button primary large">Kezdjük, kérek {config?.startingCoins ?? 1000} Dime-ot</Link>
          <Link to="/belepes" className="button large">Már van fiókom</Link>
        </div>
      </div>
      <div className="hero-visual" aria-hidden="true">
        <div className="chip c1">♠</div><div className="chip c2">◆</div><div className="chip c3">7</div>
        <Mark size={170} />
      </div>
    </section>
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
    <section className="hero member">
      <div className="hero-copy">
        <span className="eyebrow">{user.role === 'admin' ? '👑 Admin' : 'Játékos'}</span>
        <h1>{greeting()}, <span className="shine">{user.displayName}</span>!</h1>
        <p>Egyenleged: <Amount value={user.coins} size={18} /> · Merre indulsz ma?</p>
        <div className="row">
          <Link to="/kaszino/rulett" className="button primary">🎡 Rulett</Link>
          <Link to="/kaszino/blackjack" className="button">🃏 Blackjack</Link>
          <Link to="/kodolas" className="button">🐍 Kódolás</Link>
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
            <button className="button primary block" onClick={claim} disabled={busy}><DimeIcon /> Felveszem</button>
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
