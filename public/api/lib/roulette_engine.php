<?php
// European single-zero roulette rules. Pure functions, shared with the simulation script.
if (!defined('SV')) { http_response_code(404); exit; }

const ROULETTE_RED = [1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36];

function roulette_color(int $n): string {
    if ($n === 0) return 'green';
    return in_array($n, ROULETTE_RED, true) ? 'red' : 'black';
}

/**
 * Returns the numbers a bet covers, or throws for an invalid bet.
 * Inside bets name their numbers; outside bets name their group.
 */
function roulette_cover(array $bet): array {
    $kind = $bet['kind'] ?? '';
    $nums = $bet['n'] ?? [];
    $v = $bet['v'] ?? 0;
    if (!is_array($nums)) fail('Érvénytelen tét.');
    foreach ($nums as $x) if (!is_int($x) || $x < 0 || $x > 36) fail('Érvénytelen szám a tétben.');
    $nums = array_values(array_unique($nums));
    sort($nums);
    $range = function ($from, $to, $step = 1) { return range($from, $to, $step); };
    switch ($kind) {
        case 'straight':
            if (count($nums) !== 1) fail('Érvénytelen tét.');
            return $nums;
        case 'split':
            if (count($nums) !== 2) fail('Érvénytelen split.');
            list($a, $b) = $nums;
            $ok = ($a === 0 && $b >= 1 && $b <= 3)
                || ($a >= 1 && $b === $a + 1 && $a % 3 !== 0)
                || ($a >= 1 && $b === $a + 3);
            if (!$ok) fail('Ez a két szám nem szomszédos.');
            return $nums;
        case 'street':
            if (count($nums) !== 3) fail('Érvénytelen street.');
            if ($nums === [0, 1, 2] || $nums === [0, 2, 3]) return $nums;
            if ($nums[0] % 3 !== 1 || $nums !== [$nums[0], $nums[0] + 1, $nums[0] + 2]) fail('Érvénytelen street.');
            return $nums;
        case 'corner':
            if (count($nums) !== 4) fail('Érvénytelen corner.');
            if ($nums === [0, 1, 2, 3]) return $nums;
            $a = $nums[0];
            if ($a < 1 || $a % 3 === 0 || $nums !== [$a, $a + 1, $a + 3, $a + 4]) fail('Érvénytelen corner.');
            return $nums;
        case 'line':
            if (count($nums) !== 6) fail('Érvénytelen six line.');
            $a = $nums[0];
            if ($a < 1 || $a % 3 !== 1 || $nums !== $range($a, $a + 5)) fail('Érvénytelen six line.');
            return $nums;
        case 'dozen':
            if (!in_array($v, [1, 2, 3], true)) fail('Érvénytelen tucat.');
            return $range(($v - 1) * 12 + 1, $v * 12);
        case 'column':
            if (!in_array($v, [1, 2, 3], true)) fail('Érvénytelen oszlop.');
            return $range($v, 34 + $v - 1, 3);
        case 'red': return ROULETTE_RED;
        case 'black': return array_values(array_diff($range(1, 36), ROULETTE_RED));
        case 'odd': return $range(1, 35, 2);
        case 'even': return $range(2, 36, 2);
        case 'low': return $range(1, 18);
        case 'high': return $range(19, 36);
    }
    fail('Ismeretlen téttípus.');
    return [];
}

/**
 * The standard European payout is 36/k - 1 to 1 for a bet on k numbers:
 * 35:1, 17:1, 11:1, 8:1, 5:1, 2:1 and 1:1.
 * Returns the total amount handed back (stake + winnings) for a result.
 */
function roulette_settle(array $bets, int $number): array {
    $returned = 0;
    $details = [];
    foreach ($bets as $bet) {
        $cover = $bet['cover'];
        $win = in_array($number, $cover, true);
        $back = $win ? $bet['amount'] * intdiv(36, count($cover)) : 0;
        $returned += $back;
        $details[] = ['kind' => $bet['kind'], 'amount' => $bet['amount'], 'win' => $win, 'returned' => $back];
    }
    return [$returned, $details];
}
