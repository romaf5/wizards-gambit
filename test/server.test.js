const test = require('node:test');
const assert = require('node:assert/strict');
const { handleMessage, handleClose, games, clients, CARDS } = require('../server.js');
const { Knowledge } = require('../bot/knowledge.js');

console.log = () => {};
const card = v => ({ ...CARDS.find(c => c.value === v) });

function socket() {
    return { readyState: 1, sent: [], send(s) { this.sent.push(JSON.parse(s)); } };
}
const last = (ws, type) => ws.sent.filter(m => m.type === type).at(-1);

// Real room with n players, forced to a known position. hands[0] is to move.
function setup({ hands, drawn, deck, eliminated = 2 }) {
    const socks = hands.map(socket);
    handleMessage(socks[0], { type: 'create-room', playerName: 'P0' });
    const roomId = last(socks[0], 'room-created').roomId;
    socks.slice(1).forEach((s, i) =>
        handleMessage(s, { type: 'join-room', roomId, playerName: `P${i + 1}` }));
    handleMessage(socks[0], { type: 'start-game' });
    const game = games.get(roomId);
    game.currentPlayerIndex = 0;
    game.players.forEach((p, i) => { p.hand = card(hands[i]); });
    game.drawnCard = card(drawn);
    game.deck = deck.map(card); // last element is the top
    game.eliminatedCard = card(eliminated);
    game.knowledge = new Knowledge(hands, deck.length + 1);
    game.knowledge.draw(0, drawn);
    game.logs.length = 0; // the random deal was logged; tests look only at what follows
    return { game, socks, roomId, p: game.players };
}
const play = (ws, v) => handleMessage(ws, { type: 'play-card', cardValue: v });
const act = (ws, action, extra) => handleMessage(ws, { type: 'card-action', action, ...extra });

test('playing Archmage passes the turn to the very next player', () => {
    const { game, socks, p } = setup({ hands: [10, 1, 1], drawn: 8, deck: [2, 2, 3, 3] });
    play(socks[0], 10);
    assert.equal(p[0].eliminated, true);
    assert.equal(game.currentPlayerIndex, 1);
    assert.equal(game.deck.length, 3);
});

for (const v of [0, 4, 7, 9, 2]) {
    test(`round ends when card ${v} is played with an empty deck`, () => {
        const { game, socks } = setup({ hands: [8, 5], drawn: v, deck: [] });
        play(socks[0], v);
        assert.equal(game.phase, 'round-end');
    });
}

test('round ends when a targeted card has no eligible target and the deck is empty', () => {
    const { game, socks, p } = setup({ hands: [8, 5], drawn: 3, deck: [] });
    p[1].protected = true;
    play(socks[0], 3);
    assert.equal(game.phase, 'round-end');
});

test('round ends after a consented shuffle with an empty deck', () => {
    const { game, socks, p } = setup({ hands: [8, 5], drawn: 7, deck: [] });
    p[1].protected = true;
    play(socks[0], 7);
    handleMessage(socks[1], { type: 'protection-response', accepted: false });
    assert.equal(game.phase, 'round-end');
});

test('a second card cannot be played while an action is pending', () => {
    const { game, socks, p } = setup({ hands: [8, 5], drawn: 1, deck: [2, 2, 3] });
    play(socks[0], 1);
    play(socks[0], 8);
    assert.equal(p[0].hand.value, 8);
    assert.equal(p[0].playedCards.length, 1);
    assert.equal(last(socks[0], 'error').type, 'error');
});

test('a player who is not on turn cannot perform a card action', () => {
    const { socks, p } = setup({ hands: [8, 5], drawn: 1, deck: [2, 2, 3] });
    act(socks[1], 'guess', { targetPlayerId: p[0].id, value: 8 });
    assert.equal(p[0].eliminated, false);
});

test('the action must match the card that was played', () => {
    const { socks, p } = setup({ hands: [8, 5], drawn: 1, deck: [2, 2, 3] });
    play(socks[0], 1);
    act(socks[0], 'compare', { targetPlayerId: p[1].id });
    assert.equal(p[1].eliminated, false);
});

