export function formatTime(seconds: number, padMinutes: boolean = true): string {
    const safe = Number.isFinite(seconds) ? Math.max(0, seconds) : 0;
    const mins = Math.floor(safe / 60);
    const secs = Math.floor(safe % 60);
    const minStr = padMinutes ? mins.toString().padStart(2, '0') : mins.toString();
    return `${minStr}:${secs.toString().padStart(2, '0')}`;
}

export const formatMatchTime = formatTime;

export function formatDuration(seconds: number): string {
    const safe = Number.isFinite(seconds) ? Math.max(0, seconds) : 0;
    const m = Math.floor(safe / 60);
    const s = Math.floor(safe % 60);
    return `${m}m ${s.toString().padStart(2, '0')}s`;
}

export const unitTypeNames: string[] = [
    'Fighter', 'Worker', 'Archer', 'Projectile', 'Tower', 'Base', 'Healer', 'Barracks', 'Cavalry', 'Blacksmith', 
    'Castle', 'Wall', 'Pikeman', 'Catapult', 'Explosive', 'King', 'Skeleton', 'Skeleton Archer', 'Zombie', 'Necromancer', 
    'Giant Zombie', 'Paladin', 'Cannon Tower', 'Magic Tower', 'Stormwing', 'Bone Dragon', 'Battering Ram', 'Carrion Cart', 
    'Mage', 'Siege Workshop', 'Lumber Mill', 'Gold Mine', 'Gate', 'Unknown33', 'Stormseer', 'Totem Wolf', 'Grave Knight', 'Rimecaller',
    'Corpse', 'Rooted Gold Mine', 'Forest Avatar', 'Moonstalker', 'Sylvan Archer', 'Briarkin', 'Bough Ballista',
    'Guard Tower', 'Shipyard', 'Battleship', 'Frigate', 'Transport Ship', 'Air Transport', 'Neutral Tavern', 'Hero Altar', 'Ironpaw Caskwarden', 'Shadow Ranger', 'Naval Cannonball',
    'Bone Galleon', 'Wraith Raider', 'Orc Juggernaut', 'Raider Skiff', 'Dragon Turtle', 'Glaive Clipper', 'Stoneshrike', 'Rime Drake', 'Ashwing Rider', 'Aether Skiff', 'Thornwing Rider', 'Twinmaw',
    'Stormwing Eyrie', 'Bestiary', 'Boneyard', 'Galewood Roost', 'Cursed Dock', 'Orc Shipyard', 'Elven Anchorage',
    'Keep', 'Stronghold', 'Fortress', 'Ossuary Halls', 'Ebon Sepulchre', 'Elder Bough', 'Evergrove Crown', 'Militia',
    'Jackalkin Warden', 'Forest Kobold', 'Wild Boar', 'Ogre Mage Creep', 'Rock Golem', 'Frost Wolf', 'Dragon Whelp', 'Fleshhulk Marauder', 'Sea Giant',
    'Mountain Titan', 'Dragon Broodmother', 'Sea Leviathan', 'Wellspring of Vigor', 'Wellspring of Aether', 'Gearling Merchant', 'Floating Sea Mine',
    'Naga Myrmidon', 'Ogre Mage', 'Gearling Sapper', 'Gearling Shredder', 'Mercenary Camp', 'Gearling Workshop', 'Clockwork Drone', 'Strategic Outpost',
    'Marketplace', 'Trade Caravan', 'Mystic Runeforge', 'Beast Kennel', 'Dire Wolf', 'Armored Bear', 'Frost Hawk', 'Shadow Panther', 'Sentry Ward',
    'Ancient Obelisk', 'Relic Vault', 'Cave Entrance', 'Tunnel Shaft', 'Glow-Crystals', 'Cave Crawler', 'Shadow Beholder', 'Magma Wurm',
    'Archangel of Light', 'Avatar of the Blood God', 'Frost Harbinger', 'Avatar of Aurelia',
    'Siege Tower', 'River Bridge', 'Cliff Crag',
    'Dawnfire Inquisitor', 'Arcane Golem', 'Iron Juggernaut', 'Void Soul-Eater', 'Plague Fleshhulk', 'Dread Knight', 'Druid of the Wild', 'Shadow Warden',
    'Floating Sky Citadel', 'Gearling Carpet Bomber', 'Anti-Air Flak Cannon', 'Paratrooper Commando',
    'Dwarven Tunnel-Borer', 'Earth Shaker Elemental', 'Subterranean Transit Tube',
    'Shadow Infiltrator', 'Master Saboteur', 'Shadow Guild',
    'Centaur Clan Stronghold', 'Gearling Free-City', 'Frost Troll Enclave',
    'Centaur Outrider', 'Gearling Rocketeer', 'Troll Ice-Berserker',
    'Pyre-Lord Ignis', 'Abyssal Kraken', "Xal'Keth Void Sovereign",
    'Crushing Tentacle', 'Voidling', 'Legendary Faction Flagship', 'Plundered Cargo Chest'
];

