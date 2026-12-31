// The cast: furry (or warty) puppets with real faces. Each is built from a short recipe and
// then acts: it breathes, blinks, looks around, gestures, talks and changes expression.
import * as THREE from 'three';
import { canvasTexture, clamp, clothTexture, fbm, lerp, rand } from './textures.js';

export const FUR = { layers: 26 }; // lowered on slow machines
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const C = c => new THREE.Color(c);
let cloth;

// ---------- Fur: the same surface drawn many times, each layer a little further out ----------
const furTime = { value: 0 };
function furMaterial({ length = 0.1, density = 34, stiff = 0.4 }) {
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });
    m.onBeforeCompile = s => {
        Object.assign(s.uniforms, { uLen: { value: length }, uDensity: { value: density }, uStiff: { value: stiff }, uLayers: { value: FUR.layers }, uTime: furTime });
        s.vertexShader = s.vertexShader
            .replace('#include <common>', '#include <common>\nattribute float furLen; uniform float uLen,uLayers,uStiff,uTime; varying float vH; varying vec3 vBase;')
            .replace('#include <begin_vertex>', `#include <begin_vertex>
                vH=float(gl_InstanceID)/(uLayers-1.); vBase=position; float reach=vH*uLen*furLen;
                transformed+=normal*reach+vec3(sin(uTime*1.3+position.y*5.)*.12,-1.,.0)*reach*vH*(1.-uStiff);`);
        s.fragmentShader = s.fragmentShader
            .replace('#include <common>', `#include <common>
                uniform float uDensity; varying float vH; varying vec3 vBase;
                float fh(vec3 p){ return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5453); }`)
            .replace('#include <color_fragment>', `#include <color_fragment>
                { vec3 p=vBase*uDensity; vec3 c=floor(p); float r=fh(c), tall=.4+.6*r;
                  if(vH>0.){ if(vH>tall) discard; vec3 f=fract(p)-.5+.3*(vec3(fh(c+1.),fh(c+2.),fh(c+3.))-.5);
                    if(length(f)>.72*(1.-vH/tall)+.12) discard; }
                  diffuseColor.rgb*=mix(.34,1.2,vH)*(.8+.4*r); }`);
        m.userData.shader = s;
    };
    m.customProgramCacheKey = () => 'fur';
    return m;
}

// Colours and hair length per vertex come from `paint(position) -> [colour, length]`
function furry(geometry, paint, options = {}) {
    const p = geometry.attributes.position, color = new Float32Array(p.count * 3), len = new Float32Array(p.count), v = V(0, 0, 0);
    for (let i = 0; i < p.count; i++) {
        const [c, l] = paint(v.fromBufferAttribute(p, i));
        C(c).toArray(color, i * 3);
        len[i] = l;
    }
    geometry.setAttribute('color', new THREE.BufferAttribute(color, 3));
    geometry.setAttribute('furLen', new THREE.BufferAttribute(len, 1));
    const m = new THREE.InstancedMesh(geometry, furMaterial(options), FUR.layers);
    for (let i = 0; i < FUR.layers; i++) m.setMatrixAt(i, new THREE.Matrix4());
    m.receiveShadow = true;
    m.userData.fur = true;
    const caster = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }));
    caster.castShadow = true;
    m.add(caster);
    return m;
}

const shape = (geometry, x, y, z) => { geometry.scale(x, y, z); geometry.computeVertexNormals(); return geometry; };
const ball = (x, y, z, w = 56, h = 40) => shape(new THREE.SphereGeometry(1, w, h), x, y, z);
const std = o => new THREE.MeshStandardMaterial({ roughness: 0.7, ...o });
const gloss = o => new THREE.MeshPhysicalMaterial({ roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.1, ...o });
const put = (m, x, y, z) => { m.position.set(x, y, z); return m; };
const felt = color => new THREE.MeshPhysicalMaterial({ color, roughness: 0.95, bumpMap: cloth, bumpScale: 1.2, sheen: 0.5, sheenColor: C(color).lerp(C('#fff'), 0.2), sheenRoughness: 0.45, side: THREE.DoubleSide });
const brass = () => std({ color: '#e3aa48', metalness: 1, roughness: 0.28 });

// ---------- Eyes ----------
const irises = new Map();
function iris(color, pupil) {
    const key = color + pupil;
    if (!irises.has(key)) irises.set(key, canvasTexture(1024, 512, ctx => {
        ctx.fillStyle = '#f6efe2';
        ctx.fillRect(0, 0, 1024, 512);
        ctx.translate(256, 256);
        const r = 142, g = ctx.createRadialGradient(0, 0, 20, 0, 0, r), c = C(color);
        g.addColorStop(0, `#${c.clone().lerp(C('#fff'), 0.5).getHexString()}`);
        g.addColorStop(0.55, color);
        g.addColorStop(0.88, `#${c.clone().multiplyScalar(0.35).getHexString()}`);
        g.addColorStop(1, '#0c070a');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.fill();
        for (let i = 0; i < 150; i++) {
            const a = rand(6.3);
            ctx.strokeStyle = `rgba(${Math.random() < 0.5 ? '255,255,235' : '40,15,5'},${rand(0.06, 0.3)})`;
            ctx.lineWidth = rand(1, 3);
            ctx.beginPath(); ctx.moveTo(Math.cos(a) * 45, Math.sin(a) * 45); ctx.lineTo(Math.cos(a) * rand(80, 128), Math.sin(a) * rand(80, 128)); ctx.stroke();
        }
        ctx.fillStyle = '#060308';
        ctx.beginPath();
        if (pupil === 'slit') ctx.ellipse(0, 0, 27, 104, 0, 0, 7);
        else if (pupil === 'bar') ctx.ellipse(0, 0, 100, 33, 0, 0, 7);
        else ctx.arc(0, 0, 68, 0, 7);
        ctx.fill();
    }));
    return irises.get(key);
}