test('guessing 1 is rejected and the player may choose again', () => {
    const { game, socks, p } = setup({ hands: [8, 1], drawn: 1, deck: [2, 2, 3] });
    play(socks[0], 1);
    act(socks[0], 'guess', { targetPlayerId: p[1].id, value: 1 });
    assert.equal(p[1].eliminated, false);
    assert.equal(game.currentPlayerIndex, 0);
    assert.equal(last(socks[0], 'card-action-required').action, 'guess');
});

for (const [name, target] of [['a protected player', 1], ['yourself', 0]]) {
    test(`Mind Reader cannot target ${name}`, () => {
        const { socks, p } = setup({ hands: [8, 5, 6], drawn: 1, deck: [2, 2, 3] });
        p[1].protected = true;
        play(socks[0], 1);
        act(socks[0], 'guess', { targetPlayerId: p[target].id, value: p[target].hand.value });
        assert.equal(p[target].eliminated, false);
    });
}

test('only the asked player can answer a protection request', () => {
    const { socks, p } = setup({ hands: [2, 9, 6], drawn: 8, deck: [2, 2, 3] });
    p[1].protected = true;
    play(socks[0], 8);
    act(socks[0], 'trade-hands', { targetPlayerId: p[1].id });
    handleMessage(socks[2], { type: 'protection-response', accepted: true });
    assert.deepEqual(p.map(x => x.hand.value), [2, 9, 6]);
    handleMessage(socks[1], { type: 'protection-response', accepted: true });
    assert.equal(p[0].hand.value, 9);
});

test('one player cannot answer a shuffle request twice', () => {
    const { game, socks, p } = setup({ hands: [2, 9, 6], drawn: 7, deck: [2, 2, 3] });
    p[1].protected = p[2].protected = true;
    play(socks[0], 7);
    handleMessage(socks[1], { type: 'protection-response', accepted: false });
    handleMessage(socks[1], { type: 'protection-response', accepted: false });
    assert.equal(game.currentPlayerIndex, 0);
});

test('Spell Thief does not reveal that its own caster holds the Archmage', () => {
    const { game, socks, p } = setup({ hands: [10, 5], drawn: 9, deck: [2, 2, 3] });
    play(socks[0], 9);
    assert.equal(p[0].hand.value, 10);
    assert.ok(!game.logs.some(l => l.message.includes('swapped hands')));
});

test('Time Reversal swap does not announce the card that was given up', () => {
    const { game, socks, p } = setup({ hands: [2, 5], drawn: 6, deck: [2, 2, 3], eliminated: 9 });
    play(socks[0], 6);
    act(socks[0], 'look-eliminated', { swap: true });
    assert.equal(p[0].hand.value, 9);
    assert.ok(!game.logs.some(l => l.message.includes('Mystic Vision')));
});

test('action prompts carry a card description', () => {
    const { socks } = setup({ hands: [8, 5], drawn: 1, deck: [2, 2, 3] });
    play(socks[0], 1);
    assert.ok(last(socks[0], 'card-action-required').card.description);
});

test('the host cannot restart a game in progress', () => {
    const { game, socks } = setup({ hands: [8, 5], drawn: 1, deck: [2, 2, 3] });
    handleMessage(socks[0], { type: 'start-game' });
    assert.equal(game.deck.length, 3);
});

test('only the host can start the next round', () => {
    const { game, socks } = setup({ hands: [8, 5], drawn: 0, deck: [] });
    game.phase = 'round-end';
    handleMessage(socks[1], { type: 'next-round' });
    assert.equal(game.phase, 'round-end');
    handleMessage(socks[0], { type: 'next-round' });
    assert.equal(game.phase, 'playing');
});

