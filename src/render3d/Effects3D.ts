import { cosmeticRandom } from '../core/DeterministicRandom';
import * as THREE from 'three';

/**
 * World-space combat effects for the 3D renderer:
 *  - GPU particles: one InstancedMesh of billboard quads per blend mode, fed by a ring buffer.
 *    The CPU only writes a slot when a particle is born; the vertex shader integrates
 *    position, gravity, drag, growth and fade from the birth time.
 *  - Instanced projectiles (arrows, cannon balls, magic orbs) oriented by velocity.
 *  - Impact bursts when a projectile disappears.
 *
 * World axes match ObliqueCamera: X = map x, Y = height, Z = map y.
 */

export const ParticleKind = { Spark: 0, Dust: 1, Smoke: 2, Fire: 3, Explosion: 4, Magic: 5 } as const;
export type ParticleKind = typeof ParticleKind[keyof typeof ParticleKind];

interface KindPreset { gravity: number; drag: number; growth: number; additive: boolean }

/** gravity in px/s² (negative = rises), drag in 1/s, growth = size multiplier at end of life. */
export const KIND_PRESETS: Record<ParticleKind, KindPreset> = {
    [ParticleKind.Spark]: { gravity: 520, drag: 1.5, growth: 0.4, additive: true },
    [ParticleKind.Dust]: { gravity: 60, drag: 3.0, growth: 2.2, additive: false },
    [ParticleKind.Smoke]: { gravity: -24, drag: 1.2, growth: 3.0, additive: false },
    [ParticleKind.Fire]: { gravity: -70, drag: 2.0, growth: 0.6, additive: true },
    [ParticleKind.Explosion]: { gravity: 0, drag: 4.0, growth: 2.6, additive: true },
    [ParticleKind.Magic]: { gravity: -40, drag: 2.5, growth: 0.3, additive: true },
};

/** Floats per particle in each attribute. */
const P0 = 4;   // x, h, y, birth
const VEL = 4;  // vx, vh, vy, life
const PRM = 4;  // size, gravity, drag, growth
const COL = 4;  // r, g, b, kind

/**
 * Fixed-size ring of particle slots backed by typed arrays (no WebGL needed, so it is unit-testable).
 * Emitting overwrites the oldest slot; `dirtyStart/dirtyCount` track what to upload this frame.
 */
export class ParticleRing {
    readonly capacity: number;
    readonly p0: Float32Array;
    readonly vel: Float32Array;
    readonly prm: Float32Array;
    readonly col: Float32Array;
    head = 0;
    /** Total particles ever emitted (handy for tests and stats). */
    emitted = 0;
    private dirtyLo = Infinity;
    private dirtyHi = -1;
    private wrapped = false;

    constructor(capacity: number) {
        this.capacity = capacity;
        this.p0 = new Float32Array(capacity * P0);
        this.vel = new Float32Array(capacity * VEL);
        this.prm = new Float32Array(capacity * PRM);
        this.col = new Float32Array(capacity * COL);
        // Start every slot dead (born far in the past with zero life).
        for (let i = 0; i < capacity; i++) this.p0[i * P0 + 3] = -1e6;
    }

    emit(kind: ParticleKind, x: number, h: number, y: number, vx: number, vh: number, vy: number,
        color: number, size: number, life: number, time: number): number {
        const i = this.head;
        const preset = KIND_PRESETS[kind];
        let o = i * P0;
        this.p0[o] = x; this.p0[o + 1] = h; this.p0[o + 2] = y; this.p0[o + 3] = time;
        o = i * VEL;
        this.vel[o] = vx; this.vel[o + 1] = vh; this.vel[o + 2] = vy; this.vel[o + 3] = Math.max(0.05, life);
        o = i * PRM;
        this.prm[o] = size; this.prm[o + 1] = preset.gravity; this.prm[o + 2] = preset.drag; this.prm[o + 3] = preset.growth;
        o = i * COL;
        this.col[o] = ((color >> 16) & 255) / 255;
        this.col[o + 1] = ((color >> 8) & 255) / 255;
        this.col[o + 2] = (color & 255) / 255;
        this.col[o + 3] = kind;

        if (i < this.dirtyLo) this.dirtyLo = i;
        if (i > this.dirtyHi) this.dirtyHi = i;
        this.head = (i + 1) % this.capacity;
        if (this.head === 0) this.wrapped = true;
        this.emitted++;
        return i;
    }

