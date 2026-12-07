import { BallSlots } from '../components/BallSlots'
import { Link } from '../lib/router'

export default function Slots() {
  return (
    <div className="slots-page">
      <header className="page-head compact">
        <div><Link to="/kaszino" className="back-link">← Kaszinó</Link><h1>Labdás slot</h1>
          <p>Három tárcsa, hatféle labda. A három röplabda a főnyeremény.</p></div>
      </header>
      <BallSlots />
    </div>
  )
}
