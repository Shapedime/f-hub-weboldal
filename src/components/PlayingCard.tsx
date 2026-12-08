const SUITS = ['♠', '♥', '♦', '♣']
const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K']

export function PlayingCard({ card, delay = 0, compact = false }: { card: number | null; delay?: number; compact?: boolean }) {
  const timing = { animationDelay: delay + 'ms' }
  if (card === null) return <div className="pcard back" style={timing} role="img" aria-label="Lefordított lap"><span /></div>
  const suit = Math.floor(card / 13), rank = RANKS[card % 13]
  const red = suit === 1 || suit === 2
  const face = card % 13 >= 10
  if (compact) return <span className={'pcard-compact' + (red ? ' red' : '')} role="img" aria-label={rank + SUITS[suit]}>
    {rank}{SUITS[suit]}
  </span>
  return (
    <div className={'pcard' + (red ? ' red' : '') + (face ? ' face' : '')} style={timing} role="img" aria-label={rank + SUITS[suit]}>
      <span className="corner tl"><b>{rank}</b>{SUITS[suit]}</span>
      <span className="pip">{face ? <><i>{rank}</i><em>{SUITS[suit]}</em></> : SUITS[suit]}</span>
      <span className="corner br"><b>{rank}</b>{SUITS[suit]}</span>
    </div>
  )
}
