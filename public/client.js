// WebSocket connection
let ws = null;
let gameState = null;
let myPlayerId = null;
let myPlayerName = null;
let roomId = null;
let isHost = false;
let reconnectAttempts = 0;
const MAX_RECONNECT_ATTEMPTS = 5;

// Initialize
function init() {
    document.getElementById('create-room-btn').addEventListener('click', createRoom);
    document.getElementById('join-room-btn').addEventListener('click', joinRoom);
    document.getElementById('leave-room-btn').addEventListener('click', leaveRoom);
    document.getElementById('start-game-btn').addEventListener('click', startGame);
    document.getElementById('next-round-btn').addEventListener('click', nextRound);
    document.getElementById('play-again-btn').addEventListener('click', playAgain);
    document.getElementById('leave-game-btn').addEventListener('click', leaveGame);
    document.getElementById('quit-game-btn').addEventListener('click', quitGame);

    // Try to restore session
    restoreSession();
}

function saveSession() {
    if (myPlayerId && roomId) {
        sessionStorage.setItem('gameSession', JSON.stringify({
            playerId: myPlayerId,
            playerName: myPlayerName,
            roomId: roomId,
            isHost: isHost
        }));
    }
}

function restoreSession() {
    const saved = sessionStorage.getItem('gameSession');
    if (saved) {
        try {
            const session = JSON.parse(saved);
            myPlayerId = session.playerId;
            myPlayerName = session.playerName;
            roomId = session.roomId;
            isHost = session.isHost;

            console.log('Restoring session for', myPlayerName, 'in room', roomId);
            connectWebSocket(true); // Reconnect mode
        } catch (e) {
            console.error('Failed to restore session:', e);
            sessionStorage.removeItem('gameSession');
        }
    }
}

function clearSession() {
    sessionStorage.removeItem('gameSession');
    myPlayerId = null;
    myPlayerName = null;
    roomId = null;
    isHost = false;
}

