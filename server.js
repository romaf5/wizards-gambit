const express = require('express');
const { WebSocketServer } = require('ws');
const http = require('http');
const path = require('path');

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
    { value: 10, name: "Archmage Supreme", count: 1, emoji: "🧙‍♂️", action: "instant-elimination" },
    { value: 9, name: "Spell Thief", count: 1, emoji: "🎭", action: "force-swap-archmage" },
    { value: 8, name: "Mind Swap", count: 1, emoji: "🔄", action: "trade-hands" },
    { value: 7, name: "Chaos Shuffle", count: 1, emoji: "🌀", action: "reshuffle-all" },
    { value: 6, name: "Time Reversal", count: 1, emoji: "⏳", action: "look-eliminated" },
    { value: 5, name: "Puppet Master", count: 2, emoji: "🎪", action: "force-play" },
    { value: 4, name: "Magic Ward", count: 2, emoji: "🛡️", action: "protect" },
    { value: 3, name: "Power Duel", count: 3, emoji: "⚔️", action: "compare" },
    { value: 2, name: "Mystic Vision", count: 3, emoji: "👁️", action: "look-deck" },
    { value: 1, name: "Mind Reader", count: 5, emoji: "💭", action: "guess" },
    { value: 0, name: "Wild Magic", count: 1, emoji: "✨", action: "special-zero" }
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

function createGame(roomId, hostName) {
    return {
        roomId,
        hostId: null,
        players: [],
        deck: [],
        eliminatedCard: null,
        currentPlayerIndex: 0,
        phase: 'lobby', // lobby, playing, round-end, game-over
        drawnCard: null,
        tokensNeeded: 2,
        roundNumber: 1,
        playedCards: [],
        lastRoundWinner: null,
        lastGameWinner: null,
        logs: []
    };
}

function addLog(game, message) {
    game.logs.push({ time: Date.now(), message });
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
}

function getGameState(game, playerId) {
    // Return game state with hidden information
    const player = game.players.find(p => p.id === playerId);

    return {
        roomId: game.roomId,
        phase: game.phase,
        roundNumber: game.roundNumber,
        tokensNeeded: game.tokensNeeded,
        deckSize: game.deck.length,
        currentPlayerIndex: game.currentPlayerIndex,
        players: game.players.map(p => ({
            id: p.id,
            name: p.name,
            tokens: p.tokens,
            totalWins: p.totalWins,
            eliminated: p.eliminated,
            protected: p.protected,
            playedCards: p.playedCards,
            hasCard: !!p.hand
        })),
        myHand: player ? player.hand : null,
        myIndex: game.players.findIndex(p => p.id === playerId),
        drawnCard: (game.currentPlayerIndex === game.players.findIndex(p => p.id === playerId)) ? game.drawnCard : null,
        logs: game.logs.slice(-50) // Last 50 logs
    };
}

