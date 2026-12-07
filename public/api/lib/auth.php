<?php
if (!defined('SV')) { http_response_code(404); exit; }

function is_admin_email(string $email): bool {
    return hash_equals(SV_ADMIN_EMAIL_HASH, hash('sha256', strtolower(trim($email))));
}

function valid_username(string $name): void {
    if (!preg_match('/\A[\p{L}\p{N}_.\-]{3,20}\z/u', $name))
        fail('A felhasználónév 3–20 karakter lehet: betűk, számok, pont, kötőjel, aláhúzás.');
}

function create_user(string $email, string $username, string $passwordHash, $googleSub = null): array {
    return tx(function () use ($email, $username, $passwordHash, $googleSub) {
        if (one('SELECT id FROM users WHERE email = ?', [$email])) fail('Ezzel az e-mail-címmel már van fiók.', 409);
        if (one('SELECT id FROM users WHERE username = ?', [$username])) fail('Ez a felhasználónév már foglalt.', 409);
        $start = max(0, (int)setting('starting_coins', '1000'));
        $accents = ['#f6cc78', '#6ee7d8', '#f472b6', '#a78bfa', '#60a5fa', '#fb923c', '#4ade80'];
        q('INSERT INTO users (email, username, display_name, password_hash, google_sub, coins, accent, created_at, last_seen) VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?)',
            [$email, $username, $username, $passwordHash !== '' ? $passwordHash : null, $googleSub, $accents[random_int(0, count($accents) - 1)], now(), now()]);
        $id = (int)db()->lastInsertId();
        ledger($id, $start, 'start', 'Kezdőtőke');
        grant($id, 'welcome');
        notify($id, 'info', '👋 Üdv a Shape Volley-ben!', 'Kaptál ' . $start . ' Dime kezdőtőkét. Vedd fel a napi bónuszt is!', '#/');
        system_chat('👋 ' . $username . ' csatlakozott a Shape Volley-hez!');
        return reload_user($id);
    });
}

function api_auth_register(): array {
    rate_limit('register:' . client_ip(), 60, 3600, 'Túl sok regisztráció erről a hálózatról, próbáld később.');
    $email = strtolower(str_in('email', 120));
    $username = str_in('username', 20);
    $password = (string)(body()['password'] ?? '');
    if (!filter_var($email, FILTER_VALIDATE_EMAIL)) fail('Adj meg egy érvényes e-mail-címet.');
    valid_username($username);
    if (strlen($password) < 8 || strlen($password) > 200) fail('A jelszó legalább 8 karakter legyen.');
    if (is_admin_email($email)) fail('Ezzel az e-mail-címmel már van fiók.', 409);
    $user = create_user($email, $username, password_hash($password, PASSWORD_DEFAULT));
    start_session((int)$user['id']);
    return ['user' => self_user($user)];
}

function api_auth_login(): array {
    $login = str_in('login', 120);
    $password = (string)(body()['password'] ?? '');
    rate_limit('login:' . client_ip(), 150, 600);
    rate_limit('login-user:' . strtolower($login), 8, 600, 'Túl sok sikertelen próbálkozás ennél a fióknál. Várj 10 percet.');
    $user = one('SELECT * FROM users WHERE email = ? OR username = ?', [$login, $login]);
    if (!$user || empty($user['password_hash']) || !password_verify($password, $user['password_hash']))
        fail('Hibás e-mail/felhasználónév vagy jelszó.', 401);
    if ($user['banned']) fail('Ez a fiók le van tiltva.', 403);
    if (password_needs_rehash($user['password_hash'], PASSWORD_DEFAULT))
        q('UPDATE users SET password_hash = ? WHERE id = ?', [password_hash($password, PASSWORD_DEFAULT), $user['id']]);
    q('DELETE FROM rate_limits WHERE key = ?', ['login-user:' . strtolower($login)]);
    start_session((int)$user['id']);
    return ['user' => self_user($user)];
}

