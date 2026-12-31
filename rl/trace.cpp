// Prints random rounds as JSON so the test suite can replay them on the real server.
// usage: trace <players> <rounds> <seed>
#include "env.hpp"
#include <cstdio>
#include <cstdlib>
#include <vector>
using wg::Env;

static void state(const Env& e) {
    std::printf("{\"hands\":[");
    for (int s = 0; s < e.n; ++s) std::printf("%s%d", s ? "," : "", e.hand[s]);
    std::printf("],\"deck\":[");
    for (int i = e.lo; i < e.hi; ++i) std::printf("%s%d", i > e.lo ? "," : "", e.deck[i]);
    std::printf("],\"drawn\":%d,\"facedown\":%d,\"alive\":%d,\"prot\":%d,\"cur\":%d,\"over\":%d,\"winner\":%d}",
                e.drawn == wg::NONE ? -1 : e.drawn, e.facedown, e.alive, e.prot, e.cur, e.over, e.winner);
}

int main(int argc, char** argv) {
    if (argc < 4) return 1;
    const int n = std::atoi(argv[1]), rounds = std::atoi(argv[2]);
    Env e{};
    e.rng.s = std::strtoull(argv[3], nullptr, 10);
    std::vector<float> obs(size_t(wg::obs_dim(n)));
    std::vector<uint8_t> mask(size_t(wg::act_dim(n)));
    std::printf("[");
    for (int g = 0; g < rounds; ++g) {
        e.reset(n);
        std::printf("%s{\"players\":%d,\"removed\":[", g ? ",\n" : "", n);
        for (int v = 0, k = 0; v < 11; ++v) for (int c = 0; c < e.removed[v]; ++c) std::printf("%s%d", k++ ? "," : "", v);
        std::printf("],\"start\":");
        state(e);
        std::printf(",\"steps\":[");
        for (int t = 0; !e.over; ++t) {
            int open = e.legal(mask.data()), a = -1;
            for (int k = e.rng.below(open) + 1; k; k -= mask[size_t(a)]) ++a;
            if (e.rng.below(3) == 0) a = e.heuristic();  // longer rounds than pure noise gives
            e.observe(obs.data());
            std::printf("%s{\"actor\":%d,\"decision\":%d,\"action\":%d,\"legal\":[", t ? "," : "", e.actor, e.decision, a);
            for (size_t i = 0, k = 0; i < mask.size(); ++i) if (mask[i]) std::printf("%s%zu", k++ ? "," : "", i);
            std::printf("],\"obs\":{");
            for (size_t i = 0, k = 0; i < obs.size(); ++i) if (obs[i] != 0) std::printf("%s\"%zu\":%.4g", k++ ? "," : "", i, double(obs[i]));
            std::printf("},\"after\":");
            e.step(a);
            state(e);
            std::printf("}");
        }
        std::printf("]}");
    }
    std::printf("]\n");
}