function startRound(game) {
    addLog(game, `=== Round ${game.roundNumber} Start ===`);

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
    const playerCount = game.players.length;
    if (playerCount === 2) {
        const faceUp1 = game.deck.pop();
        const faceUp2 = game.deck.pop();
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
    if (game.deck.length > 0) {
        game.drawnCard = game.deck.pop();
        addLog(game, `${game.players[game.currentPlayerIndex].name} drew a card`);
    } else {
        game.drawnCard = null;
    }

    // Notify all players
    broadcastGameState(game);
}

function handlePlayCard(game, playerId, cardValue) {
    const playerIndex = game.players.findIndex(p => p.id === playerId);
    if (playerIndex !== game.currentPlayerIndex) {
        return { error: 'Not your turn' };
    }

    const player = game.players[playerIndex];
    let cardToPlay, cardToKeep;

    if (player.hand.value === cardValue) {
        cardToPlay = player.hand;
        cardToKeep = game.drawnCard;
    } else if (game.drawnCard && game.drawnCard.value === cardValue) {
        cardToPlay = game.drawnCard;
        cardToKeep = player.hand;
    } else {
        return { error: 'Invalid card' };
    }

    player.hand = cardToKeep;
    game.drawnCard = null;

    addLog(game, `${player.name} played ${cardToPlay.name} ${cardToPlay.emoji}`);
    player.playedCards.push(cardToPlay);
    game.playedCards.push({ player, card: cardToPlay });

    // Handle Archmage Supreme instant elimination
    if (cardToPlay.value === 10) {
        player.eliminated = true;
        addLog(game, `${player.name} is ELIMINATED!`);

        if (checkRoundEnd(game)) {
            endRound(game);
        } else {
            nextTurn(game);
        }
        return { success: true, action: cardToPlay.action };
    }

    return { success: true, action: cardToPlay.action, card: cardToPlay };
}

function checkRoundEnd(game) {
    const activePlayers = game.players.filter(p => !p.eliminated);
    return activePlayers.length === 1 || game.deck.length === 0;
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
    if (game.deck.length === 0) {
        endRound(game);
        return;
    }

    game.drawnCard = game.deck.pop();
    addLog(game, `${game.players[nextIndex].name} drew a card`);

    // Notify all players
    broadcastGameState(game);
}

function endRound(game) {
    addLog(game, `=== Round ${game.roundNumber} End ===`);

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

    // Notify all players
    broadcastGameState(game);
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

    ws.on('close', () => {
        const clientInfo = clients.get(ws);
        if (clientInfo) {
            console.log(`Client disconnected: ${clientInfo.playerName}`);

            const game = games.get(clientInfo.roomId);
            if (game) {
                // Don't remove player, just log disconnection
                // They can rejoin with their playerId
                addLog(game, `${clientInfo.playerName} disconnected`);

                // Clean up empty games after 5 minutes of no players
                const hasConnectedPlayers = Array.from(clients.values()).some(
                    c => c.roomId === clientInfo.roomId
                );

                if (!hasConnectedPlayers) {
                    setTimeout(() => {
                        const stillEmpty = !Array.from(clients.values()).some(
                            c => c.roomId === clientInfo.roomId
                        );
                        if (stillEmpty) {
                            console.log(`Cleaning up empty room: ${clientInfo.roomId}`);
                            games.delete(clientInfo.roomId);
                        }
                    }, 5 * 60 * 1000); // 5 minutes
                }
            }

            clients.delete(ws);
        }
    });
});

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
        case 'start-game':
            handleStartGame(ws, data);
            break;
        case 'play-card':
            handlePlayCardMessage(ws, data);
            break;
        case 'card-action':
            handleCardAction(ws, data);
            break;
        case 'next-round':
            handleNextRound(ws, data);
            break;
        case 'protection-response':
            handleProtectionResponse(ws, data);
            break;
        default:
            ws.send(JSON.stringify({ type: 'error', message: 'Unknown message type' }));
    }
}

function handleCreateRoom(ws, data) {
    const roomId = Math.random().toString(36).substring(7).toUpperCase();
    const playerId = Math.random().toString(36).substring(7);
    const playerName = data.playerName || 'Player';

    const game = createGame(roomId, playerName);
    game.hostId = playerId;
    game.players.push({
        id: playerId,
        name: playerName,
        tokens: 0,
        totalWins: 0,
        hand: null,
        eliminated: false,
        protected: false,
        playedCards: []
    });

    games.set(roomId, game);
    clients.set(ws, { playerId, playerName, roomId });

    ws.send(JSON.stringify({
        type: 'room-created',
        roomId,
        playerId,
        isHost: true
    }));

    ws.send(JSON.stringify({
        type: 'game-state',
        state: getGameState(game, playerId)
    }));
}

