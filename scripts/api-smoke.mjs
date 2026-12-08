// End-to-end check of the Shape Volley API.
// Usage: node scripts/api-smoke.mjs http://127.0.0.1:8000 [adminPassword]
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { setTimeout as sleep } from 'node:timers/promises'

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
const bobUser = (await bob('auth.register', { email: `bob${tag}@example.com`, username: `bob${tag}`, password: 'jelszo1234' })).user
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
await alice('blackjack.deal', { bet: 25 }, { expect: 400 })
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
    game = (await alice('blackjack.act', { action, turn: game.turn })).game
  }
  const end = (await alice('auth.me')).user.coins
  // The first natural blackjack also pays the 100 Dime achievement bonus.
  assert.ok([0, 100].includes(end - (start - 20 - extra + game.returned)), 'blackjack ledger matches')
  assert.ok(game.dealer.every(card => card !== null))
}
await alice('blackjack.act', { action: 'hit' }, { expect: 409 })

// Shared table: nobody can force an early deal, only players with bets get cards.
const tableId = (await alice('bjtable.create', { name: 'Füstteszt ' + tag })).id
await bob('bjtable.join', { table: tableId })
const carol = client()
const observer = (await carol('auth.register', { email: `carol${tag}@example.com`, username: `carol${tag}`, password: 'jelszo1234' })).user
await carol('bjtable.join', { table: tableId })
const lobby = await bob('bjtable.lobby')
assert.equal(lobby.tables.find(table => table.id === tableId).members.length, 3)
assert.equal((await alice('bjtable.state', { table: tableId })).betRemaining, 0)
await alice('bjtable.bet', { table: tableId, bet: 15 }, { expect: 400 })
const balanceBeforeTable = (await alice('auth.me')).user.coins
const opened = await bob('bjtable.bet', { table: tableId, bet: 20 })
assert.ok(opened.betRemaining > 0 && opened.betRemaining <= 10000)
assert.ok(opened.betWindow > 0)
await alice('bjtable.bet', { table: tableId, bet: 20, round: opened.round, betWindow: opened.betWindow })
const early = await alice('bjtable.start', { table: tableId })
assert.equal(early.phase, 'lobby')
assert.equal(early.players.length, 0)
assert.ok(early.betRemaining > 0 && early.betRemaining <= opened.betRemaining)
assert.equal((await alice('auth.me')).user.coins, balanceBeforeTable, 'Ready bets are deducted only at deal')
await sleep(early.betRemaining + 150)
await carol('bjtable.bet', { table: tableId, bet: 20 }, { expect: 409 })
let table = await alice('bjtable.state', { table: tableId })
assert.equal(table.players.length, 2)
assert.ok(!table.players.some(player => player.id === observer.id))
assert.equal((await carol('auth.me')).user.coins, 1000)
while (table.phase === 'player' || table.phase === 'insurance') {
  const isAlice = table.active.id === reg.user.id
  const active = isAlice ? alice : bob
  const waiting = isAlice ? bob : alice
  const state = await active('bjtable.state', { table: tableId })
  assert.equal(state.dealer[1], null)
  assert.ok(state.turnRemaining > 0 && state.turnRemaining <= state.turnDuration)
  assert.equal(state.seconds, Math.ceil(state.turnRemaining / 1000))
  assert.ok(state.players.every(player => player.settlement === null), 'No payout until everyone finishes')
  const action = state.phase === 'insurance' ? 'decline' : 'stand'
  await waiting('bjtable.act', { table: tableId, action, turn: state.turn }, { expect: 403 })
  table = await active('bjtable.act', { table: tableId, action, turn: state.turn })
  await active('bjtable.act', { table: tableId, action, turn: state.turn }, { expect: 409 })
}
assert.ok(table.dealer.every(card => card !== null))
for (const player of table.players) {
  assert.equal(player.settlement.wagered, player.hands.reduce((total, hand) => total + hand.bet, player.insurance))
  assert.equal(player.settlement.returned, player.hands.reduce((total, hand) => total + hand.returned, player.insuranceReturned))
  assert.equal(player.net, player.settlement.returned - player.settlement.wagered)
}
const tableBalance = (await alice('auth.me')).user.coins
assert.ok([0, 100].includes(tableBalance - balanceBeforeTable - table.players.find(player => player.id === reg.user.id).net))
assert.deepEqual((await bob('bjtable.state', { table: tableId })).dealer, table.dealer)
assert.equal(table.betWindow, 0)
await bob('bjtable.bet', { table: tableId, bet: 20, round: opened.round, betWindow: opened.betWindow }, { expect: 409 })
const reopened = await bob('bjtable.bet', { table: tableId, bet: 20 })
assert.ok(reopened.betWindow > opened.betWindow, 'A legacy tab can bet after a completed round')
await bob('bjtable.bet', { table: tableId, bet: 40, round: reopened.round, betWindow: opened.betWindow }, { expect: 409 })
const modified = await bob('bjtable.bet', { table: tableId, bet: 40, round: reopened.round, betWindow: reopened.betWindow })
assert.equal(modified.members.find(seat => seat.id === bobUser.id).bet, 40)
const cancelled = await bob('bjtable.bet', { table: tableId, bet: 0, round: reopened.round, betWindow: reopened.betWindow })
assert.equal(cancelled.betWindow, 0, 'Removing the last stake reopens the table')
assert.equal(cancelled.round, table.round, 'Cancelling does not deal or clear the previous result')
await bob('bjtable.leave', { table: tableId })
await alice('bjtable.leave', { table: tableId })
await carol('bjtable.leave', { table: tableId })

