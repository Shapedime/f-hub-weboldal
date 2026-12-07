import { asset } from '../lib/api'

/** Cover art: the Beach Volley image, or a drawn poster for the arcade games. */
export function GameArt({ art }: { art: string }) {
  if (art.endsWith('.png')) return <img className="game-art" src={asset(art)} alt="" loading="lazy" width="1280" height="720" />
  return (
    <svg className={'game-art art-' + art} viewBox="0 0 320 180" aria-hidden="true" preserveAspectRatio="xMidYMid slice">
      <defs>
        <radialGradient id={`g-${art}`} cx="50%" cy="40%" r="75%">
          <stop offset="0" stopColor={art === 'reflex' ? '#3b1a6e' : art === 'drop' ? '#0d3b45' : '#3d1838'} />
          <stop offset="1" stopColor="#070a13" />
        </radialGradient>
      </defs>
      <rect width="320" height="180" fill={`url(#g-${art})`} />
      {art === 'reflex' && (
        <g>
          {[[70, 60, 22], [230, 110, 30], [160, 80, 40], [260, 45, 14], [90, 135, 18]].map(([x, y, r], i) => (
            <g key={i} className="pulse" style={{ animationDelay: `${i * 0.35}s` }}>
              <circle cx={x} cy={y} r={r} fill="none" stroke="#f472b6" strokeWidth="3" />
              <circle cx={x} cy={y} r={r * 0.45} fill="#f472b6" />
            </g>
          ))}
        </g>
      )}
      {art === 'drop' && (
        <g>
          {[[40, 20, 60], [150, 60, 50], [240, 10, 70], [90, 110, 40]].map(([x, y, w], i) => (
            <rect key={i} className="fall" style={{ animationDelay: `${i * 0.5}s` }} x={x} y={y} width={w} height="16" rx="5" fill="#2dd4bf" opacity=".85" />
          ))}
          {[[200, 100], [60, 70], [280, 130]].map(([x, y], i) => (
            <path key={i} className="fall" style={{ animationDelay: `${i * 0.7 + 0.2}s` }} transform={`translate(${x} ${y})`} d="M0-10 9-3 6 9H-6L-9-3Z" fill="#f6cc78" />
          ))}
          <rect x="140" y="152" width="44" height="12" rx="6" fill="#f6cc78" />
        </g>
      )}
      {art === 'memory' && (
        <g>
          {Array.from({ length: 8 }, (_, i) => {
            const x = 52 + (i % 4) * 58, y = 30 + Math.floor(i / 4) * 66
            const open = i === 1 || i === 6
            return (
              <g key={i} className="flip" style={{ animationDelay: `${i * 0.25}s` }}>
                <rect x={x} y={y} width="44" height="56" rx="8" fill={open ? '#fdf2f8' : '#f472b6'} opacity={open ? 1 : 0.8} />
                {open && <path transform={`translate(${x + 22} ${y + 28})`} d="M0-12 12 8H-12Z" fill="#8b5cf6" />}
              </g>
            )
          })}
        </g>
      )}
    </svg>
  )
}