function handleJoinRoom(ws, data) {
    const { roomId, playerName } = data;
    const game = games.get(roomId);

    if (!game) {
        ws.send(JSON.stringify({ type: 'error', message: 'Room not found' }));
        return;
    }

    if (game.phase !== 'lobby') {
        ws.send(JSON.stringify({ type: 'error', message: 'Game already started' }));
        return;
    }

    if (game.players.length >= 6) {
        ws.send(JSON.stringify({ type: 'error', message: 'Room is full' }));
        return;
    }

    const playerId = Math.random().toString(36).substring(7);
    game.players.push({
        id: playerId,
        name: playerName || `Player ${game.players.length + 1}`,
        tokens: 0,
        totalWins: 0,
        hand: null,
        eliminated: false,
        protected: false,
        playedCards: []
    });

    clients.set(ws, { playerId, playerName, roomId });

    ws.send(JSON.stringify({
        type: 'room-joined',
        roomId,
        playerId,
        isHost: game.hostId === playerId
    }));

    addLog(game, `${playerName} joined the game`);

    // Notify all players
    broadcastGameState(game);
}

function handleRejoinRoom(ws, data) {
    const { roomId, playerId, playerName } = data;
    const game = games.get(roomId);

    if (!game) {
        ws.send(JSON.stringify({ type: 'error', message: 'Room not found' }));
        return;
    }

    // Check if player exists in the game
    const player = game.players.find(p => p.id === playerId);

    if (!player) {
        ws.send(JSON.stringify({ type: 'error', message: 'Player not found in this room' }));
        return;
    }

    // Update the client connection
    clients.set(ws, { playerId, playerName, roomId });

    ws.send(JSON.stringify({
        type: 'room-rejoined',
        roomId,
        playerId,
        isHost: game.hostId === playerId
    }));

    addLog(game, `${playerName} reconnected`);

    // Send current game state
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

    if (game.players.length < 2) {
        ws.send(JSON.stringify({ type: 'error', message: 'Need at least 2 players' }));
        return;
    }

    game.tokensNeeded = game.players.length <= 3 ? 3 : 2;
    startRound(game);
}

