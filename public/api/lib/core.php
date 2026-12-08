<?php
// Shape Volley API core: storage, sessions, JSON I/O and the Dime ledger.
// Written for PHP 7.3+ without extensions beyond PDO SQLite.
if (!defined('SV')) { http_response_code(404); exit; }

if (!function_exists('mb_strlen')) {
    function mb_strlen($s) { return preg_match_all('/./us', (string)$s); }
    function mb_substr($s, $start, $length = null) {
        preg_match_all('/./us', (string)$s, $m);
        return implode('', array_slice($m[0], $start, $length));
    }
}

const SV_ADMIN_EMAIL_HASH = '2854709133d98283f6025c04edb103d6ceff0dbf4ea1297776a2e7176c3f1aa6';
const SV_ADMIN_PASSWORD_HASH = '$2y$11$WqTpLutMJ1bFyYojXOvAIOTeLYZRsheXoYkuPgk7ZbJ8BKirB./ku';
const SV_SESSION_COOKIE = 'sv_session';
const SV_SESSION_DAYS = 30;
const SV_SCHEMA_VERSION = 6;

class ApiError extends Exception {
    public $status;
    public function __construct(string $message, int $status = 400) {
        parent::__construct($message);
        $this->status = $status;
    }
}

function fail(string $message, int $status = 400): void {
    throw new ApiError($message, $status);
}

function reply($data, int $status = 200): void {
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE);
    exit;
}

function now(): int { return time(); }

/** The local calendar day used for daily bonuses and limits. */
function today(): string {
    $tz = new DateTimeZone('Europe/Budapest');
    return (new DateTime('now', $tz))->format('Y-m-d');
}

// ---------------------------------------------------------------- storage

/** Finds a durable, private directory for the database, creating it if needed. */
function data_location(): array {
    static $found = null;
    if ($found !== null) return $found;
    $candidates = [];
    $override = getenv('SV_DATA_DIR');
    if ($override) $candidates[] = [$override, true];
    $candidates[] = [__DIR__ . '/../data', true];
    $docRoot = $_SERVER['DOCUMENT_ROOT'] ?? '';
    if ($docRoot !== '' && is_dir(dirname($docRoot))) $candidates[] = [dirname($docRoot) . '/shapeverse-data', true];
    $candidates[] = [rtrim(sys_get_temp_dir(), '/\\') . '/shapeverse-' . substr(hash('sha256', __DIR__), 0, 16), false];
    foreach ($candidates as $candidate) {
        list($dir, $durable) = $candidate;
        if (!is_dir($dir) && !@mkdir($dir, 0700, true)) continue;
        if (!is_writable($dir)) continue;
        if (!file_exists($dir . '/.htaccess'))
            @file_put_contents($dir . '/.htaccess', "<IfModule mod_authz_core.c>\n  Require all denied\n</IfModule>\n<IfModule !mod_authz_core.c>\n  Order allow,deny\n  Deny from all\n</IfModule>\n");
        if (!file_exists($dir . '/index.html')) @file_put_contents($dir . '/index.html', '');
        // A random sub-directory keeps the database unguessable even where .htaccess is ignored.
        $inner = glob($dir . '/db-*', GLOB_ONLYDIR) ?: [];
        if ($inner) $db = $inner[0];
        else {
            $db = $dir . '/db-' . bin2hex(random_bytes(16));
            if (!@mkdir($db, 0700)) continue;
            @file_put_contents($db . '/index.html', '');
        }
        if (!is_writable($db)) continue;
        $found = ['dir' => $db, 'durable' => $durable, 'kind' => $durable ? ($candidate === $candidates[0] ? 'site' : 'home') : 'temp'];
        return $found;
    }
    fail('A szerver nem tud adatot menteni (nincs írható könyvtár).', 503);
    return [];
}

function db(): PDO {
    static $pdo = null;
    if ($pdo) return $pdo;
    if (!in_array('sqlite', PDO::getAvailableDrivers(), true)) fail('A szerveren nincs SQLite támogatás.', 503);
    $location = data_location();
    $pdo = new PDO('sqlite:' . $location['dir'] . '/shapeverse.sqlite');
    $pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
    $pdo->setAttribute(PDO::ATTR_DEFAULT_FETCH_MODE, PDO::FETCH_ASSOC);
    $pdo->setAttribute(PDO::ATTR_TIMEOUT, 10);
    $pdo->exec('PRAGMA busy_timeout = 10000');
    try { $pdo->exec('PRAGMA journal_mode = WAL'); } catch (Exception $e) { /* some hosts forbid WAL */ }
    $pdo->exec('PRAGMA foreign_keys = ON');
    migrate($pdo);
    return $pdo;
}

