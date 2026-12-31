// Wizard's Gambit rules, player knowledge and observations. One Env is one round.
// server.js is the reference for the rules; tests/parity checks that both agree.
#pragma once
#include <algorithm>
#include <cstdint>
#include <cstring>

namespace wg {

constexpr int COUNT[11] = {1, 5, 3, 3, 2, 2, 1, 1, 1, 1, 1};
constexpr int MAXP = 6, FD = 6 /* the face-down card, as a place */, PUB = 6 /* an onlooker, as an observer */;
constexpr int BASE = 8;  // spare room under the deck for cards sent to the bottom
constexpr uint8_t NONE = 255;
constexpr uint16_t FULL = 0x7FF;

enum Decision : uint8_t { PLAY, DUEL, TRADE, FORCE, GUESS, VISION, REVERSAL, ASK_TRADE, ASK_SHUFFLE, N_DECISIONS };

constexpr int GLOBAL = 124, SEAT = 38;
constexpr int TURNS = 17;  // the longest possible round, so the whole history fits
constexpr int turn_dim(int n) { return 3 * n + 25; }
constexpr int state_dim(int n) { return GLOBAL + SEAT * (n - 1); }
constexpr int obs_dim(int n) { return state_dim(n) + TURNS * turn_dim(n); }
constexpr int act_dim(int n) { return 11 + 11 * (n - 1) + 6; }
// Action layout: play value 0..10 | target seat | guess seat x {0,2..10} | vision, reversal, consent (no, yes)
constexpr int guess_value(int i) { return i == 0 ? 0 : i + 1; }
constexpr int guess_index(int v) { return v == 0 ? 0 : v - 1; }
constexpr uint16_t PAIRS = 0b111110;  // values that exist more than once
inline uint16_t bit(int v) { return uint16_t(1u << v); }
inline bool single(uint16_t m) { return m && !(m & (m - 1)); }

struct Rng {
    uint64_t s;
    uint64_t next() {
        uint64_t z = (s += 0x9E3779B97F4A7C15ull);
        z = (z ^ (z >> 30)) * 0xBF58476D1CE4E5B9ull;
        z = (z ^ (z >> 27)) * 0x94D049BB133111EBull;
        return z ^ (z >> 31);
    }
    int below(int n) { return int((uint64_t(uint32_t(next())) * uint64_t(n)) >> 32); }
};

// One turn as everybody at the table saw it
struct Turn {
    uint8_t by, card, target = NONE;
    uint8_t value = NONE;           // the card guessed or forced out
    uint8_t mine = NONE, theirs = NONE;  // the cards of a duel; onlookers see only the lower one
    uint8_t refused = 0;            // bit per seat that kept its card behind a ward
    bool worked = false;            // guess right, duel decided, hands traded, Archmage stolen, card moved or swapped
};

struct Env {
    Rng rng;
    uint8_t n;
    uint8_t alive, prot;            // bit per seat
    uint8_t hand[MAXP], drawn, facedown;
    uint8_t deck[32], lo, hi;       // deck[hi-1] is the top
    uint8_t played[MAXP][11], last[MAXP], removed[11];
    uint8_t sum[MAXP];
    uint8_t cur, actor, decision;
    uint8_t waiting, accepted;      // consent answers still due / given
    bool over;
    int8_t winner;                  // -1: nobody
    Turn turns[TURNS];
    int n_turns;

    // What each observer can deduce: the set of values possible at each place
    uint16_t K[7][7];               // [observer][seat or FD]
    uint16_t D[7][32];              // [observer][deck slot]
    uint16_t Dr[7];                 // [observer] the card just drawn
    uint8_t shown[MAXP];            // shown[j] bit s: seat s knows that j has seen s's hand

    bool is_alive(int s) const { return alive >> s & 1; }
    Turn& turn() { return turns[n_turns - 1]; }
    int deck_size() const { return hi - lo; }
    int n_alive() const { return __builtin_popcount(alive); }

    void shuffle_deck() {
        for (int i = hi - 1; i > lo; --i) std::swap(deck[i], deck[lo + rng.below(i - lo + 1)]);
    }