test('public player ids cannot be used to take over a seat', () => {
    const { roomId, socks, p } = setup({ hands: [8, 5], drawn: 1, deck: [2, 2, 3] });
    const thief = socket();
    handleMessage(thief, { type: 'rejoin-room', roomId, playerId: p[0].id, playerName: 'x' });
    assert.equal(last(thief, 'game-state'), undefined);
    const { token } = last(socks[0], 'room-created');
    assert.ok(token);
    assert.ok(!JSON.stringify(last(socks[1], 'game-state')).includes(token));
    handleMessage(thief, { type: 'rejoin-room', roomId, playerId: p[0].id, token });
    assert.equal(last(thief, 'game-state').state.myHand.value, 8);
});

test('a pending choice is sent again after reconnecting', () => {
    const { roomId, socks, p } = setup({ hands: [8, 5], drawn: 1, deck: [2, 2, 3] });
    play(socks[0], 1);
    handleClose(socks[0]);
    const again = socket();
    const { token } = last(socks[0], 'room-created');
    handleMessage(again, { type: 'rejoin-room', roomId, playerId: p[0].id, token });
    assert.equal(last(again, 'card-action-required')?.action, 'guess');
});

test('an abandoned room is cleaned up after five minutes', t => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const { roomId, socks } = setup({ hands: [8, 5], drawn: 1, deck: [2] });
    socks.forEach(handleClose);
    t.mock.timers.tick(5 * 60 * 1000);
    assert.equal(games.has(roomId), false);
});

test('leaving the lobby frees the seat and hands over the host role', () => {
    const a = socket(), b = socket();
    handleMessage(a, { type: 'create-room', playerName: 'A' });
    const { roomId } = last(a, 'room-created');
    handleMessage(b, { type: 'join-room', roomId, playerName: 'B' });
    handleMessage(a, { type: 'leave-room' });
    const { state } = last(b, 'game-state');
    assert.deepEqual(state.players.map(x => x.name), ['B']);
    assert.equal(state.hostId, state.players[0].id);
});

test('quitting on your turn passes the turn on', () => {
    const { game, socks, p } = setup({ hands: [8, 5, 6], drawn: 1, deck: [2, 2, 3] });
    play(socks[0], 1);
    handleMessage(socks[0], { type: 'leave-room' });
    assert.equal(p[0].eliminated, true);
    assert.equal(game.currentPlayerIndex, 1);
    assert.equal(game.pendingAction, null);
});

test('quitting when two remain ends the round, and next round returns to the lobby', () => {
    const { game, socks } = setup({ hands: [8, 5], drawn: 1, deck: [2, 2, 3] });
    handleMessage(socks[0], { type: 'leave-room' });
    assert.equal(game.phase, 'round-end');
    handleMessage(socks[1], { type: 'next-round' });
    assert.equal(game.phase, 'lobby');
    assert.equal(game.players.length, 1);
});

test('a player asked for consent who quits counts as declining', () => {
    const { game, socks, p } = setup({ hands: [2, 9, 6], drawn: 8, deck: [2, 2, 3] });
    p[1].protected = true;
    play(socks[0], 8);
    act(socks[0], 'trade-hands', { targetPlayerId: p[1].id });
    handleMessage(socks[1], { type: 'leave-room' });
    assert.equal(p[0].hand.value, 2);
    assert.equal(game.currentPlayerIndex, 2);
});

test('a targeted choice is skipped if the last legal target quits', () => {
    const { game, socks, p } = setup({ hands: [2, 9, 6], drawn: 1, deck: [2, 2, 3] });
    p[2].protected = true;
    play(socks[0], 1);
    handleMessage(socks[1], { type: 'leave-room' });
    assert.equal(game.currentPlayerIndex, 2);
});

test('the state tells each client whether it still has a question to answer', () => {
    const { socks } = setup({ hands: [2, 9, 6], drawn: 1, deck: [2, 2, 3] });
    play(socks[0], 1);
    assert.equal(last(socks[0], 'game-state').state.awaitingMe, true);
    assert.equal(last(socks[1], 'game-state').state.awaitingMe, false);
});

test('each move sends the new state once', () => {
    const { socks } = setup({ hands: [8, 5], drawn: 4, deck: [2, 2, 3] });
    socks[1].sent.length = 0;
    play(socks[0], 4);
    assert.equal(socks[1].sent.filter(m => m.type === 'game-state').length, 1);
});

