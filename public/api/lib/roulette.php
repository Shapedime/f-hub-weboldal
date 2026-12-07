<?php
if (!defined('SV')) { http_response_code(404); exit; }
require_once __DIR__ . '/roulette_engine.php';

const ROULETTE_TABLE_MAX = 20000;

function api_roulette_spin(): array {
    $user = require_user();
    rate_limit('spin:' . $user['id'], 40, 60, 'Lassíts egy kicsit a pörgetésekkel!');
    $raw = body()['bets'] ?? null;
    if (!is_array($raw) || !$raw || count($raw) > 60) fail('Tegyél fel legalább egy tétet.');
    $bets = [];
    $total = 0;
    foreach ($raw as $bet) {
        if (!is_array($bet)) fail('Érvénytelen tét.');
        $amount = $bet['amount'] ?? 0;
        if (!is_int($amount) || $amount < 1 || $amount > ROULETTE_TABLE_MAX) fail('Érvénytelen tét összeg.');
        $cover = roulette_cover($bet);
        $bets[] = ['kind' => $bet['kind'], 'cover' => $cover, 'amount' => $amount];
        $total += $amount;
    }
    if ($total > ROULETTE_TABLE_MAX) fail('Az asztali limit ' . ROULETTE_TABLE_MAX . ' Dime pörgetésenként.');
    $id = (int)$user['id'];
    $result = tx(function () use ($id, $bets, $total) {
        ledger($id, -$total, 'roulette', 'Rulett tét');
        $number = random_int(0, 36);
        list($returned, $details) = roulette_settle($bets, $number);
        $balance = $returned > 0 ? ledger($id, $returned, 'roulette', 'Rulett nyeremény: ' . $number) : (int)reload_user($id)['coins'];
        q('INSERT INTO roulette_spins (user_id, number, wager, payout, created_at) VALUES (?, ?, ?, ?, ?)', [$id, $number, $total, $returned, now()]);
        record_round($id, $total, $returned, 'roulette');
        grant($id, 'first_spin');
        foreach ($details as $d) if ($d['win'] && $d['kind'] === 'straight') grant($id, 'straight_hit');
        return ['number' => $number, 'color' => roulette_color($number), 'wager' => $total, 'returned' => $returned, 'details' => $details, 'balance' => $balance];
    });
    $result['balance'] = (int)reload_user($id)['coins'];
    return $result;
}

function api_roulette_stats(): array {
    $user = require_user();
    $recent = q('SELECT number FROM roulette_spins ORDER BY id DESC LIMIT 20')->fetchAll(PDO::FETCH_COLUMN);
    $counts = array_fill(0, 37, 0);
    foreach (q('SELECT number, COUNT(*) AS n FROM (SELECT number FROM roulette_spins ORDER BY id DESC LIMIT 500) GROUP BY number')->fetchAll() as $row)
        $counts[(int)$row['number']] = (int)$row['n'];
    $total = (int)one('SELECT COUNT(*) AS n FROM roulette_spins')['n'];
    $mine = one('SELECT COUNT(*) AS spins, COALESCE(SUM(wager), 0) AS wagered, COALESCE(SUM(payout), 0) AS returned FROM roulette_spins WHERE user_id = ?', [$user['id']]);
    return [
        'recent' => array_map('intval', $recent),
        'counts' => $counts,
        'sample' => min($total, 500),
        'totalSpins' => $total,
        'mine' => ['spins' => (int)$mine['spins'], 'wagered' => (int)$mine['wagered'], 'returned' => (int)$mine['returned']],
    ];
}
