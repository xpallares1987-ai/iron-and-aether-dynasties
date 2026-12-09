export function formatTime(seconds: number): string {
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
}

export const unitTypeNames: string[] = [
    'Fighter', 'Worker', 'Archer', 'Projectile', 'Tower', 'Base', 'Healer', 'Barracks', 'Cavalry', 'Blacksmith', 
    'Castle', 'Wall', 'Pikeman', 'Catapult', 'Explosive', 'King', 'Skeleton', 'Skeleton Archer', 'Zombie', 'Necromancer', 
    'Giant Zombie', 'Paladin', 'Cannon Tower', 'Magic Tower', 'Gryphon', 'Bone Dragon', 'Battering Ram', 'Meat Wagon', 
    'Mage', 'Siege Workshop', 'Lumber Mill', 'Gold Mine', 'Gate', 'Unknown33', 'Farseer', 'Spirit Wolf', 'Death Knight', 'Lich',
    'Corpse', 'Entangled Gold Mine', 'Forest Avatar', 'Huntress', 'Sylvan Archer', 'Dryad', 'Glaive Thrower',
    'Guard Tower', 'Shipyard', 'Battleship', 'Frigate', 'Transport Ship', 'Air Transport', 'Neutral Tavern', 'Hero Altar', 'Ironpaw Brewmaster', 'Shadow Ranger', 'Naval Cannonball',
    'Bone Galleon', 'Wraith Raider', 'Orc Juggernaut', 'Raider Skiff', 'Dragon Turtle', 'Glaive Clipper', 'Gargoyle', 'Frost Wyrm', 'Wyvern Rider', 'Flying Machine', 'Hippogryph Rider', 'Chimera',
    'Gryphon Aviary', 'Bestiary', 'Boneyard', 'Ancient of Wind', 'Cursed Dock', 'Orc Shipyard', 'Elven Anchorage',
    'Keep', 'Stronghold', 'Fortress', 'Halls of the Dead', 'Black Citadel', 'Tree of Ages', 'Tree of Eternity', 'Militia',
    'Jackalkin Warden', 'Forest Kobold', 'Wild Boar', 'Ogre Mage Creep', 'Rock Golem', 'Frost Wolf', 'Dragon Whelp', 'Abomination Marauder', 'Sea Giant',
    'Mountain Titan', 'Dragon Broodmother', 'Sea Leviathan', 'Fountain of Health', 'Fountain of Mana', 'Goblin Merchant', 'Floating Sea Mine',
    'Naga Myrmidon', 'Ogre Mage', 'Goblin Sapper', 'Goblin Shredder', 'Mercenary Camp', 'Goblin Laboratory', 'Clockwork Drone', 'Strategic Outpost',
    'Marketplace', 'Trade Caravan', 'Mystic Runeforge', 'Beast Kennel', 'Dire Wolf', 'Armored Bear', 'Frost Hawk', 'Shadow Panther', 'Sentry Ward',
    'Ancient Obelisk', 'Relic Vault', 'Cave Entrance', 'Tunnel Shaft', 'Glow-Crystals', 'Cave Crawler', 'Shadow Beholder', 'Magma Wurm',
    'Archangel of Light', 'Avatar of the Blood God', 'Frost Harbinger', 'Avatar of Aurelia',
    'Siege Tower', 'River Bridge', 'Cliff Crag',
    'Dawnfire Inquisitor', 'Arcane Golem', 'Iron Juggernaut', 'Void Soul-Eater', 'Plague Abomination', 'Dread Knight', 'Druid of the Wild', 'Shadow Warden',
    'Floating Sky Citadel', 'Goblin Carpet Bomber', 'Anti-Air Flak Cannon', 'Paratrooper Commando',
    'Dwarven Tunnel-Borer', 'Earth Shaker Elemental', 'Subterranean Transit Tube',
    'Shadow Infiltrator', 'Master Saboteur', 'Shadow Guild',
    'Centaur Clan Stronghold', 'Goblin Free-City', 'Frost Troll Enclave',
    'Centaur Outrider', 'Goblin Rocketeer', 'Troll Ice-Berserker',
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
    24: '#06b6d4', // Gryphon
    25: '#6b7280', // Bone Dragon
    26: '#a16207', // Battering Ram
    27: '#991b1b', // Meat Wagon
    28: '#a855f7', // Mage
    34: '#0284c7', // Farseer
    35: '#38bdf8', // Spirit Wolf
    36: '#4c1d95', // Death Knight
    37: '#1e3a8a', // Lich
    40: '#22c55e', // Forest Avatar
    41: '#14b8a6', // Huntress
    42: '#84cc16', // Sylvan Archer
    43: '#059669', // Dryad
    44: '#d97706', // Glaive Thrower
    45: '#60a5fa', // Guard Tower
    46: '#0284c7', // Shipyard
    47: '#1e40af', // Battleship
    48: '#38bdf8', // Frigate
    49: '#0ea5e9', // Transport Ship
    50: '#f59e0b', // Air Transport
    51: '#f59e0b', // Tavern
    52: '#fbbf24', // Altar
    53: '#d97706', // Brewmaster
    54: '#7c3aed', // Dark Ranger
    56: '#94a3b8', // Bone Galleon
    57: '#38bdf8', // Wraith Raider
    58: '#ea580c', // Orc Juggernaut
    59: '#f97316', // Raider Skiff
    60: '#059669', // Dragon Turtle
    61: '#10b981', // Glaive Clipper
    62: '#64748b', // Gargoyle
    63: '#0284c7', // Frost Wyrm
    64: '#ca8a04', // Wyvern Rider
    65: '#eab308', // Flying Machine
    66: '#14b8a6', // Hippogryph Rider
    67: '#0d9488', // Chimera
    68: '#38bdf8', // Aviary
    69: '#f97316', // Bestiary
    70: '#7c3aed', // Boneyard
    71: '#10b981', // Ancient of Wind
    72: '#64748b', // Cursed Dock
    73: '#dc2626', // Orc Shipyard
    74: '#059669', // Elven Anchorage
    75: '#3b82f6', // Keep
    76: '#ea580c', // Stronghold
    77: '#dc2626', // Fortress
    78: '#6d28d9', // Halls of the Dead
    79: '#312e81', // Black Citadel
    80: '#16a34a', // Tree of Ages
    81: '#059669', // Tree of Eternity
    82: '#38bdf8', // Militia
    99: '#059669', // Naga Myrmidon
    100: '#3b82f6', // Ogre Mage
    101: '#ea580c', // Goblin Sapper
    102: '#d97706', // Goblin Shredder
    103: '#10b981', // Mercenary Camp
    104: '#f59e0b', // Goblin Laboratory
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
    150: '#84cc16', // Goblin Free-City
    151: '#38bdf8', // Frost Troll Enclave
    152: '#f59e0b', // Centaur Outrider
    153: '#84cc16', // Goblin Rocketeer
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
    0: '/assets/fighter.jpg',
    1: '/assets/worker.jpg',
    2: '/assets/archer.jpg',
    4: '/assets/tower.jpg',
    5: '/assets/base.jpg',
    6: '/assets/healer.jpg',
    7: '/assets/barracks.jpg',
    8: '/assets/cavalry.jpg',
    9: '/assets/blacksmith.jpg',
    10: '/assets/castle.jpg',
    11: '/assets/wall.jpg',
    12: '/assets/pikeman.jpg',
    13: '/assets/catapult.jpg',
    15: '/portraits/king.jpg',
    16: '/assets/skeleton.jpg',
    17: '/assets/skeleton.jpg',
    18: '/assets/zombie.jpg',
    19: '/assets/necromancer.jpg',
    20: '/assets/giant_zombie.jpg',
    21: '/portraits/paladin.jpg',
    22: '/assets/cannon_tower.jpg',
    23: '/assets/magic_tower.jpg',
    24: '/assets/gryphon.jpg',
    25: '/assets/bone_dragon.jpg',
    26: '/assets/battering_ram.jpg',
    27: '/assets/meat_wagon.jpg',
    28: '/assets/mage.jpg',
    29: '/assets/siege_workshop.jpg',
    30: '/assets/lumber_mill.jpg',
    31: '/assets/gold_mine.jpg',
    32: '/assets/gate.jpg',
    34: '/portraits/farseer.jpg',
    35: '/assets/fighter.jpg',
    36: '/portraits/death_knight.jpg',
    37: '/assets/necromancer.jpg',
    38: '/assets/zombie.jpg',
    39: '/assets/gold_mine.jpg',
    40: '/assets/tree.jpg',
    41: '/assets/cavalry.jpg',
    42: '/assets/archer.jpg',
    43: '/assets/healer.jpg',
    44: '/assets/catapult.jpg',
    45: '/assets/cannon_tower.jpg',
    46: '/assets/siege_workshop.jpg',
    47: '/assets/catapult.jpg',
    48: '/assets/cavalry.jpg',
    49: '/assets/battering_ram.jpg',
    50: '/assets/gryphon.jpg',
    51: '/assets/base.jpg',
    52: '/assets/base.jpg',
    53: '/portraits/king.jpg',
    54: '/assets/archer.jpg',
    56: '/assets/catapult.jpg',
    57: '/assets/cavalry.jpg',
    58: '/assets/catapult.jpg',
    59: '/assets/cavalry.jpg',
    60: '/assets/battering_ram.jpg',
    61: '/assets/archer.jpg',
    62: '/assets/gryphon.jpg',
    63: '/assets/bone_dragon.jpg',
    64: '/assets/cavalry.jpg',
    65: '/assets/gryphon.jpg',
    66: '/assets/archer.jpg',
    67: '/assets/bone_dragon.jpg',
    68: '/assets/siege_workshop.jpg',
    69: '/assets/barracks.jpg',
    70: '/assets/blacksmith.jpg',
    71: '/assets/tree.jpg',
    72: '/assets/siege_workshop.jpg',
    73: '/assets/siege_workshop.jpg',
    74: '/assets/siege_workshop.jpg',
    75: '/assets/castle.jpg',
    76: '/assets/base.jpg',
    77: '/assets/castle.jpg',
    78: '/assets/base.jpg',
    79: '/assets/castle.jpg',
    80: '/assets/tree.jpg',
    81: '/assets/tree.jpg',
    82: '/assets/fighter.jpg',
    83: '/assets/fighter.jpg',
    84: '/assets/archer.jpg',
    85: '/assets/fighter.jpg',
    86: '/assets/mage.jpg',
    87: '/assets/giant_zombie.jpg',
    88: '/assets/cavalry.jpg',
    89: '/assets/bone_dragon.jpg',
    90: '/assets/giant_zombie.jpg',
    91: '/assets/giant_zombie.jpg',
    92: '/assets/giant_zombie.jpg',
    93: '/assets/bone_dragon.jpg',
    94: '/assets/bone_dragon.jpg',
    95: '/assets/healer.jpg',
    96: '/assets/mage.jpg',
    97: '/assets/worker.jpg',
    98: '/assets/gold_mine.jpg',
    99: '/assets/fighter.jpg',
    100: '/assets/mage.jpg',
    101: '/assets/catapult.jpg',
    102: '/assets/giant_zombie.jpg',
    103: '/assets/barracks.jpg',
    104: '/assets/siege_workshop.jpg',
    105: '/assets/gryphon.jpg',
    106: '/assets/tower.jpg',
    107: '/assets/marketplace.jpg',
    108: '/assets/trade_caravan.jpg',
    109: '/assets/runeforge.jpg',
    110: '/assets/beast_kennel.jpg',
    111: '/assets/dire_wolf.jpg',
    112: '/assets/armored_bear.jpg',
    113: '/assets/frost_hawk.jpg',
    114: '/assets/shadow_panther.jpg',
    115: '/assets/sentry_ward.jpg',
    116: '/assets/ancient_obelisk.jpg',
    117: '/assets/relic_vault.jpg',
    118: '/assets/cave_entrance.jpg',
    119: '/assets/tunnel_shaft.jpg',
    120: '/assets/glow_crystals.jpg',
    121: '/assets/cave_crawler.jpg',
    122: '/assets/shadow_beholder.jpg',
    123: '/assets/magma_wurm.jpg',
    124: '/assets/archangel_light.jpg',
    125: '/assets/avatar_blood_god.jpg',
    126: '/assets/frost_harbinger.jpg',
    127: '/assets/avatar_elune.jpg',
    128: '/assets/siege_tower.jpg',
    129: '/assets/bridge.jpg',
    130: '/assets/cliff.jpg',
    131: '/assets/scarlet_inquisitor.jpg',
    132: '/assets/arcane_golem.jpg',
    133: '/assets/iron_juggernaut.jpg',
    134: '/assets/void_souleater.jpg',
    135: '/assets/plague_abomination.jpg',
    136: '/assets/dread_knight.jpg',
    137: '/assets/druid_wild.jpg',
    138: '/assets/shadow_warden.jpg',
    139: '/assets/sky_citadel.jpg',
    140: '/assets/carpet_bomber.jpg',
    141: '/assets/flak_cannon.jpg',
    142: '/assets/paratrooper.jpg',
    143: '/assets/tunnel_borer.jpg',
    144: '/assets/earth_shaker.jpg',
    145: '/assets/transit_tube.jpg',
    146: '/assets/shadow_infiltrator.jpg',
    147: '/assets/master_saboteur.jpg',
    148: '/assets/shadow_guild.jpg',
    149: '/assets/base.jpg',
    150: '/assets/base.jpg',
    151: '/assets/base.jpg',
    152: '/assets/cavalry.jpg',
    153: '/assets/archer.jpg',
    154: '/assets/fighter.jpg',
    155: '/assets/bone_dragon.jpg',
    156: '/assets/catapult.jpg',
    157: '/assets/necromancer.jpg',
    158: '/assets/fighter.jpg',
    159: '/assets/skeleton.jpg',
    160: '/assets/catapult.jpg',
    161: '/assets/gold_mine.jpg',
    168: '/assets/cannon_tower.jpg',
    169: '/assets/gold_mine.jpg'
};

