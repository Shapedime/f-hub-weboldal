<?php
if (!defined('SV')) { http_response_code(404); exit; }

function api_avatar(): void {
    $id = (int)($_GET['id'] ?? 0);
    $row = one('SELECT avatar, avatar_type FROM users WHERE id = ? AND avatar IS NOT NULL', [$id]);
    if (!$row) { http_response_code(404); exit; }
    header('Content-Type: ' . $row['avatar_type']);
    header('Cache-Control: public, max-age=31536000, immutable');
    header("Content-Security-Policy: default-src 'none'");
    echo $row['avatar'];
    exit;
}

function api_profile_get(): array {
    $viewer = require_user();
    $body = body();
    if (isset($body['username'])) $user = one('SELECT * FROM users WHERE username = ?', [str_in('username', 40)]);
    else $user = one('SELECT * FROM users WHERE id = ?', [int_in('id', 1, PHP_INT_MAX)]);
    if (!$user) fail('Nincs ilyen felhasználó.', 404);
    $own = (int)$user['id'] === (int)$viewer['id'];
    $achievements = q('SELECT code, created_at FROM achievements WHERE user_id = ? ORDER BY created_at', [$user['id']])->fetchAll();
    $solved = q('SELECT challenge, created_at FROM code_solutions WHERE user_id = ?', [$user['id']])->fetchAll();
    $rank = (int)one('SELECT COUNT(*) + 1 AS r FROM users WHERE coins > ? AND banned = 0', [$user['coins']])['r'];
    $profile = public_user($user) + [
        'bio' => $user['bio'],
        'coins' => (int)$user['coins'],
        'rank' => $rank,
        'joined' => (int)$user['created_at'],
        'lastSeen' => (int)$user['last_seen'],
        'stats' => [
            'wagered' => (int)$user['wagered'],
            'won' => (int)$user['won'],
            'biggestWin' => (int)$user['biggest_win'],
            'rounds' => (int)$user['rounds'],
            'solved' => count($solved),
            'streak' => (int)$user['daily_streak'],
        ],
        'achievements' => array_map(function ($a) { return ['code' => $a['code'], 'at' => (int)$a['created_at']]; }, $achievements),
        'solved' => array_map(function ($s) { return $s['challenge']; }, $solved),
        'own' => $own,
    ];
    return ['profile' => $profile];
}

function api_profile_update(): array {
    $user = require_user();
    $display = str_in('displayName', 32);
    $bio = str_in('bio', 280, false);
    $accent = str_in('accent', 7);
    if (!preg_match('/\A#[0-9a-fA-F]{6}\z/', $accent)) fail('Érvénytelen szín.');
    if (preg_match('/[\x00-\x1F\x7F]/u', $display)) fail('Érvénytelen név.');
    $fields = [$display, $bio, strtolower($accent)];
    $sql = 'UPDATE users SET display_name = ?, bio = ?, accent = ?';
    $body = body();
    if (isset($body['username']) && $body['username'] !== $user['username']) {
        require_once __DIR__ . '/auth.php';
        $username = str_in('username', 20);
        valid_username($username);
        $taken = one('SELECT id FROM users WHERE username = ? AND id != ?', [$username, $user['id']]);
        if ($taken) fail('Ez a felhasználónév már foglalt.', 409);
        $sql .= ', username = ?';
        $fields[] = $username;
    }
    $fields[] = $user['id'];
    q($sql . ' WHERE id = ?', $fields);
    return ['user' => self_user(reload_user((int)$user['id']))];
}

