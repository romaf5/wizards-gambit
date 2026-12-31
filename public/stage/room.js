// The tower: stone walls, moonlit window, shelves, hearth, floating candles, and the round table.
import * as THREE from 'three';
import { canvasTexture, circleTexture, clamp, rand, skyTexture, stoneTexture, tableTexture } from './textures.js';

export const TABLE_R = 3.3;
const std = o => new THREE.MeshStandardMaterial({ roughness: 0.75, ...o });
const mesh = (geometry, material, x = 0, y = 0, z = 0) => {
    const m = new THREE.Mesh(geometry, material);
    m.position.set(x, y, z);
    return m;
};

const FLAME = `
    float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
        #define H(q) fract(sin(dot(q,vec2(127.1,311.7)))*43758.5453)
        return mix(mix(H(i),H(i+vec2(1,0)),f.x),mix(H(i+vec2(0,1)),H(i+vec2(1,1)),f.x),f.y); }`;

export const flameMaterial = () => new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { time: { value: 0 } },
    vertexShader: `varying vec2 vUv; varying float vSeed;
        void main(){ vUv=uv; vec4 p=vec4(0,0,0,1); vec3 s=vec3(1);
        #ifdef USE_INSTANCING
            p=instanceMatrix*p; s=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),1.);
        #endif
        vSeed=p.x*7.3+p.z*3.1; vec4 mv=modelViewMatrix*p; mv.xy+=position.xy*s.xy; gl_Position=projectionMatrix*mv; }`,
    fragmentShader: `varying vec2 vUv; varying float vSeed; uniform float time; ${FLAME}
        void main(){ vec2 p=vec2(vUv.x-.5,vUv.y); float t=time*2.2+vSeed;
            p.x+=(n(vec2(vUv.y*3.-t,t*.6))-.5)*.34*vUv.y;
            float w=.2*sqrt(clamp(vUv.y*5.,0.,1.))*pow(max(0.,1.-vUv.y*1.1),.62)+.0005;
            float d=smoothstep(w,w*.25,abs(p.x))*step(vUv.y,.9); float core=smoothstep(w*.6,0.,abs(p.x))*(1.-vUv.y);
            vec3 c=mix(vec3(1.,.32,.05),vec3(1.,.82,.45),core)*d*2.6; c+=vec3(.1,.2,.9)*smoothstep(.12,.0,vUv.y)*d*.5;
            gl_FragColor=vec4(c,d); }`
});

const fireMaterial = () => new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { time: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `varying vec2 vUv; uniform float time; ${FLAME}
        void main(){ vec2 p=vUv*vec2(4.,2.4); p.y-=time*1.7; float f=n(p)*.55+n(p*2.1+4.)*.3+n(p*4.3)*.15;
            float shape=(1.-vUv.y)*smoothstep(0.,.25,vUv.x)*smoothstep(1.,.75,vUv.x);
            float v=smoothstep(.32,.95,f*.75+shape*.72-.12); vec3 c=mix(vec3(1.,.16,.02),vec3(1.,.8,.3),v)*v*2.4; gl_FragColor=vec4(c,v); }`
});

function candleStick(height) {
    const g = new THREE.Group();
    const wax = std({ color: '#f1dfba', roughness: 0.5, emissive: '#ff9a3c', emissiveIntensity: 0.22 });
    const body = mesh(new THREE.CylinderGeometry(0.075, 0.085, height, 20), wax, 0, height / 2 + 0.05);
    g.add(body);
    for (let i = 0; i < 6; i++) { // drips
        const a = rand(6.3), l = rand(0.06, height * 0.6);
        g.add(mesh(new THREE.CapsuleGeometry(0.02, l, 4, 8), wax, Math.cos(a) * 0.075, height + 0.04 - l / 2, Math.sin(a) * 0.075));
    }
    const brass = std({ color: '#c99136', metalness: 1, roughness: 0.32 });
    g.add(mesh(new THREE.CylinderGeometry(0.2, 0.15, 0.05, 32), brass, 0, 0.025));
    g.traverse(m => { m.castShadow = m.isMesh; });
    return g;
}

