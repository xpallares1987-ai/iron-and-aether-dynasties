import type { ScenarioObjective } from './Scenarios';

export const EditorTileType = {
    Grass: 0,
    Water: 1,
    Dirt: 2,
    Blight: 3,
    Rock: 4,
    Sand: 5,
    Snow: 6
} as const;

export type EditorTileType = typeof EditorTileType[keyof typeof EditorTileType];

export interface TileVisualInfo {
    id: number;
    name: string;
    color: number;
    hexColor: string;
    isPassable: boolean;
    cost: number;
    description: string;
}

export const TILE_DEFINITIONS: Record<number, TileVisualInfo> = {
    0: { id: 0, name: 'Grass', color: 0x2E7D32, hexColor: '#2E7D32', isPassable: true, cost: 2, description: 'Lush fertile plains. Standard movement speed.' },
    1: { id: 1, name: 'Deep Water', color: 0x1E3A8A, hexColor: '#1E3A8A', isPassable: false, cost: 255, description: 'Impassable aquatic lakes and rivers.' },
    2: { id: 2, name: 'Dirt Road', color: 0x4B3621, hexColor: '#4B3621', isPassable: true, cost: 1, description: 'Packed dirt highway. Fast movement speed.' },
    3: { id: 3, name: 'Blighted Earth', color: 0x3b2d54, hexColor: '#3b2d54', isPassable: true, cost: 2, description: 'Corrupted soil favored by the Pale Dominion.' },
    4: { id: 4, name: 'Rock Cliff', color: 0x374151, hexColor: '#374151', isPassable: false, cost: 255, description: 'Steep granite mountain cliffs. Impassable.' },
    5: { id: 5, name: 'Sunscorch Sand', color: 0xd97706, hexColor: '#d97706', isPassable: true, cost: 2, description: 'Arid desert dunes of Sunscorch.' },
    6: { id: 6, name: 'Frostmarch Snow', color: 0xdae6f5, hexColor: '#dae6f5', isPassable: true, cost: 2, description: 'Frozen glacial tundra and snowbanks.' }
};

export interface PlacedEntityData {
    id: string;
    type: string;
    name: string;
    category: 'unit' | 'hero' | 'building' | 'resource' | 'creep' | 'shop' | 'spawn';
    faction: number; // 0 = Player, 1 = Enemy, 2 = Neutral Creep, 3 = Neutral Passive
    x: number;
    y: number;
    unitTypeNumber?: number;
    customHp?: number;
    tier?: 1 | 2 | 3;
}

export interface CustomCreepCampData {
    id: number;
    tier: 1 | 2 | 3;
    x: number;
    y: number;
    name?: string;
}

export interface CustomShopData {
    type: 'merchant' | 'tavern';
    x: number;
    y: number;
}

export interface CustomMapData {
    version: number;
    id: string;
    name: string;
    subtitle: string;
    description: string;
    storyBriefing: string;
    author?: string;
    createdAt: number;
    modifiedAt: number;
    cols: number;
    rows: number;
    tileGrid: number[][];
    playerFaction: 'Humans' | 'Orcs' | 'Undead' | 'NightElves';
    aiFaction: 'Humans' | 'Orcs' | 'Undead' | 'NightElves';
    aiDifficulty: 'Easy' | 'Medium' | 'Hard' | 'Brutal' | 'Endless';
    aiVsAI?: boolean;
    heroName: string;
    heroType: number;
    playerStart: {
        gold: number;
        wood: number;
        stone: number;
        food: number;
    };
    fowEnabled: boolean;
    startDarkness?: boolean;
    playerBase: { x: number; y: number };
    enemyBase: { x: number; y: number };
    resourceNodes: { x: number; y: number }[];
    treeNodes: { x: number; y: number }[];
    stoneNodes: { x: number; y: number }[];
    camps: CustomCreepCampData[];
    shops: CustomShopData[];
    placedUnits: PlacedEntityData[];
    placedBuildings: PlacedEntityData[];
    objectives: ScenarioObjective[];
    thumbnail?: string;
}

export interface PaletteItem {
    id: string;
    name: string;
    category: 'unit' | 'hero' | 'building' | 'resource' | 'creep' | 'shop' | 'spawn';
    faction: 'Humans' | 'Orcs' | 'Undead' | 'NightElves' | 'Neutral' | 'All';
    defaultFactionId: number;
    icon: string;
    color: number;
    unitTypeNumber?: number;
    tier?: 1 | 2 | 3;
    radius: number;
    description: string;
}

