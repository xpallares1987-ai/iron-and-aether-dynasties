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

export interface ScenarioConfig {
    id: string;
    campaign: 'Humans' | 'Undead' | 'Orcs' | 'NightElves' | 'Skirmish' | 'HighSeas';
    chapterNumber: number;
    name: string;
    subtitle: string;
    description: string;
    storyBriefing: string;
    heroName: string;
    heroType: number; // 15: King, 21: Paladin, 28: Archmage, 34: Farseer, 36: DeathKnight, 37: Lich, 40: ForestAvatar, 53: Brewmaster, 54: DarkRanger
    mapSize: { cols: number, rows: number };
    playerFaction: 'Humans' | 'Orcs' | 'Undead' | 'NightElves';
    aiFaction: 'Humans' | 'Orcs' | 'Undead' | 'NightElves';
    playerStart: {
        gold: number;
        wood: number;
        stone: number;
        food: number;
    };
    aiDifficulty: 'Easy' | 'Medium' | 'Hard' | 'Endless';
    objectives: ScenarioObjective[];
    unlockedByDefault?: boolean;
    unlocks?: string[];
    startDarkness?: boolean;
    aiVsAI?: boolean;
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
        subtitle: 'Chapter One: First Blood',
        description: 'Defend the farming village of Millbrook against raiding Jackalkin bandits and early undead scouts.',
        storyBriefing: 'Aldric the Lightbearer has sent word that raiding parties of feral jackalkin and shadow cultists have attacked the outer hamlets of Valemont. Establish your base camp, rally your Footmen, and erect an Altar of Kings to safeguard the realm.',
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
        name: 'Emberpeak & Blight',
        subtitle: 'Chapter Two: Corrupted Foothills',
        description: 'Expand your resource gathering, build a Blacksmith for forged steel upgrades, and eradicate the diseased outpost.',
        storyBriefing: 'Archmage Vessaran reports strange blight corrupting the earth near the Emberpeak foothills. We must secure our supply lines, forge advanced armor at the Blacksmith, and crush the plague spreaders before their rot spreads.',
        heroName: 'Archmage (Vessaran)',
        heroType: 28,
        mapSize: { cols: 90, rows: 90 },
        playerFaction: 'Humans',
        aiFaction: 'Undead',
        playerStart: { gold: 150, wood: 300, stone: 50, food: 250 },
        aiDifficulty: 'Medium',
        objectives: [
            { type: 'Gather', targetResource: 'gold', targetAmount: 800, description: 'Harvest 800 Gold for the war effort' },
            { type: 'DestroyEnemy', description: 'Obliterate the Blighted Crypts' }
        ],
        unlocks: ['human_ch3']
    },
    'human_ch3': {
        id: 'human_ch3',
        campaign: 'Humans',
        chapterNumber: 3,
        name: 'March of the Iron Concord',
        subtitle: 'Chapter Three: The Escort',
        description: 'Escort Lord Halric and his royal guard safely through the infested canyon while defending against wave assaults.',
        storyBriefing: 'The King must inspect the front lines of the northern garrisons. Undead slaughterhouses and siege wagons block the ravine pass. Protect the King at all costs—if he falls, the Iron Concord will crumble.',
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
        name: 'The Culling of Graywater',
        subtitle: 'Chapter Four: The Purge of Darkness',
        description: 'Storm the fortified Necropolis, defeat the Arch-Lich Malakor, and cleanse the grand city of Graywater.',
        storyBriefing: 'The city of Graywater is enveloped in permanent darkness. Malakor himself has taken command of the citadel, raining Frost Novas and summoning legions of Bone Dragons. Rally Paladins, Gryphons, and Knights for the decisive assault!',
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
        name: 'Trudging From The Ashes',
        subtitle: 'Chapter One: The Awakening',
        description: 'Lead the Death Knight Caelen, summon Ritualists, unearth corpses, and establish the Dread Necropolis.',
        storyBriefing: 'The Pale Sovereign whispers through the Rimefang blade. Valemont lies shattered in ashes. Guide the fallen Prince Caelen, sacrifice spirits to erect haunted gold mines, and raise an endless swarm of skeletons to devour human resistance.',
        heroName: 'Death Knight (Caelen)',
        heroType: 36,
        mapSize: { cols: 90, rows: 90 },
        playerFaction: 'Undead',
        aiFaction: 'Humans',
        playerStart: { gold: 250, wood: 200, stone: 100, food: 250 },
        aiDifficulty: 'Easy',
        objectives: [
            { type: 'DestroyEnemy', description: 'Annihilate the Human settlement and raise their corpses' }
        ],
        unlocks: ['undead_ch2']
    },
    'undead_ch2': {
        id: 'undead_ch2',
        campaign: 'Undead',
        chapterNumber: 2,
        name: 'Digging Up The Dead',
        subtitle: 'Chapter Two: The Urn of Malakor',
        description: 'Desecrate the High Elven resting grounds, shatter their ancient stone golem guardians, and claim the holy urn.',
        storyBriefing: 'To resurrect the great necromancer Malakor, we must reclaim his sacred remains from the guarded vaults of the Radiant Order. Slay the guardian golems, crush the paladin outposts, and carry the urn to safety.',
        heroName: 'Death Knight (Caelen)',
        heroType: 36,
        mapSize: { cols: 100, rows: 100 },
        playerFaction: 'Undead',
        aiFaction: 'Humans',
        playerStart: { gold: 350, wood: 400, stone: 200, food: 350 },
        aiDifficulty: 'Medium',
        objectives: [
            { type: 'DestroyEnemy', description: 'Destroy the Paladin sanctuary guarding the tomb' },
            { type: 'ClearCreeps', description: 'Bonus: Destroy the Rock Golem guardians in the cemetery', isOptional: true }
        ],
        unlocks: ['undead_ch3']
    },
    'undead_ch3': {
        id: 'undead_ch3',
        campaign: 'Undead',
        chapterNumber: 3,
        name: 'The Fall of Dawnspire',
        subtitle: 'Chapter Three: The Lumen Font Corrupted',
        description: 'Deploy Meat Wagons, Necromancers, and Bone Dragons to shatter the gates of Dawnspire and corrupt the Lumen Font.',
        storyBriefing: 'The High Elves have closed their enchanted gates and fortified their Sun Shrines. Malakor has returned as an immortal Lich! Rain Death and Decay upon the elven walls and subvert their holy font of power.',
        heroName: 'Lich (Malakor)',
        heroType: 37,
        mapSize: { cols: 130, rows: 130 },
        playerFaction: 'Undead',
        aiFaction: 'NightElves',
        playerStart: { gold: 600, wood: 600, stone: 400, food: 600 },
        aiDifficulty: 'Hard',
        objectives: [
            { type: 'DestroyEnemy', description: 'Shatter Dawnspire\'s defense and claim the Lumen Font' }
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
        name: 'Landfall on the Red Coast',
        subtitle: 'Chapter One: New Horizons',
        description: 'Establish the Great Hall on the savage shores of Redcrag, rally Laborers and Grunts, and defend against Thornhide camps.',
        storyBriefing: 'Guided by the spirits and the prophecy of the Seer, Warchief Korvath has led the Ashen Clans across the Great Sea to Sunscorch. Establish our new homeland in the red cliffs, harvest lumber, and fend off hostile beasts.',
        heroName: 'Farseer (Korvath)',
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
        name: 'The Cry of Bloodfury',
        subtitle: 'Chapter Two: Thornwood Lumber',
        description: 'Harvest timber in the ancient forest of Thornwood, build Demolishers and Wolf Riders, and fend off Verdant Warden ambushes.',
        storyBriefing: 'The Ashen Clans require vast amounts of wood to build our capital of Kraghold. The Bloodfury clan has pushed deep into the shadows of Thornwood forest, angering the mysterious forest wardens. Secure the lumber mills and hold the line!',
        heroName: 'Farseer (Korvath)',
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
        name: 'The Crimson Chalice',
        subtitle: 'Chapter Three: Chaos Unleashed',
        description: 'Drink from the cursed fountain of blood, unlock demonic Bloodlust, and conquer the demigod\'s sacred grove.',
        storyBriefing: 'Desperate to crush the relentless Verdant Wardens, Kragor Ashmaw and the Bloodfury clan have discovered a glowing fountain pulsing with chaos power. Drink from the chaos fountain to gain devastating battle frenzy and annihilate the forest protectors!',
        heroName: 'Blademaster (Kragor)',
        heroType: 34,
        mapSize: { cols: 130, rows: 130 },
        playerFaction: 'Orcs',
        aiFaction: 'NightElves',
        playerStart: { gold: 700, wood: 700, stone: 500, food: 700 },
        aiDifficulty: 'Hard',
        objectives: [
            { type: 'DestroyEnemy', description: 'Demolish the Ancient Tree of Life and grove protectors' }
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
        subtitle: 'Chapter One: The Wardens Rise',
        description: 'Summon Wisp spirits, entangle gold mines, and scout the sacred forest with Huntresses and Archers.',
        storyBriefing: 'Strangers from across the sea defile our sacred boughs! Theron Leafblade senses a deeper, darker doom approaching. Awaken the trees of Thornwood, establish your Root Network, and drive the invaders from our sacred borders.',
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
        name: 'Awakening of the Archdruid',
        subtitle: 'Chapter Two: The Deephollow',
        description: 'Venture into the ancient barrows, cleanse corrupted treants, rebuild the Altar of Elders, and recruit Dryads.',
        storyBriefing: 'The Nether Legion and their Undead minions march upon Sunscorch! We must venture into the Deephollow to sound the Horn of Sylvaris and awaken the Druids from their millennium of slumber.',
        heroName: 'Forest Avatar (Sylvaris)',
        heroType: 40,
        mapSize: { cols: 110, rows: 110 },
        playerFaction: 'NightElves',
        aiFaction: 'Undead',
        playerStart: { gold: 400, wood: 450, stone: 200, food: 400 },
        aiDifficulty: 'Medium',
        objectives: [
            { type: 'DestroyEnemy', description: 'Purge the Undead defilers from the Deephollow entrance' },
            { type: 'ClearCreeps', description: 'Bonus: Cleanse all corrupted creep camps in the woods', isOptional: true }
        ],
        unlocks: ['ne_ch3']
    },
    'ne_ch3': {
        id: 'ne_ch3',
        campaign: 'NightElves',
        chapterNumber: 3,
        name: 'The Battle of Mount Solis',
        subtitle: 'Chapter Three: Twilight of the Ancients',
        description: 'Defend the Elderglen Root against the ultimate wave onslaught of the Pale Dominion and Nether Legion.',
        storyBriefing: 'The final hour has arrived. Vorlach the Unmade and the combined legions of the Pale Dominion converge on the peak of Mount Solis to consume the Elderglen Root. Stand united, hold the peak for 10 minutes, and invoke the wrath of the ancients!',
        heroName: 'Forest Avatar (Sylvaris)',
        heroType: 40,
        mapSize: { cols: 140, rows: 140 },
        playerFaction: 'NightElves',
        aiFaction: 'Undead',
        playerStart: { gold: 800, wood: 800, stone: 500, food: 800 },
        aiDifficulty: 'Hard',
        objectives: [
            { type: 'Survive', targetTime: 600, description: 'Hold Mount Solis for 10:00 against the onslaught' },
            { type: 'DestroyEnemy', description: 'Optional: Counter-attack and destroy the Dreadwraith\'s staging citadel', isOptional: true }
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
        description: 'A balanced 1v1 battle on a championship map with creep camps, Goblin Merchant, and Neutral Hero Tavern.',
        storyBriefing: 'Test your tactical mastery on a symmetrical competitive map. Creep camps provide valuable gold and RPG items, while the central Tavern allows hiring Ironpaw Brewmasters or Shadow Rangers.',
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
        storyBriefing: 'Ancient primal titans have awakened at the map crossroads. Gear up your Hero with potions, rings, and tomes from the Goblin Merchant, level up to Rank 6 Ultimate, and slay the world bosses!',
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
        heroName: 'Archmage (Vessaran)',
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
        heroName: 'Grand Champion (Brewmaster)',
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
        heroName: 'Grand Elementalist (Archmage)',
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
        description: 'Breach the fortified bone ramparts, fight through the inner courtyard bastions, and vanquish Arch-Lich Malakor.',
        storyBriefing: 'The Pale Dominion has erected a colossal dread bastion deep within the Ashen Wastes. Guarded by a water moat, bone ramparts, guard towers, and unholy necromancers, Arch-Lich Malakor directs the undead legions from his frozen necropolis. Establish your forward siege base, manufacture catapults, storm the outer gate, and bring down the Arch-Lich!',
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
            { type: 'SlayBoss', targetUnitType: 37, description: 'Stage 3: Slay Arch-Lich Malakor & Vanquish the Dread Citadel' }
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
