const express = require('express');
const { WebSocketServer } = require('ws');
const http = require('http');
const path = require('path');
const crypto = require('crypto');
const { Knowledge, decisionFor, actionToMessage } = require('./bot/knowledge.js');
const { chooseAction } = require('./bot/policy.js');

const app = express();
const server = http.createServer(app);
const wss = new WebSocketServer({ server });

// Serve static files
app.use(express.static(path.join(__dirname, 'public')));

// Game state
const games = new Map(); // roomId -> game state
const clients = new Map(); // ws -> { playerId, playerName, roomId }

// Card definitions - Fantasy Wizard Theme
const CARDS = [
    { value: 10, name: "Archmage Supreme", count: 1, emoji: "🧙‍♂️", action: "instant-elimination", description: "Instant elimination if played!" },
    { value: 9, name: "Spell Thief", count: 1, emoji: "🎭", action: "force-swap-archmage", description: "Swaps hands with whoever holds Archmage Supreme" },
    { value: 8, name: "Mind Swap", count: 1, emoji: "🔄", action: "trade-hands", description: "Pick a player and trade hands with them" },
    { value: 7, name: "Chaos Shuffle", count: 1, emoji: "🌀", action: "reshuffle-all", description: "All players put their cards back and draw new ones" },
    { value: 6, name: "Time Reversal", count: 1, emoji: "⏳", action: "look-eliminated", description: "Look at the face-down card, may swap it with your hand" },
    { value: 5, name: "Puppet Master", count: 2, emoji: "🎪", action: "force-play", description: "Force a player to play their card without its action" },
    { value: 4, name: "Magic Ward", count: 2, emoji: "🛡️", action: "protect", description: "Your hand is protected until your next turn" },
    { value: 3, name: "Power Duel", count: 3, emoji: "⚔️", action: "compare", description: "Compare cards with a player, lower is eliminated" },
    { value: 2, name: "Mystic Vision", count: 3, emoji: "👁️", action: "look-deck", description: "Look at the top card, leave it or move it to the bottom" },
    { value: 1, name: "Mind Reader", count: 5, emoji: "💭", action: "guess", description: "Guess another player's card (can't guess 1)" },
    { value: 0, name: "Wild Magic", count: 1, emoji: "✨", action: "special-zero", description: "Beats Archmage Supreme at the end of the round, loses to all others" }
];

function createDeck() {
    const deck = [];
    CARDS.forEach(cardDef => {
        for (let i = 0; i < cardDef.count; i++) {
            deck.push({ ...cardDef });
        }
    });
    return deck;
}

function shuffleDeck(deck) {
    for (let i = deck.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [deck[i], deck[j]] = [deck[j], deck[i]];
    }
}

// Cards whose player has to pick an opponent
const TARGETED_ACTIONS = ['guess', 'compare', 'trade-hands', 'force-play'];
// Cards whose player has to make some choice before the turn can end
const CHOICE_ACTIONS = [...TARGETED_ACTIONS, 'look-deck', 'look-eliminated'];

const MAX_PLAYERS = 6;
const MAX_NAME_LENGTH = 20;
const BOT_NAMES = ['Grimalkin', 'Old Nettle', 'Hexley', 'Quillon', 'Vesper', 'Thistlewick']; // one per seat, in case people use some
const BOT_DELAY_MS = Number(process.env.BOT_DELAY_MS ?? 2000); // time for people to follow a bot's move

function cleanName(name, fallback) {
    const cleaned = typeof name === 'string' ? name.trim().slice(0, MAX_NAME_LENGTH) : '';
    return cleaned || fallback;
}

function createRoomId() {
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let id;
    do {
        id = Array.from({ length: 5 }, () => alphabet[crypto.randomInt(alphabet.length)]).join('');
    } while (games.has(id));
    return id;
}

// `id` is visible to the whole table; `token` is the secret needed to rejoin.
function createPlayer(name, isBot = false) {
    return {
        id: crypto.randomUUID(),
        token: crypto.randomUUID(),
        name,
        isBot,
        tokens: 0,
        totalWins: 0,
        hand: null,
        eliminated: false,
        protected: false,
        left: false,
        playedCards: []
    };
}

function sendError(ws, message) {
    ws.send(JSON.stringify({ type: 'error', message }));
}

function tokensNeededFor(playerCount) {
    return playerCount <= 3 ? 3 : 2;
}

function createGame(roomId) {
    return {
        roomId,
        hostId: null,
        players: [],
        deck: [],
        eliminatedCard: null,
        removedFaceUp: [], // two-player games set two cards aside in the open
        currentPlayerIndex: 0,
        phase: 'lobby', // lobby, playing, round-end, game-over
        drawnCard: null,
        // What the game is waiting for after a card was played, or null:
        //   { action, playerId, card }                  - playerId has to choose
        //   { action, playerId, waitingOn, accepted }   - protected players have to consent
        pendingAction: null,
        tokensNeeded: 2,
        roundNumber: 1,
        playedCards: [],
        lastRoundWinner: null,
        lastGameWinner: null,
        logs: []
    };
}

