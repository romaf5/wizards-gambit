// What every player can deduce about hidden cards, and the observation a trained
// bot sees. This mirrors rl/env.hpp exactly; test/parity.test.js keeps them equal.
const COUNT = [1, 5, 3, 3, 2, 2, 1, 1, 1, 1, 1]; // copies of each card value
const FULL = 0x7FF;
const PAIRS = COUNT.reduce((m, c, v) => (c > 1 ? m | (1 << v) : m), 0); // values that exist more than once
const FACE_DOWN = 6; // place: the face-down card
const ONLOOKER = 6; // observer: someone who sees only public events
const MAX_TURNS = 17; // the longest possible round
const OBSERVERS = [0, 1, 2, 3, 4, 5, 6];
const DECISIONS = ['play', 'compare', 'trade-hands', 'force-play', 'guess', 'look-deck', 'look-eliminated',
    'consent-trade-hands', 'consent-reshuffle-all'];

const bit = v => 1 << v;
const isSingle = m => m !== 0 && (m & (m - 1)) === 0;
const valueOf = m => 31 - Math.clz32(m);

class Knowledge {
    constructor(hands, deckSize) {
        this.places = OBSERVERS.map(() => Array(7).fill(FULL)); // [observer][seat or FACE_DOWN]
        this.deck = OBSERVERS.map(() => Array(deckSize).fill(FULL)); // last element is the top
        this.drawn = Array(7).fill(FULL);
        this.shown = Array(6).fill(0); // shown[j] has bit s: s knows that j has seen s's hand
        this.turns = []; // the round so far, as everybody at the table saw it
        hands.forEach((v, s) => { this.places[s][s] = bit(v); });
    }

    handChanged(seat, value) {
        this.shown = this.shown.map(m => m & ~bit(seat));
        this.places[seat][seat] = bit(value);
    }

    draw(seat, value) {
        this.drawn = this.deck.map(d => d.pop());
        this.drawn[seat] = bit(value);
    }

    play(seat, value, held, drawn) {
        OBSERVERS.filter(o => o !== seat).forEach(o => {
            const had = this.places[o][seat];
            this.places[o][seat] = (this.drawn[o] & bit(value) ? had : 0) | (had & bit(value) ? this.drawn[o] : 0);
        });
        if (value === held) this.handChanged(seat, drawn);
        this.turns.push({ by: seat, card: value, refused: [] });
    }

    // Adds what came of the card just played: target, value (guessed or forced out),
    // worked (guess right, duel decided, hands traded, card moved or swapped)
    note(details) {
        Object.assign(this.turns.at(-1), details);
    }

    refuse(seat) {
        this.turns.at(-1).refused.push(seat);
    }

    // handA and handB are the hands after the swap
    swap(a, b, handA, handB) {
        this.places.forEach(p => { [p[a], p[b]] = [p[b], p[a]]; });
        this.handChanged(a, handA);
        this.handChanged(b, handB);
        this.places[a][b] = bit(handB);
        this.places[b][a] = bit(handA);
        this.shown[a] |= bit(b);
        this.shown[b] |= bit(a);
    }

    reveal(seat, value) {
        this.places.forEach(p => { p[seat] = bit(value); });
    }

    // The duellists see both cards. Everyone else sees the lower one, or learns that they are equal.
    duel(a, b, valueA, valueB) {
        this.places.forEach((p, o) => {
            if (o === a || o === b) {
                p[a] = bit(valueA);
                p[b] = bit(valueB);
            } else if (valueA === valueB) {
                p[a] = p[b] = p[a] & p[b] & PAIRS;
            } else {
                const [low, high, value] = valueA < valueB ? [a, b, valueA] : [b, a, valueB];
                p[low] = bit(value);
                p[high] &= FULL & ~(bit(value + 1) - 1);
            }
        });
        this.shown[a] |= bit(b);
        this.shown[b] |= bit(a);
        this.note({ duel: { seats: [a, b], values: [valueA, valueB] }, worked: valueA !== valueB });
    }

    ruleOut(seat, value) {
        this.places.forEach((p, o) => {
            if (o !== seat) p[seat] &= ~bit(value);
        });
    }

