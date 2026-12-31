// Everything on the stage is painted here at start-up: wood, stone, sky, cards. No image files.
import * as THREE from 'three';

export const rand = (a = 1, b) => (b === undefined ? Math.random() * a : a + Math.random() * (b - a));
export const clamp = THREE.MathUtils.clamp;
export const lerp = THREE.MathUtils.lerp;

const hash = (x, y) => {
    const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
    return s - Math.floor(s);
};
function noise(x, y, wrap = 0) {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    const w = i => (wrap ? ((i % wrap) + wrap) % wrap : i);
    return lerp(lerp(hash(w(xi), yi), hash(w(xi + 1), yi), u), lerp(hash(w(xi), yi + 1), hash(w(xi + 1), yi + 1), u), v);
}
export function fbm(x, y, octaves = 4) {
    let sum = 0, gain = 0.5;
    for (let i = 0; i < octaves; i++, gain *= 0.5) sum += noise(x * 2 ** i, y * 2 ** i) * gain;
    return sum;
}

export function canvasTexture(w, h, draw, { color = true, repeat } = {}) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    draw(c.getContext('2d', { willReadFrequently: true }), w, h);
    const t = new THREE.CanvasTexture(c);
    if (color) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    if (repeat) {
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.repeat.set(...repeat);
    }
    return t;
}

function pixels(ctx, w, h, shade) {
    const img = ctx.createImageData(w, h);
    for (let y = 0, i = 0; y < h; y++) {
        for (let x = 0; x < w; x++, i += 4) {
            const [r, g, b] = shade(x, y);
            img.data[i] = r;
            img.data[i + 1] = g;
            img.data[i + 2] = b;
            img.data[i + 3] = 255;
        }
    }
    ctx.putImageData(img, 0, 0);
}

// The table top: planks, an inlaid brass ring, worn varnish
export const tableTexture = () => canvasTexture(2048, 2048, (ctx, w) => {
    const small = document.createElement('canvas');
    small.width = small.height = 1024;
    pixels(small.getContext('2d'), 1024, 1024, (x, y) => {
        const plank = Math.floor(y / 114), px = x + plank * 331, seam = Math.min(y % 114, 114 - (y % 114));
        const grain = fbm(px * 0.006 + 3 * fbm(px * 0.003, y * 0.012, 2), y * 0.11 + plank * 17, 4);
        const pores = fbm(px * 0.02, y * 0.9, 2);
        const k = (0.55 + grain * 0.62 + pores * 0.12 + hash(plank, 3) * 0.12) * (seam < 2 ? 0.35 : 1);
        return [150 * k, 84 * k, 43 * k];
    });
    ctx.drawImage(small, 0, 0, w, w);
    ctx.translate(w / 2, w / 2);
    const ring = (r, width, color) => {
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, 7);
        ctx.stroke();
    };
    const R = w / 2;
    ring(R * 0.955, R * 0.09, 'rgba(38,14,8,.72)');
    ring(R * 0.905, 5, '#d9a548');
    ring(R * 0.99, 8, '#d9a548');
    ctx.fillStyle = '#d9a548';
    for (let i = 0; i < 48; i++) { // inlaid stars and dots around the rim
        ctx.save();
        ctx.rotate(i / 48 * Math.PI * 2);
        ctx.translate(R * 0.95, 0);
        star(ctx, i % 4 ? 5 : 17);
        ctx.restore();
    }
});

function star(ctx, r) {
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
        const a = i / 8 * Math.PI * 2, k = i % 2 ? r * 0.36 : r;
        ctx.lineTo(Math.cos(a) * k, Math.sin(a) * k);
    }
    ctx.fill();
}

// Glows in the colour of the spell being cast. White on black: used as light.
export const circleTexture = () => canvasTexture(1024, 1024, (ctx, w) => {
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, w, w);
    ctx.translate(w / 2, w / 2);
    ctx.strokeStyle = ctx.fillStyle = '#fff';
    ctx.shadowColor = '#fff';
    ctx.shadowBlur = 14;
    const ring = (r, width) => { ctx.lineWidth = width; ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.stroke(); };
    ring(490, 5); ring(470, 2); ring(385, 4); ring(230, 3); ring(214, 1.5);
    for (const turn of [0, Math.PI / 7]) { // two seven-pointed stars
        ctx.lineWidth = 3;
        ctx.beginPath();
        for (let i = 0; i <= 7; i++) {
            const a = turn + i * 3 / 7 * Math.PI * 2;
            ctx.lineTo(Math.cos(a) * 385, Math.sin(a) * 385);
        }
        ctx.stroke();
    }
    ctx.lineCap = 'round';
    ctx.lineWidth = 5;
    for (let i = 0; i < 28; i++) { // runes: a stave and two random twigs
        ctx.save();
        ctx.rotate(i / 28 * Math.PI * 2);
        ctx.translate(0, -428);
        ctx.beginPath();
        ctx.moveTo(0, -22); ctx.lineTo(0, 22);
        for (let k = 0; k < 2; k++) {
            const y = -20 + hash(i, k) * 30, side = hash(i, k + 5) < 0.5 ? -1 : 1;
            ctx.moveTo(0, y); ctx.lineTo(side * 13, y + (hash(i, k + 9) < 0.5 ? 12 : -9));
        }
        ctx.stroke();
        ctx.restore();
    }
});

