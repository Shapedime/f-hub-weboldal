import { Component, lazy, Suspense, type ReactNode } from 'react'
import { Layout } from './components/Layout'
import { Link, useRoute } from './lib/router'
import { useSession } from './lib/session-context'
import Home from './pages/Home'
import Auth from './pages/Auth'
import Games from './pages/Games'

const Casino = lazy(() => import('./pages/Casino'))
const Roulette = lazy(() => import('./pages/Roulette'))
const Blackjack = lazy(() => import('./pages/Blackjack'))
const BlackjackTables = lazy(() => import('./pages/BlackjackTables'))
const Code = lazy(() => import('./pages/Code'))
const Chat = lazy(() => import('./pages/Chat'))
const Leaderboard = lazy(() => import('./pages/Leaderboard'))
const Profile = lazy(() => import('./pages/Profile'))
const Admin = lazy(() => import('./pages/Admin'))
const Arcade = lazy(() => import('./pages/arcade/Arcade'))
const Mines = lazy(() => import('./pages/arcade/Mines'))
const CasinoMines = lazy(() => import('./pages/CasinoMines'))
const Slots = lazy(() => import('./pages/Slots'))
const Shop = lazy(() => import('./pages/Shop'))
const Achievements = lazy(() => import('./pages/Achievements'))

function Loading() {
  return <div className="loading-screen" role="status" aria-label="Oldal betöltése"><div className="spinner" /></div>
}

class PageErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() { return { failed: true } }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <section className="card signin-first" role="alert">
        <h1>Az oldal nem töltődött be</h1>
        <p className="muted">Próbáld újratölteni az oldalt.</p>
        <div className="row">
          <button type="button" className="button primary" onClick={() => window.location.reload()}>Újratöltés</button>
          <Link to="/" className="button">Vissza a kezdőlapra</Link>
        </div>
      </section>
    )
  }
}
function SignInFirst({ what }: { what: string }) {
  return (
    <div className="card signin-first">
      <span className="eyebrow">Csak tagoknak</span>
      <h1>Jelentkezz be: {what}</h1>
      <p className="muted">Regisztrálj ingyen: azonnal kapsz kezdőtőkét Dime-ban, és máris játszhatsz, kódolhatsz és chatelhetsz a többiekkel.</p>
      <div className="row">
        <Link to="/belepes/regisztracio" className="button primary large">Ingyenes regisztráció</Link>
        <Link to="/belepes" className="button large">Belépés</Link>
      </div>
    </div>
  )
}

function Members({ what, children }: { what: string; children: ReactNode }) {
  const { user } = useSession()
  return user ? <>{children}</> : <SignInFirst what={what} />
}

function NotFound() {
  return (
    <div className="card signin-first">
      <span className="eyebrow">404</span>
      <h1>Ez az oldal elkóborolt.</h1>
      <p className="muted">Lehet, hogy elírtad a címet, vagy már nem létezik.</p>
      <Link to="/" className="button primary">Vissza a kezdőlapra</Link>
    </div>
  )
}

function Page({ route }: { route: string }) {
  const parts = route.split('/').filter(Boolean)
  const [section, sub, detail] = parts
  switch (section) {
    case undefined: return <Home />
    case 'belepes': return <Auth key={sub ?? 'login'} mode={sub === 'regisztracio' ? 'register' : 'login'} />
    case 'jatekok':
      if (!sub) return <Games />
      if (sub === 'mines') return <Mines />
      return <Members what="a játékgépekhez"><Arcade key={sub + '/' + (detail ?? '')} game={sub} mode={detail ?? ''} /></Members>
    case 'kaszino':
      if (sub === 'rulett') return <Members what="a rulettasztalhoz"><Roulette /></Members>
      if (sub === 'mines') return <Members what="a Mineshoz"><CasinoMines /></Members>
      if (sub === 'slot') return <Members what="a labdás slothoz"><Slots /></Members>
      if (sub === 'blackjack') return <Members what="a blackjack-asztalhoz">
        {detail === 'egyeni' ? <Blackjack /> : !detail || /^\d+$/.test(detail) ? <BlackjackTables table={detail ? Number(detail) : undefined} /> : <NotFound />}
      </Members>
      return <Casino />
    case 'kodolas': return <Members what="a programozási feladatokhoz"><Code id={sub} /></Members>
    case 'chat': return <Members what="a csoportchathez"><Chat /></Members>
    case 'ranglista': return <Members what="a ranglistához"><Leaderboard /></Members>
    case 'bolt': return <Members what="a Dime-bolthoz"><Shop /></Members>
    case 'eredmenyek': return <Members what="az eredményeidhez"><Achievements /></Members>
    case 'profil': return <Members what="a profilokhoz"><Profile username={sub ? decodeURIComponent(sub) : undefined} /></Members>
    case 'admin': return <Members what="az admin panelhez"><Admin /></Members>
    default: return <NotFound />
  }
}

export default function App() {
  const route = useRoute()
  const { ready } = useSession()
  return (
    <Layout route={route}>
      {ready ? <PageErrorBoundary key={route}>
        <Suspense fallback={<Loading />}><Page route={route} /></Suspense>
      </PageErrorBoundary> : <Loading />}
    </Layout>
  )
}
