import { useEffect, useRef, useState } from 'react'
import type { Equipment, ShopItemId } from '../lib/shop'
import { Icon } from './Icons'
import { ShopArt } from './ShopArt'

const SAYINGS = [
  'Szia! Mogyoró vagyok. Én figyelem a partot. 🏐',
  'Leteszteltem a banánt. Működik.',
  'A trükk a nyitásnál? A labdát nézd. Én rontottam már el fordítva.',
  'A Python feladatoknál én a tabulátort keresem. És egy banánt.',
  'Ha jön egy jó labda, szólj. Ha egy banán, még gyorsabban.',
  'Mai küldetés. Találni egy árnyékos helyet a parton.',
]
const OBJECT_NAMES: Partial<Record<ShopItemId, string>> = {
  'volley-ball': 'Röplabda megpattintása',
  'star-lamp': 'Csillaglámpás kapcsolása',
  'beach-trophy': 'Serleg megcsillantása',
}

function Companion() {
  const [line, setLine] = useState('')
  const [quiet, setQuiet] = useState(() => localStorage.getItem('sv-mogyoro-quiet') === '1')
  const index = useRef(0)
  const speechTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const speak = () => {
    setLine(SAYINGS[index.current])
    index.current = (index.current + 1) % SAYINGS.length
    clearTimeout(speechTimer.current)
    speechTimer.current = setTimeout(() => setLine(''), 6500)
  }
  useEffect(() => {
    if (quiet) return
    const sayWhenVisible = () => {
      if (!document.hidden && document.querySelector('.corner-companion')?.getClientRects().length) speak()
    }
    const initial = setTimeout(sayWhenVisible, 10000)
    const periodic = setInterval(sayWhenVisible, 54000)
    return () => { clearTimeout(initial); clearInterval(periodic) }
  }, [quiet])
  useEffect(() => () => clearTimeout(speechTimer.current), [])
  return (
    <div className="corner-companion">
      {line && <div className="corner-speech" role="status"><b>Mogyoró</b><span>{line}</span></div>}
      <button type="button" className={'corner-mascot' + (line ? ' talking' : '')} onClick={speak}
        aria-label="Beszélgetés Mogyoróval" title="Beszélgetés Mogyoróval">
        <ShopArt item="mogyoro" />
      </button>
      <button type="button" className="corner-quiet" aria-label="Mogyoró időnként szólaljon meg" aria-pressed={!quiet}
        title={quiet ? 'Automatikus beszéd bekapcsolása' : 'Automatikus beszéd szüneteltetése'}
        onClick={() => {
          localStorage.setItem('sv-mogyoro-quiet', quiet ? '0' : '1')
          if (!quiet) { clearTimeout(speechTimer.current); setLine('') }
          setQuiet(!quiet)
        }}><Icon name="chat" size={15} /></button>
    </div>
  )
}

function ObjectToy({ item }: { item: ShopItemId }) {
  const [on, setOn] = useState(false)
  const [animation, animate] = useState(0)
  return (
    <button type="button" className={'corner-object ' + item + (on ? ' on' : '')}
      aria-pressed={item === 'star-lamp' ? on : undefined}
      aria-label={OBJECT_NAMES[item]} title={OBJECT_NAMES[item]}
      onClick={() => { if (item === 'star-lamp') setOn(!on); else animate(n => n + 1) }}>
      <span className={animation ? 'toy-in-motion' : undefined} key={animation}><ShopArt item={item} /></span>
    </button>
  )
}

export function CornerCollection({ equipment }: { equipment: Equipment }) {
  if (!equipment.companion && !equipment.object) return null
  return (
    <aside className="corner-collection" aria-label="Kihelyezett tárgyak">
      {equipment.companion === 'mogyoro' && <Companion />}
      {equipment.object && <ObjectToy key={equipment.object} item={equipment.object} />}
    </aside>
  )
}