// `event` tells clients what to animate. Everyone receives it, so never put a hidden card in it;
// `secret` { ids, message, event } replaces both for the players who may know more.
function addLog(game, message, event, secret) {
    game.logs.push({ time: Date.now(), message, event, secret });
    broadcast(game, { type: 'log', message });
}

function broadcast(game, message, excludePlayerId = null) {
    clients.forEach((clientInfo, ws) => {
        if (clientInfo.roomId === game.roomId && clientInfo.playerId !== excludePlayerId) {
            if (ws.readyState === 1) { // 1 = OPEN
                ws.send(JSON.stringify(message));
            }
        }
    });
}

function sendToPlayer(game, playerId, message) {
    clients.forEach((clientInfo, ws) => {
        if (clientInfo.roomId === game.roomId && clientInfo.playerId === playerId) {
            if (ws.readyState === 1) { // 1 = OPEN
                ws.send(JSON.stringify(message));
            }
        }
    });
}

function broadcastGameState(game) {
    game.players.forEach(player => {
        sendToPlayer(game, player.id, {
            type: 'game-state',
            state: getGameState(game, player.id)
        });
    });
    scheduleBot(game);
}

// If the table is waiting for a bot, let it answer after a short pause
function scheduleBot(game) {
    const waitingBot = () => game.players.findIndex((p, seat) => p.isBot && decisionFor(game, seat));
    if (game.botTimer || waitingBot() === -1) return;

    game.botTimer = setTimeout(() => {
        game.botTimer = null;
        const seat = waitingBot(); // someone may have left in the meantime
        if (seat === -1 || games.get(game.roomId) !== game) return;
        const { type, ...data } = actionToMessage(game, seat, chooseAction(game, seat));
        GAME_MOVES[type](game, game.players[seat].id, data, message => {
            console.error(`Bot move rejected: ${message}`);
        });
    }, BOT_DELAY_MS);
}

function getGameState(game, playerId) {
    // Return game state with hidden information
    const player = game.players.find(p => p.id === playerId);
    const roundOver = game.phase === 'round-end' || game.phase === 'game-over';
    const showdown = roundOver && game.players.filter(p => !p.eliminated).length > 1;
    const roundWinner = roundOver && game.lastRoundWinner !== null ? game.players[game.lastRoundWinner] : null;
    const pending = game.pendingAction;

    return {
        roomId: game.roomId,
        hostId: game.hostId,
        phase: game.phase,
        roundNumber: game.roundNumber,
        tokensNeeded: game.tokensNeeded,
        deckSize: game.deck.length,
        currentPlayerIndex: game.currentPlayerIndex,
        players: game.players.map(p => ({
            id: p.id,
            name: p.name,
            isBot: p.isBot,
            tokens: p.tokens,
            totalWins: p.totalWins,
            eliminated: p.eliminated,
            protected: p.protected,
            playedCards: p.playedCards,
            hasCard: !!p.hand && !p.eliminated,
            hand: showdown && !p.eliminated ? p.hand : null,
            left: p.left
        })),
        myHand: player ? player.hand : null,
        myIndex: game.players.findIndex(p => p.id === playerId),
        drawnCard: (game.currentPlayerIndex === game.players.findIndex(p => p.id === playerId)) ? game.drawnCard : null,
        removedFaceUp: game.removedFaceUp,
        roundWinnerId: roundWinner ? roundWinner.id : null,
        waitingFor: pending && {
            action: pending.action,
            playerIds: pending.waitingOn || [pending.playerId]
        },
        awaitingMe: isAwaiting(game, playerId),
        logs: game.logs.slice(-50).map(({ time, message, event, secret }) => // Last 50 logs
            (secret?.ids.includes(playerId) ? { time, message: secret.message, event: secret.event } : { time, message, event }))
    };
}

