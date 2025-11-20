# Wizard's Gambit - Multiplayer Version

A real-time multiplayer web implementation of the Wizard's Gambit card game using WebSockets.

## Features

- **Real-time multiplayer**: 2-6 players can play together online
- **Room-based gameplay**: Create or join game rooms with unique codes
- **WebSocket communication**: Instant updates for all players
- **Server-side game logic**: Prevents cheating and ensures fair play
- **Player-specific views**: Each player only sees their own hand
- **Host controls**: Room creator manages game start and rounds

## Installation

1. Install Node.js dependencies:
```bash
npm install
```

## Running the Game

### Development Mode (with auto-reload):
```bash
npm run dev
```

### Production Mode:
```bash
npm start
```

The server will start on port 3000 (or the PORT environment variable).

## How to Play

1. **Create a Room**:
   - Open http://localhost:3000
   - Enter your name
   - Click "Create Room"
   - Share the room code with friends

2. **Join a Game**:
   - Open http://localhost:3000
   - Enter your name and room code
   - Click "Join Room"

3. **Start Playing**:
   - Host starts the game when 2-6 players are ready
   - Take turns drawing and playing cards
   - Use card abilities strategically
   - First to reach the required tokens wins!

## Game Architecture

### Server (`server.js`)
- WebSocket server using `ws` library
- Express for serving static files
- Game state management
- Room creation and player management
- Server-side validation of all moves

### Client (`public/`)
- `index.html`: UI structure
- `client.js`: WebSocket client and game logic
- `styles.css`: Responsive styling

### Key Features

#### Room Management
- Unique room codes for each game
- Up to 6 players per room
- Host controls for starting games

#### Real-time Communication
- WebSocket messages for all game events
- Instant updates to all players
- Automatic reconnection handling

#### Security
- Server validates all moves
- Players can only see their own cards
- No client-side cheating possible

## Deploying Online

### Option 1: Heroku
```bash
git push heroku main
```

### Option 2: Railway
1. Connect your GitHub repo to Railway
2. Railway will auto-deploy

### Option 3: Render
1. Create a new Web Service
2. Connect your GitHub repo
3. Render will auto-deploy

### Option 4: DigitalOcean/AWS/Azure
1. Set up a VPS
2. Install Node.js
3. Run `npm install && npm start`
4. Use PM2 for process management

## Environment Variables

- `PORT`: Server port (default: 3000)

## Files

### Old Single-Player Version
- `index.html` (root)
- `game.js` (root)
- `styles.css` (root)

### New Multiplayer Version
- `server.js` - Node.js server
- `package.json` - Dependencies
- `public/index.html` - Client HTML
- `public/client.js` - Client JavaScript
- `public/styles.css` - Client CSS

## Technical Stack

- **Backend**: Node.js, Express, WebSocket (ws)
- **Frontend**: Vanilla JavaScript, HTML5, CSS3
- **Communication**: WebSocket protocol
- **No database required**: All game state in memory

## Future Enhancements

- [ ] Persistent rooms with database
- [ ] Player authentication
- [ ] Game history and statistics
- [ ] Spectator mode
- [ ] Chat system
- [ ] Mobile app version
- [ ] Custom card decks

---

Enjoy playing Wizard's Gambit with friends online! 🐾
