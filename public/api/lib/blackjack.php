<?php
if (!defined('SV')) { http_response_code(404); exit; }
require_once __DIR__ . '/blackjack_engine.php';

const BJ_MIN_BET = 2;
const BJ_MAX_BET = 10000;

function bj_load(int $userId): array {
    $row = one('SELECT shoe, game FROM blackjack WHERE user_id = ?', [$userId]);
    if (!$row) return [bj_new_shoe(), null];
    return [json_decode($row['shoe'], true), $row['game'] ? json_decode($row['game'], true) : null];
}

function bj_save(int $userId, array $shoe, $game): void {
    q('INSERT OR REPLACE INTO blackjack (user_id, shoe, game, updated_at) VALUES (?, ?, ?, ?)',
        [$userId, json_encode($shoe), $game ? json_encode($game) : null, now()]);
}

/** Pays out a finished round and records it. */
function bj_finish(int $userId, array $state): void {
    if ($state['returned'] > 0) ledger($userId, $state['returned'], 'blackjack', 'Blackjack kifizetés');
    record_round($userId, $state['wagered'], $state['returned'], 'blackjack');
    if ($state['hands'][0]['result'] === 'blackjack') grant($userId, 'blackjack');
}

function bj_response(int $userId, $state, array $shoe): array {
    $game = $state ? bj_view($state, $shoe) + ['turn' => $state['turn'] ?? null] : null;
    return ['game' => $game, 'balance' => (int)reload_user($userId)['coins'], 'shoeLeft' => count($shoe)];
}

function api_blackjack_state(): array {
    $user = require_user();
    list($shoe, $game) = bj_load((int)$user['id']);
    return bj_response((int)$user['id'], $game, $shoe);
}

function api_blackjack_deal(): array {
    $user = require_user();
    rate_limit('bj:' . $user['id'], 60, 60, 'Lassíts egy kicsit!');
    $bet = int_in('bet', BJ_MIN_BET, BJ_MAX_BET);
    if ($bet % 2 !== 0) fail('A tét páros egész szám legyen.');
    $id = (int)$user['id'];
    return tx(function () use ($id, $bet) {
        list($shoe, $game) = bj_load($id);
        if ($game && $game['phase'] !== 'done') fail('Előbb fejezd be az aktuális leosztást.', 409);
        ledger($id, -$bet, 'blackjack', 'Blackjack tét');
        $before = count($shoe);
        $state = bj_deal($shoe, $bet);
        $state['turn'] = bin2hex(random_bytes(12));
        $state['shuffled'] = count($shoe) > $before;
        if ($state['phase'] === 'done') bj_finish($id, $state);
        bj_save($id, $shoe, $state);
        grant($id, 'first_hand');
        return bj_response($id, $state, $shoe);
    });
}

function api_blackjack_act(): array {
    $user = require_user();
    rate_limit('bj:' . $user['id'], 120, 60, 'Lassíts egy kicsit!');
    $action = str_in('action', 12);
    $turn = str_in('turn', 24, false);
    $id = (int)$user['id'];
    return tx(function () use ($id, $action, $turn) {
        list($shoe, $state) = bj_load($id);
        if (!$state || $state['phase'] === 'done') fail('Nincs folyamatban leosztás.', 409);
        if ($turn !== '' && !hash_equals($state['turn'] ?? '', $turn)) fail('Ez a kéz már változott. Az asztal frissült.', 409);
        if (!in_array($action, bj_options($state), true)) fail('Ez a lépés most nem lehetséges.');
        $cost = bj_cost($state, $action);
        if ($cost > 0) ledger($id, -$cost, 'blackjack', ['double' => 'Duplázás', 'split' => 'Splitelés', 'insure' => 'Biztosítás'][$action]);
        $state = bj_act($state, $shoe, $action);
        $state['turn'] = bin2hex(random_bytes(12));
        $state['shuffled'] = false;
        if ($state['phase'] === 'done') bj_finish($id, $state);
        bj_save($id, $shoe, $state);
        return bj_response($id, $state, $shoe);
    });
}