function makeEye(e, side, skin) {
    const g = put(new THREE.Group(), side * e.x, e.y, e.z);
    const globe = new THREE.Mesh(new THREE.SphereGeometry(e.r, 32, 24), gloss({ map: iris(e.color, e.pupil), emissiveMap: iris(e.color, e.pupil), emissive: '#fff', emissiveIntensity: 0.3, roughness: 0.12 }));
    const lid = lower => {
        const m = new THREE.Mesh(new THREE.SphereGeometry(e.r * 1.09, 32, 16, 0, Math.PI * 2, lower ? Math.PI / 2 : 0, Math.PI / 2), std({ color: skin, side: THREE.DoubleSide }));
        return m;
    };
    const upper = lid(false), lower = lid(true);
    g.add(globe, upper, lower);
    g.rotation.y = side * (e.turn ?? 0.2);
    return { g, globe, upper, lower, side };
}

// ---------- Hats ----------
function makeHat(h) {
    const g = new THREE.Group(), material = felt(h.color);
    const rows = 26, around = 40, points = [], index = [];
    const height = h.height ?? 1, wide = h.wide ?? 0.78, bend = h.bend ?? 0.3;
    for (let i = 0; i <= rows; i++) {
        const t = i / rows;
        for (let k = 0; k <= around; k++) {
            const a = k / around * Math.PI * 2;
            let r, y, dx = 0, dz = 0;
            if (t < 0.24) { // brim
                const u = t / 0.24;
                r = lerp(wide, 0.44, u);
                y = lerp(0.05 * Math.sin(a * 3 + 1) + 0.05 * Math.sin(a * 2), 0, u) - (1 - u) * 0.05;
            } else { // cone, leaning over at the tip, with folds
                const u = (t - 0.24) / 0.76;
                r = 0.43 * (1 - u) ** 0.86 + 0.012 + 0.018 * Math.sin(u * 21 + Math.sin(a) * 2) * (1 - u);
                y = height * u - bend * 0.65 * u ** 4;
                dx = bend * u ** 2.6;
                dz = -bend * 0.5 * u ** 2;
            }
            points.push(Math.cos(a) * r + dx, y, Math.sin(a) * r + dz);
        }
    }
    for (let i = 0; i < rows; i++) for (let k = 0; k < around; k++) {
        const a = i * (around + 1) + k, b = a + around + 1;
        index.push(a, b, a + 1, b, b + 1, a + 1);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(points.flatMap((_, i) => (i % 3 ? [] : [points[i], points[i + 1]])), 2));
    geo.setIndex(index);
    geo.computeVertexNormals();
    const cone = new THREE.Mesh(geo, material);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.395, 0.445, 0.13, 40, 1, true), std({ color: h.band, side: THREE.DoubleSide, roughness: 0.55 }));
    band.position.y = 0.07;
    g.add(cone, band);
    const glow = std({ color: '#ffe39a', emissive: '#ffc24a', emissiveIntensity: 1.3, metalness: 0.4, roughness: 0.3 });
    const extrude = (s, depth = 0.03) => new THREE.ExtrudeGeometry(s, { depth, bevelSize: 0.008, bevelThickness: 0.008, bevelSegments: 2 });
    const starShape = r => {
        const s = new THREE.Shape();
        for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2 + Math.PI / 2, k = i % 2 ? r * 0.45 : r; s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * k, Math.sin(a) * k); }
        return s;
    };
    const onFront = (m, y, x = 0) => { // lies on the slope of the cone
        const r = 0.43 * (1 - y / height) ** 0.86 + 0.02;
        m.position.set(x, y, Math.sqrt(Math.max(0.001, r * r - x * x)) - bend * 0.5 * (y / height) ** 2);
        m.rotation.x = -0.38;
        m.rotation.y = x * 2;
        g.add(m);
    };
    if (h.charm === 'moon') {
        const s = new THREE.Shape();
        s.absarc(0, 0, 0.12, 0.6, Math.PI * 2 - 0.6, false);
        s.absarc(0.065, 0, 0.088, Math.PI * 2 - 0.9, 0.9, true);
        onFront(new THREE.Mesh(extrude(s), glow), 0.36);
    } else if (h.charm === 'stars') {
        [[0.24, -0.15, 0.075], [0.44, 0.06, 0.09], [0.22, 0.16, 0.055], [0.66, -0.02, 0.05]].forEach(([y, x, r]) => onFront(new THREE.Mesh(extrude(starShape(r)), glow), y, x));
    } else if (h.charm === 'star') {
        onFront(new THREE.Mesh(extrude(starShape(0.13)), glow), 0.36);
    } else if (h.charm === 'buckle') {
        const s = new THREE.Shape([[-0.1, -0.085], [0.1, -0.085], [0.1, 0.085], [-0.1, 0.085]].map(p => new THREE.Vector2(...p)));
        s.holes.push(new THREE.Path([[-0.06, -0.045], [0.06, -0.045], [0.06, 0.045], [-0.06, 0.045]].map(p => new THREE.Vector2(...p))));
        g.add(put(new THREE.Mesh(extrude(s), brass()), 0, 0.07, 0.43));
    } else if (h.charm === 'feather' || h.charm === 'leaf') {
        for (const [i, a] of (h.charm === 'leaf' ? [-0.7, 0.1, 0.8] : [0.35]).entries()) {
            const s = new THREE.Shape(), l = h.charm === 'leaf' ? 0.36 : 0.85, w = l * (h.charm === 'leaf' ? 0.3 : 0.13);
            s.moveTo(0, 0); s.bezierCurveTo(-w * 1.5, l * 0.35, -w, l * 0.8, 0, l); s.bezierCurveTo(w, l * 0.8, w * 1.5, l * 0.35, 0, 0);
            const leaf = new THREE.Mesh(extrude(s, 0.01), std({ color: h.charm === 'leaf' ? ['#6aa83a', '#8cc653', '#5a9633'][i] : '#e2492f', side: THREE.DoubleSide }));
            leaf.position.set(h.charm === 'leaf' ? a * 0.15 : 0.32, 0.08, h.charm === 'leaf' ? 0.42 : 0.3);
            leaf.rotation.set(-0.15, 0, -a);
            g.add(leaf);
        }
    } else if (h.charm === 'flower') {
        for (let i = 0; i < 6; i++) {
            const a = i / 6 * Math.PI * 2;
            g.add(put(new THREE.Mesh(ball(0.065, 0.065, 0.03, 12, 8), std({ color: '#a66be0' })), 0.24 + Math.cos(a) * 0.08, 0.1 + Math.sin(a) * 0.08, 0.39));
        }
        g.add(put(new THREE.Mesh(ball(0.05, 0.05, 0.04, 12, 8), glow), 0.24, 0.1, 0.42));
    }
    g.traverse(m => { m.castShadow = m.isMesh; });
    return g;
}

