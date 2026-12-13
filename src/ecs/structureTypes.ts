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

export function isStaticStructure(unitType: number): boolean {
    return STATIC_STRUCTURE_TYPES.has(unitType);
}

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

export function isTownHall(unitType: number): boolean {
    return TOWN_HALL_TIER.has(unitType);
}

/**
 * Single answer to "is this unit type a building?". Every system (death effects,
 * targeting, population, AI planning, espionage) asks this instead of keeping its own list.
 */
export function isBuildingType(unitType: number): boolean {
    return STATIC_STRUCTURE_TYPES.has(unitType);
}

/** Unit types that fly: anti-air rules, melee reach and ground collision use this list. */
export const FLYING_UNIT_TYPES: ReadonlySet<number> = new Set([
    24, 25, 50, 62, 63, 64, 65, 66, 67, 89, 93, 139, 140,
]);

export function isFlyingType(unitType: number): boolean {
    return FLYING_UNIT_TYPES.has(unitType);
}

/**
 * Entities that carry a unit type but are not units: projectiles, corpses, loot and
 * pickups. They never count toward population or unit breakdowns.
 */
export const NON_UNIT_TYPES: ReadonlySet<number> = new Set([3, 14, 38, 55, 161, 233]);

/** True for units that count toward population (not buildings, projectiles or loot). */
export function isPopulationUnit(unitType: number): boolean {
    return !STATIC_STRUCTURE_TYPES.has(unitType) && !NON_UNIT_TYPES.has(unitType);
}