export const stoneTexture = bump => canvasTexture(1024, 1024, (ctx, w) => {
    pixels(ctx, w, w, (x, y) => {
        const row = Math.floor(y / 128), shift = (row % 2) * 128, col = Math.floor((x + shift) / 256) % 4;
        const wob = 7 * fbm(x * 0.02, y * 0.02, 2);
        const ex = Math.min((x + shift) % 256, 256 - (x + shift) % 256), ey = Math.min(y % 128, 128 - y % 128);
        const edge = clamp((Math.min(ex, ey) - wob) / 9, 0, 1);
        const n = fbm(x * 0.02, y * 0.02, 5), tone = 0.72 + hash(row, col) * 0.4;
        if (bump) return Array(3).fill(255 * (edge * 0.62 + n * 0.38));
        const k = (0.4 + n * 0.75) * tone * (0.35 + edge * 0.65);
        return [118 * k, 98 * k, 104 * k];
    });
}, { color: !bump, repeat: [7, 3] });

export const clothTexture = () => canvasTexture(256, 256, (ctx, w) => pixels(ctx, w, w, (x, y) => {
    const v = 150 + 60 * Math.sin(x * Math.PI / 4) * Math.sin(y * Math.PI / 4) + 40 * hash(x, y);
    return [v, v, v];
}), { color: false, repeat: [6, 6] });

export const skyTexture = () => canvasTexture(1024, 1536, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    [[0, '#050a22'], [0.45, '#17306e'], [0.75, '#4668ab'], [1, '#8fa6cf']].forEach(s => g.addColorStop(...s));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 420; i++) {
        ctx.fillStyle = `rgba(255,250,235,${rand(0.2, 1)})`;
        ctx.beginPath();
        ctx.arc(rand(w), rand(h * 0.7), rand(0.6, 2.6), 0, 7);
        ctx.fill();
    }
    const mx = w * 0.66, my = h * 0.27, halo = ctx.createRadialGradient(mx, my, 60, mx, my, 520);
    halo.addColorStop(0, 'rgba(230,238,255,.8)');
    halo.addColorStop(0.25, 'rgba(160,190,255,.28)');
    halo.addColorStop(1, 'rgba(120,150,255,0)');
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#fffdf2';
    ctx.beginPath(); ctx.arc(mx, my, 118, 0, 7); ctx.fill();
    ctx.fillStyle = 'rgba(190,196,214,.55)';
    [[-40, -30, 26], [32, 20, 36], [30, -56, 17], [-34, 50, 20], [-70, 12, 12], [64, -20, 12]].forEach(([x, y, r]) => { ctx.beginPath(); ctx.arc(mx + x, my + y, r, 0, 7); ctx.fill(); });
    const hills = (y, height, color, f) => {
        ctx.fillStyle = color;
        ctx.beginPath(); ctx.moveTo(0, h);
        for (let x = 0; x <= w; x += 8) ctx.lineTo(x, y - fbm(x * f + y, y, 4) * height);
        ctx.lineTo(w, h); ctx.fill();
    };
    hills(h * 0.86, 420, '#233e7c', 0.006);
    ctx.fillStyle = '#101d48'; // a castle on the hill, lights on
    [[190, 880, 62, 330], [262, 960, 120, 260], [300, 800, 50, 420], [388, 910, 56, 320], [446, 990, 74, 220]].forEach(([x, y, cw, ch]) => {
        ctx.fillRect(x, y, cw, ch);
        ctx.beginPath(); ctx.moveTo(x - 9, y); ctx.lineTo(x + cw / 2, y - cw * 1.7); ctx.lineTo(x + cw + 9, y); ctx.fill();
    });
    ctx.fillStyle = '#ffd277';
    [[212, 930], [318, 850], [318, 905], [408, 955], [296, 1010], [340, 1010], [470, 1030], [212, 990]].forEach(([x, y]) => ctx.fillRect(x, y, 13, 22));
    hills(h * 0.99, 380, '#0a1433', 0.011);
});