// ---------- Recipes. Units: the head is about 1 wide ----------
const muzzleY = (p, y) => p.z > 0.2 && p.y < y;
const CAST3 = {
    cat: {
        head: [0.62, 0.53, 0.54], fur: { length: 0.085, density: 79 }, skin: '#2b2840',
        paint: p => [muzzleY(p, -0.08) && Math.abs(p.x) < 0.3 ? '#6b6590' : fbm(p.x * 5 + 9, p.y * 9, 2) > 0.5 ? '#332f4c' : '#423d61', p.z > 0.42 ? 0.35 : 1],
        muzzle: { size: [0.24, 0.16, 0.16], at: [0, -0.17, 0.46], color: '#7d76a3', len: 0.4 }, nose: { size: [0.06, 0.042, 0.04], color: '#e8839c', y: -0.09, z: 0.62 },
        eyes: { x: 0.25, y: 0.06, z: 0.4, r: 0.155, color: '#ffc02e', pupil: 'slit' }, ears: 'cat', ear: ['#3a3655', '#c77f98'], whiskers: '#d8d2ee',
        robe: '#5b2f94', trim: '#e3aa48', hat: { color: '#5a2d99', band: '#e3aa48', charm: 'moon' }
    },
    toad: {
        head: [0.76, 0.5, 0.6], bare: '#6fa343', belly: '#cfdc8c', skin: '#5d8d36',
        nose: null, mouth: { w: 0.5, y: -0.13, z: 0.6 },
        eyes: { x: 0.4, y: 0.36, z: 0.24, r: 0.23, color: '#f5b93a', pupil: 'bar', turn: 0.28 },
        robe: '#7a5528', trim: '#9fd05a', hat: { color: '#7d5b28', band: '#5d8d36', charm: 'leaf', height: 0.8, wide: 0.66, bend: 0.42 }, hatY: 0.45, hatScale: 0.82
    },
    fox: {
        head: [0.6, 0.5, 0.52], fur: { length: 0.1, density: 71 }, skin: '#c25a1c',
        paint: p => [p.y < -0.05 - Math.abs(p.x) * 0.1 + (Math.abs(p.x) > 0.3 ? 0.1 : 0) && p.z > -0.1 ? '#fff0dc' : '#ee7526', p.z > 0.4 ? 0.35 : Math.abs(p.x) > 0.4 && p.y < 0 ? 1.7 : 1],
        muzzle: { size: [0.17, 0.13, 0.33], at: [0, -0.16, 0.5], color: '#fff0dc', top: '#ee7526', len: 0.35 }, nose: { size: [0.075, 0.055, 0.05], color: '#140c10', y: -0.11, z: 0.84 },
        eyes: { x: 0.235, y: 0.07, z: 0.4, r: 0.135, color: '#8fdc4e', pupil: 'slit' }, ears: 'fox', ear: ['#ee7526', '#3b1c16'],
        robe: '#1d706e', trim: '#f2e2b8', hat: { color: '#1c7f7b', band: '#f2e2b8', charm: 'feather' }
    },
    owl: {
        head: [0.62, 0.58, 0.52], fur: { length: 0.13, density: 46, stiff: 0.1 }, skin: '#8a6038',
        paint: p => {
            const d = Math.hypot(Math.abs(p.x) - 0.25, p.y - 0.03);
            return [p.z > 0.1 && d < 0.27 ? (d > 0.23 ? '#7a4f2a' : '#f3deb2') : fbm(p.x * 9, p.y * 9, 2) > 0.48 ? '#8d6238' : '#b5854f', p.z > 0.1 && d < 0.27 ? 0.35 : 1];
        },
        beak: true, mouth: null, nose: null,
        eyes: { x: 0.245, y: 0.04, z: 0.37, r: 0.2, color: '#ff9d1e', pupil: 'round', turn: 0.16 }, ears: 'owl', ear: ['#9a6c3e', '#9a6c3e'],
        robe: '#2b468f', trim: '#dfe6f5', hat: { color: '#27459a', band: '#dfe6f5', charm: 'stars' }, hatY: 0.42
    },
    bat: {
        head: [0.54, 0.5, 0.48], fur: { length: 0.09, density: 75 }, skin: '#5d455f',
        paint: p => [muzzleY(p, -0.05) && Math.abs(p.x) < 0.24 ? '#b797b8' : '#7f6184', p.z > 0.38 ? 0.35 : 1.1],
        muzzle: { size: [0.2, 0.15, 0.13], at: [0, -0.18, 0.42], color: '#b797b8', len: 0.35 }, nose: { size: [0.075, 0.05, 0.04], color: '#452a41', y: -0.1, z: 0.55 }, fangs: true,
        eyes: { x: 0.215, y: 0.06, z: 0.36, r: 0.15, color: '#ff6f9c', pupil: 'round' }, ears: 'bat', ear: ['#6d5272', '#d08fac'], wings: true,
        robe: '#35243f', trim: '#c04a70', hat: { color: '#2b2036', band: '#c04a70', charm: 'moon' }
    },
    hedgehog: {
        head: [0.52, 0.47, 0.48], fur: { length: 0.05, density: 96 }, skin: '#d9b98c',
        paint: p => [Math.hypot(Math.abs(p.x) - 0.33, p.y + 0.12) < 0.1 && p.z > 0 ? '#f2a48f' : '#f6deb6', 1],
        muzzle: { size: [0.17, 0.13, 0.2], at: [0, -0.13, 0.42], color: '#f6deb6', len: 0.5 }, nose: { size: [0.075, 0.065, 0.06], color: '#1a1014', y: -0.09, z: 0.64 },
        eyes: { x: 0.2, y: 0.05, z: 0.38, r: 0.105, color: '#6b3a17', pupil: 'round' }, ears: 'round', ear: ['#a87d52', '#eeb39a'], quills: true, glasses: true,
        robe: '#a5352b', trim: '#f3e4bd', hat: { color: '#b8332a', band: '#f3e4bd', charm: 'flower', height: 0.85, wide: 0.7 }, hatScale: 0.86
    },
    hare: {
        head: [0.52, 0.52, 0.5], fur: { length: 0.09, density: 79 }, skin: '#b98e62',
        paint: p => [muzzleY(p, -0.06) && Math.abs(p.x) < 0.3 ? '#fff2e0' : '#d3a876', p.z > 0.4 ? 0.4 : 1.05],
        muzzle: { size: [0.2, 0.15, 0.14], at: [0, -0.18, 0.44], color: '#fff2e0', len: 0.45 }, nose: { size: [0.055, 0.04, 0.04], color: '#ea8a8e', y: -0.1, z: 0.58 }, buck: true,
        eyes: { x: 0.24, y: 0.07, z: 0.37, r: 0.145, color: '#8b5226', pupil: 'round', turn: 0.3 }, ears: 'hare', ear: ['#d3a876', '#efb8a8'], whiskers: '#fff',
        robe: '#3a6ba5', trim: '#ffd98a', hat: { color: '#3a70b0', band: '#ffd98a', charm: 'star' }
    },
    badger: {
        head: [0.55, 0.49, 0.54], fur: { length: 0.085, density: 79 }, skin: '#25222c',
        paint: p => [p.z > -0.2 && Math.abs(Math.abs(p.x) - 0.24) < 0.12 && p.y > -0.26 ? '#25222c' : p.z < -0.2 ? '#6b6876' : '#f4efe2', p.z > 0.42 ? 0.35 : 1],
        muzzle: { size: [0.18, 0.15, 0.24], at: [0, -0.16, 0.46], color: '#f4efe2', len: 0.4 }, nose: { size: [0.09, 0.065, 0.055], color: '#140f14', y: -0.09, z: 0.72 },
        eyes: { x: 0.22, y: 0.06, z: 0.41, r: 0.11, color: '#e8a53a', pupil: 'round' }, ears: 'round', ear: ['#25222c', '#8c7a80'],
        robe: '#3d7040', trim: '#d9953c', hat: { color: '#3b7a40', band: '#8a5a24', charm: 'buckle' }
    }
};