test('two-player tables show the two cards removed face-up', () => {
    const { game, socks } = setup({ hands: [8, 5], drawn: 4, deck: [2] });
    game.phase = 'round-end';
    handleMessage(socks[0], { type: 'next-round' });
    const { state } = last(socks[1], 'game-state');
    assert.equal(state.removedFaceUp.length, 2);
    // the face-down card must stay secret
    assert.ok(!('eliminatedCard' in state));
});

test('hands stay hidden during play and are revealed at the showdown', () => {
    const { socks, p } = setup({ hands: [8, 5], drawn: 4, deck: [2] });
    play(socks[0], 4);
    assert.deepEqual(last(socks[1], 'game-state').state.players.map(x => x.hand), [null, null]);
    play(socks[1], 2);
    const { state } = last(socks[1], 'game-state');
    assert.deepEqual(state.players.map(x => x.hand.value), [8, 5]);
    assert.equal(state.roundWinnerId, p[0].id);
});

test('a round won by elimination does not reveal hands', () => {
    const { socks, p } = setup({ hands: [8, 5], drawn: 1, deck: [2] });
    play(socks[0], 1);
    act(socks[0], 'guess', { targetPlayerId: p[1].id, value: 5 });
    const { state } = last(socks[1], 'game-state');
    assert.deepEqual(state.players.map(x => x.hand), [null, null]);
    assert.equal(state.roundWinnerId, p[0].id);
});

test('everyone can see who the table is waiting for', () => {
    const { socks, p } = setup({ hands: [2, 9, 6], drawn: 8, deck: [2, 2, 3] });
    p[1].protected = true;
    play(socks[0], 8);
    assert.deepEqual(last(socks[2], 'game-state').state.waitingFor, { action: 'trade-hands', playerIds: [p[0].id] });
    act(socks[0], 'trade-hands', { targetPlayerId: p[1].id });
    assert.deepEqual(last(socks[2], 'game-state').state.waitingFor, { action: 'trade-hands', playerIds: [p[1].id] });
});

test('log entries describe what happened for the animations', () => {
    const { game, socks, p } = setup({ hands: [8, 5, 6], drawn: 1, deck: [2, 2, 3] });
    play(socks[0], 1);
    act(socks[0], 'guess', { targetPlayerId: p[1].id, value: 6 });
    const events = last(socks[2], 'game-state').state.logs.map(l => l.event).filter(Boolean);
    assert.deepEqual(events, [
        { type: 'play', by: p[0].id, value: 1 },
        { type: 'guess', by: p[0].id, target: p[1].id, value: 6, hit: false },
        { type: 'draw', by: p[1].id }
    ]);
    assert.equal(game.phase, 'playing');
});

test('events never carry a hidden card', () => {
    const { socks, p } = setup({ hands: [2, 9, 6], drawn: 8, deck: [2, 2, 3] });
    play(socks[0], 8);
    act(socks[0], 'trade-hands', { targetPlayerId: p[1].id });
    const trade = last(socks[2], 'game-state').state.logs.map(l => l.event).find(e => e?.type === 'trade');
    assert.deepEqual(trade, { type: 'trade', by: p[0].id, target: p[1].id });
});

// What one client was told about the duel: the event and every log line
function duelSeenBy(ws) {
    const { logs } = last(ws, 'game-state').state;
    return { event: logs.map(l => l.event).find(e => e?.type === 'duel'), text: logs.map(l => l.message).join(' | ') };
}

