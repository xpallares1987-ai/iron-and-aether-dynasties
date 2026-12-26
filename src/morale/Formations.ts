/**
 * Tactical unit formations: geometric slot calculation, role ordering,
 * movement speed modifiers, and directional combat modifiers.
 *
 * Pure deterministic module (zero DOM / random dependencies) so lockstep
 * multiplayer, replays, and unit tests all evaluate identically.
 */

export type FormationType = 0 | 1 | 2 | 3 | 4 | 5;

export interface FormationInfo {
    id: FormationType;
    shortName: string;
    name: string;
    description: string;
    icon: string;
    buffSummary: string;
    speedMultiplier: number;
}

export const FORMATION_DEFS: readonly FormationInfo[] = [
    {
        id: 0,
        shortName: 'Line',
        name: 'Standard Line',
        description: 'Balanced two-rank battle line with melee forward and ranged behind.',
        icon: 'menu',
        buffSummary: '+10% Frontal Defense · Balanced Speed',
        speedMultiplier: 1.0,
    },
    {
        id: 1,
        shortName: 'Wedge',
        name: 'Wedge Formation',
        description: 'Arrowhead spearhead built to punch through enemy lines.',
        icon: 'move',
        buffSummary: '+35% Speed · +40% Impact Dmg · -15% Flank Armor',
        speedMultiplier: 1.35,
    },
    {
        id: 2,
        shortName: 'Shield',
        name: 'Shield Wall',
        description: 'Dense interlocking shield front that blunts arrows and frontal assaults.',
        icon: 'shield',
        buffSummary: '+50% Missile Def · +30% Front Armor · -30% Speed',
        speedMultiplier: 0.7,
    },
    {
        id: 3,
        shortName: 'Phalanx',
        name: 'Phalanx (Spear Wall)',
        description: 'Bristling pike ranks devastating against cavalry charges.',
        icon: 'sword',
        buffSummary: '+100% vs Cavalry · Knockback · -30% Rear Defense',
        speedMultiplier: 0.85,
    },
    {
        id: 4,
        shortName: 'Skirmish',
        name: 'Loose Skirmish',
        description: 'Dispersed open screen that minimizes artillery and spell splash.',
        icon: 'target',
        buffSummary: '-60% AoE & Siege Dmg · +15% Speed · Weak vs Cavalry',
        speedMultiplier: 1.15,
    },
    {
        id: 5,
        shortName: 'Square',
        name: 'Square Box',
        description: 'Hollow 360-degree defensive box shielding ranged cores inside.',
        icon: 'lock',
        buffSummary: 'Flank Immune · +20% All-Around Armor · Braced March',
        speedMultiplier: 0.3,
    },
];

export interface FormationOffsetResult {
    entityId: number;
    offsetX: number;
    offsetY: number;
}

export interface FormationCombatInput {
    attackerFormation: number;
    defenderFormation: number;
    attackerUnitType: number;
    /** 0=Normal, 1=Piercing, 2=Magic, 3=Siege, 4=Hero/Chaos */
    damageType: number;
    /** Absolute angle difference in radians [0, PI] between defender facing and incoming attack vector. */
    attackAngleDiff: number;
    isAoE?: boolean;
    attackerIsMounted?: boolean;
}

export interface FormationCombatResult {
    damageMultiplier: number;
    knockbackBonus: number;
    flankImmune: boolean;
}

/** Cavalry & fast-mount unit types vulnerable to Phalanx and strong vs Loose Skirmish. */
const CAVALRY_UNIT_TYPES = new Set<number>([8, 111, 152]);

/** Ranged, caster, healer, and siege types placed in rear ranks or inside a Square box. */
const REAR_SUPPORT_UNIT_TYPES = new Set<number>([2, 6, 13, 17, 19, 26, 27, 28, 37, 42, 43, 54, 153]);

export function isCavalryUnit(unitType: number, isMounted: boolean = false): boolean {
    return isMounted || CAVALRY_UNIT_TYPES.has(unitType);
}