    /** Slot range written since the last call, or null. A wrap within one frame uploads everything. */
    takeDirty(): { start: number; count: number } | null {
        if (this.dirtyHi < 0) return null;
        const r = this.wrapped && this.emittedSinceTake() >= this.capacity
            ? { start: 0, count: this.capacity }
            : { start: this.dirtyLo, count: this.dirtyHi - this.dirtyLo + 1 };
        this.dirtyLo = Infinity;
        this.dirtyHi = -1;
        this.wrapped = false;
        this.lastTakeEmitted = this.emitted;
        return r;
    }

    private lastTakeEmitted = 0;
    private emittedSinceTake() { return this.emitted - this.lastTakeEmitted; }

    /** Is slot i still visible at `time`? (CPU mirror of the shader's culling.) */
    alive(i: number, time: number): boolean {
        const t = time - this.p0[i * P0 + 3];
        return t >= 0 && t < this.vel[i * VEL + 3];
    }

    /** CPU mirror of the shader integration (used by tests). */
    positionAt(i: number, time: number, out: { x: number; h: number; y: number }) {
        const t = time - this.p0[i * P0 + 3];
        const d = this.prm[i * PRM + 2];
        const f = d > 0 ? (1 - Math.exp(-d * t)) / d : t;
        out.x = this.p0[i * P0] + this.vel[i * VEL] * f;
        out.h = Math.max(0, this.p0[i * P0 + 1] + this.vel[i * VEL + 1] * f - 0.5 * this.prm[i * PRM + 1] * t * t);
        out.y = this.p0[i * P0 + 2] + this.vel[i * VEL + 2] * f;
        return out;
    }
}

const PARTICLE_VERT = /* glsl */`
attribute vec4 iP0;
attribute vec4 iVel;
attribute vec4 iPrm;
attribute vec4 iCol;
uniform float uTime;
uniform vec2 uPxToClip;
varying vec2 vUv;
varying vec3 vColor;
varying float vFade;
varying float vKind;
varying float vAge;
void main() {
    float t = uTime - iP0.w;
    float life = iVel.w;
    if (t < 0.0 || t >= life) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
    float a = t / life;
    float d = iPrm.z;
    float f = d > 0.0 ? (1.0 - exp(-d * t)) / d : t;
    vec3 p = iP0.xyz + iVel.xyz * f;
    p.y -= 0.5 * iPrm.y * t * t;
    p.y = max(p.y, 0.5);
    vec4 clip = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
    float size = iPrm.x * mix(1.0, iPrm.w, a);
    clip.xy += position.xy * size * uPxToClip * clip.w;
    gl_Position = clip;
    vUv = position.xy;
    vColor = iCol.rgb;
    vKind = iCol.a;
    vAge = a;
    vFade = 1.0 - a;
}
`;

const PARTICLE_FRAG = /* glsl */`
varying vec2 vUv;
varying vec3 vColor;
varying float vFade;
varying float vKind;
varying float vAge;
void main() {
    float r = length(vUv) * 2.0;
    if (r > 1.0) discard;
    float soft = 1.0 - smoothstep(0.35, 1.0, r);
    vec3 c = vColor;
    float alpha = soft * vFade;
    if (vKind > 2.5 && vKind < 4.5) {
        // Fire / explosion: white-hot core cooling towards the base colour, then soot.
        c = mix(vec3(1.0, 0.95, 0.75), vColor, smoothstep(0.0, 0.45, vAge));
        c = mix(c, vec3(0.25, 0.2, 0.18), smoothstep(0.6, 1.0, vAge));
        alpha *= 1.2;
    } else if (vKind > 0.5 && vKind < 2.5) {
        // Dust / smoke: soft, translucent puffs.
        alpha *= 0.55;
    } else {
        // Sparks / magic: bright core.
        c += (1.0 - r) * 0.6;
    }
    gl_FragColor = vec4(c, clamp(alpha, 0.0, 1.0));
}
`;

/** One blend mode worth of GPU particles. */
class ParticleLayer {
    readonly ring: ParticleRing;
    readonly mesh: THREE.InstancedMesh;
    readonly material: THREE.ShaderMaterial;
    private attrs: THREE.InstancedBufferAttribute[];

