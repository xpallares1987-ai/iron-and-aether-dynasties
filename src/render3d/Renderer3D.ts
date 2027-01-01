import * as THREE from 'three';
import { ObliqueCamera } from './ObliqueCamera';
import type { Affine2D } from '../core/CameraView';
import { buildArchetypes, buildPropGeometries, classifyUnitType, TEAM, type ArchetypeId, type ModelSpec } from './Models';
import { animUniforms, createAnimatedDepthMaterial, patchAnimatedMaterial } from './AnimationShader';
import { AnimationState, seedFor, type AnimSample, type AttackListener, type DeathListener } from './AnimationState';
import { Effects3D, isProjectileType } from './Effects3D';
import {
    ProgressiveTextureCompressor,
    detectSoftwareWebGL,
    generateStoneDetailRgba,
    generateTerrainDetailRgba,
    probeGpuTextureCapabilities,
    type GpuTextureCapabilities,
    type ProgressiveTextureSlot,
    type ProgressiveTextureStats,
    type TextureQualityPreset,
} from './ProgressiveTextureCompressor';
import { TileType } from '../map/MapGenerator';
import { ActiveEntities, Transform, UnitType, Flying, Velocity, Masks, ComponentMask, Combat, Faction, MAX_ENTITIES } from '../ecs/Components';
import type { DayNightLightingState } from '../render/DayNightLighting';

export interface Renderer3DInitProgress {
    stage: 'webgl' | 'textures' | 'archetypes' | 'shaders' | 'ready';
    percent: number;
    label: string;
    detail?: string;
}

export interface Renderer3DOptions {
    textureQuality?: TextureQualityPreset;
    onProgress?: (progress: Renderer3DInitProgress) => void;
}

/** What the 3D view needs from the shared 2D camera each frame. */
export interface View3D {
    /** Ground (x, y) -> screen matrix, identical to the Pixi world container transform. */
    matrix: Affine2D;
    scale: number;
    yaw: number;
    tilt: number;
    /** World point at the centre of the screen. */
    centerX: number;
    centerY: number;
}

const TILE = 20;

export interface StaticMapInput {
    cols: number;
    rows: number;
    grid: TileType[][];
    brushMap?: Uint8Array;
    forestCost?: Uint8Array; // 255 = blocked (forest / obstacle) per cell
    waterFrozen: boolean;
    resourceNodes: { x: number; y: number }[];
    treeNodes: { x: number; y: number }[];
    stoneNodes: { x: number; y: number }[];
}

interface EntityView {
    visible: boolean;
    sprite?: { visible: boolean; renderable: boolean; width: number; height: number; tint: number };
}

/** Per-archetype set of instanced meshes (one per colour group). */
class ArchetypeBatch {
    public meshes: THREE.InstancedMesh[] = [];
    public count = 0;
    private capacity = 0;
    private teamFlags: boolean[] = [];
    private anim: THREE.InstancedBufferAttribute | null = null;
    private seed: THREE.InstancedBufferAttribute | null = null;
    private depthMat: THREE.MeshDepthMaterial | null = null;

    private spec: ModelSpec;
    private scene: THREE.Scene;

    constructor(spec: ModelSpec, scene: THREE.Scene, capacity: number) {
        this.spec = spec;
        this.scene = scene;
        if (spec.rig !== 'static') this.depthMat = createAnimatedDepthMaterial(spec.rig, spec.weapon);
        this.allocate(capacity);
    }

    get modelScale() { return this.spec.scale; }
    get faces() { return this.spec.faces; }
    get rig() { return this.spec.rig; }

    private allocate(capacity: number) {
        const oldAnim = this.anim?.array as Float32Array | undefined;
        const oldSeed = this.seed?.array as Float32Array | undefined;
        for (const m of this.meshes) { this.scene.remove(m); m.dispose(); (m.material as THREE.Material).dispose(); }
        this.meshes = [];
        this.teamFlags = [];
        this.capacity = capacity;
        const animated = this.spec.rig !== 'static';
        if (animated) {
            const a = new Float32Array(capacity * 4);
            const sd = new Float32Array(capacity);
            if (oldAnim) a.set(oldAnim.subarray(0, Math.min(oldAnim.length, a.length)));
            if (oldSeed) sd.set(oldSeed.subarray(0, Math.min(oldSeed.length, sd.length)));
            this.anim = new THREE.InstancedBufferAttribute(a, 4).setUsage(THREE.DynamicDrawUsage);
            this.seed = new THREE.InstancedBufferAttribute(sd, 1).setUsage(THREE.DynamicDrawUsage);
        }
        for (const part of this.spec.parts) {
            const isTeam = part.color === TEAM;
            const mat = new THREE.MeshLambertMaterial({
                color: isTeam ? 0xffffff : part.color,
                emissive: part.emissive ?? 0x000000,
            });
            if (animated) {
                patchAnimatedMaterial(mat, this.spec.rig, this.spec.weapon);
                part.geometry.setAttribute('iAnim', this.anim!);
                part.geometry.setAttribute('iSeed', this.seed!);
            }
            const mesh = new THREE.InstancedMesh(part.geometry, mat, capacity);
            mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
            if (isTeam) {
                mesh.setColorAt(0, new THREE.Color(0xffffff));
                mesh.instanceColor!.setUsage(THREE.DynamicDrawUsage);
            }
            if (this.depthMat) mesh.customDepthMaterial = this.depthMat;
            mesh.castShadow = true;
            mesh.receiveShadow = true;
            mesh.frustumCulled = false;
            mesh.count = 0;
            this.scene.add(mesh);
            this.meshes.push(mesh);
            this.teamFlags.push(isTeam);
        }
    }