    void reset(int players) {
        n = uint8_t(players);
        lo = hi = BASE;
        for (int v = 0; v < 11; ++v) for (int i = 0; i < COUNT[v]; ++i) deck[hi++] = uint8_t(v);
        shuffle_deck();
        std::memset(removed, 0, sizeof removed);
        if (n == 2) { removed[deck[--hi]]++; removed[deck[--hi]]++; }
        facedown = deck[--hi];
        for (int s = 0; s < n; ++s) hand[s] = deck[--hi];
        std::memset(played, 0, sizeof played);
        std::memset(sum, 0, sizeof sum);
        std::memset(last, NONE, sizeof last);
        std::memset(shown, 0, sizeof shown);
        alive = uint8_t((1 << n) - 1);
        prot = waiting = accepted = 0;
        over = false;
        winner = -1;
        n_turns = 0;
        for (auto& row : K) for (auto& m : row) m = FULL;
        for (auto& row : D) for (auto& m : row) m = FULL;
        for (int s = 0; s < n; ++s) K[s][s] = bit(hand[s]);
        cur = uint8_t(rng.below(n));
        begin_turn();
    }

    // ----- knowledge updates -----
    void hand_changed(int s) {  // nobody is sure to have seen the new hand
        for (auto& m : shown) m &= uint8_t(~(1 << s));
        K[s][s] = bit(hand[s]);
    }

    void swap_hands(int a, int b) {
        std::swap(hand[a], hand[b]);
        for (int o = 0; o < 7; ++o) std::swap(K[o][a], K[o][b]);
        hand_changed(a);
        hand_changed(b);
        K[a][b] = bit(hand[b]);
        K[b][a] = bit(hand[a]);
        shown[a] |= uint8_t(1 << b);
        shown[b] |= uint8_t(1 << a);
    }

    void record_play(int s, int v) {
        played[s][v]++;
        sum[s] = uint8_t(sum[s] + v);
        last[s] = uint8_t(v);
    }

    // ----- turn flow -----
    void begin_turn() {
        prot &= uint8_t(~(1 << cur));
        drawn = deck[--hi];
        for (int o = 0; o < 7; ++o) Dr[o] = D[o][hi];
        Dr[cur] = bit(drawn);
        actor = cur;
        decision = PLAY;
    }

    void finish_turn() {
        drawn = NONE;
        if (n_alive() == 1 || deck_size() == 0) return end_round();
        do cur = uint8_t((cur + 1) % n); while (!is_alive(cur));
        begin_turn();
    }

    void end_round() {
        over = true;
        bool archmage = false;
        for (int s = 0; s < n; ++s) archmage |= is_alive(s) && hand[s] == 10;
        int best = -1;
        bool tied = false;
        for (int s = 0; s < n; ++s) {
            if (!is_alive(s)) continue;
            int value = hand[s] == 0 && archmage ? 11 : hand[s];
            int score = value * 256 + sum[s];
            if (score > best) { best = score; winner = int8_t(s); tied = false; }
            else if (score == best) tied = true;
        }
        if (tied) winner = -1;
    }

    uint8_t targets(int s, int kind) const {
        uint8_t t = uint8_t(alive & ~(1 << s));
        return kind == TRADE ? t : uint8_t(t & ~prot);
    }

    void ask_next() {  // next protected seat, in seat order
        actor = uint8_t(__builtin_ctz(waiting));
    }

    void reshuffle() {
        uint8_t in = uint8_t(alive & (~prot | accepted));
        std::memmove(deck + BASE, deck + lo, size_t(deck_size()));
        hi = uint8_t(BASE + deck_size());
        lo = BASE;
        for (int s = 0; s < n; ++s) if (in >> s & 1) deck[hi++] = hand[s];
        prot &= uint8_t(~in);
        shuffle_deck();
        for (auto& row : D) for (auto& m : row) m = FULL;
        for (int s = 0; s < n; ++s) if (in >> s & 1) {
            hand[s] = deck[--hi];
            for (int o = 0; o < 7; ++o) K[o][s] = FULL;
            hand_changed(s);
        }
        finish_turn();
    }

