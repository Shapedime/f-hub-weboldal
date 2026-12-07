import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Avatar } from '../components/Avatar'
import { Amount } from '../components/Dime'
import { Icon } from '../components/Icons'
import { Modal } from '../components/Modal'
import { api, type Me } from '../lib/api'
import { dime, timeAgo } from '../lib/format'
import { Link } from '../lib/router'
import { useSession } from '../lib/session-context'
import '../styles/admin.css'

interface Overview {
  health: { ok: boolean; php: string; sqlite: boolean; https: boolean; storage?: string; durable?: boolean; sqliteVersion?: string; error?: string; curl: boolean }
  users: number
  online: number
  newToday: number
  circulation: number
  casino: { wagered: number; returned: number; rounds: number }
  messages: number
  solutions: number
  settings: { googleClientId: string; startingCoins: number; dailyBase: number; announcement: string }
}
interface AdminUser extends Me { banned: boolean; created: number; lastSeen: number; wagered: number; won: number; rounds: number; solved: number }
interface Solution { challenge: string; code: string; reward: number; at: number; username: string; displayName: string }

export default function Admin() {
  const { user, refresh, toast, setUser } = useSession()
  const [data, setData] = useState<Overview | null>(null)
  const [tab, setTab] = useState<'users' | 'settings' | 'broadcast' | 'code'>('users')
  const load = useCallback(() => api<Overview>('admin.overview').then(setData).catch(e => toast('error', (e as Error).message)), [toast])
  useEffect(() => { if (user?.role === 'admin') load() }, [load, user?.role])

  if (user?.role !== 'admin') return <div className="card signin-first"><h1>Ehhez admin jog kell.</h1><Link to="/" className="button">Vissza</Link></div>
  if (!data) return <div className="loading-screen"><div className="spinner" /></div>
  const houseEdge = data.casino.wagered ? (100 * (data.casino.wagered - data.casino.returned)) / data.casino.wagered : 0

  return (
    <div className="admin">
      <header className="page-head">
        <div>
          <span className="eyebrow">👑 Vezérlőpult</span>
          <h1>Admin</h1>
          <p>Felhasználók, egyenlegek, chat-moderálás és oldalbeállítások.</p>
        </div>
      </header>
      {data.health.durable === false && (
        <p className="error-text">⚠️ Az adatbázis ideiglenes könyvtárban van ({data.health.storage}), a tárhely újraindításakor elveszhet. A <code>api/data</code> mappának írhatónak kell lennie a PHP számára.</p>
      )}
      <OwnBalance user={user} onUpdated={updated => { setUser(updated); load() }} />
      <div className="stats admin-stats">
        <div className="card stat"><small>Felhasználók</small><b>{data.users}</b><small>ma +{data.newToday}</small></div>
        <div className="card stat"><small>Online most</small><b className="green">{data.online}</b></div>
        <div className="card stat"><small>Forgalomban lévő Dime</small><b><Amount value={data.circulation} size={18} /></b></div>
        <div className="card stat"><small>Kaszinó körök</small><b>{dime(data.casino.rounds)}</b><small>tét: {dime(data.casino.wagered)}</small></div>
        <div className="card stat"><small>Ház eredménye</small><b>{dime(data.casino.wagered - data.casino.returned)}</b><small>{houseEdge.toFixed(2)}% a tétekből</small></div>
        <div className="card stat"><small>Rendszer</small><b className={data.health.ok ? 'green' : 'red'}>{data.health.ok ? 'Rendben' : 'Hiba'}</b><small>PHP {data.health.php} · SQLite {data.health.sqliteVersion} · {data.health.https ? 'HTTPS' : 'HTTP'}</small></div>
      </div>
      <div className="tabs">
        <button className={tab === 'users' ? 'active' : ''} onClick={() => setTab('users')}>Felhasználók</button>
        <button className={tab === 'broadcast' ? 'active' : ''} onClick={() => setTab('broadcast')}>Körüzenet</button>
        <button className={tab === 'settings' ? 'active' : ''} onClick={() => setTab('settings')}>Beállítások</button>
        <button className={tab === 'code' ? 'active' : ''} onClick={() => setTab('code')}>Beküldött kódok</button>
      </div>
      {tab === 'users' && <Users onChange={load} />}
      {tab === 'broadcast' && <Broadcast />}
      {tab === 'settings' && <Settings data={data} onSaved={d => { setData(d); refresh() }} />}
      {tab === 'code' && <Solutions />}
    </div>
  )
}

