"""python analyze.py --players 2 - what the trained player does, measured over self-play."""
import argparse

import torch

from wizards import DEVICE, HEURISTIC, HERE, RANDOM, Envs, load, play_match

NAMES = ["Wild Magic", "Mind Reader", "Mystic Vision", "Power Duel", "Magic Ward", "Puppet Master",
         "Time Reversal", "Chaos Shuffle", "Mind Swap", "Spell Thief", "Archmage"]
PLAY, DUEL, TRADE, FORCE, GUESS, VISION, REVERSAL, ASK_TRADE, ASK_SHUFFLE = range(9)
# Where things sit in an observation, see Env::observe in env.hpp
HAND, DRAWN, DECK, TOP, FACEDOWN, PLAYED, SEATS, SEAT = 9, 20, 42, 61, 83, 94, 124, 38


def percent(yes, total):
    return f"{100 * yes / total:4.0f}%" if total >= 200 else "    -"


@torch.no_grad()
def collect(agent, n, steps=300, count=16384):
    envs = Envs(n, count, 777)
    rows = []
    for _ in range(steps):
        obs, mask, actor = envs.view()
        action, _ = agent.act(obs, mask)
        seats = obs[:, SEATS:SEATS + SEAT * (n - 1)].view(count, n - 1, SEAT)
        opening = (obs[:, PLAYED:PLAYED + 11].sum(1) == 0) & (seats[:, :, 5:16].sum((1, 2)) == 0)
        rows.append(dict(
            decision=obs[:, :9].argmax(1), hand=obs[:, HAND:HAND + 11].argmax(1),
            drawn=obs[:, DRAWN:DRAWN + 11].argmax(1), deck=(obs[:, DECK] * 18).round().long(),
            top=obs[:, TOP:TOP + 11].argmax(1), facedown=obs[:, FACEDOWN:FACEDOWN + 11].argmax(1),
            belief=seats[:, :, 27:38].reshape(count, -1), action=action, opening=opening, actor=actor))
        envs.step(action)
        rows[-1]["done"] = envs.done.to(DEVICE).bool()
        rows[-1]["reward"] = envs.reward.to(DEVICE)
    data = {k: torch.stack([r[k] for r in rows]) for k in rows[0]}
    # What the acting seat scored in the round each decision belongs to
    result = torch.zeros(count, n, device=DEVICE)
    known = torch.zeros(count, dtype=torch.bool, device=DEVICE)
    score, valid = [], []
    for t in reversed(range(steps)):
        result = torch.where(data["done"][t][:, None], data["reward"][t], result)
        known = known | data["done"][t]
        score.append(result.gather(1, data["actor"][t][:, None]).squeeze(1))
        valid.append(known)
    data["won"] = torch.stack(score[::-1]) > 0
    keep = torch.stack(valid[::-1])
    return {k: v[keep].cpu() for k, v in data.items() if k not in ("reward", "done")}


def report(n, path):
    agent = load(path)
    print(f"##### {n} players  ({path})")
    for label, who in (("random", RANDOM), ("hand-written bot", HEURISTIC)):
        m = play_match(n, agent, who, 400_000)
        print(f"wins vs {label}: {100 * m['win']:.1f}% (+-{196 * m['error']:.1f}), even share {100 / n:.1f}%")
    d = collect(agent, n)
    is_play = d["decision"] == PLAY
    low, high = torch.minimum(d["hand"], d["drawn"]), torch.maximum(d["hand"], d["drawn"])

    first = is_play & d["opening"]
    print(f"first player wins {percent(int(d['won'][first].sum()), int(first.sum()))} (rounds opening with a real choice)")

    print("\nHow often the LOWER card is played, rows = lower, columns = higher")
    print("      " + "".join(f"{h:>5}" for h in range(1, 11)))
    for a in range(10):
        cells = []
        for b in range(1, 11):
            s = is_play & (low == a) & (high == b)
            cells.append(percent(int((d["action"][s] == a).sum()), int(s.sum())) if b > a else "     ")
        print(f"{a:>4}  " + "".join(cells))

    print("\nWin rate when a turn starts with this card in hand, and when it is the card kept")
    kept = torch.where(d["action"] == d["hand"], d["drawn"], d["hand"])
    for v in range(11):
        s, k = is_play & (d["hand"] == v), is_play & (kept == v)
        print(f"{v:>4} {NAMES[v]:<15}{percent(int(d['won'][s].sum()), int(s.sum()))}  kept{percent(int(d['won'][k].sum()), int(k.sum()))}")

    g = d["decision"] == GUESS
    pick = d["action"][g] - 11 - (n - 1)
    seat, i = pick // 10, pick % 10
    value = torch.where(i == 0, i, i + 1)
    belief = d["belief"][g].view(-1, n - 1, 11).clone()
    chance = belief[torch.arange(len(pick)), seat, value]
    belief[:, :, 1] = 0
    best = belief.flatten(1).max(1).values
    print(f"\nGuesses: right {100 * chance.mean():.0f}% by card counting alone, takes the most likely card "
          f"{100 * (chance >= best - 1e-6).float().mean():.0f}% of the time")
    tie = (belief >= best[:, None, None] - 1e-6)
    print("  share of guesses / share when it is among the most likely:")
    for v in guessable():
        among = tie[:, :, v].any(1)
        print(f"  {v:>4} {NAMES[v]:<15}{100 * (value == v).float().mean():5.1f}%  {percent(int(((value == v) & among).sum()), int(among.sum()))}")

    bin_at = 11 + 11 * (n - 1)
    s = d["decision"] == VISION
    print("\nMystic Vision, sends the top card to the bottom:")
    print("  " + "  ".join(f"{v}:{percent(int((d['action'][s & (d['top'] == v)] == bin_at + 1).sum()), int((s & (d['top'] == v)).sum())).strip()}" for v in range(11)))
    s = d["decision"] == REVERSAL
    print("Time Reversal, takes the face-down card, rows = own hand, columns = face-down card")
    print("      " + "".join(f"{h:>5}" for h in range(11)))
    for a in range(11):
        cells = [percent(int((d["action"][s & (d["hand"] == a) & (d["facedown"] == b)] == bin_at + 3).sum()),
                         int((s & (d["hand"] == a) & (d["facedown"] == b)).sum())) for b in range(11)]
        print(f"{a:>4}  " + "".join(cells))
    for kind, label in ((ASK_TRADE, "agrees to trade hands"), (ASK_SHUFFLE, "joins the shuffle")):
        s = d["decision"] == kind
        print(f"Warded, {label}, by own card:")
        print("  " + "  ".join(f"{v}:{percent(int((d['action'][s & (d['hand'] == v)] == bin_at + 5).sum()), int((s & (d['hand'] == v)).sum())).strip()}" for v in range(11)))


def guessable():
    return [0, 2, 3, 4, 5, 6, 7, 8, 9, 10]


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--players", type=int, required=True)
    parser.add_argument("--model")
    args = parser.parse_args()
    report(args.players, args.model or HERE / f"runs/p{args.players}.pt")
