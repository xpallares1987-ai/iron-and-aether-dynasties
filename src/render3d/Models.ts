import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * Procedural low-poly model kit. Every model is authored in a unit footprint
 * (about 1 wide, forward = +Z, ground at y = 0) and scaled per entity from its
 * 2D sprite size. Parts are grouped by colour so each group becomes one InstancedMesh.
 * All art is original and generated in code; no external assets.
 */

export const TEAM = -1; // colour slot replaced by the entity's team colour

export interface PartSpec {
    geometry: THREE.BufferGeometry;
    color: number; // TEAM or a fixed hex colour
    emissive?: number;
}

export interface ModelSpec {
    parts: PartSpec[];
    /** Multiplier applied to the sprite size to get the model scale. */
    scale: number;
    /** Whether the model turns to face its movement direction. */
    faces: boolean;
}

const PALETTE = {
    leather: 0x5b4636,
    skin: 0xd9a77c,
    steel: 0xa7b0bb,
    darkSteel: 0x4b5563,
    wood: 0x7c5a3a,
    darkWood: 0x4a3423,
    stone: 0x9a948a,
    darkStone: 0x6b665f,
    plaster: 0xcdbb94,
    horse: 0x6b4a32,
    gold: 0xf5c542,
    sail: 0xe9e2cf,
    thatch: 0x8a6b3f,
};

type Xf = { p?: [number, number, number]; r?: [number, number, number]; s?: [number, number, number] };

function xf(g: THREE.BufferGeometry, t: Xf): THREE.BufferGeometry {
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(...(t.r ?? [0, 0, 0])));
    m.compose(new THREE.Vector3(...(t.p ?? [0, 0, 0])), q, new THREE.Vector3(...(t.s ?? [1, 1, 1])));
    g.applyMatrix4(m);
    // Merging needs identical attribute sets; drop uv on everything for consistency.
    g.deleteAttribute('uv');
    return g;
}

const box = (w: number, h: number, d: number, t: Xf) => xf(new THREE.BoxGeometry(w, h, d), t);
const cyl = (rt: number, rb: number, h: number, t: Xf, seg = 10) => xf(new THREE.CylinderGeometry(rt, rb, h, seg), t);
const cone = (r: number, h: number, t: Xf, seg = 10) => xf(new THREE.ConeGeometry(r, h, seg), t);
const sphere = (r: number, t: Xf, w = 10, h = 8) => xf(new THREE.SphereGeometry(r, w, h), t);
const ico = (r: number, t: Xf, detail = 0) => xf(new THREE.IcosahedronGeometry(r, detail), t);
const dodeca = (r: number, t: Xf) => xf(new THREE.DodecahedronGeometry(r, 0), t);
const octa = (r: number, t: Xf) => xf(new THREE.OctahedronGeometry(r, 0), t);

function group(color: number, geos: THREE.BufferGeometry[], emissive?: number): PartSpec {
    const merged = mergeGeometries(geos.map(g => g.index ? g.toNonIndexed() : g), false)!;
    merged.computeVertexNormals();
    merged.computeBoundingSphere();
    return { geometry: merged, color, emissive };
}

function infantry(): ModelSpec {
    return {
        scale: 1.0,
        faces: true,
        parts: [
            group(PALETTE.leather, [
                cyl(0.15, 0.19, 0.42, { p: [0, 0.21, 0] }, 8),
                box(0.14, 0.08, 0.2, { p: [-0.08, 0.04, 0.04] }),
                box(0.14, 0.08, 0.2, { p: [0.08, 0.04, 0.04] }),
            ]),
            group(TEAM, [
                cyl(0.19, 0.23, 0.34, { p: [0, 0.58, 0] }, 8),
                cyl(0.17, 0.17, 0.05, { p: [-0.27, 0.55, 0.06], r: [0, 0, Math.PI / 2] }, 12),
            ]),
            group(PALETTE.skin, [sphere(0.12, { p: [0, 0.86, 0.02] })]),
            group(PALETTE.steel, [
                sphere(0.135, { p: [0, 0.9, 0], s: [1, 0.75, 1] }),
                box(0.04, 0.62, 0.04, { p: [0.27, 0.62, 0.12], r: [0.35, 0, 0] }),
                box(0.42, 0.06, 0.3, { p: [0, 0.76, 0] }),
            ]),
        ],
    };
}

