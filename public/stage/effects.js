// Light, sparks, lightning, smoke and spell shapes.
import * as THREE from 'three';
import { canvasTexture, clamp, rand } from './textures.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const additive = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending };
const NOISE = `float h3(vec3 p){return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5453);}
    float n3(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
    return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z);}`;

export class Effects {
    constructor(scene) {
        this.scene = scene;
        this.live = new Set(); // functions called every frame until they return false
        // One pool of glowing points, one of smoke puffs
        this.sparks = this.pool(5000, additive, `float d=length(gl_PointCoord-.5)*2.; float a=pow(max(0.,1.-d),2.2)*vA; gl_FragColor=vec4(vC*(.8+smoothstep(.35,0.,d)*1.6)*a,a);`);
        this.smoke = this.pool(400, { transparent: true, depthWrite: false }, `vec2 p=gl_PointCoord-.5; float d=length(p)*2.; float a=smoothstep(1.,.1,d+.35*n3(vec3(gl_PointCoord*4.,vS*9.)))*vA; gl_FragColor=vec4(vC*(.7+.5*(.5-p.y)),a*.55);`);
        for (let i = 0; i < 170; i++) { // dust drifting in the light, for ever
            this.sparks.add({ p: V(rand(-4, 4), rand(0.2, 4), rand(-4, 3)), v: V(rand(-0.03, 0.03), rand(0.005, 0.05), rand(-0.03, 0.03)), size: rand(0.02, 0.05), color: '#ffcf8a', life: Infinity, alpha: rand(0.12, 0.4) });
        }
        const ringGeo = new THREE.PlaneGeometry(2, 2);
        this.ringMaterial = color => new THREE.ShaderMaterial({ ...additive, side: THREE.DoubleSide, uniforms: { t: { value: 0 }, color: { value: new THREE.Color(color) } },
            vertexShader: 'varying vec2 vUv; void main(){ vUv=uv*2.-1.; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
            fragmentShader: 'varying vec2 vUv; uniform float t; uniform vec3 color; void main(){ float d=length(vUv),r=1.-pow(max(0.,1.-t),3.); float a=(smoothstep(r-.28*(1.-t)-.02,r,d)-smoothstep(r,r+.015,d))*(1.-t)*smoothstep(0.,.35,t); gl_FragColor=vec4(color*a*1.5,a); }' });
        this.ringGeo = ringGeo;
    }

    pool(size, options, fragment) {
        const g = new THREE.BufferGeometry(), at = new Float32Array(size * 3), col = new Float32Array(size * 3), dat = new Float32Array(size * 3);
        const attrs = [new THREE.BufferAttribute(at, 3), new THREE.BufferAttribute(col, 3), new THREE.BufferAttribute(dat, 3)];
        attrs.forEach(a => a.setUsage(THREE.DynamicDrawUsage));
        g.setAttribute('position', attrs[0]); g.setAttribute('aC', attrs[1]); g.setAttribute('aD', attrs[2]);
        const m = new THREE.ShaderMaterial({ ...options, uniforms: { scale: { value: 800 } },
            vertexShader: 'attribute vec3 aC,aD; uniform float scale; varying vec3 vC; varying float vA,vS; void main(){ vC=aC; vA=aD.y; vS=aD.z; vec4 p=modelViewMatrix*vec4(position,1.); gl_PointSize=min(500.,aD.x*scale/-p.z); gl_Position=projectionMatrix*p; }',
            fragmentShader: `varying vec3 vC; varying float vA,vS; ${NOISE} void main(){ ${fragment} }` });
        const points = new THREE.Points(g, m), list = [], tmp = new THREE.Color();
        points.frustumCulled = false;
        points.renderOrder = 5;
        this.scene.add(points);
        return {
            m,
            add: p => { if (list.length < size) list.push({ age: 0, life: 1, size: 0.1, alpha: 1, drag: 1, gravity: 0, grow: 0, delay: 0, seed: rand(1), ...p, v: p.v ?? V(0, 0, 0), color: tmp.set(p.color).toArray() }); },
            tick: (dt, t) => {
                let n = 0;
                for (let i = list.length - 1; i >= 0; i--) {
                    const p = list[i];
                    if (p.delay > 0) { p.delay -= dt; continue; }
                    p.age += dt;
                    if (p.age >= p.life) { list[i] = list.at(-1); list.pop(); continue; }
                    if (p.path) p.path(p, p.age / p.life);
                    else {
                        p.v.multiplyScalar(Math.exp(-dt * p.drag));
                        p.v.y -= p.gravity * dt;
                        p.p.addScaledVector(p.v, dt);
                        if (p.floor && p.p.y < 0.02) { p.p.y = 0.02; p.v.y *= -0.45; }
                    }
                    if (p.life === Infinity) { if (p.p.y > 4.2) p.p.y = 0.1; } // dust goes round again
                    const left = p.life === Infinity ? 0.6 + 0.4 * Math.sin(t * 1.5 + p.seed * 40) : 1 - p.age / p.life;
                    p.p.toArray(at, n * 3);
                    col.set(p.color, n * 3);
                    dat[n * 3] = p.size * (p.grow ? 1 + p.grow * (1 - left) : p.life === Infinity ? 1 : 0.35 + 0.65 * left);
                    dat[n * 3 + 1] = p.alpha * Math.min(1, left * 1.8);
                    dat[n * 3 + 2] = p.seed;
                    n++;
                }
                attrs.forEach(a => { a.needsUpdate = true; });
                g.setDrawRange(0, n);
            }
        };
    }

