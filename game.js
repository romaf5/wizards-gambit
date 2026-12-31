// Card definitions
const CARDS = [
    { value: 10, name: "Archmage Supreme", count: 1, emoji: "🧙‍♂️", action: "instant-elimination", description: "Instant elimination if played!" },
    { value: 9, name: "Spell Thief", count: 1, emoji: "🎭", action: "force-swap-archmage", description: "Forces anyone holding Archmage Supreme to swap with you" },
    { value: 8, name: "Mind Swap", count: 1, emoji: "🔄", action: "trade-hands", description: "Pick a player and force them to trade hands with you" },
    { value: 7, name: "Chaos Shuffle", count: 1, emoji: "🌀", action: "reshuffle-all", description: "ALL players put cards back and get new cards" },
    { value: 6, name: "Time Reversal", count: 1, emoji: "⏳", action: "look-eliminated", description: "Look at face-down card, may swap with your hand" },
    { value: 5, name: "Puppet Master", count: 2, emoji: "🎪", action: "force-play", description: "Force a player to play their card WITHOUT doing its action" },
    { value: 4, name: "Magic Ward", count: 2, emoji: "🛡️", action: "protect", description: "Your hand card is protected until your next turn" },
    { value: 3, name: "Power Duel", count: 3, emoji: "⚔️", action: "compare", description: "Compare cards with a player, lower is eliminated" },
    { value: 2, name: "Mystic Vision", count: 3, emoji: "👁️", action: "look-deck", description: "Look at top card, place it anywhere in deck" },
    { value: 1, name: "Mind Reader", count: 5, emoji: "💭", action: "guess", description: "Guess another player's card (can't guess 1)" },
    { value: 0, name: "Wild Magic", count: 1, emoji: "✨", action: "special-zero", description: "Beats Archmage Supreme at end of round, loses to all others" }
];

// Game state
let gameState = {
    players: [],
    deck: [],
    eliminatedCard: null,
    currentPlayerIndex: 0,
    phase: 'setup', // setup, draw, choose-card, action, end-round, game-over
    drawnCard: null,
    tokensNeeded: 2,
    roundNumber: 1,
    playedCards: [],
    lastRoundWinner: null,
    lastGameWinner: null
};

// Initialize the game
function init() {
    document.getElementById('player-count').addEventListener('change', updatePlayerNames);
    document.getElementById('start-game').addEventListener('click', startGame);
    document.getElementById('draw-card-btn').addEventListener('click', drawCard);

    updatePlayerNames();
}

function updatePlayerNames() {
    const count = parseInt(document.getElementById('player-count').value);
    const container = document.getElementById('player-names-container');
    container.innerHTML = '';

    for (let i = 0; i < count; i++) {
        const div = document.createElement('div');
        div.className = 'player-name-input';
        div.innerHTML = `
            <label for="player-${i}">Player ${i + 1} Name:</label>
            <input type="text" id="player-${i}" value="Player ${i + 1}" maxlength="20">
        `;
        container.appendChild(div);
    }
}

function startGame() {
    const playerCount = parseInt(document.getElementById('player-count').value);

    // Create players
    gameState.players = [];
    for (let i = 0; i < playerCount; i++) {
        const name = document.getElementById(`player-${i}`).value || `Player ${i + 1}`;
        gameState.players.push({
            name: name,
            hand: null,
            tokens: 0,
            eliminated: false,
            protected: false,
            playedCards: []
        });
    }

    // Set tokens needed
    gameState.tokensNeeded = playerCount <= 3 ? 3 : 2;

    // Switch to game screen
    document.getElementById('setup-screen').classList.remove('active');
    document.getElementById('game-screen').classList.add('active');

    // Start first round
    startRound();
}

