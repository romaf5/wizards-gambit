// Runs the networks trained in rl/ (see rl/export.py): a plain ReLU network whose
// outputs score every action; the bot draws among the legal ones by their probability.
const fs = require('fs');
const path = require('path');
const { observe, legalActions } = require('./knowledge.js');

const MODEL_DIR = path.join(__dirname, 'models');
const models = new Map(); // player count -> layers

function fromHalf(h) {
    const sign = h & 0x8000 ? -1 : 1;
    const exponent = (h >> 10) & 31;
    const fraction = h & 1023;
    return sign * (exponent ? 2 ** (exponent - 15) * (1 + fraction / 1024) : 2 ** -14 * (fraction / 1024));
}

function loadModel(players) {
    if (!models.has(players)) {
        const file = path.join(MODEL_DIR, `p${players}`);
        const { layers } = JSON.parse(fs.readFileSync(`${file}.json`, 'utf8'));
        const raw = fs.readFileSync(`${file}.bin`);
        let at = 0;
        const take = length => Float32Array.from({ length }, () => {
            const value = fromHalf(raw.readUInt16LE(at));
            at += 2;
            return value;
        });
        models.set(players, layers.map(([outputs, inputs]) => ({ weight: take(outputs * inputs), bias: take(outputs) })));
    }
    return models.get(players);
}

function forward(layers, input) {
    // A network from before the turn history only reads the first part
    let x = Float32Array.from(input.slice(0, layers[0].weight.length / layers[0].bias.length));
    layers.forEach(({ weight, bias }, depth) => {
        const y = Float32Array.from(bias);
        for (let o = 0; o < y.length; o++) {
            let sum = 0;
            for (let i = 0, w = o * x.length; i < x.length; i++) sum += weight[w + i] * x[i];
            y[o] += sum;
            if (depth < layers.length - 1 && y[o] < 0) y[o] = 0;
        }
        x = y;
    });
    return x;
}

// Map of legal action -> probability
function probabilities(game, seat) {
    const scores = forward(loadModel(game.players.length), observe(game, seat));
    const legal = legalActions(game, seat);
    const best = Math.max(...legal.map(a => scores[a]));
    const weights = legal.map(a => Math.exp(scores[a] - best));
    const total = weights.reduce((a, b) => a + b, 0);
    return new Map(legal.map((a, i) => [a, weights[i] / total]));
}

function chooseAction(game, seat) {
    const legal = legalActions(game, seat);
    if (legal.length === 1) return legal[0];
    let pick = Math.random();
    for (const [action, chance] of probabilities(game, seat)) {
        pick -= chance;
        if (pick < 0) return action;
    }
    return legal.at(-1);
}

module.exports = { probabilities, chooseAction };
