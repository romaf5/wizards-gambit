"""Python side of the C++ environment, the policy network and match play."""
import ctypes
import json
import subprocess
from pathlib import Path

import numpy as np
import torch
from torch import nn

HERE = Path(__file__).parent
DEVICE = torch.device("cuda" if torch.cuda.is_available() else "cpu")
RANDOM, HEURISTIC = 0, 1  # scripted players


def load_library():
    subprocess.run(["make", "-s", "-C", str(HERE), "build/libwg.so"], check=True)
    lib = ctypes.CDLL(str(HERE / "build/libwg.so"))
    lib.wg_new.restype = ctypes.c_void_p
    lib.wg_new.argtypes = [ctypes.c_int, ctypes.c_int, ctypes.c_uint64, ctypes.c_int] + [ctypes.c_void_p] * 6
    lib.wg_step.argtypes = [ctypes.c_void_p, ctypes.c_void_p]
    lib.wg_scripted.argtypes = [ctypes.c_void_p, ctypes.c_int, ctypes.c_void_p]
    lib.wg_free.argtypes = [ctypes.c_void_p]
    return lib


LIB = load_library()


class Envs:
    """`count` rounds played in lockstep; each always waits for one decision by one seat."""

    def __init__(self, players, count, seed=0, threads=16):
        self.n, self.count = players, count
        self.obs_dim, self.act_dim = LIB.wg_obs_dim(players), LIB.wg_act_dim(players)
        pin = torch.cuda.is_available()

        def buffer(*shape, dtype):
            return torch.zeros(shape, dtype=dtype, pin_memory=pin)

        self.obs = buffer(count, self.obs_dim, dtype=torch.float32)
        self.mask = buffer(count, self.act_dim, dtype=torch.uint8)
        self.actor = buffer(count, dtype=torch.int8)
        self.decision = buffer(count, dtype=torch.uint8)
        self.done = buffer(count, dtype=torch.uint8)
        self.reward = buffer(count, players, dtype=torch.float32)
        self.action = buffer(count, dtype=torch.int32)
        self._script = np.zeros(count, dtype=np.int32)
        self._h = LIB.wg_new(players, count, seed, threads, *(t.data_ptr() for t in (
            self.obs, self.mask, self.actor, self.decision, self.done, self.reward)))

    def step(self, action):
        self.action.copy_(action)  # waits for the GPU, so the shared buffers are free to reuse
        LIB.wg_step(self._h, self.action.data_ptr())

    def scripted(self, kind):
        LIB.wg_scripted(self._h, kind, self._script.ctypes.data)
        return torch.from_numpy(self._script.copy())

    def view(self):
        """Current decision on the training device: obs, legal mask, seat to act."""
        move = lambda t: t.to(DEVICE, non_blocking=True)
        return move(self.obs), move(self.mask).bool(), move(self.actor).long()

    def __del__(self):
        if getattr(self, "_h", None):
            LIB.wg_free(self._h)
            self._h = None


def mlp(inputs, width, outputs, scale):
    layers = [nn.Linear(inputs, width), nn.ReLU(), nn.Linear(width, width), nn.ReLU(),
              nn.Linear(width, width), nn.ReLU(), nn.Linear(width, outputs)]
    for layer in layers[::2]:
        nn.init.orthogonal_(layer.weight, 2 ** 0.5)
        nn.init.zeros_(layer.bias)
    nn.init.orthogonal_(layers[-1].weight, scale)
    return nn.Sequential(*layers)


class Agent(nn.Module):
    def __init__(self, obs_dim, act_dim, width=512):
        super().__init__()
        self.config = dict(obs_dim=obs_dim, act_dim=act_dim, width=width)
        self.actor = mlp(obs_dim, width, act_dim, 0.01)
        self.critic = mlp(obs_dim, width, 1, 1.0)

    def log_probs(self, obs, mask):
        # Networks from before the turn history only read the first part
        return self.actor(obs[:, :self.config["obs_dim"]]).masked_fill(~mask, -1e9).log_softmax(-1)

    def value(self, obs):
        return self.critic(obs[:, :self.config["obs_dim"]]).squeeze(-1)

    @torch.no_grad()
    def act(self, obs, mask):
        logp = self.log_probs(obs, mask)
        noise = -torch.empty_like(logp).exponential_().log()  # Gumbel trick, faster than multinomial
        action = (logp + noise).argmax(-1)
        return action, logp.gather(1, action[:, None]).squeeze(1)


@torch.no_grad()
def widen(agent, obs_dim):
    """The same player with room for more inputs, which it ignores until it learns to use them."""
    wide = Agent(**{**agent.config, "obs_dim": obs_dim}).to(DEVICE)
    state = agent.state_dict()
    for name in ("actor.0.weight", "critic.0.weight"):
        state[name] = nn.functional.pad(state[name], (0, obs_dim - state[name].shape[1]))
    wide.load_state_dict(state)
    return wide


def save(agent, path, **info):
    path.parent.mkdir(parents=True, exist_ok=True)
    torch.save(dict(config=agent.config, state=agent.state_dict(), info=info), path)


def load(path):
    data = torch.load(path, map_location=DEVICE, weights_only=True)
    agent = Agent(**data["config"]).to(DEVICE)
    agent.load_state_dict(data["state"])
    return agent.eval()


@torch.no_grad()
def play_match(players, hero, villain, rounds=200_000, seed=12345, threads=16):
    """One hero seat against a table of villains (Agent, RANDOM or HEURISTIC).

    Returns the hero's rate of wins, of rounds nobody wins, and the standard error of wins.
    """
    count = 16384
    envs = Envs(players, count, seed, threads)
    hero_seat = torch.arange(count) % players
    rows = torch.arange(count)
    wins = draws = total = 0
    # Skip each env's first finish-times bias: count a fixed number of rounds per env
    quota = max(1, rounds // count)
    finished = torch.zeros(count, dtype=torch.long)

    def choose(who, view):
        return who.act(view[0], view[1])[0].cpu() if isinstance(who, Agent) else envs.scripted(who).long()

    while int(finished.min()) < quota:
        view = envs.view() if isinstance(hero, Agent) or isinstance(villain, Agent) else None
        action = torch.where(envs.actor.long() == hero_seat, choose(hero, view), choose(villain, view))
        envs.step(action)
        counted = envs.done.bool() & (finished < quota)
        score = envs.reward[rows, hero_seat][counted]
        wins += int((score > 0).sum())
        draws += int((score == 0).sum())
        total += int(counted.sum())
        finished += envs.done.long()
    rate = wins / total
    return dict(win=rate, draw=draws / total, error=(rate * (1 - rate) / total) ** 0.5, rounds=total)


def export(agent, path, **info):
    """Actor weights as half floats for the Node server: <path>.bin and <path>.json."""
    layers = [m for m in agent.actor if isinstance(m, nn.Linear)]
    path.parent.mkdir(parents=True, exist_ok=True)
    blob = b"".join(t.detach().cpu().numpy().astype("<f2").tobytes() for m in layers for t in (m.weight, m.bias))
    path.with_suffix(".bin").write_bytes(blob)
    shapes = [[m.out_features, m.in_features] for m in layers]
    path.with_suffix(".json").write_text(json.dumps(dict(layers=shapes, **info), indent=2) + "\n")