function startRound(game) {
    addLog(game, `=== Round ${game.roundNumber} Start ===`, { type: 'start' });

    // Reset players
    game.players.forEach(player => {
        player.eliminated = false;
        player.protected = false;
        player.playedCards = [];
    });

    // Create and shuffle deck
    game.deck = createDeck();
    shuffleDeck(game.deck);

    // Remove cards based on player count
    game.removedFaceUp = [];
    const playerCount = game.players.length;
    if (playerCount === 2) {
        const faceUp1 = game.deck.pop();
        const faceUp2 = game.deck.pop();
        game.removedFaceUp = [faceUp1, faceUp2];
        game.eliminatedCard = game.deck.pop();
        addLog(game, `Removed face-up: ${faceUp1.name}, ${faceUp2.name}`);
    } else {
        game.eliminatedCard = game.deck.pop();
    }
    addLog(game, `Removed 1 face-down card`);

    // Deal cards
    game.players.forEach(player => {
        player.hand = game.deck.pop();
    });

    game.playedCards = [];
    game.pendingAction = null;
    // Kept up to date with everything each player can deduce; the bots play from it
    game.knowledge = new Knowledge(game.players.map(p => p.hand.value), game.deck.length);

    // Determine starting player
    if (game.lastRoundWinner !== null) {
        game.currentPlayerIndex = game.lastRoundWinner;
        addLog(game, `${game.players[game.currentPlayerIndex].name} won last round and goes first!`);
    } else if (game.lastGameWinner !== null) {
        game.currentPlayerIndex = game.lastGameWinner;
        addLog(game, `${game.players[game.currentPlayerIndex].name} won last game and goes first!`);
    } else {
        game.currentPlayerIndex = Math.floor(Math.random() * game.players.length);
        addLog(game, `${game.players[game.currentPlayerIndex].name} goes first!`);
    }

    game.phase = 'playing';

    // Automatically draw a card for the first player
    drawCard(game);

    // Notify all players
    broadcastGameState(game);
}

function drawCard(game) {
    game.drawnCard = game.deck.pop();
    game.knowledge.draw(game.currentPlayerIndex, game.drawnCard.value);
    addLog(game, `${game.players[game.currentPlayerIndex].name} drew a card`, { type: 'draw', by: game.players[game.currentPlayerIndex].id });
}

function handlePlayCard(game, playerId, cardValue) {
    if (game.phase !== 'playing') {
        return { error: 'No round in progress' };
    }
    const playerIndex = game.players.findIndex(p => p.id === playerId);
    if (playerIndex !== game.currentPlayerIndex) {
        return { error: 'Not your turn' };
    }
    if (game.pendingAction || !game.drawnCard) {
        return { error: 'You already played a card this turn' };
    }

    const player = game.players[playerIndex];
    let cardToPlay, cardToKeep;

    if (player.hand.value === cardValue) {
        cardToPlay = player.hand;
        cardToKeep = game.drawnCard;
    } else if (game.drawnCard.value === cardValue) {
        cardToPlay = game.drawnCard;
        cardToKeep = player.hand;
    } else {
        return { error: 'Invalid card' };
    }

    game.knowledge.play(playerIndex, cardValue, player.hand.value, game.drawnCard.value);
    player.hand = cardToKeep;
    game.drawnCard = null;

    addLog(game, `${player.name} played ${cardToPlay.name} ${cardToPlay.emoji}`,
        { type: 'play', by: player.id, value: cardToPlay.value });
    player.playedCards.push(cardToPlay);
    game.playedCards.push({ player, card: cardToPlay });

    if (cardToPlay.value === 10) {
        player.eliminated = true;
        addLog(game, `${player.name} is ELIMINATED!`);
    }

    return { success: true, action: cardToPlay.action, card: cardToPlay };
}

function checkRoundEnd(game) {
    const activePlayers = game.players.filter(p => !p.eliminated);
    return activePlayers.length === 1 || game.deck.length === 0;
}

// Every resolved card ends here: either the round is over or play moves on.
function finishTurn(game) {
    game.pendingAction = null;
    if (checkRoundEnd(game)) {
        endRound(game);
    } else {
        nextTurn(game);
    }
}

function nextTurn(game) {
    let nextIndex = (game.currentPlayerIndex + 1) % game.players.length;
    while (game.players[nextIndex].eliminated) {
        nextIndex = (nextIndex + 1) % game.players.length;
    }

    if (game.players[nextIndex].protected) {
        game.players[nextIndex].protected = false;
        addLog(game, `${game.players[nextIndex].name}'s protection wore off`);
    }

    game.currentPlayerIndex = nextIndex;
    game.drawnCard = null;

    // Automatically draw a card for the next player
    drawCard(game);
}