function cavalry(): ModelSpec {
    return {
        scale: 1.0,
        faces: true,
        parts: [
            group(PALETTE.horse, [
                box(0.3, 0.3, 0.78, { p: [0, 0.48, 0] }),
                box(0.18, 0.32, 0.18, { p: [0, 0.72, 0.42], r: [-0.5, 0, 0] }),
                box(0.16, 0.14, 0.3, { p: [0, 0.82, 0.58] }),
                ...[[-0.1, 0.28], [0.1, 0.28], [-0.1, -0.28], [0.1, -0.28]].map(([x, z]) =>
                    box(0.08, 0.36, 0.08, { p: [x, 0.18, z] })),
            ]),
            group(TEAM, [
                box(0.34, 0.06, 0.4, { p: [0, 0.64, -0.02] }),
                cyl(0.13, 0.15, 0.32, { p: [0, 0.86, -0.04] }, 8),
            ]),
            group(PALETTE.skin, [sphere(0.1, { p: [0, 1.08, -0.02] })]),
            group(PALETTE.steel, [
                sphere(0.11, { p: [0, 1.11, -0.04], s: [1, 0.7, 1] }),
                box(0.035, 0.035, 0.95, { p: [0.18, 0.9, 0.3] }),
            ]),
        ],
    };
}

function siege(): ModelSpec {
    return {
        scale: 1.0,
        faces: true,
        parts: [
            group(PALETTE.wood, [
                box(0.56, 0.16, 0.86, { p: [0, 0.3, 0] }),
                box(0.08, 0.5, 0.08, { p: [-0.2, 0.6, -0.1] }),
                box(0.08, 0.5, 0.08, { p: [0.2, 0.6, -0.1] }),
                box(0.48, 0.08, 0.08, { p: [0, 0.82, -0.1] }),
                box(0.07, 0.07, 0.8, { p: [0, 0.72, 0.15], r: [-0.55, 0, 0] }),
            ]),
            group(PALETTE.darkWood, [
                ...[[-0.31, 0.28], [0.31, 0.28], [-0.31, -0.28], [0.31, -0.28]].map(([x, z]) =>
                    cyl(0.16, 0.16, 0.07, { p: [x, 0.16, z], r: [0, 0, Math.PI / 2] }, 12)),
            ]),
            group(TEAM, [box(0.03, 0.18, 0.24, { p: [0, 1.0, -0.2] })]),
            group(PALETTE.darkStone, [sphere(0.1, { p: [0, 0.98, 0.5] })]),
        ],
    };
}

function flyer(): ModelSpec {
    return {
        scale: 1.0,
        faces: true,
        parts: [
            group(TEAM, [
                sphere(0.22, { p: [0, 0.5, 0], s: [0.9, 0.8, 1.6] }),
            ]),
            group(PALETTE.leather, [
                box(1.1, 0.04, 0.34, { p: [0, 0.6, -0.02], r: [0, 0, 0] }),
                cone(0.1, 0.4, { p: [0, 0.5, -0.5], r: [-Math.PI / 2, 0, 0] }, 6),
            ]),
            group(PALETTE.darkStone, [
                sphere(0.12, { p: [0, 0.6, 0.38] }),
                cone(0.05, 0.16, { p: [0, 0.6, 0.54], r: [Math.PI / 2, 0, 0] }, 6),
            ]),
        ],
    };
}

function ship(): ModelSpec {
    const hull = new THREE.CylinderGeometry(0.32, 0.18, 1.0, 8, 1, false);
    return {
        scale: 1.05,
        faces: true,
        parts: [
            group(PALETTE.darkWood, [
                xf(hull, { p: [0, 0.14, 0], r: [Math.PI / 2, 0, 0], s: [1, 1, 0.55] }),
                cone(0.2, 0.3, { p: [0, 0.16, 0.62], r: [Math.PI / 2, 0, 0], s: [1.6, 1, 0.7] }, 8),
            ]),
            group(PALETTE.wood, [
                box(0.5, 0.05, 0.9, { p: [0, 0.3, 0] }),
                cyl(0.03, 0.035, 1.0, { p: [0, 0.8, 0.05] }, 6),
                box(0.6, 0.03, 0.03, { p: [0, 1.05, 0.05] }),
            ]),
            group(TEAM, [
                box(0.56, 0.5, 0.025, { p: [0, 0.78, 0.07] }),
                box(0.02, 0.12, 0.2, { p: [0, 1.36, 0.1] }),
            ]),
        ],
    };
}