unitTypeNames[230] = 'Heavy Mortar Team';
unitTypeNames[231] = 'Gatling HMG Team';
unitTypeNames[232] = 'Anti-Armor Cannon Team';
unitTypeNames[233] = 'Abandoned Weapon Kit';
unitTypeNames[240] = 'Radar Sensor Tower';
unitTypeNames[241] = 'Mobile Radar Jammer';
unitTypeNames[245] = 'Granary';
unitTypeNames[246] = 'Wheat Farm';
unitTypeNames[247] = 'Bakery';
unitTypeNames[248] = 'Apple Orchard';
unitTypeNames[249] = 'Hop Farm';
unitTypeNames[250] = 'Brewery';
unitTypeNames[251] = 'Pitch Rig';
unitTypeNames[252] = 'Boiling Oil Pot';
unitTypeNames[253] = 'Working Drawbridge';
unitTypeNames[168] = 'Coastal Shore Cannon';
unitTypeNames[169] = 'Sunken Shipwreck';
unitTypeNames[254] = 'Pitch Tar Trap';
unitTypeNames[255] = 'Water Moat';

export const UNIT_COLORS: Record<number, string> = {
    0: '#3b82f6', // Fighter
    1: '#eab308', // Worker
    2: '#10b981', // Archer
    6: '#ec4899', // Healer
    8: '#8b5cf6', // Cavalry
    12: '#6366f1', // Pikeman
    13: '#f97316', // Catapult
    15: '#e11d48', // King
    16: '#94a3b8', // Skeleton
    17: '#64748b', // Skeleton Archer
    18: '#15803d', // Zombie
    19: '#7e22ce', // Necromancer
    20: '#047857', // Giant Zombie
    21: '#fbbf24', // Paladin
    24: '#06b6d4', // Stormwing
    25: '#6b7280', // Bone Dragon
    26: '#a16207', // Battering Ram
    27: '#991b1b', // Carrion Cart
    28: '#a855f7', // Mage
    34: '#0284c7', // Stormseer
    35: '#38bdf8', // Totem Wolf
    36: '#4c1d95', // Grave Knight
    37: '#1e3a8a', // Rimecaller
    40: '#22c55e', // Forest Avatar
    41: '#14b8a6', // Moonstalker
    42: '#84cc16', // Sylvan Archer
    43: '#059669', // Briarkin
    44: '#d97706', // Bough Ballista
    45: '#60a5fa', // Guard Tower
    46: '#0284c7', // Shipyard
    47: '#1e40af', // Battleship
    48: '#38bdf8', // Frigate
    49: '#0ea5e9', // Transport Ship
    50: '#f59e0b', // Air Transport
    51: '#f59e0b', // Tavern
    52: '#fbbf24', // Altar
    53: '#d97706', // Caskwarden
    54: '#7c3aed', // Dark Ranger
    56: '#94a3b8', // Bone Galleon
    57: '#38bdf8', // Wraith Raider
    58: '#ea580c', // Orc Juggernaut
    59: '#f97316', // Raider Skiff
    60: '#059669', // Dragon Turtle
    61: '#10b981', // Glaive Clipper
    62: '#64748b', // Stoneshrike
    63: '#0284c7', // Rime Drake
    64: '#ca8a04', // Ashwing Rider
    65: '#eab308', // Aether Skiff
    66: '#14b8a6', // Thornwing Rider
    67: '#0d9488', // Twinmaw
    68: '#38bdf8', // Aviary
    69: '#f97316', // Bestiary
    70: '#7c3aed', // Boneyard
    71: '#10b981', // Galewood Roost
    72: '#64748b', // Cursed Dock
    73: '#dc2626', // Orc Shipyard
    74: '#059669', // Elven Anchorage
    75: '#3b82f6', // Keep
    76: '#ea580c', // Stronghold
    77: '#dc2626', // Fortress
    78: '#6d28d9', // Ossuary Halls
    79: '#312e81', // Ebon Sepulchre
    80: '#16a34a', // Elder Bough
    81: '#059669', // Evergrove Crown
    82: '#38bdf8', // Militia
    99: '#059669', // Naga Myrmidon
    100: '#3b82f6', // Ogre Mage
    101: '#ea580c', // Gearling Sapper
    102: '#d97706', // Gearling Shredder
    103: '#10b981', // Mercenary Camp
    104: '#f59e0b', // Gearling Workshop
    105: '#94a3b8', // Clockwork Drone
    106: '#fbbf24', // Strategic Outpost
    107: '#f59e0b', // Marketplace
    108: '#fbbf24', // Trade Caravan
    109: '#8b5cf6', // Mystic Runeforge
    110: '#15803d', // Beast Kennel
    111: '#94a3b8', // Dire Wolf
    112: '#78350f', // Armored Bear
    113: '#38bdf8', // Frost Hawk
    114: '#1e1b4b', // Shadow Panther
    115: '#38bdf8', // Sentry Ward
    143: '#d97706', // Tunnel Borer
    144: '#78350f', // Earth Shaker
    145: '#0284c7', // Transit Tube
    146: '#475569', // Shadow Infiltrator
    147: '#d97706', // Master Saboteur
    148: '#334155', // Shadow Guild
    149: '#d97706', // Centaur Clan Stronghold
    150: '#84cc16', // Gearling Free-City
    151: '#38bdf8', // Frost Troll Enclave
    152: '#f59e0b', // Centaur Outrider
    153: '#84cc16', // Gearling Rocketeer
    154: '#38bdf8', // Troll Ice-Berserker
    155: '#ef4444', // Pyre-Lord Ignis
    156: '#06b6d4', // Abyssal Kraken
    157: '#a855f7', // Xal'Keth Void Sovereign
    158: '#0891b2', // Crushing Tentacle
    159: '#9333ea', // Voidling
    160: '#f59e0b', // Legendary Faction Flagship
    161: '#fbbf24', // Plundered Cargo Chest
    168: '#d97706', // Coastal Shore Cannon
    169: '#b45309'  // Sunken Shipwreck
};