function OwnBalance({ user, onUpdated }: { user: Me; onUpdated: (user: Me) => void }) {
  const { toast } = useSession()
  const [amount, setAmount] = useState('')
  const [busy, setBusy] = useState(false)
  async function adjust(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const submitter = (event.nativeEvent as SubmitEvent).submitter
    const sign = submitter?.getAttribute('value') === 'remove' ? -1 : 1
    const delta = Number(amount) * sign
    if (!Number.isSafeInteger(delta) || delta === 0 || busy) return
    setBusy(true)
    try {
      const { user: updated } = await api<{ user: Me }>('admin.adjust', {
        id: user.id, delta, reason: 'Saját admin-egyenleg módosítása',
      })
      onUpdated(updated)
      setAmount('')
      toast('success', 'Az egyenleg frissült.', dime(updated.coins) + ' Dime')
    } catch (e) { toast('error', (e as Error).message) } finally { setBusy(false) }
  }
  return (
    <section className="card">
      <div className="card-head"><h2>Saját egyenleg</h2><Amount value={user.coins} size={19} /></div>
      <form className="row" onSubmit={adjust}>
        <label className="field"><span>Összeg Dime-ban</span>
          <input type="number" min={1} max={100000000} step={1} value={amount} onChange={event => setAmount(event.target.value)} required />
        </label>
        <button className="button primary" type="submit" value="add" disabled={busy}>Jóváírás</button>
        <button className="button" type="submit" value="remove" disabled={busy}>Levonás</button>
      </form>
    </section>
  )
}

