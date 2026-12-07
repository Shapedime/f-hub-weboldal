<?php
if (!defined('SV')) { http_response_code(404); exit; }

// Each reel has 20 positions. The three draws are independent.
const SLOT_WEIGHTS = [1, 3, 3, 4, 4, 5];
const SLOT_TRIPLE = [300, 25, 18, 13, 11, 9];
const SLOT_DAILY_TRIPLE = [4000, 150, 130, 110, 90, 70];
const SLOT_DAILY_PAIR = 25;

function slot_symbol(): int {
    $position = random_int(1, array_sum(SLOT_WEIGHTS));
    foreach (SLOT_WEIGHTS as $symbol => $weight) {
        $position -= $weight;
        if ($position <= 0) return $symbol;
    }
    throw new LogicException('Invalid slot reel');
}

function slot_payout(array $symbols, int $bet): int {
    $counts = array_count_values($symbols);
    if (count($counts) === 1) return $bet ? $bet * SLOT_TRIPLE[$symbols[0]] : SLOT_DAILY_TRIPLE[$symbols[0]];
    if (count($counts) === 2) return $bet ?: SLOT_DAILY_PAIR;
    return 0;
}

function slot_public_spin(array $spin): array {
    return ['symbols' => json_decode($spin['symbols'], true), 'bet' => (int)$spin['bet'],
        'payout' => (int)$spin['payout'], 'at' => (int)$spin['created_at']];
}

function api_slot_state(): array {
    $id = (int)require_user()['id'];
    $daily = one('SELECT * FROM slot_spins WHERE user_id = ? AND request = ?', [$id, 'daily:' . today()]);
    $history = q('SELECT * FROM slot_spins WHERE user_id = ? AND bet > 0 ORDER BY id DESC LIMIT 10', [$id])->fetchAll();
    return ['daily' => $daily ? slot_public_spin($daily) : null,
        'history' => array_map('slot_public_spin', $history),
        'weights' => SLOT_WEIGHTS, 'triple' => SLOT_TRIPLE, 'dailyTriple' => SLOT_DAILY_TRIPLE, 'dailyPair' => SLOT_DAILY_PAIR];
}

function api_slot_daily(): array {
    return slot_play('daily:' . today(), 0);
}

function api_slot_spin(): array {
    $key = str_in('request', 36);
    if (!preg_match('/\A[a-f0-9]{36}\z/', $key)) fail('Érvénytelen pörgetésazonosító.');
    return slot_play($key, int_in('bet', 5, 250));
}

function slot_play(string $key, int $bet): array {
    $id = (int)require_user()['id'];
    rate_limit('slot:' . $id, 75, 60);
    return tx(function () use ($id, $key, $bet) {
        $existing = one('SELECT * FROM slot_spins WHERE user_id = ? AND request = ?', [$id, $key]);
        if ($existing) return ['spin' => slot_public_spin($existing), 'balance' => (int)reload_user($id)['coins']];
        if ($bet) ledger($id, -$bet, 'slot', 'Labdás slot tét');
        $symbols = [slot_symbol(), slot_symbol(), slot_symbol()];
        $payout = slot_payout($symbols, $bet);
        if ($payout) ledger($id, $payout, $bet ? 'slot' : 'daily_spin', 'Labdás slot kifizetés');
        if ($bet) record_round($id, $bet, $payout, 'slot');
        $created = now();
        $encoded = json_encode($symbols);
        q('INSERT INTO slot_spins (user_id, request, bet, payout, symbols, created_at) VALUES (?, ?, ?, ?, ?, ?)',
            [$id, $key, $bet, $payout, $encoded, $created]);
        return ['spin' => slot_public_spin(['symbols' => $encoded, 'bet' => $bet, 'payout' => $payout, 'created_at' => $created]),
            'balance' => (int)reload_user($id)['coins']];
    });
}
