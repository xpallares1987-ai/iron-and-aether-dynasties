/**
 * Units a player can queue in a production building, and the buildings
 * that own a production queue. The TRAIN_UNIT order (which may come from the
 * remote peer) is checked against these lists before Game.queueUnit runs.
 */
export const TRAINABLE_UNIT_NAMES = [
    'Fighter',
    'Archer',
    'Healer',
    'Worker',
    'Cavalry',
    'Pikeman',
    'Catapult',
    'Stormwing',
    'BatteringRam',
    'Mage',
    'Paladin',
    'Stormseer',
    'GraveKnight',
    'Rimecaller',
    'ForestAvatar',
    'Caskwarden',
    'DarkRanger',
    'Battleship',
    'Frigate',
    'TransportShip',
    'AirTransport',
    'BoneGalleon',
    'WraithRaider',
    'OrcJuggernaut',
    'RaiderSkiff',
    'DragonTurtle',
    'GlaiveClipper',
    'Stoneshrike',
    'RimeDrake',
    'AshwingRider',
    'AetherSkiff',
    'ThornwingRider',
    'Twinmaw',
    'SiegeTower',
    'ScarletInquisitor',
    'ArcaneGolem',
    'IronJuggernaut',
    'VoidSoulEater',
    'PlagueFleshhulk',
    'DreadKnight',
    'DruidOfTheWild',
    'ShadowWarden',
    'SkyCitadel',
    'CarpetBomber',
    'FlakCannon',
    'Paratrooper',
    'TunnelBorer',
    'EarthShaker',
    'TransitTube',
    'ShadowInfiltrator',
    'MasterSaboteur',
    'ShadowGuild',
    'ScoutSkiff',
    'WarGalleon',
    'LandingGalleon',
    'BombardGalleass',
    'FactionFlagship',
    'TownHallTier2',
    'TownHallTier3',
    'Militia',
    'HeavyMortarTeam',
    'GatlingHMGTeam',
    'AntiArmorCannonTeam',
] as const;
export type TrainableUnitName = typeof TRAINABLE_UNIT_NAMES[number];

/** True for a unit name the TRAIN_UNIT order accepts (untrusted input from the peer). */
export function isTrainableUnitName(name: unknown): name is TrainableUnitName {
    return typeof name === 'string' && (TRAINABLE_UNIT_NAMES as readonly string[]).includes(name);
}

/** Building types that own a production queue. */
export const PRODUCTION_BUILDING_TYPES: readonly number[] = [5, 7, 9, 10, 29, 46, 51, 52, 68, 69, 70, 71, 72, 73, 74, 75, 76, 77, 78, 79, 80, 81, 148];
