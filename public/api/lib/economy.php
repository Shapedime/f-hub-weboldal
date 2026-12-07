<?php
if (!defined('SV')) { http_response_code(404); exit; }

function api_economy_daily(): array {
    $user = require_user();
    $result = tx(function () use ($user) {
        $fresh = reload_user((int)$user['id']);
        $day = today();
        if ($fresh['daily_last'] === $day) fail('A mai bónuszt már felvetted. Gyere vissza holnap!', 409);
        $yesterday = (new DateTime('yesterday', new DateTimeZone('Europe/Budapest')))->format('Y-m-d');
        $streak = $fresh['daily_last'] === $yesterday ? (int)$fresh['daily_streak'] + 1 : 1;
        $base = max(0, (int)setting('daily_base', '200'));
        $amount = $base + min($streak - 1, 6) * 50;
        q('UPDATE users SET daily_last = ?, daily_streak = ? WHERE id = ?', [$day, $streak, $user['id']]);
        $balance = ledger((int)$user['id'], $amount, 'daily', $streak . '. nap');
        if ($streak >= 7) grant((int)$user['id'], 'daily_7');
        return ['amount' => $amount, 'streak' => $streak, 'balance' => $balance];
    });
    $result['user'] = self_user(reload_user((int)$user['id']));
    return $result;
}

function api_economy_leaderboard(): array {
    require_user();
    $rich = q('SELECT * FROM users WHERE banned = 0 ORDER BY coins DESC, id LIMIT 25')->fetchAll();
    $coders = q('SELECT u.*, COUNT(c.challenge) AS solved, SUM(c.reward) AS earned FROM users u JOIN code_solutions c ON c.user_id = u.id
        WHERE u.banned = 0 GROUP BY u.id ORDER BY solved DESC, earned DESC LIMIT 25')->fetchAll();
    $winners = q('SELECT * FROM users WHERE banned = 0 AND biggest_win > 0 ORDER BY biggest_win DESC LIMIT 25')->fetchAll();
    $volley = q('SELECT u.*, COUNT(*) AS victories FROM volley_wins v JOIN users u ON u.id = v.user_id
        WHERE u.banned = 0 GROUP BY u.id ORDER BY victories DESC, u.id LIMIT 25')->fetchAll();
    return [
        'rich' => array_map(function ($u) { return public_user($u) + ['value' => (int)$u['coins']]; }, $rich),
        'coders' => array_map(function ($u) { return public_user($u) + ['value' => (int)$u['solved']]; }, $coders),
        'winners' => array_map(function ($u) { return public_user($u) + ['value' => (int)$u['biggest_win']]; }, $winners),
        'volley' => array_map(function ($u) { return public_user($u) + ['value' => (int)$u['victories']]; }, $volley),
    ];
}

/** Everyone, for the member list and @mentions. */
function api_economy_users(): array {
    require_user();
    $rows = q('SELECT * FROM users WHERE banned = 0 ORDER BY last_seen DESC LIMIT 300')->fetchAll();
    return ['users' => array_map('public_user', $rows)];
}
