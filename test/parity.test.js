// Replays rounds recorded by the C++ training environment (rl/trace.cpp) on the real
// server and checks that rules, observations and legal actions are identical.
// Regenerate the fixtures with: make -C rl fixtures
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { handleMessage, games, clients, CARDS } = require('../server.js');
const { Knowledge, DECISIONS, decisionFor, observe, legalActions, actionToMessage } = require('../bot/knowledge.js');

console.log = () => {};
const card = v => ({ ...CARDS.find(c => c.value === v) });
const socket = () => ({ readyState: 1, sent: [], send(s) { this.sent.push(JSON.parse(s)); } });
const bits = (players, f) => players.reduce((m, p, i) => m | (f(p) ? 1 << i : 0), 0);

// Makes the next shuffle of `before` come out as `wanted`
function rigShuffle(before, wanted) {
    const deck = [...before], draws = [];
    for (let i = deck.length - 1; i > 0; i--) {
        const j = deck.lastIndexOf(wanted[i], i);
        draws.push((j + 0.5) / (i + 1));
        [deck[i], deck[j]] = [deck[j], deck[i]];
    }
    const original = Math.random;
    Math.random = () => draws.shift();
    return () => { Math.random = original; };
}

function replay(round, seats) {
    const { game, socks } = seats;
    const { players } = game;
    const { start } = round;
    game.phase = 'round-end';
    handleMessage(socks[0], { type: 'next-round' });
    players.forEach((p, i) => { p.hand = card(start.hands[i]); p.tokens = 0; });
    game.deck = start.deck.map(card);
    game.drawnCard = card(start.drawn);
    game.eliminatedCard = card(start.facedown);
    game.removedFaceUp = round.removed.map(card);
    game.currentPlayerIndex = start.cur;
    game.knowledge = new Knowledge(start.hands, start.deck.length + 1);
    game.knowledge.draw(start.cur, start.drawn);

    for (const step of round.steps) {
        const { actor, action, after } = step;
        const decision = DECISIONS[step.decision];
        assert.equal(decisionFor(game, actor), decision);
        assert.deepEqual(legalActions(game, actor), step.legal);
        const seen = observe(game, actor);
        const beyond = Object.keys(step.obs).filter(i => i >= seen.length);
        assert.deepEqual(beyond, [], `the server's observation is shorter than the C++ one (${decision})`);
        seen.forEach((x, i) => assert.ok(Math.abs(x - (step.obs[i] ?? 0)) < 1e-3, `obs[${i}] ${x} vs ${step.obs[i] ?? 0} (${decision})`));

        const message = actionToMessage(game, actor, action);
        const consent = decision === 'consent-reshuffle-all';
        const shuffles = consent ? game.pendingAction.waitingOn.length === 1
            : message.cardValue === 7 && !players.some(p => !p.eliminated && p.protected);
        let restore = () => {};
        if (shuffles) {
            const joins = players.map((p, i) => !p.eliminated && (!p.protected ||
                (consent && (game.pendingAction.accepted.includes(p.id) || (i === actor && message.accepted)))));
            const held = players.map((p, i) => (!consent && i === actor && p.hand.value === 7 ? game.drawnCard : p.hand).value);
            const wanted = [...after.deck, ...(after.over ? [] : [after.drawn]),
                ...after.hands.filter((_, i) => joins[i]).reverse()];
            restore = rigShuffle([...game.deck.map(c => c.value), ...held.filter((_, i) => joins[i])], wanted);
        }
        handleMessage(socks[actor], message);
        restore();

        assert.deepEqual({
            hands: players.map(p => p.hand.value), deck: game.deck.map(c => c.value),
            drawn: game.drawnCard?.value ?? -1, facedown: game.eliminatedCard.value,
            alive: bits(players, p => !p.eliminated), prot: bits(players, p => p.protected),
            cur: game.currentPlayerIndex, over: game.phase === 'playing' ? 0 : 1,
            winner: game.phase === 'playing' ? -1 : game.lastRoundWinner ?? -1
        }, after);
    }
}

const dir = process.env.TRACES || path.join(__dirname, 'fixtures');
for (const file of fs.readdirSync(dir).filter(f => /^tr\d\.json$/.test(f))) {
    test(`C++ environment and server agree: ${file}`, () => {
        const rounds = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'));
        const socks = Array.from({ length: rounds[0].players }, socket);
        handleMessage(socks[0], { type: 'create-room', playerName: 'P' });
        const roomId = socks[0].sent[0].roomId;
        socks.slice(1).forEach(s => handleMessage(s, { type: 'join-room', roomId, playerName: 'P' }));
        const game = games.get(roomId);
        handleMessage(socks[0], { type: 'start-game' });
        rounds.forEach((round, i) => {
            try { replay(round, { game, socks }); } catch (e) { e.message = `round ${i}: ${e.message}`; throw e; }
            socks.forEach(s => { s.sent.length = 0; });
            game.logs.length = 0;
        });
        socks.forEach(s => clients.delete(s));
        games.delete(roomId);
    });
}
