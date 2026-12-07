const number = new Intl.NumberFormat('hu-HU')

export function dime(n: number) {
  return number.format(n)
}

export function signed(n: number) {
  return (n > 0 ? '+' : '') + number.format(n)
}

export function timeAgo(unix: number) {
  const s = Math.max(0, Math.floor(Date.now() / 1000 - unix))
  if (s < 45) return 'épp most'
  if (s < 3600) return `${Math.round(s / 60)} perce`
  if (s < 86400) return `${Math.round(s / 3600)} órája`
  if (s < 86400 * 7) return `${Math.round(s / 86400)} napja`
  return new Date(unix * 1000).toLocaleDateString('hu-HU')
}

export function clock(unix: number) {
  return new Date(unix * 1000).toLocaleTimeString('hu-HU', { hour: '2-digit', minute: '2-digit' })
}
