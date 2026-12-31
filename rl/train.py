"""PPO self-play for Wizard's Gambit.

  python train.py --players 2 --minutes 10
  python train.py --players 2 --minutes 5 --exploit runs/p2.pt   # train an opponent to beat it
"""
import argparse
import copy
import json
import random
import time
from pathlib import Path

import torch

from wizards import DEVICE, HEURISTIC, HERE, RANDOM, Agent, Envs, load, play_match, save, widen

GAE_LAMBDA = 0.95
CLIP = 0.2


def advantages(actor, value, done, reward, last_actor, last_value):
    """GAE where every seat has its own thread of decisions through the shared round.

    A seat's decision is followed by that same seat's next decision, or by the end of the
    round, whatever other seats do in between. `valid` is false where neither is in the batch.
    """
    steps, count = actor.shape
    n = reward.shape[-1]
    rows = torch.arange(count, device=actor.device)
    next_value = torch.zeros(count, n, device=actor.device)
    trace = torch.zeros_like(next_value)
    pending = torch.zeros_like(next_value)
    known = torch.zeros_like(next_value, dtype=torch.bool)
    next_value[rows, last_actor] = last_value
    known[rows, last_actor] = True
    adv = torch.zeros_like(value)
    valid = torch.zeros_like(value, dtype=torch.bool)
    for t in reversed(range(steps)):
        ended = done[t][:, None]
        next_value = next_value.masked_fill(ended, 0)
        trace = trace.masked_fill(ended, 0)
        pending = torch.where(ended, reward[t], pending)
        known = known | ended
        a = actor[t]
        valid[t] = known[rows, a]
        adv[t] = pending[rows, a] + next_value[rows, a] - value[t] + GAE_LAMBDA * trace[rows, a]
        adv[t] *= valid[t]
        trace[rows, a] = adv[t]
        next_value[rows, a] = value[t]
        pending[rows, a] = 0
        known[rows, a] = True
    return adv, valid