    begin() { this.count = 0; }

    /** walk 0..1, phase rad, attack 0..1 (or -1), dead seconds (or -1), seed 0..1. */
    push(matrix: THREE.Matrix4, team: THREE.Color, walk = 0, phase = 0, attack = -1, dead = -1, seed = 0) {
        if (this.count >= this.capacity) {
            this.allocate(this.capacity * 2);
        }
        const idx = this.count++;
        for (let p = 0; p < this.meshes.length; p++) {
            this.meshes[p].setMatrixAt(idx, matrix);
            if (this.teamFlags[p]) this.meshes[p].setColorAt(idx, team);
        }
        if (this.anim) {
            const a = this.anim.array as Float32Array;
            const o = idx * 4;
            a[o] = walk; a[o + 1] = phase; a[o + 2] = attack; a[o + 3] = dead;
            (this.seed!.array as Float32Array)[idx] = seed;
        }
    }

    end() {
        for (let p = 0; p < this.meshes.length; p++) {
            const m = this.meshes[p];
            m.count = this.count;
            m.instanceMatrix.needsUpdate = true;
            if (this.teamFlags[p] && m.instanceColor) m.instanceColor.needsUpdate = true;
        }
        if (this.anim && this.count > 0) {
            this.anim.clearUpdateRanges();
            this.anim.addUpdateRange(0, this.count * 4);
            this.anim.needsUpdate = true;
            this.seed!.clearUpdateRanges();
            this.seed!.addUpdateRange(0, this.count);
            this.seed!.needsUpdate = true;
        }
    }

    dispose() {
        for (const m of this.meshes) { this.scene.remove(m); m.dispose(); (m.material as THREE.Material).dispose(); }
        this.depthMat?.dispose();
        this.meshes = [];
    }
}

const TILE_COLORS: Record<number, number> = {
    [TileType.Grass]: 0x5b8a3a,
    [TileType.Water]: 0x3a5a4a,
    [TileType.Dirt]: 0x8a6a45,
    [TileType.Blight]: 0x4f3d63,
    [TileType.Rock]: 0x7a746c,
    [TileType.Sand]: 0xcfae72,
    [TileType.Snow]: 0xe6edf3,
};

const TILE_HEIGHT: Record<number, number> = {
    [TileType.Grass]: 0,
    [TileType.Water]: -9,
    [TileType.Dirt]: -0.4,
    [TileType.Blight]: -0.3,
    [TileType.Rock]: 9,
    [TileType.Sand]: -0.2,
    [TileType.Snow]: 0.4,
};

function hash2(x: number, y: number): number {
    let h = (x * 374761393 + y * 668265263) | 0;
    h = (h ^ (h >>> 13)) * 1274126177;
    h = h ^ (h >>> 16);
    return (h >>> 0) / 4294967295;
}

