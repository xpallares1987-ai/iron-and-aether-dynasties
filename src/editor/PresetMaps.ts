import { EditorTileType, type CustomMapData } from '../config/CustomScenarioTypes';

function createGrid(cols: number, rows: number, fill: number = EditorTileType.Grass): number[][] {
    const grid: number[][] = [];
    for (let x = 0; x < cols; x++) {
        grid[x] = [];
        for (let y = 0; y < rows; y++) {
            grid[x][y] = fill;
        }
    }
    return grid;
}

// 1. LOST TEMPLE (100x100 Melee Competitive)
export function createLostTemplePreset(): CustomMapData {
    const cols = 100;
    const rows = 100;
    const grid = createGrid(cols, rows, EditorTileType.Grass);

    // Carve dirt crossways & center plaza
    const midX = 50;
    const midY = 50;
    for (let x = 0; x < cols; x++) {
        for (let y = 0; y < rows; y++) {
            const distCenter = Math.hypot(x - midX, y - midY);
            if (distCenter < 14) {
                grid[x][y] = EditorTileType.Dirt;
            }
            if (Math.abs(x - y) < 4 || Math.abs((cols - 1 - x) - y) < 4) {
                grid[x][y] = EditorTileType.Dirt;
            }
            // Lake in center quadrants
            if ((Math.hypot(x - 25, y - 50) < 6) || (Math.hypot(x - 75, y - 50) < 6)) {
                grid[x][y] = EditorTileType.Water;
            }
            // Mountain cliffs on outer rim
            if (x < 3 || x >= cols - 3 || y < 3 || y >= rows - 3) {
                grid[x][y] = EditorTileType.Rock;
            }
        }
    }

    return {
        version: 1,
        id: 'preset_lost_temple',
        name: 'Sunken Shrine (1v1 Melee)',
        subtitle: 'Competitive Tournament Map',
        description: 'A classic 4-corner temple plateau with central gearling bazaar, neutral hero tavern, and contested natural expansions.',
        storyBriefing: 'The ancient titans left behind the Sunken Shrine, a nexus of primal power. Secure your natural gold expansions, clear the guardian creep camps, and control the central trade routes to overwhelm your rival commander.',
        author: 'Iron & Aether Studio',
        createdAt: 1718000000000,
        modifiedAt: 1718000000000,
        cols,
        rows,
        tileGrid: grid,
        playerFaction: 'Humans',
        aiFaction: 'Orcs',
        aiDifficulty: 'Medium',
        heroName: 'Paladin (Aldric)',
        heroType: 21,
        playerStart: { gold: 300, wood: 200, stone: 100, food: 300 },
        fowEnabled: true,
        playerBase: { x: 300, y: 300 },
        enemyBase: { x: 1700, y: 1700 },
        resourceNodes: [
            { x: 450, y: 250 },   // Player main gold
            { x: 350, y: 650 },   // Player natural expansion
            { x: 1550, y: 1750 }, // Enemy main gold
            { x: 1650, y: 1350 }, // Enemy natural expansion
            { x: 1000, y: 500 },  // Top gold mine
            { x: 1000, y: 1500 }  // Bottom gold mine
        ],
        treeNodes: [
            { x: 200, y: 450 },
            { x: 450, y: 150 },
            { x: 1800, y: 1550 },
            { x: 1550, y: 1850 },
            { x: 900, y: 1000 },
            { x: 1100, y: 1000 }
        ],
        stoneNodes: [
            { x: 550, y: 400 },
            { x: 1450, y: 1600 }
        ],
        camps: [
            { id: 1, tier: 1, x: 700, y: 400, name: 'North Expansion Kobolds' },
            { id: 2, tier: 1, x: 1300, y: 1600, name: 'South Expansion Kobolds' },
            { id: 3, tier: 2, x: 600, y: 1400, name: 'West Valley Trolls & Ogres' },
            { id: 4, tier: 2, x: 1400, y: 600, name: 'East Valley Trolls & Ogres' },
            { id: 5, tier: 3, x: 1000, y: 1180, name: 'Granite Golem Boss' }
        ],
        shops: [
            { type: 'merchant', x: 940, y: 940 },
            { type: 'tavern', x: 1060, y: 940 }
        ],
        placedUnits: [],
        placedBuildings: [],
        objectives: [
            { type: 'DestroyEnemy', description: 'Destroy the enemy headquarters and wipe out their forces' },
            { type: 'ClearCreeps', description: 'Clear all neutral creep camps across the Sunken Shrine', isOptional: true }
        ]
    };
}