function bottle(color, s = 1) {
    const g = new THREE.Group();
    const profile = [[0, 0], [0.2, 0], [0.26, 0.1], [0.24, 0.28], [0.09, 0.42], [0.07, 0.6], [0.09, 0.62]].map(p => new THREE.Vector2(...p));
    const glass = new THREE.MeshPhysicalMaterial({ color: '#dff3f0', roughness: 0.05, transparent: true, opacity: 0.28, clearcoat: 1, side: THREE.DoubleSide, depthWrite: false });
    const liquid = std({ color, emissive: color, emissiveIntensity: 0.5, roughness: 0.2 });
    g.add(mesh(new THREE.LatheGeometry([[0, 0.02], [0.18, 0.02], [0.23, 0.1], [0.215, 0.25], [0, 0.25]].map(p => new THREE.Vector2(...p)), 24), liquid));
    g.add(new THREE.Mesh(new THREE.LatheGeometry(profile, 24), glass));
    g.add(mesh(new THREE.CylinderGeometry(0.075, 0.065, 0.12, 12), std({ color: '#8a5a30' }), 0, 0.66));
    g.scale.setScalar(s);
    g.userData.liquid = liquid;
    return g;
}

function openBook() {
    const g = new THREE.Group();
    const page = canvasTexture(256, 340, (ctx, w, h) => {
        ctx.fillStyle = '#ead9b2'; ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = 'rgba(70,40,20,.65)'; ctx.lineWidth = 3;
        for (let y = 40; y < h - 24; y += 17) {
            if (y > 120 && y < 210) continue;
            ctx.beginPath(); ctx.moveTo(26, y);
            for (let x = 26; x < w - rand(26, 60); x += 6) ctx.lineTo(x, y + rand(-3, 3));
            ctx.stroke();
        }
        ctx.beginPath(); ctx.arc(w / 2, 165, 36, 0, 7); ctx.moveTo(w / 2, 128); ctx.lineTo(w / 2 + 31, 183); ctx.lineTo(w / 2 - 31, 183); ctx.closePath(); ctx.stroke();
    });
    for (const side of [-1, 1]) {
        const geo = new THREE.PlaneGeometry(0.62, 0.84, 12, 1), p = geo.attributes.position;
        for (let i = 0; i < p.count; i++) {
            const t = (p.getX(i) * side + 0.31) / 0.62;
            p.setZ(i, 0.1 * Math.max(0, Math.sin(clamp(t * 1.25, 0, 1) * Math.PI)) ** 0.7 * (1 - t * 0.4) + 0.05);
        }
        geo.computeVertexNormals();
        const leaf = new THREE.Mesh(geo, std({ map: page, side: THREE.DoubleSide, roughness: 0.9 }));
        leaf.rotation.x = -Math.PI / 2;
        leaf.position.x = side * 0.31;
        g.add(leaf);
    }
    g.add(mesh(new THREE.BoxGeometry(1.32, 0.04, 0.9), std({ color: '#5b1f2b' }), 0, 0.02));
    g.traverse(m => { m.castShadow = m.receiveShadow = m.isMesh; });
    return g;
}

