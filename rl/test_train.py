"""python test_train.py - checks that rewards reach the right seat's decisions."""
import torch

import train
from wizards import DEVICE, RANDOM, Envs


def test_full_returns_equal_round_result():
    """With lambda = 1 the return of a decision is exactly what its seat scored that round."""
    n, count, steps = 4, 512, 60
    envs = Envs(n, count, 3, 4)
    actor, done, reward = [], [], []
    for _ in range(steps):
        actor.append(envs.actor.long().clone())
        envs.step(envs.scripted(RANDOM))
        done.append(envs.done.bool().clone())
        reward.append(envs.reward.clone())
    actor, done, reward = (torch.stack(x).to(DEVICE) for x in (actor, done, reward))
    value = torch.randn(steps, count, device=DEVICE)
    train.GAE_LAMBDA = 1.0
    last = envs.actor.long().to(DEVICE)
    last_value = torch.full((count,), 7.0, device=DEVICE)
    adv, valid = train.advantages(actor, value, done, reward, last, last_value)

    checked = cut = 0
    for e in range(0, count, 7):
        for t in range(steps):
            ends = [k for k in range(t, steps) if done[k, e]]
            seat = actor[t, e]
            if ends:
                assert valid[t, e]
                assert abs(adv[t, e] + value[t, e] - reward[ends[0], e, seat]) < 1e-4
                checked += 1
            elif seat == last[e]:
                assert valid[t, e] and abs(adv[t, e] + value[t, e] - 7) < 1e-4
            else:
                cut += int(not valid[t, e])
    assert checked > 1000 and cut > 0


def test_rewards_sum_to_zero():
    envs = Envs(6, 4096, 5, 4)
    wins = 0
    for _ in range(100):
        envs.step(envs.scripted(RANDOM))
        assert envs.reward.sum(1).abs().max() < 1e-5
        wins += int((envs.reward == 1).sum())
    assert wins > 0


if __name__ == "__main__":
    for name, test in list(globals().items()):
        if name.startswith("test_"):
            test()
            print("ok", name)
