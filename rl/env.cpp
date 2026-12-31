// Batched, threaded C interface for train.py. Every env always waits for exactly one decision.
#include "env.hpp"
#include <memory>
#include <omp.h>
#include <vector>

using wg::Env;

struct Batch {
    int n, threads;
    std::vector<Env> envs;
    float* obs; uint8_t* mask; int8_t* actor; uint8_t* decision; uint8_t* done; float* reward;
};

namespace {
// Rounds with only one legal action are not decisions, so play them out here
void settle(Batch& b, int i, uint8_t* mask) {
    Env& e = b.envs[size_t(i)];
    while (!e.over && e.legal(mask) == 1)
        e.step(int(static_cast<uint8_t*>(std::memchr(mask, 1, size_t(wg::act_dim(b.n)))) - mask));
}

void publish(Batch& b, int i) {
    Env& e = b.envs[size_t(i)];
    e.observe(b.obs + size_t(i) * size_t(wg::obs_dim(b.n)));
    b.actor[i] = int8_t(e.actor);
    b.decision[i] = e.decision;
}

void restart(Batch& b, int i, uint8_t* mask) {
    do { b.envs[size_t(i)].reset(b.n); settle(b, i, mask); } while (b.envs[size_t(i)].over);
}
}

extern "C" {
int wg_obs_dim(int n) { return wg::obs_dim(n); }
int wg_act_dim(int n) { return wg::act_dim(n); }

// The arrays belong to the caller and are refilled by every step
void* wg_new(int n, int count, uint64_t seed, int threads, float* obs, uint8_t* mask, int8_t* actor,
             uint8_t* decision, uint8_t* done, float* reward) {
    auto* b = new Batch{n, threads, std::vector<Env>(size_t(count)), obs, mask, actor, decision, done, reward};
    #pragma omp parallel for num_threads(threads) schedule(static)
    for (int i = 0; i < count; ++i) {
        b->envs[size_t(i)].rng.s = wg::Rng{seed + uint64_t(i) * 0x9E3779B97F4A7C15ull}.next();
        restart(*b, i, mask + size_t(i) * size_t(wg::act_dim(n)));
        publish(*b, i);
    }
    return b;
}

void wg_free(void* h) { delete static_cast<Batch*>(h); }

// reward[i*n + seat]: win +1, others share -1, nobody wins 0. Finished envs restart at once.
void wg_step(void* h, const int32_t* action) {
    Batch& b = *static_cast<Batch*>(h);
    const int n = b.n, count = int(b.envs.size());
    #pragma omp parallel for num_threads(b.threads) schedule(static)
    for (int i = 0; i < count; ++i) {
        uint8_t* mask = b.mask + size_t(i) * size_t(wg::act_dim(n));
        Env& e = b.envs[size_t(i)];
        e.step(action[i]);
        settle(b, i, mask);
        b.done[i] = e.over;
        float* r = b.reward + size_t(i) * size_t(n);
        for (int s = 0; s < n; ++s)
            r[s] = !e.over || e.winner < 0 ? 0.f : s == e.winner ? 1.f : -1.f / float(n - 1);
        if (e.over) restart(b, i, mask);
        publish(b, i);
    }
}

// Scripted choices for the current decisions. kind 0: uniformly random, 1: heuristic
void wg_scripted(void* h, int kind, int32_t* action) {
    Batch& b = *static_cast<Batch*>(h);
    const int A = wg::act_dim(b.n), count = int(b.envs.size());
    #pragma omp parallel for num_threads(b.threads) schedule(static)
    for (int i = 0; i < count; ++i) {
        Env& e = b.envs[size_t(i)];
        if (kind == 1) { action[i] = e.heuristic(); continue; }
        const uint8_t* mask = b.mask + size_t(i) * size_t(A);
        int total = 0, a = -1;
        for (int k = 0; k < A; ++k) total += mask[k];
        for (int k = e.rng.below(total) + 1; k; k -= mask[a]) ++a;
        action[i] = a;
    }
}
}