export const UNIT_PORTRAITS: Record<number, string> = {
    0: '/assets/fighter.webp',
    1: '/assets/worker.webp',
    2: '/assets/archer.webp',
    4: '/assets/tower.webp',
    5: '/assets/base.webp',
    6: '/assets/healer.webp',
    7: '/assets/barracks.webp',
    8: '/assets/cavalry.webp',
    9: '/assets/blacksmith.webp',
    10: '/assets/castle.webp',
    11: '/assets/wall.webp',
    12: '/assets/pikeman.webp',
    13: '/assets/catapult.webp',
    15: '/assets/cavalry.webp',
    16: '/assets/skeleton.webp',
    17: '/assets/skeleton_archer.webp',
    18: '/assets/zombie.webp',
    19: '/assets/necromancer.webp',
    20: '/assets/giant_zombie.webp',
    21: '/assets/healer.webp',
    22: '/assets/cannon_tower.webp',
    23: '/assets/magic_tower.webp',
    24: '/assets/gryphon.webp',
    25: '/assets/bone_dragon.webp',
    26: '/assets/battering_ram.webp',
    27: '/assets/catapult.webp',
    28: '/assets/mage.webp',
    29: '/assets/siege_workshop.webp',
    30: '/assets/lumber_mill.webp',
    31: '/assets/gold_mine.webp',
    32: '/assets/wall.webp',
    34: '/portraits/farseer.webp',
    35: '/portraits/spirit_wolf.webp',
    36: '/portraits/death_knight.webp',
    37: '/portraits/lich.webp',
    38: '/assets/zombie.webp',
    39: '/assets/gold_mine.webp',
    40: '/assets/tree.webp',
    41: '/assets/cavalry.webp',
    42: '/assets/archer.webp',
    43: '/assets/healer.webp',
    44: '/assets/catapult.webp',
    45: '/assets/cannon_tower.webp',
    46: '/assets/siege_workshop.webp',
    47: '/assets/catapult.webp',
    48: '/assets/cavalry.webp',
    49: '/assets/battering_ram.webp',
    50: '/assets/gryphon.webp',
    51: '/assets/base.webp',
    52: '/assets/base.webp',
    53: '/assets/fighter.webp',
    54: '/assets/archer.webp',
    56: '/assets/catapult.webp',
    57: '/assets/cavalry.webp',
    58: '/assets/catapult.webp',
    59: '/assets/cavalry.webp',
    60: '/assets/battering_ram.webp',
    61: '/assets/archer.webp',
    62: '/assets/gryphon.webp',
    63: '/assets/bone_dragon.webp',
    64: '/assets/cavalry.webp',
    65: '/assets/gryphon.webp',
    66: '/assets/archer.webp',
    67: '/assets/bone_dragon.webp',
    68: '/assets/siege_workshop.webp',
    69: '/assets/barracks.webp',
    70: '/assets/blacksmith.webp',
    71: '/assets/tree.webp',
    72: '/assets/siege_workshop.webp',
    73: '/assets/siege_workshop.webp',
    74: '/assets/siege_workshop.webp',
    75: '/assets/castle.webp',
    76: '/assets/base.webp',
    77: '/assets/castle.webp',
    78: '/assets/base.webp',
    79: '/assets/castle.webp',
    80: '/assets/tree.webp',
    81: '/assets/tree.webp',
    82: '/assets/fighter.webp',
    83: '/assets/fighter.webp',
    84: '/assets/archer.webp',
    85: '/assets/fighter.webp',
    86: '/assets/mage.webp',
    87: '/assets/giant_zombie.webp',
    88: '/assets/cavalry.webp',
    89: '/assets/bone_dragon.webp',
    90: '/assets/giant_zombie.webp',
    91: '/assets/giant_zombie.webp',
    92: '/assets/giant_zombie.webp',
    93: '/assets/bone_dragon.webp',
    94: '/assets/bone_dragon.webp',
    95: '/assets/healer.webp',
    96: '/assets/mage.webp',
    97: '/assets/worker.webp',
    98: '/assets/gold_mine.webp',
    99: '/assets/fighter.webp',
    100: '/assets/mage.webp',
    101: '/assets/catapult.webp',
    102: '/assets/giant_zombie.webp',
    103: '/assets/barracks.webp',
    104: '/assets/siege_workshop.webp',
    105: '/assets/gryphon.webp',
    106: '/assets/tower.webp',
    107: '/assets/gold.webp',
    108: '/assets/battering_ram.webp',
    109: '/assets/blacksmith.webp',
    110: '/assets/barracks.webp',
    111: '/portraits/spirit_wolf.webp',
    112: '/assets/giant_zombie.webp',
    113: '/assets/gryphon.webp',
    114: '/portraits/spirit_wolf.webp',
    115: '/assets/magic_tower.webp',
    116: '/assets/magic_tower.webp',
    117: '/assets/castle.webp',
    118: '/assets/mine.webp',
    119: '/assets/mine.webp',
    120: '/assets/stone.webp',
    121: '/assets/zombie.webp',
    122: '/assets/necromancer.webp',
    123: '/assets/bone_dragon.webp',
    124: '/assets/healer.webp',
    125: '/portraits/death_knight.webp',
    126: '/portraits/lich.webp',
    127: '/assets/moon.png',
    128: '/assets/battering_ram.webp',
    129: '/assets/wall.webp',
    130: '/assets/stone.webp',
    131: '/assets/fighter.webp',
    132: '/portraits/mage.jpg',
    133: '/assets/battering_ram.webp',
    134: '/portraits/lich.webp',
    135: '/assets/giant_zombie.webp',
    136: '/portraits/death_knight.webp',
    137: '/assets/tree.webp',
    138: '/assets/archer.webp',
    139: '/assets/castle.webp',
    140: '/assets/gryphon.webp',
    141: '/assets/cannon_tower.webp',
    142: '/assets/pikeman.webp',
    143: '/assets/battering_ram.webp',
    144: '/assets/stone.webp',
    145: '/assets/mine.webp',
    146: '/assets/archer.webp',
    147: '/assets/catapult.webp',
    148: '/assets/blacksmith.webp',
    149: '/assets/base.webp',
    150: '/assets/base.webp',
    151: '/assets/base.webp',
    152: '/assets/cavalry.webp',
    153: '/assets/archer.webp',
    154: '/assets/fighter.webp',
    155: '/assets/bone_dragon.webp',
    156: '/assets/catapult.webp',
    157: '/assets/necromancer.webp',
    158: '/assets/fighter.webp',
    159: '/assets/skeleton.webp',
    160: '/assets/catapult.webp',
    161: '/assets/gold_mine.webp',
    168: '/assets/cannon_tower.webp',
    169: '/assets/gold_mine.webp'
};

