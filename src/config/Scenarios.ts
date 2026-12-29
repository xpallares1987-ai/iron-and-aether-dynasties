export interface ScenarioObjective {
    type: 'Survive' | 'DestroyEnemy' | 'Escort' | 'Gather' | 'SlayBoss' | 'ClearCreeps' | 'DefendAltar';
    description?: string;
    isOptional?: boolean;
    targetTime?: number; // in seconds
    targetResource?: 'gold' | 'wood' | 'stone' | 'food';
    targetAmount?: number;
    targetUnitType?: number;
    targetCount?: number;
}

export type SkirmishBiome = 'Temperate' | 'Desert' | 'Snow' | 'Blighted' | 'Highlands' | 'Archipelago';

export type SkirmishVictoryMode =
    | 'conquest'
    | 'annihilation'
    | 'regicide'
    | 'sacred_domination'
    | 'economic_boom'
    | 'timed_supremacy';

export interface SkirmishModifiers {
    victoryMode?: SkirmishVictoryMode;
    suddenDeath?: boolean;
    heroFallDefeat?: boolean;
    glassCannon?: boolean;
    noQuicksave?: boolean;
    timeLimitSec?: number;
    highResources?: boolean;
    startAtNight?: boolean;
    turboEconomy?: boolean;
    customSeed?: number;
}

export interface ScenarioConfig {
    id: string;
    campaign: 'Humans' | 'Undead' | 'Orcs' | 'NightElves' | 'Skirmish' | 'HighSeas';
    chapterNumber: number;
    name: string;
    subtitle: string;
    description: string;
    storyBriefing: string;
    heroName: string;
    heroType: number; // 15: King, 21: Paladin, 28: Aethermage, 34: Stormseer, 36: GraveKnight, 37: Rimecaller, 40: ForestAvatar, 53: Caskwarden, 54: DarkRanger
    mapSize: { cols: number, rows: number };
    playerFaction: 'Humans' | 'Orcs' | 'Undead' | 'NightElves';
    aiFaction: 'Humans' | 'Orcs' | 'Undead' | 'NightElves';
    playerStart: {
        gold: number;
        wood: number;
        stone: number;
        food: number;
    };
    aiDifficulty: 'Easy' | 'Medium' | 'Hard' | 'Brutal' | 'Endless';
    objectives: ScenarioObjective[];
    unlockedByDefault?: boolean;
    unlocks?: string[];
    startDarkness?: boolean;
    aiVsAI?: boolean;
    fowEnabled?: boolean;
    biome?: SkirmishBiome;
    aiPersonality?: 'balanced' | 'rusher' | 'boomer' | 'turtle';
    modifiers?: SkirmishModifiers;
}

