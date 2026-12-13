/**
 * Names a lockstep command may carry. Every string that arrives from the
 * network is checked against these lists before it reaches the simulation.
 */

export const HERO_ABILITY_TYPES = [
    'BattleCry', 'Meteor', 'MeteorSwarm', 'Reinforce',
    'Smite', 'Heal', 'Resurrection',
    'Fireball', 'Blizzard', 'MassTeleport',
    'ChainLightning', 'FeralSpirit', 'Earthquake',
    'DeathCoil', 'AnimateDead', 'DeathPact',
    'FrostNova', 'FrostArmor', 'DeathAndDecay', 'DarkRitual',
    'Overgrowth', 'EntanglingRoots', 'Starfall',
    'BreathOfFire', 'DrunkenHaze', 'StormEarthFire',
    'BlackArrow', 'Silence', 'LifeDrain', 'Charm',
] as const;
export type HeroAbilityName = typeof HERO_ABILITY_TYPES[number];

export const UPGRADE_TECH_TYPES = [
    'Melee', 'Ranged', 'Armor', 'OrcCleave', 'OrcEnsnare', 'HumanDefend',
    'HumanLongbows', 'GuardTower', 'ImprovedHarvesting', 'ReinforcedMasonry',
    'SpikedBarricades', 'Gunpowder', 'BurningArrows', 'NavalArmor',
    'HeavyBroadsides', 'ArrowSlits',
] as const;
export type UpgradeTechName = typeof UPGRADE_TECH_TYPES[number];

/** UPGRADE_BUILDING targets: the three tower branches plus the flak cannon. */
export const TOWER_UPGRADE_TYPES = ['CannonTower', 'MagicTower', 'GuardTower', 'Flak'] as const;
export type TowerUpgradeName = typeof TOWER_UPGRADE_TYPES[number];

export const OFFICER_ABILITIES = ['rallyHorn', 'fearRoar', 'holdLine'] as const;

/** Highest commander mastery bonus, in percent (the HUD sliders' range). */
export const MAX_COMMANDER_MASTERY = 30;

export function isOneOfNames<T extends string>(v: unknown, values: readonly T[]): v is T {
    return typeof v === 'string' && (values as readonly string[]).includes(v);
}