function handlePlayCardMessage(ws, data) {
    const clientInfo = clients.get(ws);
    if (!clientInfo) return;

    const game = games.get(clientInfo.roomId);
    if (!game) return;

    const result = handlePlayCard(game, clientInfo.playerId, data.cardValue);

    if (result.error) {
        ws.send(JSON.stringify({ type: 'error', message: result.error }));
        return;
    }

    // Handle actions that need immediate server response
    if (result.action === 'look-deck') {
        // Send top card to player
        if (game.deck.length > 0) {
            const topCard = game.deck[game.deck.length - 1];
            ws.send(JSON.stringify({
                type: 'card-action-required',
                action: result.action,
                card: result.card,
                topCard: topCard
            }));
        } else {
            addLog(game, `Deck is empty! Nothing happens.`);
            if (!checkRoundEnd(game)) {
                nextTurn(game);
            }
            broadcastGameState(game);
        }
        return;
    } else if (result.action === 'look-eliminated') {
        // Send eliminated card to player
        ws.send(JSON.stringify({
            type: 'card-action-required',
            action: result.action,
            card: result.card,
            eliminatedCard: game.eliminatedCard
        }));
        return;
    }

    // Handle automatic actions
    const player = game.players.find(p => p.id === clientInfo.playerId);

    if (result.action === 'protect') {
        player.protected = true;
        addLog(game, `${player.name} is protected until their next turn`);
        if (!checkRoundEnd(game)) {
            nextTurn(game);
        }
    } else if (result.action === 'reshuffle-all') {
        // Check if there are any protected players
        const protectedPlayers = game.players.filter(p => !p.eliminated && p.protected);

        if (protectedPlayers.length > 0) {
            // Ask each protected player if they want to participate
            addLog(game, `${player.name} played Chaos Shuffle - asking protected players if they want to shuffle`);
            game.pendingAction = {
                type: 'reshuffle-all',
                playerId: clientInfo.playerId,
                responses: [],
                protectedPlayers: protectedPlayers.map(p => p.id)
            };

            protectedPlayers.forEach(p => {
                sendToPlayer(game, p.id, {
                    type: 'protection-choice',
                    action: 'reshuffle-all',
                    fromPlayer: player.name,
                    fromPlayerId: clientInfo.playerId
                });
            });
            broadcastGameState(game);
            return;
        }

        // Collect all cards from players, shuffle deck, redistribute
        game.players.forEach(p => {
            if (!p.eliminated && p.hand) {
                game.deck.push(p.hand);
                p.hand = null;
                p.protected = false;
            }
        });
        shuffleDeck(game.deck);
        game.players.forEach(p => {
            if (!p.eliminated && game.deck.length > 0) {
                p.hand = game.deck.pop();
            }
        });
        addLog(game, `${player.name} reshuffled all hands back into the deck!`);
        if (!checkRoundEnd(game)) {
            nextTurn(game);
        }
    } else if (result.action === 'force-swap-archmage') {
        // Find player with Archmage Supreme and swap hands
        const archmagePlayer = game.players.find(p => !p.eliminated && p.hand && p.hand.value === 10);
        if (archmagePlayer) {
            const temp = player.hand;
            player.hand = archmagePlayer.hand;
            archmagePlayer.hand = temp;
            addLog(game, `${player.name} swapped hands with ${archmagePlayer.name} who had the Archmage Supreme!`);
        } else {
            addLog(game, `${player.name} tried to swap with Archmage Supreme holder, but no one has it!`);
        }
        if (!checkRoundEnd(game)) {
            nextTurn(game);
        }
    } else if (result.action === 'special-zero') {
        // Wild Magic - no special action, just worth 11 if Archmage Supreme is in play
        addLog(game, `${player.name} played Wild Magic - worth 11 if Archmage Supreme is in play at round end!`);
        if (!checkRoundEnd(game)) {
            nextTurn(game);
        }
    } else if (result.action &&
               result.action !== 'instant-elimination') {
        // Check if there are eligible targets for this action
        // Protected players can still be targeted by trade-hands (swap)
        let eligiblePlayers;
        if (result.action === 'trade-hands') {
            // Trade-hands can target protected players
            eligiblePlayers = game.players.filter(p =>
                p.id !== clientInfo.playerId && !p.eliminated
            );
        } else {
            // Other actions cannot target protected players
            eligiblePlayers = game.players.filter(p =>
                p.id !== clientInfo.playerId && !p.eliminated && !p.protected
            );
        }

        if ((result.action === 'guess' || result.action === 'compare' ||
             result.action === 'trade-hands' || result.action === 'force-play')
            && eligiblePlayers.length === 0) {
            // No eligible targets, skip action
            addLog(game, `${player.name} played ${result.card.name} but there are no eligible targets!`);
            if (!checkRoundEnd(game)) {
                nextTurn(game);
            }
        } else {
            // Card requires additional action from player
            ws.send(JSON.stringify({
                type: 'card-action-required',
                action: result.action,
                card: result.card
            }));
        }
    } else {
        // No action needed, move to next turn
        if (!checkRoundEnd(game)) {
            nextTurn(game);
        }
    }

    // Notify all players
    broadcastGameState(game);
}

