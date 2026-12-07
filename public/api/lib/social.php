<?php
if (!defined('SV')) { http_response_code(404); exit; }

function chat_row(array $r): array {
    return [
        'id' => (int)$r['id'], 'kind' => $r['kind'], 'body' => $r['deleted'] ? '' : $r['body'], 'deleted' => (bool)$r['deleted'],
        'at' => (int)$r['created_at'],
        'user' => $r['uid'] ? ['id' => (int)$r['uid'], 'username' => $r['username'], 'displayName' => $r['display_name'], 'role' => $r['role'],
            'accent' => $r['accent'], 'avatar' => $r['avatar_ver'] ? 'api/index.php?a=avatar&id=' . $r['uid'] . '&v=' . $r['avatar_ver'] : ''] : null,
    ];
}

const CHAT_SELECT = 'SELECT c.*, u.id AS uid, u.username, u.display_name, u.role, u.accent, u.avatar_ver FROM chat c LEFT JOIN users u ON u.id = c.user_id';

function notification_row(array $n): array {
    return ['id' => (int)$n['id'], 'kind' => $n['kind'], 'title' => $n['title'], 'body' => $n['body'], 'link' => $n['link'], 'read' => (bool)$n['read'], 'at' => (int)$n['created_at']];
}

/**
 * The heartbeat every signed-in page polls: new chat messages, deleted ones,
 * new notifications, who is online and the current balance.
 */
function api_sync(): array {
    $user = require_user();
    $b = body();
    $after = isset($b['after']) && is_int($b['after']) ? $b['after'] : -1;
    $nAfter = isset($b['nAfter']) && is_int($b['nAfter']) ? $b['nAfter'] : -1;
    if ($after < 0) $messages = array_reverse(q(CHAT_SELECT . ' ORDER BY c.id DESC LIMIT 60')->fetchAll());
    else $messages = q(CHAT_SELECT . ' WHERE c.id > ? ORDER BY c.id LIMIT 100', [$after])->fetchAll();
    $deleted = $after >= 0 ? q('SELECT id FROM chat WHERE deleted = 1 AND id > ? ORDER BY id DESC LIMIT 50', [max(0, $after - 200)])->fetchAll(PDO::FETCH_COLUMN) : [];
    if ($nAfter < 0) $notes = q('SELECT * FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 30', [$user['id']])->fetchAll();
    else $notes = q('SELECT * FROM notifications WHERE user_id = ? AND id > ? ORDER BY id', [$user['id'], $nAfter])->fetchAll();
    $online = q('SELECT * FROM users WHERE last_seen > ? AND banned = 0 ORDER BY last_seen DESC LIMIT 100', [now() - 60])->fetchAll();
    $unread = (int)one('SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND read = 0', [$user['id']])['n'];
    return [
        'user' => self_user(reload_user((int)$user['id'])),
        'messages' => array_map('chat_row', $messages),
        'deleted' => array_map('intval', $deleted),
        'notifications' => array_map('notification_row', $notes),
        'unread' => $unread,
        'online' => array_map('public_user', $online),
        'announcement' => setting('announcement', ''),
    ];
}

function api_chat_send(): array {
    $user = require_user();
    if ((int)$user['muted_until'] > now()) fail('Le vagy némítva a chatben ' . date('H:i', (int)$user['muted_until']) . '-ig.', 403);
    rate_limit('chat:' . $user['id'], 8, 10, 'Lassabban írj, kérlek!');
    $text = str_in('body', 500);
    $text = preg_replace('/[\x00-\x09\x0B-\x1F\x7F]/u', '', $text);
    if ($text === '' || $text === null) fail('Üres üzenet.');
    q("INSERT INTO chat (user_id, kind, body, created_at) VALUES (?, 'user', ?, ?)", [$user['id'], $text, now()]);
    $id = (int)db()->lastInsertId();
    grant((int)$user['id'], 'chatter');
    // @mentions notify the mentioned players.
    if (preg_match_all('/@([\p{L}\p{N}_.\-]{3,20})/u', $text, $m)) {
        foreach (array_slice(array_unique($m[1]), 0, 5) as $name) {
            $target = one('SELECT id FROM users WHERE username = ?', [$name]);
            if ($target && (int)$target['id'] !== (int)$user['id'])
                notify((int)$target['id'], 'mention', '💬 ' . $user['display_name'] . ' megemlített a chatben', mb_substr($text, 0, 140), '#/chat');
        }
    }
    if (random_int(1, 50) === 1) q('DELETE FROM chat WHERE id < (SELECT MAX(id) - 5000 FROM chat)');
    return ['message' => chat_row(one(CHAT_SELECT . ' WHERE c.id = ?', [$id]))];
}

function api_chat_delete(): array {
    $user = require_user();
    $id = int_in('id', 1, PHP_INT_MAX);
    $msg = one('SELECT * FROM chat WHERE id = ?', [$id]);
    if (!$msg) fail('Nincs ilyen üzenet.', 404);
    if ($user['role'] !== 'admin' && (int)$msg['user_id'] !== (int)$user['id']) fail('Ezt az üzenetet nem törölheted.', 403);
    q('UPDATE chat SET deleted = 1 WHERE id = ?', [$id]);
    return ['ok' => true];
}

function api_chat_history(): array {
    require_user();
    $before = int_in('before', 1, PHP_INT_MAX);
    $rows = array_reverse(q(CHAT_SELECT . ' WHERE c.id < ? ORDER BY c.id DESC LIMIT 60', [$before])->fetchAll());
    return ['messages' => array_map('chat_row', $rows)];
}

function api_notifications_list(): array {
    $user = require_user();
    $rows = q('SELECT * FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 50', [$user['id']])->fetchAll();
    return ['notifications' => array_map('notification_row', $rows)];
}

function api_notifications_read(): array {
    $user = require_user();
    q('UPDATE notifications SET read = 1 WHERE user_id = ? AND read = 0', [$user['id']]);
    return ['ok' => true];
}
