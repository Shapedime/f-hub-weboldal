import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { DimeIcon } from '../components/Dime'
import { Mark } from '../components/Logo'
import { api, type Me } from '../lib/api'
import { Link, navigate } from '../lib/router'
import { useSession } from '../lib/session-context'
import '../styles/auth.css'

interface GoogleId {
  accounts: { id: {
    initialize: (o: { client_id: string; callback: (r: { credential: string }) => void; ux_mode?: string }) => void
    renderButton: (el: HTMLElement, o: Record<string, unknown>) => void
  } }
}

let googleScript: Promise<GoogleId> | undefined

function loadGoogle(): Promise<GoogleId> {
  const w = window as unknown as { google?: GoogleId }
  if (w.google?.accounts) return Promise.resolve(w.google)
  googleScript ??= new Promise<GoogleId>((resolve, reject) => {
    const script = document.createElement('script')
    script.src = 'https://accounts.google.com/gsi/client'
    script.async = true
    script.onload = () => (w.google ? resolve(w.google) : reject(new Error('Google')))
    script.onerror = () => reject(new Error('Google'))
    document.head.appendChild(script)
  }).catch((error: unknown) => { googleScript = undefined; throw error })
  return googleScript
}

function GoogleButton({ clientId, onError }: { clientId: string; onError: (m: string) => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const { setUser, toast } = useSession()
  useEffect(() => {
    let cancelled = false
    loadGoogle().then(google => {
      if (cancelled || !ref.current) return
      google.accounts.id.initialize({
        client_id: clientId,
        callback: async ({ credential }) => {
          if (cancelled) return
          try {
            const r = await api<{ user: Me }>('auth.google', { credential })
            setUser(r.user)
            toast('success', `Szia, ${r.user.displayName}!`)
            navigate('/')
          } catch (e) { onError((e as Error).message) }
        },
      })
      google.accounts.id.renderButton(ref.current, { theme: 'filled_black', size: 'large', shape: 'pill', text: 'continue_with', locale: 'hu', width: Math.min(320, ref.current.clientWidth) })
    }).catch(() => { if (!cancelled) onError('A Google-belépés nem tölthető be.') })
    return () => { cancelled = true }
  }, [clientId, onError, setUser, toast])
  return <div className="google-button" ref={ref} />
}

export default function Auth({ mode }: { mode: 'login' | 'register' }) {
  const { user, config, setUser, toast } = useSession()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [form, setForm] = useState({ login: '', email: '', username: '', password: '', password2: '' })
  const set = (k: keyof typeof form) => (e: ChangeEvent<HTMLInputElement>) => setForm(f => ({ ...f, [k]: e.target.value }))

  if (user) {
    return (
      <div className="card signin-first">
        <h1>Már be vagy jelentkezve, {user.displayName}!</h1>
        <Link to="/" className="button primary">Tovább a kezdőlapra</Link>
      </div>
    )
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    if (mode === 'register' && form.password !== form.password2) return setError('A két jelszó nem egyezik.')
    setBusy(true)
    try {
      const r = mode === 'login'
        ? await api<{ user: Me }>('auth.login', { login: form.login, password: form.password })
        : await api<{ user: Me }>('auth.register', { email: form.email, username: form.username, password: form.password })
      setUser(r.user)
      toast('success', mode === 'login' ? `Üdv újra, ${r.user.displayName}!` : `Üdv a Shape Volley-ben! +${config?.startingCoins ?? 1000} Dime kezdőtőke`)
      navigate('/')
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="auth">
      <section className="auth-art" aria-hidden="true">
        <div className="orb"><Mark size={120} /></div>
        <h2>Shape Volley</h2>
        <ul>
          <li><DimeIcon /> {config?.startingCoins ?? 1000} Dime kezdőtőke regisztrációkor</li>
          <li>🏐 Beach Volley sztori és online meccsek</li>
          <li>🐍 Python-feladatok: kódolj és keress Dime-ot</li>
          <li>💬 Csoportchat, profilok, ranglista, achievementek</li>
        </ul>
      </section>
      <section className="card auth-card">
        <div className="tabs">
          <button className={mode === 'login' ? 'active' : ''} onClick={() => navigate('/belepes')}>Belépés</button>
          <button className={mode === 'register' ? 'active' : ''} onClick={() => navigate('/belepes/regisztracio')}>Regisztráció</button>
        </div>
        <h1>{mode === 'login' ? 'Üdv újra!' : 'Csatlakozz most'}</h1>
        {window.isSecureContext && config?.googleClientId && (
          <>
            <GoogleButton clientId={config.googleClientId} onError={setError} />
            <div className="divider"><span>vagy e-maillel</span></div>
          </>
        )}
        <form className="form" onSubmit={submit}>
          {mode === 'login' ? (
            <label className="field"><span>E-mail vagy felhasználónév</span>
              <input value={form.login} onChange={set('login')} autoComplete="username" required /></label>
          ) : (
            <>
              <label className="field"><span>E-mail-cím</span>
                <input type="email" value={form.email} onChange={set('email')} autoComplete="email" required /></label>
              <label className="field"><span>Felhasználónév</span>
                <input value={form.username} onChange={set('username')} autoComplete="nickname" required minLength={3} maxLength={20}
                  pattern="[\p{L}\p{N}_.\-]{3,20}" title="3–20 karakter: betűk, számok, pont, kötőjel, aláhúzás" /></label>
            </>
          )}
          <label className="field"><span>Jelszó</span>
            <input type="password" value={form.password} onChange={set('password')} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} required minLength={mode === 'register' ? 8 : 1} /></label>
          {mode === 'register' && (
            <label className="field"><span>Jelszó újra</span>
              <input type="password" value={form.password2} onChange={set('password2')} autoComplete="new-password" required minLength={8} /></label>
          )}
          {error && <p className="error-text" role="alert">{error}</p>}
          <button className="button primary large block" disabled={busy}>
            {busy ? 'Egy pillanat…' : mode === 'login' ? 'Belépés' : 'Fiók létrehozása'}
          </button>
        </form>
        <p className="muted small-print">
          {mode === 'login'
            ? <>Még nincs fiókod? <Link to="/belepes/regisztracio">Regisztrálj</Link></>
            : <>A Dime virtuális pénz, valódira nem váltható. Már van fiókod? <Link to="/belepes">Lépj be</Link></>}
        </p>
      </section>
    </div>
  )
}