function makeEar(kind, [outer, inner], side) {
    const g = new THREE.Group();
    const spec = { cat: [0.21, 0.42, 0.09], fox: [0.2, 0.58, 0.09], bat: [0.27, 0.8, 0.08], hare: [0.14, 0.62, 0.07], round: [0.15, 0.15, 0.08], owl: [0.09, 0.34, 0.07] }[kind];
    const [w, h, d] = spec, pointed = !['hare', 'round'].includes(kind);
    const form = (k, dz) => {
        const geo = new THREE.SphereGeometry(1, 28, 22), p = geo.attributes.position;
        for (let i = 0; i < p.count; i++) {
            const y = p.getY(i), taper = pointed ? clamp((1 - y) / 2, 0, 1) ** 0.62 * 1.18 : 1;
            p.setX(i, p.getX(i) * w * k * taper);
            p.setZ(i, p.getZ(i) * d * k * (pointed ? taper : 1) + dz - 0.06 * (p.getX(i) / w) ** 2);
            p.setY(i, (y + 0.85) * h * (k < 1 ? 0.88 : 1));
        }
        geo.computeVertexNormals();
        return geo;
    };
    g.add(furry(form(1, 0), p => [kind === 'fox' && p.y > h * 1.15 ? '#3b1c16' : outer, 0.6], { length: 0.07, density: 84 }));
    if (kind !== 'owl') {
        const skin = new THREE.Mesh(form(0.72, d * 0.62), std({ color: inner, roughness: 0.6 }));
        g.add(skin);
    }
    const at = { cat: [0.36, 0.3, 0, 0.34], fox: [0.36, 0.26, 0, 0.36], bat: [0.38, 0.16, 0, 0.62], hare: [0.28, 0.3, -0.05, 0.36], round: [0.42, 0.26, -0.05, 0.6], owl: [0.42, 0.36, 0.12, 0.6] }[kind];
    g.position.set(side * at[0], at[1], at[2]);
    g.rotation.z = -side * at[3];
    g.rotation.y = side * 0.25;
    return g;
}

