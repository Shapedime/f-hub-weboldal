import { useCallback, useEffect, useRef, useState, type CSSProperties, type FormEvent } from 'react'
import { Avatar } from '../components/Avatar'
import { Amount, DimeIcon } from '../components/Dime'
import { Icon } from '../components/Icons'
import { Modal } from '../components/Modal'
import { api, type Me, type PublicUser } from '../lib/api'
import { dime, signed, timeAgo } from '../lib/format'
import { avatarFromFile } from '../lib/image'
import { askNotifyPermission, notifyEnabled, notifyPermission, setNotifyPreference } from '../lib/notify'
import { Link, navigate } from '../lib/router'
import { useSession } from '../lib/session-context'
import '../styles/profile.css'

interface Profile extends PublicUser {
  bio: string
  coins: number
  rank: number
  joined: number
  lastSeen: number
  stats: { wagered: number; won: number; biggestWin: number; rounds: number; solved: number; streak: number }
  achievements: { code: string; at: number }[]
  solved: string[]
  own: boolean
}
interface Tx { id: number; delta: number; balance: number; reason: string; note: string; at: number }

const REASONS: Record<string, string> = {
  shop: '🛍️ Dime-bolt', shop_refund: 'Dime-bolt jóváírás',
  volley: '🏐 Beach Volley',
  mines: '◆ Mines', slot: '🏐 Labdás slot', daily_spin: '🏐 Napi pörgetés',
  start: '🎁 Kezdőtőke', daily: '📅 Napi bónusz', roulette: '🎡 Rulett', blackjack: '🃏 Blackjack', code: '🐍 Kódolás', arcade: '🕹️ Arcade',
  achievement: '🏆 Achievement', admin: '👑 Admin', transfer_in: '📥 Kapott', transfer_out: '📤 Küldött',
}
const ACCENTS = ['#f6cc78', '#6ee7d8', '#f472b6', '#a78bfa', '#60a5fa', '#fb923c', '#4ade80', '#f87171']

export default function ProfilePage({ username }: { username?: string }) {
  const { user, config, toast } = useSession()
  const [profile, setProfile] = useState<Profile | null>(null)
  const [error, setError] = useState('')
  const [tab, setTab] = useState<'overview' | 'history' | 'settings'>('overview')
  const [gift, setGift] = useState(false)
  const target = username ?? user?.username

  const load = useCallback(() => {
    if (!target) return
    api<{ profile: Profile }>('profile.get', { username: target }).then(r => { setProfile(r.profile); setError('') }).catch(e => setError((e as Error).message))
  }, [target])
  useEffect(() => { load() }, [load, user?.coins, user?.avatar, user?.displayName])

  if (error) return <div className="card signin-first"><h1>{error}</h1><Link to="/" className="button">Vissza</Link></div>
  if (!profile || !user) return <div className="loading-screen"><div className="spinner" /></div>
  const achievements = config?.achievements ?? {}
  const unlocked = new Map(profile.achievements.map(a => [a.code, a.at]))
  const own = profile.own
  const net = profile.stats.won - profile.stats.wagered

  return (
    <div className="profile">
      <section className="profile-hero" style={{ '--accent': profile.accent } as CSSProperties}>
        <div className="profile-cover" />
        <div className="profile-id">
          {own ? <AvatarUpload /> : <Avatar user={profile} size={112} ring />}
          <div>
            <h1>{profile.displayName} {profile.role === 'admin' && <span className="pill gold">👑 Admin</span>}</h1>
            <p className="muted">@{profile.username} · Tag {new Date(profile.joined * 1000).toLocaleDateString('hu-HU')} óta · {profile.online ? <b className="green">online</b> : 'utoljára ' + timeAgo(profile.lastSeen)}</p>
            {profile.bio && <p className="bio">{profile.bio}</p>}
          </div>
          <div className="profile-actions">
            {!own && <button className="button primary" onClick={() => setGift(true)}><Icon name="gift" size={18} /> Dime küldése</button>}
            {!own && <Link to="/chat" className="button">Üzenet a chatben</Link>}
          </div>
        </div>
      </section>

      <div className="stats profile-stats">
        <div className="card stat"><small>Egyenleg</small><b><Amount value={profile.coins} size={18} /></b></div>
        <div className="card stat"><small>Helyezés</small><b>#{profile.rank}</b></div>
        <div className="card stat"><small>Legnagyobb nyerés</small><b><Amount value={profile.stats.biggestWin} size={18} /></b></div>
        <div className="card stat"><small>Kaszinó körök</small><b>{dime(profile.stats.rounds)}</b></div>
        <div className="card stat"><small>Kaszinó nettó</small><b className={net >= 0 ? 'green' : 'red'}>{signed(net)}</b></div>
        <div className="card stat"><small>Megoldott feladat</small><b>{profile.stats.solved}/19</b></div>
      </div>

      {own && (
        <div className="tabs profile-tabs">
          <button className={tab === 'overview' ? 'active' : ''} onClick={() => setTab('overview')}>Áttekintés</button>
          <button className={tab === 'history' ? 'active' : ''} onClick={() => setTab('history')}>Tranzakciók</button>
          <button className={tab === 'settings' ? 'active' : ''} onClick={() => setTab('settings')}>Beállítások</button>
        </div>
      )}

      {(!own || tab === 'overview') && (
        <section className="card">
          <div className="card-head"><h2>Achievementek</h2><div className="row"><span className="pill gold">{unlocked.size}/{Object.keys(achievements).length}</span>
            {own && <Link to="/eredmenyek" className="button small">Jutalmak átvétele</Link>}</div></div>
          <div className="achievements">
            {Object.entries(achievements).map(([code, a]) => {
              const at = unlocked.get(code)
              return (
                <div key={code} className={'achievement' + (at ? ' on' : '')} title={a.description}>
                  <span className="a-icon">{at ? a.icon : <Icon name="lock" size={20} />}</span>
                  <div>
                    <b>{a.title}</b>
                    <small>{a.description}</small>
                    {a.bonus > 0 && <small className="gold">+{a.bonus} Dime</small>}
                  </div>
                </div>
              )
            })}
          </div>
        </section>
      )}
      {own && tab === 'history' && <History />}
      {own && tab === 'settings' && <Settings me={user} onSaved={load} />}
      {gift && <GiftModal to={profile} onClose={() => setGift(false)} onSent={() => { setGift(false); load(); toast('success', 'Elküldve! 🎁') }} />}
    </div>
  )
}

