<?php
if (!defined('SV')) { http_response_code(404); exit; }

/**
 * Per game: minimum run time, maximum plausible score per second, reward per point,
 * the most one run can pay and the daily ceiling.
 */
function arcade_games(): array {
    return [
        'reflex' => ['min' => 29, 'rate' => 5, 'per' => 2, 'run' => 120, 'daily' => 400],
        'drop' => ['min' => 1.5, 'rate' => 8, 'per' => 0.5, 'run' => 150, 'daily' => 400],
        'memory' => ['min' => 3, 'rate' => 150, 'per' => 0.1, 'run' => 120, 'daily' => 400],
    ];
}

function api_arcade_start(): array {
    $user = require_user();
    rate_limit('arcade:' . $user['id'], 30, 600, 'Túl sok játék rövid idő alatt, pihenj egy kicsit!');
    $game = str_in('game', 12);
    $mode = str_in('mode', 30, false);
    if (!isset(arcade_games()[$game])) fail('Ismeretlen játék.', 404);
    $modes = [
        'reflex' => ['reflex-focus', 'reflex-rush', 'reflex-decoys'],
        'drop' => ['drop-meteor', 'drop-drift', 'drop-lanes'],
        'memory' => ['memory-sprint', 'memory-shift', 'memory-deep'],
    ];
    if ($mode !== '' && !in_array($mode, $modes[$game], true)) fail('Ismeretlen játékmód.', 404);
    $token = bin2hex(random_bytes(16));
    q('DELETE FROM arcade_runs WHERE user_id = ? AND finished = 0 AND started_at < ?', [$user['id'], microtime(true) - 86400]);
    q('INSERT INTO arcade_runs (token, user_id, game, mode, started_at) VALUES (?, ?, ?, ?, ?)', [$token, $user['id'], $game, $mode, microtime(true)]);
    return ['token' => $token];
}

function api_arcade_finish(): array {
    $user = require_user();
    $token = str_in('token', 64);
    $score = int_in('score', 0, 100000);
    $id = (int)$user['id'];
    return tx(function () use ($id, $token, $score) {
        $run = one('SELECT * FROM arcade_runs WHERE token = ? AND user_id = ?', [$token, $id]);
        if (!$run || $run['finished']) fail('Ez a játékmenet már lezárult.', 409);
        $rules = arcade_games()[$run['game']];
        $elapsed = microtime(true) - (float)$run['started_at'];
        if ($elapsed < $rules['min']) fail('Túl rövid játékmenet.', 400);
        $score = min($score, (int)floor($elapsed * $rules['rate']));
        $day = today();
        $daily = one('SELECT earned, best FROM arcade_daily WHERE user_id = ? AND game = ? AND day = ?', [$id, $run['game'], $day]);
        $earned = $daily ? (int)$daily['earned'] : 0;
        $reward = (int)min(floor($score * $rules['per']), $rules['run'], max(0, $rules['daily'] - $earned));
        q('UPDATE arcade_runs SET finished = 1, score = ?, reward = ? WHERE token = ?', [$score, $reward, $token]);
        q('INSERT OR REPLACE INTO arcade_daily (user_id, game, day, earned, best) VALUES (?, ?, ?, ?, ?)',
            [$id, $run['game'], $day, $earned + $reward, max($score, $daily ? (int)$daily['best'] : 0)]);
        $balance = $reward > 0 ? ledger($id, $reward, 'arcade', 'Arcade: ' . $run['game']) : (int)reload_user($id)['coins'];
        $games = q('SELECT DISTINCT game FROM arcade_runs WHERE user_id = ? AND reward > 0', [$id])->fetchAll(PDO::FETCH_COLUMN);
        if (count($games) >= 3) grant($id, 'arcade');
        return ['score' => $score, 'reward' => $reward, 'balance' => $balance, 'dailyLeft' => max(0, $rules['daily'] - $earned - $reward)];
    });
}

function api_arcade_status(): array {
    $user = require_user();
    $out = [];
    foreach (arcade_games() as $game => $rules) {
        $daily = one('SELECT earned, best FROM arcade_daily WHERE user_id = ? AND game = ? AND day = ?', [$user['id'], $game, today()]);
        $best = one('SELECT MAX(score) AS b FROM arcade_runs WHERE user_id = ? AND game = ?', [$user['id'], $game]);
        $top = one('SELECT u.display_name, r.score FROM arcade_runs r JOIN users u ON u.id = r.user_id WHERE r.game = ? ORDER BY r.score DESC LIMIT 1', [$game]);
        $out[$game] = [
            'dailyLeft' => max(0, $rules['daily'] - ($daily ? (int)$daily['earned'] : 0)),
            'daily' => $rules['daily'],
            'best' => (int)($best['b'] ?? 0),
            'record' => $top ? ['name' => $top['display_name'], 'score' => (int)$top['score']] : null,
        ];
    }
    return ['games' => $out];
}