// 2. FROSTMOURNE CAVERNS (90x90 Northrend Glacial Dungeon)
export function createFrostmourneCavernsPreset(): CustomMapData {
    const cols = 90;
    const rows = 90;
    const grid = createGrid(cols, rows, EditorTileType.Snow);

    // Mountain rock walls and blighted core
    for (let x = 0; x < cols; x++) {
        for (let y = 0; y < rows; y++) {
            // Ice river
            if (Math.abs(y - 45 + Math.sin(x * 0.15) * 8) < 4) {
                grid[x][y] = EditorTileType.Water;
            }
            // Blighted central tomb
            if (Math.hypot(x - 45, y - 45) < 16) {
                grid[x][y] = EditorTileType.Blight;
            }
            // Rocky ridges
            if ((x > 15 && x < 22 && (y < 35 || y > 55)) || (x > 68 && x < 75 && (y < 35 || y > 55))) {
                grid[x][y] = EditorTileType.Rock;
            }
        }
    }

    return {
        version: 1,
        id: 'preset_frostmourne_caverns',
        name: 'Gravefrost Caverns',
        subtitle: 'Act II: Glacial Boss Hunt',
        description: 'Deep in the icy peaks of Frostmarch lies the cursed dais of the Runeblade. Slay the guardian Nether Wyrm.',
        storyBriefing: 'A cold siphon hums at the heart of the glacial caverns, drinking the Aether from the ice. The Pale Dominion has fortified the icy passes with bone spires and abominations. Break through the frozen gorge and slay the colossal guardian!',
        author: 'Frostmarch Expeditions',
        createdAt: 1718000000000,
        modifiedAt: 1718000000000,
        cols,
        rows,
        tileGrid: grid,
        playerFaction: 'Humans',
        aiFaction: 'Undead',
        aiDifficulty: 'Hard',
        heroName: 'Paladin (Aldric)',
        heroType: 21,
        playerStart: { gold: 500, wood: 400, stone: 200, food: 400 },
        fowEnabled: true,
        startDarkness: true,
        playerBase: { x: 250, y: 250 },
        enemyBase: { x: 1550, y: 1550 },
        resourceNodes: [
            { x: 350, y: 200 },
            { x: 1450, y: 1600 },
            { x: 900, y: 900 }
        ],
        treeNodes: [
            { x: 150, y: 350 },
            { x: 1650, y: 1450 }
        ],
        stoneNodes: [
            { x: 450, y: 350 },
            { x: 1350, y: 1450 }
        ],
        camps: [
            { id: 1, tier: 2, x: 500, y: 900, name: 'Glacial Troll Outpost' },
            { id: 2, tier: 2, x: 1300, y: 900, name: 'Frost Ogre Den' },
            { id: 3, tier: 3, x: 900, y: 900, name: 'Nether Dragon Boss Guardian' }
        ],
        shops: [
            { type: 'merchant', x: 800, y: 700 },
            { type: 'tavern', x: 1000, y: 700 }
        ],
        placedUnits: [],
        placedBuildings: [],
        objectives: [
            { type: 'SlayBoss', description: 'Defeat the Granite Golem & Nether Guardian at the runeblade altar' },
            { type: 'DestroyEnemy', description: 'Purge the Pale Dominion necropolis encampment' }
        ]
    };
}

