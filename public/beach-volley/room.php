<?php
declare(strict_types=1);
define('SV', true);
require_once __DIR__ . '/../api/lib/core.php';
require_once __DIR__ . '/../api/lib/volley_room.php';
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');

function room_reply(array $data, int $status = 200): void {
    http_response_code($status);
    echo json_encode($data, JSON_INVALID_UTF8_SUBSTITUTE);
    exit;
}

if ($_SERVER['REQUEST_METHOD'] === 'GET') room_reply(['online' => true, 'version' => 1]);
if ($_SERVER['REQUEST_METHOD'] !== 'POST' || strpos($_SERVER['CONTENT_TYPE'] ?? '', 'application/json') !== 0)
    room_reply(['error' => 'Unsupported request.'], 415);

$raw = file_get_contents('php://input', false, null, 0, 24577);
if ($raw === false || strlen($raw) > 24576) room_reply(['error' => 'Request too large.'], 413);
$body = json_decode($raw, true, 12);
if (!is_array($body)) room_reply(['error' => 'Invalid request.'], 400);
$action = $body['action'] ?? '';
$code = $body['code'] ?? '';
$secret = $body['token'] ?? '';
$now = microtime(true);
$home = sys_get_temp_dir() . '/fhub-beach-volley-' . substr(hash('sha256', __DIR__), 0, 16);
if (!is_dir($home) && !@mkdir($home, 0700) && !is_dir($home)) room_reply(['error' => 'Online rooms are unavailable.'], 503);

function participant(float $time): array {
    return ['token' => bin2hex(random_bytes(24)), 'seen' => $time, 'ack' => 0, 'next' => 0, 'queue' => [],
        'user' => volley_room_user(), 'received' => 0];
}

function saveRoom($file, array $room): void {
    rewind($file);
    ftruncate($file, 0);
    fwrite($file, json_encode($room));
    fflush($file);
    fclose($file);
}

if ($action === 'create') {
    $gate = fopen($home . '/create.lock', 'c+');
    if (!$gate || !flock($gate, LOCK_EX)) room_reply(['error' => 'Online rooms are unavailable.'], 503);
    $files = glob($home . '/*.room') ?: [];
    foreach ($files as $old) {
        if (filemtime($old) >= time() - 180) continue;
        $stale = @fopen($old, 'r+');
        if ($stale && flock($stale, LOCK_EX | LOCK_NB)) {
            clearstatcache(true, $old);
            if (filemtime($old) < time() - 180) @unlink($old);
        }
        if ($stale) fclose($stale);
    }
    if (count(glob($home . '/*.room') ?: []) >= 60) room_reply(['error' => 'Too many rooms are open. Try again shortly.'], 503);
    $alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    do {
        $code = '';
        for ($i = 0; $i < 7; $i++) $code .= $alphabet[random_int(0, strlen($alphabet) - 1)];
        $file = @fopen("$home/$code.room", 'x+');
    } while (!$file && file_exists("$home/$code.room"));
    if (!$file || !flock($file, LOCK_EX)) room_reply(['error' => 'Could not create an online room.'], 503);
    $owner = participant($now);
    saveRoom($file, ['peers' => [$owner], 'nextGuest' => 0, 'rewardKey' => bin2hex(random_bytes(16))]);
    fclose($gate);
    room_reply(['code' => $code, 'id' => 0, 'token' => $owner['token']]);
}

if (!is_string($code) || !preg_match('/\A[A-HJ-NP-Z2-9]{7}\z/', $code))
    room_reply(['error' => 'Check the room code.'], 400);
$file = @fopen("$home/$code.room", 'r+');
if (!$file || !flock($file, LOCK_EX)) room_reply(['error' => 'Room not found.'], 404);
$room = json_decode(stream_get_contents($file), true);
if (!isset($room['peers'][0]) || $now - $room['peers'][0]['seen'] > 35)
    room_reply(['error' => 'This room has closed.'], 410);
$peers =& $room['peers'];
foreach ($peers as $pid => $peer) {
    if ($pid !== 0 && $now - $peer['seen'] > 20) unset($peers[$pid]);
}
if ($action === 'join') {
    if (count($peers) >= 4) room_reply(['error' => 'The room is full.'], 409);
    $index = ++$room['nextGuest'];
    $peers[$index] = participant($now);
    $token = $peers[$index]['token'];
    saveRoom($file, $room);
    room_reply(['code' => $code, 'id' => $index, 'token' => $token]);
}

$id = $body['id'] ?? -1;
if (!is_int($id) || !is_string($secret) || !isset($peers[$id]) || !hash_equals($peers[$id]['token'], $secret))
    room_reply(['error' => 'You are no longer in this room.'], 403);
if ($action === 'leave') {
    unset($peers[$id]);
    saveRoom($file, $room);
    room_reply(['closed' => true]);
}
if ($action !== 'sync') room_reply(['error' => 'Invalid request.'], 400);

$peer =& $peers[$id];
$seq = $body['seq'] ?? null;
$after = $body['after'] ?? null;
$outgoing = $body['out'] ?? null;
$kick = $body['kick'] ?? [];
if (!is_int($seq) || $seq < 1 || !is_int($after) || $after < 0 || !is_array($outgoing)
    || count($outgoing) > 24 || !is_array($kick) || count($kick) > 4)
    room_reply(['error' => 'Invalid sync.'], 400);

if ($seq > $peer['ack']) {
    foreach ($outgoing as $packet) {
        if (!is_array($packet) || count($packet) !== 2) room_reply(['error' => 'Invalid packet.'], 400);
        [$to, $data] = array_values($packet);
        if (!is_int($to) || !is_string($data) || strlen($data) > 684)
            room_reply(['error' => 'Invalid packet.'], 400);
        $binary = base64_decode($data, true);
        if ($binary === false || strlen($binary) < 1 || strlen($binary) > 512
            || ($id === 0 ? $to < 1 || !in_array(ord($binary[0]), [4, 5, 6, 7], true)
                : $to !== 0 || !in_array(ord($binary[0]), [1, 2, 3], true)))
            room_reply(['error' => 'Invalid packet.'], 400);
        if (!isset($peers[$to])) continue;
        $recipient =& $peers[$to];
        $recipient['queue'][] = [++$recipient['next'], $id, $data];
        if (count($recipient['queue']) > 96) array_shift($recipient['queue']);
        unset($recipient);
        if ($id === 0 && !empty($peer['user']) && !empty($peers[$to]['user'])) {
            volley_room_observe($room, $to, $binary, $now);
        }
    }
    if ($id === 0)
        foreach ($kick as $remove) {
            if (!is_int($remove) || $remove < 1 || !isset($peers[$remove])) continue;
            // Permit the final rejection to be read before unlinking the logical connection.
            $peers[$remove]['seen'] = $now - 17;
            $peers[$remove]['removed'] = true;
        }
    $peer['ack'] = $seq;
}
if (empty($peer['removed'])) $peer['seen'] = $now;
$peer['received'] = max($peer['received'] ?? 0, min($after, $peer['next']));
volley_room_settle($room, $now);
$peer['queue'] = array_values(array_filter($peer['queue'], static function ($msg) use ($after) { return $msg[0] > $after; }));
$result = ['ack' => $peer['ack'], 'peers' => array_values(array_keys(array_filter($peers, static function ($p) { return empty($p['removed']); }))),
    'in' => array_slice($peer['queue'], 0, 48), 'closed' => !empty($peer['removed'])];
saveRoom($file, $room);
room_reply($result);