    tick(t, dt) {
        this.sparks.tick(dt, t);
        this.smoke.tick(dt, t);
        for (const f of this.live) if (f(t, dt) === false) this.live.delete(f);
    }

    // Shows an object for `seconds`, calling frame(0..1), then cleans it up
    show(object, seconds, frame) {
        this.scene.add(object);
        let age = 0;
        this.live.add((t, dt) => {
            age += dt;
            if (age >= seconds) {
                this.scene.remove(object);
                object.traverse(o => { o.geometry?.dispose(); o.material?.dispose?.(); });
                return false;
            }
            frame(age / seconds, t);
        });
    }

    burst(at, color, n = 120, power = 4, options = {}) {
        for (let i = 0; i < n; i++) {
            const d = V(rand(-1, 1), rand(-1, 1), rand(-1, 1)).normalize().multiplyScalar(rand(0.15, 1) ** 0.7 * power);
            this.sparks.add({ p: at.clone(), v: d, drag: 2.4, gravity: 3, life: rand(0.5, 1.6), size: rand(0.05, 0.2), color: Array.isArray(color) ? color[i % color.length] : color, floor: true, ...options });
        }
    }

    ring(at, color, size = 2, flat = true, camera) {
        const m = new THREE.Mesh(this.ringGeo.clone(), this.ringMaterial(color));
        m.position.copy(at);
        m.scale.setScalar(size);
        if (flat) m.rotation.x = -Math.PI / 2; else m.quaternion.copy(camera.quaternion);
        this.show(m, 0.7, u => { m.material.uniforms.t.value = u; });
    }

    puff(at, color = '#8a7a98', n = 36, spread = 0.6) {
        for (let i = 0; i < n; i++) this.smoke.add({ p: at.clone().add(V(rand(-spread, spread), rand(-spread, spread), rand(-spread, spread))), v: V(rand(-0.9, 0.9), rand(0.3, 2), rand(-0.9, 0.9)), drag: 1.8, life: rand(0.8, 2), size: rand(0.5, 1.1), grow: 1.2, color, alpha: 0.8 });
    }