export function isRearSupportUnit(unitType: number): boolean {
    return REAR_SUPPORT_UNIT_TYPES.has(unitType);
}

export function getFormationInfo(formation: number): FormationInfo {
    const idx = formation >= 0 && formation < FORMATION_DEFS.length ? formation : 0;
    return FORMATION_DEFS[idx];
}

export function getFormationSpeedMultiplier(formation: number): number {
    return getFormationInfo(formation).speedMultiplier;
}

/**
 * Computes world-space formation offsets rotated to face `facingAngle` (radians,
 * where 0 points along +X). In local formation space:
 *   +localX = forward (front of formation, facing the enemy)
 *   +localY = right flank
 */
export function computeFormationOffsets(
    entityIds: readonly number[],
    formation: FormationType,
    facingAngle: number,
    getUnitType?: (id: number) => number,
): FormationOffsetResult[] {
    const count = entityIds.length;
    if (count === 0) return [];

    // Sort melee/frontline ahead of ranged/support while keeping determinism
    const frontIds: number[] = [];
    const rearIds: number[] = [];
    for (let i = 0; i < count; i++) {
        const id = entityIds[i];
        const uType = getUnitType ? getUnitType(id) : 0;
        if (isRearSupportUnit(uType)) rearIds.push(id);
        else frontIds.push(id);
    }
    const ordered = frontIds.length > 0 && rearIds.length > 0 ? [...frontIds, ...rearIds] : [...entityIds];

    const localCoords: Array<{ lx: number; ly: number }> = new Array(count);

    if (formation === 1) {
        // WEDGE: centered arrowhead triangle pointing along +localX.
        // Row r (0-indexed) has r + 1 slots; row 0 is the spearhead apex.
        let row = 0;
        let idxInRow = 0;
        let maxRow = 0;
        const raw: Array<{ r: number; c: number; rowLen: number }> = [];
        for (let i = 0; i < count; i++) {
            raw.push({ r: row, c: idxInRow, rowLen: row + 1 });
            maxRow = row;
            idxInRow++;
            if (idxInRow >= row + 1) {
                row++;
                idxInRow = 0;
            }
        }
        const rowDepth = 26;
        const colSpacing = 28;
        const centerDepth = (maxRow * rowDepth) * 0.45;
        for (let i = 0; i < count; i++) {
            const { r, c, rowLen } = raw[i];
            const lx = centerDepth - r * rowDepth; // apex forward (+lx)
            const ly = (c - (rowLen - 1) / 2) * colSpacing;
            localCoords[i] = { lx, ly };
        }
    } else if (formation === 2) {
        // SHIELD WALL: tight interlocking 2-rank wall perpendicular to facingAngle.
        const ranks = count <= 3 ? 1 : 2;
        const cols = Math.ceil(count / ranks);
        const spacingY = 20;
        const spacingX = 18;
        for (let i = 0; i < count; i++) {
            const rank = Math.floor(i / cols);
            const col = i % cols;
            const rowCount = rank === ranks - 1 ? count - rank * cols : cols;
            const lx = ((ranks - 1) / 2 - rank) * spacingX;
            const ly = (col - (rowCount - 1) / 2) * spacingY;
            localCoords[i] = { lx, ly };
        }
    } else if (formation === 3) {
        // PHALANX: wide deep spear wall with staggered rear pike ranks.
        const ranks = count <= 4 ? 1 : count <= 14 ? 2 : 3;
        const cols = Math.max(4, Math.ceil(count / ranks));
        const spacingY = 24;
        const spacingX = 22;
        for (let i = 0; i < count; i++) {
            const rank = Math.floor(i / cols);
            const col = i % cols;
            const rowCount = Math.min(cols, count - rank * cols);
            const stagger = (rank % 2) * (spacingY * 0.35);
            const lx = ((ranks - 1) / 2 - rank) * spacingX;
            const ly = (col - (rowCount - 1) / 2) * spacingY + stagger;
            localCoords[i] = { lx, ly };
        }
    } else if (formation === 4) {
        // LOOSE SKIRMISH: wide staggered dispersion to dodge AoE/artillery.
        const cols = Math.ceil(Math.sqrt(count * 1.4));
        const rows = Math.ceil(count / cols);
        const spacingY = 46;
        const spacingX = 42;
        for (let i = 0; i < count; i++) {
            const rank = Math.floor(i / cols);
            const col = i % cols;
            const rowCount = Math.min(cols, count - rank * cols);
            const stagger = (rank % 2 === 1 ? spacingY * 0.3 : 0);
            const lx = ((rows - 1) / 2 - rank) * spacingX;
            const ly = (col - (rowCount - 1) / 2) * spacingY + stagger;
            localCoords[i] = { lx, ly };
        }
    } else if (formation === 5) {
        // SQUARE BOX: true 4-sided hollow defensive square perimeter.
        // Melee/front units form the 4 outer walls; ranged/support units shelter inside.
        const canShelterRear = frontIds.length >= 4 && rearIds.length > 0;
        const wallCount = canShelterRear ? frontIds.length : count;
        const innerCount = canShelterRear ? rearIds.length : 0;

        // Place wallCount units evenly along the 4 edges of a square of half-size R.
        const unitsPerSide = Math.max(1, Math.ceil(wallCount / 4));
        const halfSize = Math.max(28, unitsPerSide * 14);

        for (let i = 0; i < wallCount; i++) {
            const t = wallCount === 1 ? 0 : (i / wallCount) * 4;
            const side = Math.floor(t) % 4;
            const frac = t - Math.floor(t); // [0, 1)
            const edgePos = -halfSize + frac * (halfSize * 2);
            let lx = 0;
            let ly = 0;
            if (side === 0) {
                // Front wall (+lx)
                lx = halfSize;
                ly = edgePos;
            } else if (side === 1) {
                // Right wall (+ly)
                lx = halfSize - frac * (halfSize * 2);
                ly = halfSize;
            } else if (side === 2) {
                // Rear wall (-lx)
                lx = -halfSize;
                ly = halfSize - frac * (halfSize * 2);
            } else {
                // Left wall (-ly)
                lx = -halfSize + frac * (halfSize * 2);
                ly = -halfSize;
            }
            localCoords[i] = { lx, ly };
        }

        if (innerCount > 0) {
            const innerCols = Math.ceil(Math.sqrt(innerCount));
            const innerRows = Math.ceil(innerCount / innerCols);
            const innerStep = Math.min(20, (halfSize * 1.1) / Math.max(1, innerCols));
            for (let j = 0; j < innerCount; j++) {
                const r = Math.floor(j / innerCols);
                const c = j % innerCols;
                const rowLen = Math.min(innerCols, innerCount - r * innerCols);
                localCoords[wallCount + j] = {
                    lx: ((innerRows - 1) / 2 - r) * innerStep,
                    ly: (c - (rowLen - 1) / 2) * innerStep,
                };
            }
        }
    } else {
        // STANDARD LINE (0): crisp 2-to-3 rank wide battle line.
        const ranks = count <= 4 ? 1 : count <= 14 ? 2 : 3;
        const cols = Math.ceil(count / ranks);
        const spacingY = 30;
        const spacingX = 28;
        for (let i = 0; i < count; i++) {
            const rank = Math.floor(i / cols);
            const col = i % cols;
            const rowCount = Math.min(cols, count - rank * cols);
            const lx = ((ranks - 1) / 2 - rank) * spacingX;
            const ly = (col - (rowCount - 1) / 2) * spacingY;
            localCoords[i] = { lx, ly };
        }
    }

    const cos = Math.cos(facingAngle);
    const sin = Math.sin(facingAngle);
    const results: FormationOffsetResult[] = new Array(count);
    for (let i = 0; i < count; i++) {
        const { lx, ly } = localCoords[i];
        results[i] = {
            entityId: ordered[i],
            offsetX: lx * cos - ly * sin,
            offsetY: lx * sin + ly * cos,
        };
    }
    return results;
}