function endRound(game) {
    addLog(game, `=== Round ${game.roundNumber} End ===`);
    game.pendingAction = null;
    game.drawnCard = null;

    const activePlayers = game.players.filter(p => !p.eliminated);
    let roundWinners = [];

    if (activePlayers.length === 1) {
        const winner = activePlayers[0];
        winner.tokens++;
        roundWinners = [winner];
        addLog(game, `${winner.name} wins the round and gets a token!`);
    } else {
        // Compare cards
        let highestValue = -1;
        let winners = [];

        activePlayers.forEach(player => {
            if (!player.hand) {
                // Skip players without a hand
                return;
            }
            let effectiveValue = player.hand.value;
            if (player.hand.value === 0) {
                const hasArchmage = activePlayers.some(p => p.hand && p.hand.value === 10);
                if (hasArchmage) {
                    effectiveValue = 11;
                }
            }

            if (effectiveValue > highestValue) {
                highestValue = effectiveValue;
                winners = [player];
            } else if (effectiveValue === highestValue) {
                winners.push(player);
            }
        });

        if (winners.length === 1) {
            winners[0].tokens++;
            roundWinners = winners;
            addLog(game, `${winners[0].name} wins with ${winners[0].hand.name} ${winners[0].hand.emoji}!`);
        } else {
            // Tie-break by sum of played cards
            addLog(game, `Tie! Comparing sum of played cards...`);
            let highestSum = -1;
            let tieWinners = [];

            winners.forEach(player => {
                const sum = player.playedCards.reduce((a, b) => a + b.value, 0);
                addLog(game, `${player.name} played cards sum: ${sum}`);

                if (sum > highestSum) {
                    highestSum = sum;
                    tieWinners = [player];
                } else if (sum === highestSum) {
                    tieWinners.push(player);
                }
            });

            if (tieWinners.length === 1) {
                tieWinners[0].tokens++;
                roundWinners = tieWinners;
                addLog(game, `${tieWinners[0].name} wins the tie!`);
            } else {
                addLog(game, `Still tied! No winner this round.`);
                roundWinners = [];
            }
        }
    }

    if (roundWinners.length === 1) {
        game.lastRoundWinner = game.players.indexOf(roundWinners[0]);
    } else if (roundWinners.length === 0) {
        game.lastRoundWinner = null;
    }

    // Check for game winner
    const gameWinner = game.players.find(p => p.tokens >= game.tokensNeeded);

    if (gameWinner) {
        gameWinner.totalWins++;
        addLog(game, `🎉 ${gameWinner.name} WINS THE GAME! 🎉`);
        game.phase = 'game-over';
        game.lastGameWinner = game.players.indexOf(gameWinner);
    } else {
        game.roundNumber++;
        game.phase = 'round-end';
    }
}

// WebSocket connection handling
wss.on('connection', (ws) => {
    console.log('New client connected');

    ws.on('message', (data) => {
        try {
            const message = JSON.parse(data);
            handleMessage(ws, message);
        } catch (err) {
            console.error('Error handling message:', err);
            ws.send(JSON.stringify({ type: 'error', message: err.message }));
        }
    });

    ws.on('close', () => handleClose(ws));
});

function handleClose(ws) {
    const clientInfo = clients.get(ws);
    if (!clientInfo) return;

    console.log(`Client disconnected: ${clientInfo.playerName}`);
    clients.delete(ws);

    const { roomId } = clientInfo;
    const game = games.get(roomId);
    if (!game) return;

    // Don't remove the player, they can rejoin with their token
    addLog(game, `${clientInfo.playerName} disconnected`);

    // Clean up empty games after 5 minutes of no players
    const isEmpty = () => !Array.from(clients.values()).some(c => c.roomId === roomId);
    if (isEmpty()) {
        setTimeout(() => {
            if (isEmpty()) {
                console.log(`Cleaning up empty room: ${roomId}`);
                games.delete(roomId);
            }
        }, 5 * 60 * 1000).unref?.(); // never keeps the process alive by itself
    }
}

function handleMessage(ws, message) {
    const { type, ...data } = message;

    switch (type) {
        case 'create-room':
            handleCreateRoom(ws, data);
            break;
        case 'join-room':
            handleJoinRoom(ws, data);
            break;
        case 'rejoin-room':
            handleRejoinRoom(ws, data);
            break;
        case 'leave-room':
            handleLeaveRoom(ws);
            break;
        case 'start-game':
            handleStartGame(ws, data);
            break;
        case 'play-card':
        case 'card-action':
        case 'protection-response':
            handleGameMove(ws, type, data);
            break;
        case 'add-bot':
            handleAddBot(ws);
            break;
        case 'remove-bot':
            handleRemoveBot(ws, data);
            break;
        case 'next-round':
            handleNextRound(ws, data);
            break;
        default:
            ws.send(JSON.stringify({ type: 'error', message: 'Unknown message type' }));
    }
}

function handleCreateRoom(ws, data) {
    const roomId = createRoomId();
    const player = createPlayer(cleanName(data.playerName, 'Player'));
    const { id: playerId, name: playerName, token } = player;

    const game = createGame(roomId);
    game.hostId = playerId;
    game.players.push(player);

    games.set(roomId, game);
    clients.set(ws, { playerId, playerName, roomId });

    ws.send(JSON.stringify({
        type: 'room-created',
        roomId,
        playerId,
        token,
        isHost: true
    }));

    ws.send(JSON.stringify({
        type: 'game-state',
        state: getGameState(game, playerId)
    }));
}