export const UNIT_NAME_PORTRAITS: Record<string, string> = {
    'CoastalCannon': '/assets/cannon_tower.webp',
    'SunkenShipwreck': '/assets/gold_mine.webp',
    'Worker': '/assets/worker.webp',
    'Fighter': '/assets/fighter.webp',
    'Archer': '/assets/archer.webp',
    'Healer': '/assets/healer.webp',
    'Cavalry': '/assets/cavalry.webp',
    'Pikeman': '/assets/pikeman.webp',
    'Catapult': '/assets/catapult.webp',
    'BatteringRam': '/assets/battering_ram.webp',
    'Stormwing': '/assets/gryphon.webp',
    'Mage': '/assets/mage.webp',
    'Rimecaller': '/assets/mage.webp',
    'Paladin': '/assets/healer.webp',
    'Stormseer': '/portraits/farseer.webp',
    'GraveKnight': '/portraits/death_knight.webp',
    'ForestAvatar': '/assets/tree.webp',
    'Caskwarden': '/assets/fighter.webp',
    'DarkRanger': '/assets/archer.webp',
    'Battleship': '/assets/catapult.webp',
    'Frigate': '/assets/cavalry.webp',
    'TransportShip': '/assets/battering_ram.webp',
    'ScoutSkiff': '/assets/cavalry.webp',
    'WarGalleon': '/assets/catapult.webp',
    'LandingGalleon': '/assets/battering_ram.webp',
    'BombardGalleass': '/assets/catapult.webp',
    'FactionFlagship': '/assets/catapult.webp',
    'TradeCaravan': '/assets/battering_ram.webp',
    'Plundered Cargo Chest': '/assets/gold_mine.webp',
    'Pack Mule': '/assets/worker.webp',
    'Armored Carriage': '/assets/battering_ram.webp',
    'Heavy Steam Wagon': '/assets/catapult.webp',
    'AirTransport': '/assets/gryphon.webp',
    'GuardTower': '/assets/cannon_tower.webp',
    'Shipyard': '/assets/siege_workshop.webp',
    'BoneGalleon': '/assets/catapult.webp',
    'WraithRaider': '/assets/cavalry.webp',
    'OrcJuggernaut': '/assets/catapult.webp',
    'RaiderSkiff': '/assets/cavalry.webp',
    'DragonTurtle': '/assets/battering_ram.webp',
    'GlaiveClipper': '/assets/archer.webp',
    'Stoneshrike': '/assets/gryphon.webp',
    'RimeDrake': '/assets/bone_dragon.webp',
    'AshwingRider': '/assets/cavalry.webp',
    'AetherSkiff': '/assets/gryphon.webp',
    'ThornwingRider': '/assets/archer.webp',
    'Twinmaw': '/assets/bone_dragon.webp',
    'Aviary': '/assets/siege_workshop.webp',
    'Bestiary': '/assets/barracks.webp',
    'Boneyard': '/assets/blacksmith.webp',
    'AncientOfWind': '/assets/tree.webp',
    'CursedDock': '/assets/siege_workshop.webp',
    'OrcShipyard': '/assets/siege_workshop.webp',
    'ElvenAnchorage': '/assets/siege_workshop.webp',
    'Keep': '/assets/castle.webp',
    'Stronghold': '/assets/base.webp',
    'Fortress': '/assets/castle.webp',
    'HallsOfTheDead': '/assets/base.webp',
    'BlackCitadel': '/assets/castle.webp',
    'TreeOfAges': '/assets/tree.webp',
    'TreeOfEternity': '/assets/tree.webp',
    'Militia': '/assets/fighter.webp',
    'TownHallTier2': '/assets/castle.webp',
    'TownHallTier3': '/assets/castle.webp',
    'TunnelBorer': '/assets/battering_ram.webp',
    'EarthShaker': '/assets/tree.webp',
    'TransitTube': '/assets/gold_mine.webp',
    'ShadowInfiltrator': '/assets/archer.webp',
    'MasterSaboteur': '/assets/catapult.webp',
    'ShadowGuild': '/assets/blacksmith.webp',
    'CentaurOutrider': '/assets/cavalry.webp',
    'GearlingRocketeer': '/assets/catapult.webp',
    'TrollIceBerserker': '/assets/fighter.webp'
};
