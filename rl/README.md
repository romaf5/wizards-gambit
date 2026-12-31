# Training the bots

A C++ simulator of the game, PPO self-play on top of it, and the tools to put the result in the web game.
How the bots play is in [STRATEGY.md](STRATEGY.md).

```bash
python -m venv .venv && .venv/bin/pip install torch numpy
make                                                     # simulator and trace tool
.venv/bin/python test_train.py
.venv/bin/python train.py --players 4 --minutes 20       # writes runs/p4.pt
.venv/bin/python analyze.py --players 4                  # habits and win rates
.venv/bin/python train.py --players 4 --minutes 8 --entropy 0.01 --exploit runs/p4.pt
.venv/bin/python export.py                               # runs/p?.pt -> ../bot/models, then restart the server
```

- `env.hpp`, `env.cpp`: thousands of rounds at once across threads. 74 to 110 million decisions per second on
  32 threads of a Threadripper 3970X, so the network, not the game, is what training waits for.
- `trace.cpp`, `make fixtures`: recorded rounds that `test/parity.test.js` replays through the real server.
  Run it after changing any rule in `server.js`, `env.hpp` or `bot/knowledge.js`.
- A bot sees only what a player at the table could know, including what follows from trades, peeks and duels
  (onlookers of a duel see only the losing card).
- The observation ends with the round so far, turn by turn. The models in `bot/models` were trained before that was
  added and ignore it; `train_history.sh` trains the ones that use it, next to controls that do not.
- One network per table size. A round is worth 1 to the winner and costs the others 1 in total.

## Results

20 minutes each on an RTX 3090, 180 to 190 million decisions. Share of rounds won by one trained bot at a table
where everyone else is the opponent named. Measured when a duel still showed both cards to the whole table:

| Players | Even share | vs random | vs hand-written bot | Opponent trained only to beat it |
|---|---|---|---|---|
| 2 | 50.0% | 75.8% | 57.4% | 50.8% |
| 3 | 33.3% | 60.8% | 41.5% | not run |
| 4 | 25.0% | 50.6% | 33.6% | 25.1% |
| 5 | 20.0% | 41.0% | 28.5% | not run |
| 6 | 16.7% | 33.9% | 23.7% | 17.3% |

In the last column a copy of the bot trained for 8 more minutes against the frozen original, only to beat it, and
the number is how often it then won. It found almost nothing to exploit. That is
good evidence, not proof, that the bots are near the best possible play: a longer or different search could find more.