function valueNoise(x: number, y: number): number {
    const xi = Math.floor(x), yi = Math.floor(y);
    const xf = x - xi, yf = y - yi;
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    const a = hash2(xi, yi), b = hash2(xi + 1, yi), c = hash2(xi, yi + 1), d = hash2(xi + 1, yi + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function fbm(x: number, y: number): number {
    return valueNoise(x, y) * 0.55 + valueNoise(x * 2.1, y * 2.1) * 0.3 + valueNoise(x * 4.3, y * 4.3) * 0.15;
}

const WATER_VERT = /* glsl */`
varying vec3 vWorld;
void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorld = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
}`;

const WATER_FRAG = /* glsl */`
uniform float uTime;
uniform float uFrozen;
varying vec3 vWorld;
float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n(vec2 p){ vec2 i = floor(p); vec2 f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
void main() {
    vec2 p = vWorld.xz * 0.025;
    float w = n(p + vec2(uTime * 0.12, uTime * 0.07)) * 0.6 + n(p * 2.3 - vec2(uTime * 0.09, -uTime * 0.11)) * 0.4;
    vec3 deep = vec3(0.07, 0.20, 0.33);
    vec3 shallow = vec3(0.16, 0.42, 0.55);
    vec3 col = mix(deep, shallow, w);
    float spark = smoothstep(0.78, 0.92, w);
    col += vec3(0.55, 0.65, 0.7) * spark * 0.35;
    vec3 ice = mix(vec3(0.70, 0.82, 0.93), vec3(0.88, 0.94, 1.0), n(p * 3.0));
    col = mix(col, ice, uFrozen);
    gl_FragColor = vec4(col, mix(0.86, 1.0, uFrozen));
    #include <colorspace_fragment>
}`;

export class Renderer3D {
    public readonly canvas: HTMLCanvasElement;
    private renderer: THREE.WebGLRenderer;
    private scene = new THREE.Scene();
    private camera = new ObliqueCamera(0.8);
    private hemi: THREE.HemisphereLight;
    private sun: THREE.DirectionalLight;
    private nightLights: THREE.PointLight[] = [];
    private windowGlowMesh!: THREE.InstancedMesh;
    private windowGlowMat!: THREE.MeshBasicMaterial;
    private windowGlowCount = 0;
    private lastClearColor = 0x1b2330;
    private staticGroup = new THREE.Group();
    private batches: Record<ArchetypeId, ArchetypeBatch>;
    private warmedUp = false;
    private waterMat: THREE.ShaderMaterial;
    private gpuCaps: GpuTextureCapabilities;
    private textureCompressor: ProgressiveTextureCompressor;
    private terrainDetailSlot: ProgressiveTextureSlot;
    private stoneDetailSlot: ProgressiveTextureSlot;
    private staticMaterialUnsubscribers: Array<() => void> = [];
    private yaw = new Float32Array(MAX_ENTITIES);
    public readonly anim = new AnimationState(MAX_ENTITIES);
    private archIds: ArchetypeId[] = [];
    private archIndex = new Map<ArchetypeId, number>();
    private sample: AnimSample = { walk: 0, phase: 0, attack: -1 };
    private isDead = (i: number) => Masks[i] === 0 && Combat.hp[i] <= 0;
    private hidden2D = new Set<EntityView['sprite']>();
    public readonly effects: Effects3D;
    /** Extra listeners (e.g. audio) for attack swings and deaths seen by the 3D view. */
    public attackListener: AttackListener | null = null;
    public deathListener: DeathListener | null = null;
    private tmpM = new THREE.Matrix4();
    private tmpQ = new THREE.Quaternion();
    private tmpP = new THREE.Vector3();
    private tmpS = new THREE.Vector3();
    private tmpC = new THREE.Color();
    private up = new THREE.Vector3(0, 1, 0);
    private time = 0;
    private mapW = 0;
    private mapH = 0;
    private _enabled = true;
    private contextLost = false;

    private archetypeIndex(id: ArchetypeId): number {
        let n = this.archIndex.get(id);
        if (n === undefined) { n = this.archIds.length; this.archIds.push(id); this.archIndex.set(id, n); }
        return n;
    }

    /** Initial instance capacity per archetype; batches double on demand. */
    private batchCapacity(id: ArchetypeId): number {
        switch (id) {
            case 'sword': case 'spear': case 'bow': return 512;
            case 'musket': case 'staff': case 'cavalryMelee': case 'cavalryRanged': return 256;
            default: return 128;
        }
    }

    constructor(host: HTMLElement, before: HTMLElement, options: Renderer3DOptions = {}) {
        this.canvas = document.createElement('canvas');
        this.canvas.className = 'render3d-canvas';
        Object.assign(this.canvas.style, {
            position: 'absolute', left: '0', top: '0', width: '100%', height: '100%',
            pointerEvents: 'none', zIndex: '0', display: 'block',
        } as Partial<CSSStyleDeclaration>);
        host.insertBefore(this.canvas, before);

        // Probe software WebGL upfront so antialias & shadow cost match device capability
        const isSoftwareProbe = (() => {
            try {
                const probeCanvas = document.createElement('canvas');
                const probeGl = probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
                const sw = detectSoftwareWebGL(probeGl);
                probeGl?.getExtension?.('WEBGL_lose_context')?.loseContext?.();
                return sw;
            } catch {
                return false;
            }
        })();

        options.onProgress?.({
            stage: 'webgl',
            percent: 50,
            label: 'Initializing WebGL & GPU compression',
        });

        this.renderer = new THREE.WebGLRenderer({
            canvas: this.canvas,
            antialias: !isSoftwareProbe,
            powerPreference: 'high-performance',
        });
        this.gpuCaps = probeGpuTextureCapabilities(this.renderer);
        this.renderer.setPixelRatio(this.gpuCaps.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 1.5));
        this.renderer.setSize(window.innerWidth, window.innerHeight, false);
        this.renderer.shadowMap.enabled = !this.gpuCaps.isSoftwareGl;
        this.renderer.shadowMap.type = THREE.PCFShadowMap;
        this.renderer.outputColorSpace = THREE.SRGBColorSpace;
        this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
        this.renderer.toneMappingExposure = 1.05;
        this.renderer.setClearColor(0x1b2330, 1);

        this.canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.contextLost = true; });
        this.canvas.addEventListener('webglcontextrestored', () => { this.contextLost = false; });

        options.onProgress?.({
            stage: 'textures',
            percent: 68,
            label: 'Compressing base 3D textures (LOD 0)',
            detail: this.gpuCaps.formatLabel,
        });

        this.textureCompressor = new ProgressiveTextureCompressor(this.gpuCaps, options.textureQuality);
        this.terrainDetailSlot = this.textureCompressor.createProgressiveSlot(
            'terrain-detail',
            generateTerrainDetailRgba,
            THREE.SRGBColorSpace,
        );
        this.stoneDetailSlot = this.textureCompressor.createProgressiveSlot(
            'stone-detail',
            generateStoneDetailRgba,
            THREE.SRGBColorSpace,
        );

        this.effects = new Effects3D(this.scene, MAX_ENTITIES, this.camera.k);
        this.anim.onAttack = (i, x, y) => {
            this.faceNearestEnemy(i, x, y);
            this.attackListener?.(i, x, y);
        };
        this.anim.onDeath = (g) => {
            this.effects.death(g.x, g.y, g.size);
            this.deathListener?.(g);
        };

        // Lighting: dynamic sun/moon arc + sky/ground hemisphere fill synchronized with DayNightLighting.
        this.hemi = new THREE.HemisphereLight(0xcfe3ff, 0x4a3b28, 1.25);
        this.scene.add(this.hemi);
        this.sun = new THREE.DirectionalLight(0xfff1d6, 2.4);
        this.sun.castShadow = !this.gpuCaps.isSoftwareGl;
        this.sun.shadow.mapSize.set(1024, 1024);
        this.sun.shadow.bias = -0.0006;
        this.sun.shadow.normalBias = 0.6;
        this.sun.shadow.camera.near = 1;
        this.sun.shadow.camera.far = 4000;
        this.scene.add(this.sun);
        this.scene.add(this.sun.target);

        // Fixed zero-GC pool of 6 dynamic 3D PointLights for night torches, keeps & spells
        for (let l = 0; l < 6; l++) {
            const pl = new THREE.PointLight(0xffb454, 0, 220, 1.6);
            pl.position.set(0, 26, 0);
            this.scene.add(pl);
            this.nightLights.push(pl);
        }

        // Emissive warm window glow planes for structures at dusk/night
        const winGeo = new THREE.BoxGeometry(0.42, 0.24, 0.42);
        this.windowGlowMat = new THREE.MeshBasicMaterial({
            color: 0xffc86b,
            transparent: true,
            opacity: 0,
        });
        this.windowGlowMesh = new THREE.InstancedMesh(winGeo, this.windowGlowMat, 256);
        this.windowGlowMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        this.windowGlowMesh.frustumCulled = false;
        this.windowGlowMesh.count = 0;
        this.scene.add(this.windowGlowMesh);

        this.scene.add(this.staticGroup);
        this.waterMat = new THREE.ShaderMaterial({
            vertexShader: WATER_VERT,
            fragmentShader: WATER_FRAG,
            uniforms: { uTime: { value: 0 }, uFrozen: { value: 0 } },
            transparent: true,
            depthWrite: false,
        });

        options.onProgress?.({
            stage: 'archetypes',
            percent: 84,
            label: 'Building procedural 3D archetypes',
            detail: this.gpuCaps.formatLabel,
        });

        const specs = buildArchetypes();
        this.batches = {} as Record<ArchetypeId, ArchetypeBatch>;
        (Object.keys(specs) as ArchetypeId[]).forEach(id => {
            const cap = this.batchCapacity(id);
            this.batches[id] = new ArchetypeBatch(specs[id], this.scene, cap);
        });

        options.onProgress?.({
            stage: 'ready',
            percent: 100,
            label: '3D battlefield ready',
            detail: this.gpuCaps.formatLabel,
        });

        window.addEventListener('resize', this.onResize);
    }

    public getGpuCapabilities(): GpuTextureCapabilities {
        return this.gpuCaps;
    }

    public getTextureStats(): ProgressiveTextureStats {
        return this.textureCompressor.getStats();
    }

    public setTextureQuality(preset: TextureQualityPreset): void {
        this.textureCompressor.setQuality(preset);
    }

    get enabled() { return this._enabled; }

    public setEnabled(on: boolean) {
        this._enabled = on;
        this.canvas.style.display = on ? 'block' : 'none';
        if (!on) this.restore2DSprites();
    }

    private onResize = () => {
        this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    };

    /** Rebuild terrain, water and scenery for the current map. */
    public buildStatic(input: StaticMapInput) {
        this.anim.clear();
        for (const unsub of this.staticMaterialUnsubscribers) unsub();
        this.staticMaterialUnsubscribers = [];
        for (const child of [...this.staticGroup.children]) {
            this.staticGroup.remove(child);
            const mesh = child as THREE.Mesh;
            mesh.geometry?.dispose();
            if (mesh.material && mesh.material !== this.waterMat) (mesh.material as THREE.Material).dispose();
        }

        const { cols, rows, grid } = input;
        this.mapW = cols * TILE;
        this.mapH = rows * TILE;
        this.camera.setMapSize(this.mapW, this.mapH);
        this.waterMat.uniforms.uFrozen.value = input.waterFrozen ? 1 : 0;

        const tileAt = (x: number, y: number): TileType => {
            const cx = Math.min(cols - 1, Math.max(0, x));
            const cy = Math.min(rows - 1, Math.max(0, y));
            return grid[cx]?.[cy] ?? TileType.Grass;
        };

        // --- Terrain mesh: one vertex per tile corner, colours and heights blended from the 4 neighbours.
        const vCols = cols + 1, vRows = rows + 1;
        const positions = new Float32Array(vCols * vRows * 3);
        const colors = new Float32Array(vCols * vRows * 3);
        const uvs = new Float32Array(vCols * vRows * 2);
        const c = new THREE.Color();
        const acc = new THREE.Color();
        for (let vy = 0; vy < vRows; vy++) {
            for (let vx = 0; vx < vCols; vx++) {
                acc.setRGB(0, 0, 0);
                let hSum = 0, rockN = 0, waterN = 0, brushN = 0;
                for (const [dx, dy] of [[-1, -1], [0, -1], [-1, 0], [0, 0]]) {
                    const tx = vx + dx, ty = vy + dy;
                    const t = tileAt(tx, ty);
                    c.setHex(TILE_COLORS[t] ?? TILE_COLORS[TileType.Grass]);
                    acc.r += c.r; acc.g += c.g; acc.b += c.b;
                    hSum += TILE_HEIGHT[t] ?? 0;
                    if (t === TileType.Rock) rockN++;
                    if (t === TileType.Water) waterN++;
                    const bi = Math.min(rows - 1, Math.max(0, ty)) * cols + Math.min(cols - 1, Math.max(0, tx));
                    if (input.brushMap && input.brushMap[bi] === 1) brushN++;
                }
                acc.multiplyScalar(0.25);
                if (brushN > 0) acc.lerp(c.setHex(0x2f5a24), brushN * 0.12);
                const wx = vx * TILE, wy = vy * TILE;
                const n = fbm(wx * 0.012, wy * 0.012);
                // Large-scale tint variation so grassland is not one flat colour.
                acc.multiplyScalar(0.84 + n * 0.32);
                let h = rockN === 4 ? TILE_HEIGHT[TileType.Rock] + n * 10 : hSum / 4;
                if (waterN === 0 && rockN === 0) h += (n - 0.5) * 1.2;
                if (input.waterFrozen && waterN > 0) h = Math.max(h, -3);
                const o = (vy * vCols + vx) * 3;
                positions[o] = wx; positions[o + 1] = h; positions[o + 2] = wy;
                colors[o] = acc.r; colors[o + 1] = acc.g; colors[o + 2] = acc.b;
                const u = (vy * vCols + vx) * 2;
                uvs[u] = wx / (TILE * 6); uvs[u + 1] = wy / (TILE * 6);
            }
        }
        const indices = new Uint32Array(cols * rows * 6);
        let ii = 0;
        for (let y = 0; y < rows; y++) {
            for (let x = 0; x < cols; x++) {
                const a = y * vCols + x, b = a + 1, d = a + vCols, e = d + 1;
                // Winding chosen so faces point up (+Y) under the oblique projection.
                indices[ii++] = a; indices[ii++] = d; indices[ii++] = b;
                indices[ii++] = b; indices[ii++] = d; indices[ii++] = e;
            }
        }
        const terrainGeo = new THREE.BufferGeometry();
        terrainGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
        terrainGeo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
        terrainGeo.setIndex(new THREE.BufferAttribute(indices, 1));
        terrainGeo.computeVertexNormals();
        const terrainMat = new THREE.MeshLambertMaterial({
            vertexColors: true,
            map: this.terrainDetailSlot.currentTexture,
            side: THREE.DoubleSide,
        });
        this.staticMaterialUnsubscribers.push(
            this.terrainDetailSlot.subscribe((nextTex) => {
                terrainMat.map = nextTex;
                terrainMat.needsUpdate = true;
            }),
        );
        const terrain = new THREE.Mesh(terrainGeo, terrainMat);
        terrain.receiveShadow = true;
        terrain.frustumCulled = false;
        this.staticGroup.add(terrain);

        // --- Water surface (one plane; terrain above it occludes it through the depth test).
        let hasWater = false;
        for (let x = 0; x < cols && !hasWater; x++) for (let y = 0; y < rows; y++) if (grid[x]?.[y] === TileType.Water) { hasWater = true; break; }
        if (hasWater) {
            const wGeo = new THREE.PlaneGeometry(this.mapW, this.mapH, 1, 1);
            wGeo.rotateX(-Math.PI / 2);
            wGeo.translate(this.mapW / 2, input.waterFrozen ? -2.6 : -2.2, this.mapH / 2);
            const water = new THREE.Mesh(wGeo, this.waterMat);
            water.frustumCulled = false;
            water.renderOrder = 1;
            this.staticGroup.add(water);
        }

        this.buildProps(input, tileAt);
    }

    private buildProps(input: StaticMapInput, tileAt: (x: number, y: number) => TileType) {
        const g = buildPropGeometries();
        const m = new THREE.Matrix4();
        const q = new THREE.Quaternion();
        const p = new THREE.Vector3();
        const s = new THREE.Vector3();
        const col = new THREE.Color();

        // Trees: explicit tree nodes plus blocked forest cells on walkable tiles.
        const trees: { x: number; y: number; size: number }[] = [];
        for (const t of input.treeNodes) trees.push({ x: t.x, y: t.y, size: 34 });
        if (input.forestCost) {
            for (let r = 0; r < input.rows; r++) {
                for (let cc = 0; cc < input.cols; cc++) {
                    if (input.forestCost[r * input.cols + cc] !== 255) continue;
                    const t = tileAt(cc, r);
                    if (t === TileType.Water || t === TileType.Rock) continue;
                    const j = hash2(cc, r);
                    trees.push({ x: cc * TILE + 10 + (j - 0.5) * 8, y: r * TILE + 10 + (hash2(r, cc) - 0.5) * 8, size: 24 + j * 10 });
                }
            }
        }

        const usedGeos = new Set<THREE.BufferGeometry>();
        const makeInst = (geo: THREE.BufferGeometry, color: number, count: number, perInstanceColor: boolean) => {
            usedGeos.add(geo);
            const mesh = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ color: perInstanceColor ? 0xffffff : color }), Math.max(1, count));
            mesh.castShadow = true;
            mesh.receiveShadow = true;
            mesh.frustumCulled = false;
            mesh.count = count;
            this.staticGroup.add(mesh);
            return mesh;
        };

        if (trees.length > 0) {
            const trunks = makeInst(g.trunk, 0x5a3f2a, trees.length, false);
            const pinesLow = makeInst(g.pineLow, 0, trees.length, true);
            const pinesHigh = makeInst(g.pineHigh, 0, trees.length, true);
            trees.forEach((t, i) => {
                const j = hash2(Math.floor(t.x), Math.floor(t.y));
                const tileT = tileAt(Math.floor(t.x / TILE), Math.floor(t.y / TILE));
                q.setFromAxisAngle(this.up, j * Math.PI * 2);
                const sz = t.size * (0.85 + j * 0.3);
                s.set(sz, sz * (0.9 + j * 0.35), sz);
                p.set(t.x, 0, t.y);
                m.compose(p, q, s);
                trunks.setMatrixAt(i, m);
                pinesLow.setMatrixAt(i, m);
                pinesHigh.setMatrixAt(i, m);
                if (tileT === TileType.Snow) col.setHSL(0.36, 0.25, 0.32 + j * 0.08);
                else if (tileT === TileType.Blight) col.setHSL(0.78, 0.25, 0.22 + j * 0.06);
                else if (tileT === TileType.Sand) col.setHSL(0.2, 0.45, 0.3 + j * 0.06);
                else col.setHSL(0.3 + j * 0.06, 0.5, 0.2 + j * 0.08);
                pinesLow.setColorAt(i, col);
                col.offsetHSL(0, 0, 0.05);
                pinesHigh.setColorAt(i, col);
            });
        }

        // Rock outcrops on cliff tiles.
        const rocks: { x: number; y: number }[] = [];
        for (let x = 0; x < input.cols; x++) for (let y = 0; y < input.rows; y++) {
            if (tileAt(x, y) === TileType.Rock && hash2(x * 3, y * 7) < 0.45) rocks.push({ x: x * TILE + 10, y: y * TILE + 10 });
        }
        const allStones = [...rocks.map(r => ({ ...r, cliff: true })), ...input.stoneNodes.map(sn => ({ x: sn.x, y: sn.y, cliff: false }))];
        if (allStones.length > 0) {
            const mesh = makeInst(g.rock, 0, allStones.length, true);
            const rockMat = mesh.material as THREE.MeshLambertMaterial;
            rockMat.map = this.stoneDetailSlot.currentTexture;
            this.staticMaterialUnsubscribers.push(
                this.stoneDetailSlot.subscribe((nextTex) => {
                    rockMat.map = nextTex;
                    rockMat.needsUpdate = true;
                }),
            );
            allStones.forEach((r, i) => {
                const j = hash2(Math.floor(r.x) + 11, Math.floor(r.y) + 5);
                q.setFromEuler(new THREE.Euler(j * 2, j * 7, j * 3));
                const sz = r.cliff ? 16 + j * 14 : 22 + j * 8;
                s.set(sz, sz * (r.cliff ? 0.9 + j : 0.7), sz);
                p.set(r.x, r.cliff ? 6 : 4, r.y);
                m.compose(p, q, s);
                mesh.setMatrixAt(i, m);
                col.setHSL(0.08, 0.06, r.cliff ? 0.36 + j * 0.12 : 0.55 + j * 0.1);
                mesh.setColorAt(i, col);
            });
        }

        // Gold resource nodes: a crystal cluster.
        if (input.resourceNodes.length > 0) {
            const per = 5;
            const mesh = makeInst(g.crystal, 0xf2c14e, input.resourceNodes.length * per, false);
            (mesh.material as THREE.MeshLambertMaterial).emissive.setHex(0x4a3200);
            let k = 0;
            for (const node of input.resourceNodes) {
                for (let c = 0; c < per; c++) {
                    const j = hash2(Math.floor(node.x) + c * 13, Math.floor(node.y) - c * 7);
                    const ang = (c / per) * Math.PI * 2 + j;
                    const rad = c === 0 ? 0 : 7 + j * 5;
                    q.setFromEuler(new THREE.Euler((j - 0.5) * 0.7, j * 3, (j - 0.5) * 0.7));
                    const sz = c === 0 ? 30 : 14 + j * 10;
                    s.set(sz, sz, sz);
                    p.set(node.x + Math.cos(ang) * rad, sz * 0.25, node.y + Math.sin(ang) * rad);
                    m.compose(p, q, s);
                    mesh.setMatrixAt(k++, m);
                }
            }
        }

        // Dispose any prop geometry that had zero instances to avoid GPU memory leaks on map rebuilds.
        for (const geo of Object.values(g)) {
            if (!usedGeos.has(geo)) geo.dispose();
        }
    }

    /**
     * Sync per-entity instances from the ECS and the Pixi entity views, then render.
     * Must run after renderSystem() so visibility (FOW, culling, stealth, layers) is current.
     */
    public render(dt: number, alpha: number, entityGraphics: ArrayLike<unknown>, view: View3D, lighting?: DayNightLightingState) {
        if (!this.warmedUp) this.warmUpPrograms();
        if (!this._enabled || this.contextLost) return;
        this.time += dt;
        this.waterMat.uniforms.uTime.value = this.time;
        animUniforms.uAnimTime.value = this.time;
        this.anim.begin(dt);

        const vw = window.innerWidth, vh = window.innerHeight;
        const scale = view.scale;
        this.camera.syncFromAffine(view.matrix, scale, view.yaw, view.tilt, vw, vh);
        this.updateSun(view.centerX, view.centerY, scale, view.tilt, vw, vh, lighting);

        for (const id in this.batches) this.batches[id as ArchetypeId].begin();
        this.windowGlowCount = 0;
        this.effects.begin(dt, vw, vh, scale);

        const k = this.camera.k;
        const dense = ActiveEntities.dense;
        const needMask = ComponentMask.Transform | ComponentMask.Render;
        const turn = Math.min(1, dt * 10);
        for (let n = 0; n < ActiveEntities.count; n++) {
            const i = dense[n];
            if ((Masks[i] & needMask) !== needMask) continue;
            const view = entityGraphics[i] as EntityView | undefined;
            if (!view || !view.sprite) continue;
            const type = UnitType[i];
            if (isProjectileType(type)) {
                if (view.sprite.renderable) { view.sprite.renderable = false; this.hidden2D.add(view.sprite); }
                if (!view.visible || !view.sprite.visible) continue;
                this.drawProjectile(i, type, alpha, k);
                continue;
            }
            const flying = Flying[i] === 1 || (Transform.z[i] || 0) > 0;
            const arche = classifyUnitType(type, flying, Combat.attackRange[i], Combat.damageType[i]);
            if (!arche) {
                if (!view.sprite.renderable) { view.sprite.renderable = true; this.hidden2D.delete(view.sprite); }
                continue;
            }
            if (view.sprite.renderable) { view.sprite.renderable = false; this.hidden2D.add(view.sprite); }
            if (!view.visible || !view.sprite.visible) continue;

            const batch = this.batches[arche];
            const x = Transform.prevX[i] + (Transform.x[i] - Transform.prevX[i]) * alpha;
            const y = Transform.prevY[i] + (Transform.y[i] - Transform.prevY[i]) * alpha;
            const z = Transform.z[i] || 0;
            // Width only: RenderSystem's idle/bob animation resets scale.y to 1, which makes
            // sprite.height equal the raw texture height (up to 1024px) for a frame.
            const size = Math.min(160, Math.max(10, Math.abs(view.sprite.width))) * batch.modelScale;

            let h = z / k;
            if (arche === 'flyer') h = Math.max(h, size * 0.6) + Math.sin(this.time * 2.4 + i) * 2;
            else if (arche === 'ship') h = -2.4 + Math.sin(this.time * 1.6 + i) * 0.6;

            if (batch.faces) {
                const vx = Velocity.x[i], vy = Velocity.y[i];
                if (vx * vx + vy * vy > 4) {
                    const target = Math.atan2(vx, vy);
                    let d = target - this.yaw[i];
                    d = Math.atan2(Math.sin(d), Math.cos(d));
                    this.yaw[i] += d * turn;
                }
                this.tmpQ.setFromAxisAngle(this.up, this.yaw[i]);
            } else {
                this.tmpQ.identity();
            }

            const tint = view.sprite.tint;
            if (tint === 0xffffff) this.tmpC.setHex(0x8a7f6c);
            else this.tmpC.setHex(tint);

            this.tmpP.set(x, h, y);
            this.tmpS.set(size, size, size);
            this.tmpM.compose(this.tmpP, this.tmpQ, this.tmpS);
            if (batch.rig === 'static') {
                batch.push(this.tmpM, this.tmpC);
                // Place glowing dusk/night window accents on buildings & towers
                if (this.windowGlowCount < 256 && (arche === 'keep' || arche === 'building' || arche === 'tower' || arche === 'wall')) {
                    this.tmpP.set(x, h + size * 0.42, y);
                    this.tmpS.set(size * 0.9, size * 0.55, size * 0.9);
                    this.tmpQ.identity();
                    this.tmpM.compose(this.tmpP, this.tmpQ, this.tmpS);
                    this.windowGlowMesh.setMatrixAt(this.windowGlowCount++, this.tmpM);
                }
            } else {
                const a = this.anim.update(i, this.archetypeIndex(arche), x, y, size, Combat.attackCooldown[i], dt, this.sample);
                this.anim.snapshot(i, h, batch.faces ? this.yaw[i] : 0, size, this.tmpC.getHex());
                batch.push(this.tmpM, this.tmpC, a.walk, a.phase, a.attack, -1, seedFor(i));
            }
        }

        // Sync dusk/night window glow opacity and dynamic 3D PointLight pool around camera
        const glowAmt = lighting?.nightGlowFactor ?? 0;
        this.windowGlowMat.opacity = glowAmt > 0.08 ? Math.min(0.92, glowAmt * 0.95) : 0;
        this.windowGlowMesh.count = glowAmt > 0.08 ? this.windowGlowCount : 0;
        if (this.windowGlowMesh.count > 0) {
            this.windowGlowMesh.instanceMatrix.needsUpdate = true;
        }
        const isCrimsonSky = Boolean(lighting && ((lighting.sunColor3D >> 16) & 0xff) > 0xd0 && ((lighting.sunColor3D >> 8) & 0xff) < 0x70);
        this.updateNightPointLights(view.centerX, view.centerY, glowAmt, isCrimsonSky);

        this.anim.end(this.isDead);
        for (const g of this.anim.ghosts) {
            const batch = this.batches[this.archIds[g.archetype]];
            if (!batch) continue;
            this.tmpQ.setFromAxisAngle(this.up, g.yaw);
            this.tmpP.set(g.x, g.h, g.y);
            this.tmpS.set(g.size, g.size, g.size);
            this.tmpM.compose(this.tmpP, this.tmpQ, this.tmpS);
            this.tmpC.setHex(g.color);
            batch.push(this.tmpM, this.tmpC, 0, 0, -1, g.t, g.seed);
        }

        for (const id in this.batches) this.batches[id as ArchetypeId].end();
        this.effects.end();
        this.renderer.render(this.scene, this.camera);
    }

    private updateNightPointLights(cx: number, cy: number, nightGlowFactor: number, isBloodMoon: boolean) {
        if (nightGlowFactor <= 0.08) {
            for (let l = 0; l < this.nightLights.length; l++) {
                this.nightLights[l].intensity = 0;
            }
            return;
        }
        const dense = ActiveEntities.dense;
        const activeCount = ActiveEntities.count;
        const maxDistSq = 950 * 950;
        let used = 0;
        for (let k = 0; k < activeCount && used < this.nightLights.length; k++) {
            const i = dense[k];
            if ((Masks[i] & ComponentMask.Transform) === 0 || Combat.hp[i] <= 0) continue;
            const ut = UnitType[i];
            const isTorchSource =
                ut === 5 || ut === 10 || ut === 4 || ut === 22 || ut === 23 || ut === 45 ||
                ut === 75 || ut === 76 || ut === 77 || ut === 78 || ut === 79 || ut === 80 || ut === 81 ||
                ut === 21 || ut === 28 || ut === 36;
            if (!isTorchSource) continue;
            const dx = Transform.x[i] - cx;
            const dy = Transform.y[i] - cy;
            if (dx * dx + dy * dy > maxDistSq) continue;
            const pl = this.nightLights[used++];
            const flicker = 0.92 + Math.sin(this.time * 7.5 + i * 1.7) * 0.08;
            pl.position.set(Transform.x[i], 28, Transform.y[i]);
            pl.color.setHex(isBloodMoon ? 0xf87171 : (ut === 23 || ut === 28 ? 0x60a5fa : 0xffb347));
            pl.intensity = nightGlowFactor * 2.4 * flicker;
            pl.distance = 240;
        }
        for (let l = used; l < this.nightLights.length; l++) {
            this.nightLights[l].intensity = 0;
        }
    }

    /**
     * Compile every shader program (colour + shadow depth) up front. Meshes with no instances
     * are skipped by three.js, so without this each archetype/effect compiles the first time it
     * appears mid-match, stalling that frame by 30-90 ms.
     */
    private warmUpPrograms() {
        this.warmedUp = true;
        const zero = new THREE.Matrix4().makeScale(0, 0, 0);
        const touched: { mesh: THREE.InstancedMesh; count: number; visible: boolean }[] = [];
        this.scene.traverse(o => {
            const m = o as THREE.InstancedMesh;
            if (!m.isInstancedMesh || m.count > 0) return;
            touched.push({ mesh: m, count: m.count, visible: m.visible });
            m.setMatrixAt(0, zero);
            m.instanceMatrix.needsUpdate = true;
            m.count = 1;
            m.visible = true;
        });
        this.renderer.shadowMap.needsUpdate = true;
        this.renderer.render(this.scene, this.camera);
        for (const t of touched) { t.mesh.count = t.count; t.mesh.visible = t.visible; }
    }

    private drawProjectile(i: number, type: number, alpha: number, k: number) {
        const x = Transform.prevX[i] + (Transform.x[i] - Transform.prevX[i]) * alpha;
        const y = Transform.prevY[i] + (Transform.y[i] - Transform.prevY[i]) * alpha;
        const z = Transform.z[i] || 0;
        // Naval shot is flat in the sim; give it a low skim height. Others follow their arc.
        const h = type === 55 ? 7 : Math.max(2, z / k);
        const vh = type === 55 ? 0 : (Velocity.z[i] || 0) / k;
        this.effects.projectile(i, type, Combat.damageType[i], x, h, y, Velocity.x[i], vh, Velocity.y[i], 0);
    }

    /**
     * The ECS keeps no attack target, so when an attack swing starts we turn the unit
     * towards the nearest living enemy combatant within reach. Runs only on attack events.
     */
    private faceNearestEnemy(i: number, x: number, y: number) {
        const reach = (Combat.attackRange[i] || 20) + 30;
        let best = reach * reach;
        let bx = 0, by = 0, found = false;
        const me = Faction[i];
        const dense = ActiveEntities.dense;
        for (let n = 0; n < ActiveEntities.count; n++) {
            const j = dense[n];
            if (j === i || Faction[j] === me) continue;
            if ((Masks[j] & ComponentMask.Combat) === 0 || Combat.hp[j] <= 0) continue;
            if (isProjectileType(UnitType[j])) continue;
            const dx = Transform.x[j] - x, dy = Transform.y[j] - y;
            const d2 = dx * dx + dy * dy;
            if (d2 < best) { best = d2; bx = dx; by = dy; found = true; }
        }
        if (found) this.yaw[i] = Math.atan2(bx, by);
    }

    private updateSun(cx: number, cy: number, scale: number, tilt: number, vw: number, vh: number, lighting?: DayNightLightingState) {
        // A flatter view (lower tilt) shows more ground towards the horizon.
        const halfW = vw / 2 / scale, halfH = vh / 2 / scale / Math.max(0.3, tilt);
        const radius = Math.min(2600, Math.hypot(halfW, halfH) + 120);
        const cam = this.sun.shadow.camera;
        cam.left = -radius; cam.right = radius; cam.top = radius; cam.bottom = -radius;
        cam.updateProjectionMatrix();
        this.sun.target.position.set(cx, 0, cy);
        if (lighting) {
            const dist = 1600;
            const sy = Math.max(300, lighting.sunDir3D.y * dist);
            this.sun.position.set(
                cx + lighting.sunDir3D.x * dist,
                sy,
                cy + lighting.sunDir3D.z * dist,
            );
            this.sun.color.setHex(lighting.sunColor3D);
            this.sun.intensity = lighting.sunIntensity3D;
            this.hemi.color.setHex(lighting.hemiSkyColor3D);
            this.hemi.groundColor.setHex(lighting.hemiGroundColor3D);
            this.hemi.intensity = lighting.hemiIntensity3D;
            if (lighting.clearColor3D !== this.lastClearColor) {
                this.lastClearColor = lighting.clearColor3D;
                this.renderer.setClearColor(lighting.clearColor3D, 1);
            }
        } else {
            this.sun.position.set(cx - 700, 1300, cy - 520);
        }
        this.sun.target.updateMatrixWorld();
    }

    /** Give every hidden 2D sprite back to Pixi (used when 3D is switched off). */
    public restore2DSprites() {
        for (const s of this.hidden2D) if (s) s.renderable = true;
        this.hidden2D.clear();
        this.effects.clear();
    }

    public dispose() {
        this.restore2DSprites();
        window.removeEventListener('resize', this.onResize);
        for (const unsub of this.staticMaterialUnsubscribers) unsub();
        this.staticMaterialUnsubscribers = [];
        for (const id in this.batches) this.batches[id as ArchetypeId].dispose();
        for (const pl of this.nightLights) this.scene.remove(pl);
        this.nightLights = [];
        this.scene.remove(this.windowGlowMesh);
        this.windowGlowMesh.geometry.dispose();
        this.windowGlowMat.dispose();
        this.windowGlowMesh.dispose();
        this.effects.dispose();
        this.textureCompressor.dispose();
        this.waterMat.dispose();
        this.renderer.dispose();
        this.canvas.remove();
    }
}
