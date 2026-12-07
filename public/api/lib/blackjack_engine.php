<?php
// Blackjack rules: 6 decks, dealer stands on all 17s, dealer peeks for blackjack,
// blackjack pays 3:2, insurance 2:1, double on any first two cards, double after split,
// split up to four hands, split aces take one card, late surrender.
// Pure functions, shared with the simulation script. Cards are 0..51: rank = c % 13 (0 = ace).
if (!defined('SV')) { http_response_code(404); exit; }

const BJ_DECKS = 6;
const BJ_MAX_HANDS = 4;

function bj_new_shoe(): array {
    $shoe = [];
    for ($d = 0; $d < BJ_DECKS; $d++) for ($c = 0; $c < 52; $c++) $shoe[] = $c;
    for ($i = count($shoe) - 1; $i > 0; $i--) {
        $j = random_int(0, $i);
        $t = $shoe[$i]; $shoe[$i] = $shoe[$j]; $shoe[$j] = $t;
    }
    return $shoe;
}

/** Reshuffles once the cut card (at 75% penetration) has come out. */
function bj_needs_shuffle(array $shoe): bool {
    return count($shoe) < BJ_DECKS * 52 * 0.25;
}

function bj_rank_value(int $card): int {
    $r = $card % 13;
    if ($r === 0) return 11;
    return $r >= 9 ? 10 : $r + 1;
}

/** [total, soft] for a list of cards. */
function bj_value(array $cards): array {
    $total = 0; $aces = 0;
    foreach ($cards as $c) {
        $v = bj_rank_value($c);
        if ($v === 11) $aces++;
        $total += $v;
    }
    while ($total > 21 && $aces > 0) { $total -= 10; $aces--; }
    return [$total, $aces > 0];
}

function bj_is_natural(array $cards): bool {
    return count($cards) === 2 && bj_value($cards)[0] === 21;
}

function bj_draw(array &$shoe): int {
    if (!$shoe) $shoe = bj_new_shoe();
    return array_pop($shoe);
}

function bj_hand(array $cards, int $bet, bool $fromSplit = false): array {
    return ['cards' => $cards, 'bet' => $bet, 'doubled' => false, 'done' => false, 'splitAces' => false,
        'fromSplit' => $fromSplit, 'surrendered' => false, 'result' => null, 'returned' => 0];
}

/** Starts a round. The caller has already taken $bet from the balance. */
function bj_deal(array &$shoe, int $bet): array {
    if (bj_needs_shuffle($shoe)) $shoe = bj_new_shoe();
    $p1 = bj_draw($shoe); $d1 = bj_draw($shoe); $p2 = bj_draw($shoe); $d2 = bj_draw($shoe);
    $state = [
        'phase' => 'player', 'bet' => $bet, 'hands' => [bj_hand([$p1, $p2], $bet)], 'active' => 0,
        'dealer' => [$d1, $d2], 'insurance' => 0, 'insuranceReturned' => 0, 'wagered' => $bet, 'returned' => 0,
        'shuffled' => false,
    ];
    $up = bj_rank_value($d1);
    if ($up === 11) { $state['phase'] = 'insurance'; return $state; }
    if ($up === 10) return bj_peek($state, $shoe);
    if (bj_is_natural($state['hands'][0]['cards'])) return bj_settle($state, $shoe);
    return $state;
}

/** Dealer checks the hole card for blackjack. */
function bj_peek(array $state, array &$shoe): array {
    if (bj_is_natural($state['dealer'])) {
        if ($state['insurance'] > 0) $state['insuranceReturned'] = $state['insurance'] * 3;
        return bj_settle($state, $shoe);
    }
    if (bj_is_natural($state['hands'][0]['cards'])) return bj_settle($state, $shoe);
    $state['phase'] = 'player';
    return $state;
}

/** The additional stake an action needs (taken before the action runs). */
function bj_cost(array $state, string $action): int {
    if ($action === 'insure') return intdiv($state['bet'], 2);
    if ($action === 'double' || $action === 'split') return $state['hands'][$state['active']]['bet'];
    return 0;
}

/** Actions the player may take now. */
function bj_options(array $state): array {
    if ($state['phase'] === 'insurance') return intdiv($state['bet'], 2) > 0 ? ['insure', 'decline'] : ['decline'];
    if ($state['phase'] !== 'player') return [];
    $hand = $state['hands'][$state['active']];
    $options = ['hit', 'stand'];
    if (count($hand['cards']) === 2 && !$hand['splitAces']) {
        $options[] = 'double';
        if (bj_rank_value($hand['cards'][0]) === bj_rank_value($hand['cards'][1]) && count($state['hands']) < BJ_MAX_HANDS)
            $options[] = 'split';
        if (count($state['hands']) === 1) $options[] = 'surrender';
    }
    return $options;
}

function bj_act(array $state, array &$shoe, string $action): array {
    if (!in_array($action, bj_options($state), true)) fail('Ez a lépés most nem lehetséges.');
    if ($state['phase'] === 'insurance') {
        if ($action === 'insure') {
            $state['insurance'] = intdiv($state['bet'], 2);
            $state['wagered'] += $state['insurance'];
        }
        return bj_peek($state, $shoe);
    }
    $state = bj_play_hand($state, $shoe, $action);
    if ($state['active'] < count($state['hands'])) return $state;
    $state['active'] = count($state['hands']) - 1;
    return bj_settle($state, $shoe);
}

