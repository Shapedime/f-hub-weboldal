import { useEffect, useRef, useState, type ReactNode } from 'react'
import { api, type Me } from '../lib/api'
import { dime, timeAgo } from '../lib/format'
import { askNotifyPermission, notifyPermission } from '../lib/notify'
import { Link, navigate } from '../lib/router'
import { useSession } from '../lib/session-context'
import { Avatar } from './Avatar'
import { Counter, DimeIcon } from './Dime'
import { Icon, type IconName } from './Icons'
import { Wordmark } from './Logo'
import { CornerCollection } from './CornerCollection'
import { Welcome } from './Welcome'

const nav: { to: string; label: string; icon: IconName; match: string }[] = [
  { to: '/', label: 'Kezdőlap', icon: 'home', match: '/' },
  { to: '/jatekok', label: 'Játékok', icon: 'games', match: '/jatekok' },
  { to: '/kaszino', label: 'Kaszinó', icon: 'casino', match: '/kaszino' },
  { to: '/kodolas', label: 'Kódolás', icon: 'code', match: '/kodolas' },
  { to: '/chat', label: 'Chat', icon: 'chat', match: '/chat' },
  { to: '/ranglista', label: 'Ranglista', icon: 'trophy', match: '/ranglista' },
  { to: '/bolt', label: 'Dime-bolt', icon: 'shop', match: '/bolt' },
  { to: '/eredmenyek', label: 'Eredmények', icon: 'check', match: '/eredmenyek' },
]

function active(route: string, match: string) {
  return match === '/' ? route === '/' : route.startsWith(match)
}

export function Layout({ route, children }: { route: string; children: ReactNode }) {
  const session = useSession()
  const { user, config, online } = session
  const items = user?.role === 'admin' ? [...nav, { to: '/admin', label: 'Admin', icon: 'shield' as IconName, match: '/admin' }] : nav
  return (
    <div className="shell">
      <button className="skip-content" onClick={() => document.getElementById('main-content')?.focus()}>Ugrás a tartalomra</button>
      <aside className="sidebar">
        <Link to="/" className="brand" aria-label="Shape Volley kezdőlap"><Wordmark /></Link>
        <nav aria-label="Fő navigáció">
          {items.map(item => (
            <Link key={item.to} to={item.to} className={'nav-item' + (active(route, item.match) ? ' active' : '')}
              aria-current={active(route, item.match) ? 'page' : undefined}>
              <Icon name={item.icon} />
              <span>{item.label}</span>
              {item.to === '/chat' && online.length > 0 && <em className="nav-badge">{online.length}</em>}
            </Link>
          ))}
        </nav>
        <div className="sidebar-foot">
          {user ? (
            <Link to="/profil" className={'me-card' + (route.startsWith('/profil') ? ' active' : '')}>
              <Avatar user={user} size={38} />
              <span><b>{user.displayName}</b><small>@{user.username}</small></span>
            </Link>
          ) : (
            <Link to="/belepes" className="button primary block">Belépés</Link>
          )}
          <p className="fineprint">A Dime virtuális pénz, valódira nem váltható.</p>
        </div>
      </aside>
      <div className="main-col">
        <TopBar route={route} />
        {config?.announcement && <div className="announcement"><Icon name="bell" size={16} /> {config.announcement}</div>}
        {user && <PermissionBanner />}
        <main id="main-content" className="page" tabIndex={-1} key={route.split('/')[1]}>
          {children}
          <footer className="mobile-fineprint fineprint">A Dime virtuális pénz, valódira nem váltható.</footer>
        </main>
      </div>
      <div className="bottom-rail">
        {user?.equipment && <CornerCollection key={user.id} equipment={user.equipment} />}
        <div id="game-controls" />
        <nav className="tabbar" aria-label="Mobil navigáció">
          {items.slice(0, 5).map(item => (
            <Link key={item.to} to={item.to} className={active(route, item.match) ? 'active' : ''}
              aria-current={active(route, item.match) ? 'page' : undefined}>
              <Icon name={item.icon} size={22} />
              <span>{item.label}</span>
            </Link>
          ))}
        </nav>
      </div>
      <Toasts />
      {user && session.welcome && <Welcome name={user.displayName} onClose={session.closeWelcome} />}
    </div>
  )
}