    replaceHand(seat, value) {
        this.places.forEach((p, o) => { p[seat] = this.deck[o].pop(); });
        this.handChanged(seat, value);
    }

    peekTop(seat, value) {
        this.deck[seat][this.deck[seat].length - 1] = bit(value);
    }

    topToBottom() {
        this.deck.forEach(d => d.unshift(d.pop()));
    }

    peekFaceDown(seat, value) {
        this.places[seat][FACE_DOWN] = bit(value);
    }

    swapFaceDown(seat, hand, faceDown) {
        this.places.forEach(p => { [p[seat], p[FACE_DOWN]] = [p[FACE_DOWN], p[seat]]; });
        this.handChanged(seat, hand);
        this.places[seat][FACE_DOWN] = bit(faceDown);
    }

    // hands: [seat, new value] for everyone who took part
    reshuffle(hands, deckSize) {
        this.deck = OBSERVERS.map(() => Array(deckSize).fill(FULL));
        hands.forEach(([seat, value]) => {
            this.places.forEach(p => { p[seat] = FULL; });
            this.handChanged(seat, value);
        });
    }
}

// The question `seat` is facing, or null
function decisionFor(game, seat) {
    if (game.phase !== 'playing') return null;
    const pending = game.pendingAction;
    if (!pending) return game.currentPlayerIndex === seat ? 'play' : null;
    const { id } = game.players[seat];
    if (pending.waitingOn) return pending.waitingOn.includes(id) ? `consent-${pending.action}` : null;
    return pending.playerId === id ? pending.action : null;
}

// Copies whose whereabouts `seat` does not know
function unseen(game, seat, decision) {
    const k = game.knowledge;
    const pool = [...COUNT];
    const remove = v => { pool[v]--; };
    game.removedFaceUp.forEach(c => remove(c.value));
    game.players.forEach(p => p.playedCards.forEach(c => remove(c.value)));
    if (decision === 'play') remove(game.drawnCard.value);
    const places = k.places[seat];
    [...places.slice(0, game.players.length), places[FACE_DOWN], ...k.deck[seat]]
        .filter(isSingle).forEach(m => remove(valueOf(m)));
    return pool.map(c => Math.max(c, 0));
}

function belief(mask, pool) {
    if (isSingle(mask)) return pool.map((_, v) => (mask === bit(v) ? 1 : 0));
    const open = pool.map((c, v) => (mask & bit(v) ? c : 0));
    const total = open.reduce((a, b) => a + b, 0);
    return total ? open.map(c => c / total) : open;
}

const oneHot = (size, index) => Array.from({ length: size }, (_, i) => (i === index ? 1 : 0));
const playedShare = player => {
    const share = Array(11).fill(0);
    player.playedCards.forEach(c => { share[c.value] += 1 / COUNT[c.value]; });
    return share;
};
const playedSum = player => player.playedCards.reduce((sum, c) => sum + c.value, 0);

// The two cards of a duel as `seat` saw them; 0 for a card that stayed hidden
function duelSeenBy(seat, duel) {
    if (!duel) return [0, 0];
    const { seats, values: [x, y] } = duel;
    if (seats.includes(seat)) return [x, y];
    return [x < y ? x : 0, y < x ? y : 0];
}