/**
 * Evaluates tactical damage, knockback, and flank immunity modifiers produced
 * by the attacker's and defender's active formations.
 */
export function getFormationCombatModifiers(input: FormationCombatInput): FormationCombatResult {
    const {
        attackerFormation,
        defenderFormation,
        attackerUnitType,
        damageType,
        attackAngleDiff,
        isAoE = false,
        attackerIsMounted = false,
    } = input;

    let damageMultiplier = 1.0;
    let knockbackBonus = 0;
    const flankImmune = defenderFormation === 5;

    const isFront = attackAngleDiff <= Math.PI / 3;       // <= 60°
    const isFlank = attackAngleDiff > Math.PI / 3 && attackAngleDiff <= (2 * Math.PI) / 3;
    const isRear = attackAngleDiff > (2 * Math.PI) / 3;    // > 120°
    const attackerCav = isCavalryUnit(attackerUnitType, attackerIsMounted);

    // --- Attacker Formation Bonuses ---
    if (attackerFormation === 1) {
        // Wedge: +40% impact damage & knockback punch
        damageMultiplier *= 1.4;
        knockbackBonus += 6;
    } else if (attackerFormation === 3 && attackerCav === false) {
        // Phalanx bonus applied below if target is cavalry; here phalanx vs melee is steady
    }

    // --- Defender Formation Modifiers ---
    if (defenderFormation === 0) {
        // Standard Line: +10% frontal cohesion defense
        if (isFront) damageMultiplier *= 0.9;
    } else if (defenderFormation === 1) {
        // Wedge: vulnerable on exposed flanks (-15% flank armor -> +15% incoming dmg)
        if (isFlank || isRear) damageMultiplier *= 1.15;
    } else if (defenderFormation === 2) {
        // Shield Wall: +50% missile resistance, +30% frontal armor
        if (damageType === 1 && !isRear) {
            damageMultiplier *= 0.5;
        } else if (isFront) {
            damageMultiplier *= 0.7;
        }
    } else if (defenderFormation === 3) {
        // Phalanx: vulnerable from the rear (-30% rear defense -> +30% incoming dmg)
        if (isRear) {
            damageMultiplier *= 1.3;
        } else if (isFront && attackerCav) {
            // Braced pikes blunt frontal cavalry impacts
            damageMultiplier *= 0.75;
        }
    } else if (defenderFormation === 4) {
        // Loose Skirmish: -60% AoE/Siege/Magic splash damage, +40% dmg taken from Cavalry
        if (isAoE || damageType === 2 || damageType === 3) {
            damageMultiplier *= 0.4;
        } else if (attackerCav) {
            damageMultiplier *= 1.4;
        }
    } else if (defenderFormation === 5) {
        // Square Box: 360° flank immunity + 20% all-around armor reduction
        damageMultiplier *= 0.8;
    }

    return { damageMultiplier, knockbackBonus, flankImmune };
}

/**
 * Helper for computing attacker-vs-defender anti-cavalry Phalanx strike bonus.
 */
export function getPhalanxAntiCavalryMultiplier(
    attackerFormation: number,
    defenderUnitType: number,
    defenderIsMounted: boolean = false,
): { damageMultiplier: number; knockbackBonus: number } {
    if (attackerFormation === 3 && isCavalryUnit(defenderUnitType, defenderIsMounted)) {
        return { damageMultiplier: 2.0, knockbackBonus: 12 };
    }
    return { damageMultiplier: 1.0, knockbackBonus: 0 };
}

/**
 * Computes angular difference in [0, PI] between a unit's facing angle and
 * the direction from the unit toward an attacker.
 */
export function computeAttackAngleDiff(
    defenderX: number,
    defenderY: number,
    defenderFacing: number,
    attackerX: number,
    attackerY: number,
): number {
    const attackAngle = Math.atan2(attackerY - defenderY, attackerX - defenderX);
    let diff = Math.abs(attackAngle - (defenderFacing || 0)) % (Math.PI * 2);
    if (diff > Math.PI) diff = Math.PI * 2 - diff;
    return diff;
}
