import { Link } from '../lib/router'
import { useSession } from '../lib/session-context'
import { Amount } from '../components/Dime'
import '../styles/casino.css'

export default function Casino() {
  const { user } = useSession()
  return (
    <div>
      <header className="page-head">
        <div>
          <span className="eyebrow">Shape Volley Kaszinó</span>
          <h1>Kaszinó</h1>
          <p>Valódi kaszinószabályok, valódi esélyek, minden eredményt a szerver sorsol kriptográfiai véletlenszám-generátorral. Csak virtuális Dime-mal.</p>
        </div>
        {user && <div className="lobby-balance"><small>Egyenleged</small><Amount value={user.coins} size={22} /></div>}
      </header>
      <div className="lobby">
        <Link to="/kaszino/rulett" className="lobby-card roulette-card">
          <div className="lobby-visual"><MiniWheel /></div>
          <div className="lobby-copy">
            <span className="pill gold">Európai · 1 nullás</span>
            <h2>Rulett</h2>
            <p>37 zseb, 0–36. Tegyél egy számra (35:1), splitre, sorra, sarokra, tucatra vagy pirosra/feketére.</p>
            <dl><div><dt>Ház előnye</dt><dd>2,70%</dd></div><div><dt>Max. tét</dt><dd>20 000 ◆</dd></div><div><dt>Legnagyobb szorzó</dt><dd>35:1</dd></div></dl>
            <span className="button primary">Leülök az asztalhoz</span>
          </div>
        </Link>
        <Link to="/kaszino/blackjack" className="lobby-card blackjack-card">
          <div className="lobby-visual"><MiniCards /></div>
          <div className="lobby-copy">
            <span className="pill teal">6 pakli · S17 · 3:2</span>
            <h2>Blackjack</h2>
            <p>Válassz közös asztalt a barátaiddal, vagy játssz egyedül az osztó ellen.</p>
            <dl><div><dt>Ház előnye</dt><dd>≈ 0,35%*</dd></div><div><dt>Tét</dt><dd>2 – 10 000 ◆</dd></div><div><dt>Blackjack</dt><dd>3:2</dd></div></dl>
            <span className="button teal">Asztalok megnyitása</span>
          </div>
        </Link>
        <Link to="/kaszino/mines" className="lobby-card blackjack-card">
          <div className="lobby-visual casino-symbol" aria-hidden="true"><span>◆</span><span>✹</span><span>◆</span></div>
          <div className="lobby-copy">
            <span className="pill teal">25 mező · 1–12 akna</span>
            <h2>Mines</h2>
            <p>Minden biztonságos mező után nőhet a kifizetés. Te döntöd el, mikor veszed fel a Dime-ot.</p>
            <span className="button teal">Tábla megnyitása</span>
          </div>
        </Link>
        <Link to="/kaszino/slot" className="lobby-card roulette-card">
          <div className="lobby-visual casino-symbol" aria-hidden="true"><span>🏐</span><span>🏐</span><span>🏐</span></div>
          <div className="lobby-copy">
            <span className="pill gold">Három tárcsa · Hat labda</span>
            <h2>Labdás slot</h2>
            <p>A három röplabda 300-szoros tétet fizet. Az összes esély és kifizetés megtalálható a játéknál.</p>
            <span className="button primary">Megnézem a tárcsákat</span>
          </div>
        </Link>
      </div>
      <p className="fineprint lobby-note">* Tökéletes alapstratégiával; 12 millió szimulált leosztás alapján a Shape Volley saját blackjack-motorján. A Dime virtuális pénz, valódira nem váltható. Ha a valóságban szerencsejátékoznál: a ház hosszú távon mindig nyer.</p>
    </div>
  )
}

function MiniWheel() {
  const order = [0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26]
  const red = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36])
  return (
    <svg viewBox="-100 -100 200 200" className="mini-wheel" aria-hidden="true">
      {order.map((n, i) => {
        const a0 = (i / 37) * Math.PI * 2, a1 = ((i + 1) / 37) * Math.PI * 2
        const p = (a: number, r: number) => `${Math.sin(a) * r} ${-Math.cos(a) * r}`
        return <path key={n} d={`M${p(a0, 92)} A92 92 0 0 1 ${p(a1, 92)} L${p(a1, 58)} A58 58 0 0 0 ${p(a0, 58)}Z`} fill={n === 0 ? '#0f9d58' : red.has(n) ? '#c81e1e' : '#111827'} stroke="#d4af37" strokeWidth=".6" />
      })}
      <circle r="58" fill="#5b3a1a" /><circle r="40" fill="#3d2612" stroke="#d4af37" strokeWidth="2" /><circle r="8" fill="#d4af37" />
    </svg>
  )
}

function MiniCards() {
  return (
    <div className="mini-cards" aria-hidden="true">
      <div className="mc"><b>A</b><span>♠</span></div>
      <div className="mc red"><b>K</b><span>♥</span></div>
    </div>
  )
}
