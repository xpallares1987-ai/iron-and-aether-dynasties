import type { StructureBuildType } from '../managers/BuildingPlacementHandler';

/**
 * Progressive construction rules. Pure functions and tables only, so they can be
 * tested without the game and stay deterministic under lockstep.
 *
 * - Races that build with workers (everything except Undead and Night Elves) place a
 *   half-built site; workers walk in, are housed inside, and finish it.
 * - Undead and Night Elf structures rise from their foundation on their own.
 * - Each housed builder adds work, with diminishing returns (see builderEffort).
 */

/** Seconds a single builder needs to raise the structure from 0 to 100 %. 0 = built instantly. */
export const BUILD_TIME_SECONDS: Readonly<Record<StructureBuildType, number>> = {
    Tower: 90, GuardTower: 120, CoastalCannon: 120, Shipyard: 120, AirBuilding: 150,
    Barracks: 120, Blacksmith: 100, Castle: 240, SiegeWorkshop: 140, LumberMill: 90,
    GoldMine: 120, Altar: 120, Marketplace: 120, Runeforge: 140, BeastKennel: 120,
    RelicVault: 160, TunnelShaft: 100, ShadowGuild: 140, RadarTower: 100,
    Granary: 80, Bakery: 80, AppleOrchard: 80, Brewery: 90, PitchRig: 90,
    BoilingOil: 60, Drawbridge: 90,
    Tier1Generator: 90, Tier2Generator: 140, Tier3Generator: 200, BatteryBank: 100,
    // Quick works (see AUTO_BUILD_TYPES): they raise themselves, whatever the race.
    Wall: 20, Gate: 30, Moat: 15, PitchTrap: 8, SentryWard: 6, ObserverWard: 6,
    FireSpire: 10, FrostSpire: 10, ShockSpire: 10, EarthSpire: 10,
    // The superweapon is a long project: it starts its charge cycle only once finished.
    Superweapon: 300,
    // The radar jammer is a vehicle, not a site: it materializes instead (see Materialize).
    RadarJammer: 0,
};

/**
 * Structures that build themselves for every race, without housing workers: wall and
 * moat segments are dragged in long lines, traps and wards are dropped on the spot,
 * elemental spires belong to tower-defence mode, and the superweapon is too big a
 * project to tie up the builders.
 */
export const AUTO_BUILD_TYPES: ReadonlySet<StructureBuildType> = new Set<StructureBuildType>([
    'Wall', 'Gate', 'Moat', 'PitchTrap', 'SentryWard', 'ObserverWard',
    'FireSpire', 'FrostSpire', 'ShockSpire', 'EarthSpire', 'Superweapon',
]);

export function isAutoBuildType(type: StructureBuildType): boolean {
    return AUTO_BUILD_TYPES.has(type);
}

/** Fallback when a site carries no recorded build time. */
export const DEFAULT_BUILD_TIME_SECONDS = 100;

/** Progress a worker-built site starts at: it is placed half-built. */
export const HALF_BUILT_PROGRESS = 50;
/** Progress a self-building (Undead / Night Elf) site starts at: its bare foundation. */
export const FOUNDATION_PROGRESS = 1;

/** Each extra builder contributes this fraction of the previous one. */
export const BUILDER_FALLOFF = 0.8;

export function buildTimeSeconds(type: StructureBuildType): number {
    return BUILD_TIME_SECONDS[type];
}

export function isSelfBuildingRace(race: string): boolean {
    return race === 'Undead' || race === 'NightElves';
}

/** Progress (0-100) a newly placed site of this race starts at. */
export function initialProgress(race: string): number {
    return isSelfBuildingRace(race) ? FOUNDATION_PROGRESS : HALF_BUILT_PROGRESS;
}

/**
 * Work output of `builders` housed workers, in single-builder units:
 * 1 -> 1, 2 -> 1.8, 3 -> 2.44, 4 -> 2.95 ... approaching 5.
 */
export function builderEffort(builders: number): number {
    if (builders <= 0) return 0;
    return (1 - Math.pow(BUILDER_FALLOFF, builders)) / (1 - BUILDER_FALLOFF);
}

/**
 * Progress points (percent) gained this tick.
 * @param effort  builderEffort(...) plus 1 for a self-building structure.
 * @param seconds the site's single-builder build time (<= 0 uses the default).
 */
export function progressGain(effort: number, seconds: number, dt: number): number {
    const t = seconds > 0 ? seconds : DEFAULT_BUILD_TIME_SECONDS;
    return effort * (100 / t) * dt;
}

/**
 * Visual stage of a site, 0..3: foundation, framing, walls, roofing.
 * The renderer raises the structure from its base one stage at a time.
 */
export function constructionStage(progress: number): number {
    if (progress <= 0) return 3;
    return Math.min(3, Math.floor(progress / 25));
}

/** Fraction of the finished height shown at each stage. */
export const STAGE_HEIGHT: readonly number[] = [0.3, 0.55, 0.8, 0.95];
