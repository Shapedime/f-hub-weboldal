import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Amount } from '../components/Dime'
import { Icon } from '../components/Icons'
import { Modal } from '../components/Modal'
import { ShopArt } from '../components/ShopArt'
import { api } from '../lib/api'
import { Link } from '../lib/router'
import { useSession } from '../lib/session-context'
import type { ShopItem, ShopState } from '../lib/shop'
import '../styles/club.css'

interface Purchase extends ShopState { balance: number; purchased: boolean }
type Filter = 'all' | 'owned' | ShopItem['slot']
const FILTERS: Record<Filter, string> = { all: 'Összes', companion: 'Társak', object: 'Tárgyak', owned: 'Gyűjteményem' }

export default function Shop() {
  const { user, setBalance, setEquipment, toast } = useSession()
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
      const { purchased, balance, ...state } = await api<Purchase>('shop.buy', {
        item: item.id, recipient: gift ? recipient.trim().replace(/^@/, '') : '',
      })
      setBalance(balance)
      setData(state)
      if (!gift) setEquipment(state.equipment)
      if (purchased) {
        const placed = state.equipment[item.slot] === item.id
        toast('success', gift ? 'Ajándék elküldve' : placed ? 'Kihelyezve' : 'A gyűjteményedbe került', item.name)
        select(null)
      } else {
        setFormError(gift ? 'A címzett már birtokolja ezt a tárgyat.' : 'Ez a tárgy már a gyűjteményedben van.')
      }
    } catch (e) { setFormError((e as Error).message) } finally { pending.current = false; setBusy(false) }
  }

  async function equip(item: ShopItem, active: boolean) {
    if (pending.current) return
    pending.current = true
    setBusy(true)
    try {
      const state = await api<ShopState>('shop.equip', { item: item.id, active })
      setData(state)
      setEquipment(state.equipment)
    } catch (e) { toast('error', (e as Error).message) } finally { pending.current = false; setBusy(false) }
  }

  const balance = user?.coins ?? 0
  const owned = data?.items.filter(item => item.ownedAt !== null).length ?? 0
  const visible = data?.items.filter(item => filter === 'all' || (filter === 'owned' ? item.ownedAt !== null : item.slot === filter)) ?? []
  const equipment = user?.equipment ?? data?.equipment
  return (
    <div className="club">
      <header className="club-hero">
        <div><h1>Dime-bolt</h1><p>Válassz társat és tárgyakat a saját sarkodba, vagy lepd meg velük a barátaidat.</p></div>
        <div className="club-metrics"><span>Egyenleg <b><Amount value={balance} /></b></span>
          {data && <span>Gyűjtemény <b>{owned}/{data.items.length}</b></span>}</div>
      </header>
      <div className="club-bar">
        <div className="tabs" aria-label="Szűrés">
          {(Object.keys(FILTERS) as Filter[]).map(id => <button key={id} className={filter === id ? 'active' : ''}
            aria-pressed={filter === id} onClick={() => setFilter(id)}>{FILTERS[id]}</button>)}
        </div>
        <Link to="/eredmenyek" className="button small"><Icon name="trophy" size={17} /> Eredményeim</Link>
      </div>
      {error && <p className="error-text" role="alert">{error}</p>}
      {!data && !error && <p className="muted" role="status">A bolt betöltése…</p>}
      {data && !visible.length && <p className="card empty">Itt jelennek meg a megszerzett tárgyaid.</p>}
      <div className="club-grid">
        {visible.map(item => {
          const equipped = equipment?.[item.slot] === item.id
          return (
            <article className={'club-product ' + item.id} key={item.id}>
              <div className="club-art" aria-hidden="true"><ShopArt item={item.id} /></div>
              <div className="club-product-copy">
                <span className="muted">{item.slot === 'companion' ? 'Társ' : 'Virtuális tárgy'}{equipped && ' · Kihelyezve'}</span>
                <h2>{item.name}</h2><p>{item.description}</p>
                <div className="club-product-actions">
                  {item.ownedAt ? (
                    <button type="button" className={'button' + (equipped ? '' : ' teal')} disabled={busy}
                      onClick={() => equip(item, !equipped)}>{equipped ? 'Elteszem' : 'Kihelyezem'}</button>
                  ) : (
                    <button className="button primary" disabled={busy || balance < item.price} onClick={() => choose(item, false)}>Megveszem <Amount value={item.price} size={15} /></button>
                  )}
                  <button className="button small" onClick={() => choose(item, true)} disabled={busy || balance < item.price}><Icon name="gift" size={17} /> Ajándék</button>
                </div>
                {balance < item.price && !item.ownedAt && <small className="muted">Még {item.price - balance} Dime kell.</small>}
              </div>
            </article>
          )
        })}
      </div>
      {selection && (
        <Modal title={selection.gift ? 'Tárgy ajándékba' : 'Tárgy megvásárlása'} onClose={() => { if (!pending.current) select(null) }}>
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
