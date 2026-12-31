// Particles, lightning and sound. Everything here is decoration: the game never waits on it.
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const wait = ms => new Promise(r => setTimeout(r, ms));

const fx = (() => {
    let canvas, ctx, last = 0;
    const particles = [], bolts = [], rings = [], motes = [];
    const TAU = Math.PI * 2;
    const rand = (a, b) => a + Math.random() * (b - a);
    const sprites = new Map(); // soft glowing dot per colour, drawn once

    function sprite(color) {
        if (!sprites.has(color)) {
            const c = document.createElement('canvas');
            c.width = c.height = 64;
            const g = c.getContext('2d'), grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
            grad.addColorStop(0, '#fff');
            grad.addColorStop(0.18, color);
            grad.addColorStop(0.45, `${color}55`);
            grad.addColorStop(1, `${color}00`);
            g.fillStyle = grad;
            g.fillRect(0, 0, 64, 64);
            sprites.set(color, c);
        }
        return sprites.get(color);
    }

    function resize() {
        const ratio = Math.min(devicePixelRatio || 1, 2);
        canvas.width = innerWidth * ratio;
        canvas.height = innerHeight * ratio;
        ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    }

    function start() {
        canvas = document.getElementById('fx');
        ctx = canvas.getContext('2d');
        resize();
        addEventListener('resize', resize);
        if (calm.matches) return;
        for (let i = 0; i < 46; i++) motes.push({ x: rand(0, 1), y: rand(0, 1), z: rand(0.4, 1), p: rand(0, TAU) });
        requestAnimationFrame(frame);
    }

    function add(p) {
        if (particles.length < 1400 && !calm.matches) particles.push({ age: 0, life: 1, size: 10, vx: 0, vy: 0, drag: 0.98, gravity: 0, spin: 0, ...p });
    }

    function frame(now) {
        const dt = Math.min(0.04, (now - last) / 1000 || 0.016);
        last = now;
        ctx.clearRect(0, 0, innerWidth, innerHeight);
        ctx.globalCompositeOperation = 'lighter';
        for (const m of motes) { // dust in the candlelight
            m.p += dt * 0.5 * m.z;
            m.y = (m.y - dt * 0.012 * m.z + 1) % 1;
            const x = (m.x + Math.sin(m.p) * 0.012) * innerWidth;
            ctx.globalAlpha = 0.16 + 0.16 * Math.sin(m.p * 2.3);
            const s = 9 * m.z;
            ctx.drawImage(sprite('#ffcf7a'), x, m.y * innerHeight, s, s);
        }
        for (let i = particles.length - 1; i >= 0; i--) {
            const p = particles[i];
            p.age += dt;
            if (p.age >= p.life) { particles.splice(i, 1); continue; }
            if (p.age < 0) continue; // not born yet
            if (p.orbit) {
                p.orbit.a += p.orbit.speed * dt;
                p.orbit.r += p.orbit.grow * dt;
                p.x = p.orbit.x + Math.cos(p.orbit.a) * p.orbit.r;
                p.y = p.orbit.y + Math.sin(p.orbit.a) * p.orbit.r * 0.62;
            } else {
                p.vx *= p.drag; p.vy = p.vy * p.drag + p.gravity * dt;
                p.x += p.vx * dt; p.y += p.vy * dt;
            }
            const left = 1 - p.age / p.life;
            if (p.smoke) {
                ctx.globalCompositeOperation = 'source-over';
                ctx.globalAlpha = left * 0.42;
                ctx.fillStyle = p.color;
                ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (1.7 - left), 0, TAU); ctx.fill();
                ctx.globalCompositeOperation = 'lighter';
            } else {
                ctx.globalAlpha = Math.min(1, left * 1.6);
                const s = p.size * (0.4 + left * 0.6);
                ctx.drawImage(sprite(p.color), p.x - s, p.y - s, s * 2, s * 2);
            }
        }
        for (let i = rings.length - 1; i >= 0; i--) {
            const r = rings[i];
            r.age += dt;
            if (r.age >= r.life) { rings.splice(i, 1); continue; }
            const t = r.age / r.life, e = 1 - (1 - t) ** 3;
            ctx.globalAlpha = 1 - t;
            ctx.strokeStyle = r.color;
            ctx.lineWidth = 9 * (1 - t) + 1;
            ctx.beginPath(); ctx.ellipse(r.x, r.y, r.size * e, r.size * e * r.flat, 0, 0, TAU); ctx.stroke();
        }
        for (let i = bolts.length - 1; i >= 0; i--) {
            const b = bolts[i];
            b.age += dt;
            if (b.age >= b.life) { bolts.splice(i, 1); continue; }
            ctx.globalAlpha = (1 - b.age / b.life) * rand(0.6, 1);
            for (const [width, color] of [[16, `${b.color}44`], [7, b.color], [2.5, '#ffffff']]) {
                ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineJoin = 'round';
                ctx.beginPath();
                zigzag(b.from, b.to, b.jag).forEach(([x, y], k) => (k ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
                ctx.stroke();
            }
        }
        ctx.globalAlpha = 1;
        requestAnimationFrame(frame);
    }

    function zigzag(a, b, jag) {
        const n = 11, len = Math.hypot(b.x - a.x, b.y - a.y) || 1, nx = -(b.y - a.y) / len, ny = (b.x - a.x) / len;
        return Array.from({ length: n + 1 }, (_, i) => {
            const t = i / n, off = i % n ? rand(-jag, jag) * Math.sin(t * Math.PI) : 0;
            return [a.x + (b.x - a.x) * t + nx * off, a.y + (b.y - a.y) * t + ny * off];
        });
    }

    return {
        start,
        burst(at, color, n = 60, power = 420) {
            for (let i = 0; i < n; i++) {
                const a = rand(0, TAU), v = rand(0.15, 1) * power;
                add({ ...at, vx: Math.cos(a) * v, vy: Math.sin(a) * v, drag: 0.94, gravity: 160, life: rand(0.5, 1.3), size: rand(5, 20), color });
            }
            this.ring(at, color, power * 0.5);
        },
        ring(at, color, size = 200, flat = 1) {
            if (!calm.matches) rings.push({ ...at, color, size, flat, age: 0, life: 0.7 });
        },
        // A stream of light along an arc
        beam(from, to, color, n = 90, bend = -120) {
            for (let i = 0; i < n; i++) {
                const t = i / n, mx = (from.x + to.x) / 2, my = (from.y + to.y) / 2 + bend;
                const x = (1 - t) ** 2 * from.x + 2 * t * (1 - t) * mx + t * t * to.x;
                const y = (1 - t) ** 2 * from.y + 2 * t * (1 - t) * my + t * t * to.y;
                add({ x: x + rand(-7, 7), y: y + rand(-7, 7), vx: rand(-24, 24), vy: rand(-24, 24), life: rand(0.4, 0.9), size: rand(8, 20), color, age: -t * 0.42 });
            }
        },
        bolt(from, to, color, jag = 46) {
            if (!calm.matches) bolts.push({ from, to, color, jag, age: 0, life: 0.6 });
        },
        swirl(at, colors, n = 220, reach = 60) {
            for (let i = 0; i < n; i++) {
                add({ ...at, life: rand(0.7, 1.7), size: rand(6, 18), color: colors[i % colors.length],
                    orbit: { ...at, a: rand(0, TAU), r: rand(10, 60), speed: rand(4, 8), grow: rand(reach, reach * 5) } });
            }
        },
        smoke(at, color = '#6d6078', n = 34) {
            for (let i = 0; i < n; i++) {
                add({ x: at.x + rand(-50, 50), y: at.y + rand(-40, 50), vx: rand(-70, 70), vy: rand(-150, -20), drag: 0.97, life: rand(0.7, 1.6), size: rand(14, 40), color, smoke: true });
            }
        },
        rise(rect, color, n = 40) {
            for (let i = 0; i < n; i++) {
                add({ x: rand(rect.left, rect.right), y: rand(rect.top + rect.height * 0.4, rect.bottom), vy: rand(-190, -60), vx: rand(-18, 18), life: rand(0.7, 1.5), size: rand(5, 14), color, age: -rand(0, 0.5) });
            }
        },
        fireworks() {
            const colors = ['#ffd27a', '#ff6a4d', '#7cc4ff', '#8dffb0', '#c79bff'];
            for (let i = 0; i < 7; i++) {
                setTimeout(() => this.burst({ x: rand(0.12, 0.88) * innerWidth, y: rand(0.08, 0.45) * innerHeight }, colors[i % 5], 80, 480), i * 260);
            }
        }
    };
})();

// ---------- Sound, all synthesised ----------
const sound = (() => {
    let audio, out, noise, muted = localStorage.getItem('muted') === '1', crackle;

    function wake() {
        if (muted) return false;
        if (!audio) {
            audio = new AudioContext();
            out = audio.createGain();
            out.gain.value = 0.5;
            out.connect(audio.destination);
            noise = audio.createBuffer(1, audio.sampleRate * 2, audio.sampleRate);
            const d = noise.getChannelData(0);
            for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
        }
        if (audio.state === 'suspended') audio.resume();
        if (!crackle) crackle = setInterval(() => { // the candles
            if (!document.hidden && !muted && Math.random() < 0.55) hiss(0.02 + Math.random() * 0.03, 1800 + Math.random() * 3000, 0.018 + Math.random() * 0.03);
        }, 240);
        return true;
    }

    function shape(node, gain, at, attack, length) {
        const g = audio.createGain();
        g.gain.setValueAtTime(0.0001, at);
        g.gain.exponentialRampToValueAtTime(gain, at + attack);
        g.gain.exponentialRampToValueAtTime(0.0001, at + length);
        node.connect(g).connect(out);
    }
    function tone(freq, length, { gain = 0.16, type = 'sine', delay = 0, slide = 1, attack = 0.012 } = {}) {
        const o = audio.createOscillator(), at = audio.currentTime + delay;
        o.type = type;
        o.frequency.setValueAtTime(freq, at);
        o.frequency.exponentialRampToValueAtTime(freq * slide, at + length);
        shape(o, gain, at, attack, length);
        o.start(at); o.stop(at + length);
    }
    function hiss(length, freq, gain, { delay = 0, slide = 1, type = 'bandpass', q = 1 } = {}) {
        const s = audio.createBufferSource(), f = audio.createBiquadFilter(), at = audio.currentTime + delay;
        s.buffer = noise;
        f.type = type; f.Q.value = q;
        f.frequency.setValueAtTime(freq, at);
        f.frequency.exponentialRampToValueAtTime(freq * slide, at + length);
        s.connect(f);
        shape(f, gain, at, 0.006, length);
        s.start(at, Math.random()); s.stop(at + length);
    }
    const chime = (notes, step = 0.07, o = {}) => notes.forEach((n, i) => {
        tone(n, 0.9, { delay: i * step, gain: 0.11, ...o });
        tone(n * 2.01, 0.5, { delay: i * step, gain: 0.035, ...o });
    });

    const SOUNDS = {
        card: () => hiss(0.09, 3200, 0.35, { slide: 0.5 }),
        cast: value => { hiss(0.5, 500, 0.22, { slide: 5 }); const b = 196 * 2 ** ([0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24][value] / 12); chime([b, b * 1.25, b * 1.5, b * 2], 0.06); },
        guess: () => tone(420, 0.6, { slide: 2.2, gain: 0.12 }),
        wrong: () => { tone(300, 0.25, { type: 'triangle', slide: 0.8 }); tone(220, 0.45, { type: 'triangle', slide: 0.75, delay: 0.16 }); },
        bolt: () => { hiss(0.9, 1600, 0.8, { slide: 0.06, q: 0.5 }); tone(90, 0.8, { type: 'sawtooth', slide: 0.35, gain: 0.2 }); },
        out: () => { hiss(0.6, 900, 0.4, { slide: 0.25 }); tone(330, 0.7, { slide: 0.3, gain: 0.14, type: 'triangle' }); },
        ward: () => chime([523, 659, 784, 1046], 0.05),
        swap: () => { tone(330, 0.5, { slide: 2 }); tone(660, 0.5, { slide: 0.5 }); },
        swirl: () => { hiss(1.3, 300, 0.4, { slide: 7 }); hiss(0.7, 3000, 0.2, { slide: 0.2, delay: 0.7 }); },
        turn: () => chime([659, 880], 0.09),
        win: () => chime([392, 523, 659, 784, 1046, 1318], 0.11, { gain: 0.15 }),
        lose: () => chime([392, 349, 311, 262], 0.16)
    };
    return {
        play(name, arg) {
            if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
            if (!document.hidden && wake()) SOUNDS[name](arg);
        },
        get muted() { return muted; },
        toggle() {
            muted = !muted;
            localStorage.setItem('muted', muted ? '1' : '0');
            if (audio) out.gain.value = muted ? 0 : 0.5;
            return muted;
        }
    };
})();