function handleJoinRoom(ws, data) {
    const { roomId } = data;
    const game = games.get(roomId);

    if (!game) {
        ws.send(JSON.stringify({ type: 'error', message: 'Room not found' }));
        return;
    }

    if (game.phase !== 'lobby') {
        ws.send(JSON.stringify({ type: 'error', message: 'Game already started' }));
        return;
    }

    if (game.players.length >= MAX_PLAYERS) {
        ws.send(JSON.stringify({ type: 'error', message: 'Room is full' }));
        return;
    }

    const player = createPlayer(cleanName(data.playerName, `Player ${game.players.length + 1}`));
    const { id: playerId, name: playerName, token } = player;
    game.players.push(player);

    clients.set(ws, { playerId, playerName, roomId });

    ws.send(JSON.stringify({
        type: 'room-joined',
        roomId,
        playerId,
        token,
        isHost: game.hostId === playerId
    }));

    addLog(game, `${playerName} joined the game`);

    // Notify all players
    broadcastGameState(game);
}

function handleRejoinRoom(ws, data) {
    const { roomId, playerId, token } = data;
    const game = games.get(roomId);
    const player = game && game.players.find(p => p.id === playerId && !p.left);

    if (!player || player.token !== token) {
        ws.send(JSON.stringify({
            type: 'rejoin-failed',
            message: 'That game is no longer available'
        }));
        return;
    }

    // Update the client connection
    const playerName = player.name;
    clients.set(ws, { playerId, playerName, roomId });

    ws.send(JSON.stringify({
        type: 'room-rejoined',
        roomId,
        playerId,
        token,
        isHost: game.hostId === playerId
    }));

    addLog(game, `${playerName} reconnected`);

    // Send current game state, and any question this player still has to answer
    broadcastGameState(game);
    sendPrompt(game, playerId);
}

function handleLeaveRoom(ws) {
    const clientInfo = clients.get(ws);
    if (!clientInfo) return;
    clients.delete(ws);

    const game = games.get(clientInfo.roomId);
    const player = game && game.players.find(p => p.id === clientInfo.playerId);
    if (!player) return;

    // Mid-game the seat stays (eliminated) so indices hold until the next round
    player.left = true;
    if (game.phase === 'lobby') {
        removeDepartedPlayers(game);
    }

    const remaining = game.players.filter(p => !p.left && !p.isBot);
    if (remaining.length === 0) {
        games.delete(game.roomId);
        return;
    }
    if (game.hostId === player.id) {
        game.hostId = remaining[0].id;
    }
    addLog(game, `${player.name} left the game`);

    if (game.phase === 'playing' && !player.eliminated) {
        withdrawFromRound(game, player);
    }
    broadcastGameState(game);
}

function withdrawFromRound(game, player) {
    player.eliminated = true;
    const pending = game.pendingAction;

    if (game.players.filter(p => !p.eliminated).length === 1) {
        endRound(game);
    } else if (game.players[game.currentPlayerIndex] === player) {
        finishTurn(game);
    } else if (pending && pending.waitingOn) {
        if (pending.waitingOn.includes(player.id)) {
            recordConsent(game, player, false);
        }
    } else if (pending && TARGETED_ACTIONS.includes(pending.action) &&
               eligibleTargets(game, pending.playerId, pending.action).length === 0) {
        addLog(game, 'There are no eligible targets left!');
        finishTurn(game);
    }
}

function removeDepartedPlayers(game) {
    const idAt = index => index === null ? null : game.players[index].id;
    const roundWinnerId = idAt(game.lastRoundWinner);
    const gameWinnerId = idAt(game.lastGameWinner);

    game.players = game.players.filter(p => !p.left);

    const indexOf = id => {
        const index = game.players.findIndex(p => p.id === id);
        return index === -1 ? null : index;
    };
    game.lastRoundWinner = indexOf(roundWinnerId);
    game.lastGameWinner = indexOf(gameWinnerId);
}

// The game, if this socket belongs to its host and it has not started yet
function lobbyOfHost(ws) {
    const clientInfo = clients.get(ws);
    const game = clientInfo && games.get(clientInfo.roomId);
    return game && game.hostId === clientInfo.playerId && game.phase === 'lobby' ? game : null;
}

function handleAddBot(ws) {
    const game = lobbyOfHost(ws);
    if (!game || game.players.length >= MAX_PLAYERS) return;

    const name = BOT_NAMES.find(n => !game.players.some(p => p.name === n));
    game.players.push(createPlayer(name, true));
    addLog(game, `${name} joined the game`);
    broadcastGameState(game);
}

