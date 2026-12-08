<?php
if (!defined('SV')) { http_response_code(404); exit; }
require_once __DIR__ . '/blackjack.php';

const BJT_CAPACITY = 5;
const BJT_HEARTBEAT = 60;
const BJT_TURN_TIME = 40;
const BJT_BET_TIME = 10000;

function bjt_time(): int {
    return (int)floor(microtime(true) * 1000);
}

function bjt_members(int $table): array {
    return q('SELECT s.user_id AS id, u.display_name AS name, s.bet FROM blackjack_seats s JOIN users u ON u.id = s.user_id
        WHERE s.table_id = ? AND s.seen_at >= ? AND u.banned = 0 ORDER BY s.joined_at, s.user_id',
        [$table, now() - BJT_HEARTBEAT])->fetchAll();
}

function bjt_clean(): void {
    q('DELETE FROM blackjack_seats WHERE seen_at < ? OR user_id IN (SELECT id FROM users WHERE banned = 1)',
        [now() - BJT_HEARTBEAT]);
}

function bjt_load(int $table): array {
    $row = one('SELECT * FROM blackjack_tables WHERE id = ?', [$table]);
    if (!$row) fail('Ez az asztal már nincs a listában.', 404);
    return [$row, $row['state'] ? json_decode($row['state'], true) : null];
}

function bjt_save(int $table, ?array $state): void {
    q('UPDATE blackjack_tables SET state = ? WHERE id = ?', [$state ? json_encode($state) : null, $table]);
}

function bjt_playing(?array $state): bool {
    return $state && in_array($state['phase'], ['insurance', 'player'], true);
}

function bjt_turn_deadline(array $state): int {
    return $state['deadlineMs'] ?? (int)$state['deadline'] * 1000;
}

/** Starts player decisions after the dealer's peek and skips natural blackjacks. */
function bjt_begin_player(array &$state): void {
    $state['phase'] = 'player';
    $state['active'] = 0;
    $dealerNatural = bj_is_natural($state['dealer']);
    foreach ($state['players'] as &$player) {
        $game =& $player['game'];
        $game['phase'] = 'player';
        if ($dealerNatural || bj_is_natural($game['hands'][0]['cards'])) {
            $game['hands'][0]['done'] = true;
            $game['active'] = 1;
        }
        if ($dealerNatural) $game['insuranceReturned'] = $game['insurance'] * 3;
        unset($game);
    }
    unset($player);
}

/** Draw the dealer's cards once and settle every stake in the same write transaction. */
function bjt_settle(array &$state): void {
    $dealer = $state['dealer'];
    $shoe =& $state['shoe'];
    $dealerNeeded = false;
    foreach ($state['players'] as $player) {
        foreach ($player['game']['hands'] as $hand) {
            if (!$hand['surrendered'] && bj_value($hand['cards'])[0] <= 21
                && ($hand['fromSplit'] || !bj_is_natural($hand['cards']))) $dealerNeeded = true;
        }
    }
    if ($dealerNeeded && !bj_is_natural($dealer)) {
        while (bj_value($dealer)[0] < 17) $dealer[] = bj_draw($shoe);
    }
    foreach ($state['players'] as &$player) {
        $player['game']['dealer'] = $dealer;
        $player['game'] = bj_settle($player['game'], $shoe);
        bj_finish($player['id'], $player['game']);
    }
    unset($player);
    $state['dealer'] = $dealer;
    $state['phase'] = 'done';
    $state['deadline'] = 0;
    $state['deadlineMs'] = 0;
    $state['turn'] = '';
}

function bjt_advance(array &$state, array $live): void {
    while (true) {
        $index = $state['active'];
        if (!isset($state['players'][$index])) {
            if ($state['phase'] === 'insurance') {
                bjt_begin_player($state);
                continue;
            }
            bjt_settle($state);
            return;
        }
        $player =& $state['players'][$index];
        $game =& $player['game'];
        $present = in_array($player['id'], $live, true);
        if ($state['phase'] === 'insurance') {
            if (!$present) $player['answered'] = true;
            $needsDecision = !$player['answered'];
        } else {
            while (!$present && isset($game['hands'][$game['active']])) {
                $game = bj_play_hand($game, $state['shoe'], 'stand');
            }
            $needsDecision = isset($game['hands'][$game['active']]);
        }
        unset($player, $game);
        if ($needsDecision) {
            $state['deadlineMs'] = bjt_time() + BJT_TURN_TIME * 1000;
            $state['deadline'] = (int)ceil($state['deadlineMs'] / 1000);
            $state['turn'] = bin2hex(random_bytes(12));
            return;
        }
        $state['active']++;
    }
}