function observe(game, seat) {
    const n = game.players.length;
    const k = game.knowledge;
    const decision = decisionFor(game, seat);
    const me = game.players[seat];
    const pool = unseen(game, seat, decision);
    const deck = k.deck[seat];
    const knownCard = m => oneHot(11, m !== undefined && isSingle(m) ? valueOf(m) : -1);

    const out = [
        ...oneHot(DECISIONS.length, DECISIONS.indexOf(decision)),
        ...oneHot(11, me.hand.value),
        ...oneHot(11, decision === 'play' ? game.drawnCard.value : -1),
        ...pool.map((c, v) => c / COUNT[v]),
        deck.length / 18,
        ...oneHot(18, Math.min(deck.length, 17)),
        ...knownCard(deck.at(-1)),
        ...knownCard(deck[0]),
        ...belief(k.places[seat][FACE_DOWN], pool),
        ...playedShare(me),
        playedSum(me) / 40,
        ...pool.map((_, v) => (k.places[ONLOOKER][seat] & bit(v) ? 1 : 0)),
        ...oneHot(6, game.players.filter(p => !p.eliminated).length - 1),
        me.protected ? 1 : 0
    ];
    for (let r = 1; r < n; r++) {
        const s = (seat + r) % n;
        const p = game.players[s];
        const alive = !p.eliminated;
        out.push(alive ? 1 : 0, alive && p.protected ? 1 : 0, s === game.currentPlayerIndex ? 1 : 0,
            k.shown[s] & bit(seat) ? 1 : 0, playedSum(p) / 40, ...playedShare(p),
            ...oneHot(11, p.playedCards.at(-1)?.value ?? -1),
            ...(alive ? belief(k.places[seat][s], pool) : Array(11).fill(0)));
    }
    // The round so far, latest turn first, seats counted from the observer
    const seatHot = s => oneHot(n, s === undefined ? -1 : (s - seat + n) % n);
    for (let i = 1; i <= MAX_TURNS; i++) {
        const t = k.turns.at(-i);
        if (!t) {
            out.push(...Array(3 * n + 25).fill(0));
            continue;
        }
        const refused = Array(n).fill(0);
        t.refused.forEach(s => { refused[(s - seat + n) % n] = 1; });
        out.push(...seatHot(t.by), ...oneHot(11, t.card), ...seatHot(t.target), ...oneHot(11, t.value ?? -1),
            t.worked ? 1 : 0, ...duelSeenBy(seat, t.duel).map(v => v / 10), ...refused);
    }
    return out;
}

const GUESSES = [0, 2, 3, 4, 5, 6, 7, 8, 9, 10];
const YES_NO = ['look-deck', 'look-eliminated'];

// Indices the bot may choose from. Guesses it knows to be wrong are left out.
function legalActions(game, seat) {
    const n = game.players.length;
    const decision = decisionFor(game, seat);
    if (decision === 'play') {
        return [...new Set([game.players[seat].hand.value, game.drawnCard.value])].sort((a, b) => a - b);
    }
    const binary = YES_NO.indexOf(decision);
    if (binary >= 0 || decision.startsWith('consent-')) {
        const at = 11 + 11 * (n - 1) + 2 * (binary >= 0 ? binary : 2);
        return [at, at + 1];
    }
    const targets = [];
    for (let r = 0; r < n - 1; r++) {
        const p = game.players[(seat + 1 + r) % n];
        if (!p.eliminated && (decision === 'trade-hands' || !p.protected)) targets.push(r);
    }
    if (decision !== 'guess') return targets.map(r => 11 + r);

    const pool = unseen(game, seat, decision);
    const guesses = targets.flatMap(r => GUESSES.map((v, i) => {
        const mask = game.knowledge.places[seat][(seat + 1 + r) % n];
        return { action: 11 + (n - 1) + r * 10 + i, possible: (mask & bit(v)) && (isSingle(mask) || pool[v] > 0) };
    }));
    const possible = guesses.filter(g => g.possible);
    return (possible.length ? possible : guesses).map(g => g.action);
}

// Turns an action index into the message a human client would send
function actionToMessage(game, seat, action) {
    const n = game.players.length;
    const decision = decisionFor(game, seat);
    const target = r => game.players[(seat + 1 + r) % n].id;
    if (decision === 'play') return { type: 'play-card', cardValue: action };
    if (decision === 'guess') {
        const i = action - 11 - (n - 1);
        return { type: 'card-action', action: decision, targetPlayerId: target(Math.floor(i / 10)), value: GUESSES[i % 10] };
    }
    const second = (action - 11 - 11 * (n - 1)) % 2 === 1;
    if (decision === 'look-deck') return { type: 'card-action', action: decision, placement: second ? 'bottom' : 'top' };
    if (decision === 'look-eliminated') return { type: 'card-action', action: decision, swap: second };
    if (decision.startsWith('consent-')) return { type: 'protection-response', accepted: second };
    return { type: 'card-action', action: decision, targetPlayerId: target(action - 11) };
}

module.exports = { Knowledge, DECISIONS, decisionFor, observe, legalActions, actionToMessage };