function api_auth_logout(): array {
    end_session();
    return ['ok' => true];
}

function api_auth_me(): array {
    $user = current_user();
    return ['user' => $user ? self_user($user) : null];
}

/** Verifies a Google Identity Services ID token with Google's tokeninfo endpoint. */
function google_claims(string $token, string $clientId): array {
    $url = 'https://oauth2.googleapis.com/tokeninfo?id_token=' . rawurlencode($token);
    $raw = false;
    if (function_exists('curl_init')) {
        $ch = curl_init($url);
        curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 10, CURLOPT_SSL_VERIFYPEER => true]);
        $raw = curl_exec($ch);
        $status = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
        curl_close($ch);
        if ($status !== 200) $raw = false;
    } elseif (ini_get('allow_url_fopen')) {
        $raw = @file_get_contents($url, false, stream_context_create(['http' => ['timeout' => 10]]));
    }
    if ($raw === false) fail('Nem sikerült ellenőrizni a Google-belépést.', 502);
    $claims = json_decode($raw, true);
    if (!is_array($claims) || ($claims['aud'] ?? '') !== $clientId
        || !in_array($claims['iss'] ?? '', ['accounts.google.com', 'https://accounts.google.com'], true)
        || (int)($claims['exp'] ?? 0) < now() || empty($claims['sub']) || empty($claims['email'])
        || !in_array($claims['email_verified'] ?? '', [true, 'true'], true))
        fail('Érvénytelen Google-belépés.', 401);
    return $claims;
}

function api_auth_google(): array {
    if (!google_secure_origin()) fail('A Google-belépéshez HTTPS szükséges.', 503);
    rate_limit('google:' . client_ip(), 150, 600);
    $clientId = setting('google_client_id', '');
    if ($clientId === '') fail('A Google-belépés még nincs beállítva.', 503);
    $claims = google_claims(str_in('credential', 4096), $clientId);
    $email = strtolower($claims['email']);
    $user = tx(function () use ($claims, $email) {
        $sub = $claims['sub'];
        $user = one('SELECT * FROM users WHERE google_sub = ?', [$sub]);
        if ($user) return $user;
        if (is_admin_email($email)) {
            $user = one("SELECT * FROM users WHERE id = 1 AND username = 'ShapeDime'");
            if (!$user || $user['google_sub'] !== null || $user['banned']) fail('Az adminfiókhoz ez a belépés nem kapcsolható.', 403);
            q('UPDATE users SET google_sub = ?, email = ?, role = ? WHERE id = ?', [$sub, $email, 'admin', $user['id']]);
            return reload_user((int)$user['id']);
        }
        $user = one('SELECT * FROM users WHERE email = ?', [$email]);
        if ($user) {
            $authoritative = substr($email, -10) === '@gmail.com' || !empty($claims['hd']);
            if (!$authoritative || $user['google_sub'] !== null || $user['banned']) {
                fail('Ez az e-mail-cím már foglalt. Jelentkezz be a meglévő fiókoddal.', 409);
            }
            q('UPDATE users SET google_sub = ? WHERE id = ?', [$sub, $user['id']]);
            return reload_user((int)$user['id']);
        }
        $base = preg_replace('/[^\p{L}\p{N}_.\-]/u', '', explode('@', $email)[0]);
        if (mb_strlen($base) < 3) $base = 'jatekos';
        $base = mb_substr($base, 0, 15);
        $name = $base;
        while (one('SELECT id FROM users WHERE username = ?', [$name])) $name = $base . random_int(10, 9999);
        $user = create_user($email, $name, '', $sub);
        if (!empty($claims['name'])) q('UPDATE users SET display_name = ? WHERE id = ?', [mb_substr($claims['name'], 0, 32), $user['id']]);
        return reload_user((int)$user['id']);
    });
    if ($user['banned']) fail('Ez a fiók le van tiltva.', 403);
    start_session((int)$user['id']);
    return ['user' => self_user($user)];
}
