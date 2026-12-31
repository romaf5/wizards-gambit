// Physical cards: a rounded slab with a painted, gilded front. They can burn away.
import * as THREE from 'three';
import { NOISE } from './effects.js';
import { CARD_H, CARD_W, canvasTexture } from './textures.js';

const slab = (() => {
    const w = CARD_W / 2, h = CARD_H / 2, r = 0.045, s = new THREE.Shape();
    s.moveTo(-w + r, -h); s.lineTo(w - r, -h); s.absarc(w - r, -h + r, r, -Math.PI / 2, 0); s.lineTo(w, h - r); s.absarc(w - r, h - r, r, 0, Math.PI / 2);
    s.lineTo(-w + r, h); s.absarc(-w + r, h - r, r, Math.PI / 2, Math.PI); s.lineTo(-w, -h + r); s.absarc(-w + r, -h + r, r, Math.PI, Math.PI * 1.5);
    return s;
})();
const faceGeometry = new THREE.ShapeGeometry(slab, 6);
{
    const p = faceGeometry.attributes.position, uv = faceGeometry.attributes.uv;
    for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / CARD_W + 0.5, p.getY(i) / CARD_H + 0.5);
}
const edgeGeometry = new THREE.ExtrudeGeometry(slab, { depth: 0.01, bevelEnabled: false, curveSegments: 6 }).translate(0, 0, -0.005);

function paper(maps, burn) {
    const m = new THREE.MeshPhysicalMaterial({
        map: maps?.map ?? null, emissiveMap: maps?.map ?? null, emissive: '#fff', emissiveIntensity: maps ? 0.3 : 0,
        metalnessMap: maps?.metal ?? null, roughnessMap: maps?.metal ?? null, metalness: maps ? 1 : 0, roughness: 0.9, clearcoat: maps ? 0.1 : 0, clearcoatRoughness: 0.6, specularIntensity: 0.3, color: maps ? '#fff' : '#d8c49a'
    });
    m.onBeforeCompile = s => {
        s.uniforms.uBurn = burn;
        s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vB;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvB=position;');
        s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nuniform float uBurn; varying vec3 vB; ${NOISE}`)
            .replace('#include <opaque_fragment>', `#include <opaque_fragment>
                if(uBurn>0.){ float b=n3(vB*7.)*.65+n3(vB*21.)*.35-(uBurn*1.35-.2); if(b<0.) discard;
                  gl_FragColor.rgb=mix(vec3(6.,1.6,.25),gl_FragColor.rgb*smoothstep(0.,.22,b),smoothstep(0.,.055,b)); }`);
    };
    m.customProgramCacheKey = () => 'card';
    return m;
}

export class Card {
    static maps = null;
    static all = new Set();

    static use(maps) {
        Card.maps = maps;
        Card.all.forEach(c => { c.build(); c.setValue(c.value); });
    }

    constructor() {
        this.g = new THREE.Group();
        this.burn = { value: 0 };
        this.value = null;
        Card.all.add(this);
        this.build();
    }

    build() {
        this.g.clear();
        this.front = new THREE.Mesh(faceGeometry, paper(Card.maps?.back, this.burn));
        this.back = new THREE.Mesh(faceGeometry, paper(Card.maps?.back, this.burn));
        this.front.position.z = 0.006;
        this.back.position.z = -0.006;
        this.back.rotation.y = Math.PI;
        const edge = new THREE.Mesh(edgeGeometry, paper(null, this.burn));
        this.g.add(this.front, this.back, edge);
        this.g.traverse(m => { m.castShadow = m.receiveShadow = m.isMesh; });
    }

    setValue(v) {
        this.value = v;
        const maps = Card.maps?.[v ?? 'back'];
        if (!maps) return;
        const m = this.front.material;
        m.map = m.emissiveMap = maps.map;
        m.metalnessMap = m.roughnessMap = maps.metal;
    }

    set glow(v) { this.front.material.emissiveIntensity = v; }

    remove() {
        this.g.removeFromParent();
        this.g.traverse(m => m.material?.dispose());
        Card.all.delete(this);
        this.gone = true;
    }
}

// The draw pile
export function deckMesh() {
    const sides = canvasTexture(64, 256, (ctx, w, h) => {
        for (let y = 0; y < h; y += 4) { ctx.fillStyle = y % 8 ? '#8d7443' : '#f0dfb6'; ctx.fillRect(0, y, w, 4); }
    });
    const side = new THREE.MeshStandardMaterial({ map: sides, roughness: 0.9 });
    const box = new THREE.Mesh(new THREE.BoxGeometry(CARD_W * 0.985, CARD_H * 0.985, 1).translate(0, 0, 0.5), side);
    const top = new Card();
    const g = new THREE.Group();
    g.add(box, top.g);
    top.g.rotation.y = Math.PI;
    box.castShadow = box.receiveShadow = true;
    g.rotation.x = -Math.PI / 2;
    return { g, set(size) { const h = Math.max(0.001, size * 0.017); box.scale.z = h; top.g.position.z = h + 0.006; g.visible = size > 0; this.height = h; }, height: 0 };
}