function startRound() {
    log(`=== Round ${gameState.roundNumber} Start ===`);

    // Reset players
    gameState.players.forEach(player => {
        player.eliminated = false;
        player.protected = false;
        player.playedCards = [];
    });

    // Create deck
    gameState.deck = [];
    CARDS.forEach(cardDef => {
        for (let i = 0; i < cardDef.count; i++) {
            gameState.deck.push({ ...cardDef });
        }
    });

    // Shuffle deck
    shuffleDeck();

    // Remove cards based on player count
    const playerCount = gameState.players.length;
    if (playerCount === 2) {
        // Remove 2 face up and 1 face down
        const faceUp1 = gameState.deck.pop();
        const faceUp2 = gameState.deck.pop();
        gameState.eliminatedCard = gameState.deck.pop();
        log(`Removed face-up: ${faceUp1.name}, ${faceUp2.name}`);
        log(`Removed 1 face-down card`);
    } else {
        // Remove 1 face down
        gameState.eliminatedCard = gameState.deck.pop();
        log(`Removed 1 face-down card`);
    }

    // Deal 1 card to each player
    gameState.players.forEach(player => {
        player.hand = gameState.deck.pop();
    });

    gameState.playedCards = [];

    // Determine starting player
    if (gameState.lastRoundWinner !== null) {
        // Last round winner goes first
        gameState.currentPlayerIndex = gameState.lastRoundWinner;
        log(`${gameState.players[gameState.currentPlayerIndex].name} won last round and goes first!`);
    } else if (gameState.lastGameWinner !== null) {
        // Last game winner goes first
        gameState.currentPlayerIndex = gameState.lastGameWinner;
        log(`${gameState.players[gameState.currentPlayerIndex].name} won last game and goes first!`);
    } else {
        // Random player goes first
        gameState.currentPlayerIndex = Math.floor(Math.random() * gameState.players.length);
        log(`${gameState.players[gameState.currentPlayerIndex].name} goes first!`);
    }

    gameState.phase = 'draw';

    updateUI();
}

function shuffleDeck() {
    for (let i = gameState.deck.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [gameState.deck[i], gameState.deck[j]] = [gameState.deck[j], gameState.deck[i]];
    }
}

function drawCard() {
    if (gameState.deck.length === 0) {
        endRound();
        return;
    }

    gameState.drawnCard = gameState.deck.pop();
    const currentPlayer = gameState.players[gameState.currentPlayerIndex];

    log(`${currentPlayer.name} drew a card`);

    gameState.phase = 'choose-card';
    updateUI();
}

function chooseCard(cardToPlay) {
    const currentPlayer = gameState.players[gameState.currentPlayerIndex];
    const cardToKeep = cardToPlay === currentPlayer.hand ? gameState.drawnCard : currentPlayer.hand;

    // Update player hand
    currentPlayer.hand = cardToKeep;

    // Handle Archmage Supreme instant elimination
    if (cardToPlay.value === 10) {
        log(`${currentPlayer.name} played ${cardToPlay.name} ${cardToPlay.emoji} and is ELIMINATED!`);
        eliminatePlayer(gameState.currentPlayerIndex);
        currentPlayer.playedCards.push(cardToPlay);
        gameState.playedCards.push({ player: currentPlayer, card: cardToPlay });

        if (checkRoundEnd()) {
            endRound();
        } else {
            nextTurn();
        }
        return;
    }

    log(`${currentPlayer.name} played ${cardToPlay.name} ${cardToPlay.emoji}`);
    currentPlayer.playedCards.push(cardToPlay);
    gameState.playedCards.push({ player: currentPlayer, card: cardToPlay });

    // Execute card action
    executeCardAction(cardToPlay);
}