// 3. ASHENVALE ANCIENT GROVE (100x100 Forest Resource Race)
export function createAshenvaleGrovePreset(): CustomMapData {
    const cols = 100;
    const rows = 100;
    const grid = createGrid(cols, rows, EditorTileType.Grass);

    // Forest pathways
    for (let x = 0; x < cols; x++) {
        for (let y = 0; y < rows; y++) {
            if ((x + y) % 35 < 4 || (Math.abs(x - y) % 40 < 3)) {
                grid[x][y] = EditorTileType.Dirt;
            }
            if (x > 40 && x < 60 && y > 40 && y < 60 && (x + y) % 2 === 0) {
                grid[x][y] = EditorTileType.Dirt;
            }
        }
    }

    return {
        version: 1,
        id: 'preset_ashenvale_grove',
        name: 'Thornwood Ancient Grove',
        subtitle: 'Act III: Timber Harvest & Forest Defense',
        description: 'Gather 1,200 lumber from the sacred forests of Thornwood while repelling Verdant Wardens and wild beasts.',
        storyBriefing: 'The Ashen Clans require vast lumber supplies to build the Great Stronghold of Kraghold. The Verdant Wardens strike from the shadow of the ancient trees. Protect your Laborers, harvest the dense timber, and establish forward lumber mills.',
        author: 'Ashen Logging Co.',
        createdAt: 1718000000000,
        modifiedAt: 1718000000000,
        cols,
        rows,
        tileGrid: grid,
        playerFaction: 'Orcs',
        aiFaction: 'NightElves',
        aiDifficulty: 'Medium',
        heroName: 'Stormseer (Korvath)',
        heroType: 34,
        playerStart: { gold: 350, wood: 100, stone: 50, food: 300 },
        fowEnabled: true,
        playerBase: { x: 300, y: 300 },
        enemyBase: { x: 1700, y: 1700 },
        resourceNodes: [
            { x: 450, y: 200 },
            { x: 1550, y: 1800 }
        ],
        treeNodes: [
            { x: 350, y: 400 },
            { x: 500, y: 350 },
            { x: 700, y: 500 },
            { x: 900, y: 900 },
            { x: 1100, y: 1100 },
            { x: 1300, y: 1500 },
            { x: 1500, y: 1350 }
        ],
        stoneNodes: [
            { x: 300, y: 550 },
            { x: 1700, y: 1450 }
        ],
        camps: [
            { id: 1, tier: 1, x: 750, y: 400, name: 'Forest Jackalkin Bandits' },
            { id: 2, tier: 2, x: 1000, y: 1000, name: 'Ancient Ursine Den' },
            { id: 3, tier: 2, x: 1250, y: 1600, name: 'Corrupted Treants' }
        ],
        shops: [
            { type: 'merchant', x: 880, y: 1050 },
            { type: 'tavern', x: 1120, y: 950 }
        ],
        placedUnits: [],
        placedBuildings: [],
        objectives: [
            { type: 'Gather', targetResource: 'wood', targetAmount: 1200, description: 'Harvest 1,200 Wood from Thornwood forests' },
            { type: 'DestroyEnemy', description: 'Raze the Verdant Wardens Moon Grove' }
        ]
    };
}

// 4. THE GATES OF STRATHOLME (110x110 Siege Warfare)
export function createGatesOfStratholmePreset(): CustomMapData {
    const cols = 110;
    const rows = 110;
    const grid = createGrid(cols, rows, EditorTileType.Grass);

    // Blighted citadel on top-right, human alliance camp bottom-left
    for (let x = 0; x < cols; x++) {
        for (let y = 0; y < rows; y++) {
            if (x + y > 110) {
                grid[x][y] = EditorTileType.Blight;
            }
            // River moat in middle
            if (Math.abs(x + y - 110) < 5) {
                grid[x][y] = EditorTileType.Water;
            }
            // Dual bridges across the moat
            if (Math.abs(x - 35) < 3 && Math.abs(x + y - 110) < 8) {
                grid[x][y] = EditorTileType.Dirt; // West Bridge
            }
            if (Math.abs(x - 75) < 3 && Math.abs(x + y - 110) < 8) {
                grid[x][y] = EditorTileType.Dirt; // East Bridge
            }
        }
    }

    return {
        version: 1,
        id: 'preset_gates_of_stratholme',
        name: 'The Gates of Saltmere',
        subtitle: 'Act I: Grand Citadel Siege',
        description: 'Mass heavy catapults and battering rams to breach the fortified river bridges and storm the city gates.',
        storyBriefing: 'Morvane has raised massive bone spires and fortified gates guarding Saltmere across the river moat. Build Siege Workshops, deploy Battering Rams and Mortar Catapults to shatter the gates, and cleanse the citadel!',
        author: 'Iron Concord High Command',
        createdAt: 1718000000000,
        modifiedAt: 1718000000000,
        cols,
        rows,
        tileGrid: grid,
        playerFaction: 'Humans',
        aiFaction: 'Undead',
        aiDifficulty: 'Hard',
        heroName: 'King (Lord Halric)',
        heroType: 15,
        playerStart: { gold: 600, wood: 600, stone: 300, food: 600 },
        fowEnabled: true,
        playerBase: { x: 300, y: 300 },
        enemyBase: { x: 1900, y: 1900 },
        resourceNodes: [
            { x: 450, y: 200 },
            { x: 200, y: 450 },
            { x: 1750, y: 2000 },
            { x: 2000, y: 1750 }
        ],
        treeNodes: [
            { x: 300, y: 550 },
            { x: 550, y: 300 },
            { x: 1650, y: 1850 }
        ],
        stoneNodes: [
            { x: 400, y: 400 },
            { x: 1800, y: 1800 }
        ],
        camps: [
            { id: 1, tier: 2, x: 700, y: 1500, name: 'River Troll Warband' },
            { id: 2, tier: 2, x: 1500, y: 700, name: 'Blight Ogre Outpost' },
            { id: 3, tier: 3, x: 1100, y: 1100, name: 'Bridge Gatekeeper Boss' }
        ],
        shops: [
            { type: 'merchant', x: 500, y: 1000 },
            { type: 'tavern', x: 1000, y: 500 }
        ],
        placedUnits: [],
        placedBuildings: [],
        objectives: [
            { type: 'DestroyEnemy', description: 'Destroy the Saltmere Dread Necropolis' },
            { type: 'ClearCreeps', description: 'Secure both river crossing bridges', isOptional: true }
        ]
    };
}

