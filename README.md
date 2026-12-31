# 🧙‍♂️ Wizard's Gambit ✨

A multiplayer fantasy strategy card game where wizards compete for magical supremacy!

## 🚀 Quick Start

**Local Development:**
```bash
npm install
npm start
```
Then open http://localhost:3000

**Play against bots:** open a table, press *Add a bot* on any empty seat, then *Deal the cards*. How they play is in [rl/STRATEGY.md](rl/STRATEGY.md).

**Run the tests:** `npm test`

**Deploy to Production:** See [DEPLOYMENT.md](DEPLOYMENT.md)

## Game Rules

### Overview
Wizard's Gambit is a strategy card game where you keep just 1 spell card in your hand. Each card has a power level (0-10) and a magical ability. The wizard with the strongest spell at the end of the round wins!

### Setup
- 2-6 players
- Each player starts with 1 secret card
- Players take turns drawing and playing cards
- First to collect enough tokens wins:
  - 2-3 Players: 3 Tokens needed
  - 4-6 Players: 2 Tokens needed

### Turn Structure
1. Draw a card from the deck (now you have 2 cards)
2. Choose which card to keep and which to play
3. Play one card face up
4. Perform the card's action
5. Next player's turn

### Spell Cards (21 total)

- **10 - Archmage Supreme (1 card)** 🧙‍♂️ - Instant elimination if cast!
- **9 - Spell Thief (1 card)** 🎭 - Steal the Archmage's power from any wizard holding it
- **8 - Mind Swap (1 card)** 🔄 - Exchange your spell with another wizard
- **7 - Chaos Shuffle (1 card)** 🌀 - ALL wizards return spells and draw new ones
- **6 - Time Reversal (1 card)** ⏳ - View the discarded spell, may swap with yours
- **5 - Puppet Master (2 cards)** 🎪 - Force a wizard to cast their spell (no effect)
- **4 - Magic Ward (2 cards)** 🛡️ - Your spell is protected until your next turn
- **3 - Power Duel (3 cards)** ⚔️ - Compare spells with another wizard, weaker is eliminated. Only the two duellists see both spells; everyone else sees the losing one
- **2 - Mystic Vision (3 cards)** 👁️ - Peek at the top spell in the deck, rearrange
- **1 - Mind Reader (5 cards)** 💭 - Guess another wizard's spell (can't guess 1)
- **0 - Wild Magic (1 card)** ✨ - Becomes most powerful if Archmage is in play

### Winning
- Round ends when deck is empty or only 1 player remains
- Highest card wins the round and gets a token
- Ties: Highest sum of cards played face-up during the round wins; if still tied, nobody gets a token
- First player to reach token goal wins the game!

## ✨ Features

✅ Real-time multiplayer (2-6 players)
✅ Room-based matchmaking with codes
✅ Automatic card drawing
✅ Protection choice system
✅ Victory token tracking
✅ Leaderboard with total wins
✅ Session persistence (rejoin on disconnect)
✅ Mobile-responsive design
✅ Bots trained by self-play that you can play against, at any table size

## 🛠️ Technology Stack

- **Backend:** Node.js + Express + WebSocket (ws)
- **Frontend:** Vanilla JavaScript + HTML + CSS
- **Real-time:** WebSocket for multiplayer sync

## 📁 Project Structure

```
wizards-gambit/
├── server.js           # WebSocket server & game logic
├── public/
│   ├── index.html      # Game UI
│   ├── art.js          # Drawings: card scenes, characters, the room
│   ├── cards.js        # Card texts and card faces
│   ├── client.js       # Client-side logic, and the flat table used without WebGL
│   ├── stage/          # The 3D table: room, wizards, cards, spell effects (?quality=0..3 fixes the detail level)
│   ├── vendor/         # three.js (MIT)
│   ├── fx.js           # Particles, lightning, synthesised sound
│   ├── voices.js       # What the bots say
│   ├── fonts/          # Self-hosted fonts (SIL OFL)
│   └── styles.css      # Styling
├── bot/                # Trained players: deduction, network, weights
├── rl/                 # C++ simulator and PPO training (see rl/README.md)
├── test/               # npm test
├── package.json        # Dependencies
├── render.yaml         # Render.com config
└── DEPLOYMENT.md       # Deployment guide
```

## 🎯 How to Play

1. **Create or Join a Room** - Share the room code with friends
2. **Play Cards** - Each turn, draw and play one of your two cards
3. **Use Card Actions** - Each card has a unique power
4. **Win Rounds** - Last player standing or highest card wins
5. **Collect Tokens** - First to reach the goal wins the game!

## 📝 License

MIT

---

Made with ❤️ and WebSockets
