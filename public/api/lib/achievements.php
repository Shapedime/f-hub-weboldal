<?php
if (!defined('SV')) { http_response_code(404); exit; }
require_once __DIR__ . '/shop.php';

function achievement_progress(int $id): array {
    $items = array_keys(shop_catalog());
    $placeholders = implode(',', array_fill(0, count($items), '?'));
    $row = one("SELECT
        (SELECT COUNT(*) FROM volley_story WHERE user_id = ?) AS chapters,
        (SELECT COUNT(*) FROM volley_wins WHERE user_id = ?) AS wins,
        (SELECT COUNT(*) FROM shop_items WHERE user_id = ? AND item IN ($placeholders)) AS owned,
        (SELECT COUNT(*) FROM shop_items WHERE user_id = ? AND payer_id = ? AND item IN ($placeholders)) AS bought,
        (SELECT COUNT(*) FROM shop_items WHERE payer_id = ? AND user_id <> ? AND item IN ($placeholders)) AS gifts,
        (SELECT COUNT(DISTINCT mode) FROM arcade_runs WHERE user_id = ? AND finished = 1 AND mode <> '' AND score > 0) AS modes",
        array_merge([$id, $id, $id], $items, [$id, $id], $items, [$id, $id], $items, [$id]));
    return [
        'volley_first_chapter' => [(int)$row['chapters'], 1], 'volley_all_chapters' => [(int)$row['chapters'], 5],
        'volley_first_win' => [(int)$row['wins'], 1], 'volley_ten_wins' => [(int)$row['wins'], 10],
        'shop_first' => [(int)$row['bought'], 1], 'shop_three' => [(int)$row['owned'], 3],
        'shop_all' => [(int)$row['owned'], count(shop_catalog())], 'shop_gift' => [(int)$row['gifts'], 1],
        'arcade_variants' => [(int)$row['modes'], 3],
    ];
}

function achievement_view(int $id): array {
    $earned = [];
    foreach (q('SELECT code, created_at FROM achievements WHERE user_id = ?', [$id])->fetchAll() as $row) {
        $earned[$row['code']] = (int)$row['created_at'];
    }
    $progress = achievement_progress($id);
    $list = [];
    foreach (achievement_list() as $code => $data) {
        list($icon, $title, $description, $bonus) = $data;
        $goal = $progress[$code] ?? null;
        $list[] = ['code' => $code, 'icon' => $icon, 'title' => $title, 'description' => $description, 'bonus' => $bonus,
            'at' => $earned[$code] ?? null, 'progress' => $goal ? min($goal[0], $goal[1]) : null,
            'target' => $goal[1] ?? null, 'claimable' => $goal && $goal[0] >= $goal[1] && !isset($earned[$code])];
    }
    return ['items' => $list, 'balance' => (int)reload_user($id)['coins']];
}

function api_achievements_status(): array {
    return achievement_view((int)require_user()['id']);
}

function api_achievements_claim(): array {
    $id = (int)require_user()['id'];
    $code = str_in('code', 40);
    return tx(function () use ($id, $code) {
        $goal = achievement_progress($id)[$code] ?? null;
        if (!$goal) fail('Ez a mérföldkő nem vehető át kézzel.', 404);
        if ($goal[0] < $goal[1]) fail('Ehhez még nem érted el a célt.', 409);
        grant($id, $code);
        return achievement_view($id);
    });
}