    void play(int c) {
        const int p = cur;
        const bool from_hand = c == hand[p];
        for (int o = 0; o < 7; ++o) {
            if (o == p) continue;
            uint16_t held = K[o][p], next = 0;
            if (Dr[o] & bit(c)) next |= held;    // may have played the drawn card
            if (held & bit(c)) next |= Dr[o];    // may have played the old hand
            K[o][p] = next;
        }
        if (from_hand) { hand[p] = drawn; hand_changed(p); }
        drawn = NONE;
        record_play(p, c);
        turns[n_turns++] = Turn{.by = uint8_t(p), .card = uint8_t(c)};

        switch (c) {
            case 10: alive &= uint8_t(~(1 << p)); break;
            case 9: {
                int holder = -1;
                for (int s = 0; s < n; ++s) if (s != p && is_alive(s) && hand[s] == 10) holder = s;
                if (holder >= 0) {
                    swap_hands(p, holder);
                    turn().target = uint8_t(holder);
                    turn().worked = true;
                    for (int o = 0; o < 7; ++o) K[o][p] = bit(10);
                } else {
                    for (int o = 0; o < 7; ++o) for (int s = 0; s < n; ++s)
                        if (s != p && s != o && is_alive(s)) K[o][s] &= uint16_t(~bit(10));
                }
                break;
            }
            case 7:
                accepted = 0;
                waiting = uint8_t(alive & prot);
                if (waiting) { decision = ASK_SHUFFLE; ask_next(); return; }
                return reshuffle();
            case 6: decision = REVERSAL; K[p][FD] = bit(facedown); return;
            case 4: prot |= uint8_t(1 << p); break;
            case 2:
                if (deck_size() == 0) break;
                decision = VISION;
                D[p][hi - 1] = bit(deck[hi - 1]);
                return;
            case 8: if (targets(p, TRADE)) { decision = TRADE; return; } break;
            case 5: if (targets(p, FORCE)) { decision = FORCE; return; } break;
            case 3: if (targets(p, DUEL)) { decision = DUEL; return; } break;
            case 1: if (targets(p, GUESS)) { decision = GUESS; return; } break;
            default: break;
        }
        finish_turn();
    }

    int seat_of(int rel) const { return (actor + 1 + rel) % n; }
    int rel_of(int seat) const { return (seat - actor - 1 + n) % n; }

    void step(int a) {
        const int p = cur, m = n - 1;
        if (decision == PLAY) return play(a);
        a -= 11;
        switch (decision) {
            case DUEL: {
                int t = seat_of(a), x = hand[p], y = hand[t];
                turn().target = uint8_t(t);
                turn().mine = uint8_t(x);
                turn().theirs = uint8_t(y);
                turn().worked = x != y;
                for (int o = 0; o < 7; ++o) {
                    if (o == p || o == t) { K[o][p] = bit(x); K[o][t] = bit(y); }
                    else if (x == y) K[o][p] = K[o][t] = uint16_t(K[o][p] & K[o][t] & PAIRS);
                    else {
                        const int low = x < y ? p : t, high = x < y ? t : p, v = std::min(x, y);
                        K[o][low] = bit(v);
                        K[o][high] = uint16_t(K[o][high] & (FULL << (v + 1)) & FULL);
                    }
                }
                shown[p] |= uint8_t(1 << t);
                shown[t] |= uint8_t(1 << p);
                if (x != y) alive &= uint8_t(~(1 << (x < y ? p : t)));
                break;
            }
            case TRADE: {
                int t = seat_of(a);
                turn().target = uint8_t(t);
                if (prot >> t & 1) { waiting = uint8_t(1 << t); accepted = 0; decision = ASK_TRADE; ask_next(); return; }
                swap_hands(p, t);
                turn().worked = true;
                break;
            }
            case FORCE: {
                int t = seat_of(a), c = hand[t];
                turn().target = uint8_t(t);
                turn().value = uint8_t(c);
                record_play(t, c);
                if (c == 10) alive &= uint8_t(~(1 << t));
                else if (deck_size() > 0) {
                    hand[t] = deck[--hi];
                    for (int o = 0; o < 7; ++o) K[o][t] = D[o][hi];
                    hand_changed(t);
                } else {  // no replacement: the card is played and still held
                    for (int o = 0; o < 7; ++o) K[o][t] = bit(c);
                }
                break;
            }
            case GUESS: {
                a -= m;
                int t = seat_of(a / 10), v = guess_value(a % 10);
                turn().target = uint8_t(t);
                turn().value = uint8_t(v);
                turn().worked = hand[t] == v;
                if (hand[t] == v) {
                    alive &= uint8_t(~(1 << t));
                    for (int o = 0; o < 7; ++o) K[o][t] = bit(v);
                } else {
                    for (int o = 0; o < 7; ++o) if (o != t) K[o][t] &= uint16_t(~bit(v));
                }
                break;
            }
            case VISION:
                if (a - 11 * m == 1) {
                    turn().worked = true;
                    --hi; --lo;
                    deck[lo] = deck[hi];
                    for (int o = 0; o < 7; ++o) { D[o][lo] = D[o][hi]; D[o][hi] = FULL; }
                }
                break;
            case REVERSAL:
                if (a - 11 * m - 2 == 1) {
                    turn().worked = true;
                    std::swap(hand[p], facedown);
                    for (int o = 0; o < 7; ++o) std::swap(K[o][p], K[o][FD]);
                    hand_changed(p);
                    K[p][FD] = bit(facedown);
                }
                break;
            default: {  // ASK_TRADE, ASK_SHUFFLE
                bool yes = a - 11 * m - 4 == 1;
                waiting &= uint8_t(~(1 << actor));
                if (yes) accepted |= uint8_t(1 << actor);
                else turn().refused |= uint8_t(1 << actor);
                if (waiting) return ask_next();
                if (decision == ASK_SHUFFLE) return reshuffle();
                if (yes) { swap_hands(p, actor); turn().worked = true; }
                break;
            }
        }
        finish_turn();
    }

