const test = require('node:test');
const assert = require('node:assert/strict');
process.env.BOT_DELAY_MS = '0';
const { handleMessage, handleClose, games } = require('../server.js');
const { legalActions, observe, decisionFor, actionToMessage } = require('../bot/knowledge.js');
const { chooseAction, probabilities } = require('../bot/policy.js');

console.log = () => {};
const socket = () => ({ readyState: 1, sent: [], send(s) { this.sent.push(JSON.parse(s)); } });
const last = (ws, type) => ws.sent.filter(m => m.type === type).at(-1);

function tableWithBots(bots) {
    const host = socket();
    handleMessage(host, { type: 'create-room', playerName: 'Me' });
    for (let i = 0; i < bots; i++) handleMessage(host, { type: 'add-bot' });
    return { host, game: games.get(last(host, 'room-created').roomId) };
}

test('the host can add and remove bots in the lobby', () => {
    const { host, game } = tableWithBots(2);
    let { players } = last(host, 'game-state').state;
    assert.deepEqual(players.map(p => p.isBot), [false, true, true]);
    assert.notEqual(players[1].name, players[2].name);
    handleMessage(host, { type: 'remove-bot', playerId: players[1].id });
    assert.equal(game.players.length, 2);
    handleMessage(host, { type: 'remove-bot', playerId: players[0].id }); // a human stays
    assert.equal(game.players.length, 2);
    for (let i = 0; i < 9; i++) handleMessage(host, { type: 'add-bot' });
    assert.equal(game.players.length, 6);
});

test('a guest cannot add bots', () => {
    const { game } = tableWithBots(0);
    const guest = socket();
    handleMessage(guest, { type: 'join-room', roomId: game.roomId, playerName: 'G' });
    handleMessage(guest, { type: 'add-bot' });
    assert.equal(game.players.length, 2);
});

test('the policy gives a probability to every legal action and none to others', () => {
    for (let bots = 1; bots < 6; bots++) {
        const { host, game } = tableWithBots(bots);
        handleMessage(host, { type: 'start-game' });
        const seat = game.currentPlayerIndex;
        const chances = probabilities(game, seat);
        assert.deepEqual([...chances.keys()], legalActions(game, seat));
        assert.ok(Math.abs([...chances.values()].reduce((a, b) => a + b, 0) - 1) < 1e-6);
        assert.ok(chances.has(chooseAction(game, seat)));
        games.delete(game.roomId);
    }
});

for (let bots = 1; bots < 6; bots++) {
    test(`a human and ${bots} bots play whole games`, async () => {
        const { host, game } = tableWithBots(bots);
        handleMessage(host, { type: 'start-game' });
        let finished = 0;
        for (let spins = 0; finished < 3; spins++) {
            assert.ok(spins < 20000, 'game stuck');
            if (game.phase === 'game-over') finished++;
            if (game.phase !== 'playing') handleMessage(host, { type: 'next-round' });
            else if (decisionFor(game, 0)) {
                const open = legalActions(game, 0);
                handleMessage(host, actionToMessage(game, 0, open[Math.floor(Math.random() * open.length)]));
            } else await new Promise(r => setTimeout(r, 0));
        }
        assert.equal(last(host, 'error'), undefined);
        handleMessage(host, { type: 'leave-room' });
        assert.equal(games.has(game.roomId), false, 'a table with only bots left is closed');
    });
}

test('a bot never becomes host', () => {
    const { host, game } = tableWithBots(1);
    const guest = socket();
    handleMessage(guest, { type: 'join-room', roomId: game.roomId, playerName: 'G' });
    handleMessage(host, { type: 'leave-room' });
    assert.equal(game.players.find(p => p.id === game.hostId).name, 'G');
    handleClose(guest);
    games.delete(game.roomId);
});

test('removing a bot keeps the previous winner pointing at the right seat', () => {
    const { host, game } = tableWithBots(2);
    const guest = socket();
    handleMessage(guest, { type: 'join-room', roomId: game.roomId, playerName: 'G' });
    game.lastGameWinner = 3; // the guest won the last game before the lobby reopened
    handleMessage(host, { type: 'remove-bot', playerId: game.players[1].id });
    handleMessage(host, { type: 'remove-bot', playerId: game.players[1].id });
    handleMessage(host, { type: 'start-game' });
    assert.equal(game.players[game.currentPlayerIndex].name, 'G');
    games.delete(game.roomId);
});
