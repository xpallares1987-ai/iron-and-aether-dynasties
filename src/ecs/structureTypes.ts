/**
 * Unit types that are fixed in place: towers, walls and gates, keeps, gold mines,
 * production and economy buildings, crystals and bridges. Mirrors the building
 * buckets of render3d/Models.ts. The Sky Citadel (139) is left out: it is an airship.
 *
 * Every system that moves or knocks back entities must skip these, or a building
 * drifts when units crowd it or when it takes hits.
 */
export const STATIC_STRUCTURE_TYPES: ReadonlySet<number> = new Set([
    // Towers
    4, 22, 23, 45, 116, 168, 240,
    // Walls and gates
    11, 32,
    // Town halls, keeps and faction strongholds
    5, 10, 75, 76, 77, 78, 79, 80, 81, 149, 150, 151,
    // Gold mines
    31, 39,
    // Production, economy and special buildings
    7, 9, 29, 30, 46, 51, 52, 68, 69, 70, 71, 72, 73, 74, 95, 96, 97,
    103, 104, 106, 107, 109, 110, 117, 148, 245, 246,
    // Castle-life economy and defences (bakery to moat) and power generators
    247, 248, 249, 250, 251, 252, 253, 254, 255, 260, 261, 262, 263,
    // Crystals and bridges
    120, 129,
]);

/**
 * Every town-hall tier with its income weight: Base (5) and the faction tier-1
 * halls count 1, tier-2 halls 1.5, tier-3 halls 2. Income and "destroy the
 * enemy base" objectives must both use this table, so upgrading a hall never
 * makes it invisible to either.
 */
export const TOWN_HALL_TIER: ReadonlyMap<number, number> = new Map([
    [5, 1],
    [75, 1.5], [76, 1.5], [78, 1.5], [80, 1.5],
    [10, 2], [77, 2], [79, 2], [81, 2],
]);

/** Unit types that fly: anti-air rules, melee reach and ground collision use this list. */
export const FLYING_UNIT_TYPES: ReadonlySet<number> = new Set([
    24, 25, 50, 62, 63, 64, 65, 66, 67, 89, 93, 139, 140,
]);

/**
 * Entities that carry a unit type but are not units: projectiles, corpses, loot and
 * pickups. They never count toward population or unit breakdowns.
 */
export const NON_UNIT_TYPES: ReadonlySet<number> = new Set([3, 14, 38, 55, 161, 233]);

// Dense typed-array lookup tables for O(1), zero-allocation classification inside ECS hot loops.
export const UNIT_TYPE_TABLE_SIZE = 512;

export const UNIT_FLAG_STATIC_STRUCTURE = 1 << 0;
export const UNIT_FLAG_TOWN_HALL = 1 << 1;
export const UNIT_FLAG_FLYING = 1 << 2;
export const UNIT_FLAG_NON_UNIT = 1 << 3;
export const UNIT_FLAG_HERO = 1 << 4;
export const UNIT_FLAG_CASTER_OR_HEALER = 1 << 5;
export const UNIT_FLAG_RANGED_OR_TOWER = 1 << 6;
export const UNIT_FLAG_SIEGE_STRUCT_TARGET = 1 << 7;
export const UNIT_FLAG_BIOLOGICAL = 1 << 8;

export const UNIT_TYPE_FLAGS = new Uint16Array(UNIT_TYPE_TABLE_SIZE);
export const TOWN_HALL_TIER_TABLE = new Float32Array(UNIT_TYPE_TABLE_SIZE);