function api_profile_avatar(): array {
    $user = require_user();
    rate_limit('avatar:' . $user['id'], 10, 600);
    $data = (string)(body()['image'] ?? '');
    if ($data === '') {
        q('UPDATE users SET avatar = NULL, avatar_type = NULL, avatar_ver = 0 WHERE id = ?', [$user['id']]);
        return ['user' => self_user(reload_user((int)$user['id']))];
    }
    if (!preg_match('#\Adata:(image/(?:webp|png|jpeg));base64,([A-Za-z0-9+/=]+)\z#', $data, $m)) fail('Csak WebP, PNG vagy JPEG kép tölthető fel.');
    $binary = base64_decode($m[2], true);
    if ($binary === false || strlen($binary) > 120000) fail('A kép túl nagy (max. 120 KB).');
    $info = function_exists('getimagesizefromstring') ? @getimagesizefromstring($binary) : [1, 1, 'mime' => $m[1]];
    if (!$info || $info['mime'] !== $m[1] || $info[0] > 1024 || $info[1] > 1024) fail('Érvénytelen kép.');
    $stmt = db()->prepare('UPDATE users SET avatar = ?, avatar_type = ?, avatar_ver = avatar_ver + 1 WHERE id = ?');
    $stmt->bindValue(1, $binary, PDO::PARAM_LOB);
    $stmt->bindValue(2, $m[1]);
    $stmt->bindValue(3, (int)$user['id'], PDO::PARAM_INT);
    $stmt->execute();
    grant((int)$user['id'], 'portrait');
    return ['user' => self_user(reload_user((int)$user['id']))];
}

function api_profile_password(): array {
    $user = require_user();
    rate_limit('password:' . $user['id'], 8, 600);
    $old = (string)(body()['current'] ?? '');
    $new = (string)(body()['password'] ?? '');
    if (!empty($user['password_hash']) && !password_verify($old, $user['password_hash'])) fail('A jelenlegi jelszó hibás.', 401);
    if (strlen($new) < 8 || strlen($new) > 200) fail('Az új jelszó legalább 8 karakter legyen.');
    q('UPDATE users SET password_hash = ? WHERE id = ?', [password_hash($new, PASSWORD_DEFAULT), $user['id']]);
    // Sign out every other device.
    $token = $_COOKIE[SV_SESSION_COOKIE] ?? '';
    q('DELETE FROM sessions WHERE user_id = ? AND token_hash != ?', [$user['id'], hash('sha256', (string)$token)]);
    return ['ok' => true];
}

function api_profile_transactions(): array {
    $user = require_user();
    $rows = q('SELECT id, delta, balance, reason, note, created_at FROM transactions WHERE user_id = ? ORDER BY id DESC LIMIT 60', [$user['id']])->fetchAll();
    return ['transactions' => array_map(function ($r) {
        return ['id' => (int)$r['id'], 'delta' => (int)$r['delta'], 'balance' => (int)$r['balance'], 'reason' => $r['reason'], 'note' => $r['note'], 'at' => (int)$r['created_at']];
    }, $rows)];
}

function api_profile_transfer(): array {
    $user = require_user();
    rate_limit('transfer:' . $user['id'], 10, 3600, 'Óránként legfeljebb 10 utalás engedélyezett.');
    $to = one('SELECT * FROM users WHERE username = ? AND banned = 0', [str_in('to', 40)]);
    $amount = int_in('amount', 1, 50000);
    $note = str_in('note', 80, false);
    if (!$to) fail('Nincs ilyen felhasználó.', 404);
    if ((int)$to['id'] === (int)$user['id']) fail('Magadnak nem küldhetsz.');
    $balance = tx(function () use ($user, $to, $amount, $note) {
        $balance = ledger((int)$user['id'], -$amount, 'transfer_out', 'Küldés: ' . $to['username'] . ($note ? ' – ' . $note : ''));
        ledger((int)$to['id'], $amount, 'transfer_in', 'Ajándék: ' . $user['username'] . ($note ? ' – ' . $note : ''));
        notify((int)$to['id'], 'gift', '🎁 ' . $user['display_name'] . ' küldött ' . $amount . ' Dime-ot!', $note, '#/profil');
        grant((int)$user['id'], 'generous');
        return $balance;
    });
    return ['balance' => $balance];
}