function executeCardAction(card) {
    const currentPlayer = gameState.players[gameState.currentPlayerIndex];

    switch (card.action) {
        case 'instant-elimination':
            // Already handled
            break;

        case 'force-swap-archmage':
            // Check if anyone has Archmage Supreme
            let hasArchmage = false;
            gameState.players.forEach((player, idx) => {
                if (idx !== gameState.currentPlayerIndex && !player.eliminated && player.hand.value === 10) {
                    // Swap hands
                    const temp = currentPlayer.hand;
                    currentPlayer.hand = player.hand;
                    player.hand = temp;
                    log(`${player.name} had Archmage Supreme! Swapped hands with ${currentPlayer.name}`);
                    hasArchmage = true;
                }
            });
            if (!hasArchmage) {
                log(`No one had Archmage Supreme. Nothing happens.`);
            }
            nextTurn();
            break;

        case 'trade-hands':
            // Pick a player to trade with
            showPlayerPicker('Choose a player to trade hands with:', (targetIdx) => {
                if (targetIdx === null) {
                    nextTurn();
                    return;
                }
                const targetPlayer = gameState.players[targetIdx];
                const temp = currentPlayer.hand;
                currentPlayer.hand = targetPlayer.hand;
                targetPlayer.hand = temp;
                log(`${currentPlayer.name} traded hands with ${targetPlayer.name}`);
                nextTurn();
            }, false); // Don't allow protected players
            break;

        case 'reshuffle-all':
            // Put all player hands back into the deck
            gameState.players.forEach(player => {
                if (!player.eliminated && player.hand) {
                    gameState.deck.push(player.hand);
                    player.hand = null;
                    player.protected = false; // Remove protection
                }
            });

            // Shuffle the entire deck
            shuffleDeck();

            // Deal new cards to all active players
            gameState.players.forEach(player => {
                if (!player.eliminated && gameState.deck.length > 0) {
                    player.hand = gameState.deck.pop();
                }
            });

            log(`All players put cards back in deck and drew new ones!`);
            nextTurn();
            break;

        case 'look-eliminated':
            // Show eliminated card and ask if they want to swap
            showModal(
                `Eliminated Card: ${gameState.eliminatedCard.name} ${gameState.eliminatedCard.emoji} (${gameState.eliminatedCard.value})`,
                'Do you want to swap it with your hand?',
                [
                    { text: 'Yes, Swap', action: () => {
                        const temp = currentPlayer.hand;
                        currentPlayer.hand = gameState.eliminatedCard;
                        gameState.eliminatedCard = temp;
                        log(`${currentPlayer.name} swapped with the eliminated card`);
                        closeModal();
                        nextTurn();
                    }},
                    { text: 'No, Keep Mine', action: () => {
                        log(`${currentPlayer.name} kept their card`);
                        closeModal();
                        nextTurn();
                    }}
                ]
            );
            break;

        case 'force-play':
            // Pick a player to force play
            showPlayerPicker('Choose a player to force play their card:', (targetIdx) => {
                if (targetIdx === null) {
                    nextTurn();
                    return;
                }
                const targetPlayer = gameState.players[targetIdx];
                const forcedCard = targetPlayer.hand;

                log(`${targetPlayer.name} was forced to play ${forcedCard.name} ${forcedCard.emoji} (no action!)`);
                targetPlayer.playedCards.push(forcedCard);
                gameState.playedCards.push({ player: targetPlayer, card: forcedCard });

                // Check if Archmage Supreme
                if (forcedCard.value === 10) {
                    log(`${targetPlayer.name} was forced to play Archmage Supreme and is ELIMINATED!`);
                    eliminatePlayer(targetIdx);
                }

                // Draw new card for target
                if (gameState.deck.length > 0 && !targetPlayer.eliminated) {
                    targetPlayer.hand = gameState.deck.pop();
                    log(`${targetPlayer.name} drew a new card`);
                }

                if (checkRoundEnd()) {
                    endRound();
                } else {
                    nextTurn();
                }
            }, false); // Don't allow protected players
            break;

        case 'protect':
            currentPlayer.protected = true;
            log(`${currentPlayer.name} is now protected until their next turn!`);
            nextTurn();
            break;

        case 'compare':
            // Pick a player to compare with
            showPlayerPicker('Choose a player to compare cards with:', (targetIdx) => {
                if (targetIdx === null) {
                    nextTurn();
                    return;
                }
                const targetPlayer = gameState.players[targetIdx];
                const currentValue = currentPlayer.hand.value;
                const targetValue = targetPlayer.hand.value;

                log(`${currentPlayer.name} (${currentValue}) vs ${targetPlayer.name} (${targetValue})`);

                if (currentValue < targetValue) {
                    log(`${currentPlayer.name} had the lower card and is ELIMINATED!`);
                    eliminatePlayer(gameState.currentPlayerIndex);
                } else if (targetValue < currentValue) {
                    log(`${targetPlayer.name} had the lower card and is ELIMINATED!`);
                    eliminatePlayer(targetIdx);
                } else {
                    log(`Tie! Nothing happens.`);
                }

                if (checkRoundEnd()) {
                    endRound();
                } else {
                    nextTurn();
                }
            }, false); // Don't allow protected players
            break;

        case 'look-deck':
            if (gameState.deck.length === 0) {
                log(`Deck is empty! Nothing happens.`);
                nextTurn();
                return;
            }

            const topCard = gameState.deck[gameState.deck.length - 1];
            showModal(
                `Top Card: ${topCard.name} ${topCard.emoji} (${topCard.value})`,
                'Where do you want to place it?',
                [
                    { text: 'Top of Deck', action: () => {
                        log(`${currentPlayer.name} looked at the top card and left it on top`);
                        closeModal();
                        nextTurn();
                    }},
                    { text: 'Bottom of Deck', action: () => {
                        const card = gameState.deck.pop();
                        gameState.deck.unshift(card);
                        log(`${currentPlayer.name} moved the top card to the bottom`);
                        closeModal();
                        nextTurn();
                    }}
                ]
            );
            break;

        case 'guess':
            // Pick a player and guess their card
            showPlayerPicker('Choose a player to guess their card:', (targetIdx) => {
                if (targetIdx === null) {
                    nextTurn();
                    return;
                }

                // Show guess options (0 and 2-10, guessing 1 is not allowed)
                const guessOptions = [];
                for (const i of [0, 2, 3, 4, 5, 6, 7, 8, 9, 10]) {
                    const cardDef = CARDS.find(c => c.value === i);
                    guessOptions.push({
                        text: `${i} - ${cardDef.name} ${cardDef.emoji}`,
                        action: () => {
                            const targetPlayer = gameState.players[targetIdx];
                            const actualValue = targetPlayer.hand.value;

                            if (actualValue === i) {
                                log(`${currentPlayer.name} guessed ${i} - CORRECT! ${targetPlayer.name} is ELIMINATED!`);
                                eliminatePlayer(targetIdx);

                                if (checkRoundEnd()) {
                                    closeModal();
                                    endRound();
                                } else {
                                    closeModal();
                                    nextTurn();
                                }
                            } else {
                                log(`${currentPlayer.name} guessed ${i} - WRONG!`);
                                closeModal();
                                nextTurn();
                            }
                        }
                    });
                }

                showModal('Guess their card:', 'Choose a value (cannot guess 1):', guessOptions);
            }, false); // Don't allow protected players
            break;

        case 'special-zero':
            // No immediate action
            log(`Wild Magic has no immediate effect`);
            nextTurn();
            break;
    }
}