function Users({ onChange }: { onChange: () => void }) {
  const { user: me, toast } = useSession()
  const [search, setSearch] = useState('')
  const [users, setUsers] = useState<AdminUser[]>([])
  const [editing, setEditing] = useState<AdminUser | null>(null)
  const load = useCallback((q: string) => api<{ users: AdminUser[] }>('admin.users', { search: q }).then(r => setUsers(r.users)).catch(e => toast('error', (e as Error).message)), [toast])
  useEffect(() => {
    const t = setTimeout(() => load(search), 250)
    return () => clearTimeout(t)
  }, [search, load])
  const updated = (u: AdminUser) => { setUsers(list => list.map(x => (x.id === u.id ? u : x))); setEditing(u); onChange() }
  return (
    <section className="card">
      <div className="card-head">
        <h2>Felhasználók</h2>
        <input className="input search" placeholder="Keresés név vagy e-mail alapján…" value={search} onChange={e => setSearch(e.target.value)} />
      </div>
      <div className="scroll-x">
        <table className="table">
          <thead><tr><th>Játékos</th><th>E-mail</th><th style={{ textAlign: 'right' }}>Egyenleg</th><th>Kód</th><th>Utoljára</th><th>Állapot</th><th /></tr></thead>
          <tbody>
            {users.map(u => (
              <tr key={u.id}>
                <td><Link to={'/profil/' + encodeURIComponent(u.username)} className="user-cell"><Avatar user={u} size={30} /><span><b>{u.displayName}</b><small>@{u.username}</small></span></Link></td>
                <td className="muted">{u.email ?? '–'}</td>
                <td style={{ textAlign: 'right' }}><Amount value={u.coins} size={13} /></td>
                <td>{u.solved}/19</td>
                <td className="muted nowrap">{u.lastSeen ? timeAgo(u.lastSeen) : '–'}</td>
                <td>
                  {u.role === 'admin' && <span className="pill gold">admin</span>} {u.banned && <span className="pill red">tiltva</span>}
                  {u.muted && <span className="pill">némítva</span>}
                </td>
                <td><button className="button small" onClick={() => setEditing(u)}>Kezelés</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {editing && <UserModal u={editing} self={editing.id === me?.id} onClose={() => setEditing(null)} onUpdated={updated} />}
    </section>
  )
}

function UserModal({ u, self, onClose, onUpdated }: { u: AdminUser; self: boolean; onClose: () => void; onUpdated: (u: AdminUser) => void }) {
  const { toast, refresh } = useSession()
  const [delta, setDelta] = useState(500)
  const [reason, setReason] = useState('')
  const call = async (action: string, body: object, message: string) => {
    try {
      const r = await api<{ user: AdminUser }>(action, { id: u.id, ...body })
      onUpdated(r.user)
      toast('success', message)
      if (self) refresh()
    } catch (e) { toast('error', (e as Error).message) }
  }
  const adjust = (e: FormEvent, sign: number) => { e.preventDefault(); call('admin.adjust', { delta: sign * Math.abs(delta), reason }, sign > 0 ? `+${delta} Dime jóváírva.` : `${delta} Dime levonva.`) }
  return (
    <Modal title={`${u.displayName} kezelése`} onClose={onClose}>
      <div className="form">
        <div className="gift-target"><Avatar user={u} size={48} /><span><b>{u.displayName}</b><br /><small className="muted">Egyenleg: {dime(u.coins)} ◆ · Tét összesen: {dime(u.wagered)} · Körök: {u.rounds}</small></span></div>
        <form className="form" onSubmit={e => adjust(e, 1)}>
          <label className="field"><span>Dime összeg</span><input type="number" min={1} value={delta} onChange={e => setDelta(Math.floor(Number(e.target.value)))} /></label>
          <label className="field"><span>Indoklás (a játékos látja)</span><input value={reason} maxLength={100} onChange={e => setReason(e.target.value)} placeholder="Pl. Verseny nyeremény 🏆" /></label>
          <div className="row">
            <button className="button primary"><Icon name="gift" size={16} /> Jóváírás</button>
            <button type="button" className="button danger" onClick={e => adjust(e, -1)}>Levonás</button>
          </div>
        </form>
        <hr />
        <div className="row">
          <span className="muted">Chat-némítás:</span>
          {[10, 60, 1440].map(m => <button key={m} className="button small" disabled={self} onClick={() => call('admin.update', { muteMinutes: m }, 'Lenémítva.')}>{m < 60 ? m + ' perc' : m / 60 + ' óra'}</button>)}
          <button className="button small" onClick={() => call('admin.update', { muteMinutes: 0 }, 'Némítás feloldva.')}>Feloldás</button>
        </div>
        <div className="row">
          <button className="button small" disabled={self} onClick={() => call('admin.update', { role: u.role === 'admin' ? 'user' : 'admin' }, 'Szerepkör módosítva.')}>
            {u.role === 'admin' ? 'Admin jog elvétele' : 'Admin jog adása'}
          </button>
          <button className="button small danger" disabled={self} onClick={() => { if (u.banned || confirm(`Biztosan letiltod: ${u.displayName}?`)) call('admin.update', { banned: !u.banned }, u.banned ? 'Tiltás feloldva.' : 'Felhasználó letiltva.') }}>
            {u.banned ? 'Tiltás feloldása' : 'Letiltás'}
          </button>
        </div>
      </div>
    </Modal>
  )
}

function Broadcast() {
  const { toast } = useSession()
  const [form, setForm] = useState({ title: '', body: '', gift: 0 })
  const send = async (e: FormEvent) => {
    e.preventDefault()
    if (form.gift > 0 && !confirm(`Minden felhasználó kap ${form.gift} Dime-ot. Mehet?`)) return
    try {
      await api('admin.broadcast', form)
      toast('success', 'Körüzenet elküldve mindenkinek! 📣')
      setForm({ title: '', body: '', gift: 0 })
    } catch (err) { toast('error', (err as Error).message) }
  }
  return (
    <form className="card form narrow" onSubmit={send}>
      <h2>Körüzenet mindenkinek</h2>
      <p className="muted">Értesítést kap minden felhasználó, és megjelenik a chatben is. Opcionálisan mindenkinek Dime-ot is adhatsz.</p>
      <label className="field"><span>Cím</span><input value={form.title} maxLength={100} required onChange={e => setForm({ ...form, title: e.target.value })} placeholder="Pl. Holnap rulettverseny!" /></label>
      <label className="field"><span>Szöveg</span><textarea value={form.body} maxLength={300} onChange={e => setForm({ ...form, body: e.target.value })} /></label>
      <label className="field"><span>Ajándék Dime fejenként (0 = nincs)</span><input type="number" min={0} value={form.gift} onChange={e => setForm({ ...form, gift: Math.max(0, Math.floor(Number(e.target.value))) })} /></label>
      <button className="button primary"><Icon name="send" size={16} /> Küldés</button>
    </form>
  )
}

function Settings({ data, onSaved }: { data: Overview; onSaved: (d: Overview) => void }) {
  const { toast } = useSession()
  const [form, setForm] = useState(data.settings)
  const save = async (e: FormEvent) => {
    e.preventDefault()
    try { onSaved(await api<Overview>('admin.settings', form)); toast('success', 'Beállítások elmentve.') } catch (err) { toast('error', (err as Error).message) }
  }
  return (
    <div className="grid two">
      <form className="card form" onSubmit={save}>
        <h2>Oldalbeállítások</h2>
        <label className="field"><span>Kiemelt bejelentés (minden oldal tetején; üres = nincs)</span><input value={form.announcement} maxLength={200} onChange={e => setForm({ ...form, announcement: e.target.value })} /></label>
        <label className="field"><span>Kezdőtőke új játékosoknak</span><input type="number" min={0} value={form.startingCoins} onChange={e => setForm({ ...form, startingCoins: Math.floor(Number(e.target.value)) })} /></label>
        <label className="field"><span>Napi bónusz alapösszege (+50 / nap sorozatbónusz, max. +300)</span><input type="number" min={0} value={form.dailyBase} onChange={e => setForm({ ...form, dailyBase: Math.floor(Number(e.target.value)) })} /></label>
        <label className="field"><span>Google Client ID (Google-belépéshez)</span><input value={form.googleClientId} onChange={e => setForm({ ...form, googleClientId: e.target.value.trim() })} placeholder="1234…apps.googleusercontent.com" /></label>
        <button className="button primary">Mentés</button>
      </form>
      <section className="card guide">
        <h2>Google-belépés bekapcsolása</h2>
        <p>{data.health.https ? (data.settings.googleClientId ? 'A Google Client ID mentve van.' : 'A HTTPS aktív. Még a Google Client ID-t kell megadni.') : 'Az éles Google-belépéshez érvényes HTTPS-tanúsítvány kell a Shape Volley domainjén.'}</p>
        <ol>
          <li>Válassz vagy hozz létre projektet a <a href="https://console.cloud.google.com/auth/overview" target="_blank" rel="noreferrer">Google Auth Platformon</a>.</li>
          <li>A <b>Branding</b> alatt add meg a Shape Volley nevet és a kapcsolattartó e-mailt. Az <b>Audience</b> legyen <b>External</b>.</li>
          <li>A <b>Clients → Create client</b> alatt válaszd a <b>Web application</b> típust.</li>
          <li>Az <b>Authorized JavaScript origins</b> mezőbe írd a <code>https://shapedime.f-hub.hu</code> címet.</li>
          <li>Másold ide a <b>Client ID</b>-t, és mentsd. Érvényes HTTPS-en megjelenik a Google gomb.</li>
        </ol>
        <p className="muted">Ha az alapító Google-fiókjával lépsz be, az automatikusan ehhez az admin fiókhoz kapcsolódik.</p>
      </section>
    </div>
  )
}

function Solutions() {
  const [rows, setRows] = useState<Solution[] | null>(null)
  const [open, setOpen] = useState<Solution | null>(null)
  useEffect(() => { api<{ solutions: Solution[] }>('admin.solutions').then(r => setRows(r.solutions)).catch(() => setRows([])) }, [])
  if (!rows) return <div className="card"><div className="spinner" /></div>
  return (
    <section className="card scroll-x">
      <h2>Beküldött megoldások</h2>
      {rows.length === 0 && <p className="empty">Még senki nem oldott meg feladatot.</p>}
      <table className="table">
        <tbody>
          {rows.map((s, i) => (
            <tr key={i}>
              <td className="nowrap"><b>{s.displayName}</b> <small className="muted">@{s.username}</small></td>
              <td><span className="pill">{s.challenge}</span></td>
              <td className="muted nowrap">{timeAgo(s.at)}</td>
              <td><Amount value={s.reward} size={13} /></td>
              <td><button className="button small" onClick={() => setOpen(s)}>Kód</button></td>
            </tr>
          ))}
        </tbody>
      </table>
      {open && <Modal wide title={`${open.displayName} – ${open.challenge}`} onClose={() => setOpen(null)}><pre className="code-view">{open.code}</pre></Modal>}
    </section>
  )
}
