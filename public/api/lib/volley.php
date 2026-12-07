<?php
if (!defined('SV')) { http_response_code(404); exit; }

const VOLLEY_CHAPTER_REWARDS = [500, 1000, 2000, 5000, 10000];
const VOLLEY_WIN_REWARD = 200;
const VOLLEY_DAILY_LIMIT = 1000;

function volley_rules(): array {
    return ['chapters' => VOLLEY_CHAPTER_REWARDS, 'onlineWin' => VOLLEY_WIN_REWARD, 'onlineDaily' => VOLLEY_DAILY_LIMIT];
}

function volley_status(int $id): array {
    return [
        'claimed' => (int)one('SELECT COUNT(*) AS n FROM volley_story WHERE user_id = ?', [$id])['n'],
        'onlineToday' => (int)one('SELECT COALESCE(SUM(reward), 0) AS n FROM volley_wins WHERE user_id = ? AND day = ?', [$id, today()])['n'],
        'balance' => (int)reload_user($id)['coins'],
    ];
}

function api_volley_status(): array {
    $user = current_user();
    return ['rules' => volley_rules(), 'progress' => $user ? volley_status((int)$user['id']) : null];
}

/** The WebGL story save is local. Each chapter pays at most once per signed-in account. */
function api_volley_story(): array {
    $id = (int)require_user()['id'];
    rate_limit('volley-story:' . $id, 12, 60);
    $completed = int_in('completed', 1, count(VOLLEY_CHAPTER_REWARDS));
    return tx(function () use ($id, $completed) {
        $reward = 0;
        for ($chapter = 1; $chapter <= $completed; $chapter++) {
            $amount = VOLLEY_CHAPTER_REWARDS[$chapter - 1];
            $insert = q('INSERT OR IGNORE INTO volley_story (user_id, chapter, reward, created_at) VALUES (?, ?, ?, ?)',
                [$id, $chapter, $amount, now()]);
            if (!$insert->rowCount()) continue;
            ledger($id, $amount, 'volley', 'Beach Volley · ' . $chapter . '. fejezet');
            $reward += $amount;
        }
        if ($reward) notify($id, 'reward', 'Beach Volley sztorijutalom', '+' . $reward . ' Dime', '#/jatekok');
        return ['reward' => $reward, 'progress' => volley_status($id)];
    });
}

/** Called by the room relay, never by a public award endpoint. */
function volley_pay_winners(string $room, int $round, array $winners): void {
    tx(function () use ($room, $round, $winners) {
        $day = today();
        foreach (array_unique($winners) as $id) {
            $user = one('SELECT banned FROM users WHERE id = ?', [$id]);
            if (!$user || $user['banned']) continue;
            $earned = (int)one('SELECT COALESCE(SUM(reward), 0) AS n FROM volley_wins WHERE user_id = ? AND day = ?', [$id, $day])['n'];
            $amount = min(VOLLEY_WIN_REWARD, max(0, VOLLEY_DAILY_LIMIT - $earned));
            $insert = q('INSERT OR IGNORE INTO volley_wins (user_id, room, round, day, reward) VALUES (?, ?, ?, ?, ?)',
                [$id, $room, $round, $day, $amount]);
            if (!$insert->rowCount() || !$amount) continue;
            ledger($id, $amount, 'volley', 'Beach Volley · online győzelem');
            notify($id, 'reward', 'Beach Volley győzelem', '+' . $amount . ' Dime', '#/jatekok');
        }
    });
}
