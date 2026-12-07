// End-to-end check of the ShapeVerse API.
// Usage: node scripts/api-smoke.mjs http://127.0.0.1:8000 [adminPassword]
import assert from 'node:assert/strict'

const base = (process.argv[2] || 'http://127.0.0.1:8000').replace(/\/$/, '')
const adminPassword = process.argv[3] || process.env.SV_ADMIN_PASSWORD || ''

function client() {
  let cookie = ''
  return async function call(action, body = {}, { expect = 200 } = {}) {
    const res = await fetch(`${base}/api/index.php?a=${action}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-SV': '1', ...(cookie ? { Cookie: cookie } : {}) },
      body: JSON.stringify(body),
    })
    const set = res.headers.get('set-cookie')
    if (set) cookie = set.split(';')[0].endsWith('=') ? '' : set.split(';')[0]
    const data = await res.json()
    assert.equal(res.status, expect, `${action}: ${res.status} ${JSON.stringify(data)}`)
    return data
  }
}

const health = await (await fetch(`${base}/api/index.php?a=health`)).json()
console.log('health', health)
assert.ok(health.ok)

const forged = await fetch(`${base}/api/index.php?a=auth.me`, { method: 'POST', body: '{}', headers: { 'Content-Type': 'text/plain' } })
assert.equal(forged.status, 415, 'requests without the API header are refused')

const alice = client()
const bob = client()
const tag = Date.now().toString(36).slice(-6)
await alice('auth.me').then(r => assert.equal(r.user, null))
await alice('roulette.spin', { bets: [] }, { expect: 401 })
const reg = await alice('auth.register', { email: `alice${tag}@example.com`, username: `alice${tag}`, password: 'jelszo1234' })
assert.equal(reg.user.coins, 1000)
await bob('auth.register', { email: `bob${tag}@example.com`, username: `bob${tag}`, password: 'jelszo1234' })
await alice('auth.register', { email: `alice${tag}@example.com`, username: `other${tag}`, password: 'jelszo1234' }, { expect: 409 })
await client()('auth.login', { login: `alice${tag}`, password: 'rossz-jelszo' }, { expect: 401 })

const daily = await alice('economy.daily')
assert.equal(daily.amount, 200)
await alice('economy.daily', {}, { expect: 409 })

// Roulette: invalid bets are refused, valid ones settle exactly.
await alice('roulette.spin', { bets: [{ kind: 'split', n: [1, 5], amount: 10 }] }, { expect: 400 })
await alice('roulette.spin', { bets: [{ kind: 'red', amount: 999999 }] }, { expect: 400 })
let balance = (await alice('auth.me')).user.coins
for (let i = 0; i < 20; i++) {
  const spin = await alice('roulette.spin', { bets: [{ kind: 'red', amount: 10 }, { kind: 'straight', n: [17], amount: 5 }, { kind: 'corner', n: [1, 2, 4, 5], amount: 4 }] })
  const red = [1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36].includes(spin.number)
  const expected = (red ? 20 : 0) + (spin.number === 17 ? 180 : 0) + ([1, 2, 4, 5].includes(spin.number) ? 36 : 0)
  assert.equal(spin.returned, expected, `roulette payout for ${spin.number}`)
  // The first single-number hit also pays the 200 Dime "Telitalálat" achievement bonus.
  assert.ok([0, 200].includes(spin.balance - (balance - 19 + expected)), 'roulette balance')
  balance = spin.balance
}
const stats = await alice('roulette.stats')
assert.equal(stats.mine.spins, 20)

// Blackjack: play hands with simple choices until each round ends; the ledger must match.
for (let round = 0; round < 25; round++) {
  const start = (await alice('auth.me')).user.coins
  let { game } = await alice('blackjack.deal', { bet: 20 })
  if (game.phase !== 'done') assert.equal(game.dealer[1], null, 'hole card stays hidden')
  let extra = 0
  while (game.phase !== 'done') {
    const options = game.options
    const hand = game.hands[game.active]
    let action = 'stand'
    if (game.phase === 'insurance') action = round % 2 ? 'insure' : 'decline'
    else if (options.includes('split') && round % 3 === 0) action = 'split'
    else if (options.includes('double') && hand.total >= 9 && hand.total <= 11) action = 'double'
    else if (hand.total < 12) action = 'hit'
    if (action === 'split' || action === 'double') extra += hand.bet
    if (action === 'insure') extra += 10
    game = (await alice('blackjack.act', { action })).game
  }
  const end = (await alice('auth.me')).user.coins
  // The first natural blackjack also pays the 100 Dime achievement bonus.
  assert.ok([0, 100].includes(end - (start - 20 - extra + game.returned)), 'blackjack ledger matches')
  assert.ok(game.dealer.every(card => card !== null))
}
await alice('blackjack.act', { action: 'hit' }, { expect: 409 })

// Code challenges reward once.
const solved = await alice('code.solve', { challenge: 'b01', code: 'print("Hello, World!")' })
assert.equal(solved.reward, 50)
assert.equal((await alice('code.solve', { challenge: 'b01', code: 'print("Hello, World!")' })).reward, 0)
await alice('code.solve', { challenge: 'zzz', code: 'x' }, { expect: 404 })

// Arcade runs that end too fast are refused.
const run = await alice('arcade.start', { game: 'reflex' })
await alice('arcade.finish', { token: run.token, score: 50 }, { expect: 400 })

// Chat, mentions and notifications.
await alice('chat.send', { body: `Szia @bob${tag}!` })
const sync = await bob('sync', {})
assert.ok(sync.messages.some(m => m.body === `Szia @bob${tag}!`))
assert.ok(sync.notifications.some(n => n.kind === 'mention'))
assert.ok(sync.online.length >= 2)

// Transfers, profile and avatar.
const before = (await bob('auth.me')).user.coins
await alice('profile.transfer', { to: `bob${tag}`, amount: 25, note: 'teszt' })
assert.equal((await bob('auth.me')).user.coins, before + 25)
await alice('profile.update', { displayName: 'Alice ✨', bio: 'Szia!', accent: '#22ccaa' })
const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='
const withAvatar = await alice('profile.avatar', { image: png })
assert.ok(withAvatar.user.avatar)
const avatar = await fetch(`${base}/${withAvatar.user.avatar}`)
assert.equal(avatar.headers.get('content-type'), 'image/png')
await alice('profile.avatar', { image: 'data:image/png;base64,AAAA' }, { expect: 400 })
const profile = await bob('profile.get', { username: `alice${tag}` })
assert.equal(profile.profile.displayName, 'Alice ✨')
assert.ok(profile.profile.achievements.length >= 3)
await bob('economy.leaderboard')

// Permissions.
await bob('admin.users', {}, { expect: 403 })
await bob('chat.delete', { id: sync.messages.at(-1).id }, { expect: 403 })

if (adminPassword) {
  const admin = client()
  const me = await admin('auth.login', { login: 'ShapeDime', password: adminPassword })
  assert.equal(me.user.role, 'admin')
  const users = await admin('admin.users', { search: `bob${tag}` })
  const bobId = users.users[0].id
  await admin('admin.adjust', { id: bobId, delta: 500, reason: 'Teszt ajándék' })
  assert.equal((await bob('auth.me')).user.coins, before + 25 + 500)
  await admin('admin.update', { id: bobId, muteMinutes: 5 })
  await bob('chat.send', { body: 'némítva?' }, { expect: 403 })
  await admin('admin.update', { id: bobId, muteMinutes: 0 })
  await admin('chat.delete', { id: sync.messages.at(-1).id })
  await admin('admin.overview')
  await admin('admin.solutions')
}

await alice('auth.logout')
await alice('auth.me').then(r => assert.equal(r.user, null))
console.log('API smoke test passed')