function handleRemoveBot(ws, data) {
    const game = lobbyOfHost(ws);
    if (!game) return;

    const bot = game.players.find(p => p.isBot && p.id === data.playerId);
    if (!bot) return;

    bot.left = true;
    removeDepartedPlayers(game);
    broadcastGameState(game);
}

function handleStartGame(ws, data) {
    const clientInfo = clients.get(ws);
    if (!clientInfo) return;

    const game = games.get(clientInfo.roomId);
    if (!game) return;

    if (game.hostId !== clientInfo.playerId) {
        ws.send(JSON.stringify({ type: 'error', message: 'Only host can start game' }));
        return;
    }

    if (game.phase !== 'lobby') {
        sendError(ws, 'Game already started');
        return;
    }

    if (game.players.length < 2) {
        ws.send(JSON.stringify({ type: 'error', message: 'Need at least 2 players' }));
        return;
    }

    game.tokensNeeded = tokensNeededFor(game.players.length);
    startRound(game);
}

// Moves shared by people and bots: (game, playerId, data, reject)
const GAME_MOVES = {
    'play-card': playCard,
    'card-action': takeCardAction,
    'protection-response': answerConsent
};

function handleGameMove(ws, type, data) {
    const clientInfo = clients.get(ws);
    if (!clientInfo) return;

    const game = games.get(clientInfo.roomId);
    if (!game) return;

    GAME_MOVES[type](game, clientInfo.playerId, data, message => sendError(ws, message));
}

function playCard(game, playerId, data, reject) {
    const result = handlePlayCard(game, playerId, data.cardValue);
    if (result.error) {
        reject(result.error);
        return;
    }

    const player = game.players[game.currentPlayerIndex];
    resolvePlayedCard(game, player, result.card);
    broadcastGameState(game);
}

function eligibleTargets(game, playerId, action) {
    // Protected players can still be asked to trade hands; they may decline
    return game.players.filter(p =>
        p.id !== playerId && !p.eliminated && (action === 'trade-hands' || !p.protected)
    );
}

// Resolves the card, or records in game.pendingAction what has to be decided first
function resolvePlayedCard(game, player, card) {
    const { action } = card;

    if (action === 'look-deck' && game.deck.length === 0) {
        addLog(game, `Deck is empty! Nothing happens.`);
    } else if (TARGETED_ACTIONS.includes(action) &&
               eligibleTargets(game, player.id, action).length === 0) {
        addLog(game, `${player.name} played ${card.name} but there are no eligible targets!`);
    } else if (CHOICE_ACTIONS.includes(action)) {
        game.pendingAction = { action, playerId: player.id, card };
        const seat = game.players.indexOf(player);
        if (action === 'look-deck') game.knowledge.peekTop(seat, game.deck[game.deck.length - 1].value);
        if (action === 'look-eliminated') game.knowledge.peekFaceDown(seat, game.eliminatedCard.value);
        sendPrompt(game, player.id);
        return;
    } else if (action === 'protect') {
        player.protected = true;
        addLog(game, `${player.name} is protected until their next turn`, { type: 'ward', by: player.id });
    } else if (action === 'reshuffle-all') {
        const protectedPlayers = game.players.filter(p => !p.eliminated && p.protected);
        if (protectedPlayers.length > 0) {
            addLog(game, `${player.name} played Chaos Shuffle - asking protected players if they want to shuffle`);
            askForConsent(game, action, player, protectedPlayers);
            return;
        }
        reshuffleHands(game, []);
    } else if (action === 'force-swap-archmage') {
        const archmagePlayer = game.players.find(p =>
            p !== player && !p.eliminated && p.hand.value === 10
        );
        if (archmagePlayer) {
            swapHands(game, player, archmagePlayer);
            game.knowledge.reveal(game.players.indexOf(player), 10);
            game.knowledge.note({ target: game.players.indexOf(archmagePlayer), worked: true });
            addLog(game, `${player.name} swapped hands with ${archmagePlayer.name} who had the Archmage Supreme!`,
                { type: 'steal', by: player.id, target: archmagePlayer.id });
        } else {
            addLog(game, `No other player has the Archmage Supreme!`);
            game.players.forEach((p, seat) => {
                if (p !== player && !p.eliminated) game.knowledge.ruleOut(seat, 10);
            });
        }
    } else if (action === 'special-zero') {
        addLog(game, `Wild Magic has no immediate effect`);
    }

    finishTurn(game);
}

function swapHands(game, a, b) {
    [a.hand, b.hand] = [b.hand, a.hand];
    game.knowledge.swap(game.players.indexOf(a), game.players.indexOf(b), a.hand.value, b.hand.value);
}