// 5. GLADIATOR COLOSSEUM (80x80 Hero Arena Skirmish)
export function createGladiatorColosseumPreset(): CustomMapData {
    const cols = 80;
    const rows = 80;
    const grid = createGrid(cols, rows, EditorTileType.Sand);

    const midX = 40;
    const midY = 40;
    for (let x = 0; x < cols; x++) {
        for (let y = 0; y < rows; y++) {
            const distCenter = Math.hypot(x - midX, y - midY);
            // Outer colosseum rock walls
            if (distCenter > 34) {
                grid[x][y] = EditorTileType.Rock;
            } else if (distCenter < 12) {
                grid[x][y] = EditorTileType.Dirt; // Center fighting pit
            }
        }
    }

    return {
        version: 1,
        id: 'preset_gladiator_colosseum',
        name: 'Gladiator Colosseum (Arena)',
        subtitle: 'Hero Battle Royale',
        description: 'A circular gladiatorial pit where commanders battle for supremacy with high starting gold and neutral tavern mercenaries.',
        storyBriefing: 'Welcome to the Bloodsport Arena of Rustspire! Slay enemy gladiators, purchase powerful artifacts from the Gearling Merchant, and hire legendary neutral tavern champions.',
        author: 'Rustspire Arena Master',
        createdAt: 1718000000000,
        modifiedAt: 1718000000000,
        cols,
        rows,
        tileGrid: grid,
        playerFaction: 'Humans',
        aiFaction: 'Orcs',
        aiDifficulty: 'Hard',
        heroName: 'Caskwarden (Bramwell)',
        heroType: 53,
        playerStart: { gold: 800, wood: 400, stone: 200, food: 800 },
        fowEnabled: false,
        playerBase: { x: 350, y: 800 },
        enemyBase: { x: 1250, y: 800 },
        resourceNodes: [
            { x: 250, y: 800 },
            { x: 1350, y: 800 },
            { x: 800, y: 350 },
            { x: 800, y: 1250 }
        ],
        treeNodes: [
            { x: 450, y: 600 },
            { x: 1150, y: 1000 }
        ],
        stoneNodes: [
            { x: 450, y: 1000 },
            { x: 1150, y: 600 }
        ],
        camps: [
            { id: 1, tier: 2, x: 800, y: 550, name: 'Arena Beast Pack' },
            { id: 2, tier: 2, x: 800, y: 1050, name: 'Gladiator Ogres' },
            { id: 3, tier: 3, x: 800, y: 800, name: 'Colosseum Grand Champion' }
        ],
        shops: [
            { type: 'merchant', x: 720, y: 800 },
            { type: 'tavern', x: 880, y: 800 }
        ],
        placedUnits: [],
        placedBuildings: [],
        objectives: [
            { type: 'DestroyEnemy', description: 'Eliminate the rival gladiator base' },
            { type: 'SlayBoss', description: 'Slay the Colosseum Grand Champion in the center ring', isOptional: true }
        ]
    };
}

export const PRESET_MAPS: CustomMapData[] = [
    createLostTemplePreset(),
    createFrostmourneCavernsPreset(),
    createAshenvaleGrovePreset(),
    createGatesOfStratholmePreset(),
    createGladiatorColosseumPreset()
];