function connectWebSocket(isReconnect = false) {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}`;

    ws = new WebSocket(wsUrl);

    ws.onopen = () => {
        console.log('Connected to server');
        reconnectAttempts = 0;

        // If reconnecting, rejoin the game
        if (isReconnect && myPlayerId && roomId) {
            console.log('Rejoining game...');
            ws.send(JSON.stringify({
                type: 'rejoin-room',
                roomId: roomId,
                playerId: myPlayerId,
                playerName: myPlayerName
            }));
        }
    };

    ws.onmessage = (event) => {
        const message = JSON.parse(event.data);
        handleServerMessage(message);
    };

    ws.onclose = () => {
        console.log('Disconnected from server');

        // Try to reconnect if we have a session
        if (myPlayerId && roomId && reconnectAttempts < MAX_RECONNECT_ATTEMPTS) {
            reconnectAttempts++;
            console.log(`Reconnecting... attempt ${reconnectAttempts}/${MAX_RECONNECT_ATTEMPTS}`);
            setTimeout(() => connectWebSocket(true), 2000 * reconnectAttempts);
        } else {
            showScreen('lobby-screen');
            if (reconnectAttempts >= MAX_RECONNECT_ATTEMPTS) {
                alert('Failed to reconnect. Please rejoin the game.');
                clearSession();
            }
        }
    };

    ws.onerror = (error) => {
        console.error('WebSocket error:', error);
    };
}

function handleServerMessage(message) {
    console.log('Received:', message);

    switch (message.type) {
        case 'room-created':
            myPlayerId = message.playerId;
            roomId = message.roomId;
            isHost = message.isHost;
            saveSession();
            showWaitingRoom();
            break;

        case 'room-joined':
        case 'room-rejoined':
            myPlayerId = message.playerId;
            roomId = message.roomId;
            isHost = message.isHost;
            saveSession();
            showWaitingRoom();
            break;

        case 'game-state':
            gameState = message.state;
            updateGameUI();
            break;

        case 'card-action-required':
            showCardActionModal(message.action, message.card, message.topCard, message.eliminatedCard);
            break;

        case 'protection-choice':
            showProtectionChoiceModal(message.action, message.fromPlayer);
            break;

        case 'error':
            alert(message.message);
            break;
    }
}

function createRoom() {
    const playerName = document.getElementById('create-name').value.trim() || 'Player';
    myPlayerName = playerName;

    connectWebSocket();

    ws.addEventListener('open', () => {
        ws.send(JSON.stringify({
            type: 'create-room',
            playerName
        }));
    });
}

function joinRoom() {
    const playerName = document.getElementById('join-name').value.trim() || 'Player';
    const roomCode = document.getElementById('room-code').value.trim().toUpperCase();

    if (!roomCode) {
        alert('Please enter a room code');
        return;
    }

    myPlayerName = playerName;
    connectWebSocket();

    ws.addEventListener('open', () => {
        ws.send(JSON.stringify({
            type: 'join-room',
            roomId: roomCode,
            playerName
        }));
    });
}

function leaveRoom() {
    clearSession();
    if (ws) {
        ws.close();
    }
    showScreen('lobby-screen');
}

function startGame() {
    ws.send(JSON.stringify({ type: 'start-game' }));
}

function playCard(cardValue) {
    ws.send(JSON.stringify({
        type: 'play-card',
        cardValue
    }));
}

function nextRound() {
    ws.send(JSON.stringify({ type: 'next-round' }));
    document.getElementById('round-end-modal').style.display = 'none';
}

function playAgain() {
    ws.send(JSON.stringify({ type: 'next-round' }));
    document.getElementById('game-over-modal').style.display = 'none';
}

function leaveGame() {
    clearSession();
    if (ws) {
        ws.close();
    }
    showScreen('lobby-screen');
}

function quitGame() {
    if (confirm('Are you sure you want to quit the game? You will lose your current progress.')) {
        clearSession();
        if (ws) {
            ws.close();
        }
        showScreen('lobby-screen');
    }
}

function showScreen(screenId) {
    document.querySelectorAll('.screen').forEach(screen => {
        screen.classList.remove('active');
    });
    document.getElementById(screenId).classList.add('active');
}

function showWaitingRoom() {
    showScreen('waiting-screen');
    document.getElementById('room-code-display').textContent = roomId;

    if (isHost) {
        document.getElementById('host-controls').style.display = 'block';
    }
}

function updateGameUI() {
    if (!gameState) return;

    if (gameState.phase === 'lobby') {
        // Update waiting room
        updateWaitingRoom();
    } else if (gameState.phase === 'playing') {
        // Hide modals when returning to playing phase
        document.getElementById('round-end-modal').style.display = 'none';
        document.getElementById('game-over-modal').style.display = 'none';
        showScreen('game-screen');
        updateGameScreen();
    } else if (gameState.phase === 'round-end') {
        showRoundEndModal();
    } else if (gameState.phase === 'game-over') {
        showGameOverModal();
    }
}

function updateWaitingRoom() {
    const playersList = document.getElementById('players-list');
    const playerCount = document.getElementById('player-count');

    playersList.innerHTML = '';
    gameState.players.forEach(player => {
        const li = document.createElement('li');
        li.textContent = player.name;
        if (player.id === myPlayerId) {
            li.textContent += ' (You)';
            li.style.fontWeight = 'bold';
        }
        playersList.appendChild(li);
    });

    playerCount.textContent = gameState.players.length;
}

function updateGameScreen() {
    // Update header
    document.getElementById('room-display').textContent = roomId;
    document.getElementById('round-display').textContent = gameState.roundNumber;
    document.getElementById('deck-size').textContent = gameState.deckSize;
    document.getElementById('tokens-needed').textContent = gameState.tokensNeeded;

    // Update tokens
    updateTokensDisplay();

    // Update leaderboard
    updateLeaderboard();

    // Update players
    updatePlayersDisplay();

    // Update my hand
    updateMyHand();
}

function updateTokensDisplay() {
    const container = document.getElementById('tokens-display');
    container.innerHTML = '';

    gameState.players.forEach(player => {
        const div = document.createElement('div');
        div.className = 'player-tokens';
        const tokens = '🏆'.repeat(player.tokens);
        div.innerHTML = `<strong>${player.name}:</strong> ${tokens} (${player.tokens})`;
        if (player.id === myPlayerId) {
            div.style.background = '#e8f4f8';
        }
        container.appendChild(div);
    });
}

function updateLeaderboard() {
    const container = document.getElementById('leaderboard-display');
    container.innerHTML = '';

    // Sort players by totalWins (descending), then by name
    const sortedPlayers = [...gameState.players].sort((a, b) => {
        if (b.totalWins !== a.totalWins) {
            return b.totalWins - a.totalWins;
        }
        return a.name.localeCompare(b.name);
    });

    sortedPlayers.forEach((player, index) => {
        const div = document.createElement('div');
        div.className = 'leaderboard-entry';

        // Add medal emoji for top 3
        let medal = '';
        if (index === 0 && player.totalWins > 0) medal = '🥇 ';
        else if (index === 1 && player.totalWins > 0) medal = '🥈 ';
        else if (index === 2 && player.totalWins > 0) medal = '🥉 ';

        div.innerHTML = `<span class="rank">${medal}${index + 1}.</span> <strong>${player.name}:</strong> ${player.totalWins} wins`;

        if (player.id === myPlayerId) {
            div.style.background = '#e8f4f8';
            div.style.fontWeight = 'bold';
        }

        container.appendChild(div);
    });
}

function updatePlayersDisplay() {
    const container = document.getElementById('players-container');
    container.innerHTML = '';

    gameState.players.forEach((player, index) => {
        const div = document.createElement('div');
        div.className = 'player-box';

        if (index === gameState.currentPlayerIndex) {
            div.classList.add('active');
        }
        if (player.eliminated) {
            div.classList.add('eliminated');
        }
        if (player.protected) {
            div.classList.add('protected');
        }
        if (player.id === myPlayerId) {
            div.classList.add('me');
        }

        const playedCards = player.playedCards
            .map(c => `<span class="mini-card">${c.emoji} ${c.value}</span>`)
            .join(' ');

        div.innerHTML = `
            <div class="player-name">
                ${player.name}
                ${player.id === myPlayerId ? ' (You)' : ''}
                ${player.protected ? ' 🛡️' : ''}
                ${player.eliminated ? ' ☠️' : ''}
            </div>
            <div class="player-status">
                ${player.eliminated ? 'ELIMINATED' : (player.hasCard ? 'Has card' : 'No card')}
            </div>
            <div class="played-cards">
                <strong>Played:</strong> ${playedCards || '<em>None</em>'}
            </div>
        `;

        container.appendChild(div);
    });
}

function updateMyHand() {
    const container = document.getElementById('my-hand');
    container.innerHTML = '';

    // Check if it's my turn and if I've drawn a card
    const isMyTurn = gameState.currentPlayerIndex === gameState.myIndex;
    const hasDrawnCard = gameState.drawnCard !== null;

    // Collect all cards in hand
    const cards = [gameState.myHand, gameState.drawnCard].filter(c => c);

    if (cards.length === 0) {
        container.innerHTML = '<p>No card</p>';
        return;
    }

    // Show all cards in hand, make them clickable if it's my turn and I've drawn
    cards.forEach(card => {
        const clickable = isMyTurn && hasDrawnCard;
        const cardEl = createCardElement(card, clickable);
        if (clickable) {
            cardEl.addEventListener('click', () => playCard(card.value));
        }
        container.appendChild(cardEl);
    });
}

function createCardElement(card, clickable = false) {
    const div = document.createElement('div');
    div.className = 'game-card' + (clickable ? ' clickable' : '');
    div.innerHTML = `
        <div class="card-value">${card.value}</div>
        <div class="card-emoji">${card.emoji}</div>
        <div class="card-name">${card.name}</div>
        <div class="card-description">${card.description || ''}</div>
    `;
    return div;
}

function showCardActionModal(action, card, topCard, eliminatedCard) {
    const modal = document.getElementById('action-modal');
    const title = document.getElementById('action-title');
    const description = document.getElementById('action-description');
    const options = document.getElementById('action-options');

    title.textContent = `${card.name} - Choose Action`;
    description.textContent = card.description;
    options.innerHTML = '';

    switch (action) {
        case 'guess':
            showGuessOptions(options);
            break;
        case 'look-deck':
            showLookDeckOptions(options, topCard);
            break;
        case 'look-eliminated':
            showLookEliminatedOptions(options, eliminatedCard);
            break;
        case 'compare':
        case 'trade-hands':
        case 'force-play':
            showPlayerSelectionOptions(options, action);
            break;
        default:
            // Action automatically resolves
            modal.style.display = 'none';
            return;
    }

    modal.style.display = 'flex';
}

function showGuessOptions(container) {
    const players = gameState.players.filter(p =>
        p.id !== myPlayerId && !p.eliminated && !p.protected
    );

    if (players.length === 0) {
        container.innerHTML = '<p>No eligible players</p>';
        return;
    }

    container.innerHTML = '<p>Select a player and guess their card:</p>';

    players.forEach(player => {
        const btn = document.createElement('button');
        btn.className = 'btn btn-secondary';
        btn.textContent = player.name;
        btn.addEventListener('click', () => showGuessValues(player.id));
        container.appendChild(btn);
    });
}

function showGuessValues(targetPlayerId) {
    const container = document.getElementById('action-options');
    container.innerHTML = '<p>Guess their card value (0, 2-10):</p>';

    // Can guess 0 and 2-10, but NOT 1 (Crystal Bowl)
    const guessableValues = [0, 2, 3, 4, 5, 6, 7, 8, 9, 10];

    guessableValues.forEach(value => {
        const btn = document.createElement('button');
        btn.className = 'btn btn-secondary';
        btn.textContent = value;
        btn.addEventListener('click', () => {
            ws.send(JSON.stringify({
                type: 'card-action',
                action: 'guess',
                targetPlayerId,
                value: value
            }));
            document.getElementById('action-modal').style.display = 'none';
        });
        container.appendChild(btn);
    });
}

function showPlayerSelectionOptions(container, action) {
    // Protected players can still be targeted by trade-hands (swap)
    let players;
    if (action === 'trade-hands') {
        players = gameState.players.filter(p =>
            p.id !== myPlayerId && !p.eliminated
        );
    } else {
        players = gameState.players.filter(p =>
            p.id !== myPlayerId && !p.eliminated && !p.protected
        );
    }

    if (players.length === 0) {
        container.innerHTML = '<p>No eligible players</p>';
        setTimeout(() => {
            document.getElementById('action-modal').style.display = 'none';
        }, 2000);
        return;
    }

    container.innerHTML = '<p>Select a player:</p>';

    players.forEach(player => {
        const btn = document.createElement('button');
        btn.className = 'btn btn-secondary';
        btn.textContent = player.name + (player.protected ? ' 🛡️' : '');
        btn.addEventListener('click', () => {
            ws.send(JSON.stringify({
                type: 'card-action',
                action,
                targetPlayerId: player.id
            }));
            document.getElementById('action-modal').style.display = 'none';
        });
        container.appendChild(btn);
    });
}

function showLookDeckOptions(container, topCard) {
    if (!topCard) {
        container.innerHTML = '<p>The deck is empty!</p>';
        setTimeout(() => {
            document.getElementById('action-modal').style.display = 'none';
        }, 2000);
        return;
    }

    // Show the top card
    container.innerHTML = `
        <div style="margin-bottom: 20px;">
            <p><strong>Top card of the deck:</strong></p>
            <div class="game-card" style="margin: 10px auto; max-width: 200px;">
                <div class="card-value">${topCard.value}</div>
                <div class="card-emoji">${topCard.emoji}</div>
                <div class="card-name">${topCard.name}</div>
            </div>
        </div>
        <p>Where would you like to place this card?</p>
    `;

    // Add placement buttons
    const topBtn = document.createElement('button');
    topBtn.className = 'btn btn-primary';
    topBtn.textContent = 'Leave on Top';
    topBtn.style.margin = '5px';
    topBtn.addEventListener('click', () => {
        ws.send(JSON.stringify({
            type: 'card-action',
            action: 'look-deck',
            placement: 'top'
        }));
        document.getElementById('action-modal').style.display = 'none';
    });

    const bottomBtn = document.createElement('button');
    bottomBtn.className = 'btn btn-secondary';
    bottomBtn.textContent = 'Move to Bottom';
    bottomBtn.style.margin = '5px';
    bottomBtn.addEventListener('click', () => {
        ws.send(JSON.stringify({
            type: 'card-action',
            action: 'look-deck',
            placement: 'bottom'
        }));
        document.getElementById('action-modal').style.display = 'none';
    });

    container.appendChild(topBtn);
    container.appendChild(bottomBtn);
}

function showLookEliminatedOptions(container, eliminatedCard) {
    if (!eliminatedCard) {
        container.innerHTML = '<p>No eliminated cards to view!</p>';
        setTimeout(() => {
            document.getElementById('action-modal').style.display = 'none';
        }, 2000);
        return;
    }

    // Show the eliminated card and current card
    container.innerHTML = `
        <div style="margin-bottom: 20px;">
            <p><strong>Eliminated card:</strong></p>
            <div class="game-card" style="margin: 10px auto; max-width: 200px;">
                <div class="card-value">${eliminatedCard.value}</div>
                <div class="card-emoji">${eliminatedCard.emoji}</div>
                <div class="card-name">${eliminatedCard.name}</div>
            </div>
        </div>
        <p>Do you want to swap your current card with this eliminated card?</p>
    `;

    // Add swap button
    const swapBtn = document.createElement('button');
    swapBtn.className = 'btn btn-primary';
    swapBtn.textContent = 'Swap Cards';
    swapBtn.style.margin = '5px';
    swapBtn.addEventListener('click', () => {
        ws.send(JSON.stringify({
            type: 'card-action',
            action: 'look-eliminated',
            swap: true
        }));
        document.getElementById('action-modal').style.display = 'none';
    });

    // Add keep button
    const keepBtn = document.createElement('button');
    keepBtn.className = 'btn btn-secondary';
    keepBtn.textContent = 'Keep My Card';
    keepBtn.style.margin = '5px';
    keepBtn.addEventListener('click', () => {
        ws.send(JSON.stringify({
            type: 'card-action',
            action: 'look-eliminated',
            swap: false
        }));
        document.getElementById('action-modal').style.display = 'none';
    });

    container.appendChild(swapBtn);
    container.appendChild(keepBtn);
}

function showRoundEndModal() {
    const modal = document.getElementById('round-end-modal');
    const result = document.getElementById('round-result');

    // Find winner from logs
    const lastLogs = gameState.logs.slice(-5);
    const winnerLog = lastLogs.find(log => log.message.includes('wins'));

    result.textContent = winnerLog ? winnerLog.message : 'Round complete!';
    modal.style.display = 'flex';

    if (!isHost) {
        document.getElementById('next-round-btn').style.display = 'none';
        result.textContent += '\nWaiting for host to start next round...';
    } else {
        document.getElementById('next-round-btn').style.display = 'block';
    }
}

function showGameOverModal() {
    const modal = document.getElementById('game-over-modal');
    const result = document.getElementById('game-result');

    const lastLogs = gameState.logs.slice(-3);
    const winnerLog = lastLogs.find(log => log.message.includes('WINS THE GAME'));

    result.textContent = winnerLog ? winnerLog.message : 'Game over!';
    modal.style.display = 'flex';
}

function showProtectionChoiceModal(action, fromPlayer) {
    const modal = document.getElementById('action-modal');
    const title = document.getElementById('action-title');
    const description = document.getElementById('action-description');
    const options = document.getElementById('action-options');

    const actionNames = {
        'compare': 'compare cards',
        'trade-hands': 'trade hands',
        'reshuffle-all': 'participate in the shuffle'
    };

    title.textContent = '🛡️ Protection - Your Choice';
    description.textContent = `${fromPlayer} wants to ${actionNames[action] || action}. You are protected. Do you want to participate?`;

    options.innerHTML = '';

    const acceptBtn = document.createElement('button');
    acceptBtn.className = 'btn btn-primary';
    acceptBtn.textContent = 'Accept';
    acceptBtn.style.margin = '5px';
    acceptBtn.addEventListener('click', () => {
        ws.send(JSON.stringify({
            type: 'protection-response',
            accepted: true
        }));
        modal.style.display = 'none';
    });

    const declineBtn = document.createElement('button');
    declineBtn.className = 'btn btn-secondary';
    declineBtn.textContent = 'Decline (Keep Protection)';
    declineBtn.style.margin = '5px';
    declineBtn.addEventListener('click', () => {
        ws.send(JSON.stringify({
            type: 'protection-response',
            accepted: false
        }));
        modal.style.display = 'none';
    });

    options.appendChild(acceptBtn);
    options.appendChild(declineBtn);

    modal.style.display = 'flex';
}

// Initialize on load
document.addEventListener('DOMContentLoaded', init);
