<?php
if (!defined('SV')) { http_response_code(404); exit; }
require_once __DIR__ . '/system.php';

function admin_user_row(array $u): array {
    return self_user($u) + [
        'banned' => (bool)$u['banned'], 'created' => (int)$u['created_at'], 'lastSeen' => (int)$u['last_seen'],
        'wagered' => (int)$u['wagered'], 'won' => (int)$u['won'], 'rounds' => (int)$u['rounds'],
        'solved' => (int)one('SELECT COUNT(*) AS n FROM code_solutions WHERE user_id = ?', [$u['id']])['n'],
    ];
}

function api_admin_overview(): array {
    require_admin();
    $casino = one("SELECT COALESCE(SUM(wagered), 0) AS w, COALESCE(SUM(won), 0) AS r, COALESCE(SUM(rounds), 0) AS n FROM users");
    return [
        'health' => api_health(),
        'users' => (int)one('SELECT COUNT(*) AS n FROM users')['n'],
        'online' => (int)one('SELECT COUNT(*) AS n FROM users WHERE last_seen > ?', [now() - 60])['n'],
        'newToday' => (int)one('SELECT COUNT(*) AS n FROM users WHERE created_at > ?', [strtotime('today')])['n'],
        'circulation' => (int)one('SELECT COALESCE(SUM(coins), 0) AS n FROM users')['n'],
        'casino' => ['wagered' => (int)$casino['w'], 'returned' => (int)$casino['r'], 'rounds' => (int)$casino['n']],
        'messages' => (int)one('SELECT COUNT(*) AS n FROM chat')['n'],
        'solutions' => (int)one('SELECT COUNT(*) AS n FROM code_solutions')['n'],
        'settings' => [
            'googleClientId' => setting('google_client_id', ''),
            'startingCoins' => (int)setting('starting_coins', '1000'),
            'dailyBase' => (int)setting('daily_base', '200'),
            'announcement' => setting('announcement', ''),
        ],
    ];
}

function api_admin_users(): array {
    require_admin();
    $search = str_in('search', 60, false);
    if ($search !== '') {
        $like = '%' . str_replace(['%', '_'], ['\\%', '\\_'], $search) . '%';
        $rows = q("SELECT * FROM users WHERE username LIKE ? ESCAPE '\\' OR display_name LIKE ? ESCAPE '\\' OR email LIKE ? ESCAPE '\\' ORDER BY id DESC LIMIT 100", [$like, $like, $like])->fetchAll();
    } else {
        $rows = q('SELECT * FROM users ORDER BY last_seen DESC LIMIT 100')->fetchAll();
    }
    return ['users' => array_map('admin_user_row', $rows)];
}

function api_admin_adjust(): array {
    $admin = require_admin();
    $id = int_in('id', 1, PHP_INT_MAX);
    $delta = int_in('delta', -100000000, 100000000);
    $reason = str_in('reason', 100, false);
    $target = one('SELECT * FROM users WHERE id = ?', [$id]);
    if (!$target) fail('Nincs ilyen felhasználó.', 404);
    if ($delta === 0) fail('Adj meg nullától eltérő összeget.');
    tx(function () use ($id, $delta, $reason, $admin, $target) {
        if ($delta < 0) $delta = -min(-$delta, (int)reload_user($id)['coins']);
        ledger($id, $delta, 'admin', $reason !== '' ? $reason : 'Admin módosítás');
        if ($delta > 0 && $id !== (int)$admin['id'])
            notify($id, 'gift', '🎁 Az admintól kaptál ' . $delta . ' Dime-ot!', $reason, '#/profil');
        elseif ($delta < 0 && $id !== (int)$admin['id'])
            notify($id, 'info', 'Az admin módosította az egyenlegedet (' . $delta . ' Dime).', $reason, '#/profil');
    });
    return ['user' => admin_user_row(reload_user($id))];
}

function api_admin_update(): array {
    $admin = require_admin();
    $id = int_in('id', 1, PHP_INT_MAX);
    $target = one('SELECT * FROM users WHERE id = ?', [$id]);
    if (!$target) fail('Nincs ilyen felhasználó.', 404);
    $b = body();
    if (isset($b['role'])) {
        $role = str_in('role', 10);
        if (!in_array($role, ['user', 'admin'], true)) fail('Érvénytelen szerepkör.');
        if ($id === (int)$admin['id'] && $role !== 'admin') fail('Saját magadtól nem veheted el az admin jogot.');
        q('UPDATE users SET role = ? WHERE id = ?', [$role, $id]);
    }
    if (isset($b['banned'])) {
        if ($id === (int)$admin['id']) fail('Saját magadat nem tilthatod le.');
        q('UPDATE users SET banned = ? WHERE id = ?', [$b['banned'] ? 1 : 0, $id]);
        if ($b['banned']) q('DELETE FROM sessions WHERE user_id = ?', [$id]);
    }
    if (isset($b['muteMinutes'])) {
        $minutes = int_in('muteMinutes', 0, 60 * 24 * 30);
        q('UPDATE users SET muted_until = ? WHERE id = ?', [$minutes ? now() + $minutes * 60 : 0, $id]);
        if ($minutes) notify($id, 'info', '🔇 Le lettél némítva a chatben ' . $minutes . ' percre.', '', '#/chat');
    }
    return ['user' => admin_user_row(reload_user($id))];
}

function api_admin_settings(): array {
    require_admin();
    $client = str_in('googleClientId', 200, false);
    if ($client !== '' && !preg_match('/\A[0-9A-Za-z\-]+\.apps\.googleusercontent\.com\z/', $client)) fail('Ez nem tűnik Google Client ID-nak (…apps.googleusercontent.com).');
    set_setting('google_client_id', $client);
    set_setting('starting_coins', (string)int_in('startingCoins', 0, 1000000));
    set_setting('daily_base', (string)int_in('dailyBase', 0, 100000));
    set_setting('announcement', str_in('announcement', 200, false));
    return api_admin_overview();
}

function api_admin_broadcast(): array {
    require_admin();
    $title = str_in('title', 100);
    $text = str_in('body', 300, false);
    $gift = int_in('gift', 0, 1000000);
    tx(function () use ($title, $text, $gift) {
        $ids = q('SELECT id FROM users WHERE banned = 0')->fetchAll(PDO::FETCH_COLUMN);
        foreach ($ids as $uid) {
            if ($gift > 0) ledger((int)$uid, $gift, 'admin', 'Ajándék mindenkinek: ' . $title);
            notify((int)$uid, 'broadcast', '📣 ' . $title, $text . ($gift > 0 ? ' (+' . $gift . ' Dime ajándék!)' : ''), '#/');
        }
        system_chat('📣 ' . $title . ($text !== '' ? ' – ' . $text : '') . ($gift > 0 ? ' 🎁 Mindenki kapott ' . $gift . ' Dime-ot!' : ''));
    });
    return ['ok' => true];
}

function api_admin_solutions(): array {
    require_admin();
    $rows = q('SELECT s.challenge, s.code, s.reward, s.created_at, u.username, u.display_name FROM code_solutions s JOIN users u ON u.id = s.user_id ORDER BY s.created_at DESC LIMIT 200')->fetchAll();
    return ['solutions' => array_map(function ($r) {
        return ['challenge' => $r['challenge'], 'code' => $r['code'], 'reward' => (int)$r['reward'], 'at' => (int)$r['created_at'], 'username' => $r['username'], 'displayName' => $r['display_name']];
    }, $rows)];
}