function handleCardAction(ws, data) {
    const clientInfo = clients.get(ws);
    if (!clientInfo) return;

    const game = games.get(clientInfo.roomId);
    if (!game) return;

    const { action, targetPlayerId, value, placement, swap } = data;
    const playerIndex = game.players.findIndex(p => p.id === clientInfo.playerId);
    const player = game.players[playerIndex];

    switch (action) {
        case 'guess':
            const targetPlayer = game.players.find(p => p.id === targetPlayerId);
            if (targetPlayer && targetPlayer.hand.value === value) {
                targetPlayer.eliminated = true;
                addLog(game, `${player.name} guessed ${value} - CORRECT! ${targetPlayer.name} is ELIMINATED!`);
            } else {
                addLog(game, `${player.name} guessed ${value} - WRONG!`);
            }
            break;

        case 'look-deck':
            // Move top card based on player choice
            if (placement === 'bottom' && game.deck.length > 0) {
                const card = game.deck.pop();
                game.deck.unshift(card);
                addLog(game, `${player.name} moved the top card to the bottom`);
            } else {
                addLog(game, `${player.name} left the top card on top`);
            }
            break;

        case 'look-eliminated':
            // Swap with eliminated card if chosen
            if (swap === true) {
                const temp = player.hand;
                player.hand = game.eliminatedCard;
                game.eliminatedCard = temp;
                addLog(game, `${player.name} swapped with the eliminated card (${game.eliminatedCard.name})`);
            } else {
                addLog(game, `${player.name} kept their card`);
            }
            break;

        case 'compare':
            const compareTarget = game.players.find(p => p.id === targetPlayerId);
            if (compareTarget) {
                // If target is protected, ask them if they want to participate
                if (compareTarget.protected && !data.targetAccepted) {
                    // Send confirmation request to the protected player
                    sendToPlayer(game, targetPlayerId, {
                        type: 'protection-choice',
                        action: 'compare',
                        fromPlayer: player.name,
                        fromPlayerId: clientInfo.playerId
                    });
                    addLog(game, `${player.name} wants to compare cards with ${compareTarget.name} (protected)`);
                    // Store pending action
                    game.pendingAction = {
                        type: 'compare',
                        playerId: clientInfo.playerId,
                        targetPlayerId: targetPlayerId
                    };
                    broadcastGameState(game);
                    return;
                }

                const currentValue = player.hand.value;
                const targetValue = compareTarget.hand.value;

                addLog(game, `${player.name} (${currentValue}) vs ${compareTarget.name} (${targetValue})`);

                if (currentValue < targetValue) {
                    player.eliminated = true;
                    addLog(game, `${player.name} had the lower card and is ELIMINATED!`);
                } else if (targetValue < currentValue) {
                    compareTarget.eliminated = true;
                    addLog(game, `${compareTarget.name} had the lower card and is ELIMINATED!`);
                } else {
                    addLog(game, `Tie! Nothing happens.`);
                }
            }
            break;

        case 'trade-hands':
            const tradeTarget = game.players.find(p => p.id === targetPlayerId);
            if (tradeTarget) {
                // If target is protected, ask them if they want to participate
                if (tradeTarget.protected && !data.targetAccepted) {
                    // Send confirmation request to the protected player
                    sendToPlayer(game, targetPlayerId, {
                        type: 'protection-choice',
                        action: 'trade-hands',
                        fromPlayer: player.name,
                        fromPlayerId: clientInfo.playerId
                    });
                    addLog(game, `${player.name} wants to trade hands with ${tradeTarget.name} (protected)`);
                    // Store pending action
                    game.pendingAction = {
                        type: 'trade-hands',
                        playerId: clientInfo.playerId,
                        targetPlayerId: targetPlayerId
                    };
                    broadcastGameState(game);
                    return;
                }

                const temp = player.hand;
                player.hand = tradeTarget.hand;
                tradeTarget.hand = temp;
                addLog(game, `${player.name} traded hands with ${tradeTarget.name}`);
            }
            break;

        case 'force-play':
            const forceTarget = game.players.find(p => p.id === targetPlayerId);
            if (forceTarget) {
                const forcedCard = forceTarget.hand;
                addLog(game, `${forceTarget.name} was forced to play ${forcedCard.name} ${forcedCard.emoji} (no action!)`);
                forceTarget.playedCards.push(forcedCard);
                game.playedCards.push({ player: forceTarget, card: forcedCard });

                // Check if Archmage Supreme
                if (forcedCard.value === 10) {
                    forceTarget.eliminated = true;
                    addLog(game, `${forceTarget.name} was forced to play Archmage Supreme and is ELIMINATED!`);
                }

                // Draw new card for target
                if (game.deck.length > 0 && !forceTarget.eliminated) {
                    forceTarget.hand = game.deck.pop();
                    addLog(game, `${forceTarget.name} drew a new card`);
                }
            }
            break;
    }

    if (checkRoundEnd(game)) {
        endRound(game);
    } else {
        nextTurn(game);
    }

    broadcastGameState(game);
}

