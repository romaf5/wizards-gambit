# Wizard's Gambit

**Hold one spell. Cast the other. Trust nobody.**

A card game of bluff and deduction for 2 to 6 players, played in the browser around a 3D table. Play with friends
over the network, fill the empty seats with bots that learned the game by playing millions of rounds against
themselves, or do both at once.

![Your seat at the table: three wizards holding their cards, your own card in your paws](docs/table.jpg)

## Play

You need [Node.js](https://nodejs.org) (tested with version 22).

```bash
git clone https://github.com/romaf5/wizards-gambit.git
cd wizards-gambit
npm install
npm start
```

Open http://localhost:3000, enter a name and press **Open a table**.

- **With friends:** send them the five-character table code.
- **With bots:** press **Add a bot** on any empty seat.

Then press **Deal the cards**. To put the game online, see [DEPLOYMENT.md](DEPLOYMENT.md).

## The rules

Everyone holds one secret card. On your turn you draw a second one, cast one of the two face up, do what it says,
and keep the other. A round ends when one wizard is left or the deck runs out; then the highest card wins.

| | Spell | Copies | When you cast it |
|---|---|---|---|
| **10** | Archmage Supreme | 1 | You are out. Also if someone forces you to cast it. |
| **9** | Spell Thief | 1 | Swap hands with whoever holds the Archmage. |
| **8** | Mind Swap | 1 | Trade hands with another wizard. |
| **7** | Chaos Shuffle | 1 | All hands go back into the deck and everyone draws a new card. |
| **6** | Time Reversal | 1 | Look at the face-down card. You may swap it with yours. |
| **5** | Puppet Master | 2 | Force a wizard to cast their card without its effect and draw a new one. |
| **4** | Magic Ward | 2 | You are protected until your next turn. |
| **3** | Power Duel | 3 | Compare hands with a wizard. The lower card is out; a tie changes nothing. |
| **2** | Mystic Vision | 3 | Look at the top card of the deck. Leave it, or send it to the bottom. |
| **1** | Mind Reader | 5 | Name another wizard's card (not a 1). If you are right, they are out. |
| **0** | Wild Magic | 1 | Nothing. But if you still hold it when the deck runs out and someone holds the Archmage, you win. |

**The small print**

- Each round, one card is set aside face down. With two players, two more are set aside face up.
- A Ward blocks Mind Reader, Power Duel and Puppet Master. For Mind Swap and Chaos Shuffle you are asked, and may refuse.
- Only the two duellists see both cards of a Power Duel. Everyone else sees the one that lost.
- If the highest cards tie, the higher total of cards cast that round wins. If that ties too, nobody does.
- Each round won earns a seal. Three seals win the game with 2 or 3 players, two seals with 4 to 6.

## The table

You sit in a candlelit tower across from a cat, a toad, a fox and whoever else turned up. They watch the wizard whose
turn it is, look worried when you are choosing a target, and leave their hat behind when they are knocked out. Every
spell has its own scene, and the notes beside the table keep count of the cards nobody has seen yet.

| | |
|---|---|
| ![Lightning between two cards during a Power Duel](docs/duel.jpg) | ![A clock of light running backwards for Time Reversal](docs/time-reversal.jpg) |
| ![Chaos Shuffle being cast](docs/chaos-shuffle.jpg) | ![The lobby, with six wizards around the table](docs/lobby.jpg) |

It works on phones too. The game lowers its detail by itself when the frame rate drops; to choose it yourself, add
`?quality=0` (fastest) to `?quality=3` (best) to the address. Browsers without WebGL get a flat, illustrated table.

## The bots

There is one neural network per table size, trained with PPO self-play on a C++ simulator that plays tens of millions
of decisions per second. A bot sees only what a player in its seat could know: its own cards, what was played, and
what follows from trades, peeks and duels.

Share of rounds won by one bot when everyone else at the table is the opponent named (measured when onlookers still saw
both cards of a duel):

| Players | Even share | Against random play | Against a hand-written bot |
|---|---|---|---|
| 2 | 50% | 76% | 57% |
| 3 | 33% | 61% | 42% |
| 4 | 25% | 51% | 34% |
| 5 | 20% | 41% | 29% |
| 6 | 17% | 34% | 24% |

Luck still matters a lot, so you will win your share. To win more, read
[what the bots do and what you can learn from it](rl/STRATEGY.md). To train your own, start at
[rl/README.md](rl/README.md).

## Development

```bash
npm run dev    # restarts the server when a file changes
npm test       # rules, bots, and simulator against server
```

There is no build step. The rules live on the server and each client is sent only what its player may see.
The simulator the bots train on has its own copy of the rules, so the tests replay recorded rounds on both and
compare every state, observation and legal move.

| Setting | Default | |
|---|---|---|
| `PORT` | 3000 | Port the server listens on |
| `BOT_DELAY_MS` | 2000 | Pause before a bot moves, so people can follow |

```
server.js        Rules, tables, reconnecting (Express and ws)
bot/             The bots in the web game: deduction, network, weights
rl/              C++ simulator, PPO training, analysis
public/
  client.js      Game flow, prompts, notes, and the flat table
  stage/         The 3D table: room, wizards, cards, spells
  cards.js       Card texts and faces
  art.js         Illustrations
  fx.js          Sound, and particles for the flat table
  voices.js      What the wizards say
  vendor/        three.js
  fonts/         IM Fell English SC and Alegreya Sans
test/            npm test
```

`index.html`, `game.js` and `styles.css` in the top folder are the original version for one shared screen.

## License

MIT. three.js is MIT as well; the fonts are under the SIL Open Font License.
