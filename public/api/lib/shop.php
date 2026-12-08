<?php
if (!defined('SV')) { http_response_code(404); exit; }

function shop_catalog(): array {
    return [
        'reflex-focus' => ['reflex', 'Mesterlövész', '🎯', 350, 'Kis célpontok, szűk találati zónával.'],
        'reflex-rush' => ['reflex', 'Villámrajt', '⚡', 650, 'Gyorsabban érkező és rövidebb ideig látható célpontok.'],
        'reflex-decoys' => ['reflex', 'Álcázott célok', '👁️', 950, 'A keresztes csalétek két pontot von le. A valódi célpont ér egyet.'],
        'drop-meteor' => ['drop', 'Meteorraj', '☄️', 400, 'Az akadályhullám hamarabb gyorsul fel.'],
        'drop-drift' => ['drop', 'Oldalszél', '🌬️', 700, 'Az akadályokat és a Dime-okat oldalra fújja a szél.'],
        'drop-lanes' => ['drop', 'Szűk átjáró', '🚧', 1050, 'Az akadályok egy sorban hullanak, keskeny rést hagyva.'],
        'memory-sprint' => ['memory', 'Memóriasprint', '⏱️', 450, 'A következő párt 8 másodperc alatt kell megtalálnod.'],
        'memory-shift' => ['memory', 'Mozgó pakli', '🔀', 800, 'Minden hibás próbálkozás után két zárt kártya helyet cserél.'],
        'memory-deep' => ['memory', 'Mélyvíz', '🌊', 1200, 'Három nagy tábla, 10, 14 és végül 18 párral.'],
    ];
}

function shop_has(int $user, string $item): bool {
    return (bool)one('SELECT 1 FROM shop_items WHERE user_id = ? AND item = ?', [$user, $item]);
}

function shop_view(int $id): array {
    $owned = [];
    foreach (q('SELECT item, created_at FROM shop_items WHERE user_id = ?', [$id])->fetchAll() as $row) {
        $owned[$row['item']] = (int)$row['created_at'];
    }
    $items = [];
    foreach (shop_catalog() as $key => $item) {
        list($game, $name, $icon, $price, $description) = $item;
        $items[] = ['id' => $key, 'game' => $game, 'name' => $name, 'icon' => $icon, 'price' => $price,
            'description' => $description, 'ownedAt' => $owned[$key] ?? null];
    }
    return $items;
}

function api_shop_status(): array {
    $id = (int)require_user()['id'];
    return ['items' => shop_view($id)];
}

function api_shop_buy(): array {
    $buyer = require_user();
    $id = (int)$buyer['id'];
    rate_limit('shop:' . $id, 30, 60);
    $item = str_in('item', 30);
    $recipient = str_in('recipient', 20, false);
    $product = shop_catalog()[$item] ?? null;
    if (!$product) fail('Ez a játékmód nem található.', 404);
    return tx(function () use ($id, $buyer, $item, $recipient, $product) {
        $target = $recipient === '' ? $buyer : one('SELECT * FROM users WHERE username = ? AND banned = 0', [$recipient]);
        if (!$target) fail('Ezzel a felhasználónévvel nincs aktív játékos.', 404);
        $owner = (int)$target['id'];
        if (shop_has($owner, $item)) return ['items' => shop_view($id), 'balance' => (int)reload_user($id)['coins'], 'purchased' => false];
        list($game, $name, $icon, $price) = $product;
        ledger($id, -$price, 'shop', $name . ($owner !== $id ? ' · ajándék @' . $target['username'] : ''));
        q('INSERT INTO shop_items (user_id, item, payer_id, paid, created_at) VALUES (?, ?, ?, ?, ?)',
            [$owner, $item, $id, $price, now()]);
        if ($owner !== $id) {
            notify($owner, 'gift', 'Játékmódot kaptál: ' . $name,
                $buyer['display_name'] . ' feloldotta neked ezt a módot.', '#/jatekok/' . $game . '/' . $item);
        }
        return ['items' => shop_view($id), 'balance' => (int)reload_user($id)['coins'], 'purchased' => true];
    });
}