function makeHead(k) {
    const head = new THREE.Group(), [hx, hy, hz] = k.head;
    if (k.bare) {
        const geo = ball(hx, hy, hz, 90, 64), p = geo.attributes.position, color = [], v = V(0, 0, 0);
        for (let i = 0; i < p.count; i++) {
            v.fromBufferAttribute(p, i);
            const wart = Math.max(0, fbm(v.x * 9 + 4, v.y * 9 + v.z * 7, 2) - 0.5) * (v.y > -0.1 ? 0.28 : 0);
            v.multiplyScalar(1 + wart);
            p.setXYZ(i, v.x, v.y, v.z);
            C(v.y < -0.13 && v.z > 0 ? k.belly : k.bare).lerp(C('#3c6b22'), wart * 9).toArray(color, i * 3);
        }
        geo.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
        geo.computeVertexNormals();
        const skull = new THREE.Mesh(geo, gloss({ vertexColors: true, roughness: 0.42, clearcoat: 0.6, clearcoatRoughness: 0.3 }));
        skull.castShadow = skull.receiveShadow = true;
        head.add(skull);
        for (const s of [-1, 1]) {
            head.add(put(new THREE.Mesh(ball(0.26, 0.26, 0.25), gloss({ color: k.bare, roughness: 0.42, clearcoat: 0.6 })), s * k.eyes.x, k.eyes.y - 0.04, k.eyes.z - 0.06));
            head.add(put(new THREE.Mesh(ball(0.022, 0.018, 0.02, 10, 8), std({ color: '#26401a' })), s * 0.08, 0.02, 0.6));
        }
    } else {
        // Short hair around the eyes and under the hat
        head.add(furry(ball(hx, hy, hz, 110, 80), p => {
            const [color, length] = k.paint(p), d = Math.hypot(Math.abs(p.x) - k.eyes.x, p.y - k.eyes.y) / k.eyes.r;
            return [color, length * (p.z > 0 ? clamp(d * 1.6 - 1.7, 0.08, 1) : 1) * (p.y > 0.24 ? 0.25 : 1)];
        }, k.fur));
    }
    if (k.muzzle) {
        const { size, at, color, top, len } = k.muzzle;
        head.add(put(furry(ball(...size, 40, 28), p => [top && p.y > size[1] * 0.25 ? top : color, len], k.fur), ...at));
        if (size[2] < 0.2) for (const s of [-1, 1]) { // cheeks
            head.add(put(furry(ball(size[0] * 0.62, size[1] * 0.75, size[2] * 0.8, 28, 20), () => [color, len], k.fur), s * size[0] * 0.5, at[1] - 0.02, at[2] + size[2] * 0.42));
        }
    }
    if (k.nose) head.add(put(new THREE.Mesh(ball(...k.nose.size, 24, 16), gloss({ color: k.nose.color })), 0, k.nose.y, k.nose.z));
    if (k.ears) for (const s of [-1, 1]) head.add(makeEar(k.ears, k.ear, s));
    if (k.beak) {
        const beak = new THREE.Group(), horn = gloss({ color: '#e8952c', roughness: 0.35 });
        const upper = new THREE.Mesh(shape(new THREE.ConeGeometry(0.1, 0.27, 20), 1, 1, 0.9), horn), lower = new THREE.Mesh(shape(new THREE.ConeGeometry(0.07, 0.16, 20), 1, 1, 0.8), horn);
        upper.rotation.x = Math.PI - 0.35;
        lower.rotation.x = Math.PI - 0.2;
        lower.position.set(0, -0.06, -0.04);
        beak.add(upper, lower);
        beak.position.set(0, -0.12, 0.55);
        head.add(beak);
        head.userData.beak = lower;
    }
    if (k.whiskers) for (const s of [-1, 1]) for (let i = 0; i < 3; i++) {
        const curve = new THREE.QuadraticBezierCurve3(V(s * 0.14, -0.15 - i * 0.035, 0.58), V(s * 0.42, -0.1 - i * 0.07, 0.6), V(s * 0.72, -0.12 - i * 0.1, 0.42));
        head.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 10, 0.0045, 4), std({ color: k.whiskers })));
    }
    if (k.quills) {
        const quill = new THREE.ConeGeometry(0.03, 0.42, 6).translate(0, 0.2, 0), n = 420;
        const m = new THREE.InstancedMesh(quill, std({ roughness: 0.5 }), n), o = new THREE.Object3D();
        for (let i = 0, placed = 0; placed < n; i++) {
            const y = 1 - (i % 700) / 700 * 1.75, a = i * 2.39996, r = Math.sqrt(Math.max(0, 1 - y * y)), d = V(Math.cos(a) * r, y, Math.sin(a) * r);
            if (d.z > 0.12 + 0.2 * Math.abs(d.x) && d.y < 0.8) { if (i > 4000) break; continue; }
            o.position.set(d.x * 0.5, d.y * 0.46, d.z * 0.48);
            o.quaternion.setFromUnitVectors(V(0, 1, 0), d.clone().add(V(rand(-0.2, 0.2), rand(-0.1, 0.2), -0.25)).normalize());
            o.scale.setScalar(rand(0.8, 1.25));
            o.updateMatrix();
            m.setMatrixAt(placed, o.matrix);
            m.setColorAt(placed++, C(['#5b3d26', '#7a5636', '#a88055', '#cfae7c'][Math.floor(rand(4))]));
        }
        m.castShadow = true;
        head.add(m);
    }
    if (k.glasses) {
        const wire = brass();
        for (const s of [-1, 1]) {
            const ring = put(new THREE.Mesh(new THREE.TorusGeometry(0.145, 0.013, 10, 40), wire), s * 0.205, 0.045, 0.5), lens = put(new THREE.Mesh(new THREE.CircleGeometry(0.14, 32), gloss({ color: '#cfe8ff', transparent: true, opacity: 0.14 })), s * 0.205, 0.045, 0.5);
            ring.rotation.y = lens.rotation.y = s * 0.2;
            head.add(ring, lens);
        }
        const bridge = put(new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.012, 8, 20, Math.PI), wire), 0, 0.05, 0.53);
        head.add(bridge);
        for (const s of [-1, 1]) { // moustache
            const tash = put(furry(ball(0.15, 0.055, 0.06, 24, 16), () => ['#fff', 1], { length: 0.07, density: 92 }), s * 0.12, -0.2, 0.58);
            tash.rotation.z = -s * 0.3;
            head.add(tash);
        }
    }
    return head;
}