    // ----- what the actor sees -----
    // Copies whose whereabouts the actor does not know
    void unseen(int me, int pool[11]) const {
        for (int v = 0; v < 11; ++v) {
            pool[v] = COUNT[v] - removed[v];
            for (int s = 0; s < n; ++s) pool[v] -= played[s][v];
        }
        if (decision == PLAY) pool[drawn]--;
        auto known = [&](uint16_t m) { if (single(m)) pool[__builtin_ctz(m)]--; };
        for (int s = 0; s < n; ++s) known(K[me][s]);
        known(K[me][FD]);
        for (int i = lo; i < hi; ++i) known(D[me][i]);
        for (int v = 0; v < 11; ++v) pool[v] = std::max(pool[v], 0);
    }

    static void belief(uint16_t m, const int pool[11], float* out) {
        if (single(m)) { out[__builtin_ctz(m)] = 1.f; return; }
        int total = 0;
        for (int v = 0; v < 11; ++v) if (m >> v & 1) total += pool[v];
        if (!total) return;
        for (int v = 0; v < 11; ++v) if (m >> v & 1) out[v] = float(pool[v]) / float(total);
    }

    void observe(float* out) const {
        const int me = actor;
        std::memset(out, 0, sizeof(float) * size_t(obs_dim(n)));
        int pool[11];
        unseen(me, pool);
        float* o = out;
        o[decision] = 1; o += N_DECISIONS;
        o[hand[me]] = 1; o += 11;
        if (decision == PLAY) o[drawn] = 1;
        o += 11;
        for (int v = 0; v < 11; ++v) o[v] = float(pool[v]) / float(COUNT[v]);
        o += 11;
        *o++ = float(deck_size()) / 18.f;
        o[std::min(deck_size(), 17)] = 1; o += 18;
        if (deck_size() > 0) {
            uint16_t top = D[me][hi - 1], bottom = D[me][lo];
            if (single(top)) o[__builtin_ctz(top)] = 1;
            if (single(bottom)) o[11 + __builtin_ctz(bottom)] = 1;
        }
        o += 22;
        belief(K[me][FD], pool, o); o += 11;
        for (int v = 0; v < 11; ++v) o[v] = float(played[me][v]) / float(COUNT[v]);
        o += 11;
        *o++ = float(sum[me]) / 40.f;
        for (int v = 0; v < 11; ++v) o[v] = float(K[PUB][me] >> v & 1);
        o += 11;
        o[n_alive() - 1] = 1; o += 6;
        *o++ = float(prot >> me & 1);
        for (int r = 0; r < n - 1; ++r, o += SEAT) {
            int s = seat_of(r);
            o[0] = is_alive(s);
            o[1] = float(prot >> s & 1) * o[0];
            o[2] = s == cur;
            o[3] = float(shown[s] >> me & 1);
            o[4] = float(sum[s]) / 40.f;
            for (int v = 0; v < 11; ++v) o[5 + v] = float(played[s][v]) / float(COUNT[v]);
            if (last[s] != NONE) o[16 + last[s]] = 1;
            if (is_alive(s)) belief(K[me][s], pool, o + 27);
        }
        // The round so far, latest turn first, seats counted from the observer
        for (int i = n_turns - 1; i >= 0; --i, o += turn_dim(n)) {
            const Turn& t = turns[i];
            const auto rel = [&](int s) { return (s - me + n) % n; };
            float* p = o;
            p[rel(t.by)] = 1; p += n;
            p[t.card] = 1; p += 11;
            if (t.target != NONE) p[rel(t.target)] = 1;
            p += n;
            if (t.value != NONE) p[t.value] = 1;
            p += 11;
            *p++ = float(t.worked);
            const bool fought = t.mine != NONE, inside = me == t.by || me == t.target;
            *p++ = fought && (inside || t.mine < t.theirs) ? float(t.mine) / 10.f : 0.f;
            *p++ = fought && (inside || t.theirs < t.mine) ? float(t.theirs) / 10.f : 0.f;
            for (int s = 0; s < n; ++s) p[rel(s)] = float(t.refused >> s & 1);
        }
    }

