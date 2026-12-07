<?php
if (!defined('SV')) { http_response_code(404); exit; }
require_once __DIR__ . '/volley.php';

function volley_room_user(): int {
    try {
        return (int)(current_user()['id'] ?? 0);
    } catch (Throwable $e) {
        error_log('Beach Volley reward account: ' . $e->getMessage());
        return 0;
    }
}

/**
 * Observe the header of a Unity MatchSession State packet which the relay accepted
 * from the host. A guest's transport ID is not their seat: the host can move guests
 * between teams in the lobby. In this protocol seat 0 is the host, seats 0–1
 * are blue and 2–3 are coral.
 */
function volley_room_observe(array &$room, int $peer, string $binary, float $time): void {
    if (strlen($binary) < 18 || ord($binary[0]) !== 4) return;
    $snapshot = unpack('Cseat/Cphase/Vround/vblue/vcoral/Cserver/Ctarget', $binary, 1);
    $round = $snapshot['round'];
    $seat = $snapshot['seat'];
    $phase = $snapshot['phase'];
    if ($round < 1 || $seat < 1 || $seat > 3 || $phase < 1 || $phase > 4) return;
    $target = $snapshot['target'];
    $blue = $snapshot['blue'];
    $coral = $snapshot['coral'];
    $match = $room['rewardMatch'] ?? null;
    if (!$match || $round > $match['round']) {
        if ($phase !== 1 || $blue !== 0 || $coral !== 0 || !in_array($target, [7, 11, 15, 21], true)) return;
        $match = ['round' => $round, 'target' => $target, 'started' => $time, 'seats' => [],
            'blue' => 0, 'coral' => 0, 'updates' => 0, 'finish' => [], 'paid' => false];
    }
    if ($round !== $match['round'] || $target !== $match['target'] || $match['paid']) return;
    if ($blue === 0 && $coral === 0 && $time - $match['started'] <= 10) {
        $match['seats'][$peer] = $seat;
    }
    if ($blue >= $match['blue'] && $coral >= $match['coral']) {
        if ($blue > $match['blue'] || $coral > $match['coral']) $match['updates']++;
        $match['blue'] = $blue;
        $match['coral'] = $coral;
    }
    if ($phase === 4 && $blue === $match['blue'] && $coral === $match['coral']
        && max($blue, $coral) >= $target && abs($blue - $coral) >= 2
        && $match['updates'] >= 3 && $time - $match['started'] >= 15
        && ($match['seats'][$peer] ?? null) === $seat && !isset($match['finish'][$peer])) {
        $match['finish'][$peer] = $room['peers'][$peer]['next'];
    }
    $room['rewardMatch'] = $match;
}

function volley_room_settle(array &$room, float $time): void {
    $match = $room['rewardMatch'] ?? null;
    $key = $room['rewardKey'] ?? '';
    $host = $room['peers'][0]['user'] ?? 0;
    if (!$key || !$host || !$match || $match['paid'] || !$match['finish']) return;
    $teams = [[$host], []];
    $confirmedOpponent = false;
    foreach ($match['finish'] as $peer => $lastPacket) {
        $player = $room['peers'][$peer] ?? null;
        $id = $player['user'] ?? 0;
        if (!$id || $id === $host || !empty($player['removed']) || $time - $player['seen'] > 12) continue;
        $team = intdiv($match['seats'][$peer], 2);
        $teams[$team][] = $id;
        if ($team === 1 && ($player['received'] ?? 0) >= $lastPacket) $confirmedOpponent = true;
    }
    if (!$confirmedOpponent) return;
    $winner = $match['blue'] > $match['coral'] ? 0 : 1;
    $winners = array_diff($teams[$winner], $teams[1 - $winner]);
    try {
        volley_pay_winners($key, $match['round'], $winners);
        $room['rewardMatch']['paid'] = true;
    } catch (Throwable $e) {
        error_log('Beach Volley reward: ' . $e->getMessage());
    }
}