export const Scenarios: Record<string, ScenarioConfig> = {
    // ==========================================
    // ACT I: THE SHADOW OF VALEMONT (HUMANS)
    // ==========================================
    'human_ch1': {
        id: 'human_ch1',
        campaign: 'Humans',
        chapterNumber: 1,
        name: 'The Defense of Millbrook',
        subtitle: 'Chapter One: The Cold Forges',
        description: 'Hold the granary village of Millbrook against hungry raiders and the first Pale Dominion scouts of the Dimming.',
        storyBriefing: 'That winter the forges of the Iron Concord burned cold, and hunger drove raiders and Pale Dominion scouts onto the outer hamlets of Valemont. Aldric the Lightbearer has asked you to hold Millbrook and its granary. Establish your base camp, rally your Footmen, and raise a shrine for the realm\'s champions.',
        heroName: 'Paladin (Aldric)',
        heroType: 21,
        mapSize: { cols: 80, rows: 80 },
        playerFaction: 'Humans',
        aiFaction: 'Undead',
        playerStart: { gold: 200, wood: 200, stone: 50, food: 200 },
        aiDifficulty: 'Easy',
        objectives: [
            { type: 'DestroyEnemy', description: 'Destroy the Undead staging encampment' },
            { type: 'ClearCreeps', description: 'Bonus: Clear the Jackalkin bandit camp near the river', isOptional: true }
        ],
        unlockedByDefault: true,
        unlocks: ['human_ch2']
    },
    'human_ch2': {
        id: 'human_ch2',
        campaign: 'Humans',
        chapterNumber: 2,
        name: 'The Grey Foothills',
        subtitle: 'Chapter Two: Drained Earth',
        description: 'Expand your resource gathering, build a Blacksmith for forged steel upgrades, and destroy the siphon outpost draining the foothills.',
        storyBriefing: 'Vessaran of the Concord Engine reports that the earth of the Emberpeak foothills has turned grey and dead. The Aether is not fading here: it is being drawn out. Secure your supply lines, forge better armor at the Blacksmith, and tear down the Pale Dominion siphon-works before the whole valley withers.',
        heroName: 'Aethermage (Vessaran)',
        heroType: 28,
        mapSize: { cols: 90, rows: 90 },
        playerFaction: 'Humans',
        aiFaction: 'Undead',
        playerStart: { gold: 150, wood: 300, stone: 50, food: 250 },
        aiDifficulty: 'Medium',
        objectives: [
            { type: 'Gather', targetResource: 'gold', targetAmount: 800, description: 'Harvest 800 Gold for the war effort' },
            { type: 'DestroyEnemy', description: 'Tear down the Pale Dominion siphon-works' }
        ],
        unlocks: ['human_ch3']
    },
    'human_ch3': {
        id: 'human_ch3',
        campaign: 'Humans',
        chapterNumber: 3,
        name: 'March of the Iron Concord',
        subtitle: 'Chapter Three: The King\'s Road',
        description: 'Escort Lord Halric and his royal guard through the northern ravine while Pale Dominion war bands strike from the heights.',
        storyBriefing: 'Queen Regent Ilsabet has sent Lord Halric north to hold the frontier garrisons to their oaths while the last Aether is rationed. Pale Dominion siphon-works and siege wagons block the ravine pass. Protect Halric at all costs: if he falls, the northern march of the Iron Concord breaks.',
        heroName: 'King (Lord Halric)',
        heroType: 15,
        mapSize: { cols: 110, rows: 110 },
        playerFaction: 'Humans',
        aiFaction: 'Undead',
        playerStart: { gold: 400, wood: 400, stone: 200, food: 400 },
        aiDifficulty: 'Hard',
        objectives: [
            { type: 'Escort', description: 'Protect the King as he travels across the valley' },
            { type: 'DestroyEnemy', description: 'Destroy the ambush base at the end of the gorge' }
        ],
        unlocks: ['human_ch4', 'undead_ch1']
    },
    'human_ch4': {
        id: 'human_ch4',
        campaign: 'Humans',
        chapterNumber: 4,
        name: 'The Siphon of Saltmere',
        subtitle: 'Chapter Four: Breaking the Siphon',
        description: 'Storm the fortified Necropolis, defeat Hierarch Morvane, and break the great Aether siphon beneath the city of Saltmere.',
        storyBriefing: 'The river city of Saltmere has gone dark: beneath it the Pale Dominion has sunk a siphon that drinks the Aether of the whole province. Hierarch Morvane commands its citadel himself, with frost sorcery and Bone Dragons. Rally Paladins, Stormwings, and Knights for the decisive assault, and break the siphon.',
        heroName: 'Paladin (Aldric)',
        heroType: 21,
        mapSize: { cols: 130, rows: 130 },
        playerFaction: 'Humans',
        aiFaction: 'Undead',
        playerStart: { gold: 600, wood: 600, stone: 400, food: 600 },
        aiDifficulty: 'Hard',
        startDarkness: true,
        objectives: [
            { type: 'DestroyEnemy', description: 'Destroy the Obsidian Citadel and eradicate the Pale Dominion' },
            { type: 'ClearCreeps', description: 'Bonus: Slay the Legendary Nether Wyrm boss', isOptional: true }
        ],
        unlocks: ['undead_ch1', 'orc_ch1', 'skirmish_1v1']
    },

    // ==========================================
    // ACT II: PATH OF THE DAMNED (UNDEAD)
    // ==========================================
    'undead_ch1': {
        id: 'undead_ch1',
        campaign: 'Undead',
        chapterNumber: 1,
        name: 'The Crumbling Halls',
        subtitle: 'Chapter One: Dust and Bone',
        description: 'Lead Caelen, Warden of the Ossuary, summon Ritualists, gather the restless bones, and raise the Dread Necropolis on the old frontier.',
        storyBriefing: 'In the halls of the Obsidian Necropolis the honoured dead have begun to crumble as the Aether fades. Hierarch Morvane has sent Caelen, Warden of the Ossuary, to seize the Aether-rich mines of the old human frontier. Raise your necropolis, bind the mines to the Dominion, and hold them against the Iron Concord.',
        heroName: 'Grave Knight (Caelen)',
        heroType: 36,
        mapSize: { cols: 90, rows: 90 },
        playerFaction: 'Undead',
        aiFaction: 'Humans',
        playerStart: { gold: 250, wood: 200, stone: 100, food: 250 },
        aiDifficulty: 'Easy',
        objectives: [
            { type: 'DestroyEnemy', description: 'Destroy the Iron Concord settlement guarding the mines' }
        ],
        unlocks: ['undead_ch2']
    },
    'undead_ch2': {
        id: 'undead_ch2',
        campaign: 'Undead',
        chapterNumber: 2,
        name: 'The Concord Seal',
        subtitle: 'Chapter Two: The Signatory\'s Seal',
        description: 'Breach the vaults of the Radiant Order, shatter their stone golem guardians, and claim the seal Morvane set on the Concord.',
        storyBriefing: 'Four centuries ago Morvane signed the Concord, and his seal still binds a share of the Aether to his name. The Radiant Order keeps it locked in a guarded vault. Slay the guardian golems, crush the paladin outposts, and carry the seal back to the Hierarch.',
        heroName: 'Grave Knight (Caelen)',
        heroType: 36,
        mapSize: { cols: 100, rows: 100 },
        playerFaction: 'Undead',
        aiFaction: 'Humans',
        playerStart: { gold: 350, wood: 400, stone: 200, food: 350 },
        aiDifficulty: 'Medium',
        objectives: [
            { type: 'DestroyEnemy', description: 'Destroy the Paladin sanctuary guarding the vault' },
            { type: 'ClearCreeps', description: 'Bonus: Destroy the Rock Golem guardians in the vault grounds', isOptional: true }
        ],
        unlocks: ['undead_ch3']
    },
    'undead_ch3': {
        id: 'undead_ch3',
        campaign: 'Undead',
        chapterNumber: 3,
        name: 'The Font of Aurelia',
        subtitle: 'Chapter Three: The Last Spring',
        description: 'Deploy Carrion Carts, Necromancers, and Bone Dragons to break the Verdant Warden gates and bind the Font of Aurelia to the Dominion.',
        storyBriefing: 'With the Concord Seal restored, Morvane walks again at the head of his legions. The Verdant Wardens have sealed the Font of Aurelia, the last spring of pure Aether in the west, and mean to let it run dry rather than share it. Break their gates and bind the Font to the Dominion before the Wardens can silence it.',
        heroName: 'Rimecaller (Morvane)',
        heroType: 37,
        mapSize: { cols: 130, rows: 130 },
        playerFaction: 'Undead',
        aiFaction: 'NightElves',
        playerStart: { gold: 600, wood: 600, stone: 400, food: 600 },
        aiDifficulty: 'Hard',
        objectives: [
            { type: 'DestroyEnemy', description: 'Shatter the Wardens\' defenses and claim the Font of Aurelia' }
        ],
        unlocks: ['orc_ch1', 'ne_ch1']
    },

    // ==========================================
    // ACT III: INVASION OF SUNSCORCH (ORCS)
    // ==========================================
    'orc_ch1': {
        id: 'orc_ch1',
        campaign: 'Orcs',
        chapterNumber: 1,
        name: 'The Drums Answer',
        subtitle: 'Chapter One: Out of the Ash',
        description: 'Raise the Great Hall at the edge of the Redcrag ash lands, rally Laborers and Grunts, and break the Thornhide camps that bar the road.',
        storyBriefing: 'For four centuries the Ashen Clans waited in the ash, shut out of the Concord. Now the Aether is failing the crowns that exiled them, and Warchief Korvath has sounded the war drums. Raise the Great Hall at Redcrag, gather timber, and clear the road to the Bloodgorge.',
        heroName: 'Stormseer (Korvath)',
        heroType: 34,
        mapSize: { cols: 90, rows: 90 },
        playerFaction: 'Orcs',
        aiFaction: 'Humans',
        playerStart: { gold: 250, wood: 300, stone: 50, food: 250 },
        aiDifficulty: 'Easy',
        objectives: [
            { type: 'DestroyEnemy', description: 'Defeat the hostile coastal raiders' },
            { type: 'ClearCreeps', description: 'Bonus: Clear the Centaur and Jackalkin camps', isOptional: true }
        ],
        unlocks: ['orc_ch2']
    },
    'orc_ch2': {
        id: 'orc_ch2',
        campaign: 'Orcs',
        chapterNumber: 2,
        name: 'The Leyline Road',
        subtitle: 'Chapter Two: The Waystones',
        description: 'Seize the leyline waystones along the Thornwood road, build Demolishers and Wolf Riders, and hold them against Verdant Warden ambushes.',
        storyBriefing: 'Ysolde Marrow\'s maps show a leyline running under the Thornwood toward the Stormforge Plateau. Whoever holds its waystones can follow the Aether to the Concord Engine, and the Wardens guard the road jealously. Fell timber for your engines, take the waystones, and hold the line!',
        heroName: 'Stormseer (Korvath)',
        heroType: 34,
        mapSize: { cols: 110, rows: 110 },
        playerFaction: 'Orcs',
        aiFaction: 'NightElves',
        playerStart: { gold: 300, wood: 400, stone: 150, food: 350 },
        aiDifficulty: 'Medium',
        objectives: [
            { type: 'Gather', targetResource: 'wood', targetAmount: 1200, description: 'Harvest 1200 Wood from Thornwood' },
            { type: 'DestroyEnemy', description: 'Destroy the Verdant Warden forward camp' }
        ],
        unlocks: ['orc_ch3']
    },
    'orc_ch3': {
        id: 'orc_ch3',
        campaign: 'Orcs',
        chapterNumber: 3,
        name: 'The Sealed Cache',
        subtitle: 'Chapter Three: What the Crowns Denied',
        description: 'Break open the Aether cache the Concord hid beneath the Wardens\' grove, unleash Bloodlust, and take the grove.',
        storyBriefing: 'Kragor Ashmaw has found what the Four Crowns hid from the clans: a sealed cache of Aether beneath the sacred grove of the Verdant Wardens. Its power feeds the battle fury of every warrior near it. Break the cache, take the grove, and show the crowns what they denied the Ashen Clans.',
        heroName: 'Ashblade (Kragor)',
        heroType: 34,
        mapSize: { cols: 130, rows: 130 },
        playerFaction: 'Orcs',
        aiFaction: 'NightElves',
        playerStart: { gold: 700, wood: 700, stone: 500, food: 700 },
        aiDifficulty: 'Hard',
        objectives: [
            { type: 'DestroyEnemy', description: 'Destroy the Wardens\' grove heart and its protectors' }
        ],
        unlocks: ['ne_ch1']
    },

    // ==========================================
    // ACT IV: ETERNITY\'S END (NIGHT ELVES)
    // ==========================================
    'ne_ch1': {
        id: 'ne_ch1',
        campaign: 'NightElves',
        chapterNumber: 1,
        name: 'Enemies at the Gate',
        subtitle: 'Chapter One: The Wardens Take Up the Bow',
        description: 'Summon Wisp spirits, root your groves beside the gold mines, and scout the dying forest with your archers.',
        storyBriefing: 'The Verdant Wardens warned the Four Crowns that the Concord Engine drank too deep. No one listened, and now the groves are dying while Ashen war bands cut the Thornwood for their siege engines. Theron Leafblade has called the Wardens to the bow. Wake the trees, grow your Root Network, and drive the invaders from the forest.',
        heroName: 'Forest Avatar (Sylvaris)',
        heroType: 40,
        mapSize: { cols: 90, rows: 90 },
        playerFaction: 'NightElves',
        aiFaction: 'Orcs',
        playerStart: { gold: 300, wood: 300, stone: 100, food: 300 },
        aiDifficulty: 'Easy',
        objectives: [
            { type: 'DestroyEnemy', description: 'Defeat the Orc encampment invading the forest' }
        ],
        unlocks: ['ne_ch2']
    },
    'ne_ch2': {
        id: 'ne_ch2',
        campaign: 'NightElves',
        chapterNumber: 2,
        name: 'The Sleeping Roots',
        subtitle: 'Chapter Two: The Deephollow',
        description: 'Venture into the ancient barrows, cleanse treants drained of Aether, rebuild the Altar of Elders, and learn where the stolen Aether flows.',
        storyBriefing: 'Pale Dominion siphons are draining the deep roots of the Thornwood. In the barrows of the Deephollow the oldest treants lie grey and still. Cleanse them, restore the Altar of Elders, and follow the stolen Aether to whoever is drinking it.',
        heroName: 'Forest Avatar (Sylvaris)',
        heroType: 40,
        mapSize: { cols: 110, rows: 110 },
        playerFaction: 'NightElves',
        aiFaction: 'Undead',
        playerStart: { gold: 400, wood: 450, stone: 200, food: 400 },
        aiDifficulty: 'Medium',
        objectives: [
            { type: 'DestroyEnemy', description: 'Purge the Undead defilers from the Deephollow entrance' },
            { type: 'ClearCreeps', description: 'Bonus: Cleanse all drained creep camps in the woods', isOptional: true }
        ],
        unlocks: ['ne_ch3']
    },
    'ne_ch3': {
        id: 'ne_ch3',
        campaign: 'NightElves',
        chapterNumber: 3,
        name: 'Silencing the Engine',
        subtitle: 'Chapter Three: The Stormforge Stand',
        description: 'Hold the Stormforge Plateau against the full might of the Pale Dominion while the druids silence the Concord Engine.',
        storyBriefing: 'The Wardens have reached the Concord Engine at last. Sylvaris must hold the Stormforge Plateau while the druids still its great heart, and the Pale Dominion has thrown every legion it has against them. Stand fast for ten minutes and the Engine falls silent.',
        heroName: 'Forest Avatar (Sylvaris)',
        heroType: 40,
        mapSize: { cols: 140, rows: 140 },
        playerFaction: 'NightElves',
        aiFaction: 'Undead',
        playerStart: { gold: 800, wood: 800, stone: 500, food: 800 },
        aiDifficulty: 'Hard',
        objectives: [
            { type: 'Survive', targetTime: 600, description: 'Hold the Stormforge Plateau for 10:00 against the onslaught' },
            { type: 'DestroyEnemy', description: 'Optional: Counter-attack and destroy the Dominion staging citadel', isOptional: true }
        ],
        unlocks: ['skirmish_1v1', 'boss_hunt', 'ai_spectator']
    },

    // ==========================================
    // SKIRMISH & SPECIAL ARENAS
    // ==========================================
    'skirmish_1v1': {
        id: 'skirmish_1v1',
        campaign: 'Skirmish',
        chapterNumber: 1,
        name: 'Tournament Skirmish (1v1)',
        subtitle: 'Custom Battle: Standard Tournament Rules',
        description: 'A balanced 1v1 battle on a championship map with creep camps, Gearling Merchant, and Neutral Hero Tavern.',
        storyBriefing: 'Test your tactical mastery on a symmetrical competitive map. Creep camps provide valuable gold and RPG items, while the central Tavern allows hiring Ironpaw Caskwardens or Shadow Rangers.',
        heroName: 'Player Selected Hero',
        heroType: 15,
        mapSize: { cols: 120, rows: 120 },
        playerFaction: 'Humans',
        aiFaction: 'Undead',
        playerStart: { gold: 500, wood: 500, stone: 500, food: 500 },
        aiDifficulty: 'Endless',
        objectives: [
            { type: 'DestroyEnemy', description: 'Defeat the enemy faction by destroying all bases and forces' }
        ],
        unlockedByDefault: true,
        unlocks: ['boss_hunt', 'ai_spectator']
    },
    'boss_hunt': {
        id: 'boss_hunt',
        campaign: 'Skirmish',
        chapterNumber: 2,
        name: 'Monster Hunter: Titans of the Dunes',
        subtitle: 'Boss Rush: Legendary Creep Elimination',
        description: 'Slay the Level 10 Ancient Rock Golem and Nether Wyrm boss creeps guarding legendary artifact treasures.',
        storyBriefing: 'Ancient primal titans have awakened at the map crossroads. Gear up your Hero with potions, rings, and tomes from the Gearling Merchant, level up to Rank 6 Ultimate, and slay the world bosses!',
        heroName: 'Player Selected Hero',
        heroType: 21,
        mapSize: { cols: 130, rows: 130 },
        playerFaction: 'Humans',
        aiFaction: 'Orcs',
        playerStart: { gold: 700, wood: 600, stone: 300, food: 600 },
        aiDifficulty: 'Hard',
        objectives: [
            { type: 'ClearCreeps', description: 'Defeat all neutral Creep Camps and the Legendary Red Bosses' },
            { type: 'DestroyEnemy', description: 'Wipe out the rival hunting clan' }
        ],
        unlocks: ['ai_spectator']
    },
    'ai_spectator': {
        id: 'ai_spectator',
        campaign: 'Skirmish',
        chapterNumber: 3,
        name: 'AI Grand War (Spectator Mode)',
        subtitle: 'Spectator Mode: Autonomous AI Warfare',
        description: 'Sit back and observe two AI empires wage full-scale war with live telemetry, economy charts, and combat meters.',
        storyBriefing: 'Watch the Blue and Red AI commanders build bases, gather resources, creep neutral camps, hire tavern mercenaries, and execute strategic army engagements without human intervention.',
        heroName: 'Spectator Observer',
        heroType: 15,
        mapSize: { cols: 120, rows: 120 },
        playerFaction: 'Humans',
        aiFaction: 'Undead',
        playerStart: { gold: 500, wood: 500, stone: 500, food: 500 },
        aiDifficulty: 'Medium',
        objectives: [
            { type: 'DestroyEnemy', description: 'Observe the war until one faction achieves total victory' }
        ],
        unlockedByDefault: true,
        aiVsAI: true
    },

    // ==========================================
    // ACT V: THE HIGH SEAS (NAVAL & COMBINED ARMS)
    // ==========================================
    'highseas_ch1': {
        id: 'highseas_ch1',
        campaign: 'HighSeas',
        chapterNumber: 1,
        name: 'The Isle of Daggers',
        subtitle: 'Chapter One: Blood on the Water',
        description: 'Construct a coastal Shipyard, build an armada of Frigates & Battleships, and land an amphibious invasion force on the Pale Dominion island.',
        storyBriefing: 'Admiral Vance reports that Pale Dominion bone fleets have fortified the Isle of Daggers, blockading Iron Concord shipping lanes. Establish your coastal dockyard, assemble a fleet of frigates and dreadnoughts, shatter their coastal guard towers with heavy shore bombardment, and transport your strike force across the bay.',
        heroName: 'Grand Admiral (Vance)',
        heroType: 21,
        mapSize: { cols: 130, rows: 130 },
        playerFaction: 'Humans',
        aiFaction: 'Undead',
        playerStart: { gold: 500, wood: 400, stone: 200, food: 400 },
        aiDifficulty: 'Medium',
        objectives: [
            { type: 'DestroyEnemy', description: 'Obliterate the Pale Dominion Island Citadel across the bay' },
            { type: 'Gather', targetResource: 'gold', targetAmount: 600, description: 'Bonus: Secure the offshore Gold Mine', isOptional: true }
        ],
        unlockedByDefault: true,
        unlocks: ['highseas_ch2']
    },
    'highseas_ch2': {
        id: 'highseas_ch2',
        campaign: 'HighSeas',
        chapterNumber: 2,
        name: 'The Bastion of Ironclad',
        subtitle: 'Chapter Two: Fortress Under Siege',
        description: 'Hold the mountain fortress for 8 minutes. Garrison archers inside Guard Towers, repair damaged gates, and research Spiked Barricades.',
        storyBriefing: 'A massive Ashen Clans war party equipped with Demolishers, Battering Rams, and Ogre bruisers has encircled the Bastion of Ironclad. You must garrison your defenders in the towers, keep your workers repairing the heavy stone gates, and endure the siege until the royal relief column arrives!',
        heroName: 'King (Lord Halric)',
        heroType: 15,
        mapSize: { cols: 110, rows: 110 },
        playerFaction: 'Humans',
        aiFaction: 'Orcs',
        playerStart: { gold: 600, wood: 600, stone: 400, food: 500 },
        aiDifficulty: 'Hard',
        objectives: [
            { type: 'Survive', targetTime: 480, description: 'Defend the fortress for 8:00 until reinforcements arrive' },
            { type: 'DestroyEnemy', description: 'Optional: Sally forth and destroy the enemy siege workshop', isOptional: true }
        ],
        unlocks: ['highseas_ch3']
    },
    'highseas_ch3': {
        id: 'highseas_ch3',
        campaign: 'HighSeas',
        chapterNumber: 3,
        name: 'Operation Skyfall',
        subtitle: 'Chapter Three: Death from Above',
        description: 'Construct Air Transports (Zeppelins) to bypass impassable volcanic chasms and paradrop a strike team to assassinate the enemy commander.',
        storyBriefing: 'The Shadow Cult has entrenched itself on an inaccessible sky mesa protected by sheer cliffs and jagged lava chasms. Ground forces cannot pass. Construct a Siege Workshop, build Zeppelin Air Transports, board your elite units and heroes, fly over the abyss, and drop directly into their inner sanctuary.',
        heroName: 'Aethermage (Vessaran)',
        heroType: 28,
        mapSize: { cols: 120, rows: 120 },
        playerFaction: 'Humans',
        aiFaction: 'Undead',
        playerStart: { gold: 600, wood: 700, stone: 300, food: 600 },
        aiDifficulty: 'Hard',
        objectives: [
            { type: 'DestroyEnemy', description: 'Assassinate the Dreadwraith on the high plateau' },
            { type: 'ClearCreeps', description: 'Bonus: Eliminate the Nether Wyrms in the central chasm', isOptional: true }
        ],
        unlocks: ['highseas_ch4']
    },
    'highseas_ch4': {
        id: 'highseas_ch4',
        campaign: 'HighSeas',
        chapterNumber: 4,
        name: 'The Siege of Ironwake Isles',
        subtitle: 'Chapter Four: The Grand Armada',
        description: 'A massive combined-arms sea and air campaign. Unleash Battleships, Air Dropships, and upgraded armies to conquer the Island Fortress.',
        storyBriefing: 'The final decisive engagement of the High Seas. The enemy has fortified the grand island archipelago with cannon towers, naval flotillas, and elite garrisons. Command your dreadnoughts for long-range shore bombardment, deploy Zeppelin dropships for tactical air landings, and conquer the archipelago!',
        heroName: 'Grand Champion (Caskwarden)',
        heroType: 53,
        mapSize: { cols: 150, rows: 150 },
        playerFaction: 'Humans',
        aiFaction: 'Undead',
        playerStart: { gold: 1000, wood: 1000, stone: 600, food: 1000 },
        aiDifficulty: 'Hard',
        objectives: [
            { type: 'DestroyEnemy', description: 'Annihilate the enemy coastal bastion and central citadel' },
            { type: 'ClearCreeps', description: 'Bonus: Slay the Leviathan boss guarding the treasure cove', isOptional: true }
        ],
        unlocks: ['skirmish_1v1', 'boss_hunt', 'ai_spectator', 'archipelago_armada']
    },
    'archipelago_armada': {
        id: 'archipelago_armada',
        campaign: 'HighSeas',
        chapterNumber: 5,
        name: 'Isle of Maelstroms: Naval Grand Armada',
        subtitle: 'Special Scenario: 4-Tier Fleet & Faction Flagships',
        description: 'Command a full naval fleet with Scout Skiffs, Broadside War Galleons, Bombard Galleasses, and your Legendary Faction Flagship across treacherous island archipelagos.',
        storyBriefing: 'Naval intelligence reports massive enemy armada movements across the Maelstrom Archipelago. Construct Coastal Shipyards, deploy swift scout skiffs with sea-mines, command heavy broadside galleons, and launch your colossal Faction Flagship to crush the enemy fleet and land amphibious assault troops upon their island fortress.',
        heroName: 'Grand Admiral (Paladin)',
        heroType: 21,
        mapSize: { cols: 150, rows: 150 },
        playerFaction: 'Humans',
        aiFaction: 'Undead',
        playerStart: { gold: 1200, wood: 1200, stone: 600, food: 1000 },
        aiDifficulty: 'Hard',
        objectives: [
            { type: 'DestroyEnemy', description: 'Obliterate the enemy naval fleet and island citadel' },
            { type: 'ClearCreeps', description: 'Bonus: Slay the Abyssal Sea Leviathan in the central vortex', isOptional: true }
        ],
        unlockedByDefault: true
    },
    'td_arena': {
        id: 'td_arena',
        campaign: 'Skirmish',
        chapterNumber: 6,
        name: 'Arcane Maze TD: Survival Arena',
        subtitle: 'Custom Arcade Mode: 30 Waves & Elemental Fusions',
        description: 'Construct intricate maze labyrinths with 4 Elemental Towers and 6 Tier 2/3 Fusions. Defend the Castle Heart against 30 relentless waves and 5 epic Boss Titans!',
        storyBriefing: 'The Dimensional Rift has collapsed, unleashing endless hordes of ravaging monsters and colossal world enders. Construct Fire, Frost, Shock, and Earth spires to channel flow-field labyrinths, fuse legendary towers like the Volcano Mortar and Arcane Singularity, and preserve your 20 Castle Lives to achieve ultimate victory!',
        heroName: 'Grand Elementalist (Aethermage)',
        heroType: 28,
        mapSize: { cols: 120, rows: 120 },
        playerFaction: 'Humans',
        aiFaction: 'Undead',
        playerStart: { gold: 600, wood: 0, stone: 0, food: 0 },
        aiDifficulty: 'Hard',
        objectives: [
            { type: 'Survive', description: 'Survive all 30 Creep Waves with at least 1 Castle Life intact' },
            { type: 'ClearCreeps', description: 'Bonus: Slay all 5 Epoch Boss Titans', isOptional: true }
        ],
        unlockedByDefault: true
    },
    'siege_citadel': {
        id: 'siege_citadel',
        campaign: 'Skirmish',
        chapterNumber: 7,
        name: 'Siege of the Dread Citadel',
        subtitle: 'Scenario 3: Multi-Stage Assault',
        description: 'Breach the fortified bone ramparts, fight through the inner courtyard bastions, and vanquish Hierarch Morvane.',
        storyBriefing: 'The Pale Dominion has erected a colossal dread bastion deep within the Ashen Wastes. Guarded by a water moat, bone ramparts, guard towers, and unholy necromancers, Hierarch Morvane directs the undead legions from his frozen necropolis. Establish your forward siege base, manufacture catapults, storm the outer gate, and bring down the Hierarch!',
        heroName: 'King & Paladin (Royal Vanguard)',
        heroType: 15,
        mapSize: { cols: 120, rows: 120 },
        playerFaction: 'Humans',
        aiFaction: 'Undead',
        playerStart: { gold: 600, wood: 500, stone: 300, food: 500 },
        aiDifficulty: 'Hard',
        objectives: [
            { type: 'DestroyEnemy', description: 'Stage 1: Breach the Outer Gate & Destroy Defending Towers', targetUnitType: 32 },
            { type: 'DestroyEnemy', description: 'Stage 2: Secure the Inner Bastion & Slay the Courtyard Lieutenants' },
            { type: 'SlayBoss', targetUnitType: 37, description: 'Stage 3: Slay Hierarch Morvane & Vanquish the Dread Citadel' }
        ],
        unlockedByDefault: true
    },
    'archipelago_sirens': {
        id: 'archipelago_sirens',
        campaign: 'Skirmish',
        chapterNumber: 8,
        name: 'Archipelago of Sirens: Grand Amphibious Siege',
        subtitle: 'Scenario 4: Naval Invasion & Island Conquest',
        description: 'Command an armada across the Siren Archipelago. Salvage sunken shipwrecks, defeat corsair flotillas, slay the Abyssal Kraken, and land an amphibious strike force to storm the island fortress!',
        storyBriefing: 'Hostile bone armadas and rogue corsairs have blockaded the Siren Archipelago, choking maritime shipping lanes. Intelligence confirms a colossal Undead citadel perched on the northeast island, guarded by coastal shore cannon batteries, bone galleons, and the legendary Abyssal Kraken in the central vortex. Construct your coastal shipyard, salvage sunken galleon treasures, obliterate enemy flotillas, and launch an amphibious beachhead landing to raze the citadel!',
        heroName: 'Grand Admiral (Paladin)',
        heroType: 21,
        mapSize: { cols: 150, rows: 150 },
        playerFaction: 'Humans',
        aiFaction: 'Undead',
        playerStart: { gold: 800, wood: 800, stone: 400, food: 800 },
        aiDifficulty: 'Hard',
        objectives: [
            { type: 'DestroyEnemy', description: 'Stage 1: Salvage 2 Sunken Shipwrecks & Defeat Corsair Raiders' },
            { type: 'SlayBoss', targetUnitType: 156, description: 'Stage 2: Slay the Abyssal Kraken in the Central Vortex' },
            { type: 'DestroyEnemy', description: 'Stage 3: Amphibious Landing - Breach Coastal Batteries & Destroy the Ebon Sepulchre' },
            { type: 'ClearCreeps', description: 'Bonus: Salvage all 3 Sunken Shipwrecks & Claim Ancient Relics', isOptional: true }
        ],
        unlockedByDefault: true
    }
};