def train(args):
    n = args.players
    torch.manual_seed(args.seed)
    random.seed(args.seed)
    torch.set_float32_matmul_precision("high")
    envs = Envs(n, args.envs, args.seed + 1000 * n, args.threads)
    agent = Agent(envs.obs_dim, envs.act_dim, args.width).to(DEVICE)
    frozen = load(args.exploit) if args.exploit else None
    if frozen:  # the exploiter starts from its target's knowledge
        agent = widen(frozen, envs.obs_dim)
    elif args.start:
        agent = load(args.start).train()
        if not args.no_history:
            agent = widen(agent, envs.obs_dim)
    optimizer = torch.optim.Adam(agent.parameters(), lr=args.lr, eps=1e-5, fused=DEVICE.type == "cuda")
    old = copy.deepcopy(agent)
    rival = load(args.rival) if args.rival else None
    pool = []

    # In these envs one seat learns and the others play an earlier version (or the target)
    count, steps = args.envs, args.steps
    guests = count if frozen else int(count * args.league)
    hero_seat = torch.arange(count, device=DEVICE) % n

    shape = (steps, count)
    obs = torch.zeros(*shape, envs.obs_dim, dtype=torch.half, device=DEVICE)
    mask = torch.zeros(*shape, envs.act_dim, dtype=torch.bool, device=DEVICE)
    actor, action = (torch.zeros(shape, dtype=torch.long, device=DEVICE) for _ in range(2))
    logp, value = (torch.zeros(shape, device=DEVICE) for _ in range(2))
    done, learns = (torch.zeros(shape, dtype=torch.bool, device=DEVICE) for _ in range(2))
    reward = torch.zeros(*shape, n, device=DEVICE)

    start, iteration, decisions = time.time(), 0, 0
    budget = args.minutes * 60
    out = Path(args.out or HERE / "runs" / (f"p{n}-exploiter.pt" if frozen else f"p{n}.pt"))
    out.parent.mkdir(parents=True, exist_ok=True)
    log = out.with_suffix(".log.jsonl").open("w")
    next_eval = args.eval_every

    while (elapsed := time.time() - start) < budget:
        progress = elapsed / budget
        for group in optimizer.param_groups:
            group["lr"] = args.lr * (1 - 0.9 * progress)
        entropy_weight = args.entropy * (1 - progress) + args.entropy_end * progress
        if frozen:
            old = frozen
        elif iteration % args.snapshot_every == 0:
            pool.append({k: v.clone() for k, v in agent.state_dict().items()})
            if len(pool) > 40:  # thin out, but keep the whole history represented
                pool.pop(random.randrange(len(pool) - 5))
        if not frozen:
            old.load_state_dict(random.choice(pool))

        with torch.no_grad():
            for t in range(steps):
                o, m, a = envs.view()
                obs[t], mask[t], actor[t] = o, m, a
                chosen, lp = agent.act(o, m)
                learns[t] = True
                if guests:
                    theirs = a[:guests] != hero_seat[:guests]
                    other, _ = old.act(o[:guests], m[:guests])
                    chosen[:guests] = torch.where(theirs, other, chosen[:guests])
                    learns[t, :guests] = ~theirs
                action[t], logp[t], value[t] = chosen, lp, agent.value(o)
                envs.step(chosen)
                done[t] = envs.done.to(DEVICE, non_blocking=True).bool()
                reward[t] = envs.reward.to(DEVICE, non_blocking=True)
            o, _, a = envs.view()
            adv, valid = advantages(actor, value, done, reward, a, agent.value(o))
            returns = adv + value

        use = (valid & learns).flatten().nonzero().squeeze(1)
        flat = [x.flatten(0, 1) for x in (obs, mask, action, logp, adv, returns)]
        stats = torch.zeros(4, device=DEVICE)
        updates = 0
        for _ in range(args.epochs):
            for idx in use[torch.randperm(len(use), device=DEVICE)].split(args.batch):
                if len(idx) < args.batch // 2:
                    continue
                b_obs, b_mask, b_action, b_logp, b_adv, b_ret = (x[idx] for x in flat)
                b_obs = b_obs.float()
                b_adv = (b_adv - b_adv.mean()) / (b_adv.std() + 1e-8)
                new = agent.log_probs(b_obs, b_mask)
                new_logp = new.gather(1, b_action[:, None]).squeeze(1)
                ratio = (new_logp - b_logp).exp()
                policy_loss = -torch.min(ratio * b_adv, ratio.clamp(1 - CLIP, 1 + CLIP) * b_adv).mean()
                value_loss = (agent.value(b_obs) - b_ret).square().mean()
                entropy = -(new.exp() * new.masked_fill(~b_mask, 0)).sum(-1).mean()
                loss = policy_loss + 0.5 * value_loss - entropy_weight * entropy
                optimizer.zero_grad(set_to_none=True)
                loss.backward()
                torch.nn.utils.clip_grad_norm_(agent.parameters(), 0.5)
                optimizer.step()
                stats += torch.stack([value_loss, entropy, (b_logp - new_logp).mean(),
                                      ((ratio - 1).abs() > CLIP).float().mean()]).detach()
                updates += 1
        iteration += 1
        decisions += steps * count

        if time.time() - start > next_eval:
            next_eval += args.eval_every
            match = lambda who: play_match(n, agent, who, 50_000, threads=args.threads)["win"]
            v, e, kl, clipped = (stats / updates).tolist()
            row = dict(minutes=round((time.time() - start) / 60, 2), iteration=iteration, decisions=decisions,
                       value_loss=v, entropy=e, kl=kl, clipped=clipped)
            row |= dict(vs_target=match(frozen)) if frozen else dict(vs_random=match(RANDOM), vs_heuristic=match(HEURISTIC))
            if rival:
                row["vs_rival"] = match(rival)
            log.write(json.dumps(row) + "\n")
            log.flush()
            print(f"p{n}", {k: round(x, 4) if isinstance(x, float) else x for k, x in row.items()}, flush=True)
            save(agent, out, players=n, decisions=decisions)

    save(agent, out, players=n, decisions=decisions)
    print(f"p{n} done: {iteration} iterations, {decisions / 1e6:.0f}M decisions, "
          f"{decisions / (time.time() - start) / 1e6:.2f}M/s -> {out}", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--players", type=int, required=True, choices=range(2, 7))
    parser.add_argument("--minutes", type=float, default=10)
    parser.add_argument("--exploit", help="checkpoint to train a dedicated opponent against")
    parser.add_argument("--start", help="checkpoint to continue from; one without the turn history is widened")
    parser.add_argument("--no-history", action="store_true", help="with --start: keep ignoring the turn history")
    parser.add_argument("--rival", help="checkpoint to report results against, without training on it")
    parser.add_argument("--out")
    parser.add_argument("--seed", type=int, default=1)
    parser.add_argument("--threads", type=int, default=16)
    parser.add_argument("--envs", type=int, default=16384)
    parser.add_argument("--steps", type=int, default=48)
    parser.add_argument("--epochs", type=int, default=2)
    parser.add_argument("--batch", type=int, default=32768)
    parser.add_argument("--width", type=int, default=512)
    parser.add_argument("--lr", type=float, default=5e-4)
    parser.add_argument("--entropy", type=float, default=0.02)
    parser.add_argument("--entropy-end", type=float, default=0.002)
    parser.add_argument("--league", type=float, default=0.25, help="share of envs against past versions")
    parser.add_argument("--snapshot-every", type=int, default=25)
    parser.add_argument("--eval-every", type=float, default=60, help="seconds")
    train(parser.parse_args())