export const UNIT_NAME_PORTRAITS: Record<string, string> = {
    'CoastalCannon': '/assets/cannon_tower.jpg',
    'SunkenShipwreck': '/assets/gold_mine.jpg',
    'Worker': '/assets/worker.jpg',
    'Fighter': '/assets/fighter.jpg',
    'Archer': '/assets/archer.jpg',
    'Healer': '/assets/healer.jpg',
    'Cavalry': '/assets/cavalry.jpg',
    'Pikeman': '/assets/pikeman.jpg',
    'Catapult': '/assets/catapult.jpg',
    'BatteringRam': '/assets/battering_ram.jpg',
    'Gryphon': '/assets/gryphon.jpg',
    'Mage': '/assets/mage.jpg',
    'Lich': '/assets/mage.jpg',
    'Paladin': '/portraits/paladin.jpg',
    'Farseer': '/portraits/farseer.jpg',
    'DeathKnight': '/portraits/death_knight.jpg',
    'ForestAvatar': '/assets/tree.jpg',
    'Brewmaster': '/portraits/king.jpg',
    'DarkRanger': '/assets/archer.jpg',
    'Battleship': '/assets/catapult.jpg',
    'Frigate': '/assets/cavalry.jpg',
    'TransportShip': '/assets/battering_ram.jpg',
    'ScoutSkiff': '/assets/cavalry.jpg',
    'WarGalleon': '/assets/catapult.jpg',
    'LandingGalleon': '/assets/battering_ram.jpg',
    'BombardGalleass': '/assets/catapult.jpg',
    'FactionFlagship': '/assets/catapult.jpg',
    'TradeCaravan': '/assets/trade_caravan.jpg',
    'Plundered Cargo Chest': '/assets/gold_mine.jpg',
    'Pack Mule': '/assets/worker.jpg',
    'Armored Carriage': '/assets/battering_ram.jpg',
    'Heavy Steam Wagon': '/assets/catapult.jpg',
    'AirTransport': '/assets/gryphon.jpg',
    'GuardTower': '/assets/cannon_tower.jpg',
    'Shipyard': '/assets/siege_workshop.jpg',
    'BoneGalleon': '/assets/catapult.jpg',
    'WraithRaider': '/assets/cavalry.jpg',
    'OrcJuggernaut': '/assets/catapult.jpg',
    'RaiderSkiff': '/assets/cavalry.jpg',
    'DragonTurtle': '/assets/battering_ram.jpg',
    'GlaiveClipper': '/assets/archer.jpg',
    'Gargoyle': '/assets/gryphon.jpg',
    'FrostWyrm': '/assets/bone_dragon.jpg',
    'WyvernRider': '/assets/cavalry.jpg',
    'FlyingMachine': '/assets/gryphon.jpg',
    'HippogryphRider': '/assets/archer.jpg',
    'Chimera': '/assets/bone_dragon.jpg',
    'Aviary': '/assets/siege_workshop.jpg',
    'Bestiary': '/assets/barracks.jpg',
    'Boneyard': '/assets/blacksmith.jpg',
    'AncientOfWind': '/assets/tree.jpg',
    'CursedDock': '/assets/siege_workshop.jpg',
    'OrcShipyard': '/assets/siege_workshop.jpg',
    'ElvenAnchorage': '/assets/siege_workshop.jpg',
    'Keep': '/assets/castle.jpg',
    'Stronghold': '/assets/base.jpg',
    'Fortress': '/assets/castle.jpg',
    'HallsOfTheDead': '/assets/base.jpg',
    'BlackCitadel': '/assets/castle.jpg',
    'TreeOfAges': '/assets/tree.jpg',
    'TreeOfEternity': '/assets/tree.jpg',
    'Militia': '/assets/fighter.jpg',
    'TownHallTier2': '/assets/castle.jpg',
    'TownHallTier3': '/assets/castle.jpg',
    'TunnelBorer': '/assets/battering_ram.jpg',
    'EarthShaker': '/assets/tree.jpg',
    'TransitTube': '/assets/gold_mine.jpg',
    'ShadowInfiltrator': '/assets/archer.jpg',
    'MasterSaboteur': '/assets/catapult.jpg',
    'ShadowGuild': '/assets/blacksmith.jpg',
    'CentaurOutrider': '/assets/cavalry.jpg',
    'GoblinRocketeer': '/assets/catapult.jpg',
    'TrollIceBerserker': '/assets/fighter.jpg'
};
