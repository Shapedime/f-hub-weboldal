<?php
if (!defined('SV')) { http_response_code(404); exit; }

const MINES_CELLS = 25;
const MINES_MAX_RETURN = 500000;

function mines_payout(int $bet, int $mines, int $opened): int {
    if (!$opened) return 0;
    $all = mines_choose(MINES_CELLS, $opened);
    $safe = mines_choose(MINES_CELLS - $mines, $opened);
    return min(MINES_MAX_RETURN, intdiv($bet * 97 * $all, 100 * $safe));
}

function mines_choose(int $n, int $k): int {
    $k = min($k, $n - $k);
    $choices = 1;
    for ($i = 1; $i <= $k; $i++) $choices = intdiv($choices * ($n - $k + $i), $i);
    return $choices;
}

function mines_load(int $id): ?array {
    $row = one('SELECT state FROM mines_rounds WHERE user_id = ?', [$id]);
    return $row ? json_decode($row['state'], true) : null;
}

function mines_save(int $id, array $state): void {
    q('INSERT OR REPLACE INTO mines_rounds (user_id, state) VALUES (?, ?)', [$id, json_encode($state)]);
}

function mines_view(int $id, ?array $state): array {
    $balance = (int)reload_user($id)['coins'];
    if (!$state) return ['round' => null, 'balance' => $balance];
    $safe = MINES_CELLS - $state['count'];
    $opened = count($state['opened']);
    $next = $opened < $safe && $state['phase'] === 'active' ? ($safe - $opened) / (MINES_CELLS - $opened) : null;
    $round = ['id' => $state['id'], 'bet' => $state['bet'], 'count' => $state['count'], 'opened' => $state['opened'],
        'phase' => $state['phase'], 'returned' => $state['returned'], 'hit' => $state['hit'],
        'cash' => mines_payout($state['bet'], $state['count'], $opened),
        'next' => $next, 'nextCash' => $next !== null ? mines_payout($state['bet'], $state['count'], $opened + 1) : null,
        'board' => $state['phase'] === 'active' ? [] : $state['board']];
    return ['round' => $round, 'balance' => $balance];
}

function api_mines_state(): array {
    $id = (int)require_user()['id'];
    return mines_view($id, mines_load($id));
}

function api_mines_start(): array {
    $id = (int)require_user()['id'];
    rate_limit('mines-start:' . $id, 60, 60);
    $bet = int_in('bet', 5, 2000);
    $count = int_in('count', 1, 12);
    $request = str_in('request', 36);
    if (!preg_match('/\A[a-f0-9]{36}\z/', $request)) fail('Érvénytelen kör azonosító.');
    return tx(function () use ($id, $bet, $count, $request) {
        $previous = mines_load($id);
        if ($previous && $previous['id'] === $request) return mines_view($id, $previous);
        if ($previous && $previous['phase'] === 'active') fail('Előbb fejezd be a mostani kört.', 409);
        $pool = range(0, MINES_CELLS - 1);
        for ($i = 0; $i < $count; $i++) {
            $j = random_int($i, MINES_CELLS - 1);
            [$pool[$i], $pool[$j]] = [$pool[$j], $pool[$i]];
        }
        ledger($id, -$bet, 'mines', 'Mines tét');
        $state = ['id' => $request, 'bet' => $bet, 'count' => $count, 'opened' => [], 'board' => array_slice($pool, 0, $count),
            'phase' => 'active', 'returned' => 0, 'hit' => null];
        mines_save($id, $state);
        return mines_view($id, $state);
    });
}

function mines_finish(int $id, array &$state, string $phase): void {
    $state['phase'] = $phase;
    $returned = $phase === 'lost' ? 0 : mines_payout($state['bet'], $state['count'], count($state['opened']));
    if ($returned) ledger($id, $returned, 'mines', 'Mines kifizetés');
    $state['returned'] = $returned;
    record_round($id, $state['bet'], $returned, 'mines');
}

function api_mines_reveal(): array {
    return mines_play(int_in('cell', 0, MINES_CELLS - 1));
}

function api_mines_cash(): array {
    return mines_play(null);
}

function mines_play(?int $cell): array {
    $id = (int)require_user()['id'];
    rate_limit('mines-play:' . $id, 150, 60);
    $round = str_in('round', 36);
    $opened = int_in('opened', 0, MINES_CELLS - 1);
    return tx(function () use ($id, $round, $opened, $cell) {
        $state = mines_load($id);
        if (!$state || $state['id'] !== $round) fail('Ez a Mines kör már nem aktív.', 409);
        if ($state['phase'] !== 'active') return mines_view($id, $state);
        if ($opened !== count($state['opened'])) return mines_view($id, $state);
        if ($cell === null) {
            if (!$opened) fail('A kifizetéshez nyiss fel egy biztonságos mezőt.');
            mines_finish($id, $state, 'cashed');
        } elseif (in_array($cell, $state['board'], true)) {
            $state['hit'] = $cell;
            mines_finish($id, $state, 'lost');
        } elseif (!in_array($cell, $state['opened'], true)) {
            $state['opened'][] = $cell;
            if (count($state['opened']) === MINES_CELLS - $state['count']) mines_finish($id, $state, 'cleared');
        }
        mines_save($id, $state);
        return mines_view($id, $state);
    });
}