export function buildRoom(scene) {
    const ticking = [];
    const animate = f => ticking.push(f);

    // --- walls and floor
    const stone = std({ map: stoneTexture(false), bumpMap: stoneTexture(true), bumpScale: 5, roughness: 0.95, side: THREE.BackSide });
    const wall = mesh(new THREE.CylinderGeometry(8.4, 8.4, 11, 64, 1, true), stone, 0, 2.4, 0.6);
    wall.receiveShadow = true;
    scene.add(wall);
    scene.add(mesh(new THREE.CylinderGeometry(8.4, 8.4, 0.1, 48), std({ color: '#2a1a18' }), 0, -2.6, 0.6));
    const beam = std({ color: '#3a2116', roughness: 0.9 });
    for (let i = 0; i < 7; i++) {
        const b = mesh(new THREE.BoxGeometry(0.34, 0.42, 16), beam, 0, 6.5, 0);
        b.rotation.y = i / 7 * Math.PI;
        scene.add(b);
    }

    // --- the window
    const arch = (w, h) => {
        const s = new THREE.Shape();
        s.moveTo(-w, 0); s.lineTo(-w, h - w); s.absarc(0, h - w, w, Math.PI, 0, true); s.lineTo(w, 0); s.closePath();
        return s;
    };
    const win = new THREE.Group();
    win.position.set(0, 0.1, -7.35);
    const skyGeo = new THREE.ShapeGeometry(arch(1.75, 5), 32), uv = skyGeo.attributes.uv, pos = skyGeo.attributes.position;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, pos.getX(i) / 3.5 + 0.5, pos.getY(i) / 5);
    win.add(new THREE.Mesh(skyGeo, new THREE.MeshBasicMaterial({ map: skyTexture(), color: new THREE.Color(1.25, 1.25, 1.4), fog: false })));
    const frameShape = arch(2.15, 5.4);
    frameShape.holes.push(arch(1.75, 5));
    const surround = new THREE.Mesh(new THREE.ExtrudeGeometry(frameShape, { depth: 0.5, bevelSegments: 3, bevelSize: 0.06, bevelThickness: 0.06, curveSegments: 32 }), std({ color: '#8b7a78', bumpMap: stone.bumpMap, bumpScale: 2 }));
    surround.position.z = -0.1;
    win.add(surround);
    const lead = std({ color: '#241a18', roughness: 0.6 });
    win.add(mesh(new THREE.BoxGeometry(0.09, 5, 0.1), lead, 0, 2.5, 0.06), mesh(new THREE.BoxGeometry(3.5, 0.08, 0.1), lead, 0, 1.6, 0.06), mesh(new THREE.BoxGeometry(3.5, 0.08, 0.1), lead, 0, 3.2, 0.06));
    scene.add(win);

    // moonbeams through the panes
    const rayMat = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { time: { value: 0 } },
        vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
        fragmentShader: `varying vec2 vUv; uniform float time; ${FLAME}
            void main(){ float a=smoothstep(0.,.3,vUv.x)*smoothstep(1.,.7,vUv.x)*smoothstep(0.,.55,vUv.y)*smoothstep(1.,.86,vUv.y);
            a*=.55+.45*n(vec2(vUv.x*7.+time*.08,vUv.y*1.4-time*.05)); gl_FragColor=vec4(vec3(.45,.62,1.)*a*.17,a); }`
    });
    for (let i = 0; i < 4; i++) {
        const ray = mesh(new THREE.PlaneGeometry(1.1 + i * 0.25, 8), rayMat, -1.15 + i * 0.75, 1.9, -4.4);
        ray.rotation.set(0.85, 0, -0.12 + i * 0.05);
        scene.add(ray);
    }
    animate(t => { rayMat.uniforms.time.value = t; });

    // --- shelves with books and potions, on the curve of the wall
    const spines = ['#7a2b2b', '#2f5570', '#4d6b3a', '#8a6a2c', '#5a3a6e', '#93532a', '#33404f', '#6e2f4a'];
    const places = [];
    const potions = ['#4dff9d', '#ff69b8', '#5ab4ff', '#ff9d3c', '#b478ff', '#3cf0dc', '#ff5340'];
    for (const side of [-1, 1]) for (const y of [0.15, 1.75, 3.35]) {
        const mid = side * 0.78, R = 7.75;
        for (let i = 0; i < 6; i++) { // plank, in short straight pieces
            const a = mid + (i - 2.5) * 0.15;
            const p = mesh(new THREE.BoxGeometry(1.22, 0.1, 0.62), beam, Math.sin(a) * R, y, 0.6 - Math.cos(a) * R);
            p.rotation.y = -a;
            scene.add(p);
        }
        for (let a = mid - 0.42; a < mid + 0.42;) {
            if (Math.random() < 0.16) {
                const b = bottle(potions[places.length % 7], rand(0.9, 1.35));
                b.position.set(Math.sin(a + 0.035) * R, y + 0.05, 0.6 - Math.cos(a + 0.035) * R);
                scene.add(b);
                const base = rand(0.35, 0.6), speed = rand(0.6, 1.6);
                animate(t => { b.userData.liquid.emissiveIntensity = base + 0.15 * Math.sin(t * speed + a * 9); });
                a += 0.075;
            } else {
                const w = rand(0.1, 0.2);
                places.push({ a: a + w / 2 / R, R, y, w, h: rand(0.72, 1.15), lean: Math.random() < 0.1 ? 0.2 : 0 });
                a += (w + 0.008) / R + (Math.random() < 0.08 ? 0.03 : 0);
            }
        }
    }
    const books = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), std({ roughness: 0.65 }), places.length);
    const o = new THREE.Object3D();
    places.forEach((b, i) => {
        o.position.set(Math.sin(b.a) * b.R, b.y + 0.05 + b.h / 2, 0.6 - Math.cos(b.a) * b.R);
        o.rotation.set(0, -b.a, b.lean);
        o.scale.set(b.w, b.h, 0.45);
        o.updateMatrix();
        books.setMatrixAt(i, o.matrix);
        books.setColorAt(i, new THREE.Color(spines[Math.floor(rand(8))]).multiplyScalar(rand(0.6, 1.3)));
    });
    scene.add(books);

    // --- hanging banners beside the window
    const banner = canvasTexture(256, 640, (ctx, w, h) => {
        const g = ctx.createLinearGradient(0, 0, w, 0);
        g.addColorStop(0, '#4d1020'); g.addColorStop(0.5, '#8a1f35'); g.addColorStop(1, '#4d1020');
        ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = '#d9a548'; ctx.lineWidth = 8; ctx.strokeRect(14, -20, w - 28, h);
        ctx.fillStyle = '#e8bd62'; ctx.font = '200px serif'; ctx.textAlign = 'center';
        ctx.beginPath(); ctx.arc(w / 2, 250, 66, 0, 7); ctx.fill();
        ctx.fillStyle = '#7a1b2f'; ctx.beginPath(); ctx.arc(w / 2 + 26, 236, 56, 0, 7); ctx.fill();
    });
    for (const side of [-1, 1]) {
        const cloth = new THREE.Mesh(new THREE.PlaneGeometry(1.05, 2.9, 10, 16), std({ map: banner, side: THREE.DoubleSide, roughness: 1 }));
        cloth.position.set(side * 2.95, 3.3, -6.7);
        cloth.rotation.y = -side * 0.42;
        const p = cloth.geometry.attributes.position, rest = p.array.slice();
        animate(t => {
            for (let i = 0; i < p.count; i++) p.setZ(i, 0.09 * Math.sin(rest[i * 3] * 6 + t * 0.9 + side) * (1.45 - rest[i * 3 + 1]) / 2);
            p.needsUpdate = true;
        });
        scene.add(cloth);
    }

    // --- candles floating under the roof
    const count = 34, wax = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.05, 0.055, 0.42, 10), std({ color: '#f5e4c0', emissive: '#ff9a3c', emissiveIntensity: 0.5 }), count);
    const flameMat = flameMaterial();
    const flames = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0), flameMat, count + 3);
    flames.frustumCulled = wax.frustumCulled = false;
    const floating = Array.from({ length: count }, () => {
        const a = rand(-1.35, 1.35), r = rand(3.2, 7);
        return { x: Math.sin(a) * r, z: -Math.cos(a) * r + 0.4, y: rand(2.9, 5.6), p: rand(6.3) };
    });
    const lit = [];
    animate(t => {
        flameMat.uniforms.time.value = t;
        o.rotation.set(0, 0, 0);
        floating.forEach((c, i) => {
            const y = c.y + Math.sin(t * 0.6 + c.p) * 0.12;
            o.scale.setScalar(1);
            o.position.set(c.x, y, c.z); o.updateMatrix(); wax.setMatrixAt(i, o.matrix);
            o.position.y += 0.2; o.scale.set(0.3, 0.36, 1); o.updateMatrix(); flames.setMatrixAt(i, o.matrix);
        });
        lit.forEach((p, i) => { o.position.copy(p); o.scale.set(0.4, 0.5, 1); o.updateMatrix(); flames.setMatrixAt(count + i, o.matrix); });
        wax.instanceMatrix.needsUpdate = flames.instanceMatrix.needsUpdate = true;
    });
    scene.add(wax, flames);

    // --- the table
    const table = new THREE.Group();
    const top = mesh(new THREE.CylinderGeometry(TABLE_R, TABLE_R - 0.06, 0.16, 96), [
        std({ color: '#54301a' }), new THREE.MeshPhysicalMaterial({ map: tableTexture(), roughness: 0.5, clearcoat: 0.35, clearcoatRoughness: 0.35 }), beam], 0, -0.08);
    top.receiveShadow = true;
    const rim = mesh(new THREE.TorusGeometry(TABLE_R, 0.075, 12, 128), std({ color: '#c38b35', metalness: 1, roughness: 0.35 }), 0, -0.05);
    rim.rotation.x = Math.PI / 2;
    table.add(top, rim, mesh(new THREE.CylinderGeometry(0.7, 1.3, 2.5, 24), beam, 0, -1.4));
    const magic = new THREE.MeshBasicMaterial({ map: circleTexture(), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, color: '#ffb861' });
    const circle = mesh(new THREE.PlaneGeometry(2.9, 2.9), magic, 0, 0.012, 0.1);
    circle.rotation.x = -Math.PI / 2;
    table.add(circle);

    const spots = [[-2.55, 0.62, 0.42], [2.62, 0.5, 0.3], [2.3, 0.9, 0.62]];
    spots.forEach(([x, z, h]) => {
        const c = candleStick(h);
        c.position.set(x, 0, z);
        table.add(c);
        lit.push(new THREE.Vector3(x, h + 0.07, z));
    });
    const book = openBook();
    book.position.set(-2.1, 0, 1.55);
    book.rotation.y = 0.55;
    const brew = bottle('#4dff9d', 0.75);
    brew.position.set(-2.75, 0, -0.1);
    table.add(book, brew);
    const coin = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.075, 0.075, 0.018, 20), std({ color: '#e0a93c', metalness: 1, roughness: 0.3 }), 16);
    for (let i = 0; i < 16; i++) {
        o.scale.setScalar(1);
        o.position.set(2.2 + rand(-0.26, 0.26), 0.01 + (i % 4) * 0.018, 1.62 + rand(-0.22, 0.22));
        o.rotation.set(rand(-0.06, 0.06), rand(6), rand(-0.06, 0.06));
        o.updateMatrix();
        coin.setMatrixAt(i, o.matrix);
    }
    coin.castShadow = true;
    table.add(coin);
    scene.add(table);

    // --- light
    scene.add(new THREE.HemisphereLight('#8a8fd0', '#5a2d1a', 1.0));
    const key = new THREE.SpotLight('#ffb870', 62, 16, 0.86, 0.7, 1.7);
    key.position.set(-0.8, 5.6, 2.6);
    key.target.position.set(0, 0, -1.2);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.03;
    key.shadow.radius = 5;
    const moon = new THREE.SpotLight('#7ea2ff', 48, 18, 0.5, 0.8, 1.5);
    moon.position.set(1.4, 5.2, -7);
    moon.target.position.set(0, 0, 0);
    const left = new THREE.PointLight('#ff9a45', 9, 7, 1.6), right = new THREE.PointLight('#ff9a45', 9, 7, 1.6);
    left.position.set(-2.55, 0.95, 0.75);
    right.position.set(2.5, 1.1, 0.8);
    const face = new THREE.PointLight('#ffc890', 8, 9, 1.4); // on the faces, from the middle of the table
    face.position.set(0, 1.5, 1.1);
    const spell = new THREE.PointLight('#ffffff', 0, 12, 1.4); // the spell being cast
    spell.position.set(0, 1.4, 0.2);
    const hearthL = new THREE.PointLight('#ff6a24', 40, 11, 1.7);
    hearthL.position.set(-6.2, 0.2, 1.4);
    scene.add(key, key.target, moon, moon.target, left, right, face, spell, hearthL);
    animate(t => {
        const f = s => 0.86 + 0.14 * Math.sin(t * 9.1 + s) * Math.sin(t * 5.3 + s * 2) + 0.05 * Math.sin(t * 23 + s);
        left.intensity = 4.2 * f(0);
        right.intensity = 4.2 * f(2);
        key.intensity = 62 * (0.94 + 0.06 * f(4));
        hearthL.intensity = 40 * f(6);
    });
    for (const [x, y, z, color] of [[-4.6, 2.6, -4, '#ff9a4a'], [4.6, 2.6, -4, '#ff9a4a'], [5.6, 0.4, 1, '#8a5aff']]) { // on the shelves
        const l = new THREE.PointLight(color, 16, 8, 1.6);
        l.position.set(x, y, z);
        scene.add(l);
    }
    const fire = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 1.7), fireMaterial());
    fire.position.set(-6.7, -0.4, -0.4);
    fire.rotation.y = 1.25;
    scene.add(fire);
    animate(t => { fire.material.uniforms.time.value = t; });

    // Circle and spell light follow one level, 0 (asleep) to 1 (casting)
    const glow = { level: 0, color: new THREE.Color('#ffb861'), target: 0 };
    const ember = new THREE.Color('#ffb861');
    animate((t, dt) => {
        glow.level += (glow.target - glow.level) * Math.min(1, dt * 7);
        const l = glow.level;
        magic.color.copy(ember).lerp(glow.color, clamp(l * 2, 0, 1)).multiplyScalar(0.2 + 0.05 * Math.sin(t * 1.3) + l * 0.9);
        circle.rotation.z = t * 0.04 + l * 0.4;
        spell.color.copy(glow.color);
        spell.intensity = l * 17;
    });
    return { tick: (t, dt) => ticking.forEach(f => f(t, dt)), glow, key };
}
