export function formatMatchTime(seconds: number): string {
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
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
    'Crushing Tentacle', 'Voidling', 'Legendary Faction Flagship', 'Plundered Cargo Chest',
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
    0: '#3b82f6',
    1: '#eab308',
    2: '#10b981',
    6: '#ec4899',
    8: '#8b5cf6',
    12: '#6366f1',
    13: '#f97316',
    15: '#e11d48',
    16: '#94a3b8',
    17: '#64748b',
    18: '#15803d',
    19: '#7e22ce',
    20: '#047857',
    21: '#fbbf24',
    24: '#06b6d4',
    25: '#6b7280',
    26: '#a16207',
    27: '#991b1b',
    28: '#a855f7',
    34: '#0284c7',
    35: '#38bdf8',
    36: '#4c1d95',
    37: '#1e3a8a',
    40: '#22c55e',
    41: '#14b8a6',
    42: '#84cc16',
    43: '#059669',
    44: '#d97706',
    45: '#60a5fa',
    46: '#0284c7',
    47: '#1e40af',
    48: '#38bdf8',
    49: '#0ea5e9',
    50: '#f59e0b',
    51: '#f59e0b',
    52: '#fbbf24',
    53: '#d97706',
    54: '#7c3aed',
    56: '#94a3b8',
    57: '#38bdf8',
    58: '#ea580c',
    59: '#f97316',
    60: '#059669',
    61: '#10b981',
    62: '#64748b',
    63: '#0284c7',
    64: '#ca8a04',
    65: '#eab308',
    66: '#14b8a6',
    67: '#0d9488',
    68: '#38bdf8',
    69: '#f97316',
    70: '#7c3aed',
    71: '#10b981',
    72: '#64748b',
    73: '#dc2626',
    74: '#059669',
    75: '#3b82f6',
    76: '#ea580c',
    77: '#dc2626',
    78: '#6d28d9',
    79: '#312e81',
    80: '#16a34a',
    81: '#059669',
    82: '#38bdf8',
    99: '#059669',
    100: '#3b82f6',
    101: '#ea580c',
    102: '#d97706',
    103: '#10b981',
    104: '#f59e0b',
    105: '#94a3b8',
    106: '#fbbf24',
    107: '#f59e0b',
    108: '#fbbf24',
    109: '#8b5cf6',
    110: '#15803d',
    111: '#94a3b8',
    112: '#78350f',
    113: '#38bdf8',
    114: '#1e1b4b',
    115: '#38bdf8',
    143: '#d97706',
    144: '#78350f',
    145: '#0284c7',
    146: '#475569',
    147: '#d97706',
    148: '#334155',
    149: '#d97706',
    150: '#84cc16',
    151: '#38bdf8',
    152: '#f59e0b',
    153: '#84cc16',
    154: '#38bdf8',
    155: '#ef4444',
    156: '#06b6d4',
    157: '#a855f7',
    158: '#0891b2',
    159: '#9333ea',
    160: '#f59e0b',
    161: '#fbbf24',
    168: '#d97706',
    169: '#b45309',
};
