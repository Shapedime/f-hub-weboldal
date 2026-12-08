import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Amount } from '../components/Dime'
import { Icon } from '../components/Icons'
import { Modal } from '../components/Modal'
import { api } from '../lib/api'
import { Link } from '../lib/router'
import { useSession } from '../lib/session-context'
import { arcadeNames, type ShopItem } from '../lib/shop'
import '../styles/club.css'

interface ShopState { items: ShopItem[] }
interface Purchase extends ShopState { balance: number; purchased: boolean }
type Filter = 'all' | 'owned' | ShopItem['game']

export default function Shop() {
  const { user, setBalance, toast } = useSession()
  const [data, setData] = useState<ShopState | null>(null)
  const [filter, setFilter] = useState<Filter>('all')
  const [selection, select] = useState<{ item: ShopItem; gift: boolean } | null>(null)
  const [recipient, setRecipient] = useState('')
  const [error, setError] = useState('')
  const [formError, setFormError] = useState('')
  const [busy, setBusy] = useState(false)
  const pending = useRef(false)
  useEffect(() => {
    let active = true
    const refresh = () => {
      api<ShopState>('shop.status').then(reply => {
        if (active && !pending.current) { setData(reply); setError('') }
      }).catch((e: Error) => { if (active) setError(e.message) })
    }
    refresh()
    window.addEventListener('focus', refresh)
    return () => { active = false; window.removeEventListener('focus', refresh) }
  }, [])

  function choose(item: ShopItem, gift: boolean) {
    setRecipient('')
    setFormError('')
    select({ item, gift })
  }

  async function purchase(event: FormEvent) {
    event.preventDefault()
    if (!selection || pending.current) return
    pending.current = true
    setBusy(true)
    setFormError('')
    const { item, gift } = selection
    try {
      const { purchased, balance, items } = await api<Purchase>('shop.buy', {
        item: item.id, recipient: gift ? recipient.trim().replace(/^@/, '') : '',
      })
      setBalance(balance)
      setData({ items })
      if (purchased) {
        toast('success', gift ? 'Ajándék elküldve' : 'Játékmód feloldva', item.name)
        select(null)
      } else {
        setFormError(gift ? 'A címzett ezt a módot már birtokolja.' : 'Ez a mód már fel van oldva.')
      }
    } catch (e) { setFormError((e as Error).message) } finally { pending.current = false; setBusy(false) }
  }

  const balance = user?.coins ?? 0
  const owned = data?.items.filter(item => item.ownedAt !== null).length ?? 0
  const visible = data?.items.filter(item => filter === 'all' || (filter === 'owned' ? item.ownedAt !== null : item.game === filter)) ?? []
  return (
    <div className="club">
      <header className="club-hero">
        <div><h1>Dime-bolt</h1><p>Oldj fel új arcade-játékmódokat, vagy lepd meg valamelyik barátodat egy belépővel. A feloldás a fiókban marad.</p></div>
        <div className="club-metrics"><span>Egyenleg <b><Amount value={balance} /></b></span>
          {data && <span>Feloldva <b>{owned}/{data.items.length}</b></span>}</div>
      </header>
      <div className="club-bar">
        <div className="tabs" aria-label="Szűrés">
          <button className={filter === 'all' ? 'active' : ''} onClick={() => setFilter('all')} aria-pressed={filter === 'all'}>Mind</button>
          {Object.entries(arcadeNames).map(([id, name]) => <button key={id} className={filter === id ? 'active' : ''}
            aria-pressed={filter === id} onClick={() => setFilter(id as ShopItem['game'])}>{name}</button>)}
          <button className={filter === 'owned' ? 'active' : ''} onClick={() => setFilter('owned')} aria-pressed={filter === 'owned'}>Saját módjaim</button>
        </div>
        <Link to="/eredmenyek" className="button small"><Icon name="trophy" size={17} /> Eredményeim</Link>
      </div>
      {error && <p className="error-text" role="alert">{error}</p>}
      {!data && !error && <p className="muted" role="status">A bolt betöltése…</p>}
      {data && !visible.length && <p className="card empty">Itt jelennek majd meg a feloldott játékmódjaid.</p>}
      <div className="club-grid">
        {visible.map(item => (
          <article className={'club-product ' + item.game} key={item.id}>
            <div className="club-art" aria-hidden="true"><span>{item.icon}</span></div>
            <div className="club-product-copy">
              <span className="muted">{arcadeNames[item.game]}</span>
              <h2>{item.name}</h2><p>{item.description}</p>
              <div className="club-product-actions">
                {item.ownedAt ? (
                  <Link className="button teal" to={'/jatekok/' + item.game + '/' + item.id}>Játszom</Link>
                ) : (
                  <button className="button primary" disabled={balance < item.price} onClick={() => choose(item, false)}>Feloldás · <Amount value={item.price} size={15} /></button>
                )}
                <button className="button small" onClick={() => choose(item, true)} disabled={balance < item.price}><Icon name="gift" size={17} /> Ajándék</button>
              </div>
              {balance < item.price && !item.ownedAt && <small className="muted">Még {item.price - balance} Dime kell.</small>}
            </div>
          </article>
        ))}
      </div>
      {selection && (
        <Modal title={selection.gift ? 'Játékmód ajándékba' : 'Játékmód feloldása'} onClose={() => { if (!pending.current) select(null) }}>
          <form className="form" onSubmit={purchase}>
            <p className="club-confirm"><b>{selection.item.name}</b> <Amount value={selection.item.price} /></p>
            {selection.gift && <label className="field"><span>A címzett felhasználóneve</span>
              <input value={recipient} onChange={event => setRecipient(event.target.value)} maxLength={21} placeholder="@játékos" required disabled={busy} /></label>}
            {formError && <p className="error-text" role="alert">{formError}</p>}
            <button type="submit" className="button primary" disabled={busy || (selection.gift && !recipient.trim().replace(/^@/, ''))}>
              {busy ? 'Feldolgozás…' : selection.gift ? 'Ajándék elküldése' : 'Vásárlás megerősítése'}
            </button>
          </form>
        </Modal>
      )}
    </div>
  )
}