/** Applies an action to one hand before the dealer continues. */
function bj_play_hand(array $state, array &$shoe, string $action): array {
    $i = $state['active'];
    $hand =& $state['hands'][$i];
    switch ($action) {
        case 'hit':
            $hand['cards'][] = bj_draw($shoe);
            if (bj_value($hand['cards'])[0] >= 21) $hand['done'] = true;
            break;
        case 'stand':
            $hand['done'] = true;
            break;
        case 'double':
            $state['wagered'] += $hand['bet'];
            $hand['bet'] *= 2;
            $hand['doubled'] = true;
            $hand['cards'][] = bj_draw($shoe);
            $hand['done'] = true;
            break;
        case 'surrender':
            $hand['surrendered'] = true;
            $hand['done'] = true;
            break;
        case 'split':
            $state['wagered'] += $hand['bet'];
            $aces = bj_rank_value($hand['cards'][0]) === 11;
            $second = bj_hand([$hand['cards'][1]], $hand['bet'], true);
            $hand['cards'] = [$hand['cards'][0], bj_draw($shoe)];
            $hand['fromSplit'] = true;
            $second['cards'][] = bj_draw($shoe);
            $finish = function (array $h) use ($aces) {
                if ($aces) { $h['splitAces'] = true; $h['done'] = true; }
                if (bj_value($h['cards'])[0] === 21) $h['done'] = true;
                return $h;
            };
            $hand = $finish($hand);
            $second = $finish($second);
            array_splice($state['hands'], $i + 1, 0, [$second]);
            break;
    }
    unset($hand);
    while ($state['active'] < count($state['hands']) && $state['hands'][$state['active']]['done']) $state['active']++;
    return $state;
}

/** Plays the dealer's hand if needed and pays every hand. */
function bj_settle(array $state, array &$shoe): array {
    $natural = count($state['hands']) === 1 && !$state['hands'][0]['fromSplit'] && bj_is_natural($state['hands'][0]['cards']);
    $dealerNatural = bj_is_natural($state['dealer']);
    $live = false;
    foreach ($state['hands'] as $h)
        if (!$h['surrendered'] && bj_value($h['cards'])[0] <= 21) $live = true;
    if ($live && !$natural && !$dealerNatural)
        while (bj_value($state['dealer'])[0] < 17) $state['dealer'][] = bj_draw($shoe);
    $dealer = bj_value($state['dealer'])[0];
    $returned = $state['insuranceReturned'];
    foreach ($state['hands'] as &$h) {
        $total = bj_value($h['cards'])[0];
        if ($h['surrendered']) { $h['result'] = 'surrender'; $h['returned'] = intdiv($h['bet'], 2); }
        elseif ($natural && $dealerNatural) { $h['result'] = 'push'; $h['returned'] = $h['bet']; }
        elseif ($natural) { $h['result'] = 'blackjack'; $h['returned'] = intdiv($h['bet'] * 5, 2); }
        elseif ($dealerNatural) { $h['result'] = 'lose'; $h['returned'] = 0; }
        elseif ($total > 21) { $h['result'] = 'bust'; $h['returned'] = 0; }
        elseif ($dealer > 21 || $total > $dealer) { $h['result'] = 'win'; $h['returned'] = $h['bet'] * 2; }
        elseif ($total === $dealer) { $h['result'] = 'push'; $h['returned'] = $h['bet']; }
        else { $h['result'] = 'lose'; $h['returned'] = 0; }
        $h['done'] = true;
        $returned += $h['returned'];
    }
    unset($h);
    $state['returned'] = $returned;
    $state['phase'] = 'done';
    return $state;
}

/** What the browser may see: the hole card stays hidden until the round ends. */
function bj_view(array $state, array $shoe): array {
    $done = $state['phase'] === 'done';
    $dealer = $done ? $state['dealer'] : [$state['dealer'][0], null];
    $hands = [];
    foreach ($state['hands'] as $h) {
        $v = bj_value($h['cards']);
        $hands[] = ['cards' => $h['cards'], 'bet' => $h['bet'], 'total' => $v[0], 'soft' => $v[1], 'doubled' => $h['doubled'],
            'done' => $h['done'], 'result' => $h['result'], 'returned' => $h['returned'], 'fromSplit' => $h['fromSplit']];
    }
    $dv = bj_value($done ? $state['dealer'] : [$state['dealer'][0]]);
    return [
        'phase' => $state['phase'], 'bet' => $state['bet'], 'hands' => $hands, 'active' => $state['active'],
        'dealer' => $dealer, 'dealerTotal' => $dv[0], 'dealerSoft' => $dv[1],
        'insurance' => $state['insurance'], 'insuranceReturned' => $state['insuranceReturned'],
        'wagered' => $state['wagered'], 'returned' => $state['returned'], 'options' => bj_options($state),
        'shoeLeft' => count($shoe), 'shoeSize' => BJ_DECKS * 52,
    ];
}
