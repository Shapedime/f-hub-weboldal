import { DimeIcon } from './Dime'
import { Icon } from './Icons'
import { Modal } from './Modal'
import { Link } from '../lib/router'
import '../styles/welcome.css'

const LINKS = [
  { route: '/jatekok', icon: 'games', title: 'Játssz és szerezz Dime-ot',
    text: 'Teljesíts Beach Volley-fejezeteket, nyerj online meccset, vagy próbáld ki az arcade játékokat.' },
  { route: '/kodolas', icon: 'code', title: 'Kódolj jutalomért',
    text: 'Oldj meg Python-feladatokat a kezdőtől a profi szintig.' },
  { route: '/kaszino', icon: 'casino', title: 'Tegyél tétet a kaszinóban',
    text: 'Próbáld ki a blackjack, a rulett, a Mines és a slot játékait a Dime-jaiddal.' },
  { route: '/bolt', icon: 'shop', title: 'Válassz virtuális tárgyat',
    text: 'Gyűjts tárgyakat a Dime-boltban, vagy lepd meg velük a barátaidat.' },
]

export function Welcome({ name, onClose }: { name: string; onClose: () => void }) {
  return (
    <Modal title="Üdv a Shape Volley-ban!" onClose={onClose}>
      <div className="welcome">
        <p>Szia, <b>{name}</b>! A <DimeIcon /> <b>Dime</b> a Shape Volley virtuális zsetonja.</p>
        <div className="welcome-links">
          {LINKS.map(link => (
            <Link to={link.route} key={link.route} onClick={onClose}>
              <span className="welcome-icon"><Icon name={link.icon} size={22} /></span>
              <span><b>{link.title}</b><small>{link.text}</small></span>
              <span aria-hidden="true">→</span>
            </Link>
          ))}
        </div>
        <p className="muted welcome-note">A Dime valós pénzre nem váltható.</p>
        <button type="button" className="button primary" onClick={onClose}>Értem</button>
      </div>
    </Modal>
  )
}