// A mouth that can smile, frown and open. It follows the surface it sits on.
function makeMouth(k) {
    const spec = k.mouth === undefined ? { w: k.muzzle.size[0] * 0.8, y: k.muzzle.at[1] - k.muzzle.size[1] * 0.42, z: k.muzzle.at[2] + k.muzzle.size[2] * (k.muzzle.size[2] > 0.2 ? 0.98 : 1.36) } : k.mouth;
    if (!spec) return null;
    const g = put(new THREE.Group(), 0, spec.y, spec.z), dark = std({ color: '#1a0b10', roughness: 0.4 });
    const lip = new THREE.Mesh(new THREE.BufferGeometry(), dark);
    const hole = put(new THREE.Mesh(ball(spec.w * 0.55, 1, 0.05, 24, 16), std({ color: '#3d0a16', roughness: 0.3 })), 0, 0, -0.01);
    const tongue = put(new THREE.Mesh(ball(spec.w * 0.32, 0.5, 0.05, 20, 12), std({ color: '#e0607a', roughness: 0.35 })), 0, 0, 0.012);
    g.add(lip, hole, tongue);
    if (k.fangs) for (const s of [-1, 1]) { const f = put(new THREE.Mesh(new THREE.ConeGeometry(0.02, 0.085, 10), gloss({ color: '#fffaf0' })), s * 0.075, -0.045, 0.02); f.rotation.x = Math.PI; g.add(f); }
    if (k.buck) for (const s of [-1, 1]) g.add(put(new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.07, 0.02), gloss({ color: '#fffaf0' })), s * 0.023, -0.045, 0.015));
    let last = '';
    return {
        g,
        set(curve, open) {
            const key = curve.toFixed(2);
            if (key !== last) {
                last = key;
                const pts = Array.from({ length: 13 }, (_, i) => { const x = i / 6 - 1; return V(x * spec.w, curve * 0.13 * (x * x - 0.25) * (spec.w / 0.2) ** 0.5, -x * x * spec.w * 0.42); });
                lip.geometry.dispose();
                lip.geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.012, 6);
            }
            const h = Math.max(0.001, open * 0.13);
            hole.visible = tongue.visible = open > 0.06;
            hole.scale.y = h; hole.position.y = -h * 0.75;
            tongue.scale.y = h * 0.9; tongue.position.y = -h * 1.2;
        }
    };
}

// lid: 0 wide open .. 1 shut, low: lower lid up, brow: + angry / - worried, lift: brow height, smile, open
const MOODS = {
    calm: { lid: 0.2, low: 0, brow: 0.05, lift: 0, smile: 0.35, open: 0 },
    turn: { lid: 0.14, low: 0.1, brow: 0.2, lift: 0.03, smile: 0.5, open: 0 },
    think: { lid: 0.42, low: 0.3, brow: 0.32, lift: 0, smile: -0.1, open: 0 },
    smug: { lid: 0.48, low: 0.35, brow: 0.3, lift: 0.02, smile: 1.1, open: 0 },
    happy: { lid: 0.2, low: 0.62, brow: -0.15, lift: 0.07, smile: 1.35, open: 0.55 },
    worry: { lid: 0.02, low: 0, brow: -0.55, lift: 0.07, smile: -0.8, open: 0.12 },
    shock: { lid: -0.3, low: -0.2, brow: -0.35, lift: 0.14, smile: -0.4, open: 1 },
    sad: { lid: 0.5, low: 0.1, brow: -0.6, lift: 0, smile: -1.1, open: 0 },
    angry: { lid: 0.36, low: 0.35, brow: 0.7, lift: -0.04, smile: -0.7, open: 0.2 }
};

function makePaw(k) {
    const g = new THREE.Group(), color = k.bare ?? k.paint(V(0, 0.4, 0))[0];
    const skin = m => (k.bare ? new THREE.Mesh(m, gloss({ color, roughness: 0.42, clearcoat: 0.6 })) : furry(m, () => [color, 0.6], { ...k.fur, length: 0.06 }));
    g.add(skin(ball(0.155, 0.125, 0.19, 28, 20)));
    for (let i = -1; i <= 1; i++) g.add(put(skin(ball(0.05, 0.05, 0.085, 16, 12)), i * 0.078, -0.01, 0.13 - Math.abs(i) * 0.02));
    return g;
}