function askForConsent(game, action, fromPlayer, protectedPlayers) {
    game.pendingAction = {
        action,
        playerId: fromPlayer.id,
        waitingOn: protectedPlayers.map(p => p.id),
        accepted: []
    };
    protectedPlayers.forEach(p => sendPrompt(game, p.id));
}

function isAwaiting(game, playerId) {
    const pending = game.pendingAction;
    if (!pending) return false;
    return pending.waitingOn ? pending.waitingOn.includes(playerId) : pending.playerId === playerId;
}

// Sends playerId the question the game is waiting for them to answer, if any
function sendPrompt(game, playerId) {
    if (!isAwaiting(game, playerId)) return;

    const pending = game.pendingAction;
    if (pending.waitingOn) {
        sendToPlayer(game, playerId, {
            type: 'protection-choice',
            action: pending.action,
            fromPlayer: game.players.find(p => p.id === pending.playerId).name,
            fromPlayerId: pending.playerId
        });
    } else {
        const prompt = { type: 'card-action-required', action: pending.action, card: pending.card };
        if (pending.action === 'look-deck') {
            prompt.topCard = game.deck[game.deck.length - 1];
        } else if (pending.action === 'look-eliminated') {
            prompt.eliminatedCard = game.eliminatedCard;
        }
        sendToPlayer(game, playerId, prompt);
    }
}

function takeCardAction(game, playerId, data, reject) {
    const pending = game.pendingAction;
    if (!pending || pending.waitingOn || pending.playerId !== playerId ||
        pending.action !== data.action) {
        reject('That action is not available right now');
        return;
    }

    const { action, targetPlayerId, value, placement, swap } = data;
    const player = game.players[game.currentPlayerIndex];
    const target = eligibleTargets(game, player.id, action).find(p => p.id === targetPlayerId);
    const { knowledge } = game;
    const targetSeat = game.players.indexOf(target);

    if (TARGETED_ACTIONS.includes(action) && !target) {
        reject('Invalid target');
        sendPrompt(game, player.id);
        return;
    }
    if (action === 'guess' && (value === 1 || !CARDS.some(c => c.value === value))) {
        reject('Invalid guess');
        sendPrompt(game, player.id);
        return;
    }

    if (target) knowledge.note({ target: targetSeat });

    switch (action) {
        case 'guess':
            knowledge.note({ value, worked: target.hand.value === value });
            if (target.hand.value === value) {
                target.eliminated = true;
                knowledge.reveal(targetSeat, value);
                addLog(game, `${player.name} guessed ${value} - CORRECT! ${target.name} is ELIMINATED!`,
                    { type: 'guess', by: player.id, target: target.id, value, hit: true });
            } else {
                knowledge.ruleOut(targetSeat, value);
                addLog(game, `${player.name} guessed that ${target.name} has ${value} - WRONG!`,
                    { type: 'guess', by: player.id, target: target.id, value, hit: false });
            }
            break;

        case 'look-deck':
            if (placement === 'bottom') {
                game.deck.unshift(game.deck.pop());
                knowledge.topToBottom();
                knowledge.note({ worked: true });
                addLog(game, `${player.name} moved the top card to the bottom`, { type: 'peek', by: player.id, moved: true });
            } else {
                addLog(game, `${player.name} left the top card on top`, { type: 'peek', by: player.id, moved: false });
            }
            break;

        case 'look-eliminated':
            if (swap === true) {
                [player.hand, game.eliminatedCard] = [game.eliminatedCard, player.hand];
                knowledge.swapFaceDown(game.currentPlayerIndex, player.hand.value, game.eliminatedCard.value);
                knowledge.note({ worked: true });
                addLog(game, `${player.name} swapped with the face-down card`, { type: 'reversal', by: player.id, moved: true });
            } else {
                addLog(game, `${player.name} kept their card`);
            }
            break;

        case 'compare': {
            const playerValue = player.hand.value;
            const targetValue = target.hand.value;
            const loser = playerValue === targetValue ? null : playerValue < targetValue ? player : target;
            knowledge.duel(game.currentPlayerIndex, targetSeat, playerValue, targetValue);
            // The duellists see both cards, everyone else only the one that lost
            const event = { type: 'duel', by: player.id, target: target.id, loser: loser && loser.id };
            addLog(game, `${player.name} duels ${target.name}`,
                { ...event, values: [loser === player ? playerValue : null, loser === target ? targetValue : null] },
                {
                    ids: [player.id, target.id],
                    message: `${player.name} (${playerValue}) vs ${target.name} (${targetValue})`,
                    event: { ...event, values: [playerValue, targetValue] }
                });

            if (!loser) {
                addLog(game, `Tie! Nothing happens.`);
            } else {
                loser.eliminated = true;
                addLog(game, `${loser.name} had the lower card (${loser.hand.value}) and is ELIMINATED!`);
            }
            break;
        }

        case 'trade-hands':
            if (target.protected) {
                addLog(game, `${player.name} wants to trade hands with ${target.name} (protected)`);
                askForConsent(game, action, player, [target]);
                broadcastGameState(game);
                return;
            }
            swapHands(game, player, target);
            knowledge.note({ worked: true });
            addLog(game, `${player.name} traded hands with ${target.name}`, { type: 'trade', by: player.id, target: target.id });
            break;

        case 'force-play': {
            const forcedCard = target.hand;
            knowledge.note({ value: forcedCard.value });
            addLog(game, `${target.name} was forced to play ${forcedCard.name} ${forcedCard.emoji} (no action!)`,
                { type: 'forced', by: player.id, target: target.id, value: forcedCard.value });
            target.playedCards.push(forcedCard);
            game.playedCards.push({ player: target, card: forcedCard });

            if (forcedCard.value === 10) {
                target.eliminated = true;
                addLog(game, `${target.name} was forced to play Archmage Supreme and is ELIMINATED!`);
            } else if (game.deck.length > 0) {
                target.hand = game.deck.pop();
                knowledge.replaceHand(targetSeat, target.hand.value);
                addLog(game, `${target.name} drew a new card`, { type: 'draw', by: target.id });
            } else {
                // Nothing left to draw: the card counts as played but stays in hand
                knowledge.reveal(targetSeat, forcedCard.value);
            }
            break;
        }
    }

    finishTurn(game);
    broadcastGameState(game);
}

