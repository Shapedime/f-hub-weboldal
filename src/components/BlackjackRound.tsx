import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { dime, signed } from '../lib/format'
import { DimeIcon } from './Dime'
import { Icon } from './Icons'
import { PlayingCard } from './PlayingCard'
import { Modal } from './Modal'
import '../styles/blackjack-round.css'

export type BlackjackAction = 'hit' | 'stand' | 'double' | 'split' | 'surrender' | 'insure' | 'decline'

const ACTIONS: Record<BlackjackAction, string> = {
  hit: 'Lapot kérek', stand: 'Megállok', double: 'Duplázás', split: 'Splitelés', surrender: 'Feladás',
  insure: 'Kérek biztosítást', decline: 'Nem kérek biztosítást',
}

interface Clock {
  ends: number
  duration: number
}

function useRemaining(ends: number) {
  const [now, setNow] = useState(() => performance.now())
  useEffect(() => {
    if (!ends) return
    let timer: ReturnType<typeof setTimeout>
    const update = () => {
      const current = performance.now()
      setNow(current)
      if (current < ends) timer = setTimeout(update, Math.min(100, ends - current))
    }
    timer = setTimeout(update, 0)
    return () => clearTimeout(timer)
  }, [ends])
  return Math.max(0, ends - now)
}

function ClockDisplay({ remaining, duration, label }: { remaining: number; duration: number; label: string }) {
  const seconds = Math.ceil(remaining / 1000)
  return (
    <div className={'bj-clock' + (seconds <= 3 ? ' urgent' : '')}>
      <strong role="timer" aria-label={label + ' ' + seconds + ' másodperc'}>{seconds}<small> mp</small></strong>
      <progress aria-label={label} max={duration} value={Math.min(remaining, duration)} />
    </div>
  )
}

export function BlackjackClock({ clock, label }: { clock: Clock; label: string }) {
  const remaining = useRemaining(clock.ends)
  return <ClockDisplay remaining={remaining} duration={clock.duration} label={label} />
}

interface DecisionBarProps {
  title: string
  detail?: string
  clock?: Clock
  cards?: number[]
  moves: { action: BlackjackAction; cost: number; disabled?: boolean }[]
  busy?: boolean
  advice?: BlackjackAction | null
  onMove: (action: BlackjackAction) => void
}

export function BlackjackDecisionBar({ title, detail, clock, cards, moves, busy, advice, onMove }: DecisionBarProps) {
  const remaining = useRemaining(clock?.ends ?? 0)
  const expired = Boolean(clock && remaining === 0)
  return createPortal(
    <section className={'bj-dock' + (moves.length ? ' decision' : '')} aria-label="Blackjack döntéssáv">
      <div className="bj-dock-inner">
        <div className="bj-dock-head">
          <div className="bj-dock-status" role="status">
            <strong><Icon name={moves.length ? 'play' : 'user'} size={17} />{title}</strong>
            <div className="bj-dock-context">
              {detail && <span>{detail}</span>}
              {!!cards?.length && <span className="bj-dock-hand" aria-label="Kezed lapjai">
                {cards.slice(0, 5).map((card, i) => <PlayingCard key={i + ':' + card} card={card} compact />)}
                {cards.length > 5 && <small>+{cards.length - 5}</small>}
              </span>}
            </div>
          </div>
          {clock && <ClockDisplay remaining={remaining} duration={clock.duration} label="Hátralévő döntési idő" />}
        </div>
        {moves.length > 0 && (
          <div className="bj-dock-moves" role="group" aria-label="Lehetséges lépések">
            {moves.map(({ action, cost, disabled }) => (
              <button key={action} type="button" className={'button action-' + action + (advice === action ? ' advised' : '')}
                disabled={busy || expired || disabled} onClick={() => onMove(action)}>
                {ACTIONS[action]}{cost > 0 && <small><DimeIcon size={13} /> {dime(cost)}</small>}
              </button>
            ))}
          </div>
        )}
      </div>
    </section>,
    document.getElementById('game-controls') ?? document.body,
  )
}

export function BlackjackStake({ value, label = 'Rögzített tét' }: { value: number; label?: string }) {
  return (
    <div className="bj-staked">
      <div className="bj-chip-stack" aria-hidden="true"><span /><span /><span><DimeIcon size={20} /></span></div>
      <b>{dime(value)} ◆</b><small>{label}</small>
    </div>
  )
}

export function BlackjackPayout({ wagered, returned, balance, autoOpen, onNext }: {
  wagered: number; returned: number; balance: number; autoOpen: boolean; onNext?: () => void
}) {
  const [open, setOpen] = useState(autoOpen)
  const net = returned - wagered
  const tone = net > 0 ? 'won' : net === 0 ? 'even' : 'lost'
  const headline = returned > 0 ? 'Kifizetve' : 'Kör lezárva'
  const title = net > 0 ? 'Nyereség' : net < 0 ? 'Veszteség' : 'Döntetlen'
  const summary = (
    <>
      <div className="bj-result-mark" aria-hidden="true">
        {returned > 0 ? <DimeIcon size={58} /> : <Icon name="check" size={40} />}
      </div>
      <div className="bj-result-main">
        <h2>{headline}</h2>
        <p><strong>{dime(returned)}</strong> Dime</p>
        {net === 0 && <span>Visszakaptad a téted.</span>}
      </div>
      <dl>
        <div><dt>Összes tét</dt><dd>{dime(wagered)} ◆</dd></div>
        <div><dt>Nettó eredmény</dt><dd>{signed(net)} ◆</dd></div>
        <div><dt>Egyenleg</dt><dd>{dime(balance)} ◆</dd></div>
      </dl>
    </>
  )
  const next = () => {
    setOpen(false)
    if (onNext) requestAnimationFrame(onNext)
  }
  return (
    <>
      <section className={'bj-result ' + tone} aria-label="Kör elszámolása">
        {summary}
        <button type="button" className="button" onClick={() => setOpen(true)}>Eredmény megnyitása</button>
      </section>
      {open && <Modal title={title} onClose={() => setOpen(false)} table>
        <div className={'bj-result popup ' + tone}>{summary}</div>
        <div className="bj-result-buttons">
          <button type="button" className="button" onClick={() => setOpen(false)}>Vissza az asztalhoz</button>
          {onNext && <button type="button" className="button primary" onClick={next}>Következő tét</button>}
        </div>
      </Modal>}
    </>
  )
}