function bjt_tick(array &$state, array $members): bool {
    if (!bjt_playing($state)) return false;
    $live = array_map('intval', array_column($members, 'id'));
    $player =& $state['players'][$state['active']];
    $present = in_array($player['id'], $live, true);
    if ($present && bjt_turn_deadline($state) > bjt_time()) return false;
    if ($present) {
        if ($state['phase'] === 'insurance') $player['answered'] = true;
        else $player['game'] = bj_play_hand($player['game'], $state['shoe'], 'stand');
    }
    unset($player);
    bjt_advance($state, $live);
    return true;
}

function bjt_view(array $row, ?array $state, array $members, int $user): array {
    $joined = in_array($user, array_map('intval', array_column($members, 'id')), true);
    $playing = bjt_playing($state);
    $active = $playing ? $state['players'][$state['active']] : null;
    $own = $active && $active['id'] === $user;
    $balance = (int)reload_user($user)['coins'];
    $dealer = !$state ? [] : ($playing ? [$state['dealer'][0], null] : $state['dealer']);
    $now = bjt_time();
    $turnDeadline = $playing ? bjt_turn_deadline($state) : 0;
    $turnRemaining = max(0, $turnDeadline - $now);
    $players = [];
    foreach ($state['players'] ?? [] as $player) {
        $hands = [];
        foreach ($player['game']['hands'] as $hand) {
            $hands[] = ['cards' => $hand['cards'], 'total' => bj_value($hand['cards'])[0], 'bet' => $hand['bet'],
                'done' => $hand['done'], 'result' => $hand['result'], 'returned' => $hand['returned']];
        }
        $players[] = ['id' => $player['id'], 'name' => $player['name'], 'hands' => $hands,
            'insurance' => $player['game']['insurance'], 'insuranceReturned' => $playing ? 0 : $player['game']['insuranceReturned'],
            'settlement' => $playing ? null : [
                'wagered' => $player['game']['wagered'],
                'returned' => $player['game']['returned'],
            ],
            'net' => $playing ? null : $player['game']['returned'] - $player['game']['wagered']];
    }
    $options = [];
    if ($own) {
        foreach (bj_options($active['game']) as $action) {
            $cost = bj_cost($active['game'], $action);
            if ($cost <= $balance) $options[] = ['action' => $action, 'cost' => $cost];
        }
    }
    return [
        'id' => (int)$row['id'], 'name' => $row['name'], 'capacity' => BJT_CAPACITY, 'members' => $members,
        'joined' => $joined, 'betDuration' => BJT_BET_TIME,
        'betWindow' => $playing ? 0 : (int)$row['bet_deadline'],
        'betRemaining' => $playing ? 0 : max(0, (int)$row['bet_deadline'] - $now),
        'phase' => $state['phase'] ?? 'lobby',
        'dealer' => $dealer,
        'dealerTotal' => !$state ? null : bj_value($playing ? [$dealer[0]] : $dealer)[0],
        'players' => $players,
        'active' => $active ? ['id' => $active['id'], 'hand' => $active['game']['active']] : null,
        'options' => $options,
        'turn' => $own ? $state['turn'] : '',
        'round' => $state['round'] ?? '',
        'balance' => $balance,
        'turnDeadline' => $turnDeadline,
        'turnRemaining' => $turnRemaining,
        'turnDuration' => BJT_TURN_TIME * 1000,
        'seconds' => (int)ceil($turnRemaining / 1000),
    ];
}

function api_bjtable_lobby(): array {
    $id = (int)require_user()['id'];
    return tx(function () use ($id) {
        $tables = [];
        foreach (q('SELECT * FROM blackjack_tables ORDER BY id')->fetchAll() as $row) {
            $table = (int)$row['id'];
            $members = bjt_members($table);
            $state = $row['state'] ? json_decode($row['state'], true) : null;
            bjt_sync($row, $state, $members);
            if (!$members && $row['created_at'] > 0 && $row['created_at'] < now() - 3600 && !bjt_playing($state)) {
                q('DELETE FROM blackjack_tables WHERE id = ?', [$table]);
                continue;
            }
            $tables[] = ['id' => $table, 'name' => $row['name'], 'capacity' => BJT_CAPACITY, 'members' => $members,
                'joined' => in_array($id, array_map('intval', array_column($members, 'id')), true),
                'playing' => bjt_playing($state), 'betRemaining' => max(0, (int)$row['bet_deadline'] - bjt_time())];
        }
        return ['tables' => $tables];
    });
}

