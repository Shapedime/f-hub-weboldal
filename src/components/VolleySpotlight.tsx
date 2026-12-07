import { games } from '../data/games'
import { asset } from '../lib/api'
import { dime } from '../lib/format'
import { Link } from '../lib/router'
import { useSession } from '../lib/session-context'
import { GameArt } from './GameArt'
import { Icon } from './Icons'
import '../styles/volley.css'

export function VolleySpotlight() {
  const [game] = games
  const { config, user } = useSession()
  const rewards = config?.volley
  const total = rewards?.chapters.reduce((sum, reward) => sum + reward, 0)

  return (
    <section className="volley-spotlight" aria-labelledby="volley-title">
      <GameArt art={game.art} />
      <div className="volley-content">
        <span className="eyebrow">A legtöbb Dime itt vár</span>
        <h1 id="volley-title">Beach Volley</h1>
        <p>Játszd végig az ötfejezetes sztorit, vagy hívj ki valakit egy online meccsre.</p>
        {rewards && (
          <dl className="volley-totals">
            <div><dt>Teljes sztori</dt><dd>{dime(total ?? 0)} ◆</dd></div>
            <div><dt>Online győzelem</dt><dd>+{dime(rewards.onlineWin)} ◆</dd></div>
          </dl>
        )}
        <div className="row">
          <a className="button primary large" href={asset(game.href)}><Icon name="play" size={18} /> Játék indítása</a>
          {user ? <Link to="/ranglista" className="button large">Online ranglista</Link> :
            <Link to="/belepes" className="button large">Belépés a jutalmakhoz</Link>}
        </div>
      </div>
      {rewards && (
        <div className="volley-breakdown">
          <h2>Sztorijutalmak</h2>
          <ol>
            {rewards.chapters.map((reward, i) => <li key={reward}><span>{i + 1}. fejezet</span><strong>+{dime(reward)} ◆</strong></li>)}
          </ol>
          <p>Fejezetenként egyszer. Online mindkét csapatba kell bejelentkezett játékos, a napi keret {dime(rewards.onlineDaily)} ◆.</p>
        </div>
      )}
    </section>
  )
}