// Story credits completed chapters once and catches up older local saves.
assert.equal((await client()('volley.status')).progress, null)
await client()('volley.story', { completed: 1 }, { expect: 401 })
assert.equal((await alice('volley.story', { completed: 1 })).reward, 500)
assert.equal((await alice('volley.story', { completed: 5 })).reward, 18000)
assert.equal((await alice('volley.story', { completed: 5 })).reward, 0)
assert.equal((await alice('volley.status')).progress.balance, tableBalance + 18500)
assert.equal((await bob('volley.status')).progress.claimed, 0)
await alice('volley.story', { completed: 6 }, { expect: 400 })

// Collectibles are permanent and arcade variants are accessible from the games.
const catalogue = await carol('shop.status')
assert.equal(catalogue.items.length, 4)
assert.ok(catalogue.items.every(item => ['companion', 'object'].includes(item.slot)))
assert.ok((await carol('arcade.start', { game: 'reflex', mode: 'reflex-focus' })).token)
await carol('shop.buy', { item: 'reflex-focus' }, { expect: 404 })
await carol('shop.equip', { item: 'mogyoro', active: true }, { expect: 403 })
const unlock = await carol('shop.buy', { item: 'mogyoro' })
assert.equal(unlock.balance, 650)
assert.equal(unlock.purchased, true)
assert.ok(unlock.items.find(item => item.id === 'mogyoro').ownedAt)
assert.equal(unlock.equipment.companion, 'mogyoro')
assert.equal((await carol('auth.me')).user.equipment.companion, 'mogyoro')
await carol('shop.buy', { item: 'beach-trophy' }, { expect: 402 })
const retry = await carol('shop.buy', { item: 'mogyoro' })
assert.equal(retry.purchased, false)
assert.equal(retry.balance, unlock.balance)
assert.equal((await carol('shop.equip', { item: 'mogyoro', active: false })).equipment.companion, null)
assert.equal((await carol('shop.equip', { item: 'mogyoro', active: true })).equipment.companion, 'mogyoro')
await carol('arcade.start', { game: 'drop', mode: 'reflex-focus' }, { expect: 404 })
const gift = await carol('shop.buy', { item: 'star-lamp', recipient: `bob${tag}` })
assert.equal(gift.balance, 370)
assert.ok((await bob('shop.status')).items.find(item => item.id === 'star-lamp').ownedAt)
assert.equal((await bob('auth.me')).user.equipment.object, null)
assert.equal((await bob('shop.equip', { item: 'star-lamp', active: true })).equipment.object, 'star-lamp')
assert.equal((await carol('shop.buy', { item: 'star-lamp', recipient: `bob${tag}` })).balance, 370)
await carol('achievements.claim', { code: 'shop_three' }, { expect: 409 })
assert.equal((await carol('achievements.claim', { code: 'shop_first' })).balance, 430)
assert.equal((await carol('achievements.claim', { code: 'shop_first' })).balance, 430)
assert.equal((await carol('achievements.claim', { code: 'shop_gift' })).balance, 530)
assert.ok((await alice('achievements.status')).items.find(item => item.code === 'volley_all_chapters').claimable)

// Casino additions: independent slot draws, one free spin and private Mines layout.
const slot = await alice('slot.state')
const dailyBefore = (await alice('auth.me')).user.coins
const firstFree = await alice('slot.daily')
assert.deepEqual(await alice('slot.daily'), firstFree)
assert.equal(firstFree.balance, dailyBefore + firstFree.spin.payout)
const key = randomBytes(18).toString('hex')
const paid = await alice('slot.spin', { request: key, bet: 20 })
const faces = new Set(paid.spin.symbols)
assert.equal(paid.spin.payout, faces.size === 1 ? 20 * slot.triple[paid.spin.symbols[0]] : faces.size === 2 ? 20 : 0)
assert.equal(paid.balance, firstFree.balance - 20 + paid.spin.payout)
assert.deepEqual(await alice('slot.spin', { request: key, bet: 20 }), paid)
assert.deepEqual((await alice('slot.state')).history[0], paid.spin)
const minesRequest = { request: randomBytes(18).toString('hex'), bet: 20, count: 1 }
const board = await alice('mines.start', minesRequest)
assert.equal(board.balance, paid.balance - 20)
assert.deepEqual(board.round.board, [])
assert.deepEqual(await alice('mines.start', minesRequest), board)
await alice('mines.cash', { round: board.round.id, opened: 0 }, { expect: 400 })
const reveal = await alice('mines.reveal', { round: board.round.id, cell: 0, opened: 0 })
if (reveal.round.phase === 'lost') {
  assert.deepEqual(reveal.round.board, [0])
  assert.equal(reveal.round.returned, 0)
} else {
  assert.deepEqual(reveal.round.board, [])
  assert.equal(reveal.round.next, 23 / 24)
  const payout = await alice('mines.cash', { round: board.round.id, opened: 1 })
  assert.deepEqual(await alice('mines.cash', { round: board.round.id, opened: 1 }), payout)
  assert.equal(payout.round.returned, Math.floor(20 * 0.97 / (24 / 25)))
  assert.equal(payout.balance, board.balance + payout.round.returned)
  assert.equal(payout.round.board.length, 1)
}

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