function showPlayerPicker(prompt, callback, allowProtected = true) {
    const currentPlayer = gameState.players[gameState.currentPlayerIndex];
    const eligiblePlayers = gameState.players
        .map((p, idx) => ({ player: p, index: idx }))
        .filter(({ player, index }) =>
            index !== gameState.currentPlayerIndex &&
            !player.eliminated &&
            (allowProtected || !player.protected)
        );

    if (eligiblePlayers.length === 0) {
        log(`No eligible players! Action skipped.`);
        callback(null);
        return;
    }

    const buttons = eligiblePlayers.map(({ player, index }) => ({
        text: `${player.name}${player.protected ? ' 🛡️' : ''}`,
        action: () => {
            closeModal();
            callback(index);
        }
    }));

    showModal(prompt, '', buttons);
}

function eliminatePlayer(playerIndex) {
    const player = gameState.players[playerIndex];
    player.eliminated = true;
    player.protected = false;
}

function checkRoundEnd() {
    const activePlayers = gameState.players.filter(p => !p.eliminated);

    // If only 1 player left, they win
    if (activePlayers.length === 1) {
        return true;
    }

    // If deck is empty, compare cards
    if (gameState.deck.length === 0) {
        return true;
    }

    return false;
}

function nextTurn() {
    // Remove protection from current player if their turn is ending
    // Protection lasts until their NEXT turn

    // Find next active player
    let nextIndex = (gameState.currentPlayerIndex + 1) % gameState.players.length;
    while (gameState.players[nextIndex].eliminated) {
        nextIndex = (nextIndex + 1) % gameState.players.length;
    }

    // Remove protection from the next player (they're starting their turn)
    if (gameState.players[nextIndex].protected) {
        gameState.players[nextIndex].protected = false;
        log(`${gameState.players[nextIndex].name}'s protection wore off`);
    }

    gameState.currentPlayerIndex = nextIndex;
    gameState.drawnCard = null;
    gameState.phase = 'draw';

    updateUI();
}