function tower(): ModelSpec {
    return {
        scale: 1.0,
        faces: false,
        parts: [
            group(PALETTE.stone, [
                cyl(0.27, 0.33, 1.15, { p: [0, 0.575, 0] }, 10),
                cyl(0.36, 0.33, 0.16, { p: [0, 1.22, 0] }, 10),
            ]),
            group(PALETTE.darkStone, [
                ...Array.from({ length: 8 }, (_, a) => {
                    const ang = (a / 8) * Math.PI * 2;
                    return box(0.09, 0.1, 0.09, { p: [Math.cos(ang) * 0.32, 1.34, Math.sin(ang) * 0.32] });
                }),
                box(0.12, 0.2, 0.04, { p: [0, 0.75, 0.31] }),
            ]),
            group(TEAM, [
                cone(0.3, 0.5, { p: [0, 1.6, 0] }, 10),
                box(0.02, 0.14, 0.18, { p: [0, 1.98, 0.09] }),
            ]),
        ],
    };
}

function wall(): ModelSpec {
    return {
        scale: 1.0,
        faces: false,
        parts: [
            group(PALETTE.stone, [box(1.0, 0.62, 0.62, { p: [0, 0.31, 0] })]),
            group(PALETTE.darkStone, [
                ...[-0.36, -0.12, 0.12, 0.36].map(x => box(0.14, 0.14, 0.62, { p: [x, 0.69, 0] })),
            ]),
        ],
    };
}

function keep(): ModelSpec {
    const corners: [number, number][] = [[-0.38, -0.38], [0.38, -0.38], [-0.38, 0.38], [0.38, 0.38]];
    return {
        scale: 1.0,
        faces: false,
        parts: [
            group(PALETTE.stone, [
                box(0.78, 0.42, 0.78, { p: [0, 0.21, 0] }),
                box(0.46, 0.95, 0.46, { p: [0, 0.475, -0.05] }),
                ...corners.map(([x, z]) => cyl(0.12, 0.14, 0.7, { p: [x, 0.35, z] }, 8)),
            ]),
            group(PALETTE.darkStone, [
                box(0.2, 0.26, 0.04, { p: [0, 0.13, 0.4] }),
                ...[-0.15, 0, 0.15].map(x => box(0.09, 0.09, 0.09, { p: [x, 1.0, 0.18] })),
            ]),
            group(TEAM, [
                ...corners.map(([x, z]) => cone(0.16, 0.3, { p: [x, 0.85, z] }, 8)),
                cone(0.36, 0.42, { p: [0, 1.16, -0.05] }, 4),
                box(0.02, 0.16, 0.24, { p: [0, 1.5, 0.07] }),
            ]),
        ],
    };
}

function building(): ModelSpec {
    return {
        scale: 0.95,
        faces: false,
        parts: [
            group(PALETTE.plaster, [box(0.78, 0.46, 0.7, { p: [0, 0.23, 0] })]),
            group(PALETTE.darkWood, [
                box(0.8, 0.06, 0.72, { p: [0, 0.03, 0] }),
                ...[-0.39, 0.39].map(x => box(0.05, 0.46, 0.05, { p: [x, 0.23, 0.35] })),
                box(0.18, 0.28, 0.03, { p: [0, 0.14, 0.36] }),
            ]),
            group(TEAM, [
                xf(new THREE.ConeGeometry(0.62, 0.42, 4), { p: [0, 0.67, 0], r: [0, Math.PI / 4, 0], s: [1, 1, 0.9] }),
            ]),
        ],
    };
}

