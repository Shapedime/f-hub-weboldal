<?php
if (!defined('SV')) { http_response_code(404); exit; }

function shop_catalog(): array {
    return [
        'mogyoro' => ['companion', 'Mogyoró', 350, 'Egy kíváncsi kis majom. Kiül az oldal sarkába, és néha mond valamit.'],
        'volley-ball' => ['object', 'Pattogó röplabda', 180, 'Egy strandröpi a sarkodba. Koppints rá, hogy megpattanjon.'],
        'star-lamp' => ['object', 'Csillaglámpás', 280, 'Egy apró lámpás, amelyet érintésre be- és kikapcsolhatsz.'],
        'beach-trophy' => ['object', 'Homokparti serleg', 850, 'Arany röplabdás kupa. Koppintásra megcsillan.'],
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
        list($slot, $name, $price, $description) = $item;
        $items[] = ['id' => $key, 'slot' => $slot, 'name' => $name, 'price' => $price,
            'description' => $description, 'ownedAt' => $owned[$key] ?? null];
    }
    return $items;
}

function shop_state(array $user): array {
    return ['items' => shop_view((int)$user['id']), 'equipment' => user_equipment($user)];
}

function shop_equip(array $user, string $slot, ?string $item): void {
    $column = $slot === 'companion' ? 'shop_companion' : 'shop_object';
    q('UPDATE users SET ' . $column . ' = ? WHERE id = ?', [$item, $user['id']]);
}

function api_shop_status(): array {
    return shop_state(require_user());
}

function api_shop_equip(): array {
    $id = (int)require_user()['id'];
    $item = str_in('item', 30);
    $active = body()['active'] ?? null;
    if (!is_bool($active)) fail('Érvénytelen tárgybeállítás.');
    $product = shop_catalog()[$item] ?? null;
    if (!$product) fail('Ez a tárgy nem található.', 404);
    $slot = $product[0];
    return tx(function () use ($id, $item, $active, $slot) {
        if (!shop_has($id, $item)) fail('Ez a tárgy még nincs a gyűjteményedben.', 403);
        $user = reload_user($id);
        if ($active || user_equipment($user)[$slot] === $item) {
            shop_equip($user, $slot, $active ? $item : null);
            $user = reload_user($id);
        }
        return shop_state($user);
    });
}

function api_shop_buy(): array {
    $buyer = require_user();
    $id = (int)$buyer['id'];
    rate_limit('shop:' . $id, 30, 60);
    $item = str_in('item', 30);
    $recipient = str_in('recipient', 20, false);
    $product = shop_catalog()[$item] ?? null;
    if (!$product) fail('Ez a tárgy nem található.', 404);
    return tx(function () use ($id, $buyer, $item, $recipient, $product) {
        $target = $recipient === '' ? $buyer : one('SELECT * FROM users WHERE username = ? AND banned = 0', [$recipient]);
        if (!$target) fail('Ezzel a felhasználónévvel nincs aktív játékos.', 404);
        $owner = (int)$target['id'];
        if (shop_has($owner, $item)) {
            $user = reload_user($id);
            return shop_state($user) + ['balance' => (int)$user['coins'], 'purchased' => false];
        }
        list($slot, $name, $price) = $product;
        ledger($id, -$price, 'shop', $name . ($owner !== $id ? ' · ajándék @' . $target['username'] : ''));
        q('INSERT INTO shop_items (user_id, item, payer_id, paid, created_at) VALUES (?, ?, ?, ?, ?)',
            [$owner, $item, $id, $price, now()]);
        if ($owner !== $id) {
            notify($owner, 'gift', 'Ajándékot kaptál! ' . $name,
                $buyer['display_name'] . ' küldte neked. A tárgy a gyűjteményedben van.', '#/bolt');
        } elseif (user_equipment(reload_user($id))[$slot] === null) {
            shop_equip($buyer, $slot, $item);
        }
        $user = reload_user($id);
        return shop_state($user) + ['balance' => (int)$user['coins'], 'purchased' => true];
    });
}