    int legal(uint8_t* mask) const {  // returns how many actions are open
        const int m = n - 1;
        std::memset(mask, 0, size_t(act_dim(n)));
        if (decision == PLAY) {
            mask[hand[actor]] = mask[drawn] = 1;
            return hand[actor] == drawn ? 1 : 2;
        }
        int count = 0;
        if (decision <= FORCE) {
            uint8_t t = targets(actor, decision);
            for (int r = 0; r < m; ++r) if (t >> seat_of(r) & 1) { mask[11 + r] = 1; ++count; }
            return count;
        }
        if (decision == GUESS) {
            // Only guesses that could be right, unless there are none
            uint8_t t = targets(actor, GUESS);
            int pool[11];
            unseen(actor, pool);
            for (int pass = 0; pass < 2 && !count; ++pass)
                for (int r = 0; r < m; ++r) if (t >> seat_of(r) & 1) {
                    uint16_t k = K[actor][seat_of(r)];
                    for (int i = 0; i < 10; ++i) {
                        int v = guess_value(i);
                        bool possible = (k >> v & 1) && (single(k) || pool[v] > 0);
                        if (pass || possible) { mask[11 + m + r * 10 + i] = 1; ++count; }
                    }
                }
            return count;
        }
        int at = 11 + 11 * m + (decision == VISION ? 0 : decision == REVERSAL ? 2 : 4);
        mask[at] = mask[at + 1] = 1;
        return 2;
    }

    // ----- a sensible hand-written player, as a yardstick -----
    int heuristic() const {
        const int me = actor, m = n - 1, bin = 11 + 11 * m;
        int pool[11];
        unseen(me, pool);
        if (decision == PLAY) {
            int a = std::min(hand[me], drawn), b = std::max(hand[me], drawn);
            if (b == 10) return a;                      // never throw the Archmage
            if (b == 3 && a > 0) return a;              // too weak to duel with
            if (b == 9 && a == 8) return 8;
            if (b == 4 && a == 2 && n_alive() > 2) return 4;
            return a;                                   // otherwise keep the higher card
        }
        if (decision == GUESS) {
            float best = -1; int act = 0;
            uint8_t t = targets(me, GUESS);
            for (int r = 0; r < m; ++r) if (t >> seat_of(r) & 1) {
                float b[11] = {};
                belief(K[me][seat_of(r)], pool, b);
                for (int i = 0; i < 10; ++i) {
                    float score = b[guess_value(i)] + 0.001f * float(guess_value(i));
                    if (score > best) { best = score; act = 11 + m + r * 10 + i; }
                }
            }
            return act;
        }
        if (decision <= FORCE) {
            float best = -1e9f; int act = 0;
            uint8_t t = targets(me, decision);
            for (int r = 0; r < m; ++r) if (t >> seat_of(r) & 1) {
                float b[11] = {}, mean = 0;
                belief(K[me][seat_of(r)], pool, b);
                for (int v = 0; v < 11; ++v) mean += b[v] * float(v);
                float score = decision == DUEL ? -mean : decision == FORCE ? mean + 20 * b[10] : mean;
                if (score > best) { best = score; act = 11 + r; }
            }
            return act;
        }
        if (decision == VISION) return bin + (deck[hi - 1] >= 6);
        if (decision == REVERSAL) return bin + 2 + (facedown > hand[me]);
        return bin + 4 + (hand[me] < 5);
    }
};

}  // namespace wg