function bjt_join(int $table, int $id): void {
    if (one('SELECT table_id FROM blackjack_seats WHERE user_id = ?', [$id])) fail('Már ülsz egy asztalnál.', 409);
    q('INSERT INTO blackjack_seats (user_id, table_id, joined_at, seen_at) VALUES (?, ?, ?, ?)',
        [$id, $table, microtime(true), now()]);
}

function api_bjtable_create(): array {
    $id = (int)require_user()['id'];
    rate_limit('bjt-create:' . $id, 6, 300);
    $name = str_in('name', 30);
    return tx(function () use ($id, $name) {
        bjt_clean();
        if ((int)one('SELECT COUNT(*) AS n FROM blackjack_tables')['n'] >= 20) fail('Most megtelt az asztallista.', 409);
        $insert = q('INSERT OR IGNORE INTO blackjack_tables (name, created_at) VALUES (?, ?)', [$name, now()]);
        if (!$insert->rowCount()) fail('Már van ilyen nevű asztal.', 409);
        $table = (int)db()->lastInsertId();
        bjt_join($table, $id);
        return ['id' => $table];
    });
}

function api_bjtable_join(): array {
    $id = (int)require_user()['id'];
    $table = int_in('table', 1, PHP_INT_MAX);
    $joined = tx(function () use ($id, $table) {
        bjt_clean();
        list($row, $state) = bjt_load($table);
        $members = bjt_members($table);
        if (in_array($id, array_map('intval', array_column($members, 'id')), true)) return ['id' => $table];
        bjt_sync($row, $state, $members);
        if (bjt_playing($state)) return null;
        if (count($members) >= BJT_CAPACITY) fail('Megtelt az asztal. Válassz egy másikat.', 409);
        bjt_join($table, $id);
        return ['id' => $table];
    });
    if (!$joined) fail('A kör már elindult. A következőnél ülhetsz le.', 409);
    return $joined;
}

function api_bjtable_state(): array {
    $id = (int)require_user()['id'];
    $table = int_in('table', 1, PHP_INT_MAX);
    return tx(function () use ($table, $id) {
        list($row, $state) = bjt_load($table);
        q('UPDATE blackjack_seats SET seen_at = ? WHERE user_id = ? AND table_id = ? AND seen_at BETWEEN ? AND ?',
            [now(), $id, $table, now() - BJT_HEARTBEAT, now() - 8]);
        $members = bjt_members($table);
        bjt_sync($row, $state, $members);
        return bjt_view($row, $state, $members, $id);
    });
}

function api_bjtable_leave(): array {
    $id = (int)require_user()['id'];
    $table = int_in('table', 1, PHP_INT_MAX);
    return tx(function () use ($id, $table) {
        list($row, $state) = bjt_load($table);
        $members = bjt_members($table);
        bjt_sync($row, $state, $members);
        q('DELETE FROM blackjack_seats WHERE user_id = ? AND table_id = ?', [$id, $table]);
        $members = bjt_members($table);
        bjt_sync($row, $state, $members);
        return ['ok' => true];
    });
}

function api_bjtable_bet(): array {
    $id = (int)require_user()['id'];
    $table = int_in('table', 1, PHP_INT_MAX);
    $bet = int_in('bet', 0, BJ_MAX_BET);
    // Older, already-open clients omit the round. They may still bet in the current window.
    $round = array_key_exists('round', body()) ? str_in('round', 24, false) : null;
    $window = array_key_exists('betWindow', body()) ? int_in('betWindow', 0, PHP_INT_MAX) : 0;
    if ($bet % 2 !== 0) fail('A tét páros egész szám legyen.');
    $result = tx(function () use ($id, $table, $bet, $round, $window) {
        list($row, $state) = bjt_load($table);
        $members = bjt_members($table);
        $deadline = (int)$row['bet_deadline'];
        bjt_sync($row, $state, $members);
        if (($deadline && $deadline <= bjt_time()) || bjt_playing($state)
            || ($round !== null && ($state['round'] ?? '') !== $round)
            || ($window && (int)$row['bet_deadline'] !== $window)) return null;
        if ($bet > (int)reload_user($id)['coins']) fail('Nincs elég Dime az egyenlegeden.', 402);
        $updated = q('UPDATE blackjack_seats SET bet = ?, seen_at = ? WHERE table_id = ? AND user_id = ? AND seen_at >= ?',
            [$bet, now(), $table, $id, now() - BJT_HEARTBEAT]);
        if (!$updated->rowCount()) fail('Ülj le az asztalhoz a téthez.', 409);
        if ($bet && !$row['bet_deadline']) {
            $row['bet_deadline'] = bjt_time() + BJT_BET_TIME;
            q('UPDATE blackjack_tables SET bet_deadline = ? WHERE id = ?', [$row['bet_deadline'], $table]);
        }
        $members = bjt_members($table);
        if (!$bet) bjt_sync($row, $state, $members);
        return bjt_view($row, $state, $members, $id);
    });
    if (!$result) fail('Az asztal állapota közben megváltozott.', 409);
    return $result;
}