export class Wizard {
    constructor(kind) {
        cloth ??= clothTexture();
        const k = CAST3[kind];
        this.kind = kind;
        this.root = new THREE.Group();
        this.torso = new THREE.Group();
        this.root.add(this.torso);
        const robe = felt(k.robe);
        const profile = [[0.92, -1.6], [0.86, -0.7], [0.78, -0.1], [0.68, 0.28], [0.44, 0.52], [0.24, 0.62], [0.2, 0.7]].map(p => new THREE.Vector2(...p));
        const body = new THREE.Mesh(new THREE.LatheGeometry(new THREE.SplineCurve(profile).getPoints(40), 48), robe);
        body.scale.z = 0.72;
        const trim = std({ color: k.trim, roughness: 0.5, metalness: 0.3 });
        const collar = put(new THREE.Mesh(new THREE.TorusGeometry(0.27, 0.07, 14, 40), trim), 0, 0.6, 0.01);
        collar.rotation.x = Math.PI / 2 - 0.15;
        const gem = put(new THREE.Mesh(new THREE.OctahedronGeometry(0.085, 1), gloss({ color: k.eyes.color, emissive: k.eyes.color, emissiveIntensity: 1.2 })), 0, 0.46, 0.4);
        this.torso.add(body, collar, gem);
        if (k.wings) for (const s of [-1, 1]) {
            const w = new THREE.Shape();
            w.moveTo(0, 0.45); w.quadraticCurveTo(0.6, 1.15, 1.05, 0.95); w.quadraticCurveTo(0.98, 0.4, 1.12, -0.3); w.quadraticCurveTo(0.8, -0.12, 0.7, -0.5); w.quadraticCurveTo(0.45, -0.2, 0.2, -0.6);
            const wing = put(new THREE.Mesh(new THREE.ShapeGeometry(w, 16), std({ color: '#7a2648', side: THREE.DoubleSide, roughness: 0.6 })), s * 0.2, 0, -0.38);
            wing.scale.x = s;
            wing.rotation.y = -s * 0.25;
            this.torso.add(wing);
            this.wings = [...(this.wings ?? []), wing];
        }
        this.head = makeHead(k);
        this.head.position.set(0, 1.08, 0.08);
        this.torso.add(this.head);
        this.eyes = [-1, 1].map(s => makeEye(k.eyes, s, k.skin));
        this.eyes.forEach(e => this.head.add(e.g));
        this.brows = [-1, 1].map(s => {
            const b = new THREE.Mesh(shape(new THREE.CapsuleGeometry(0.021, k.eyes.r, 6, 12), 1, 1, 0.8), std({ color: C(k.skin).multiplyScalar(0.12), roughness: 0.9 }));
            b.visible = !k.bare;
            this.head.add(b);
            return { b, side: s, x: k.eyes.x * 1.02, y: k.eyes.y + k.eyes.r * 1.16, z: k.eyes.z + k.eyes.r * 0.72 };
        });
        this.mouth = makeMouth(k);
        if (this.mouth) this.head.add(this.mouth.g);
        this.hat = makeHat(k.hat);
        this.hatHome = V(0, k.hatY ?? 0.33, -0.03);
        this.hatScale = k.hatScale ?? 0.94;
        this.hat.position.copy(this.hatHome);
        this.hat.scale.setScalar(this.hatScale);
        this.head.add(this.hat);

        // Arms: a sleeve stretched from shoulder to paw
        this.arms = [-1, 1].map(s => {
            const paw = makePaw(k), sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 1, 24, 6).rotateX(-Math.PI / 2), robe);
            const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.166, 0.032, 10, 32), trim);
            this.torso.add(paw, sleeve, cuff);
            return { side: s, paw, sleeve, cuff, shoulder: V(s * 0.5, 0.36, 0.1), at: V(s * 0.3, 0.3, 0.8) };
        });
        // The card it holds hangs here, back towards the table
        this.hold = put(new THREE.Group(), 0, 0.33, 0.93);
        this.torso.add(this.hold);

        body.castShadow = body.receiveShadow = true;
        this.torso.traverse(m => { if (m.isMesh && !m.userData.fur && m.material.colorWrite !== false && !m.material.transparent) m.castShadow = true; });
        this.phase = rand(6.3);
        this.nextBlink = rand(1, 4);
        this.face = { ...MOODS.calm };
        this.mood = this.base = 'calm';
        this.moodUntil = 0;
        this.look = V(0, 0, 0);
        this.gaze = V(0, 1, 5);
        this.talk = this.lean = this.gesture = 0;
        this.hop = false;
        this.present = 1;
    }

    feel(mood, seconds = 1.6) {
        this.mood = mood;
        this.moodUntil = this.now + seconds;
    }

    act(name, seconds = 1.1) { this.move = { name, start: this.now, seconds }; }

    lookAt(point) { this.gaze.copy(point); }

    headPoint(out = V(0, 0, 0)) { return this.head.getWorldPosition(out); }

    tick(t, dt) {
        this.now = t;
        furTime.value = t;
        const p = t + this.phase, mood = MOODS[t < this.moodUntil ? this.mood : this.base], f = this.face, ease = 1 - Math.exp(-dt * 9);
        for (const key in f) f[key] += (mood[key] - f[key]) * ease;

        // Blink
        if (t > this.nextBlink) { this.blinkAt = t; this.nextBlink = t + rand(2, 5.5); }
        const b = this.blinkAt ? clamp(1 - Math.abs((t - this.blinkAt) / 0.09 - 1), 0, 1) : 0;
        const talking = t < this.talk ? 0.35 + 0.45 * Math.abs(Math.sin(t * 15 + this.phase)) : 0;

        // Head and eyes find the point of interest; eyes get there first
        const local = this.torso.worldToLocal(this.gaze.clone()).sub(this.head.position);
        const yaw = clamp(Math.atan2(local.x, Math.max(0.2, local.z)), -1.1, 1.1), pitch = clamp(-Math.atan2(local.y, Math.hypot(local.x, local.z)), -0.6, 0.7);
        this.look.x += (pitch - this.look.x) * ease * 0.5;
        this.look.y += (yaw - this.look.y) * ease * 0.5;
        const move = this.move && t < this.move.start + this.move.seconds ? this.move : null;
        const u = move ? (t - move.start) / move.seconds : 0, swell = move ? Math.sin(Math.PI * u) : 0;
        const casting = move?.name === 'cast' ? swell : 0, flinch = move?.name === 'flinch' ? Math.sin(Math.PI * u ** 0.45) : 0;
        this.head.rotation.set(this.look.x * 0.72 + Math.sin(p * 0.7) * 0.03 - flinch * 0.3 + casting * 0.12 + (talking ? Math.sin(t * 9) * 0.03 : 0),
            this.look.y * 0.72 + Math.sin(p * 0.43) * 0.05, Math.sin(p * 0.51) * 0.05 + (this.base === 'think' || this.mood === 'think' ? 0.1 : 0));
        this.eyes.forEach(e => {
            e.globe.rotation.set(clamp(pitch - this.head.rotation.x, -0.4, 0.4), clamp(yaw - this.head.rotation.y - e.g.rotation.y * 0.6, -0.55, 0.55), 0);
            const lid = Math.max(f.lid, b);
            e.upper.rotation.set(lerp(-0.95, 0.42, lid), 0, e.side * f.brow * 0.32);
            e.lower.rotation.x = lerp(1.05, 0.05, Math.max(f.low * 0.7, b * 0.6));
        });
        this.brows.forEach(({ b: brow, side, x, y, z }) => {
            brow.position.set(side * (x - Math.abs(f.brow) * 0.02), y + f.lift, z);
            brow.rotation.set(0.1, 0, Math.PI / 2 + side * f.brow * 0.75);
        });
        const open = Math.max(f.open, talking);
        this.mouth?.set(f.smile, open);
        if (this.head.userData.beak) this.head.userData.beak.rotation.x = Math.PI - 0.2 - open * 0.55;

        // Body
        const hop = this.hop ? Math.abs(Math.sin(t * 6.2)) : 0;
        this.torso.position.y = Math.sin(p * 1.5) * 0.013 + hop * 0.2 + (1 - this.present) * -2.6;
        this.torso.position.z = casting * 0.22 - flinch * 0.25;
        this.torso.rotation.x = casting * 0.14 - flinch * 0.16;
        this.torso.rotation.z = Math.sin(p * 0.6) * 0.012 + (this.hop ? Math.sin(t * 6.2) * 0.07 : 0);
        this.torso.scale.y = 1 + Math.sin(p * 1.5) * 0.008;
        this.wings?.forEach((w, i) => { w.rotation.y = (i ? -1 : 1) * (0.25 + 0.06 * Math.sin(p) + casting * 0.5 - hop * 0.4); });

        this.arms.forEach(arm => {
            const s = arm.side, goal = V(s * 0.27, 0.2 + Math.sin(p * 1.5) * 0.01, 0.95);
            if (casting) goal.add(V(s * (0.32 * casting), 0.75 * casting * (s > 0 ? 1 : 0.7), 0.12 * casting - 0.2 * Math.sin(Math.PI * Math.min(1, u * 2)) * (u < 0.5 ? 1 : 0)));
            if (flinch) goal.add(V(s * 0.12 * flinch, 0.5 * flinch, -0.2 * flinch));
            if (this.hop) goal.set(s * 0.72, 1.05 + 0.18 * Math.sin(t * 12.4 + s), 0.5);
            arm.at.lerp(goal, 1 - Math.exp(-dt * 14));
            arm.paw.position.copy(arm.at);
            arm.paw.rotation.set(-0.35 - casting * 0.7 - (this.hop ? 1.2 : 0), -s * 0.35, s * 0.2);
            const wrist = arm.at.clone().lerp(arm.shoulder, 0.17), span = wrist.clone().sub(arm.shoulder);
            arm.sleeve.position.copy(arm.shoulder).addScaledVector(span, 0.5);
            arm.sleeve.scale.z = span.length();
            arm.sleeve.quaternion.setFromUnitVectors(V(0, 0, 1), span.normalize()).multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), Math.PI));
            arm.cuff.position.copy(wrist);
            arm.cuff.quaternion.setFromUnitVectors(V(0, 0, 1), span);
        });
    }
}

// Our own two paws, holding the cards at the bottom of the view
export function ownPaws(kind) {
    cloth ??= clothTexture();
    const k = CAST3[kind];
    return [-1, 1].map(s => {
        const g = new THREE.Group(), paw = makePaw(k), sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.26, 0.9, 24).translate(0, -0.52, 0), felt(k.robe));
        const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.165, 0.035, 10, 28), std({ color: k.trim, metalness: 0.3, roughness: 0.5 }));
        cuff.rotation.x = Math.PI / 2;
        cuff.position.y = -0.1;
        paw.rotation.x = -Math.PI / 2;
        g.add(paw, sleeve, cuff);
        g.rotation.z = -s * -0.35;
        return g;
    });
}