function endRound() {
    log(`=== Round ${gameState.roundNumber} End ===`);

    const activePlayers = gameState.players.filter(p => !p.eliminated);
    let roundWinners = [];

    if (activePlayers.length === 1) {
        // One winner
        const winner = activePlayers[0];
        winner.tokens++;
        roundWinners = [winner];
        log(`${winner.name} wins the round and gets a token!`);
    } else {
        // Compare cards
        let highestValue = -1;
        let winners = [];

        activePlayers.forEach(player => {
            const value = player.hand.value;

            // Special case: Wild Magic (0) beats Archmage Supreme (10)
            let effectiveValue = value;
            if (value === 0) {
                // Check if anyone has Archmage Supreme
                const hasArchmage = activePlayers.some(p => p.hand.value === 10);
                if (hasArchmage) {
                    effectiveValue = 11; // Beats everything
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
            const winner = winners[0];
            winner.tokens++;
            roundWinners = [winner];
            log(`${winner.name} wins with ${winner.hand.name} ${winner.hand.emoji} (${winner.hand.value})!`);
        } else {
            // Tie - compare sum of played cards
            log(`Tie! Comparing sum of played cards...`);

            let highestSum = -1;
            let tieWinners = [];

            winners.forEach(player => {
                const playedValues = player.playedCards.map(c => c.value);
                const sumPlayed = playedValues.length > 0 ? playedValues.reduce((a, b) => a + b, 0) : 0;

                log(`${player.name} played cards sum: ${sumPlayed}`);

                if (sumPlayed > highestSum) {
                    highestSum = sumPlayed;
                    tieWinners = [player];
                } else if (sumPlayed === highestSum) {
                    tieWinners.push(player);
                }
            });

            if (tieWinners.length === 1) {
                // One winner after tie-break
                tieWinners[0].tokens++;
                log(`${tieWinners[0].name} wins the tie with played cards sum (${highestSum})!`);
                roundWinners = tieWinners;
            } else {
                // Still tied - no winner this round
                log(`Still tied! No winner this round. No starting player advantage for next round.`);
                roundWinners = [];
            }
        }
    }

    // Store round winner for next round (if only one winner, otherwise no advantage)
    if (roundWinners.length === 1) {
        gameState.lastRoundWinner = gameState.players.indexOf(roundWinners[0]);
    } else if (roundWinners.length === 0) {
        // No winner this round - reset to random for next round
        gameState.lastRoundWinner = null;
    }

    // Check for game winner
    const gameWinner = gameState.players.find(p => p.tokens >= gameState.tokensNeeded);

    if (gameWinner) {
        log(`🎉 ${gameWinner.name} WINS THE GAME! 🎉`);
        gameState.phase = 'game-over';

        // Store game winner for next game
        gameState.lastGameWinner = gameState.players.indexOf(gameWinner);

        showModal(
            '🎉 Game Over! 🎉',
            `${gameWinner.name} wins with ${gameWinner.tokens} tokens!`,
            [
                { text: 'Play Again', action: () => {
                    closeModal();
                    // Reset game but keep lastGameWinner
                    const savedGameWinner = gameState.lastGameWinner;
                    gameState.players.forEach(p => {
                        p.tokens = 0;
                        p.eliminated = false;
                        p.protected = false;
                        p.playedCards = [];
                    });
                    gameState.roundNumber = 1;
                    gameState.lastRoundWinner = null;
                    gameState.lastGameWinner = savedGameWinner;
                    startRound();
                }}
            ]
        );
    } else {
        // Start next round
        gameState.roundNumber++;

        showModal(
            'Round Complete!',
            'Ready for the next round?',
            [
                { text: 'Next Round', action: () => {
                    closeModal();
                    startRound();
                }}
            ]
        );
    }

    updateUI();
}

function updateUI() {
    // Update current player display
    const currentPlayer = gameState.players[gameState.currentPlayerIndex];
    document.querySelector('#current-player-display strong').textContent = currentPlayer?.name || '';

    // Update cards remaining
    document.querySelector('#cards-remaining span').textContent = gameState.deck.length;

    // Update tokens needed
    document.getElementById('tokens-needed').textContent = gameState.tokensNeeded;

    // Update tokens display
    updateTokensDisplay();

    // Update players display
    updatePlayersDisplay();

    // Update action area
    updateActionArea();
}

function updateTokensDisplay() {
    const container = document.getElementById('tokens-display');
    container.innerHTML = '';

    gameState.players.forEach(player => {
        const playerTokens = document.createElement('div');
        playerTokens.className = 'player-tokens';

        const tokens = '🏆'.repeat(player.tokens);
        playerTokens.innerHTML = `<strong>${player.name}:</strong> ${tokens} (${player.tokens})`;

        container.appendChild(playerTokens);
    });
}

function updatePlayersDisplay() {
    const container = document.getElementById('players-container');
    container.innerHTML = '';

    gameState.players.forEach((player, index) => {
        const playerDiv = document.createElement('div');
        playerDiv.className = 'player-box';

        if (index === gameState.currentPlayerIndex) {
            playerDiv.classList.add('active');
        }
        if (player.eliminated) {
            playerDiv.classList.add('eliminated');
        }
        if (player.protected) {
            playerDiv.classList.add('protected');
        }

        const playedCardsHTML = player.playedCards
            .map(c => `<span class="mini-card">${c.emoji} ${c.value}</span>`)
            .join(' ');

        // Show hand card only to current player
        const handCardHTML = (index === gameState.currentPlayerIndex && player.hand && !player.eliminated)
            ? `<div class="current-hand">
                <strong>Your Card:</strong>
                <span class="mini-card highlight">${player.hand.emoji} ${player.hand.value} - ${player.hand.name}</span>
               </div>`
            : '';

        playerDiv.innerHTML = `
            <div class="player-name">
                ${player.name}
                ${player.protected ? ' 🛡️' : ''}
                ${player.eliminated ? ' ☠️' : ''}
            </div>
            <div class="player-status">
                ${player.eliminated ? 'ELIMINATED' : 'In Play'}
            </div>
            ${handCardHTML}
            <div class="played-cards">
                <strong>Played:</strong> ${playedCardsHTML || '<em>None</em>'}
            </div>
        `;

        container.appendChild(playerDiv);
    });
}

function updateActionArea() {
    const turnPrompt = document.getElementById('turn-prompt');
    const cardChoice = document.getElementById('card-choice');
    const cardAction = document.getElementById('card-action');

    // Hide all by default
    turnPrompt.style.display = 'none';
    cardChoice.style.display = 'none';
    cardAction.style.display = 'none';

    const currentPlayer = gameState.players[gameState.currentPlayerIndex];

    if (currentPlayer.eliminated) {
        return;
    }

    if (gameState.phase === 'draw') {
        turnPrompt.style.display = 'block';
        turnPrompt.querySelector('p').textContent = `${currentPlayer.name}'s turn! Draw a card.`;
    } else if (gameState.phase === 'choose-card') {
        cardChoice.style.display = 'block';

        const handCards = document.getElementById('hand-cards');
        handCards.innerHTML = '';

        const cards = [currentPlayer.hand, gameState.drawnCard];

        cards.forEach(card => {
            const cardDiv = document.createElement('div');
            cardDiv.className = 'game-card';
            cardDiv.innerHTML = `
                <div class="card-value">${card.value}</div>
                <div class="card-emoji">${card.emoji}</div>
                <div class="card-name">${card.name}</div>
                <div class="card-description">${card.description}</div>
            `;
            cardDiv.addEventListener('click', () => chooseCard(card));
            handCards.appendChild(cardDiv);
        });
    }
}

function log(message) {
    const logContainer = document.getElementById('log-messages');
    const logEntry = document.createElement('div');
    logEntry.className = 'log-entry';
    logEntry.textContent = message;
    logContainer.appendChild(logEntry);

    // Auto-scroll to bottom
    logContainer.scrollTop = logContainer.scrollHeight;
}

function showModal(title, message, buttons) {
    const modal = document.getElementById('modal');
    const modalTitle = document.getElementById('modal-title');
    const modalMessage = document.getElementById('modal-message');
    const modalButtons = document.getElementById('modal-buttons');

    modalTitle.textContent = title;
    modalMessage.textContent = message;
    modalButtons.innerHTML = '';

    buttons.forEach(btn => {
        const button = document.createElement('button');
        button.className = 'btn btn-secondary';
        button.textContent = btn.text;
        button.addEventListener('click', btn.action);
        modalButtons.appendChild(button);
    });

    modal.style.display = 'flex';
}

function closeModal() {
    document.getElementById('modal').style.display = 'none';
}

// Initialize on page load
document.addEventListener('DOMContentLoaded', init);
