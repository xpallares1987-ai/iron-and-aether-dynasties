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