function TopBar({ route }: { route: string }) {
  const { user, setUser, toast } = useSession()
  const [claiming, setClaiming] = useState(false)
  const claim = async () => {
    setClaiming(true)
    try {
      const r = await api<{ amount: number; streak: number; user: Me }>('economy.daily')
      setUser(r.user)
      toast('win', `+${r.amount} Dime napi bónusz!`, r.streak > 1 ? `${r.streak} napos sorozat 🔥` : 'Gyere vissza holnap is a sorozatbónuszért!')
    } catch (e) {
      toast('error', (e as Error).message)
    } finally {
      setClaiming(false)
    }
  }
  return (
    <header className="topbar">
      <Link to="/" className="brand mobile-only" aria-label="Shape Volley kezdőlap"><Wordmark /></Link>
      <div className="topbar-spacer" />
      {user ? (
        <>
          {user.dailyReady && (
            <button className="button gift-button" aria-label="Napi bónusz" onClick={claim} disabled={claiming}>
              <Icon name="gift" size={18} /> <span className="hide-sm">Napi bónusz</span>
            </button>
          )}
          <Link to="/profil" className="balance" aria-label={'Egyenleg ' + dime(user.coins) + ' Dime'}>
            <DimeIcon size={18} />
            <b><Counter value={user.coins} /></b>
          </Link>
          <Bell />
          <UserMenu key={route} />
        </>
      ) : (
        <>
          <Link to="/belepes" className="button ghost auth-link">Belépés</Link>
          <Link to="/belepes/regisztracio" className="button primary auth-link">Regisztráció</Link>
        </>
      )}
    </header>
  )
}

function useOutside(open: boolean, close: () => void) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const handler = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) close() }
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') close() }
    document.addEventListener('mousedown', handler)
    document.addEventListener('keydown', key)
    return () => { document.removeEventListener('mousedown', handler); document.removeEventListener('keydown', key) }
  }, [open, close])
  return ref
}

function Bell() {
  const { notifications, unread, markRead } = useSession()
  const [open, setOpen] = useState(false)
  const ref = useOutside(open, () => setOpen(false))
  const toggle = () => {
    setOpen(o => !o)
    if (!open && unread) markRead()
  }
  return (
    <div className="dropdown" ref={ref}>
      <button className="icon-button bell" onClick={toggle} aria-label={`Értesítések (${unread} olvasatlan)`} aria-expanded={open}>
        <Icon name="bell" />
        {unread > 0 && <em>{unread > 9 ? '9+' : unread}</em>}
      </button>
      {open && (
        <div className="dropdown-panel notifications">
          <h3>Értesítések</h3>
          {notifications.length === 0 && <p className="muted center">Még nincs értesítésed.</p>}
          <ul>
            {notifications.map(n => (
              <li key={n.id} className={n.read ? '' : 'unread'}>
                <a href={n.link || '#/'} onClick={() => setOpen(false)}>
                  <b>{n.title}</b>
                  {n.body && <span>{n.body}</span>}
                  <small>{timeAgo(n.at)}</small>
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

function UserMenu() {
  const { user, logout } = useSession()
  const [open, setOpen] = useState(false)
  const ref = useOutside(open, () => setOpen(false))
  if (!user) return null
  return (
    <div className="dropdown" ref={ref}>
      <button className="avatar-button" onClick={() => setOpen(o => !o)} aria-label="Fiókmenü" aria-expanded={open}>
        <Avatar user={user} size={36} ring />
      </button>
      {open && (
        <div className="dropdown-panel menu">
          <div className="menu-head">
            <Avatar user={user} size={44} />
            <span><b>{user.displayName}</b><small>{user.role === 'admin' ? '👑 Admin' : '@' + user.username}</small></span>
          </div>
          <Link to="/profil"><Icon name="user" size={18} /> Profilom</Link>
          <Link to="/ranglista"><Icon name="trophy" size={18} /> Ranglista</Link>
          <Link to="/bolt"><Icon name="shop" size={18} /> Dime-bolt</Link>
          <Link to="/eredmenyek"><Icon name="check" size={18} /> Eredményeim</Link>
          {user.role === 'admin' && <Link to="/admin"><Icon name="shield" size={18} /> Admin panel</Link>}
          <button onClick={async () => { await logout(); navigate('/') }}><Icon name="logout" size={18} /> Kijelentkezés</button>
        </div>
      )}
    </div>
  )
}

function PermissionBanner() {
  const [state, setState] = useState(() => notifyPermission())
  const [hidden, setHidden] = useState(() => localStorage.getItem('sv-notify-banner') === 'hidden')
  if (state !== 'default' || hidden) return null
  const dismiss = () => { localStorage.setItem('sv-notify-banner', 'hidden'); setHidden(true) }
  return (
    <div className="permission-banner">
      <Icon name="bell" />
      <p><b>Kérsz értesítést?</b> Szólunk, ha valaki ír neked a chatben, ha ajándékot kapsz, vagy ha új achievementet szereztél.</p>
      <button className="button primary small" onClick={async () => setState(await askNotifyPermission())}>Engedélyezem</button>
      <button className="button ghost small" onClick={dismiss}>Most nem</button>
    </div>
  )
}

function Toasts() {
  const { toasts, dismissToast } = useSession()
  return (
    <div className="toasts" aria-live="polite">
      {toasts.map(t => (
        <div key={t.id} className={'toast ' + t.kind} onClick={() => dismissToast(t.id)}>
          <b>{t.title}</b>
          {t.body && <span>{t.body}</span>}
        </div>
      ))}
    </div>
  )
}