function AvatarUpload() {
  const { user, setUser, toast } = useSession()
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const pick = async (file?: File) => {
    if (!file) return
    setBusy(true)
    try {
      const image = await avatarFromFile(file)
      const r = await api<{ user: Me }>('profile.avatar', { image })
      setUser(r.user)
      toast('success', 'Új profilkép beállítva! 📸')
    } catch (e) { toast('error', (e as Error).message) } finally {
      setBusy(false)
      if (input.current) input.current.value = ''
    }
  }
  return (
    <button className="avatar-upload" onClick={() => input.current?.click()} disabled={busy} aria-label="Profilkép módosítása">
      <Avatar user={user} size={112} ring />
      <span className="avatar-overlay">{busy ? <div className="spinner" /> : <Icon name="camera" size={26} />}</span>
      <input ref={input} type="file" accept="image/*" hidden onChange={e => pick(e.target.files?.[0])} />
    </button>
  )
}

function History() {
  const [rows, setRows] = useState<Tx[] | null>(null)
  useEffect(() => { api<{ transactions: Tx[] }>('profile.transactions').then(r => setRows(r.transactions)).catch(() => setRows([])) }, [])
  if (!rows) return <div className="card"><div className="spinner" /></div>
  return (
    <section className="card scroll-x">
      <h2>Legutóbbi tranzakciók</h2>
      <table className="table">
        <thead><tr><th>Mikor</th><th>Mi</th><th>Részletek</th><th style={{ textAlign: 'right' }}>Változás</th><th style={{ textAlign: 'right' }}>Egyenleg</th></tr></thead>
        <tbody>
          {rows.map(t => (
            <tr key={t.id}>
              <td className="muted nowrap">{timeAgo(t.at)}</td>
              <td className="nowrap">{REASONS[t.reason] ?? t.reason}</td>
              <td className="muted">{t.note}</td>
              <td style={{ textAlign: 'right' }} className={'nowrap ' + (t.delta > 0 ? 'green' : 'red')}><b>{signed(t.delta)}</b></td>
              <td style={{ textAlign: 'right' }} className="nowrap">{dime(t.balance)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}

function Settings({ me, onSaved }: { me: Me; onSaved: () => void }) {
  const { setUser, toast, logout } = useSession()
  const [form, setForm] = useState({ displayName: me.displayName, username: me.username, bio: me.bio, accent: me.accent })
  const [pw, setPw] = useState({ current: '', password: '' })
  const [notify, setNotify] = useState(notifyEnabled())

  const save = async (e: FormEvent) => {
    e.preventDefault()
    try {
      const r = await api<{ user: Me }>('profile.update', form)
      setUser(r.user)
      onSaved()
      toast('success', 'Profil elmentve.')
      if (r.user.username !== me.username) navigate('/profil')
    } catch (err) { toast('error', (err as Error).message) }
  }
  const changePassword = async (e: FormEvent) => {
    e.preventDefault()
    try {
      await api('profile.password', pw)
      setPw({ current: '', password: '' })
      toast('success', 'Jelszó megváltoztatva. A többi eszközödön kijelentkeztettünk.')
    } catch (err) { toast('error', (err as Error).message) }
  }
  const toggleNotify = async () => {
    if (!notify && notifyPermission() !== 'granted') {
      const r = await askNotifyPermission()
      if (r !== 'granted') return toast('error', 'A böngésző nem engedélyezte az értesítéseket. A böngésző beállításaiban tudod feloldani.')
    }
    setNotifyPreference(!notify)
    setNotify(!notify)
  }

  return (
    <div className="grid two">
      <form className="card form" onSubmit={save}>
        <h2>Profil</h2>
        <label className="field"><span>Megjelenített név</span><input value={form.displayName} maxLength={32} required onChange={e => setForm({ ...form, displayName: e.target.value })} /></label>
        <label className="field"><span>Felhasználónév</span><input value={form.username} maxLength={20} required onChange={e => setForm({ ...form, username: e.target.value })} /></label>
        <label className="field"><span>Bemutatkozás</span><textarea value={form.bio} maxLength={280} onChange={e => setForm({ ...form, bio: e.target.value })} placeholder="Pár szó magadról…" /></label>
        <div className="field"><span>Kiemelőszín</span>
          <div className="swatches">
            {ACCENTS.map(c => <button type="button" key={c} className={form.accent === c ? 'on' : ''} style={{ background: c }} onClick={() => setForm({ ...form, accent: c })} aria-label={c} />)}
            <input type="color" value={form.accent} onChange={e => setForm({ ...form, accent: e.target.value })} aria-label="Egyéni szín" />
          </div>
        </div>
        <button className="button primary">Mentés</button>
      </form>
      <div className="grid">
        <section className="card">
          <h2>Értesítések</h2>
          <p className="muted">Böngészőértesítés új chatüzenetről, @említésről, ajándékról és achievementről, amikor az oldal háttérben van nyitva.</p>
          <label className="switch"><input type="checkbox" checked={notify} onChange={toggleNotify} /> <span>{notify ? 'Bekapcsolva' : 'Kikapcsolva'}</span></label>
        </section>
        <form className="card form" onSubmit={changePassword}>
          <h2>{me.hasPassword ? 'Jelszócsere' : 'Jelszó beállítása'}</h2>
          {me.hasPassword && <label className="field"><span>Jelenlegi jelszó</span><input type="password" autoComplete="current-password" value={pw.current} onChange={e => setPw({ ...pw, current: e.target.value })} required /></label>}
          <label className="field"><span>Új jelszó (min. 8 karakter)</span><input type="password" autoComplete="new-password" minLength={8} value={pw.password} onChange={e => setPw({ ...pw, password: e.target.value })} required /></label>
          <button className="button">Jelszó mentése</button>
        </form>
        <section className="card">
          <h2>Fiók</h2>
          <p className="muted">{me.email ? <>E-mail: <b>{me.email}</b></> : 'Nincs e-mail-cím a fiókhoz rendelve.'}{me.google && ' · Google-fiókkal összekapcsolva'}</p>
          <button className="button danger" onClick={async () => { await logout(); navigate('/') }}><Icon name="logout" size={18} /> Kijelentkezés</button>
        </section>
      </div>
    </div>
  )
}

function GiftModal({ to, onClose, onSent }: { to: PublicUser; onClose: () => void; onSent: () => void }) {
  const { user, setBalance, toast } = useSession()
  const [amount, setAmount] = useState(100)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const send = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    try {
      const r = await api<{ balance: number }>('profile.transfer', { to: to.username, amount, note })
      setBalance(r.balance)
      onSent()
    } catch (err) { toast('error', (err as Error).message) } finally { setBusy(false) }
  }
  return (
    <Modal title={`Dime küldése: ${to.displayName}`} onClose={onClose}>
      <form className="form" onSubmit={send}>
        <div className="gift-target"><Avatar user={to} size={48} /><b>{to.displayName}</b></div>
        <label className="field"><span>Összeg</span><input type="number" min={1} max={Math.min(50000, user?.coins ?? 0)} value={amount} onChange={e => setAmount(Math.floor(Number(e.target.value)))} required /></label>
        <div className="row">{[50, 100, 500, 1000].map(v => <button type="button" key={v} className="button small" onClick={() => setAmount(v)}><DimeIcon size={13} /> {v}</button>)}</div>
        <label className="field"><span>Üzenet (nem kötelező)</span><input value={note} maxLength={80} onChange={e => setNote(e.target.value)} placeholder="Pl. köszi a tippet! 😄" /></label>
        <button className="button primary large" disabled={busy || amount < 1 || amount > (user?.coins ?? 0)}><Icon name="gift" size={18} /> Küldés</button>
      </form>
    </Modal>
  )
}
