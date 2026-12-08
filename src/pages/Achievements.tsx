import { useEffect, useRef, useState } from 'react'
import { Amount } from '../components/Dime'
import { api } from '../lib/api'
import { Link } from '../lib/router'
import { useSession } from '../lib/session-context'
import '../styles/club.css'

interface Achievement {
  code: string
  icon: string
  title: string
  description: string
  bonus: number
  at: number | null
  progress: number | null
  target: number | null
  claimable: boolean
}
interface Reply { items: Achievement[]; balance: number }
const date = new Intl.DateTimeFormat('hu-HU', { dateStyle: 'medium' })

export default function Achievements() {
  const { setBalance, toast } = useSession()
  const [data, setData] = useState<Reply | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const pending = useRef(false)
  useEffect(() => {
    let active = true
    const refresh = () => {
      api<Reply>('achievements.status').then(reply => {
        if (active && !pending.current) { setData(reply); setError('') }
      }).catch((e: Error) => { if (active) setError(e.message) })
    }
    refresh()
    window.addEventListener('focus', refresh)
    return () => { active = false; window.removeEventListener('focus', refresh) }
  }, [])

  async function claim(item: Achievement) {
    if (pending.current) return
    pending.current = true
    setBusy(item.code)
    setError('')
    try {
      const reply = await api<Reply>('achievements.claim', { code: item.code })
      setData(reply)
      setBalance(reply.balance)
      toast('success', item.title, '+' + item.bonus + ' Dime')
    } catch (e) { setError((e as Error).message) } finally { pending.current = false; setBusy(null) }
  }

  const items = data?.items ?? []
  const completed = items.filter(item => item.at !== null).length
  const claimable = items.filter(item => item.claimable)
  const remaining = items.filter(item => !item.claimable)
  return (
    <div className="club">
      <header className="club-hero">
        <div><h1>Eredmények</h1><p>Kövesd a mérföldköveidet, és vedd át a megérdemelt Dime-jutalmakat.</p></div>
        {data && <div className="club-metrics"><span>Megszerezve <b>{completed}/{items.length}</b></span>
          <span>Átvehető <b>{claimable.length}</b></span></div>}
      </header>
      {error && <p className="error-text" role="alert">{error}</p>}
      {!data && !error && <p className="muted" role="status">Az eredmények betöltése…</p>}
      {claimable.length > 0 && <section className="club"><h2>Átvehető jutalmak</h2>
        <div className="club-achievements">{claimable.map(renderAchievement)}</div></section>}
      {remaining.length > 0 && <section className="club"><h2>Mérföldkövek</h2>
        <div className="club-achievements">{remaining.map(renderAchievement)}</div></section>}
    </div>
  )

  function renderAchievement(item: Achievement) {
    return (
      <article className={'club-achievement' + (item.claimable ? ' claimable' : item.at ? ' achieved' : '')} key={item.code}>
        <span className="club-medal" aria-hidden="true">{item.icon}</span>
        <div className="club-achievement-copy">
          <h3>{item.title}</h3><p>{item.description}</p>
          {item.target !== null && <div className="club-progress"><progress aria-label={item.title + ' haladása'} value={item.progress ?? 0} max={item.target} />
            <span>{item.progress}/{item.target}</span></div>}
          {item.at !== null && <small className="muted">Megszerezve {date.format(item.at * 1000)}</small>}
        </div>
        <div className="club-award">
          {item.bonus > 0 && <Amount value={item.bonus} size={16} />}
          {item.claimable && <button className="button primary small" disabled={Boolean(busy)} onClick={() => claim(item)}>{busy === item.code ? 'Mentés…' : 'Átveszem'}</button>}
          {!item.claimable && item.code.startsWith('shop_') && item.at === null && <Link to="/bolt" className="button ghost small">Bolt</Link>}
        </div>
      </article>
    )
  }
}
