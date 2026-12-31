# How the trained bots play

Measured over self-play of the final networks (`analyze.py --players 2`, `4`, `6`). These are habits of
strong players, not proven optimal moves. Win rates by card show what goes together, not what causes what.

## At every table

- **Get rid of the low card, keep the high one.** With a 9, all three tables play the lower card in most hands.
  The 10 can never be cast, so with it you always play the other card.
- **2 is usually cast at once** (the exception: 2 and 4 with two players, where the 4 goes first). It costs nothing and tells you what the next player draws.
- **When you guess, start from 3.** It is the most guessed value everywhere: 55% of guesses with 2 players,
  38% with 4, 35% with 6. There are three copies, and players hold on to it more than you would expect.
  Then 10, 2 and 9.
- **Count cards, then think about behaviour.** The bots name the most common unseen card only 68% (2 players),
  55% (4) and 45% (6) of the time. A card people tend to keep is a better guess than one they throw away.
- **Holding 3 with Time Reversal, take the face-down card** nearly whatever it is.

## 2 players

- Going first helps a little: 55% of rounds.
- With a 1 and a 3, cast the 1 (89%). With 3 and 4, cast the 4 (65%). From 3 and 7 upward, duel (81% and more).
- 9 is the best card to keep: 63% of those rounds are won. Holding 7 or 8 next to it, the bot casts the 7 or 8
  only 24% and 10% of the time, so it is happy to cast the 9 and keep the other.
- Asked through your Ward to trade hands, say yes. The bot nearly always does.

## 4 players

- Going first makes no difference (25%).
- **Do not rush into duels.** With a 3 and a 4, 5, 6 or 7 the bot casts the higher card (84-93%). A lost duel ends
  your round, and a won one still leaves other rivals. With 3 and 9 it is a coin flip.
- With 3 and anything lower, cast the lower card and keep the 3 (99-100%): a duel would be yours to lose.
- Refuse trades through your Ward (only 7-27% yes), unless you hold a 3 (97% yes). With a 2 it is a coin flip.
- Mystic Vision: leave a 3, 9 or 10 on top for the next player, bury a 1 or a 4.

## 6 players

- Going first helps slightly (18% against an even 16.7%).
- **Wild Magic is worth keeping.** With 0 and a 1, 2, 4 or 5 the bot keeps the 0 (83-91%). It wins the
  showdown when the Archmage is in play, and 30% of rounds are won when it is the card kept.
- 3 is the weakest card to be left with: 15%. 8 is the best: 32%.
- With 3 and 7 or 8, cast the high card (78-91%). With 3 and 9, duel (91%).

The full tables come from `python analyze.py --players N`.