    constructor(capacity: number, additive: boolean, uniforms: Record<string, THREE.IUniform>) {
        this.ring = new ParticleRing(capacity);
        const geo = new THREE.PlaneGeometry(1, 1);
        const mk = (arr: Float32Array) => {
            const a = new THREE.InstancedBufferAttribute(arr, 4);
            a.setUsage(THREE.DynamicDrawUsage);
            return a;
        };
        this.attrs = [mk(this.ring.p0), mk(this.ring.vel), mk(this.ring.prm), mk(this.ring.col)];
        geo.setAttribute('iP0', this.attrs[0]);
        geo.setAttribute('iVel', this.attrs[1]);
        geo.setAttribute('iPrm', this.attrs[2]);
        geo.setAttribute('iCol', this.attrs[3]);
        this.material = new THREE.ShaderMaterial({
            vertexShader: PARTICLE_VERT,
            fragmentShader: PARTICLE_FRAG,
            uniforms,
            transparent: true,
            depthWrite: false,
            blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
        });
        this.mesh = new THREE.InstancedMesh(geo, this.material, capacity);
        this.mesh.frustumCulled = false;
        this.mesh.castShadow = false;
        this.mesh.receiveShadow = false;
        this.mesh.renderOrder = additive ? 3 : 2;
        this.mesh.instanceMatrix.setUsage(THREE.StaticDrawUsage);
    }

    upload() {
        const d = this.ring.takeDirty();
        if (!d) return;
        for (const a of this.attrs) {
            a.clearUpdateRanges();
            a.addUpdateRange(d.start * 4, d.count * 4);
            a.needsUpdate = true;
        }
    }

    dispose() {
        this.mesh.geometry.dispose();
        this.material.dispose();
        this.mesh.dispose();
    }
}

export const ProjectileShape = { Arrow: 0, Ball: 1, Orb: 2 } as const;
export type ProjectileShape = typeof ProjectileShape[keyof typeof ProjectileShape];

/** Which mesh a projectile entity uses. */
export function projectileShape(unitType: number, damageType: number): ProjectileShape {
    if (unitType === 14 || unitType === 55) return ProjectileShape.Ball;
    if (damageType === 2) return ProjectileShape.Orb;
    if (damageType === 3) return ProjectileShape.Ball;
    return ProjectileShape.Arrow;
}

export function isProjectileType(unitType: number): boolean {
    return unitType === 3 || unitType === 14 || unitType === 55;
}

/** Classifies a legacy 2D particle colour into a 3D particle kind. */
export function kindFromColor(color: number, vy: number): ParticleKind {
    const r = (color >> 16) & 255, g = (color >> 8) & 255, b = color & 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    const sat = max === 0 ? 0 : (max - min) / max;
    if (sat < 0.25) return vy < 0 ? ParticleKind.Smoke : ParticleKind.Dust;
    if (r >= g && g >= b && r > 150 && b < 120) return ParticleKind.Fire;   // reds, oranges, yellows
    if (b > r || (g > r && b > 90)) return ParticleKind.Magic;              // blues, purples, cyans
    return ParticleKind.Spark;
}

function buildArrowGeometry(): THREE.BufferGeometry {
    const shaft = new THREE.CylinderGeometry(0.035, 0.035, 0.85, 5);
    shaft.rotateX(Math.PI / 2);
    shaft.translate(0, 0, -0.075);
    const head = new THREE.ConeGeometry(0.09, 0.2, 5);
    head.rotateX(Math.PI / 2);
    head.translate(0, 0, 0.42);
    const fletch = new THREE.BoxGeometry(0.16, 0.012, 0.16);
    fletch.translate(0, 0, -0.42);
    // Unit length along +Z; scaled per instance.
    return mergeSimple([shaft, head, fletch]);
}

