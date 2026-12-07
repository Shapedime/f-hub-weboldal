import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { Avatar } from '../components/Avatar'
import { Icon } from '../components/Icons'
import { api, type ChatMessage, type PublicUser } from '../lib/api'
import { clock } from '../lib/format'
import { Link } from '../lib/router'
import { useSession } from '../lib/session-context'
import '../styles/chat.css'

const EMOJI = ['😀', '😂', '😎', '🔥', '💎', '🎉', '👍', '❤️', '😭', '🤯', '🎡', '🃏', '🐍', '🏐', '💰', '🍀']

function dayLabel(unix: number) {
  const d = new Date(unix * 1000)
  const today = new Date()
  const y = new Date(); y.setDate(today.getDate() - 1)
  if (d.toDateString() === today.toDateString()) return 'Ma'
  if (d.toDateString() === y.toDateString()) return 'Tegnap'
  return d.toLocaleDateString('hu-HU', { month: 'long', day: 'numeric', weekday: 'long' })
}

function Body({ text, me }: { text: string; me: string }) {
  const parts = text.split(/(@[\p{L}\p{N}_.-]{3,20})/u)
  return <>{parts.map((p, i) => (p.startsWith('@')
    ? <Link key={i} to={'/profil/' + encodeURIComponent(p.slice(1))} className={'mention' + (p.slice(1).toLowerCase() === me.toLowerCase() ? ' me' : '')}>{p}</Link>
    : <Fragment key={i}>{p}</Fragment>))}</>
}

