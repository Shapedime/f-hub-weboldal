<?php
// Shape Volley API front controller: index.php?a=<module>.<action>
define('SV', true);
error_reporting(E_ALL);
ini_set('display_errors', '0');
date_default_timezone_set('Europe/Budapest');
if (function_exists('mb_internal_encoding')) mb_internal_encoding('UTF-8');
header('X-Content-Type-Options: nosniff');
header('Referrer-Policy: same-origin');

require __DIR__ . '/lib/core.php';

set_error_handler(function ($severity, $message, $file, $line) {
    if (!(error_reporting() & $severity)) return false;
    throw new ErrorException($message, 0, $severity, $file, $line);
});

$routes = [
    'health' => ['system', 'GET'],
    'avatar' => ['profile', 'GET'],
    'config' => ['system'],
    'auth.register' => ['auth'], 'auth.login' => ['auth'], 'auth.logout' => ['auth'], 'auth.me' => ['auth'], 'auth.google' => ['auth'],
    'sync' => ['social'], 'chat.send' => ['social'], 'chat.delete' => ['social'], 'chat.history' => ['social'],
    'notifications.list' => ['social'], 'notifications.read' => ['social'],
    'profile.get' => ['profile'], 'profile.update' => ['profile'], 'profile.avatar' => ['profile'], 'profile.password' => ['profile'],
    'profile.transactions' => ['profile'], 'profile.transfer' => ['profile'],
    'economy.daily' => ['economy'], 'economy.leaderboard' => ['economy'], 'economy.users' => ['economy'],
    'roulette.spin' => ['roulette'], 'roulette.stats' => ['roulette'],
    'blackjack.state' => ['blackjack'], 'blackjack.deal' => ['blackjack'], 'blackjack.act' => ['blackjack'],
    'bjtable.lobby' => ['bjtable'], 'bjtable.state' => ['bjtable'], 'bjtable.join' => ['bjtable'],
    'bjtable.create' => ['bjtable'], 'bjtable.leave' => ['bjtable'], 'bjtable.start' => ['bjtable'], 'bjtable.act' => ['bjtable'],
    'bjtable.bet' => ['bjtable'],
    'mines.state' => ['mines'], 'mines.start' => ['mines'], 'mines.reveal' => ['mines'], 'mines.cash' => ['mines'],
    'slot.state' => ['slot'], 'slot.spin' => ['slot'], 'slot.daily' => ['slot'],
    'code.status' => ['code'], 'code.solve' => ['code'],
    'arcade.start' => ['arcade'], 'arcade.finish' => ['arcade'], 'arcade.status' => ['arcade'],
    'shop.status' => ['shop'], 'shop.buy' => ['shop'], 'shop.equip' => ['shop'],
    'achievements.status' => ['achievements'], 'achievements.claim' => ['achievements'],
    'volley.status' => ['volley'], 'volley.story' => ['volley'],
    'admin.overview' => ['admin'], 'admin.users' => ['admin'], 'admin.adjust' => ['admin'], 'admin.update' => ['admin'],
    'admin.settings' => ['admin'], 'admin.broadcast' => ['admin'], 'admin.solutions' => ['admin'],
];

try {
    $action = $_GET['a'] ?? '';
    if (!is_string($action) || !isset($routes[$action])) fail('Ismeretlen művelet.', 404);
    $route = $routes[$action];
    $method = $route[1] ?? 'POST';
    if ($_SERVER['REQUEST_METHOD'] !== $method) fail('Nem támogatott kérés.', 405);
    if ($method === 'POST') {
        // A custom header with a JSON body forces a CORS preflight, which blocks cross-site forgery.
        if (($_SERVER['HTTP_X_SV'] ?? '') !== '1' || strpos($_SERVER['CONTENT_TYPE'] ?? '', 'application/json') !== 0)
            fail('Érvénytelen kérés.', 415);
        header('Cache-Control: no-store');
    }
    require __DIR__ . '/lib/' . $route[0] . '.php';
    $handler = 'api_' . str_replace('.', '_', $action);
    reply($handler());
} catch (ApiError $e) {
    reply(['error' => $e->getMessage()], $e->status);
} catch (Throwable $e) {
    error_log('Shape Volley API: ' . $e->getMessage() . ' @ ' . $e->getFile() . ':' . $e->getLine());
    $message = (strpos($e->getMessage(), 'database is locked') !== false)
        ? 'A szerver most túlterhelt, próbáld újra.' : 'Váratlan szerverhiba történt.';
    reply(['error' => $message], 500);
}