    // Sparks running along a curve
    stream(from, to, color, { n = 220, bend = 1, seconds = 0.7, spread = 0.06 } = {}) {
        const mid = from.clone().lerp(to, 0.5).add(V(0, bend, 0)), curve = new THREE.QuadraticBezierCurve3(from.clone(), mid, to.clone());
        for (let i = 0; i < n; i++) {
            const off = V(rand(-spread, spread), rand(-spread, spread), rand(-spread, spread)), twist = rand(6.3);
            this.sparks.add({ p: from.clone(), delay: i / n * seconds, life: 0.45, size: rand(0.06, 0.2), color, path: (p, u) => {
                curve.getPoint(Math.min(1, u * 1.05), p.p).add(off);
                p.p.y += Math.sin(u * 14 + twist) * 0.05; p.p.x += Math.cos(u * 14 + twist) * 0.05;
            } });
        }
        const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 48, 0.035, 10), new THREE.ShaderMaterial({ ...additive, uniforms: { u: { value: 0 }, color: { value: new THREE.Color(color) } },
            vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
            fragmentShader: 'varying vec2 vUv; uniform float u; uniform vec3 color; void main(){ float head=u*1.9; float a=smoothstep(head,head-.06,vUv.x)*smoothstep(head-.95,head-.2,vUv.x)*(.7+.3*sin(vUv.x*70.-u*60.)); gl_FragColor=vec4((color*1.4+.4)*a,a); }' }));
        this.show(tube, seconds + 0.35, u => { tube.material.uniforms.u.value = u; });
    }

    lightning(from, to, color, seconds = 0.7, jag = 0.35) {
        const group = new THREE.Group(), hot = new THREE.MeshBasicMaterial({ ...additive, color: new THREE.Color(color).multiplyScalar(1.3).addScalar(0.7) }), halo = new THREE.MeshBasicMaterial({ ...additive, color: new THREE.Color(color).multiplyScalar(0.28) });
        let next = 0;
        const bolt = (a, b, width, jagged, depth) => {
            const pts = Array.from({ length: 13 }, (_, i) => { const u = i / 12, k = Math.sin(u * Math.PI) * jagged; return a.clone().lerp(b, u).add(V(rand(-k, k), rand(-k, k), rand(-k, k))); });
            const path = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.05);
            group.add(new THREE.Mesh(new THREE.TubeGeometry(path, 40, width, 5), hot), new THREE.Mesh(new THREE.TubeGeometry(path, 40, width * 4, 6), halo));
            if (depth) for (let i = 0; i < 3; i++) { const s = pts[Math.floor(rand(2, 11))]; bolt(s, s.clone().add(V(rand(-0.7, 0.7), rand(-0.6, 0.7), rand(-0.4, 0.4))), width * 0.55, jagged * 0.4, 0); }
        };
        this.show(group, seconds, (u, t) => {
            hot.opacity = halo.opacity = (1 - u) * rand(0.55, 1);
            if (t < next) return;
            next = t + 0.05;
            group.children.forEach(c => c.geometry.dispose());
            group.clear();
            for (let i = 0; i < 2; i++) bolt(from, to, 0.013, jag, 1);
        });
    }

    // Magic Ward: a shimmering shell. Returns the mesh; the caller fades uniforms.power.
    dome() {
        return new THREE.Mesh(new THREE.SphereGeometry(1, 64, 40), new THREE.ShaderMaterial({ ...additive, side: THREE.DoubleSide, uniforms: { time: { value: 0 }, power: { value: 0 } },
            vertexShader: 'varying vec3 vN,vP,vE; void main(){ vP=position; vec4 mv=modelViewMatrix*vec4(position,1.); vN=normalize(normalMatrix*normal); vE=normalize(-mv.xyz); gl_Position=projectionMatrix*mv; }',
            fragmentShader: `varying vec3 vN,vP,vE; uniform float time,power;
                float hex(vec2 p){ p.x*=1.1547; p.y+=mod(floor(p.x),2.)*.5; p=abs(mod(p,1.)-.5); return abs(max(p.x*1.5+p.y,p.y*2.)-1.); }
                void main(){ float rim=pow(max(0.,1.-abs(dot(normalize(vN),normalize(vE)))),2.4); vec2 q=vec2(atan(vP.x,vP.z)*3.8,vP.y*4.6);
                float edge=smoothstep(.1,.0,hex(q)); float wave=.35+.65*pow(max(0.,.5+.5*sin(vP.y*5.-time*2.4)),4.);
                float a=(rim*1.1+edge*.42*wave)*power; gl_FragColor=vec4(mix(vec3(.15,1.,.5),vec3(.8,1.,.85),rim)*a*1.3,a); }` }));
    }

    // Time Reversal: a clock of light whose hands run backwards
    clock(at, size, seconds, camera) {
        const face = canvasTexture(512, 512, ctx => {
            ctx.translate(256, 256); ctx.strokeStyle = ctx.fillStyle = '#ffd98a'; ctx.shadowColor = '#ffb23c'; ctx.shadowBlur = 12;
            for (const [r, w] of [[240, 6], [222, 2], [150, 2]]) { ctx.lineWidth = w; ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.stroke(); }
            ctx.font = '40px Fell, serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
            ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'].forEach((n, i) => { const a = i / 12 * Math.PI * 2; ctx.save(); ctx.rotate(a); ctx.translate(0, -187); ctx.fillText(n, 0, 0); ctx.restore(); });
        });
        const g = new THREE.Group(), m = () => new THREE.MeshBasicMaterial({ ...additive, color: new THREE.Color(1.8, 1.3, 0.6), side: THREE.DoubleSide });
        const dial = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), Object.assign(m(), { map: face }));
        const hand = (l, w) => { const h = new THREE.Mesh(new THREE.PlaneGeometry(w, l).translate(0, l / 2, 0.01), m()); g.add(h); return h; };
        g.add(dial);
        const long = hand(0.75, 0.045), short = hand(0.48, 0.07);
        g.position.copy(at);
        g.quaternion.copy(camera.quaternion);
        this.show(g, seconds, u => {
            const e = Math.min(1, u * 5) * Math.min(1, (1 - u) * 5);
            g.scale.setScalar(size * (0.6 + 0.4 * e));
            [dial, long, short].forEach(x => { x.material.opacity = e; });
            long.rotation.z = u * u * 40; short.rotation.z = u * u * 7;
            dial.rotation.z = u * 0.7;
        });
    }

    // Puppet Master: threads from the dark, attached to a moving object
    strings(target, seconds) {
        const mat = new THREE.LineBasicMaterial({ ...additive, color: new THREE.Color(2, 0.9, 1.5) }), g = new THREE.Group(), geo = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(24), 3));
        const lines = new THREE.LineSegments(geo, mat), p = V(0, 0, 0);
        lines.frustumCulled = false;
        g.add(lines);
        this.show(g, seconds, (u, t) => {
            const a = geo.attributes.position;
            target.updateWorldMatrix(true, false);
            [[-0.35, 0.5], [0.35, 0.5], [-0.35, -0.5], [0.35, -0.5]].forEach(([x, y], i) => {
                p.set(x, y, 0).applyMatrix4(target.matrixWorld);
                a.setXYZ(i * 2, p.x, p.y, p.z);
                a.setXYZ(i * 2 + 1, p.x * 0.8 + (i - 1.5) * 0.25 + Math.sin(t * 3 + i) * 0.1, 6, p.z - 0.4);
            });
            a.needsUpdate = true;
            mat.opacity = clamp(Math.min(u * 6, (1 - u) * 4), 0, 1);
        });
    }

    // Mystic Vision: a great eye that opens over the deck
    eye(at, size, seconds, camera, color = '#7cc4ff') {
        const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ ...additive, uniforms: { u: { value: 0 }, color: { value: new THREE.Color(color) } },
            vertexShader: 'varying vec2 vUv; void main(){ vUv=uv*2.-1.; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
            fragmentShader: `varying vec2 vUv; uniform float u; uniform vec3 color; ${NOISE}
                void main(){ float open=smoothstep(0.,.22,u)*smoothstep(1.,.82,u); vec2 p=vUv; float lid=.62*open*(1.-p.x*p.x); float in_=smoothstep(0.,.03,lid-abs(p.y));
                float edge=smoothstep(.05,0.,abs(abs(p.y)-lid))*step(abs(p.x),1.); vec2 q=p-vec2(.2*sin(u*9.),0.); float d=length(q),an=atan(q.y,q.x);
                float iris=smoothstep(.5,.46,d)*smoothstep(.15,.2,d)*(.45+.55*n3(vec3(an*9.,d*4.,1.))); float ringy=smoothstep(.03,0.,abs(d-.48));
                float a=(in_*(iris*1.1+ringy*.8+.07)+edge)*smoothstep(0.,.1,u)*smoothstep(1.,.9,u); gl_FragColor=vec4((color*.95+.05)*a,a); }` }));
        m.position.copy(at);
        m.quaternion.copy(camera.quaternion);
        m.scale.setScalar(size);
        this.show(m, seconds, u => { m.material.uniforms.u.value = u; });
    }
}
export { NOISE };
