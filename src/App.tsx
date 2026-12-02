import './App.css'

const games = [{
  id: 'beach-volley',
  name: 'Beach Volley',
  image: 'beach-volley-cover.png',
  description: 'Strandröplabda ötfejezetes sztorival, szabad gyakorlással és privát online meccsekkel.',
}]

export default function App() {
  const base = import.meta.env.BASE_URL
  return (
    <div className="hub">
      <header>
        <a className="wordmark" href={base} aria-label="f-hub kezdőlap">f<span>-</span>hub</a>
        <a className="index-link" href="#jatekok">Játékok</a>
      </header>
      <main id="jatekok">
        <h1>Játékok</h1>
        <ul className="catalog">
          {games.map(game => (
            <li key={game.id}>
              <a className="game-card" href={base + game.id + '/'}>
                <img src={base + game.image} alt="" width="1280" height="720" />
                <div className="game-detail">
                  <h2>{game.name}</h2>
                  <p>{game.description}</p>
                  <span className="play">Játék indítása <span aria-hidden="true">→</span></span>
                </div>
              </a>
            </li>
          ))}
        </ul>
      </main>
    </div>
  )
}
