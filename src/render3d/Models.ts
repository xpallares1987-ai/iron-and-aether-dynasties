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

/**
 * Skeleton used by the GPU animation shader.
 * - biped: legs (limbs 1/2), weapon arm (3), off arm (4), head (5)
 * - mount: horse legs in diagonal pairs (1/2), rider weapon arm (3), horse head (5)
 * - flyer: wings (3/4)
 * - rigid: whole-body motion only (bounce, recoil, death)
 * - static: never animated (buildings, mines)
 */
export type Rig = 'biped' | 'mount' | 'flyer' | 'rigid' | 'static';

/** Weapon variant read by the attack curves in the shader. */
export const Weapon = { None: 0, Sword: 1, Spear: 2, Bow: 3, Musket: 4, Staff: 5 } as const;
export type Weapon = typeof Weapon[keyof typeof Weapon];

/** Limb ids stored in the `aLimb` vertex attribute. */
export const Limb = { Body: 0, LegL: 1, LegR: 2, Arm: 3, OffArm: 4, Head: 5 } as const;
export type Limb = typeof Limb[keyof typeof Limb];

export interface ModelSpec {
    parts: PartSpec[];
    /** Multiplier applied to the sprite size to get the model scale. */
    scale: number;
    /** Whether the model turns to face its movement direction. */
    faces: boolean;
    rig: Rig;
    weapon: Weapon;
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

/** Tag a geometry's vertices with the limb they belong to and the joint they rotate around. */
function limb(g: THREE.BufferGeometry, id: Limb, pivot: [number, number, number]): THREE.BufferGeometry {
    const geo = g.index ? g.toNonIndexed() : g;
    const n = geo.getAttribute('position').count;
    const ids = new Float32Array(n).fill(id);
    const piv = new Float32Array(n * 3);
    for (let v = 0; v < n; v++) { piv[v * 3] = pivot[0]; piv[v * 3 + 1] = pivot[1]; piv[v * 3 + 2] = pivot[2]; }
    geo.setAttribute('aLimb', new THREE.BufferAttribute(ids, 1));
    geo.setAttribute('aPivot', new THREE.BufferAttribute(piv, 3));
    return geo;
}

function group(color: number, geos: THREE.BufferGeometry[], emissive?: number): PartSpec {
    // Untagged pieces belong to the body; every merged geometry needs the same attribute set.
    const tagged = geos.map(g => g.getAttribute('aLimb') ? g : limb(g, Limb.Body, [0, 0, 0]));
    const merged = mergeGeometries(tagged, false)!;
    merged.computeVertexNormals();
    merged.computeBoundingSphere();
    return { geometry: merged, color, emissive };
}

// --- Bipeds -----------------------------------------------------------------------------
// Joints (model space): hips at y 0.4, shoulders at y 0.74 (x ±0.24), neck at y 0.76.
const HIP_L: [number, number, number] = [-0.08, 0.4, 0];
const HIP_R: [number, number, number] = [0.08, 0.4, 0];
const SHOULDER_R: [number, number, number] = [0.24, 0.74, 0];
const SHOULDER_L: [number, number, number] = [-0.24, 0.74, 0];
const NECK: [number, number, number] = [0, 0.76, 0];
const HAND_R: [number, number, number] = [0.27, 0.5, 0.1];
const HAND_L: [number, number, number] = [-0.27, 0.5, 0.1];

function bipedBase(shield: boolean): PartSpec[] {
    const legs = [
        limb(box(0.11, 0.36, 0.12, { p: [-0.08, 0.22, 0] }), Limb.LegL, HIP_L),
        limb(box(0.13, 0.07, 0.2, { p: [-0.08, 0.035, 0.04] }), Limb.LegL, HIP_L),
        limb(box(0.11, 0.36, 0.12, { p: [0.08, 0.22, 0] }), Limb.LegR, HIP_R),
        limb(box(0.13, 0.07, 0.2, { p: [0.08, 0.035, 0.04] }), Limb.LegR, HIP_R),
    ];
    const team = [
        cyl(0.19, 0.22, 0.36, { p: [0, 0.58, 0] }, 8),
        limb(box(0.09, 0.28, 0.09, { p: [0.25, 0.6, 0.02] }), Limb.Arm, SHOULDER_R),
        limb(box(0.09, 0.28, 0.09, { p: [-0.25, 0.6, 0.02] }), Limb.OffArm, SHOULDER_L),
    ];
    if (shield) team.push(limb(cyl(0.17, 0.17, 0.05, { p: [-0.3, 0.55, 0.08], r: [0, 0, Math.PI / 2] }, 12), Limb.OffArm, SHOULDER_L));
    return [
        group(PALETTE.leather, [...legs, cyl(0.17, 0.19, 0.1, { p: [0, 0.42, 0] }, 8)]),
        group(TEAM, team),
        group(PALETTE.skin, [
            limb(sphere(0.12, { p: [0, 0.88, 0.02] }), Limb.Head, NECK),
            limb(sphere(0.05, { p: [0.27, 0.46, 0.06] }), Limb.Arm, SHOULDER_R),
            limb(sphere(0.05, { p: [-0.27, 0.46, 0.06] }), Limb.OffArm, SHOULDER_L),
        ]),
    ];
}

function biped(weapon: Weapon): ModelSpec {
    const arm = (g: THREE.BufferGeometry) => limb(g, Limb.Arm, SHOULDER_R);
    const off = (g: THREE.BufferGeometry) => limb(g, Limb.OffArm, SHOULDER_L);
    const helmet = limb(sphere(0.135, { p: [0, 0.92, 0], s: [1, 0.75, 1] }), Limb.Head, NECK);
    const pauldrons = box(0.44, 0.06, 0.28, { p: [0, 0.77, 0] });
    const parts: PartSpec[] = [];
    switch (weapon) {
        case Weapon.Sword:
            parts.push(...bipedBase(true),
                group(PALETTE.steel, [helmet, pauldrons, arm(box(0.05, 0.46, 0.018, { p: [HAND_R[0], 0.68, 0.16] }))]),
                group(PALETTE.gold, [arm(box(0.16, 0.03, 0.04, { p: [HAND_R[0], 0.46, 0.14] }))]));
            break;
        case Weapon.Spear:
            parts.push(...bipedBase(true),
                group(PALETTE.wood, [arm(box(0.035, 1.15, 0.035, { p: [HAND_R[0], 0.62, HAND_R[2]] }))]),
                group(PALETTE.steel, [helmet, pauldrons, arm(cone(0.04, 0.16, { p: [HAND_R[0], 1.27, HAND_R[2]] }, 6))]));
            break;
        case Weapon.Bow: {
            const bow = new THREE.TorusGeometry(0.3, 0.018, 4, 12, Math.PI);
            parts.push(...bipedBase(false),
                group(PALETTE.darkWood, [off(xf(bow, { p: [HAND_L[0], 0.58, 0.2], r: [0, Math.PI / 2, Math.PI / 2] }))]),
                group(PALETTE.sail, [off(box(0.008, 0.6, 0.008, { p: [HAND_L[0], 0.58, 0.2] }))]),
                group(PALETTE.leather, [
                    cyl(0.05, 0.05, 0.38, { p: [0.08, 0.66, -0.2], r: [0.3, 0, 0.25] }, 6),
                    limb(cone(0.15, 0.12, { p: [0, 1.02, 0] }, 8), Limb.Head, NECK),
                ]));
            break;
        }
        case Weapon.Musket:
            parts.push(...bipedBase(false),
                group(PALETTE.darkSteel, [helmet, arm(box(0.04, 0.04, 0.72, { p: [0.12, 0.62, 0.34] }))]),
                group(PALETTE.wood, [arm(box(0.06, 0.1, 0.3, { p: [0.14, 0.6, -0.02] }))]));
            break;
        case Weapon.Staff:
        default:
            parts.push(...bipedBase(false),
                group(PALETTE.darkWood, [arm(box(0.04, 1.05, 0.04, { p: [HAND_R[0], 0.58, HAND_R[2]] }))]),
                group(0x7dd3fc, [arm(ico(0.07, { p: [HAND_R[0], 1.14, HAND_R[2]] }))], 0x2563eb),
                group(TEAM, [limb(cone(0.16, 0.3, { p: [0, 1.04, 0] }, 8), Limb.Head, NECK)]));
            break;
    }
    return { scale: 1.0, faces: true, rig: 'biped', weapon, parts };
}

// --- Mounted ----------------------------------------------------------------------------
function mounted(weapon: typeof Weapon.Spear | typeof Weapon.Bow): ModelSpec {
    const legTop = 0.36;
    // Diagonal pairs move together (trot): front-left + back-right, front-right + back-left.
    const legs = [[-0.1, 0.28, Limb.LegL], [0.1, -0.28, Limb.LegL], [0.1, 0.28, Limb.LegR], [-0.1, -0.28, Limb.LegR]] as const;
    const RIDER_SHOULDER: [number, number, number] = [0.15, 0.98, -0.04];
    const NECK_BASE: [number, number, number] = [0, 0.6, 0.36];
    const arm = (g: THREE.BufferGeometry) => limb(g, Limb.Arm, RIDER_SHOULDER);
    const weaponParts = weapon === Weapon.Spear
        ? [group(PALETTE.steel, [
            sphere(0.11, { p: [0, 1.11, -0.04], s: [1, 0.7, 1] }),
            arm(box(0.035, 0.035, 0.95, { p: [0.18, 0.9, 0.3] })),
        ])]
        : [group(PALETTE.darkWood, [arm(xf(new THREE.TorusGeometry(0.26, 0.016, 4, 12, Math.PI), { p: [0.2, 0.92, 0.12], r: [0, Math.PI / 2, Math.PI / 2] }))]),
            group(PALETTE.leather, [limb(cone(0.13, 0.11, { p: [0, 1.2, -0.02] }, 8), Limb.Body, [0, 0, 0])])];
    return {
        scale: 1.0,
        faces: true,
        rig: 'mount',
        weapon,
        parts: [
            group(PALETTE.horse, [
                box(0.3, 0.3, 0.78, { p: [0, 0.48, 0] }),
                limb(box(0.18, 0.32, 0.18, { p: [0, 0.72, 0.42], r: [-0.5, 0, 0] }), Limb.Head, NECK_BASE),
                limb(box(0.16, 0.14, 0.3, { p: [0, 0.82, 0.58] }), Limb.Head, NECK_BASE),
                ...legs.map(([x, z, id]) => limb(box(0.08, 0.36, 0.08, { p: [x, 0.18, z] }), id, [x, legTop, z])),
            ]),
            group(TEAM, [
                box(0.34, 0.06, 0.4, { p: [0, 0.64, -0.02] }),
                cyl(0.13, 0.15, 0.32, { p: [0, 0.86, -0.04] }, 8),
                arm(box(0.07, 0.24, 0.07, { p: [0.17, 0.86, 0.02] })),
            ]),
            group(PALETTE.skin, [sphere(0.1, { p: [0, 1.08, -0.02] })]),
            ...weaponParts,
        ],
    };
}

function siege(): ModelSpec {
    return {
        scale: 1.0,
        faces: true,
        rig: 'rigid',
        weapon: Weapon.None,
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
        rig: 'flyer',
        weapon: Weapon.None,
        parts: [
            group(TEAM, [
                sphere(0.22, { p: [0, 0.5, 0], s: [0.9, 0.8, 1.6] }),
            ]),
            group(PALETTE.leather, [
                limb(box(0.55, 0.04, 0.34, { p: [-0.3, 0.6, -0.02] }), Limb.OffArm, [-0.08, 0.6, 0]),
                limb(box(0.55, 0.04, 0.34, { p: [0.3, 0.6, -0.02] }), Limb.Arm, [0.08, 0.6, 0]),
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
        rig: 'rigid',
        weapon: Weapon.None,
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
        rig: 'static',
        weapon: Weapon.None,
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
        rig: 'static',
        weapon: Weapon.None,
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
        rig: 'static',
        weapon: Weapon.None,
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
        rig: 'static',
        weapon: Weapon.None,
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
        rig: 'static',
        weapon: Weapon.None,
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

/** Rock mound with a dark mouth: cave entrances and tunnel shafts. */
function cave(): ModelSpec {
    return {
        scale: 0.9,
        faces: false,
        rig: 'static',
        weapon: Weapon.None,
        parts: [
            group(PALETTE.darkStone, [
                dodeca(0.46, { p: [0, 0.2, -0.08], s: [1.15, 0.75, 0.95] }),
                dodeca(0.24, { p: [-0.34, 0.12, 0.16] }),
                dodeca(0.2, { p: [0.36, 0.1, 0.12] }),
            ]),
            group(0x14110e, [box(0.34, 0.28, 0.06, { p: [0, 0.14, 0.36] })]),
            group(PALETTE.darkWood, [
                box(0.44, 0.05, 0.06, { p: [0, 0.31, 0.4] }),
                box(0.05, 0.3, 0.06, { p: [-0.2, 0.15, 0.4] }),
                box(0.05, 0.3, 0.06, { p: [0.2, 0.15, 0.4] }),
            ]),
        ],
    };
}

/** Stacked angular rock shelf. */
function cliff(): ModelSpec {
    return {
        scale: 1.0,
        faces: false,
        rig: 'static',
        weapon: Weapon.None,
        parts: [
            group(PALETTE.stone, [
                box(0.9, 0.5, 0.6, { p: [0, 0.25, 0], r: [0, 0.2, 0] }),
                box(0.55, 0.35, 0.45, { p: [-0.12, 0.62, -0.06], r: [0, -0.3, 0] }),
            ]),
            group(PALETTE.darkStone, [
                dodeca(0.22, { p: [0.4, 0.12, 0.3] }),
                dodeca(0.18, { p: [-0.42, 0.1, 0.28] }),
                box(0.3, 0.2, 0.3, { p: [0.22, 0.85, 0.02], r: [0.1, 0.5, 0] }),
            ]),
        ],
    };
}

/** Plank deck on posts with side rails. */
function bridge(): ModelSpec {
    return {
        scale: 1.0,
        faces: false,
        rig: 'static',
        weapon: Weapon.None,
        parts: [
            group(PALETTE.wood, [box(1.0, 0.06, 0.46, { p: [0, 0.14, 0] })]),
            group(PALETTE.darkWood, [
                ...[-0.45, 0, 0.45].flatMap(x => [-0.21, 0.21].map(z => box(0.06, 0.32, 0.06, { p: [x, 0.16, z] }))),
                ...[-0.21, 0.21].map(z => box(1.0, 0.04, 0.04, { p: [0, 0.34, z] })),
            ]),
        ],
    };
}

/** Cluster of glowing crystals on a rock base. */
function crystals(): ModelSpec {
    return {
        scale: 0.8,
        faces: false,
        rig: 'static',
        weapon: Weapon.None,
        parts: [
            group(PALETTE.darkStone, [dodeca(0.3, { p: [0, 0.08, 0], s: [1.2, 0.5, 1.1] })]),
            group(0x7dd3fc, [
                octa(0.12, { p: [0, 0.36, 0], s: [0.7, 2.0, 0.7] }),
                octa(0.09, { p: [0.18, 0.26, 0.08], r: [0, 0, -0.4], s: [0.7, 1.8, 0.7] }),
                octa(0.08, { p: [-0.16, 0.24, -0.06], r: [0.3, 0, 0.4], s: [0.7, 1.7, 0.7] }),
            ], 0x0e5a8a),
        ],
    };
}

export type ArchetypeId =
    | 'sword' | 'spear' | 'bow' | 'musket' | 'staff'
    | 'cavalryMelee' | 'cavalryRanged'
    | 'siege' | 'flyer' | 'ship' | 'tower' | 'wall' | 'keep' | 'building' | 'goldMine'
    | 'cave' | 'cliff' | 'bridge' | 'crystals';

export function buildArchetypes(): Record<ArchetypeId, ModelSpec> {
    return {
        sword: biped(Weapon.Sword),
        spear: biped(Weapon.Spear),
        bow: biped(Weapon.Bow),
        musket: biped(Weapon.Musket),
        staff: biped(Weapon.Staff),
        cavalryMelee: mounted(Weapon.Spear),
        cavalryRanged: mounted(Weapon.Bow),
        siege: siege(),
        flyer: flyer(),
        ship: ship(),
        tower: tower(),
        wall: wall(),
        keep: keep(),
        building: building(),
        goldMine: goldMine(),
        cave: cave(),
        cliff: cliff(),
        bridge: bridge(),
        crystals: crystals(),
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
export const KEEP_2D = set(3, 14, 38, 55, 98, 115, 145, 161, 233);
const CAVES = set(118, 119);
const CLIFFS = set(130);
const BRIDGES = set(129);
const CRYSTALS = set(120);
const CAVALRY = set(8, 35, 85, 88, 111, 112, 114, 152);
const SIEGE = set(13, 26, 27, 44, 102, 108, 128, 141, 143, 230, 231, 232, 241);
const FLYERS = set(24, 25, 50, 62, 63, 64, 65, 66, 67, 89, 105, 113, 124, 140);
const SHIPS = set(47, 48, 49, 56, 57, 58, 59, 60, 61, 160);
const TOWERS = set(4, 22, 23, 45, 116, 168, 240);
const WALLS = set(11, 32);
const KEEPS = set(5, 10, 75, 76, 77, 78, 79, 80, 81, 139, 149, 150, 151);
const GOLD_MINES = set(31, 39);
const BUILDINGS = set(7, 9, 29, 30, 46, 51, 52, 68, 69, 70, 71, 72, 73, 74, 95, 96, 97, 103, 104, 106, 107, 109, 110, 117, 148, 245, 246);

/** Attack reach (world px) from which a unit counts as ranged; melee reach tops out around 40. */
export const RANGED_REACH = 60;
/** Melee reach from which a footman carries a polearm instead of a sword. */
export const POLEARM_REACH = 28;

/** Weapon archetype for a foot soldier, derived from its combat stats. */
export function infantryWeapon(range: number, damageType: number): ArchetypeId {
    if (range >= RANGED_REACH) {
        if (damageType === 2) return 'staff';     // Magic
        if (damageType >= 3) return 'musket';     // Siege / Chaos: gunpowder
        return 'bow';
    }
    if (range >= POLEARM_REACH || damageType === 1) return 'spear'; // Piercing melee = pikes
    return 'sword';
}

const MOBILE_GROUND = new Set<ArchetypeId>(['sword', 'spear', 'bow', 'musket', 'staff', 'cavalryMelee', 'cavalryRanged', 'siege']);
const typeCache = new Map<number, ArchetypeId | null>();

/** Forget cached classifications (tests, or after unit stats are rebalanced). */
export function resetClassificationCache() { typeCache.clear(); }

/**
 * Pick the 3D archetype for a unit type. Buildings, ships and flyers come from fixed ID sets;
 * everything else is classified from the first entity's combat stats and cached per type.
 * The flying flag is applied after the cache lookup, so a type that can take off still caches its ground model.
 */
export function classifyUnitType(type: number, flying: boolean, range = 0, damageType = 0): ArchetypeId | null {
    let arche = typeCache.get(type);
    if (arche === undefined) {
        arche = classifyUncached(type, range, damageType);
        typeCache.set(type, arche);
    }
    return flying && arche !== null && MOBILE_GROUND.has(arche) ? 'flyer' : arche;
}

function classifyUncached(type: number, range: number, damageType: number): ArchetypeId | null {
    if (KEEP_2D.has(type)) return null;
    if (GOLD_MINES.has(type)) return 'goldMine';
    if (CAVES.has(type)) return 'cave';
    if (CLIFFS.has(type)) return 'cliff';
    if (BRIDGES.has(type)) return 'bridge';
    if (CRYSTALS.has(type)) return 'crystals';
    if (KEEPS.has(type)) return 'keep';
    if (TOWERS.has(type)) return 'tower';
    if (WALLS.has(type)) return 'wall';
    if (BUILDINGS.has(type)) return 'building';
    if (SHIPS.has(type)) return 'ship';
    if (FLYERS.has(type)) return 'flyer';
    if (CAVALRY.has(type)) return range >= RANGED_REACH ? 'cavalryRanged' : 'cavalryMelee';
    if (SIEGE.has(type)) return 'siege';
    return infantryWeapon(range, damageType);
}
