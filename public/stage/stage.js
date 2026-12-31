// Runs the 3D table. client.js tells it what the table looks like (`sync`) and what just
// happened (`before`); everything here is show, the rules live on the server.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { Card, deckMesh } from './cards.js';
import { Effects } from './effects.js';
import { buildRoom } from './room.js';
import { CARD_W, clamp, lerp, loadCards, rand } from './textures.js';
import { FUR, ownPaws, Wizard } from './wizards.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const Q = (x, y, z, order = 'XYZ') => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z, order));
const EASE = {
    inOut: u => (u < 0.5 ? 4 * u ** 3 : 1 - (-2 * u + 2) ** 3 / 2), out: u => 1 - (1 - u) ** 3, in: u => u ** 3, linear: u => u,
    back: u => 1 + 2.2 * (u - 1) ** 3 + 1.2 * (u - 1) ** 2
};
const pause = ms => new Promise(r => setTimeout(r, ms));
const COLORS = ['#ffd27a', '#ff6a4d', '#7cc4ff', '#8dffb0', '#c79bff', '#ff8fc7'];
const SEAT_R = 3.95;

class Stage {
    constructor() {
        const canvas = this.canvas = document.createElement('canvas');
        canvas.id = 'stage3d';
        const r = this.renderer = new THREE.WebGLRenderer({ canvas, powerPreference: 'high-performance' });
        r.shadowMap.enabled = true;
        r.shadowMap.type = THREE.PCFSoftShadowMap;
        r.toneMapping = THREE.ACESFilmicToneMapping;
        r.toneMappingExposure = 0.98;
        document.body.prepend(canvas);

        this.scene = new THREE.Scene();
        this.scene.background = new THREE.Color('#07040a');
        this.scene.fog = new THREE.FogExp2('#1d1020', 0.022);
        this.camera = new THREE.PerspectiveCamera(40, 1, 0.1, 60);
        this.scene.add(this.camera);
        const near = new THREE.PointLight('#ffdcae', 2.6, 3.4, 1.4); // our own candle, for the cards in hand
        near.position.set(-0.3, 0.5, -0.9);
        this.camera.add(near);

        this.room = buildRoom(this.scene);
        this.environment();
        this.fx = new Effects(this.scene);
        this.tweens = new Set();
        this.cards = new Map();   // key -> Card, keys like hand:<id>, drawn:<id>, played:<id>:<n>, aside, removed:<n>
        this.wizards = new Map(); // kind -> Wizard
        this.seats = [];
        this.domes = new Map();
        this.deck = deckMesh();
        this.deck.g.position.set(-1.12, 0.005, 0.35);
        this.deck.g.rotation.z = 0.12;
        this.deck.set(0);
        this.scene.add(this.deck.g);
        this.mode = 'lobby';
        this.view = { push: 0, x: 0, y: 0, roll: 0 };
        this.pointer = { x: 0, y: 0, sx: 0, sy: 0 };
        this.shaking = 0;
        this.time = 0;

        this.composer = new EffectComposer(r, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 }));
        this.composer.addPass(new RenderPass(this.scene, this.camera));
        this.bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.2, 0.5, 1.2);
        this.composer.addPass(this.bloom);
        this.grade = new ShaderPass({
            uniforms: { tDiffuse: { value: null }, time: { value: 0 }, dim: { value: 0 }, grey: { value: 0 }, split: { value: 0 }, flash: { value: new THREE.Color(0) } },
            vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
            fragmentShader: `varying vec2 vUv; uniform sampler2D tDiffuse; uniform float time,dim,grey,split; uniform vec3 flash;
                void main(){ vec2 d=vUv-.5; float r=dot(d,d); vec2 o=d*r*(.012+split*.09);
                vec3 c=vec3(texture2D(tDiffuse,vUv+o).r,texture2D(tDiffuse,vUv).g,texture2D(tDiffuse,vUv-o).b);
                c=mix(vec3(dot(c,vec3(.3,.59,.11))),c,1.16); c=pow(max(c,0.)*1.12,vec3(1.17)); c*=1.-smoothstep(.12,.72,r)*(.75+dim*.2); c=mix(c,vec3(dot(c,vec3(.3,.59,.11)))*vec3(.8,.85,1.),grey); c+=flash*(1.-r);
                c+=(fract(sin(dot(vUv+fract(time),vec2(12.9898,78.233)))*43758.5453)-.5)*.012; gl_FragColor=vec4(max(c,0.),1.); }`
        });
        this.composer.addPass(this.grade);
        this.composer.addPass(new OutputPass());

        const q = new URLSearchParams(location.search).get('quality');
        this.fixedQuality = q !== null;
        this.quality = q === null ? (innerWidth < 700 ? 2 : 3) : Number(q);
        this.applyQuality();
        addEventListener('resize', () => this.resize());
        addEventListener('pointermove', e => { this.pointer.x = e.clientX / innerWidth * 2 - 1; this.pointer.y = e.clientY / innerHeight * 2 - 1; });

        loadCards(CARD_INFO).then(maps => Card.use(maps));
        this.screen('lobby-screen');
        this.last = performance.now();
        r.setAnimationLoop(now => this.frame(now));
    }

    // Warm reflections for metal and lacquer
    environment() {
        const s = new THREE.Scene(), box = (color, k, x, y, z, w) => {
            const m = new THREE.Mesh(new THREE.BoxGeometry(w, w, w), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k) }));
            m.position.set(x, y, z);
            s.add(m);
        };
        s.background = new THREE.Color('#1a0f16');
        box('#ffb060', 9, -4, 3, 3, 1.4); box('#ffb060', 9, 4, 3, 2, 1.2); box('#7da4ff', 5, 1, 3, -6, 2.4); box('#ff8040', 5, -6, 0, 1, 1.8); box('#ffe0b0', 6, 0, 6, 1, 1.5);
        const pm = new THREE.PMREMGenerator(this.renderer);
        this.scene.environment = pm.fromScene(s, 0.04).texture;
        this.scene.environmentIntensity = 0.32;
    }

    applyQuality() {
        const q = this.quality;
        FUR.layers = [8, 12, 18, 26][q];
        this.ratio = Math.min(devicePixelRatio || 1, [0.6, 0.85, 1.25, 1.75][q]);
        this.bloom.enabled = q > 0;
        this.renderer.shadowMap.autoUpdate = q > 0;
        this.scene.traverse(m => {
            if (!m.userData.fur) return;
            m.count = Math.min(FUR.layers, m.instanceMatrix.count);
            if (m.material.userData.shader) m.material.userData.shader.uniforms.uLayers.value = m.count;
        });
        this.resize();
    }

    measure(ms) { // drop a level when the machine cannot keep up
        if (this.fixedQuality || document.hidden) return;
        this.slow = (this.slow ?? 16) * 0.96 + Math.min(ms, 150) * 0.04;
        this.frames = (this.frames ?? 0) + 1;
        if (this.frames > 90 && this.slow > 26 && this.quality > 0) {
            this.quality--;
            this.frames = 0;
            this.slow = 16;
            this.applyQuality();
        }
    }

    resize() {
        const w = innerWidth, h = innerHeight, notes = document.getElementById('notes');
        this.side = document.body.dataset.screen === 'game-screen' && w >= 1180 && getComputedStyle(notes).display !== 'none' ? 296 : 0;
        this.renderer.setPixelRatio(this.ratio);
        this.renderer.setSize(w, h);
        this.composer.setPixelRatio(this.ratio);
        this.composer.setSize(w, h);
        const c = this.camera, aspect = (w - this.side) / h;
        c.aspect = w / h;
        // Everyone at the table has to fit, also on a phone
        const widest = Math.max(0.35, ...this.seats.map(s => Math.abs(s.angle))), game = this.mode === 'game';
        const eye = this.eye = game ? V(0, 2.7, 5.95) : V(0, 2.3, 6.9);
        if (aspect < 1.1) { eye.z += (1.1 - aspect) * 3; eye.y += (1.1 - aspect) * 1.4; }
        const half = Math.sin(widest) * SEAT_R + 0.95, depth = eye.z + Math.cos(widest) * SEAT_R;
        c.fov = clamp(Math.atan(half / depth / aspect) * 360 / Math.PI, game ? 40 : 38, 80);
        this.aim = game ? V(0, aspect < 1.1 ? -0.1 : 0.62, -1) : V(0, aspect < 1.1 ? -0.6 : 0.35, -1);
        if (this.side) c.setViewOffset(w, h, this.side / 2, 0, w, h); else c.clearViewOffset();
        c.updateProjectionMatrix();
        this.fx.sparks.m.uniforms.scale.value = this.fx.smoke.m.uniforms.scale.value = h * this.ratio / Math.tan(c.fov * Math.PI / 360) / 2;
        // Our hand, measured in the plane it is held in
        const D = 2.4, vh = 2 * D * Math.tan(c.fov * Math.PI / 360), vw = vh * aspect;
        const s = Math.min(vh * 0.37, vw * 0.45 / CARD_W);
        this.handSpace = { D, vh, vw, s };
        this.placed = false;
        this.pawsPlace();
        this.cards.forEach((card, key) => { if (card.slot?.camera) this.settle(card, this.slot(key, card.args)); });
    }

    // ---------- time ----------
    // Resolves when done; also when the tab sleeps, so the game never waits for a frame
    tween(ms, step, ease = 'inOut') {
        return new Promise(resolve => {
            const t = { age: 0, ms, step: u => step(EASE[ease](u)), done: () => { this.tweens.delete(t); clearTimeout(t.guard); resolve(); } };
            t.guard = setTimeout(() => { t.step(1); t.done(); }, ms + 2500);
            t.step(0);
            this.tweens.add(t);
        });
    }

    frame(now) {
        const ms = Math.max(0, now - this.last), dt = Math.min(0.05, ms / 1000);
        this.last = Math.max(now, this.last);
        this.measure(ms);
        this.time += dt;
        const t = this.time;
        for (const w of [...this.tweens]) {
            w.age += Math.min(ms, 100);
            try { w.step(Math.min(1, w.age / w.ms)); } catch (e) { console.error(e); w.age = w.ms; }
            if (w.age >= w.ms) w.done();
        }

        // Camera: breathing, a little parallax, push-ins and shakes
        const p = this.pointer, v = this.view, c = this.camera, k = this.shaking *= Math.exp(-dt * 5);
        p.sx += (p.x - p.sx) * dt * 2.5;
        p.sy += (p.y - p.sy) * dt * 2.5;
        const drift = this.mode === 'game' ? 1 : 2.6;
        c.position.set(this.eye.x + Math.sin(t * 0.23) * 0.09 * drift + p.sx * 0.28 + v.x, this.eye.y + Math.sin(t * 0.31) * 0.05 * drift - p.sy * 0.14 + v.y, this.eye.z - v.push);
        c.position.add(V(rand(-k, k), rand(-k, k), 0).multiplyScalar(0.16));
        c.lookAt(this.aim.x + p.sx * 0.12 + v.x * 0.5, this.aim.y + v.y * 0.4, this.aim.z);
        c.rotateZ(v.roll + rand(-k, k) * 0.012);
        c.updateMatrixWorld();

        this.room.tick(t, dt);
        this.fx.tick(t, dt);
        this.seats.forEach(s => { if (s.wizard) this.live(s, t, dt); });
        this.leaving?.forEach(w => w.tick(t, dt));
        this.hover(dt);
        this.overlay();
        const g = this.grade.uniforms;
        g.time.value = t % 10;
        g.split.value = k;
        g.flash.value.multiplyScalar(Math.exp(-dt * 6));
        g.grey.value += ((this.meOut ? 0.55 : 0) - g.grey.value) * dt * 2;
        this.composer.render(dt);
    }

    live(s, t, dt) {
        const w = s.wizard;
        // Look at whoever matters; glance elsewhere now and then
        if (t > (s.glance ?? 0)) {
            s.glance = t + rand(1.2, 4);
            const others = this.seats.filter(o => o !== s && !o.out);
            s.gazeAt = Math.random() < 0.28 && others.length ? others[Math.floor(rand(others.length))].id : null;
        }
        const id = s.gazeAt ?? this.focus;
        const at = id === s.id ? (this.mode === 'game' ? V(0, 0.6, 2) : this.camera.position) : this.seatPoint(id) ?? this.camera.position;
        w.lookAt(at);
        w.tick(t, dt);
        const dome = this.domes.get(s.id);
        if (dome) this.tickDome(dome, t, dt);
    }

    shake(power = 1) { this.shaking = Math.max(this.shaking, calm.matches ? 0 : power); }
    flash(color, power = 0.5) { this.grade.uniforms.flash.value.set(color).multiplyScalar(power); }
    push(amount, ms = 500, x = 0, y = 0) {
        const v = this.view, from = { ...v };
        return this.tween(ms, u => { v.push = lerp(from.push, amount, u); v.x = lerp(from.x, x, u); v.y = lerp(from.y, y, u); });
    }

    // ---------- seats ----------
    seatPoint(id, lift = 0) {
        const s = this.seats.find(o => o.id === id);
        if (!s) return id && id === this.meId ? this.camera.localToWorld(V(0, -0.35, -2)) : null;
        const p = s.wizard ? s.wizard.headPoint() : V(Math.sin(s.angle) * SEAT_R, 1.6, -Math.cos(s.angle) * SEAT_R);
        p.y += lift;
        return p;
    }

    arrange(list) { // [{ id, kind }], left to right; kind null is an empty chair
        const n = list.length, portrait = innerWidth < innerHeight;
        const step = this.mode === 'game' ? (portrait ? [0, 0, 0.5, 0.44, 0.38, 0.34][n] : [0, 0, 0.66, 0.6, 0.52, 0.47][n]) ?? 0 : portrait ? 0.3 : 0.4;
        const scale = this.mode === 'game' ? [0, 1.34, 1.28, 1.2, 1.12, 1.04][n] * (portrait ? [0, 1, 1, 0.94, 0.86, 0.8][n] : 1) : portrait ? 0.72 : 0.98;
        const key = JSON.stringify([list, step, scale]);
        if (key === this.arrangement) return;
        this.arrangement = key;
        const before = new Set(this.seats.filter(s => s.wizard).map(s => s.wizard)), used = new Set();
        this.seats = list.map(({ id, kind }, i) => {
            const angle = (i - (n - 1) / 2) * step, seat = { id, kind, angle, scale };
            if (kind) {
                if (!this.wizards.has(kind)) this.wizards.set(kind, new Wizard(kind));
                const w = seat.wizard = this.wizards.get(kind);
                used.add(w);
                w.root.position.set(Math.sin(angle) * SEAT_R, 0.1, -Math.cos(angle) * SEAT_R);
                w.root.rotation.y = -angle;
                w.root.scale.setScalar(scale);
                w.hop = false;
                w.base = 'calm';
                this.hatBack(seat);
                if (!before.has(w)) {
                    this.scene.add(w.root);
                    w.present = 0;
                    this.tween(900, u => { w.present = u; }, 'back');
                } else w.present = 1;
            }
            return seat;
        });
        before.forEach(w => { if (!used.has(w)) this.scene.remove(w.root); });
        this.domes.forEach(d => d.mesh.removeFromParent());
        this.domes.clear();
        this.resize();
    }

    hatBack(s) {
        const w = s.wizard;
        w.head.add(w.hat);
        w.hat.position.copy(w.hatHome);
        w.hat.rotation.set(0, 0, 0);
        w.hat.scale.setScalar(w.hatScale);
        s.out = false;
    }

    async knockOut(s, quick) {
        if (s.out) return;
        s.out = true;
        const w = s.wizard, at = w.headPoint();
        this.scene.attach(w.hat);
        const from = w.hat.position.clone(), turn = w.hat.quaternion.clone(), scale = w.hat.scale.x;
        const to = V(Math.sin(s.angle) * 2.95, 0.07, -Math.cos(s.angle) * 2.95), rest = Q(0.05, -s.angle + 0.3, 0.05);
        if (!quick) {
            w.feel('shock', 2);
            w.act('flinch', 0.7);
            await pause(480);
            this.fx.puff(at, '#7d6c92', 46, 0.7);
            this.fx.burst(at, '#c79bff', 60, 3);
        }
        this.tween(quick ? 1 : 420, u => { w.present = 1 - u; }, 'in');
        await this.tween(quick ? 1 : 1150, u => {
            const fall = Math.min(1, u / 0.62), bounce = u > 0.62 ? Math.abs(Math.sin((u - 0.62) / 0.38 * Math.PI * 2)) * (1 - u) * 0.8 : 0;
            w.hat.position.lerpVectors(from, to, EASE.out(fall));
            w.hat.position.y = lerp(from.y + Math.sin(fall * Math.PI) * 0.7, to.y, fall ** 2.2) + bounce;
            w.hat.quaternion.slerpQuaternions(turn, rest, fall).multiply(Q(Math.sin(u * 13) * 0.5 * (1 - u), 0, Math.sin(u * 11) * 0.7 * (1 - u)));
            w.hat.scale.setScalar(scale);
        }, 'linear');
        if (!quick) this.fx.ring(to.clone().setY(0.03), '#8a7a98', 0.7);
    }

    revive(s) {
        if (!s.out) return;
        const w = s.wizard;
        this.fx.puff(V(Math.sin(s.angle) * 2.95, 0.3, -Math.cos(s.angle) * 2.95), '#6d5f80', 16, 0.3);
        this.hatBack(s);
        this.tween(700, u => { w.present = u; }, 'back');
    }

    tickDome(d, t, dt) {
        const u = d.mesh.material.uniforms;
        u.time.value = t;
        u.power.value += ((d.on ? 1 : 0) - u.power.value) * dt * 5;
        d.mesh.visible = u.power.value > 0.01;
    }

    ward(id, on) {
        let d = this.domes.get(id);
        const s = this.seats.find(o => o.id === id);
        if (!d && on && s) {
            d = { mesh: this.fx.dome() };
            d.mesh.scale.set(1.02, 1.55, 1).multiplyScalar(s.scale);
            d.mesh.position.set(Math.sin(s.angle) * (SEAT_R - 0.1), 0.75 * s.scale, -Math.cos(s.angle) * (SEAT_R - 0.1));
            d.mesh.renderOrder = 4;
            this.scene.add(d.mesh);
            this.domes.set(id, d);
        }
        if (d) d.on = on;
    }

    // ---------- cards ----------
    // Where a card belongs: { parent, p, q, s }
    slot(key, { index = 0, count = 1 } = {}) {
        // Cards on the table lean back a little; the lower edge rests on the wood and each next card on the one before
        const lying = (x, z, s, yaw, tilt = 0.16) => ({ p: V(x, Math.sin(tilt) * s / 2 + 0.014 + index * 0.014, z), q: Q(-Math.PI / 2 + tilt, yaw, 0, 'YXZ'), s });
        const [what, id] = key.split(':'), mine = id === this.meId, seat = this.seats.find(s => s.id === id);
        if (what === 'aside') return { p: V(1.02, 0.02, 0.32), q: Q(Math.PI / 2, 0, 0.1), s: 0.72 };
        if (what === 'removed') return lying(1.54 + index * 0.5, 0.34 + index * 0.05, 0.66, -0.08 - index * 0.06);
        if (what === 'played') {
            if (mine) return lying(1.02 + index * Math.min(0.34, 0.8 / count), 1.2, 0.58, 0);
            // A row in front of its owner, no wider than their part of the table
            const a = seat.angle, R = 1.78, s = 0.64, yaw = -a * 0.7;
            const room = Math.min(1.5, 0.92 * R * (this.seats.length > 1 ? Math.abs(this.seats[1].angle - this.seats[0].angle) : 1));
            const gap = Math.min(s * CARD_W + 0.03, (room - s * CARD_W) / Math.max(1, count - 1)), x = (index - (count - 1) / 2) * gap;
            return lying(Math.sin(a) * R + Math.cos(yaw) * x, -Math.cos(a) * R - Math.sin(yaw) * x, s, yaw, 0.22);
        }
        const second = what === 'drawn';
        if (mine) {
            const { D, vh, s } = this.handSpace, side = count === 1 ? 0 : second ? 1 : -1;
            return { camera: true, parent: this.camera, p: V(side * s * 0.37, -vh / 2 + s * 0.53, -D + (second ? 0.02 : 0)), q: Q(-0.06, 0, -side * 0.07), s };
        }
        if (index === 'show') { // showdown: turned to face everybody
            const a = seat.angle;
            return { p: V(Math.sin(a) * 2.95, 0.52, -Math.cos(a) * 2.95), q: Q(-0.25, -a * 0.4, 0, 'YXZ'), s: 0.85 };
        }
        const side = count === 1 ? 0 : second ? 1 : -1;
        return { parent: seat.wizard.hold, p: V(side * 0.17, 0.05, side * 0.02), q: Q(0.12, Math.PI, side * 0.16), s: 0.5 };
    }

    settle(card, slot) {
        card.slot = slot;
        (slot.parent ?? this.scene).add(card.g);
        card.g.position.copy(slot.p);
        card.g.quaternion.copy(slot.q);
        card.g.scale.setScalar(slot.s);
    }

    async fly(card, slot, ms = 520, { arc = 0.5, spin = 0, ease = 'inOut', delay = 0 } = {}) {
        const flight = card.flight = {};
        if (delay) { card.g.visible = false; await pause(delay); }
        if (card.gone || card.flight !== flight) return;
        card.g.visible = true;
        this.scene.attach(card.g);
        const p0 = card.g.position.clone(), q0 = card.g.quaternion.clone(), s0 = card.g.scale.x, p1 = V(0, 0, 0), q1 = new THREE.Quaternion(), axis = V(0, 1, 0);
        card.slot = slot;
        await this.tween(ms, u => {
            if (card.gone || card.flight !== flight) return;
            const parent = slot.parent;
            p1.copy(slot.p);
            q1.copy(slot.q);
            let s1 = slot.s;
            if (parent) {
                parent.updateWorldMatrix(true, false);
                p1.applyMatrix4(parent.matrixWorld);
                q1.premultiply(parent.getWorldQuaternion(new THREE.Quaternion()));
                s1 *= parent.getWorldScale(V(0, 0, 0)).x;
            }
            card.g.position.lerpVectors(p0, p1, u);
            card.g.position.y += Math.sin(u * Math.PI) * arc;
            card.g.quaternion.slerpQuaternions(q0, q1, u);
            if (spin) card.g.quaternion.multiply(Q(0, spin * Math.PI * 2 * u, 0));
            card.g.scale.setScalar(lerp(s0, s1, u));
        }, ease);
        if (!card.gone && card.flight === flight) { this.settle(card, slot); card.flight = null; }
    }

    fromDeck() {
        const card = new Card();
        card.g.position.copy(this.deck.g.position).setY(this.deck.height + 0.03);
        card.g.quaternion.copy(Q(Math.PI / 2, 0, 0.12));
        card.g.scale.setScalar(0.72);
        this.scene.add(card.g);
        return card;
    }

    drop(key) {
        this.cards.get(key)?.remove();
        this.cards.delete(key);
    }

    rename(from, to) {
        const card = this.cards.get(from);
        if (!card) return null;
        if (this.cards.get(to)) this.drop(to);
        this.cards.delete(from);
        this.cards.set(to, card);
        return card;
    }

    async burnUp(card, ms = 900) {
        const at = card.g.getWorldPosition(V(0, 0, 0));
        for (let i = 0; i < 90; i++) this.fx.sparks.add({ p: at.clone().add(V(rand(-0.4, 0.4) * card.g.scale.x, rand(-0.5, 0.5) * card.g.scale.x, 0.02)), v: V(rand(-0.4, 0.4), rand(0.3, 1.8), rand(0, 0.4)), delay: rand(0.7), life: rand(0.5, 1.3), size: rand(0.03, 0.1), color: Math.random() < 0.5 ? '#ff7a2a' : '#ffc45a' });
        await this.tween(ms, u => { card.burn.value = Math.max(0.001, u); }, 'linear');
    }

    // The place in front of the camera where a spell is shown
    spotlight(dx = 0, k = 1) {
        const D = 4, { vh, vw } = this.handSpace, f = D / 2.4;
        const s = Math.min(vh * f * 0.5, vw * f * 0.62 / CARD_W) * k;
        return { p: this.camera.localToWorld(V(dx, vh * f * 0.17, -D)), q: this.camera.quaternion.clone(), s };
    }

    // ---------- the table as it is now ----------
    screen(id) {
        this.mode = id === 'game-screen' ? 'game' : id === 'waiting-screen' ? 'waiting' : 'lobby';
        if (this.mode !== 'game') {
            [...this.cards.keys()].forEach(k => this.drop(k));
            this.deck.set(0);
            this.paws?.forEach(p => p.removeFromParent());
            this.paws = null;
            this.meId = null;
            this.meOut = false;
            this.round = null;
            this.room.glow.target = 0.12;
        }
        if (this.mode === 'lobby') {
            this.focus = null;
            this.arrange(['toad', 'cat', 'owl', 'fox', 'bat', 'hedgehog'].map(kind => ({ id: kind, kind })));
        }
        this.resize();
    }

    waiting(state, cast) {
        this.focus = null;
        const list = state.players.map(p => ({ id: p.id, kind: cast.get(p.id) }));
        while (list.length < 6) list.push({ id: `empty${list.length}`, kind: null });
        this.arrange(list);
    }

    pawsPlace() {
        const { D, vh, s } = this.handSpace;
        this.paws?.forEach((p, i) => {
            const side = i ? 1 : -1;
            p.scale.setScalar(s * 0.7);
            p.position.set(side * s * (this.wide ? 0.86 : 0.47), -vh / 2 + s * 0.2, -D + 0.05);
        });
    }

    sync(state, cast, meId, { targets = [], canPlay = false } = {}) {
        const n = state.players.length, playing = state.phase === 'playing', current = state.players[state.currentPlayerIndex];
        const others = Array.from({ length: n - 1 }, (_, i) => state.players[(state.myIndex + 1 + i) % n]), mine = state.players[state.myIndex];
        if (this.meId !== meId || !this.paws) {
            this.meId = meId;
            this.paws?.forEach(p => p.removeFromParent());
            this.paws = ownPaws(cast.get(meId));
            this.paws.forEach(p => this.camera.add(p));
            this.pawsPlace();
        }
        this.arrange(others.map(p => ({ id: p.id, kind: cast.get(p.id) })));
        const fresh = playing && this.round !== String(state.roundNumber);
        if (playing) this.round = String(state.roundNumber);
        if (fresh) [...this.cards.keys()].forEach(k => this.drop(k));

        // Every card on the table, and where it goes
        const want = new Map(), add = (key, value, args = {}) => want.set(key, { value, args });
        add('aside', null);
        state.removedFaceUp.forEach((c, i) => add(`removed:x:${i}`, c.value, { index: i }));
        const choosing = playing && !state.waitingFor;
        for (const p of state.players) {
            const isMe = p === mine;
            p.playedCards.forEach((c, i) => add(`played:${p.id}:${i}`, c.value, { index: i, count: p.playedCards.length }));
            if (p.eliminated) continue;
            const two = isMe ? Boolean(state.drawnCard) : choosing && p === current, count = two ? 2 : 1;
            if (isMe) {
                if (state.myHand) add(`hand:${p.id}`, state.myHand.value, { count });
                if (state.drawnCard) add(`drawn:${p.id}`, state.drawnCard.value, { count });
            } else if (p.hasCard) {
                add(`hand:${p.id}`, p.hand?.value ?? null, { count, index: p.hand ? 'show' : 0 });
                if (two) add(`drawn:${p.id}`, null, { count });
            }
        }
        [...this.cards.keys()].forEach(k => { if (!want.has(k)) this.drop(k); });
        this.deck.set(state.deckSize);
        let deal = 0;
        want.forEach(({ value, args }, key) => {
            let card = this.cards.get(key);
            const spot = JSON.stringify([key, args]);
            if (card?.spot === spot && card.value === value) return;
            const isNew = !card;
            if (isNew) this.cards.set(key, card = this.fromDeck());
            card.args = args;
            if (value !== null || !isNew) card.setValue(value);
            if (card.spot === spot) return;
            card.spot = spot;
            const slot = this.slot(key, args);
            if (calm.matches) { this.settle(card, slot); return; }
            const own = key.endsWith(`:${meId}`) && slot.camera;
            this.fly(card, slot, isNew ? 640 : 380, { arc: isNew ? 0.7 : 0.08, delay: isNew ? deal++ * (fresh ? 130 : 0) : 0, spin: isNew && own ? 1 : 0 });
            if (isNew && fresh) setTimeout(() => sound.play('card'), deal * 130);
        });
        this.canPlay = canPlay;
        this.wide = Boolean(state.drawnCard);
        this.pawsPlace();
        this.meOut = mine.eliminated;
        this.paws.forEach(p => { p.visible = !mine.eliminated; });

        // Faces
        this.focus = playing ? current.id : state.roundWinnerId;
        for (const p of others) {
            const s = this.seats.find(o => o.id === p.id), w = s.wizard;
            if (p.eliminated) this.knockOut(s, fresh); else this.revive(s);
            this.ward(p.id, p.protected && !p.eliminated);
            const won = !playing && p.id === state.roundWinnerId;
            w.hop = won;
            w.base = won ? 'happy' : !playing ? 'sad' : targets.includes(p) ? 'worry' : p === current ? 'think' : p.protected ? 'smug' : 'calm';
        }
        document.body.classList.toggle('me-warded', mine.protected && !mine.eliminated);
        this.room.glow.target = state.waitingFor ? 0.35 : playing && current.id === meId ? 0.16 : 0;
    }

    hover(dt) {
        const over = this.canPlay ? [...document.querySelectorAll('#my-hand .hand-card')].findIndex(b => b.matches(':hover, :focus-visible')) : -1;
        ['hand', 'drawn'].forEach((what, i) => {
            const card = this.cards.get(`${what}:${this.meId}`);
            if (!card || card.flight || !card.slot?.camera) return;
            const on = over === i, slot = card.slot, k = 1 - Math.exp(-dt * 13), { s } = this.handSpace;
            card.lift = (card.lift ?? 0) + ((on ? 1 : 0) - (card.lift ?? 0)) * k;
            const l = card.lift, idle = Math.sin(this.time * 1.4 + i * 2) * 0.004;
            card.g.position.set(slot.p.x * (1 + l * 0.12), slot.p.y + l * s * 0.24 + idle, slot.p.z + l * 0.22);
            const r = on ? this.pointer : { x: 0, y: 0 };
            card.g.quaternion.copy(slot.q).slerp(Q(0, 0, 0), l).multiply(Q(-r.y * 0.25 * l, (r.x - (i ? 0.1 : -0.1)) * 0.9 * l, 0));
            card.g.scale.setScalar(slot.s * (1 + l * 0.1));
            card.glow = 0.3 + (this.canPlay ? 0.06 + 0.05 * Math.sin(this.time * 3) : 0) + l * 0.12;
        });
    }

    // Names, buttons and speech live in HTML; keep them on top of what they belong to
    project(v) {
        const p = v.clone().project(this.camera);
        return { x: (p.x + 1) / 2 * innerWidth, y: (1 - p.y) / 2 * innerHeight };
    }

    overlay() {
        const moving = this.mode === 'game' ? '#opponents .seat' : this.mode === 'waiting' ? '#players-list .guest' : null;
        if (moving) document.querySelectorAll(moving).forEach((el, i) => {
            const s = this.seats[i];
            if (!s) return;
            const a = s.angle, at = r => V(Math.sin(a) * r, 0, -Math.cos(a) * r);
            const plate = this.project(at(3.3).setY(0.02)), top = this.project(at(SEAT_R).setY(2.05 * s.scale)), edge = this.project(at(SEAT_R).add(V(Math.cos(a) * 0.68 * s.scale, 1, Math.sin(a) * 0.68 * s.scale))), mid = this.project(at(SEAT_R).setY(1));
            const w = Math.abs(edge.x - mid.x) * 2;
            el.style.transform = `translate(${plate.x.toFixed(1)}px, ${top.y.toFixed(1)}px) translateX(-50%)`;
            el.classList.toggle('low', innerWidth < 700 && this.seats.length > 3 && i % 2 === 1);
            el.style.setProperty('--box-w', `${w.toFixed(0)}px`);
            el.style.setProperty('--box-h', `${Math.max(20, plate.y - top.y).toFixed(0)}px`);
        });
        if (this.mode !== 'game') return;
        document.querySelectorAll('#my-hand .hand-card').forEach((el, i, all) => {
            const slot = this.slot(`${i ? 'drawn' : 'hand'}:${this.meId}`, { count: all.length });
            const c = this.project(this.camera.localToWorld(slot.p.clone())), e = this.project(this.camera.localToWorld(slot.p.clone().add(V(slot.s * CARD_W / 2, slot.s / 2, 0))));
            const w = (e.x - c.x) * 2, h = (c.y - e.y) * 2;
            Object.assign(el.style, { left: `${c.x - w / 2}px`, top: `${c.y - h / 2}px`, width: `${w}px`, height: `${h}px` });
        });
    }

    talk(id, seconds = 1.5) {
        const s = this.seats.find(o => o.id === id);
        if (s?.wizard) s.wizard.talk = this.time + seconds;
    }
    feel(id, mood, seconds) { this.seats.find(o => o.id === id)?.wizard?.feel(mood, seconds); }
    act(id, move, seconds) { this.seats.find(o => o.id === id)?.wizard?.act(move, seconds); }

    // ---------- what just happened ----------
    async castCard(card, value, by, playedKey, count) {
        const color = CARD_INFO[value].glow, glow = this.room.glow;
        glow.color.set(color);
        glow.target = 1;
        this.act(by, 'cast', 1.3);
        sound.play('card');
        this.push(0.7, 900);
        card.setValue(value);
        await this.fly(card, this.spotlight(), 560, { arc: 0.5, spin: by === this.meId ? 1 : 0, ease: 'out' });
        const at = card.g.position.clone(), behind = at.clone().add(V(0, 0, -0.5));
        sound.play('cast', value);
        card.glow = 0.5;
        this.shake(0.7);
        this.flash(color, 0.07);
        this.fx.ring(behind, color, 2.6, false, this.camera);
        this.fx.ring(V(0, 0.03, 0.1), color, 3);
        this.fx.burst(behind, [color, '#fff6e0'], 200, 5);
        this.signature(value, by, behind, color);
        const base = card.g.quaternion.clone();
        await this.tween(value === 10 ? 1300 : 900, u => { card.g.quaternion.copy(base).multiply(Q(Math.sin(u * 5) * 0.05, Math.sin(u * 6.3) * 0.22, 0)); }, 'linear');
        this.push(0, 700);
        glow.target = 0.4;
        card.glow = 0.3;
        if (value === 10) return this.burnUp(card, 800);
        const [, index] = playedKey, args = { index, count };
        card.args = args;
        card.spot = JSON.stringify([`played:${by}:${index}`, args]);
        await this.fly(card, this.slot(`played:${by}:${index}`, args), 380, { arc: 0.15, ease: 'in' });
        sound.play('card');
        this.fx.ring(card.g.position.clone().setY(0.03), color, 0.7);
    }

    // Each spell has its own look the moment it is cast
    signature(value, by, at, color) {
        const { fx, camera } = this, helix = (n, colors, turns, radius, seconds) => {
            for (let i = 0; i < n; i++) {
                const a0 = i / n * Math.PI * 2 * turns, r = radius * rand(0.7, 1.2);
                fx.sparks.add({ p: at.clone(), delay: i / n * 0.5, life: seconds * rand(0.7, 1.2), size: rand(0.06, 0.18), color: colors[i % colors.length], path: (p, u) => p.p.set(at.x + Math.cos(a0 + u * 5) * r * (0.5 + u), at.y - 1.2 + u * 2.8, at.z + Math.sin(a0 + u * 5) * r * (0.5 + u)) });
            }
        };
        switch (value) {
            case 0: helix(420, COLORS, 5, 1.1, 1.3); break;
            case 1: fx.eye(at.clone().add(V(0, 1.05, -0.4)), 1.1, 1.5, camera, '#c79bff'); break;
            case 2: fx.eye(V(-1.12, 1.2, 0.2), 0.95, 1.7, camera); break;
            case 3: for (const s of [-1, 1]) fx.lightning(at.clone().add(V(s * 2.6, 1.4, -0.3)), at.clone().add(V(s * 0.6, 0, 0)), s > 0 ? '#ff6a4d' : '#5fa8ff', 0.8); sound.play('bolt'); break;
            case 4: helix(260, ['#8dffb0', '#eafff0'], 3, 1.3, 1.2); break;
            case 5: for (let i = 0; i < 5; i++) fx.stream(at.clone().add(V((i - 2) * 0.35, 3, -1)), at.clone().add(V((i - 2) * 0.22, -0.5, 0)), '#ff8fc7', { n: 40, bend: 0, seconds: 0.4 }); break;
            case 6: fx.clock(at.clone().add(V(0, 0, -0.3)), 1.75, 1.6, camera); break;
            case 7: helix(520, ['#ff9d4a', '#ff6a4d', '#c79bff', '#ffd27a'], 7, 1.5, 1.3); this.view.roll = 0; this.tween(1300, u => { this.view.roll = Math.sin(u * Math.PI) * 0.09; }); break;
            case 8: for (const s of [-1, 1]) fx.stream(at.clone().add(V(s * 1.8, -0.6, 0)), at.clone().add(V(-s * 1.8, -0.6, 0)), s > 0 ? '#79f0e0' : '#ffb27a', { n: 160, bend: 1.8 * s, seconds: 0.5 }); break;
            case 9: fx.puff(at, '#2a1c3a', 50, 1.1); fx.burst(at, '#c79bff', 80, 2.4, { gravity: -1 }); break;
            case 10:
                this.shake(1.6);
                this.flash('#ff7a2a', 0.5);
                sound.play('bolt');
                for (let i = 0; i < 4; i++) setTimeout(() => { fx.burst(at.clone().add(V(rand(-0.6, 0.6), rand(-0.6, 0.6), 0)), ['#ff5a1e', '#ffb03c', '#fff0c0'], 200, 6.5); fx.ring(at, '#ff6a2a', 4, false, camera); }, i * 170);
                break;
        }
    }

    // Takes the played card out of its owner's hand
    takePlayed(id, value) {
        const index = [...this.cards.keys()].filter(k => k.startsWith(`played:${id}:`)).length, key = `played:${id}:${index}`;
        const hand = this.cards.get(`hand:${id}`), fromHand = id === this.meId ? hand?.value === value : !this.cards.has(`drawn:${id}`);
        const card = this.rename(fromHand ? `hand:${id}` : `drawn:${id}`, key) ?? this.fromDeck();
        this.cards.set(key, card);
        if (fromHand && this.cards.has(`drawn:${id}`)) this.rename(`drawn:${id}`, `hand:${id}`);
        return [card, [key, index], index + 1];
    }

    async before(e) {
        // While a spell is in the air, labels step aside
        document.body.classList.toggle('casting', ['play', 'guess', 'duel', 'forced', 'shuffle'].includes(e.type));
        try { await this.perform(e); } finally { document.body.classList.remove('casting'); }
    }

    async perform(e) {
        const { fx } = this, color = '#c79bff';
        const head = (id, lift) => this.seatPoint(id, lift) ?? V(0, 1, 2);
        const hand = id => this.cards.get(`hand:${id}`);
        switch (e.type) {
            case 'play': {
                this.focus = e.by;
                const [card, key, count] = this.takePlayed(e.by, e.value);
                await this.castCard(card, e.value, e.by, key, count);
                break;
            }
            case 'guess': {
                sound.play('guess');
                this.focus = e.target;
                this.feel(e.target, 'worry', 3);
                this.act(e.by, 'cast', 1);
                const from = head(e.by, -0.3), to = head(e.target);
                fx.stream(from, to, color, { n: 320, bend: 0.9, spread: 0.1 });
                const seat = this.seats.find(s => s.id === e.target), card = new Card(), k = seat ? seat.scale : 1;
                card.setValue(e.value);
                card.g.position.copy(to).add(V(0, 0.2, 0.5));
                card.g.scale.setScalar(0.01);
                this.scene.add(card.g);
                if (seat) this.push(1, 700, Math.sin(seat.angle) * 0.9, -0.1);
                await pause(420);
                const show = seat ? { p: V(Math.sin(seat.angle) * 3.25, 1.55 * k, -Math.cos(seat.angle) * 3.25).add(V(seat.angle > 0 ? -0.95 : 0.95, 0.25, 0.3)), q: this.camera.quaternion.clone(), s: 1.05 } : this.spotlight(0, 0.7);
                await this.fly(card, show, 480, { arc: 0.3, spin: 1, ease: 'out' });
                await pause(420);
                if (e.hit) {
                    sound.play('bolt');
                    this.shake(1.2);
                    this.flash('#ff6a4d', 0.3);
                    this.feel(e.target, 'shock', 2.5);
                    this.act(e.target, 'flinch', 0.8);
                    this.feel(e.by, 'happy', 2.4);
                    say(e.by, 'right', 0.8);
                    fx.ring(card.g.position, '#ff8a5a', 2, false, this.camera);
                    fx.burst(card.g.position, ['#ff6a4d', '#ffd27a', color], 260, 5);
                    await this.burnUp(card, 620);
                } else {
                    sound.play('wrong');
                    this.feel(e.target, 'smug', 2.2);
                    this.feel(e.by, 'sad', 2);
                    say(e.by, 'wrong', 0.5);
                    const p = card.g.position.clone(), q = card.g.quaternion.clone();
                    await this.tween(620, u => { card.g.position.set(p.x, p.y - u * 1.6, p.z + u * 0.4); card.g.quaternion.copy(q).multiply(Q(-u * 1.5, u * 0.8, u * 0.9)); card.g.scale.setScalar(1.05 * (1 - u * 0.75)); }, 'in');
                    fx.puff(card.g.position.clone(), '#5d5470', 12, 0.2);
                }
                card.remove();
                this.push(0, 600);
                break;
            }
            case 'duel': {
                say(e.by, 'duel', 0.6);
                sound.play('swap');
                const sides = [e.by, e.target].map((id, i) => {
                    let card = hand(id);
                    if (!card) this.cards.set(`hand:${id}`, card = this.fromDeck());
                    card.setValue(e.values[i]);
                    card.spot = null;
                    const x = Math.min(1.35, this.handSpace.vw * 0.42) * (i ? 1 : -1), slot = this.spotlight(x, Math.min(0.82, this.handSpace.vw * 0.55));
                    slot.q.multiply(Q(0, -Math.sign(x) * 0.32, 0));
                    return { card, slot, id };
                });
                this.act(e.by, 'cast', 1.2);
                this.act(e.target, 'cast', 1.2);
                this.room.glow.color.set('#7cc4ff');
                this.room.glow.target = 1;
                this.push(0.5, 700);
                await Promise.all(sides.map(({ card, slot }) => this.fly(card, slot, 640, { arc: 0.5, spin: 1, ease: 'out' })));
                await pause(260);
                const [a, b] = sides.map(s => s.card.g.position.clone());
                sound.play('bolt');
                fx.lightning(a, b, '#5fa8ff', 0.6, 0.3);
                fx.lightning(b, a, '#ff6a4d', 0.6, 0.3);
                this.shake(1.5);
                this.flash('#a9c8ff', 0.12);
                fx.burst(a.clone().lerp(b, 0.5), ['#7cc4ff', '#ff8a6a', '#fff'], 180, 5);
                await pause(1100); // time to read the losing card
                if (e.loser) {
                    const loser = sides.find(s => s.id === e.loser), winner = sides.find(s => s.id !== e.loser);
                    this.feel(winner.id, 'happy', 2.5);
                    this.feel(loser.id, 'shock', 2.5);
                    sound.play('out');
                    const win = winner.card.g.scale.x;
                    this.tween(500, u => { winner.card.g.scale.setScalar(win * (1 + 0.12 * Math.sin(u * Math.PI))); });
                    await this.burnUp(loser.card, 900);
                    this.drop(`hand:${loser.id}`);
                } else await pause(400);
                this.room.glow.target = 0.2;
                this.push(0, 600);
                break;
            }
            case 'trade':
            case 'steal': {
                const a = hand(e.by), b = hand(e.target), steal = e.type === 'steal';
                if (!a || !b) break;
                sound.play('swap');
                this.focus = e.target;
                this.feel(e.target, steal ? 'angry' : 'worry', 2.4);
                this.feel(e.by, steal ? 'smug' : 'calm', 2);
                this.act(e.by, 'cast', 1.1);
                say(e.target, 'hit', 0.7);
                if (steal) fx.puff(head(e.target), '#241634', 40, 0.6);
                const c = steal ? color : '#79f0e0';
                fx.stream(head(e.by, -0.5), head(e.target, -0.5), c, { bend: 1.3 });
                fx.stream(head(e.target, -0.5), head(e.by, -0.5), '#ffb27a', { bend: 0.3 });
                const trail = card => { let left = 1; fx.live.add((t, dt) => { left -= dt; fx.sparks.add({ p: card.g.getWorldPosition(V(0, 0, 0)), v: V(rand(-0.3, 0.3), rand(-0.3, 0.3), 0), life: 0.6, size: 0.14, color: c }); return left > 0; }); };
                [a, b].forEach(card => { if (card.slot?.parent === this.camera) card.setValue(card.value); trail(card); card.spot = null; });
                if (e.by === this.meId) b.setValue(null);
                await Promise.all([
                    this.fly(a, this.slot(`hand:${e.target}`), 950, { arc: 1.1, spin: 1 }), this.fly(b, this.slot(`hand:${e.by}`), 950, { arc: 0.35, spin: -1 })]);
                this.cards.set(`hand:${e.target}`, a);
                this.cards.set(`hand:${e.by}`, b);
                break;
            }
            case 'forced': {
                const card = hand(e.target);
                this.focus = e.target;
                this.feel(e.target, 'shock', 2.6);
                this.act(e.by, 'cast', 1.2);
                say(e.target, 'hit', 0.8);
                fx.stream(head(e.by, -0.2), head(e.target, -0.5), '#ff8fc7', { bend: 1.2 });
                if (card) {
                    this.scene.attach(card.g);
                    fx.strings(card.g, 1.7);
                    const p = card.g.position.clone();
                    card.flight = {};
                    await this.tween(700, u => { card.g.position.set(p.x + Math.sin(u * 22) * 0.05, p.y + u * 0.9, p.z + u * 0.3); card.g.rotateZ(Math.sin(u * 19) * 0.02); });
                }
                const [played, key, count] = this.takePlayed(e.target, e.value);
                await this.castCard(played, e.value, e.target, key, count);
                break;
            }
            case 'shuffle': {
                sound.play('swirl');
                const eye = V(0, 1.5, 0.1), cards = e.seats.map(hand).filter(Boolean), all = [...cards];
                for (let i = 0; i < 12; i++) all.push(this.fromDeck()); // the deck joins in
                this.deck.g.visible = false;
                this.room.glow.color.set('#ff9d4a');
                this.room.glow.target = 1;
                e.seats.forEach(id => { this.feel(id, 'shock', 2.4); this.act(id, 'flinch', 1); });
                this.push(-0.5, 900);
                const start = all.map(c => { this.scene.attach(c.g); c.flight = {}; c.slot = null; return { c, p: c.g.position.clone(), a: rand(6.3), h: rand(-1.1, 1.1), s: c.g.scale.x, w: rand(0.8, 1.3) }; });
                let puff = 0;
                await this.tween(2100, u => {
                    const pull = EASE.out(Math.min(1, u * 2.4)), end = clamp((u - 0.78) / 0.22, 0, 1);
                    start.forEach(({ c, p, a, h, s, w }) => {
                        const ang = a + u * 21 * w, r = (0.75 + 0.45 * (h + 1.1)) * (1 - end);
                        const to = V(Math.cos(ang) * r, eye.y + h * (1 - end), eye.z + Math.sin(ang) * r).lerp(this.deck.g.position, end);
                        c.g.position.lerpVectors(p, to, pull);
                        c.g.rotation.set(ang * 0.7, ang, ang * 0.4);
                        c.g.scale.setScalar(lerp(s, 0.6, pull));
                    });
                    if (this.time > puff) { puff = this.time + 0.02; for (let i = 0; i < 5; i++) { const a = rand(6.3), h = rand(-1.3, 1.4), r = 0.7 + 0.4 * (h + 1.3); fx.sparks.add({ p: V(Math.cos(a) * r, eye.y + h, eye.z + Math.sin(a) * r), v: V(-Math.sin(a) * 4, 0.6, Math.cos(a) * 4), life: 0.6, size: rand(0.06, 0.18), color: COLORS[i] }); } }
                    this.view.roll = Math.sin(u * Math.PI) * 0.12;
                }, 'linear');
                this.shake(1);
                this.flash('#ffb060', 0.25);
                fx.burst(this.deck.g.position, ['#ff9d4a', '#ffd27a'], 160, 4);
                e.seats.forEach(id => this.drop(`hand:${id}`));
                all.slice(cards.length).forEach(c => c.remove());
                this.deck.g.visible = true;
                this.room.glow.target = 0.2;
                this.push(0, 600);
                break;
            }
            case 'reversal': {
                const a = hand(e.by), b = this.cards.get('aside');
                if (!a || !b) break;
                fx.clock(V(1.02, 1, 0.3), 0.9, 1.3, this.camera);
                sound.play('swap');
                a.spot = b.spot = null;
                await Promise.all([this.fly(a, this.slot('aside'), 800, { arc: 0.9 }), this.fly(b, this.slot(`hand:${e.by}`), 800, { arc: 0.4 })]);
                this.cards.set('aside', a);
                this.cards.set(`hand:${e.by}`, b);
                break;
            }
            case 'peek': {
                const card = this.fromDeck(), home = { p: card.g.position.clone(), q: card.g.quaternion.clone(), s: 0.72 };
                const seat = this.seats.find(s => s.id === e.by), to = seat ? { p: V(Math.sin(seat.angle) * 2.5, 1.1, -Math.cos(seat.angle) * 2.5), q: Q(0.2, Math.PI - seat.angle, 0), s: 0.6 } : { p: V(-0.7, 0.8, 1.2), q: Q(0.2, Math.PI, 0), s: 0.7 };
                if (seat) { this.feel(e.by, 'think', 1.6); await this.fly(card, to, 480, { arc: 0.4 }); await pause(260); }
                if (e.moved) {
                    home.p.setY(0.02);
                    await this.fly(card, { p: home.p.clone().add(V(-0.9, 0, 0)), q: home.q, s: 0.72 }, 320, { arc: 0.3 });
                    await this.fly(card, home, 260, { arc: 0 });
                    sound.play('card');
                } else await this.fly(card, home, 360, { arc: 0.3 });
                card.remove();
                break;
            }
            case 'refuse':
                this.feel(e.by, 'smug', 2);
                this.fx.ring(head(e.by), '#8dffb0', 1.6, false, this.camera);
                sound.play('ward');
                await pause(500);
                break;
        }
    }

    // Small things that go with the new state; nothing waits for these
    after(events, state, fallen) {
        for (const e of events) if (e.type === 'ward') {
            sound.play('ward');
            say(e.by, 'ward', 0.6);
            this.feel(e.by, 'smug', 2);
            const at = this.seatPoint(e.by) ?? V(0, 0.5, 2.5);
            this.fx.burst(at, ['#8dffb0', '#eafff0'], 120, 3);
            this.fx.ring(at, '#8dffb0', 2, false, this.camera);
        }
        for (const id of fallen) {
            this.shake(0.6);
            this.seats.forEach(s => { if (s.id !== id && !s.out && Math.random() < 0.6) s.wizard.feel(Math.random() < 0.5 ? 'happy' : 'shock', 1.8); });
        }
    }

    celebrate(id) {
        const at = this.seatPoint(id) ?? V(0, 1, 1);
        this.flash('#ffd27a', 0.25);
        for (let i = 0; i < 7; i++) setTimeout(() => {
            const p = i ? V(rand(-3.4, 3.4), rand(1.8, 3.6), rand(-4, -0.5)) : at;
            this.fx.burst(p, [COLORS[i % 6], '#fff6e0'], 170, 4.4);
            this.fx.ring(p, COLORS[i % 6], 1.6, false, this.camera);
        }, i * 260);
        for (let i = 0; i < 260; i++) this.fx.sparks.add({ p: V(rand(-4, 4), rand(4, 7), rand(-4.5, 1)), v: V(rand(-0.3, 0.3), rand(-1.6, -0.7), rand(-0.2, 0.2)), delay: rand(1.5), life: rand(2.5, 5), size: rand(0.05, 0.11), color: COLORS[i % 6] }); // gold rain
    }
}

// Without WebGL the flat table in client.js takes over
try {
    installArt();
    window.stage3d = new Stage();
    document.body.classList.add('three');
} catch (error) {
    console.error(error);
    document.getElementById('stage3d')?.remove();
}