for (const t of STATIC_STRUCTURE_TYPES) {
    if (t >= 0 && t < UNIT_TYPE_TABLE_SIZE) UNIT_TYPE_FLAGS[t] |= UNIT_FLAG_STATIC_STRUCTURE;
}
for (const [t, tier] of TOWN_HALL_TIER) {
    if (t >= 0 && t < UNIT_TYPE_TABLE_SIZE) {
        UNIT_TYPE_FLAGS[t] |= UNIT_FLAG_TOWN_HALL;
        TOWN_HALL_TIER_TABLE[t] = tier;
    }
}
for (const t of FLYING_UNIT_TYPES) {
    if (t >= 0 && t < UNIT_TYPE_TABLE_SIZE) UNIT_TYPE_FLAGS[t] |= UNIT_FLAG_FLYING;
}
for (const t of NON_UNIT_TYPES) {
    if (t >= 0 && t < UNIT_TYPE_TABLE_SIZE) UNIT_TYPE_FLAGS[t] |= UNIT_FLAG_NON_UNIT;
}
for (const t of [15, 21, 28, 34, 36, 37, 40, 53, 54]) {
    UNIT_TYPE_FLAGS[t] |= UNIT_FLAG_HERO;
}
for (const t of [6, 19, 28, 43]) {
    UNIT_TYPE_FLAGS[t] |= UNIT_FLAG_CASTER_OR_HEALER;
}
for (const t of [4, 5, 10, 22, 23, 45, 47, 48, 56, 57, 58, 59, 60, 61, 62, 63, 64, 65, 66, 67, 78, 79, 84, 86, 89, 93, 94]) {
    UNIT_TYPE_FLAGS[t] |= UNIT_FLAG_RANGED_OR_TOWER;
}
for (const t of [4, 5, 7, 9, 10, 11, 22, 23, 29, 30, 31, 32, 39, 45, 129, 130, 141, 145]) {
    UNIT_TYPE_FLAGS[t] |= UNIT_FLAG_SIEGE_STRUCT_TARGET;
}
for (const t of [0, 1, 2, 6, 8, 12, 15, 18, 21, 24, 34, 83, 84, 85, 86, 87, 88, 89, 90, 91]) {
    UNIT_TYPE_FLAGS[t] |= UNIT_FLAG_BIOLOGICAL;
}

export function isStaticStructure(unitType: number): boolean {
    return (unitType >>> 0) < UNIT_TYPE_TABLE_SIZE && (UNIT_TYPE_FLAGS[unitType] & UNIT_FLAG_STATIC_STRUCTURE) !== 0;
}

export function isTownHall(unitType: number): boolean {
    return (unitType >>> 0) < UNIT_TYPE_TABLE_SIZE && (UNIT_TYPE_FLAGS[unitType] & UNIT_FLAG_TOWN_HALL) !== 0;
}

/** Returns the town hall income weight (0 if not a town hall) via O(1) typed-array lookup. */
export function getTownHallTier(unitType: number): number {
    return (unitType >>> 0) < UNIT_TYPE_TABLE_SIZE ? TOWN_HALL_TIER_TABLE[unitType] : 0;
}

/**
 * Single answer to "is this unit type a building?". Every system (death effects,
 * targeting, population, AI planning, espionage) asks this instead of keeping its own list.
 */
export function isBuildingType(unitType: number): boolean {
    return (unitType >>> 0) < UNIT_TYPE_TABLE_SIZE && (UNIT_TYPE_FLAGS[unitType] & UNIT_FLAG_STATIC_STRUCTURE) !== 0;
}

export function isFlyingType(unitType: number): boolean {
    return (unitType >>> 0) < UNIT_TYPE_TABLE_SIZE && (UNIT_TYPE_FLAGS[unitType] & UNIT_FLAG_FLYING) !== 0;
}

/** True for units that count toward population (not buildings, projectiles or loot). */
export function isPopulationUnit(unitType: number): boolean {
    if ((unitType >>> 0) >= UNIT_TYPE_TABLE_SIZE) return true;
    return (UNIT_TYPE_FLAGS[unitType] & (UNIT_FLAG_STATIC_STRUCTURE | UNIT_FLAG_NON_UNIT)) === 0;
}

export function isHeroTargetType(unitType: number): boolean {
    return (unitType >>> 0) < UNIT_TYPE_TABLE_SIZE && (UNIT_TYPE_FLAGS[unitType] & UNIT_FLAG_HERO) !== 0;
}

export function isCasterOrHealerType(unitType: number): boolean {
    return (unitType >>> 0) < UNIT_TYPE_TABLE_SIZE && (UNIT_TYPE_FLAGS[unitType] & UNIT_FLAG_CASTER_OR_HEALER) !== 0;
}

export function isRangedOrTowerType(unitType: number): boolean {
    return (unitType >>> 0) < UNIT_TYPE_TABLE_SIZE && (UNIT_TYPE_FLAGS[unitType] & UNIT_FLAG_RANGED_OR_TOWER) !== 0;
}

export function isSiegeStructTargetType(unitType: number): boolean {
    return (unitType >>> 0) < UNIT_TYPE_TABLE_SIZE && (UNIT_TYPE_FLAGS[unitType] & UNIT_FLAG_SIEGE_STRUCT_TARGET) !== 0;
}