/** Minimal non-indexed merge (avoids pulling in BufferGeometryUtils). */
function mergeSimple(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
    const pos: number[] = [], nor: number[] = [];
    for (const p of parts) {
        const g = p.index ? p.toNonIndexed() : p;
        pos.push(...(g.getAttribute('position').array as Float32Array));
        nor.push(...(g.getAttribute('normal').array as Float32Array));
        if (g !== p) g.dispose();
        p.dispose();
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    return out;
}

class ProjectileBatch {
    mesh: THREE.InstancedMesh;
    count = 0;
    private capacity: number;

    private scene: THREE.Scene;

    constructor(geo: THREE.BufferGeometry, mat: THREE.MeshStandardMaterial, capacity: number, scene: THREE.Scene) {
        this.scene = scene;
        this.capacity = capacity;
        this.mesh = this.make(geo, mat, capacity);
    }

    private make(geo: THREE.BufferGeometry, mat: THREE.Material, cap: number) {
        const m = new THREE.InstancedMesh(geo, mat, cap);
        m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        m.castShadow = true;
        m.frustumCulled = false;
        m.count = 0;
        this.scene.add(m);
        return m;
    }

    push(m: THREE.Matrix4, c: THREE.Color) {
        if (this.count >= this.capacity) {
            const old = this.mesh;
            this.capacity *= 2;
            const next = this.make(old.geometry, old.material as THREE.Material, this.capacity);
            next.instanceMatrix.array.set(old.instanceMatrix.array);
            next.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(this.capacity * 3), 3);
            if (old.instanceColor) next.instanceColor.array.set(old.instanceColor.array);
            this.scene.remove(old);
            old.dispose();
            this.mesh = next;
        }
        this.mesh.setMatrixAt(this.count, m);
        this.mesh.setColorAt(this.count, c);
        this.count++;
    }

    end() {
        this.mesh.count = this.count;
        this.mesh.instanceMatrix.needsUpdate = true;
        if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
        this.count = 0;
    }

    dispose() {
        this.scene.remove(this.mesh);
        this.mesh.geometry.dispose();
        (this.mesh.material as THREE.Material).dispose();
        this.mesh.dispose();
    }
}

/** Remembers projectiles drawn last frame so their disappearance can spawn an impact. */
export class ProjectileTracker {
    private stamp: Uint32Array;
    private lastX: Float32Array;
    private lastH: Float32Array;
    private lastY: Float32Array;
    private shape: Int8Array;
    private seen: Int32Array;
    private seenCount = 0;
    private prev: Int32Array;
    private prevCount = 0;
    private frame = 1;

    constructor(capacity: number) {
        this.stamp = new Uint32Array(capacity);
        this.lastX = new Float32Array(capacity);
        this.lastH = new Float32Array(capacity);
        this.lastY = new Float32Array(capacity);
        this.shape = new Int8Array(capacity).fill(-1);
        this.seen = new Int32Array(capacity);
        this.prev = new Int32Array(capacity);
    }

    begin() {
        const t = this.prev; this.prev = this.seen; this.seen = t;
        this.prevCount = this.seenCount;
        this.seenCount = 0;
        this.frame++;
    }

    see(i: number, x: number, h: number, y: number, shape: ProjectileShape) {
        this.stamp[i] = this.frame;
        this.lastX[i] = x; this.lastH[i] = h; this.lastY[i] = y;
        this.shape[i] = shape;
        this.seen[this.seenCount++] = i;
    }

    /** Calls `onImpact` for every projectile seen last frame but not this one. */
    end(onImpact: (x: number, h: number, y: number, shape: ProjectileShape) => void) {
        for (let n = 0; n < this.prevCount; n++) {
            const i = this.prev[n];
            if (this.stamp[i] === this.frame || this.shape[i] < 0) continue;
            onImpact(this.lastX[i], this.lastH[i], this.lastY[i], this.shape[i] as ProjectileShape);
            this.shape[i] = -1;
        }
    }

    clear() {
        this.seenCount = 0;
        this.prevCount = 0;
        this.shape.fill(-1);
    }
}

export const PARTICLE_CAPACITY = 8192;

export class Effects3D {
    private time = 0;
    private uniforms: Record<string, THREE.IUniform> = {
        uTime: { value: 0 },
        uPxToClip: { value: new THREE.Vector2(0.001, 0.001) },
    };
    readonly additive: ParticleLayer;
    readonly alpha: ParticleLayer;
    private arrows: ProjectileBatch;
    private balls: ProjectileBatch;
    private orbs: ProjectileBatch;
    readonly tracker: ProjectileTracker;
    private tmpM = new THREE.Matrix4();
    private tmpQ = new THREE.Quaternion();
    private tmpP = new THREE.Vector3();
    private tmpS = new THREE.Vector3();
    private tmpD = new THREE.Vector3();
    private tmpC = new THREE.Color();
    private fwd = new THREE.Vector3(0, 0, 1);
    private k: number;