function goldMine(): ModelSpec {
    return {
        scale: 0.9,
        faces: false,
        parts: [
            group(PALETTE.darkStone, [
                dodeca(0.42, { p: [0, 0.22, 0], s: [1.1, 0.7, 1] }),
                dodeca(0.22, { p: [0.3, 0.12, 0.2] }),
            ]),
            group(PALETTE.darkWood, [
                box(0.3, 0.05, 0.05, { p: [0, 0.4, 0.42] }),
                box(0.05, 0.36, 0.05, { p: [-0.13, 0.2, 0.42] }),
                box(0.05, 0.36, 0.05, { p: [0.13, 0.2, 0.42] }),
            ]),
            group(PALETTE.gold, [
                octa(0.1, { p: [-0.2, 0.48, 0.05], s: [0.7, 1.6, 0.7] }),
                octa(0.08, { p: [0.12, 0.5, -0.12], s: [0.7, 1.6, 0.7] }),
                octa(0.07, { p: [0.28, 0.3, 0.12], s: [0.7, 1.5, 0.7] }),
            ], 0x5a3d00),
        ],
    };
}

export type ArchetypeId = 'infantry' | 'cavalry' | 'siege' | 'flyer' | 'ship' | 'tower' | 'wall' | 'keep' | 'building' | 'goldMine';

export function buildArchetypes(): Record<ArchetypeId, ModelSpec> {
    return {
        infantry: infantry(),
        cavalry: cavalry(),
        siege: siege(),
        flyer: flyer(),
        ship: ship(),
        tower: tower(),
        wall: wall(),
        keep: keep(),
        building: building(),
        goldMine: goldMine(),
    };
}

/** Static scenery pieces (instanced once per map). */
export function buildPropGeometries() {
    return {
        trunk: cyl(0.06, 0.09, 0.4, { p: [0, 0.2, 0] }, 6),
        pineLow: cone(0.42, 0.7, { p: [0, 0.6, 0] }, 7),
        pineHigh: cone(0.3, 0.6, { p: [0, 1.0, 0] }, 7),
        broadleaf: ico(0.4, { p: [0, 0.78, 0], s: [1, 0.85, 1] }, 1),
        rock: dodeca(0.5, {}),
        crystal: octa(0.18, { s: [0.7, 1.8, 0.7] }),
    };
}

// Unit type classification (indices follow the unitTypeNames table in main.ts).
const set = (...ids: number[]) => new Set(ids);
export const KEEP_2D = set(3, 14, 38, 55, 98, 115, 118, 119, 120, 129, 130, 145, 161, 233);
const CAVALRY = set(8, 35, 85, 88, 111, 112, 114, 152);
const SIEGE = set(13, 26, 27, 44, 102, 108, 128, 141, 143, 230, 231, 232, 241);
const FLYERS = set(24, 25, 50, 62, 63, 64, 65, 66, 67, 89, 105, 113, 124, 140);
const SHIPS = set(47, 48, 49, 56, 57, 58, 59, 60, 61, 160);
const TOWERS = set(4, 22, 23, 45, 116, 168, 240);
const WALLS = set(11, 32);
const KEEPS = set(5, 10, 75, 76, 77, 78, 79, 80, 81, 139, 149, 150, 151);
const GOLD_MINES = set(31, 39);
const BUILDINGS = set(7, 9, 29, 30, 46, 51, 52, 68, 69, 70, 71, 72, 73, 74, 95, 96, 97, 103, 104, 106, 107, 109, 110, 117, 148, 245, 246);

export function classifyUnitType(type: number, flying: boolean): ArchetypeId | null {
    if (KEEP_2D.has(type)) return null;
    if (GOLD_MINES.has(type)) return 'goldMine';
    if (KEEPS.has(type)) return 'keep';
    if (TOWERS.has(type)) return 'tower';
    if (WALLS.has(type)) return 'wall';
    if (BUILDINGS.has(type)) return 'building';
    if (SHIPS.has(type)) return 'ship';
    if (FLYERS.has(type) || flying) return 'flyer';
    if (CAVALRY.has(type)) return 'cavalry';
    if (SIEGE.has(type)) return 'siege';
    return 'infantry';
}
