<?php
// Monte Carlo check of the roulette engine: php scripts/sim/roulette.php [spins]
define('SV', true);
function fail($m) { throw new Exception($m); }
require __DIR__ . '/../../public/api/lib/roulette_engine.php';
$spins = (int)($argv[1] ?? 1000000);
$kinds = [
    'straight 17' => ['kind' => 'straight', 'n' => [17]],
    'split 8-11' => ['kind' => 'split', 'n' => [8, 11]],
    'street 13-15' => ['kind' => 'street', 'n' => [13, 14, 15]],
    'corner 1-2-4-5' => ['kind' => 'corner', 'n' => [1, 2, 4, 5]],
    'six line 31-36' => ['kind' => 'line', 'n' => [31, 32, 33, 34, 35, 36]],
    'dozen 2' => ['kind' => 'dozen', 'v' => 2],
    'column 3' => ['kind' => 'column', 'v' => 3],
    'red' => ['kind' => 'red'],
    'even' => ['kind' => 'even'],
    'high' => ['kind' => 'high'],
];
$bets = [];
foreach ($kinds as $label => $bet) $bets[$label] = $bet + ['cover' => roulette_cover($bet), 'amount' => 1];
$returned = array_fill_keys(array_keys($bets), 0);
$counts = array_fill(0, 37, 0);
for ($i = 0; $i < $spins; $i++) {
    $n = random_int(0, 36);
    $counts[$n]++;
    foreach ($bets as $label => $bet) {
        list($back) = roulette_settle([$bet], $n);
        $returned[$label] += $back;
    }
}
printf("%d spins, theoretical RTP for every bet: %.4f%% (house edge 2.7027%%)\n", $spins, 3600 / 37);
foreach ($returned as $label => $back) printf("  %-16s RTP %7.3f%%\n", $label, 100 * $back / $spins);
$expected = $spins / 37;
$chi = 0;
foreach ($counts as $c) $chi += ($c - $expected) ** 2 / $expected;
printf("Chi-square over 37 pockets: %.1f (36 degrees of freedom; 95%% of fair wheels stay below 51.0)\n", $chi);