    private scene: THREE.Scene;

    constructor(scene: THREE.Scene, maxEntities: number, k: number) {
        this.scene = scene;
        this.k = k;
        this.additive = new ParticleLayer(PARTICLE_CAPACITY / 2, true, this.uniforms);
        this.alpha = new ParticleLayer(PARTICLE_CAPACITY / 2, false, this.uniforms);
        scene.add(this.alpha.mesh);
        scene.add(this.additive.mesh);

        this.arrows = new ProjectileBatch(buildArrowGeometry(),
            new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7, metalness: 0.1 }), 256, scene);
        this.balls = new ProjectileBatch(new THREE.IcosahedronGeometry(0.5, 1),
            new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.45, metalness: 0.3, emissive: 0x2a1505 }), 128, scene);
        this.orbs = new ProjectileBatch(new THREE.IcosahedronGeometry(0.5, 1),
            new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0x6d5dfc, emissiveIntensity: 1.6, roughness: 0.2 }), 128, scene);
        this.tracker = new ProjectileTracker(maxEntities);
    }

    get now() { return this.time; }

    /** Emit one world-space particle. Velocities in px/s; vh is vertical. */
    emit(kind: ParticleKind, x: number, h: number, y: number, vx: number, vh: number, vy: number,
        color: number, size: number, life: number) {
        const layer = KIND_PRESETS[kind].additive ? this.additive : this.alpha;
        layer.ring.emit(kind, x, h, y, vx, vh, vy, color, size, life, this.time);
    }

    /** Radial burst. `up` biases velocities upward (0..1). */
    burst(kind: ParticleKind, x: number, h: number, y: number, count: number, speed: number,
        color: number, size: number, life: number, up = 0.5) {
        for (let n = 0; n < count; n++) {
            const a = cosmeticRandom() * Math.PI * 2;
            const s = speed * (0.35 + cosmeticRandom() * 0.65);
            const vh = speed * up * (0.4 + cosmeticRandom() * 0.8);
            this.emit(kind, x, h, y, Math.cos(a) * s, vh, Math.sin(a) * s, color,
                size * (0.7 + cosmeticRandom() * 0.6), life * (0.7 + cosmeticRandom() * 0.6));
        }
    }

    /**
     * Adapter for the legacy 2D particle API. (x, ys) is a screen-space world point; placing
     * the particle at height H and z = ys + k·H keeps it on the same pixel, and upward 2D drift
     * (vy < 0) becomes a real vertical rise (dh/dt = -vy / k).
     */
    emitFrom2D(x: number, ys: number, color: number, size: number, life: number, vx: number, vy: number) {
        const kind = kindFromColor(color, vy);
        const H = 4;
        const vh = vy < 0 ? -vy / this.k : 0;
        const vz = vy > 0 ? vy : 0;
        this.emit(kind, x, H, ys + this.k * H, vx, vh, vz, color, Math.max(2, size * 1.6), life);
    }

    /** Called by Renderer3D before entities are walked. */
    begin(dt: number, viewW: number, viewH: number, scale: number) {
        this.time += dt;
        this.uniforms.uTime.value = this.time;
        // A quad of `size` world px spans size*scale screen px → 2*size*scale/view NDC.
        (this.uniforms.uPxToClip.value as THREE.Vector2).set((2 * scale) / viewW, (2 * scale) / viewH);
        this.tracker.begin();
    }

    /** Draw one projectile entity. (vx, vh, vy) is its world velocity. */
    projectile(i: number, unitType: number, damageType: number, x: number, h: number, y: number,
        vx: number, vh: number, vy: number, color: number) {
        const shape = projectileShape(unitType, damageType);
        this.tracker.see(i, x, h, y, shape);
        this.tmpD.set(vx, vh, vy);
        if (this.tmpD.lengthSq() < 1e-4) this.tmpD.set(0, 0, 1);
        this.tmpD.normalize();
        this.tmpQ.setFromUnitVectors(this.fwd, this.tmpD);
        this.tmpP.set(x, h, y);
        let batch: ProjectileBatch;
        if (shape === ProjectileShape.Arrow) {
            this.tmpS.set(14, 14, 14);
            this.tmpC.setHex(0xc9b48a);
            batch = this.arrows;
            // Subtle aerodynamic arrow contrail streak
            if (cosmeticRandom() < 0.7) {
                this.emit(ParticleKind.Spark, x - this.tmpD.x * 5, h, y - this.tmpD.z * 5, -vx * 0.05, 1, -vy * 0.05, 0xfef3c7, 2.2, 0.16);
            }
        } else if (shape === ProjectileShape.Orb) {
            this.tmpS.set(7, 7, 7);
            this.tmpC.setHex(color || 0x8b7dff);
            batch = this.orbs;
            this.emit(ParticleKind.Magic, x - this.tmpD.x * 3, h, y - this.tmpD.z * 3, -vx * 0.04, 6, -vy * 0.04, color || 0x8b7dff, 5.2, 0.34);
        } else {
            const big = unitType === 55 ? 8 : 9;
            this.tmpS.set(big, big, big);
            this.tmpC.setHex(0x3a3633);
            batch = this.balls;
            this.emit(ParticleKind.Smoke, x - this.tmpD.x * 4, h, y - this.tmpD.z * 4, 0, 8, 0, 0x6b6560, 5.4, 0.55);
            if (cosmeticRandom() < 0.65) {
                this.emit(ParticleKind.Fire, x - this.tmpD.x * 3, h, y - this.tmpD.z * 3, 0, 4, 0, 0xf97316, 3.6, 0.24);
            }
        }
        this.tmpM.compose(this.tmpP, this.tmpQ, this.tmpS);
        batch.push(this.tmpM, this.tmpC);
    }

    /** Impact for a projectile that vanished this frame. */
    impact(x: number, h: number, y: number, shape: ProjectileShape) {
        const gh = Math.max(1, h);
        if (shape === ProjectileShape.Arrow) {
            this.burst(ParticleKind.Spark, x, gh, y, 4, 70, 0xffe2a8, 2.5, 0.25, 0.6);
            this.burst(ParticleKind.Dust, x, 1, y, 2, 25, 0x9a8b70, 6, 0.5, 0.3);
        } else if (shape === ProjectileShape.Orb) {
            this.burst(ParticleKind.Magic, x, gh, y, 14, 90, 0xa79bff, 4, 0.45, 0.5);
        } else {
            this.burst(ParticleKind.Explosion, x, gh + 4, y, 10, 70, 0xff8a2a, 10, 0.5, 0.6);
            this.burst(ParticleKind.Spark, x, gh + 2, y, 12, 180, 0xffd27a, 2.5, 0.6, 0.9);
            this.burst(ParticleKind.Smoke, x, gh + 6, y, 6, 30, 0x4a4542, 12, 1.4, 0.8);
            this.burst(ParticleKind.Dust, x, 1, y, 8, 80, 0x8a7a60, 9, 0.8, 0.2);
        }
    }

    /** Puff of dust when a unit falls. */
    death(x: number, y: number, size: number) {
        this.burst(ParticleKind.Dust, x, 2, y, 6, 30 + size, 0x8f8068, Math.max(5, size * 0.25), 0.9, 0.35);
    }

    /** Small spark at the weapon when an attack lands its swing. */
    attack(x: number, h: number, y: number) {
        this.burst(ParticleKind.Spark, x, h, y, 3, 60, 0xfff0c0, 2, 0.2, 0.7);
    }

    /** Called by Renderer3D after entities are walked. */
    end() {
        this.tracker.end((x, h, y, s) => this.impact(x, h, y, s));
        this.arrows.end();
        this.balls.end();
        this.orbs.end();
        this.additive.upload();
        this.alpha.upload();
    }

    clear() {
        this.tracker.clear();
    }

    dispose() {
        this.arrows.dispose();
        this.balls.dispose();
        this.orbs.dispose();
        this.scene.remove(this.additive.mesh);
        this.scene.remove(this.alpha.mesh);
        this.additive.dispose();
        this.alpha.dispose();
    }
}