export default function Chat() {
  const { user, messages, online, addMessage, loadOlder, toast, sync } = useSession()
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  const [emoji, setEmoji] = useState(false)
  const [members, setMembers] = useState<PublicUser[]>([])
  const [more, setMore] = useState(true)
  const list = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLTextAreaElement>(null)
  const stick = useRef(true)

  useEffect(() => { api<{ users: PublicUser[] }>('economy.users').then(r => setMembers(r.users)).catch(() => {}) }, [])
  useLayoutEffect(() => {
    const el = list.current
    if (el && stick.current) el.scrollTop = el.scrollHeight
  }, [messages])

  const onScroll = () => {
    const el = list.current
    if (el) stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80
  }

  const mention = useMemo(() => {
    const m = text.match(/@([\p{L}\p{N}_.-]*)$/u)
    if (!m) return []
    const q = m[1].toLowerCase()
    return members.filter(u => u.id !== user?.id && u.username.toLowerCase().startsWith(q)).slice(0, 5)
  }, [text, members, user?.id])

  const complete = (u: PublicUser) => {
    setText(t => t.replace(/@([\p{L}\p{N}_.-]*)$/u, '@' + u.username + ' '))
    input.current?.focus()
  }

  const send = async () => {
    const body = text.trim()
    if (!body || sending) return
    setSending(true)
    try {
      const r = await api<{ message: ChatMessage }>('chat.send', { body })
      stick.current = true
      addMessage(r.message)
      setText('')
      sync()
    } catch (e) { toast('error', (e as Error).message) } finally {
      setSending(false)
      input.current?.focus()
    }
  }

  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Tab' && mention.length) { e.preventDefault(); complete(mention[0]); return }
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send() }
  }

  const remove = async (id: number) => {
    try { await api('chat.delete', { id }); sync() } catch (e) { toast('error', (e as Error).message) }
  }

  const older = async () => {
    const el = list.current
    const before = el?.scrollHeight ?? 0
    stick.current = false
    const got = await loadOlder()
    setMore(got)
    requestAnimationFrame(() => { if (el) el.scrollTop = el.scrollHeight - before })
  }

  const muted = user?.muted

  return (
    <div className="chat-page">
      <section className="chat-main card">
        <header className="chat-head">
          <div>
            <h1># közösség</h1>
            <p className="muted">A Shape Volley közös csoportchatje · {online.length} online</p>
          </div>
        </header>
        <div className="messages" ref={list} onScroll={onScroll}>
          {more && messages.length >= 50 && <button className="button ghost small older" onClick={older}>Korábbi üzenetek</button>}
          {messages.map((m, i) => {
            const prev = messages[i - 1]
            const newDay = !prev || new Date(prev.at * 1000).toDateString() !== new Date(m.at * 1000).toDateString()
            const grouped = !newDay && prev && prev.kind === 'user' && m.kind === 'user' && prev.user?.id === m.user?.id && m.at - prev.at < 300
            const mine = m.user?.id === user?.id
            return (
              <Fragment key={m.id}>
                {newDay && <div className="day"><span>{dayLabel(m.at)}</span></div>}
                {m.kind === 'system' ? (
                  <div className="msg system"><span>{m.body}</span><small>{clock(m.at)}</small></div>
                ) : (
                  <div className={'msg' + (mine ? ' mine' : '') + (grouped ? ' grouped' : '') + (m.deleted ? ' deleted' : '')}>
                    {!grouped ? <Link to={'/profil/' + encodeURIComponent(m.user?.username ?? '')} className="msg-avatar"><Avatar user={m.user} size={36} /></Link> : <span className="msg-avatar" />}
                    <div className="bubble-wrap">
                      {!grouped && (
                        <div className="msg-meta">
                          <b style={{ color: m.user?.accent }}>{m.user?.displayName}</b>
                          {m.user?.role === 'admin' && <span className="pill gold">admin</span>}
                          <small>{clock(m.at)}</small>
                        </div>
                      )}
                      <div className="bubble">
                        {m.deleted ? <i>Ez az üzenet törölve lett.</i> : <Body text={m.body} me={user?.username ?? ''} />}
                        {!m.deleted && (mine || user?.role === 'admin') && (
                          <button className="msg-delete" onClick={() => remove(m.id)} aria-label="Üzenet törlése" title="Törlés"><Icon name="trash" size={14} /></button>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </Fragment>
            )
          })}
        </div>
        <footer className="composer">
          {mention.length > 0 && (
            <div className="mention-list">
              {mention.map(u => <button key={u.id} onClick={() => complete(u)}><Avatar user={u} size={22} /> {u.displayName} <small>@{u.username}</small></button>)}
            </div>
          )}
          {emoji && (
            <div className="emoji-list">
              {EMOJI.map(e => <button key={e} onClick={() => { setText(t => t + e); input.current?.focus() }}>{e}</button>)}
            </div>
          )}
          {muted ? (
            <p className="muted center">🔇 Le vagy némítva {new Date(user!.mutedUntil * 1000).toLocaleTimeString('hu-HU', { hour: '2-digit', minute: '2-digit' })}-ig.</p>
          ) : (
            <div className="composer-row">
              <button className="icon-button" onClick={() => setEmoji(v => !v)} aria-label="Emojik">😊</button>
              <textarea ref={input} value={text} onChange={e => setText(e.target.value)} onKeyDown={onKey} rows={1} maxLength={500}
                placeholder="Írj üzenetet… (@név megemlít valakit)" aria-label="Üzenet" />
              <button className="button primary" onClick={send} disabled={!text.trim() || sending} aria-label="Küldés"><Icon name="send" size={18} /></button>
            </div>
          )}
        </footer>
      </section>
      <aside className="card chat-members">
        <h2>Online <span className="pill teal">{online.length}</span></h2>
        <ul>
          {online.map(u => (
            <li key={u.id}><Link to={'/profil/' + encodeURIComponent(u.username)}><Avatar user={u} size={32} /><span>{u.displayName}{u.role === 'admin' && ' 👑'}</span></Link></li>
          ))}
        </ul>
        <h2>Tagok <span className="pill">{members.length}</span></h2>
        <ul className="offline">
          {members.filter(m => !online.some(o => o.id === m.id)).slice(0, 40).map(u => (
            <li key={u.id}><Link to={'/profil/' + encodeURIComponent(u.username)}><Avatar user={u} size={28} /><span>{u.displayName}</span></Link></li>
          ))}
        </ul>
      </aside>
    </div>
  )
}