// ---------- Cards ----------
export const CARD_W = 0.7, CARD_H = 1;
const GOLD = ['#fff0b8', '#d9a548', '#8a5a1c', '#f0c768', '#a8722a'];

function artImage(id) {
    const defs = new XMLSerializer().serializeToString(document.querySelector('.art-defs defs'));
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="840" viewBox="0 0 200 280">${defs}<use href="#scene-${id}" width="200" height="280"/></svg>`;
    const img = new Image();
    img.src = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
    return img.decode().then(() => img);
}

function wrapText(ctx, text, width) {
    const lines = [''];
    for (const word of text.split(' ')) {
        const longer = `${lines.at(-1)} ${word}`.trim();
        if (ctx.measureText(longer).width > width && lines.at(-1)) lines.push(word);
        else lines[lines.length - 1] = longer;
    }
    return lines;
}

const W = 700, H = 1000;
async function cardMaps(id, info) {
    const img = await artImage(id);
    const frame = (ctx, fill) => { // the gilded parts, shared by the picture and its metal mask
        ctx.strokeStyle = fill;
        ctx.lineWidth = 34;
        ctx.beginPath(); ctx.roundRect(14, 14, W - 28, H - 28, 44); ctx.stroke();
        if (!info) return;
        ctx.lineWidth = 9;
        ctx.beginPath(); ctx.moveTo(24, 722); ctx.lineTo(W - 24, 722); ctx.stroke();
        ctx.lineWidth = 13;
        ctx.beginPath(); ctx.arc(118, 122, 74, 0, 7); ctx.stroke();
    };
    const map = canvasTexture(W, H, ctx => {
        ctx.fillStyle = '#140a0e';
        ctx.fillRect(0, 0, W, H);
        ctx.drawImage(img, 0, 0, W, info ? 980 : H);
        const gold = ctx.createLinearGradient(0, 0, W, H);
        GOLD.forEach((c, i) => gold.addColorStop(i / (GOLD.length - 1), c));
        if (info) {
            const paper = ctx.createLinearGradient(0, 722, 0, H);
            paper.addColorStop(0, '#fbf0d6');
            paper.addColorStop(1, '#dcc290');
            ctx.fillStyle = paper;
            ctx.fillRect(20, 722, W - 40, H - 740);
            for (let i = 0; i < 60; i++) {
                ctx.fillStyle = `rgba(150,95,35,${rand(0.01, 0.07)})`;
                ctx.beginPath(); ctx.ellipse(rand(W), rand(722, H), rand(10, 70), rand(6, 30), rand(3), 0, 7); ctx.fill();
            }
            ctx.textAlign = 'center';
            ctx.fillStyle = info.ink;
            ctx.font = '400 74px Fell';
            ctx.fillText(info.name, W / 2, 800, W - 90);
            ctx.fillStyle = '#2b1a12';
            ctx.font = '400 42px Alegreya';
            wrapText(ctx, info.rule, W - 110).forEach((l, i) => ctx.fillText(l, W / 2, 856 + i * 46));
            const gem = ctx.createRadialGradient(95, 95, 6, 118, 122, 78);
            gem.addColorStop(0, '#fff'); gem.addColorStop(0.25, info.glow); gem.addColorStop(0.65, info.ink); gem.addColorStop(1, '#0a0508');
            ctx.fillStyle = gem;
            ctx.beginPath(); ctx.arc(118, 122, 74, 0, 7); ctx.fill();
            ctx.font = '700 96px Alegreya';
            ctx.fontVariantCaps = 'normal';
            ctx.lineWidth = 9;
            ctx.strokeStyle = 'rgba(10,4,8,.7)';
            ctx.strokeText(id, 118, 154);
            ctx.fillStyle = '#fff8e4';
            ctx.fillText(id, 118, 154);
        }
        frame(ctx, gold);
    });
    const metal = canvasTexture(W / 2, H / 2, ctx => {
        ctx.scale(0.5, 0.5);
        ctx.fillStyle = 'rgb(0,125,0)'; // green: roughness, blue: metalness
        ctx.fillRect(0, 0, W, H);
        frame(ctx, 'rgb(0,70,255)');
    }, { color: false });
    return { map, metal };
}

export async function loadCards(info) {
    await Promise.all([document.fonts.load('400 40px Fell'), document.fonts.load('400 40px Alegreya'), document.fonts.load('700 40px Alegreya')]);
    const ids = [...Object.keys(info), 'back'];
    const maps = await Promise.all(ids.map(id => cardMaps(id, info[id])));
    return Object.fromEntries(ids.map((id, i) => [id, maps[i]]));
}