function migrate(PDO $pdo): void {
    $version = (int)$pdo->query('PRAGMA user_version')->fetchColumn();
    if ($version >= SV_SCHEMA_VERSION) return;
    $pdo->exec('BEGIN IMMEDIATE');
    try {
        $version = (int)$pdo->query('PRAGMA user_version')->fetchColumn();
        if ($version < 1) {
            $pdo->exec("
                CREATE TABLE users (
                    id INTEGER PRIMARY KEY,
                    email TEXT UNIQUE COLLATE NOCASE,
                    username TEXT NOT NULL UNIQUE COLLATE NOCASE,
                    display_name TEXT NOT NULL,
                    password_hash TEXT,
                    google_sub TEXT UNIQUE,
                    role TEXT NOT NULL DEFAULT 'user',
                    coins INTEGER NOT NULL DEFAULT 0,
                    bio TEXT NOT NULL DEFAULT '',
                    accent TEXT NOT NULL DEFAULT '#f6cc78',
                    avatar BLOB,
                    avatar_type TEXT,
                    avatar_ver INTEGER NOT NULL DEFAULT 0,
                    banned INTEGER NOT NULL DEFAULT 0,
                    muted_until INTEGER NOT NULL DEFAULT 0,
                    daily_last TEXT,
                    daily_streak INTEGER NOT NULL DEFAULT 0,
                    wagered INTEGER NOT NULL DEFAULT 0,
                    won INTEGER NOT NULL DEFAULT 0,
                    biggest_win INTEGER NOT NULL DEFAULT 0,
                    rounds INTEGER NOT NULL DEFAULT 0,
                    created_at INTEGER NOT NULL,
                    last_seen INTEGER NOT NULL DEFAULT 0
                );
                CREATE TABLE sessions (
                    token_hash TEXT PRIMARY KEY,
                    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                    created_at INTEGER NOT NULL,
                    expires_at INTEGER NOT NULL
                );
                CREATE INDEX sessions_user ON sessions(user_id);
                CREATE TABLE transactions (
                    id INTEGER PRIMARY KEY,
                    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                    delta INTEGER NOT NULL,
                    balance INTEGER NOT NULL,
                    reason TEXT NOT NULL,
                    note TEXT NOT NULL DEFAULT '',
                    created_at INTEGER NOT NULL
                );
                CREATE INDEX transactions_user ON transactions(user_id, id);
                CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
                CREATE TABLE rate_limits (key TEXT PRIMARY KEY, hits INTEGER NOT NULL, reset_at INTEGER NOT NULL);
                CREATE TABLE chat (
                    id INTEGER PRIMARY KEY,
                    user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
                    kind TEXT NOT NULL DEFAULT 'user',
                    body TEXT NOT NULL,
                    deleted INTEGER NOT NULL DEFAULT 0,
                    created_at INTEGER NOT NULL
                );
                CREATE TABLE notifications (
                    id INTEGER PRIMARY KEY,
                    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                    kind TEXT NOT NULL,
                    title TEXT NOT NULL,
                    body TEXT NOT NULL DEFAULT '',
                    link TEXT NOT NULL DEFAULT '',
                    read INTEGER NOT NULL DEFAULT 0,
                    created_at INTEGER NOT NULL
                );
                CREATE INDEX notifications_user ON notifications(user_id, id);
                CREATE TABLE achievements (
                    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                    code TEXT NOT NULL,
                    created_at INTEGER NOT NULL,
                    PRIMARY KEY (user_id, code)
                );
                CREATE TABLE code_solutions (
                    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                    challenge TEXT NOT NULL,
                    code TEXT NOT NULL,
                    reward INTEGER NOT NULL,
                    created_at INTEGER NOT NULL,
                    PRIMARY KEY (user_id, challenge)
                );
                CREATE TABLE blackjack (
                    user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
                    shoe TEXT NOT NULL,
                    game TEXT,
                    updated_at INTEGER NOT NULL
                );
                CREATE TABLE roulette_spins (
                    id INTEGER PRIMARY KEY,
                    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                    number INTEGER NOT NULL,
                    wager INTEGER NOT NULL,
                    payout INTEGER NOT NULL,
                    created_at INTEGER NOT NULL
                );
                CREATE TABLE arcade_runs (
                    token TEXT PRIMARY KEY,
                    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                    game TEXT NOT NULL,
                    started_at REAL NOT NULL,
                    finished INTEGER NOT NULL DEFAULT 0,
                    score INTEGER NOT NULL DEFAULT 0,
                    reward INTEGER NOT NULL DEFAULT 0
                );
                CREATE INDEX arcade_user ON arcade_runs(user_id, game);
                CREATE TABLE arcade_daily (
                    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                    game TEXT NOT NULL,
                    day TEXT NOT NULL,
                    earned INTEGER NOT NULL DEFAULT 0,
                    best INTEGER NOT NULL DEFAULT 0,
                    PRIMARY KEY (user_id, game, day)
                );
            ");
            $stmt = $pdo->prepare("INSERT INTO users (username, display_name, password_hash, role, coins, bio, accent, created_at)
                VALUES ('ShapeDime', 'ShapeDime', ?, 'admin', 1000, 'A Shape Volley alapítója.', '#f6cc78', ?)");
            $stmt->execute([SV_ADMIN_PASSWORD_HASH, now()]);
            $pdo->prepare("INSERT INTO transactions (user_id, delta, balance, reason, note, created_at) VALUES (1, 1000, 1000, 'start', 'Kezdőtőke', ?)")
                ->execute([now()]);
            $pdo->prepare("INSERT INTO chat (user_id, kind, body, created_at) VALUES (NULL, 'system', ?, ?)")
                ->execute(['Üdv a Shape Volley csoportchatben! Légy kedves a többiekkel. 💎', now()]);
        }
        if ($version < 2) {
            $pdo->exec("
                CREATE TABLE volley_story (
                    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                    chapter INTEGER NOT NULL CHECK (chapter BETWEEN 1 AND 5),
                    reward INTEGER NOT NULL,
                    created_at INTEGER NOT NULL,
                    PRIMARY KEY (user_id, chapter)
                );
                CREATE TABLE volley_wins (
                    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                    room TEXT NOT NULL,
                    round INTEGER NOT NULL,
                    day TEXT NOT NULL,
                    reward INTEGER NOT NULL,
                    PRIMARY KEY (user_id, room, round)
                );
                CREATE INDEX volley_wins_daily ON volley_wins (user_id, day);
            ");
            $founder = $pdo->query("SELECT coins FROM users WHERE id = 1 AND username = 'ShapeDime'")->fetchColumn();
            if ($founder !== false && (int)$founder !== 1000) {
                $pdo->exec("UPDATE users SET coins = 1000 WHERE id = 1");
                $pdo->prepare("INSERT INTO transactions (user_id, delta, balance, reason, note, created_at)
                    VALUES (1, ?, 1000, 'admin', 'Alapítói egyenleg beállítása', ?)")
                    ->execute([1000 - (int)$founder, now()]);
            }
            $pdo->exec("UPDATE users SET bio = 'A Shape Volley alapítója.' WHERE id = 1 AND bio = 'A ShapeVerse alapítója.'");
            $pdo->prepare("UPDATE chat SET body = ? WHERE user_id IS NULL AND kind = 'system' AND body = ?")
                ->execute(['Üdv a Shape Volley csoportchatben! Légy kedves a többiekkel. 💎',
                    'Üdv a ShapeVerse csoportchatben! Légy kedves a többiekkel. 💎']);
        }
        if ($version < 3) {
            $pdo->exec("
                CREATE TABLE blackjack_tables (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    name TEXT NOT NULL UNIQUE COLLATE NOCASE,
                    state TEXT,
                    created_at INTEGER NOT NULL
                );
                CREATE TABLE blackjack_seats (
                    user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
                    table_id INTEGER NOT NULL REFERENCES blackjack_tables(id) ON DELETE CASCADE,
                    joined_at REAL NOT NULL,
                    seen_at INTEGER NOT NULL
                );
                CREATE INDEX blackjack_seats_table ON blackjack_seats (table_id, joined_at);
                INSERT INTO blackjack_tables (name, created_at) VALUES ('Parti asztal', 0), ('Naplemente', 0), ('Pálmaliget', 0);
            ");
        }
        if ($version < 4) {
            $pdo->exec("
                CREATE TABLE slot_spins (
                    id INTEGER PRIMARY KEY,
                    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                    request TEXT NOT NULL,
                    bet INTEGER NOT NULL,
                    payout INTEGER NOT NULL,
                    symbols TEXT NOT NULL,
                    created_at INTEGER NOT NULL,
                    UNIQUE (user_id, request)
                );
                CREATE INDEX slot_history ON slot_spins (user_id, bet, id);
                CREATE TABLE mines_rounds (
                    user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
                    state TEXT NOT NULL
                );
                ALTER TABLE blackjack_seats ADD COLUMN bet INTEGER NOT NULL DEFAULT 0;
            ");
        }
        if ($version < 5) {
            $pdo->exec("
                ALTER TABLE blackjack_tables ADD COLUMN bet_deadline INTEGER NOT NULL DEFAULT 0;
                UPDATE blackjack_seats SET bet = 0;
                ALTER TABLE arcade_runs ADD COLUMN mode TEXT NOT NULL DEFAULT '';
                CREATE TABLE shop_items (
                    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                    item TEXT NOT NULL,
                    payer_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
                    paid INTEGER NOT NULL,
                    created_at INTEGER NOT NULL,
                    PRIMARY KEY (user_id, item)
                );
                CREATE INDEX shop_items_payer ON shop_items(payer_id, user_id);
            ");
        }
        if ($version < 6) {
            $pdo->exec("
                ALTER TABLE users ADD COLUMN shop_companion TEXT;
                ALTER TABLE users ADD COLUMN shop_object TEXT;
            ");
            // These variants are now free. Credit original buyers, including gifts, once.
            $refunds = $pdo->query("SELECT payer_id, SUM(paid) AS total FROM shop_items
                WHERE payer_id IS NOT NULL AND paid > 0 AND item IN (
                    'reflex-focus','reflex-rush','reflex-decoys','drop-meteor','drop-drift',
                    'drop-lanes','memory-sprint','memory-shift','memory-deep'
                ) GROUP BY payer_id")->fetchAll();
            $credit = $pdo->prepare('UPDATE users SET coins = coins + ? WHERE id = ?');
            $entry = $pdo->prepare("INSERT INTO transactions (user_id, delta, balance, reason, note, created_at)
                SELECT id, ?, coins, 'shop_refund', 'Korábbi arcade-módok vételárának jóváírása', ? FROM users WHERE id = ?");
            foreach ($refunds as $refund) {
                $total = (int)$refund['total'];
                $payer = (int)$refund['payer_id'];
                $credit->execute([$total, $payer]);
                $entry->execute([$total, now(), $payer]);
            }
        }
        $pdo->exec('PRAGMA user_version = ' . SV_SCHEMA_VERSION);
        $pdo->exec('COMMIT');
    } catch (Exception $e) {
        $pdo->exec('ROLLBACK');
        throw $e;
    }
}

/** Runs $fn inside a write transaction that serialises all writers. */
function tx(callable $fn) {
    static $depth = 0;
    $pdo = db();
    if ($depth > 0) return $fn($pdo);
    $pdo->exec('BEGIN IMMEDIATE');
    $depth++;
    try {
        $result = $fn($pdo);
        $depth--;
        $pdo->exec('COMMIT');
        return $result;
    } catch (Exception $e) {
        $depth = 0;
        try { $pdo->exec('ROLLBACK'); } catch (Exception $ignored) {}
        throw $e;
    }
}

function q(string $sql, array $params = []): PDOStatement {
    $stmt = db()->prepare($sql);
    $stmt->execute($params);
    return $stmt;
}

function one(string $sql, array $params = []) {
    $row = q($sql, $params)->fetch();
    return $row === false ? null : $row;
}

function setting(string $key, $default = '') {
    $row = one('SELECT value FROM settings WHERE key = ?', [$key]);
    return $row ? $row['value'] : $default;
}

function set_setting(string $key, string $value): void {
    q('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', [$key, $value]);
}

// ---------------------------------------------------------------- input

function body(): array {
    static $body = null;
    if ($body !== null) return $body;
    $raw = file_get_contents('php://input', false, null, 0, 300001);
    if ($raw === false || strlen($raw) > 300000) fail('Túl nagy kérés.', 413);
    if ($raw === '') return $body = [];
    $decoded = json_decode($raw, true, 16);
    if (!is_array($decoded)) fail('Érvénytelen kérés.', 400);
    return $body = $decoded;
}

function str_in(string $key, int $max = 200, bool $required = true): string {
    $value = body()[$key] ?? '';
    if (!is_string($value)) fail('Érvénytelen mező: ' . $key);
    $value = trim($value);
    if ($required && $value === '') fail('Hiányzó mező: ' . $key);
    if (mb_strlen($value) > $max) fail('Túl hosszú mező: ' . $key);
    return $value;
}

function int_in(string $key, int $min, int $max): int {
    $value = body()[$key] ?? null;
    if (is_float($value) && floor($value) == $value) $value = (int)$value;
    if (!is_int($value) || $value < $min || $value > $max) fail('Érvénytelen szám: ' . $key);
    return $value;
}

function client_ip(): string {
    return $_SERVER['REMOTE_ADDR'] ?? '0.0.0.0';
}

/** Fixed-window rate limit; throws when exceeded. */
function rate_limit(string $key, int $max, int $window, string $message = 'Túl sok próbálkozás, várj egy kicsit.'): void {
    $t = now();
    tx(function () use ($key, $max, $window, $message, $t) {
        $row = one('SELECT hits, reset_at FROM rate_limits WHERE key = ?', [$key]);
        if (!$row || $row['reset_at'] <= $t) {
            q('INSERT OR REPLACE INTO rate_limits (key, hits, reset_at) VALUES (?, 1, ?)', [$key, $t + $window]);
            return;
        }
        if ($row['hits'] >= $max) fail($message, 429);
        q('UPDATE rate_limits SET hits = hits + 1 WHERE key = ?', [$key]);
    });
    if (random_int(1, 200) === 1) q('DELETE FROM rate_limits WHERE reset_at < ?', [$t]);
}

// ---------------------------------------------------------------- sessions

function is_https(): bool {
    return (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off')
        || (($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https')
        || (($_SERVER['SERVER_PORT'] ?? '') === '443');
}

function google_secure_origin(): bool {
    return is_https() || (in_array($_SERVER['REMOTE_ADDR'] ?? '', ['127.0.0.1', '::1'], true)
        && preg_match('/\Alocalhost(?::[0-9]+)?\z/i', $_SERVER['HTTP_HOST'] ?? ''));
}

function set_session_cookie(string $value, int $expires): void {
    $secure = is_https() ? '; Secure' : '';
    $date = gmdate('D, d M Y H:i:s \G\M\T', $expires);
    header('Set-Cookie: ' . SV_SESSION_COOKIE . '=' . $value . '; Expires=' . $date . '; Path=/; HttpOnly; SameSite=Lax' . $secure, false);
}

function start_session(int $userId): void {
    $token = bin2hex(random_bytes(32));
    $expires = now() + SV_SESSION_DAYS * 86400;
    q('INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)', [hash('sha256', $token), $userId, now(), $expires]);
    set_session_cookie($token, $expires);
    if (random_int(1, 20) === 1) q('DELETE FROM sessions WHERE expires_at < ?', [now()]);
}

function end_session(): void {
    $token = $_COOKIE[SV_SESSION_COOKIE] ?? '';
    if (is_string($token) && $token !== '') q('DELETE FROM sessions WHERE token_hash = ?', [hash('sha256', $token)]);
    set_session_cookie('', 1);
}

/** The signed-in user row, or null. */
function current_user() {
    static $loaded = false, $user = null;
    if ($loaded) return $user;
    $loaded = true;
    $token = $_COOKIE[SV_SESSION_COOKIE] ?? '';
    if (!is_string($token) || !preg_match('/\A[a-f0-9]{64}\z/', $token)) return null;
    $user = one('SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?', [hash('sha256', $token), now()]);
    if ($user && $user['banned']) $user = null;
    if ($user && now() - (int)$user['last_seen'] > 20) {
        q('UPDATE users SET last_seen = ? WHERE id = ?', [now(), $user['id']]);
        $user['last_seen'] = now();
    }
    return $user;
}

function require_user(): array {
    $user = current_user();
    if (!$user) fail('Ehhez be kell jelentkezned.', 401);
    return $user;
}

function require_admin(): array {
    $user = require_user();
    if ($user['role'] !== 'admin') fail('Ehhez admin jog kell.', 403);
    return $user;
}

function reload_user(int $id): array {
    return one('SELECT * FROM users WHERE id = ?', [$id]);
}

function avatar_url(array $user): string {
    return $user['avatar_ver'] ? 'api/index.php?a=avatar&id=' . $user['id'] . '&v=' . $user['avatar_ver'] : '';
}

/** Public-safe view of a user. */
function public_user(array $user): array {
    return [
        'id' => (int)$user['id'],
        'username' => $user['username'],
        'displayName' => $user['display_name'],
        'role' => $user['role'],
        'accent' => $user['accent'],
        'avatar' => avatar_url($user),
        'online' => now() - (int)$user['last_seen'] < 60,
    ];
}

/** The signed-in user's own view. */
function self_user(array $user): array {
    return public_user($user) + [
        'email' => $user['email'],
        'coins' => (int)$user['coins'],
        'bio' => $user['bio'],
        'hasPassword' => !empty($user['password_hash']),
        'google' => !empty($user['google_sub']),
        'equipment' => user_equipment($user),
        'dailyReady' => $user['daily_last'] !== today(),
        'dailyStreak' => (int)$user['daily_streak'],
        'mutedUntil' => (int)$user['muted_until'],
        'muted' => (int)$user['muted_until'] > now(),
    ];
}

function user_equipment(array $user): array {
    return ['companion' => $user['shop_companion'], 'object' => $user['shop_object']];
}

// ---------------------------------------------------------------- ledger

/**
 * Atomically changes a balance. A negative delta fails with a friendly
 * message when the balance is too low. Returns the new balance.
 */
function ledger(int $userId, int $delta, string $reason, string $note = ''): int {
    return tx(function () use ($userId, $delta, $reason, $note) {
        if ($delta !== 0) {
            $stmt = q('UPDATE users SET coins = coins + ? WHERE id = ? AND coins + ? >= 0', [$delta, $userId, $delta]);
            if ($stmt->rowCount() !== 1) fail('Nincs elég Dime az egyenlegeden.', 402);
        }
        $balance = (int)one('SELECT coins FROM users WHERE id = ?', [$userId])['coins'];
        if ($delta !== 0)
            q('INSERT INTO transactions (user_id, delta, balance, reason, note, created_at) VALUES (?, ?, ?, ?, ?, ?)',
                [$userId, $delta, $balance, $reason, mb_substr($note, 0, 140), now()]);
        if ($balance >= 10000) grant($userId, 'rich');
        if ($balance >= 100000) grant($userId, 'tycoon');
        return $balance;
    });
}

/** Records the outcome of a casino round for statistics and achievements. */
function record_round(int $userId, int $wager, int $returned, string $game): void {
    $net = $returned - $wager;
    q('UPDATE users SET wagered = wagered + ?, won = won + ?, rounds = rounds + 1, biggest_win = MAX(biggest_win, ?) WHERE id = ?',
        [$wager, $returned, max(0, $net), $userId]);
    if ($net >= 1000) {
        $user = reload_user($userId);
        $labels = ['roulette' => 'ruletten', 'blackjack' => 'blackjacken', 'mines' => 'a Minesban', 'slot' => 'a labdás sloton'];
        system_chat('🎉 ' . $user['display_name'] . ' most nyert ' . number_format($net, 0, ',', ' ') . ' Dime-ot ' . ($labels[$game] ?? '') . '!');
    }
    if ($net >= 5000) grant($userId, 'high_roller');
}

// ---------------------------------------------------------------- social

function notify(int $userId, string $kind, string $title, string $body = '', string $link = ''): void {
    q('INSERT INTO notifications (user_id, kind, title, body, link, created_at) VALUES (?, ?, ?, ?, ?, ?)',
        [$userId, $kind, mb_substr($title, 0, 120), mb_substr($body, 0, 300), $link, now()]);
}

function system_chat(string $body): void {
    q("INSERT INTO chat (user_id, kind, body, created_at) VALUES (NULL, 'system', ?, ?)", [mb_substr($body, 0, 500), now()]);
}

function achievement_list(): array {
    return [
        'welcome' => ['🌟', 'Üdv a fedélzeten', 'Létrehoztad a fiókodat.', 0],
        'daily_7' => ['🔥', 'Hétnapos széria', '7 nap egymás után felvetted a napi bónuszt.', 300],
        'first_spin' => ['🎡', 'Első pörgetés', 'Megpörgetted a rulettkereket.', 0],
        'straight_hit' => ['🎯', 'Telitalálat', 'Egyetlen számra tettél és bejött (35:1).', 200],
        'first_hand' => ['🃏', 'Első leosztás', 'Leültél a blackjack-asztalhoz.', 0],
        'blackjack' => ['♠️', 'Blackjack!', 'Ászt és tízest kaptál az első két lapként.', 100],
        'high_roller' => ['💎', 'Nagy hal', 'Egy körben legalább 5000 Dime-ot nyertél.', 0],
        'rich' => ['💰', 'Tízezres klub', 'Elérted a 10 000 Dime-os egyenleget.', 0],
        'tycoon' => ['👑', 'Mágnás', 'Elérted a 100 000 Dime-os egyenleget.', 0],
        'coder' => ['🐍', 'Python-kezdő', 'Megoldottad az első programozási feladatot.', 0],
        'all_beginner' => ['🎓', 'Alapozó diploma', 'Az összes kezdő feladatot megoldottad.', 250],
        'all_medium' => ['⚙️', 'Haladó kódoló', 'Az összes közepes feladatot megoldottad.', 500],
        'pro_coder' => ['🧠', 'Ultra giga mega pro', 'Megoldottad a legnehezebb feladatot.', 1000],
        'chatter' => ['💬', 'Társasági lény', 'Elküldted az első chatüzenetedet.', 0],
        'generous' => ['🎁', 'Nagyvonalú', 'Dime-ot küldtél egy másik játékosnak.', 0],
        'arcade' => ['🕹️', 'Játékgép-mester', 'Mindhárom arcade játékkal nyertél Dime-ot.', 300],
        'portrait' => ['📸', 'Arcél', 'Profilképet állítottál be.', 0],
        'volley_first_chapter' => ['🏐', 'Első szerva', 'Fejezd be a Beach Volley első sztorifejezetét.', 100],
        'volley_all_chapters' => ['🏆', 'A part bajnoka', 'Fejezd be mind az öt Beach Volley-sztorifejezetet.', 1600],
        'volley_first_win' => ['🥇', 'Első online győzelem', 'Nyerj egy elszámolt Beach Volley-meccset.', 150],
        'volley_ten_wins' => ['🏅', 'Tíz győzelem', 'Nyerj tíz elszámolt Beach Volley-meccset.', 1250],
        'shop_first' => ['🛍️', 'Első szerzemény', 'Vegyél egy virtuális tárgyat magadnak a boltban.', 60],
        'shop_three' => ['🧭', 'Gyűjtő', 'Legyen három virtuális tárgyad.', 220],
        'shop_all' => ['🗝️', 'Teljes a gyűjtemény', 'Szerezd meg a Dime-bolt összes tárgyát.', 900],
        'shop_gift' => ['🎁', 'Meglepetés', 'Ajándékozz valakinek egy virtuális tárgyat a Dime-boltból.', 100],
        'arcade_variants' => ['🕹️', 'A klub kihívója', 'Szerezz pontot három különböző feloldott arcade-módban.', 350],
    ];
}

/** Awards an achievement once, with its bonus and a notification. */
function grant(int $userId, string $code): void {
    $list = achievement_list();
    if (!isset($list[$code])) return;
    tx(function () use ($userId, $code, $list) {
        $stmt = q('INSERT OR IGNORE INTO achievements (user_id, code, created_at) VALUES (?, ?, ?)', [$userId, $code, now()]);
        if ($stmt->rowCount() !== 1) return;
        list($icon, $title, $description, $bonus) = $list[$code];
        if ($bonus > 0) ledger($userId, $bonus, 'achievement', $title);
        notify($userId, 'achievement', $icon . ' ' . $title, $description . ($bonus ? ' +' . $bonus . ' Dime jutalom!' : ''), '#/profil');
    });
}