function handleNextRound(ws, data) {
    const clientInfo = clients.get(ws);
    if (!clientInfo) return;

    const game = games.get(clientInfo.roomId);
    if (!game) return;

    if (game.phase !== 'round-end' && game.phase !== 'game-over') return;

    if (game.phase === 'round-end' && game.hostId !== clientInfo.playerId) {
        sendError(ws, 'Only host can start the next round');
        return;
    }

    removeDepartedPlayers(game);
    const backToLobby = game.players.length < 2;

    if (game.phase === 'game-over' || backToLobby) {
        // Reset for new game
        game.players.forEach(p => {
            p.tokens = 0;
            p.eliminated = false;
            p.protected = false;
            p.playedCards = [];
        });
        game.roundNumber = 1;
        game.lastRoundWinner = null;
        game.tokensNeeded = tokensNeededFor(game.players.length);
    }

    if (backToLobby) {
        game.phase = 'lobby';
        addLog(game, 'Not enough players - waiting for others to join');
        broadcastGameState(game);
    } else {
        startRound(game);
    }
}

function reshuffleHands(game, consentingIds) {
    const participants = game.players.filter(p =>
        !p.eliminated && (!p.protected || consentingIds.includes(p.id))
    );
    participants.forEach(p => {
        game.deck.push(p.hand);
        p.protected = false;
    });
    shuffleDeck(game.deck);
    participants.forEach(p => {
        p.hand = game.deck.pop();
    });
    game.knowledge.reshuffle(participants.map(p => [game.players.indexOf(p), p.hand.value]), game.deck.length);
    addLog(game, `Hands were shuffled back into the deck and redrawn!`,
        { type: 'shuffle', seats: participants.map(p => p.id) });
}

function answerConsent(game, playerId, data) {
    const pending = game.pendingAction;
    if (!pending || !pending.waitingOn || !pending.waitingOn.includes(playerId)) return;

    const player = game.players.find(p => p.id === playerId);
    recordConsent(game, player, data.accepted === true);
    broadcastGameState(game);
}

function recordConsent(game, player, accepted) {
    const pending = game.pendingAction;
    pending.waitingOn = pending.waitingOn.filter(id => id !== player.id);
    if (accepted) {
        pending.accepted.push(player.id);
    } else {
        game.knowledge.refuse(game.players.indexOf(player));
    }
    addLog(game, `${player.name} ${accepted ? 'accepted' : 'declined - protection holds!'}`, accepted ? undefined : { type: 'refuse', by: player.id });

    if (pending.waitingOn.length > 0) return;

    if (pending.action === 'reshuffle-all') {
        reshuffleHands(game, pending.accepted);
    } else if (accepted) {
        const fromPlayer = game.players.find(p => p.id === pending.playerId);
        swapHands(game, fromPlayer, player);
        game.knowledge.note({ worked: true });
        addLog(game, `${fromPlayer.name} traded hands with ${player.name}`, { type: 'trade', by: fromPlayer.id, target: player.id });
    }
    finishTurn(game);
}

const PORT = process.env.PORT || 3000;
if (require.main === module) {
    server.listen(PORT, () => {
        console.log(`Server running on port ${PORT}`);
    });
}

module.exports = { handleMessage, handleClose, games, clients, CARDS };
