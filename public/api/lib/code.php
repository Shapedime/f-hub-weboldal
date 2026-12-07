<?php
if (!defined('SV')) { http_response_code(404); exit; }

/** Challenge id => reward. The statements and tests live in the browser app. */
function code_catalog(): array {
    $catalog = [];
    for ($i = 1; $i <= 10; $i++) $catalog[sprintf('b%02d', $i)] = 50;
    for ($i = 1; $i <= 5; $i++) $catalog[sprintf('m%02d', $i)] = 150;
    for ($i = 1; $i <= 3; $i++) $catalog[sprintf('h%02d', $i)] = 400;
    $catalog['pro'] = 2500;
    return $catalog;
}

function api_code_status(): array {
    $user = require_user();
    $rows = q('SELECT challenge, code, reward, created_at FROM code_solutions WHERE user_id = ?', [$user['id']])->fetchAll();
    $solved = [];
    foreach ($rows as $r) $solved[$r['challenge']] = ['code' => $r['code'], 'reward' => (int)$r['reward'], 'at' => (int)$r['created_at']];
    $solvers = [];
    foreach (q('SELECT challenge, COUNT(*) AS n FROM code_solutions GROUP BY challenge')->fetchAll() as $r) $solvers[$r['challenge']] = (int)$r['n'];
    return ['solved' => (object)$solved, 'solvers' => (object)$solvers, 'rewards' => code_catalog()];
}

function api_code_solve(): array {
    $user = require_user();
    rate_limit('code:' . $user['id'], 30, 600);
    $challenge = str_in('challenge', 8);
    $code = (string)(body()['code'] ?? '');
    $catalog = code_catalog();
    if (!isset($catalog[$challenge])) fail('Ismeretlen feladat.', 404);
    if (trim($code) === '' || strlen($code) > 20000) fail('Érvénytelen megoldás.');
    $id = (int)$user['id'];
    return tx(function () use ($id, $challenge, $code, $catalog) {
        $reward = $catalog[$challenge];
        $stmt = q('INSERT OR IGNORE INTO code_solutions (user_id, challenge, code, reward, created_at) VALUES (?, ?, ?, ?, ?)', [$id, $challenge, $code, $reward, now()]);
        if ($stmt->rowCount() !== 1) {
            q('UPDATE code_solutions SET code = ? WHERE user_id = ? AND challenge = ?', [$code, $id, $challenge]);
            return ['reward' => 0, 'already' => true, 'balance' => (int)reload_user($id)['coins']];
        }
        $balance = ledger($id, $reward, 'code', 'Programozási feladat: ' . $challenge);
        grant($id, 'coder');
        $done = q('SELECT challenge FROM code_solutions WHERE user_id = ?', [$id])->fetchAll(PDO::FETCH_COLUMN);
        $count = function ($prefix) use ($done) { return count(array_filter($done, function ($c) use ($prefix) { return $c[0] === $prefix && $c !== 'pro'; })); };
        if ($count('b') >= 10) grant($id, 'all_beginner');
        if ($count('m') >= 5) grant($id, 'all_medium');
        if ($challenge === 'pro') {
            grant($id, 'pro_coder');
            system_chat('🧠 ' . reload_user($id)['display_name'] . ' megoldotta az ULTRA GIGA MEGA PRO programozási feladatot!');
        }
        return ['reward' => $reward, 'already' => false, 'balance' => (int)reload_user($id)['coins']];
    });
}