export const PALETTE_CATALOG: PaletteItem[] = [
    { id: 'spawn_player', name: 'Player 1 Base (Blue)', category: 'spawn', faction: 'All', defaultFactionId: 0, icon: 'shield', color: 0x3b82f6, radius: 25, description: 'Starting Town Hall & Camera location for Player 1.' },
    { id: 'spawn_enemy', name: 'Enemy Base (Red)', category: 'spawn', faction: 'All', defaultFactionId: 1, icon: 'skull', color: 0xef4444, radius: 25, description: 'Starting base headquarters for AI Enemy commander.' },
    { id: 'res_gold', name: 'Gold Mine', category: 'resource', faction: 'Neutral', defaultFactionId: 3, icon: 'coins', color: 0xffd700, radius: 18, description: 'Rich vein of gold ore (harvesters collect gold).' },
    { id: 'res_tree', name: 'Forest Grove (Wood)', category: 'resource', faction: 'Neutral', defaultFactionId: 3, icon: 'trees', color: 0x228b22, radius: 16, description: 'Dense grove of harvestable lumber trees.' },
    { id: 'res_stone', name: 'Stone Quarry', category: 'resource', faction: 'Neutral', defaultFactionId: 3, icon: 'mountain', color: 0xa9a9a9, radius: 16, description: 'Granite quarry providing fortification stone.' },
    { id: 'hero_paladin', name: 'Paladin (Aldric)', category: 'hero', faction: 'Humans', defaultFactionId: 0, icon: 'crown', color: 0xfbbf24, unitTypeNumber: 21, radius: 12, description: 'Holy warrior hero with Holy Light, Smite, and Resurrection.' },
    { id: 'hero_archmage', name: 'Aethermage (Vessaran)', category: 'hero', faction: 'Humans', defaultFactionId: 0, icon: 'zap', color: 0x60a5fa, unitTypeNumber: 28, radius: 12, description: 'Master wizard hero with Fireball, Blizzard, and Mass Teleport.' },
    { id: 'hero_king', name: 'King (Lord Halric)', category: 'hero', faction: 'Humans', defaultFactionId: 0, icon: 'crown', color: 0xf59e0b, unitTypeNumber: 15, radius: 12, description: 'Inspiring monarch hero with Battle Cry, Reinforce, and Meteor Swarm.' },
    { id: 'hero_farseer', name: 'Stormseer (Korvath)', category: 'hero', faction: 'Orcs', defaultFactionId: 0, icon: 'zap', color: 0x34d399, unitTypeNumber: 34, radius: 12, description: 'Shamanic chieftain with Chain Lightning, Feral Spirit, and Earthquake.' },
    { id: 'hero_deathknight', name: 'Grave Knight (Caelen)', category: 'hero', faction: 'Undead', defaultFactionId: 0, icon: 'skull', color: 0xa855f7, unitTypeNumber: 36, radius: 12, description: 'Fallen champion with Death Coil, Death Pact, and Animate Dead.' },
    { id: 'hero_lich', name: 'Rimecaller (Morvane)', category: 'hero', faction: 'Undead', defaultFactionId: 0, icon: 'snowflake', color: 0x38bdf8, unitTypeNumber: 37, radius: 12, description: 'Undead arch-sorcerer with Frost Nova, Frost Armor, and Death & Decay.' },
    { id: 'hero_forestavatar', name: 'Forest Avatar (Sylvaris)', category: 'hero', faction: 'NightElves', defaultFactionId: 0, icon: 'sprout', color: 0x10b981, unitTypeNumber: 40, radius: 12, description: 'Demigod guardian with Entangling Roots, Overgrowth, and Starfall.' },
    { id: 'hero_brewmaster', name: 'Caskwarden (Bramwell)', category: 'hero', faction: 'Neutral', defaultFactionId: 0, icon: 'beer', color: 0xf59e0b, unitTypeNumber: 53, radius: 12, description: 'Neutral martial master with Breath of Fire, Drunken Haze, and Storm Earth & Fire.' },
    { id: 'hero_darkranger', name: 'Shadow Ranger (Vespera)', category: 'hero', faction: 'Neutral', defaultFactionId: 0, icon: 'crosshair', color: 0x9333ea, unitTypeNumber: 54, radius: 12, description: 'Shadow marksman with Black Arrow, Silence, Life Drain, and Charm.' },
    { id: 'unit_peasant', name: 'Peasant (Worker)', category: 'unit', faction: 'Humans', defaultFactionId: 0, icon: 'pickaxe', color: 0xca8a04, unitTypeNumber: 1, radius: 6, description: 'Harvests gold, lumber, stone, and constructs Iron Concord buildings.' },
    { id: 'unit_footman', name: 'Footman (Fighter)', category: 'unit', faction: 'Humans', defaultFactionId: 0, icon: 'sword', color: 0x3b82f6, unitTypeNumber: 0, radius: 7, description: 'Core melee infantry with Shield Wall defense.' },
    { id: 'unit_rifleman', name: 'Rifleman (Archer)', category: 'unit', faction: 'Humans', defaultFactionId: 0, icon: 'crosshair', color: 0x2563eb, unitTypeNumber: 2, radius: 6, description: 'Long-range marksman with Piercing firearms.' },
    { id: 'unit_knight', name: 'Knight (Cavalry)', category: 'unit', faction: 'Humans', defaultFactionId: 0, icon: 'shield', color: 0x1d4ed8, unitTypeNumber: 8, radius: 9, description: 'Armored heavy cavalry with high health and devastating charge.' },
    { id: 'unit_priest', name: 'Priest (Healer)', category: 'unit', faction: 'Humans', defaultFactionId: 0, icon: 'heart', color: 0x67e8f9, unitTypeNumber: 6, radius: 6, description: 'Holy spellcaster providing Heal and regeneration.' },
    { id: 'unit_sorceress', name: 'Sorceress (Mage)', category: 'unit', faction: 'Humans', defaultFactionId: 0, icon: 'zap', color: 0x93c5fd, unitTypeNumber: 28, radius: 6, description: 'Arcane caster wielding Fireball and Slow.' },
    { id: 'unit_catapult', name: 'Mortar / Catapult', category: 'unit', faction: 'Humans', defaultFactionId: 0, icon: 'flame', color: 0x854d0e, unitTypeNumber: 13, radius: 10, description: 'Long-range siege engine causing heavy explosive building damage.' },
    { id: 'unit_gryphon', name: 'Stormwing Rider', category: 'unit', faction: 'Humans', defaultFactionId: 0, icon: 'feather', color: 0x38bdf8, unitTypeNumber: 24, radius: 11, description: 'Elite dwarven aerial combatant with stormhammer thunder.' },
    { id: 'unit_ram', name: 'Battering Ram', category: 'unit', faction: 'Humans', defaultFactionId: 0, icon: 'hammer', color: 0x713f12, unitTypeNumber: 26, radius: 10, description: 'Reinforced siege ram designed to smash enemy walls and gates.' },
    { id: 'unit_peon', name: 'Peon (Worker)', category: 'unit', faction: 'Orcs', defaultFactionId: 1, icon: 'pickaxe', color: 0xd97706, unitTypeNumber: 1, radius: 6, description: 'Laborer gathering resources and constructing Orc strongholds.' },
    { id: 'unit_grunt', name: 'Grunt (Fighter)', category: 'unit', faction: 'Orcs', defaultFactionId: 1, icon: 'sword', color: 0xdc2626, unitTypeNumber: 0, radius: 8, description: 'Muscular Orc melee warrior with brutal cleaving axe strikes.' },
    { id: 'unit_troll_spear', name: 'Troll Headhunter', category: 'unit', faction: 'Orcs', defaultFactionId: 1, icon: 'crosshair', color: 0x059669, unitTypeNumber: 2, radius: 6, description: 'Agile ranged spear thrower with berserk regeneration.' },
    { id: 'unit_raider', name: 'Wolf Raider (Cavalry)', category: 'unit', faction: 'Orcs', defaultFactionId: 1, icon: 'dog', color: 0xb45309, unitTypeNumber: 8, radius: 9, description: 'Swift wolf rider equipped with ensnare nets to capture flying units.' },
    { id: 'unit_shaman', name: 'Shaman (Healer)', category: 'unit', faction: 'Orcs', defaultFactionId: 1, icon: 'zap', color: 0x10b981, unitTypeNumber: 6, radius: 6, description: 'Tribal caster granting Bloodlust and elemental shields.' },
    { id: 'unit_demolisher', name: 'Demolisher (Catapult)', category: 'unit', faction: 'Orcs', defaultFactionId: 1, icon: 'flame', color: 0x991b1b, unitTypeNumber: 13, radius: 10, description: 'Spiked siege catapult hurling burning brimstone rocks.' },
    { id: 'unit_acolyte', name: 'Ritualist (Worker)', category: 'unit', faction: 'Undead', defaultFactionId: 1, icon: 'skull', color: 0x7c3aed, unitTypeNumber: 1, radius: 6, description: 'Chanting disciple that summons dark Pale Dominion structures.' },
    { id: 'unit_ghoul', name: 'Skeleton / Ghoul', category: 'unit', faction: 'Undead', defaultFactionId: 1, icon: 'skull', color: 0x9333ea, unitTypeNumber: 16, radius: 6, description: 'Frenzied undead infantry that feasts on fallen corpses.' },
    { id: 'unit_skel_archer', name: 'Skeleton Archer', category: 'unit', faction: 'Undead', defaultFactionId: 1, icon: 'crosshair', color: 0x7e22ce, unitTypeNumber: 17, radius: 6, description: 'Risen skeletal archer shooting dark arrows.' },
    { id: 'unit_zombie', name: 'Zombie Warrior', category: 'unit', faction: 'Undead', defaultFactionId: 1, icon: 'bone', color: 0x6b21a8, unitTypeNumber: 18, radius: 7, description: 'Resilient plague-infected zombie.' },
    { id: 'unit_giant_zombie', name: 'Fleshhulk (Giant)', category: 'unit', faction: 'Undead', defaultFactionId: 1, icon: 'shield', color: 0x581c87, unitTypeNumber: 20, radius: 11, description: 'Colossal monstrosity sewn from rotten flesh and iron cleavers.' },
    { id: 'unit_necromancer', name: 'Necromancer', category: 'unit', faction: 'Undead', defaultFactionId: 1, icon: 'ghost', color: 0x8b5cf6, unitTypeNumber: 19, radius: 7, description: 'Dark sorcerer capable of raising skeletal armies from corpses.' },
    { id: 'unit_meat_wagon', name: 'Carrion Cart', category: 'unit', faction: 'Undead', defaultFactionId: 1, icon: 'flame', color: 0x4c1d95, unitTypeNumber: 27, radius: 10, description: 'Undead catapult that flings diseased corpses over castle walls.' },
    { id: 'unit_bone_dragon', name: 'Rime Drake (Dragon)', category: 'unit', faction: 'Undead', defaultFactionId: 1, icon: 'snowflake', color: 0x38bdf8, unitTypeNumber: 63, radius: 12, description: 'Skeletal flying dragon with freezing frost breath.' },
    { id: 'unit_wisp', name: 'Wisp (Worker)', category: 'unit', faction: 'NightElves', defaultFactionId: 0, icon: 'sparkles', color: 0x67e8f9, unitTypeNumber: 1, radius: 5, description: 'Ancient nature spirit that harvests timber without cutting trees.' },
    { id: 'unit_sylvan_archer', name: 'Sentinel Archer', category: 'unit', faction: 'NightElves', defaultFactionId: 0, icon: 'crosshair', color: 0x059669, unitTypeNumber: 42, radius: 6, description: 'Elven marksman with deadly longbow range.' },
    { id: 'unit_huntress', name: 'Moonstalker (Cavalry)', category: 'unit', faction: 'NightElves', defaultFactionId: 0, icon: 'moon', color: 0x047857, unitTypeNumber: 41, radius: 8, description: 'Panther-mounted warrior wielding bouncing glaives.' },
    { id: 'unit_dryad', name: 'Briarkin', category: 'unit', faction: 'NightElves', defaultFactionId: 0, icon: 'sprout', color: 0x10b981, unitTypeNumber: 43, radius: 7, description: 'Enchanted nymph immune to magic spells with slow poison spears.' },
    { id: 'unit_glaive_thrower', name: 'Bough Ballista', category: 'unit', faction: 'NightElves', defaultFactionId: 0, icon: 'flame', color: 0x065f46, unitTypeNumber: 44, radius: 10, description: 'Ancient siege ballista firing massive piercing blades.' },
    { id: 'bld_townhall', name: 'Town Hall / Base', category: 'building', faction: 'All', defaultFactionId: 0, icon: 'home', color: 0x2563eb, unitTypeNumber: 5, radius: 24, description: 'Main command center. Trains workers and collects gathered resources.' },
    { id: 'bld_barracks', name: 'Barracks / Crypt', category: 'building', faction: 'All', defaultFactionId: 0, icon: 'shield', color: 0x1d4ed8, unitTypeNumber: 7, radius: 18, description: 'Military facility for training melee infantry and ranged forces.' },
    { id: 'bld_blacksmith', name: 'Blacksmith / Mill', category: 'building', faction: 'All', defaultFactionId: 0, icon: 'hammer', color: 0x475569, unitTypeNumber: 9, radius: 16, description: 'Researches weapon sharpness, projectile range, and armor plating.' },
    { id: 'bld_workshop', name: 'Siege Workshop', category: 'building', faction: 'All', defaultFactionId: 0, icon: 'flame', color: 0x78350f, unitTypeNumber: 29, radius: 18, description: 'Constructs heavy catapults, demolisher wagons, and battering rams.' },
    { id: 'bld_lumbermill', name: 'Lumber Mill', category: 'building', faction: 'All', defaultFactionId: 0, icon: 'trees', color: 0x15803d, unitTypeNumber: 30, radius: 16, description: 'Lumber drop-off point and woodcraft upgrade center.' },
    { id: 'bld_altar', name: 'Altar of Heroes', category: 'building', faction: 'All', defaultFactionId: 0, icon: 'crown', color: 0xf59e0b, unitTypeNumber: 52, radius: 18, description: 'Sacred altar to summon and resurrect mighty fallen commanders.' },
    { id: 'bld_guard_tower', name: 'Guard Tower', category: 'building', faction: 'All', defaultFactionId: 0, icon: 'target', color: 0x64748b, unitTypeNumber: 4, radius: 12, description: 'Fortified watch tower shooting defensive arrows at intruders.' },
    { id: 'bld_cannon_tower', name: 'Cannon Tower', category: 'building', faction: 'Humans', defaultFactionId: 0, icon: 'flame', color: 0xb91c1c, unitTypeNumber: 22, radius: 14, description: 'Heavy explosive artillery tower dealing splash damage.' },
    { id: 'bld_magic_tower', name: 'Magic Tower', category: 'building', faction: 'Humans', defaultFactionId: 0, icon: 'zap', color: 0x7c3aed, unitTypeNumber: 23, radius: 12, description: 'Arcane tower that siphons enemy mana and dispels buffs.' },
    { id: 'bld_wall', name: 'Fortified Wall', category: 'building', faction: 'All', defaultFactionId: 0, icon: 'square', color: 0x6b7280, unitTypeNumber: 11, radius: 10, description: 'Solid stone defensive wall segment blocking enemy passage.' },
    { id: 'bld_gate', name: 'Iron Castle Gate', category: 'building', faction: 'All', defaultFactionId: 0, icon: 'door-closed', color: 0x4b5563, unitTypeNumber: 32, radius: 14, description: 'Heavy portcullis gate that opens for allies and blocks foes.' },
    { id: 'creep_camp_t1', name: 'Kobold Camp (Tier 1 - Green)', category: 'creep', faction: 'Neutral', defaultFactionId: 2, icon: 'skull', color: 0xa16207, tier: 1, radius: 20, description: 'Easy creep camp (3x Kobolds). Drops basic consumables and boots.' },
    { id: 'creep_camp_t2', name: 'Troll & Ogre Camp (Tier 2 - Orange)', category: 'creep', faction: 'Neutral', defaultFactionId: 2, icon: 'skull', color: 0xd97706, tier: 2, radius: 24, description: 'Medium creep camp (2x Trolls + 1x Ogre). Drops rings and circlets.' },
    { id: 'creep_camp_t3', name: 'Granite Golem Boss (Tier 3 - Red)', category: 'creep', faction: 'Neutral', defaultFactionId: 2, icon: 'skull', color: 0xdc2626, tier: 3, radius: 28, description: 'Lethal boss encounter (Granite Golem + Ogres). Drops legendary orbs & tomes.' },
    { id: 'shop_merchant', name: 'Gearling Merchant (Item Shop)', category: 'shop', faction: 'Neutral', defaultFactionId: 3, icon: 'shopping-bag', color: 0x10b981, radius: 20, description: 'Neutral bazaar selling potions, teleport scrolls, claws, and tomes.' },
    { id: 'shop_tavern', name: 'Neutral Hero Tavern', category: 'shop', faction: 'Neutral', defaultFactionId: 3, icon: 'beer', color: 0xf59e0b, radius: 20, description: 'Tavern where commanders can recruit Ironpaw Caskwarden & Shadow Ranger.' }
];