test('only the duellists see both cards, everyone else sees the losing one', () => {
    const { game, socks, p } = setup({ hands: [8, 5, 6], drawn: 3, deck: [2, 2, 4] });
    play(socks[0], 3);
    act(socks[0], 'compare', { targetPlayerId: p[1].id });
    const duel = { type: 'duel', by: p[0].id, target: p[1].id, loser: p[1].id };
    for (const ws of socks.slice(0, 2)) {
        const seen = duelSeenBy(ws);
        assert.deepEqual(seen.event, { ...duel, values: [8, 5] });
        assert.match(seen.text, /P0 \(8\) vs P1 \(5\)/);
    }
    const seen = duelSeenBy(socks[2]);
    assert.deepEqual(seen.event, { ...duel, values: [null, 5] });
    assert.doesNotMatch(seen.text, /8/);
    assert.match(seen.text, /P1 .*\(5\).*ELIMINATED/);

    const places = game.knowledge.places[2]; // what the onlooker can work out
    assert.equal(places[1], 1 << 5);
    assert.equal(places[0], 0b11111000000); // the winner holds more than 5
    assert.equal(game.knowledge.places[1][0], 1 << 8);
});

test('a tied duel shows onlookers neither card', () => {
    const { game, socks, p } = setup({ hands: [5, 5, 6], drawn: 3, deck: [2, 2, 4] });
    play(socks[0], 3);
    act(socks[0], 'compare', { targetPlayerId: p[1].id });
    assert.deepEqual(duelSeenBy(socks[0]).event.values, [5, 5]);
    const seen = duelSeenBy(socks[2]);
    assert.deepEqual(seen.event, { type: 'duel', by: p[0].id, target: p[1].id, loser: null, values: [null, null] });
    assert.doesNotMatch(seen.text, /5/);
    const places = game.knowledge.places[2];
    assert.equal(places[0], 0b111110); // a tie takes a card that exists twice
    assert.equal(places[1], 0b111110);
});

test('the round winner still starts when an earlier seat has left', () => {
    const { game, socks, p } = setup({ hands: [2, 9, 6], drawn: 0, deck: [] });
    const winner = p[1].id;
    play(socks[0], 0);
    handleMessage(socks[0], { type: 'leave-room' });
    handleMessage(socks[1], { type: 'next-round' });
    assert.equal(game.players[game.currentPlayerIndex].id, winner);
});

test('missing or overlong names are normalised', () => {
    const a = socket();
    handleMessage(a, { type: 'create-room', playerName: 'x'.repeat(500) });
    assert.equal(last(a, 'game-state').state.players[0].name.length, 20);
});

test('random legal play always finishes, for every table size', () => {
    for (let n = 2; n <= 6; n++) for (let g = 0; g < 150; g++) {
        const { game, socks } = setup({ hands: Array(n).fill(1), drawn: 1, deck: [] });
        game.phase = 'round-end';
        handleMessage(socks[0], { type: 'next-round' });
        const pick = a => a[Math.floor(Math.random() * a.length)];
        let steps = 0;
        while (game.phase === 'playing') {
            assert.ok(++steps < 200, `game stuck with ${n} players`);
            const pend = game.pendingAction;
            const i = game.currentPlayerIndex, me = game.players[i];
            if (!pend) { play(socks[i], pick([me.hand, game.drawnCard]).value); }
            else if (pend.waitingOn) {
                const j = game.players.findIndex(q => q.id === pend.waitingOn[0]);
                handleMessage(socks[j], { type: 'protection-response', accepted: Math.random() < 0.5 });
            } else {
                const t = game.players.filter(q => q !== me && !q.eliminated &&
                    (pend.action === 'trade-hands' || !q.protected));
                act(socks[i], pend.action, { targetPlayerId: pick(t)?.id,
                    value: pick([0, 2, 3, 4, 5, 6, 7, 8, 9, 10]),
                    placement: pick(['top', 'bottom']), swap: Math.random() < 0.5 });
            }
            if (game.phase !== 'playing') break;
            const cards = game.deck.length + 1 + (game.drawnCard ? 1 : 0) +
                game.players.filter(q => !q.eliminated).length +
                game.players.reduce((s, q) => s + q.playedCards.length, 0);
            // eliminated players may keep an unplayed hand; two face-up cards leave in 2p
            assert.ok(cards <= 21 && cards >= 21 - n - (n === 2 ? 2 : 0));
        }
        assert.equal(last(socks[0], 'error'), undefined);
        socks.forEach(s => clients.delete(s));
        games.delete(game.roomId);
    }
});