/** Older clients can refresh with this action. The server clock is the only way to deal. */
function api_bjtable_start(): array {
    return api_bjtable_state();
}

function bjt_sync(array &$row, ?array &$state, array &$members): void {
    $table = (int)$row['id'];
    if ($state && bjt_tick($state, $members)) bjt_save($table, $state);
    if (bjt_playing($state) || !$row['bet_deadline']) return;
    $hasBets = (bool)array_filter(array_column($members, 'bet'));
    if ($hasBets && (int)$row['bet_deadline'] > bjt_time()) return;
    $row['bet_deadline'] = 0;
    q('UPDATE blackjack_tables SET bet_deadline = 0 WHERE id = ?', [$table]);
    if ($hasBets) {
        $state = bjt_deal_table($table, $state, $members);
        bjt_save($table, $state);
        $members = bjt_members($table);
    }
}

function bjt_deal_table(int $table, ?array $state, array $members): ?array {
    $entries = [];
    foreach ($members as $member) {
        $player = (int)$member['id'];
        $bet = (int)$member['bet'];
        if (!$bet || $bet > (int)reload_user($player)['coins']) continue;
        ledger($player, -$bet, 'blackjack', 'Közös blackjack tét');
        $entries[] = $member;
    }
    q('UPDATE blackjack_seats SET bet = 0 WHERE table_id = ?', [$table]);
    if (!$entries) return $state;
    $shoe = $state['shoe'] ?? [];
    if (bj_needs_shuffle($shoe)) $shoe = bj_new_shoe();
    $hands = [];
    foreach ($entries as $member) $hands[$member['id']] = [bj_draw($shoe)];
    $dealer = [bj_draw($shoe)];
    foreach ($entries as $member) $hands[$member['id']][] = bj_draw($shoe);
    $dealer[] = bj_draw($shoe);
    $insurance = bj_rank_value($dealer[0]) === 11;
    $players = [];
    foreach ($entries as $member) {
        $player = (int)$member['id'];
        $bet = (int)$member['bet'];
        grant($player, 'first_hand');
        $players[] = ['id' => $player, 'name' => $member['name'], 'answered' => false,
            'game' => ['phase' => $insurance ? 'insurance' : 'player', 'bet' => $bet,
                'hands' => [bj_hand($hands[$player], $bet)], 'active' => 0,
                'wagered' => $bet, 'insurance' => 0, 'insuranceReturned' => 0]];
    }
    $state = ['phase' => $insurance ? 'insurance' : 'player', 'players' => $players, 'active' => 0,
        'dealer' => $dealer, 'shoe' => $shoe, 'round' => bin2hex(random_bytes(12))];
    if (!$insurance) bjt_begin_player($state);
    bjt_advance($state, array_map('intval', array_column($members, 'id')));
    return $state;
}

function api_bjtable_act(): array {
    $id = (int)require_user()['id'];
    $table = int_in('table', 1, PHP_INT_MAX);
    $action = str_in('action', 12);
    $turn = str_in('turn', 24);
    return tx(function () use ($id, $table, $action, $turn) {
        list($row, $state) = bjt_load($table);
        $members = bjt_members($table);
        if (!bjt_playing($state) || bjt_turn_deadline($state) <= bjt_time() || !hash_equals($state['turn'], $turn)) {
            fail('Ez a kör már továbbment.', 409);
        }
        $live = array_map('intval', array_column($members, 'id'));
        $player =& $state['players'][$state['active']];
        if ($player['id'] !== $id || !in_array($id, $live, true)) fail('Most egy másik játékos van soron.', 403);
        if (!in_array($action, bj_options($player['game']), true)) fail('Ez a lépés most nem lehetséges.');
        $cost = bj_cost($player['game'], $action);
        if ($cost) ledger($id, -$cost, 'blackjack', [
            'double' => 'Közös blackjack duplázás', 'split' => 'Közös blackjack split', 'insure' => 'Közös blackjack biztosítás',
        ][$action]);
        if ($state['phase'] === 'insurance') {
            $player['game']['insurance'] = $cost;
            $player['game']['wagered'] += $cost;
            $player['answered'] = true;
        } else {
            $player['game'] = bj_play_hand($player['game'], $state['shoe'], $action);
        }
        unset($player);
        bjt_advance($state, $live);
        bjt_save($table, $state);
        return bjt_view($row, $state, $members, $id);
    });
}
