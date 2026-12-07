<?php
// Plays the real blackjack engine with basic strategy: php scripts/sim/blackjack.php [rounds]
// Expected for 6 decks, S17, DAS, late surrender, 3:2: house edge about 0.4-0.5%.
define('SV', true);
function fail($m) { throw new Exception($m); }
require __DIR__ . '/../../public/api/lib/blackjack_engine.php';

/** Basic strategy for 4-8 decks, dealer stands on soft 17, DAS, late surrender. */
function strategy(array $cards, int $up, array $options): string {
    list($total, $soft) = bj_value($cards);
    $can = function ($a) use ($options) { return in_array($a, $options, true); };
    if ($can('split')) {
        $p = bj_rank_value($cards[0]);
        $split = ($p === 11 || $p === 8)
            || ($p === 9 && !in_array($up, [7, 10, 11], true))
            || ($p === 7 && $up <= 7) || ($p === 6 && $up <= 6)
            || ($p === 4 && ($up === 5 || $up === 6)) || (($p === 2 || $p === 3) && $up <= 7);
        if ($split) return 'split';
    }
    if ($can('surrender') && !$soft && (($total === 16 && $up >= 9) || ($total === 15 && $up === 10))) return 'surrender';
    if ($soft) {
        if ($total >= 19) return 'stand';
        if ($total === 18) {
            if ($up >= 3 && $up <= 6 && $can('double')) return 'double';
            return $up >= 9 ? 'hit' : 'stand';
        }
        $doubleFrom = [17 => 3, 16 => 4, 15 => 4, 14 => 5, 13 => 5][$total];
        if ($up >= $doubleFrom && $up <= 6 && $can('double')) return 'double';
        return 'hit';
    }
    if ($total >= 17) return 'stand';
    if ($total >= 13) return $up <= 6 ? 'stand' : 'hit';
    if ($total === 12) return ($up >= 4 && $up <= 6) ? 'stand' : 'hit';
    if ($total === 11) return ($up <= 10 && $can('double')) ? 'double' : 'hit';
    if ($total === 10) return ($up <= 9 && $can('double')) ? 'double' : 'hit';
    if ($total === 9) return ($up >= 3 && $up <= 6 && $can('double')) ? 'double' : 'hit';
    return 'hit';
}

$rounds = (int)($argv[1] ?? 200000);
$shoe = bj_new_shoe();
$wagered = 0; $returned = 0; $sumSq = 0; $bet = 100;
$counts = ['blackjack' => 0, 'win' => 0, 'push' => 0, 'lose' => 0, 'bust' => 0, 'surrender' => 0];
for ($i = 0; $i < $rounds; $i++) {
    $state = bj_deal($shoe, $bet);
    while ($state['phase'] !== 'done') {
        if ($state['phase'] === 'insurance') { $state = bj_act($state, $shoe, 'decline'); continue; }
        $hand = $state['hands'][$state['active']];
        $state = bj_act($state, $shoe, strategy($hand['cards'], bj_rank_value($state['dealer'][0]), bj_options($state)));
    }
    $wagered += $bet;
    $net = $state['returned'] - $state['wagered'];
    $returned += $bet + $net;
    $sumSq += ($net / $bet) ** 2;
    foreach ($state['hands'] as $h) $counts[$h['result']]++;
}
$edge = 100 * ($wagered - $returned) / $wagered;
$se = 100 * sqrt($sumSq / $rounds) / sqrt($rounds);
printf("%d rounds with basic strategy: house edge %.3f%% ± %.3f%% (95%%: ±%.3f%%), player RTP %.3f%%\n", $rounds, $edge, $se, 1.96 * $se, 100 - $edge);
foreach ($counts as $k => $v) printf("  %-10s %d\n", $k, $v);
