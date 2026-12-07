<?php
if (!defined('SV')) { http_response_code(404); exit; }
require_once __DIR__ . '/volley.php';

function api_health(): array {
    header('Cache-Control: no-store');
    $info = [
        'ok' => true,
        'php' => PHP_VERSION,
        'sqlite' => in_array('sqlite', PDO::getAvailableDrivers(), true),
        'https' => is_https(),
        'curl' => function_exists('curl_init'),
    ];
    try {
        $location = data_location();
        $info['storage'] = $location['kind'];
        $info['durable'] = $location['durable'];
        $info['users'] = (int)one('SELECT COUNT(*) AS n FROM users')['n'];
        $info['sqliteVersion'] = db()->query('SELECT sqlite_version()')->fetchColumn();
    } catch (Throwable $e) {
        $info['ok'] = false;
        $info['error'] = $e->getMessage();
    }
    return $info;
}

function api_config(): array {
    return [
        'googleClientId' => google_secure_origin() ? setting('google_client_id', '') : '',
        'announcement' => setting('announcement', ''),
        'startingCoins' => (int)setting('starting_coins', '1000'),
        'dailyBase' => (int)setting('daily_base', '200'),
        'volley' => volley_rules(),
        'achievements' => array_map(function ($a) {
            return ['icon' => $a[0], 'title' => $a[1], 'description' => $a[2], 'bonus' => $a[3]];
        }, achievement_list()),
        'user' => ($u = current_user()) ? self_user($u) : null,
    ];
}