function handleNextRound(ws, data) {
    const clientInfo = clients.get(ws);
    if (!clientInfo) return;

    const game = games.get(clientInfo.roomId);
    if (!game) return;

    if (game.phase === 'round-end') {
        startRound(game);
    } else if (game.phase === 'game-over') {
        // Reset for new game
        game.players.forEach(p => {
            p.tokens = 0;
            p.eliminated = false;
            p.protected = false;
            p.playedCards = [];
        });
        game.roundNumber = 1;
        game.lastRoundWinner = null;
        startRound(game);
    }
}

function handleProtectionResponse(ws, data) {
    const clientInfo = clients.get(ws);
    if (!clientInfo) return;

    const game = games.get(clientInfo.roomId);
    if (!game || !game.pendingAction) return;

    const { accepted } = data;
    const player = game.players.find(p => p.id === clientInfo.playerId);

    if (game.pendingAction.type === 'reshuffle-all') {
        // Handle reshuffle-all responses
        game.pendingAction.responses.push({
            playerId: clientInfo.playerId,
            accepted
        });

        addLog(game, `${player.name} ${accepted ? 'agreed' : 'declined'} to participate in the shuffle`);

        // Check if all protected players have responded
        if (game.pendingAction.responses.length === game.pendingAction.protectedPlayers.length) {
            // Execute reshuffle with only participating players
            const participatingIds = game.pendingAction.responses
                .filter(r => r.accepted)
                .map(r => r.playerId);

            game.players.forEach(p => {
                if (!p.eliminated && p.hand) {
                    // Include non-protected players and protected players who accepted
                    if (!p.protected || participatingIds.includes(p.id)) {
                        game.deck.push(p.hand);
                        p.hand = null;
                        if (p.protected && participatingIds.includes(p.id)) {
                            p.protected = false; // Remove protection if they participated
                        }
                    }
                }
            });

            shuffleDeck(game.deck);

            game.players.forEach(p => {
                if (!p.eliminated && !p.hand && game.deck.length > 0) {
                    p.hand = game.deck.pop();
                }
            });

            addLog(game, `Reshuffle complete!`);
            game.pendingAction = null;

            if (!checkRoundEnd(game)) {
                nextTurn(game);
            }
            broadcastGameState(game);
        } else {
            // Still waiting for more responses
            broadcastGameState(game);
        }
    } else if (game.pendingAction.type === 'compare' || game.pendingAction.type === 'trade-hands') {
        // Handle trade-hands or compare response
        const targetPlayer = player;
        const sourcePlayer = game.players.find(p => p.id === game.pendingAction.playerId);

        if (accepted) {
            addLog(game, `${targetPlayer.name} accepted the ${game.pendingAction.type === 'trade-hands' ? 'trade' : 'comparison'}`);

            if (game.pendingAction.type === 'trade-hands') {
                // Execute trade
                const temp = sourcePlayer.hand;
                sourcePlayer.hand = targetPlayer.hand;
                targetPlayer.hand = temp;
                addLog(game, `${sourcePlayer.name} traded hands with ${targetPlayer.name}`);
            } else if (game.pendingAction.type === 'compare') {
                // Execute comparison
                const sourceValue = sourcePlayer.hand.value;
                const targetValue = targetPlayer.hand.value;

                addLog(game, `${sourcePlayer.name} (${sourceValue}) vs ${targetPlayer.name} (${targetValue})`);

                if (sourceValue < targetValue) {
                    sourcePlayer.eliminated = true;
                    addLog(game, `${sourcePlayer.name} had the lower card and is ELIMINATED!`);
                } else if (targetValue < sourceValue) {
                    targetPlayer.eliminated = true;
                    addLog(game, `${targetPlayer.name} had the lower card and is ELIMINATED!`);
                } else {
                    addLog(game, `Tie! Nothing happens.`);
                }
            }
        } else {
            addLog(game, `${targetPlayer.name} declined - protection holds!`);
        }

        game.pendingAction = null;

        if (checkRoundEnd(game)) {
            endRound(game);
        } else {
            nextTurn(game);
        }

        broadcastGameState(game);
    }
}

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
});
