import { FACTION_IDENTITIES } from '../combat/FactionAsymmetry';
import { FACTION_DOCTRINES, type DoctrineOptionDef } from '../app/DoctrineModalController';
import { ITEM_DATABASE, RECIPES, type ItemDef } from '../items/ItemDatabase';
import { ALL_BOONS, type BoonDefinition } from '../relics/BoonManager';
import { Scenarios, type ScenarioConfig } from '../config/Scenarios';
import { UNIT_COLORS, UNIT_PORTRAITS } from '../ui/UIConstants';
import type { CodexBookmarkKind, CodexBookmarkRecord } from './CodexProgressStore';

export type CodexTabId = 'factions' | 'units' | 'artifacts' | 'bookmarks';
export type FactionSubTabId = 'chronicles' | 'doctrine' | 'champions';
export type UnitSubTabId = 'stats' | 'tactics' | 'lore';
export type ArtifactSubTabId = 'legendary' | 'boons' | 'all';
export type CodexFactionId = 'Humans' | 'Undead' | 'Orcs' | 'NightElves';
export type CodexUnitRole =
    | 'Infantry'
    | 'Ranged'
    | 'Cavalry & Air'
    | 'Siege & Naval'
    | 'Hero'
    | 'Mythic & Boss';
export type CodexArtifactCategory =
    | 'Boss Relic'
    | 'Forged Artifact'
    | 'Synthesized'
    | 'Relic Boon';

export interface CodexEraMilestone {
    era: string;
    title: string;
    summary: string;
}

export interface CodexChampionSummary {
    name: string;
    title: string;
    unitTypeId: number;
    bio: string;
}

export interface CodexFactionEntry {
    id: CodexFactionId;
    title: string;
    epithet: string;
    accentColor: string;
    emblemIcon: string;
    bannerPortrait: string;
    capital: string;
    foundingEra: string;
    resourceDoctrine: string;
    overview: string;
    chronicleEras: CodexEraMilestone[];
    asymmetryHeadline: string;
    asymmetryMechanics: Array<{ name: string; effect: string }>;
    doctrines: DoctrineOptionDef[];
    notableChampions: CodexChampionSummary[];
    campaignActLabel: string;
    campaignScenarioIds: string[];
}

export interface CodexUnitStats {
    hp: number;
    damage: number;
    armor: number;
    range: number;
    speed: number;
    costGold: number;
}

export interface CodexUnitEntry {
    id: string;
    unitTypeId: number;
    name: string;
    faction: CodexFactionId | 'Neutral';
    role: CodexUnitRole;
    tier: 'Core' | 'Specialist' | 'Elite' | 'Hero' | 'World Boss';
    portrait: string;
    accentColor: string;
    stats: CodexUnitStats;
    summary: string;
    lore: string;
    tacticalNote: string;
    strongAgainst: string[];
    weakAgainst: string[];
    abilities: string[];
}

export interface CodexArtifactEntry {
    id: string;
    name: string;
    category: CodexArtifactCategory;
    rarity: 'Common' | 'Rare' | 'Epic' | 'Legendary' | 'Mythic';
    icon: string;
    accentColor: string;
    sourceLabel: string;
    discoveryHint: string;
    campaignUnlockScenarioId?: string;
    gameplayEffect: string;
    statBonuses: string[];
    recipeComponents?: string[];
    lore: string;
}

export interface CodexUnitFilter {
    faction: CodexFactionId | 'Neutral' | 'All';
    role: CodexUnitRole | 'All';
    query: string;
}

export interface CodexArtifactFilter {
    category: CodexArtifactCategory | 'All';
    status: 'All' | 'Discovered' | 'Undiscovered';
    query: string;
}

export interface CodexCompletionStats {
    discoveredArtifacts: number;
    totalArtifacts: number;
    completedChapters: number;
    totalChapters: number;
    totalUnits: number;
    totalFactions: number;
}

export const CODEX_FACTION_LABELS: Record<CodexFactionId | 'Neutral', string> = {
    Humans: 'Iron Concord',
    Undead: 'Pale Dominion',
    Orcs: 'Ashen Clans',
    NightElves: 'Verdant Wardens',
    Neutral: 'Neutral & World Bosses',
};

export const CODEX_UNIT_ROLES: readonly CodexUnitRole[] = [
    'Infantry',
    'Ranged',
    'Cavalry & Air',
    'Siege & Naval',
    'Hero',
    'Mythic & Boss',
];

export const CODEX_ARTIFACT_CATEGORIES: readonly CodexArtifactCategory[] = [
    'Boss Relic',
    'Forged Artifact',
    'Synthesized',
    'Relic Boon',
];

function portraitFor(unitTypeId: number, fallback = '/assets/fighter.webp'): string {
    return UNIT_PORTRAITS[unitTypeId] || fallback;
}

function colorFor(unitTypeId: number, fallback = '#d4a84b'): string {
    return UNIT_COLORS[unitTypeId] || fallback;
}

// ==========================================
// 1. FACTION HISTORIES
// ==========================================

export const CODEX_FACTIONS: readonly CodexFactionEntry[] = [
    {
        id: 'Humans',
        title: 'Iron Concord',
        epithet: 'The Four Crowns of Valemont',
        accentColor: '#60a5fa',
        emblemIcon: 'shield',
        bannerPortrait: '/assets/castle.webp',
        capital: 'Valemont Citadel',
        foundingEra: 'First Age of the Concord (412 Years Ago)',
        resourceDoctrine: 'Fortified Strongholds, Masonry Walls & Call-to-Arms Levy',
        overview:
            'Forged when four rival highland kingdoms bound their crowns around the Concord Engine, the Iron Concord sustained centuries of prosperity through disciplined masonry, radiant paladin orders, and arcane engineering. Now that the Engine falters in the Dimming, the Concord marches to hold its frontier cities against rebellion and encroaching dread.',
        chronicleEras: [
            {
                era: 'Year 0 · The Signing',
                title: 'Pact of the Four Crowns',
                summary:
                    'Human sovereigns, the Hierarch Morvane, and the elven speakers sealed the Concord Engine atop Stormforge Plateau, channeling deep leyline Aether to light cities and temper royal steel.',
            },
            {
                era: 'Year 214 · Age of Bastions',
                title: 'The Stone Wall Charter',
                summary:
                    'Master architects ringed Valemont and the Ironwake coast with interlocking star-forts, granary logistics, and royal shipyards capable of projecting armored armadas across the High Seas.',
            },
            {
                era: 'Year 412 · The Dimming',
                title: 'The Frontier Fractures',
                summary:
                    'As the Engine dims, border garrisons fall silent. Aldric the Lightbearer, Aethermage Vessaran, and Lord Halric rally the militia to defend Valemont while investigating the pale fog rolling down from the ridge.',
            },
        ],
        asymmetryHeadline: FACTION_IDENTITIES.Humans.summary,
        asymmetryMechanics: [
            {
                name: 'Call to Arms',
                effect: 'Peasant workers can instantly take up arms as armored Militia to repel sudden raids.',
            },
            {
                name: 'Master Masonry',
                effect: 'Structures gain +18% durability and fortify chokepoints with stone walls, guard towers, and boiling oil.',
            },
            {
                name: 'Radiant Engineering',
                effect: 'Combined-arms armies pair heavy plate frontlines with clerics, cannons, airships, and arcane siege craft.',
            },
        ],
        doctrines: FACTION_DOCTRINES.Humans,
        notableChampions: [
            {
                name: 'Aldric the Lightbearer',
                title: 'Paladin of the Radiant Order',
                unitTypeId: 21,
                bio: 'Marshal of the border roads who discovered the first blighted camps along the Valemont march and vowed to cleanse the pale mist.',
            },
            {
                name: 'Aethermage Vessaran',
                title: 'High Arcanist of the Engine',
                unitTypeId: 28,
                bio: 'Keeper of the Leyline Ledgers who uncovered the true rate of the Dimming and led the sky-borne strike of Operation Skyfall.',
            },
            {
                name: 'Lord Halric',
                title: 'Sovereign Warden of Valemont',
                unitTypeId: 15,
                bio: 'Field commander of the royal levy who broke the Ironclad siege and anchored the Crown line through four winters of war.',
            },
        ],
        campaignActLabel: 'Act I · Fall of the Concord & Act V · High Seas',
        campaignScenarioIds: [
            'human_ch1',
            'human_ch2',
            'human_ch3',
            'human_ch4',
            'highseas_ch1',
            'highseas_ch2',
            'highseas_ch3',
            'highseas_ch4',
        ],
    },
    {
        id: 'Undead',
        title: 'Pale Dominion',
        epithet: 'The Undying Signatories',
        accentColor: '#c084fc',
        emblemIcon: 'skull',
        bannerPortrait: '/assets/necromancer.webp',
        capital: 'The Ebon Sepulchre',
        foundingEra: 'The Betrayal of the Fourth Seal',
        resourceDoctrine: 'Spreading Blighted Soil, Soul Summoning & Corpse Harvest',
        overview:
            'Once an honored signatory to the Concord, Hierarch Morvane was cast into the Ossuary vaults when the living crowns feared his mastery over soul-bound Aether. Four centuries later, his legions rise across spreading Blight, reclaiming the Concord Seal and marching to seize the Font of Aurelia.',
        chronicleEras: [
            {
                era: 'Year 18 · The Fourth Seal',
                title: 'Morvane Bound in Ice',
                summary:
                    'Fearing the Hierarch\'s deathless rites, the Radiant Order locked Morvane\'s signatory seal inside a golem-guarded vault and sealed his tomb beneath the northern wastes.',
            },
            {
                era: 'Year 409 · The Awakening',
                title: 'Caelen Opens the Ossuary',
                summary:
                    'Grave Knight Caelen answered the whisper of the Dimming, shattering the iron wardens of the crypt and spreading the first tendrils of Blight across the border valleys.',
            },
            {
                era: 'Year 413 · The Cold March',
                title: 'Claiming the Font of Aurelia',
                summary:
                    'With the Concord Seal restored to his hand, Rimecaller Morvane leads Bone Dragons, Carrion Carts, and dread fleets to bind the last pure Aether spring to eternal night.',
            },
        ],
        asymmetryHeadline: FACTION_IDENTITIES.Undead.summary,
        asymmetryMechanics: [
            {
                name: 'Spreading Blight',
                effect: 'Dominion citadels corrupt nearby earth, granting allied undead continuous regeneration while fighting on home soil.',
            },
            {
                name: 'Self-Summoning Rites',
                effect: 'Acolytes conjure skeletal structures from the void, leaving them free to harvest while ziggurats materialize.',
            },
            {
                name: 'Necromantic Attrition',
                effect: 'Fallen enemies fuel Skeleton levies and Plague clouds, turning every prolonged battle in the Dominion\'s favor.',
            },
        ],
        doctrines: FACTION_DOCTRINES.Undead,
        notableChampions: [
            {
                name: 'Hierarch Morvane',
                title: 'Rimecaller of the Fourth Seal',
                unitTypeId: 37,
                bio: 'Original architect of the Concord\'s soul-conduits; his frost rituals freeze entire battalions in crystalline silence.',
            },
            {
                name: 'Caelen of the Ossuary',
                title: 'First Grave Knight',
                unitTypeId: 36,
                bio: 'Former Concord lancer who shattered the Radiant Order\'s vault and carried the Signatory\'s Seal back to his master.',
            },
        ],
        campaignActLabel: 'Act II · Path of the Damned',
        campaignScenarioIds: ['undead_ch1', 'undead_ch2', 'undead_ch3', 'siege_citadel'],
    },
    {
        id: 'Orcs',
        title: 'Ashen Clans',
        epithet: 'Warbands of the Redcrag Ash',
        accentColor: '#f97316',
        emblemIcon: 'flame',
        bannerPortrait: '/portraits/farseer.webp',
        capital: 'Redcrag Great Hall',
        foundingEra: 'The Exile Beyond the Bloodgorge',
        resourceDoctrine: 'Spiked Fortifications, Raid Pillage & Bloodlust Fury',
        overview:
            'Shut out of the Concord four centuries ago and driven into the volcanic badlands of Redcrag, the Ashen Clans forged a fierce society of storm-shamans, steam-foundry engineers, and tireless raiders. Now Warchief Korvath sounds the war drums to claim the Aether caches the crowns long denied them.',
        chronicleEras: [
            {
                era: 'Year 12 · The Exclusion',
                title: 'Exile to Redcrag',
                summary:
                    'When the Concord divided the realm\'s leylines, the nomadic clans were pushed beyond the Bloodgorge, surviving on sulfur vents, volcanic iron, and iron-willed unity.',
            },
            {
                era: 'Year 380 · Iron & Thunder',
                title: 'Rise of the Steam Foundries',
                summary:
                    'Clan smiths mated crude volcanic boilers with jagged armor plating, birthing spiked war-forts, Orc Juggernauts, and heavy siege demolishers.',
            },
            {
                era: 'Year 413 · Drums in the Ash',
                title: 'March Along the Leyline Road',
                summary:
                    'Guided by stolen leyline charts, Stormseer Korvath and Ashblade Kragor storm the Thornwood waystones to crack open the Concord\'s sealed Aether cache.',
            },
        ],
        asymmetryHeadline: FACTION_IDENTITIES.Orcs.summary,
        asymmetryMechanics: [
            {
                name: 'Pillage Economy',
                effect: 'Raiding enemy structures yields direct Gold and Wood plunder, rewarding aggressive tempo and forward pressure.',
            },
            {
                name: 'Spiked Barricades',
                effect: 'Clans reinforce their halls and towers with jagged iron spikes that reflect damage back onto melee attackers.',
            },
            {
                name: 'Bloodlust Surge',
                effect: 'War drums and shamanic totems push frontline warriors into ferocious attack-speed frenzies.',
            },
        ],
        doctrines: FACTION_DOCTRINES.Orcs,
        notableChampions: [
            {
                name: 'Warchief Korvath',
                title: 'Stormseer of Redcrag',
                unitTypeId: 34,
                bio: 'Uniter of the scattered ash tribes who commands chain lightning and spirit wolves to shatter fortified lines.',
            },
            {
                name: 'Kragor Ashmaw',
                title: 'Vanguard of the Sealed Cache',
                unitTypeId: 133,
                bio: 'Unstoppable siege champion whose ironclad juggernauts cracked the Warden perimeter around the hidden Aether vault.',
            },
        ],
        campaignActLabel: 'Act III · Invasion of Sunscorch',
        campaignScenarioIds: ['orc_ch1', 'orc_ch2', 'orc_ch3'],
    },
    {
        id: 'NightElves',
        title: 'Verdant Wardens',
        epithet: 'Keepers of the Living Canopy',
        accentColor: '#34d399',
        emblemIcon: 'trees',
        bannerPortrait: '/assets/tree.webp',
        capital: 'Evergrove Crown',
        foundingEra: 'Before the First Crown',
        resourceDoctrine: 'Living Root Network, Moonwell Grace & Nocturnal Ambush',
        overview:
            'Eldest guardians of the Thornwood and the Deephollow barrows, the Verdant Wardens warned for centuries that the Concord Engine drank too deep from the world\'s roots. Now, with ancient groves withering and rival armies marching beneath their boughs, Sylvaris and the Mooncourt awaken the forest itself to silence the Engine.',
        chronicleEras: [
            {
                era: 'Before Year 0 · The Deep Roots',
                title: 'Covenant of the Evergrove',
                summary:
                    'Before stone castles rose in the valleys, Warden druids wove a living root network beneath the Thornwood, harvesting timber in harmony through Wisp spirits without felling a single trunk.',
            },
            {
                era: 'Year 411 · The Grey Blight',
                title: 'The Deephollow Withers',
                summary:
                    'Hidden Dominion siphons began draining the ancient barrows, turning millennia-old treants to ash-grey slumber and forcing the Wardens to take up the warbow.',
            },
            {
                era: 'Year 414 · Eternity\'s End',
                title: 'The Stormforge Stand',
                summary:
                    'Leading Moonstalkers, Twinmaws, and living Ancients, Forest Avatar Sylvaris held the Stormforge Plateau against the Pale Dominion so the druidic circle could silence the Concord Engine.',
            },
        ],
        asymmetryHeadline: FACTION_IDENTITIES.NightElves.summary,
        asymmetryMechanics: [
            {
                name: 'Shadowmeld Ambush',
                effect: 'Warden rangers and huntresses meld into twilight shadows under nightfall, striking first from concealed flanks.',
            },
            {
                name: 'Living Root Network',
                effect: 'Ancient groves entangle gold mines directly and can uproot to reposition across shifting battlefronts.',
            },
            {
                name: 'Moonwell Restoration',
                effect: 'Lunar wells replenish health and Aether between skirmishes, enabling relentless hit-and-run warfare.',
            },
        ],
        doctrines: FACTION_DOCTRINES.NightElves,
        notableChampions: [
            {
                name: 'Sylvaris of the Bough',
                title: 'Forest Avatar of Evergrove',
                unitTypeId: 40,
                bio: 'Ancient spirit-bound guardian who roused the sleeping roots of Deephollow and anchored the final defense of Stormforge Plateau.',
            },
            {
                name: 'Theron Leafblade',
                title: 'Captain of the Moonstalkers',
                unitTypeId: 41,
                bio: 'Master scout of the Thornwood canopy whose nocturnal ambushes halted the Ashen advance along the Leyline Road.',
            },
        ],
        campaignActLabel: 'Act IV · Eternity\'s End',
        campaignScenarioIds: ['ne_ch1', 'ne_ch2', 'ne_ch3'],
    },
];

// ==========================================
// 2. UNIT ENCYCLOPEDIA
// ==========================================

export const CODEX_UNITS: readonly CodexUnitEntry[] = [
    // --- HUMANS (IRON CONCORD) ---
    {
        id: 'fighter',
        unitTypeId: 0,
        name: 'Iron Concord Footman',
        faction: 'Humans',
        role: 'Infantry',
        tier: 'Core',
        portrait: portraitFor(0),
        accentColor: colorFor(0),
        stats: { hp: 140, damage: 14, armor: 3, range: 32, speed: 68, costGold: 75 },
        summary: 'Disciplined shield-wall infantry trained at every Concord Barracks.',
        lore: 'Drilled under the Valemont Charter, Footmen lock kite shields into overlapping iron phalanxes that turn aside both arrow volleys and wild charges.',
        tacticalNote: 'Anchor your frontline ahead of Archers and Mages; pair with Healers to outlast early skirmishes.',
        strongAgainst: ['Archers', 'Skeletons', 'Light Raiders'],
        weakAgainst: ['Cavalry', 'Mages', 'Heavy Siege'],
        abilities: ['Defend Stance', 'Shield Wall Veterancy'],
    },
    {
        id: 'archer',
        unitTypeId: 2,
        name: 'Concord Longbowman',
        faction: 'Humans',
        role: 'Ranged',
        tier: 'Core',
        portrait: portraitFor(2),
        accentColor: colorFor(2),
        stats: { hp: 85, damage: 16, armor: 1, range: 175, speed: 72, costGold: 85 },
        summary: 'Versatile ranged marksmen able to garrison Watchtowers and repel air raids.',
        lore: 'Yew bows seasoned in Valemont\'s highland mist allow Concord levies to loose synchronized volleys over stone battlements.',
        tacticalNote: 'Garrison inside Guard Towers or position on elevated hills for bonus range and high-ground damage.',
        strongAgainst: ['Air Units', 'Light Infantry', 'Casters'],
        weakAgainst: ['Cavalry', 'Catapults', 'Heavy Armor'],
        abilities: ['Tower Garrison', 'Anti-Air Volley'],
    },
    {
        id: 'pikeman',
        unitTypeId: 12,
        name: 'Halberd Pikeman',
        faction: 'Humans',
        role: 'Infantry',
        tier: 'Specialist',
        portrait: portraitFor(12),
        accentColor: colorFor(12),
        stats: { hp: 135, damage: 18, armor: 2, range: 48, speed: 66, costGold: 95 },
        summary: 'Polearm specialists built to break heavy cavalry charges and monstrous beasts.',
        lore: 'Forged with Aether-hardened hooks, the Concord halberd drags armored riders from the saddle before their lances can connect.',
        tacticalNote: 'Keep Pikemen on your flanks to intercept enemy Cavalry, Moonstalkers, and charging Juggernauts.',
        strongAgainst: ['Cavalry', 'Beasts', 'Heavy Mounted'],
        weakAgainst: ['Archers', 'Siege Splash', 'Spellcasters'],
        abilities: ['Anti-Cavalry Reach', 'Brace Formation'],
    },
    {
        id: 'cavalry',
        unitTypeId: 8,
        name: 'Royal Lancer',
        faction: 'Humans',
        role: 'Cavalry & Air',
        tier: 'Specialist',
        portrait: portraitFor(8),
        accentColor: colorFor(8),
        stats: { hp: 230, damage: 24, armor: 4, range: 36, speed: 105, costGold: 165 },
        summary: 'Armored shock cavalry that shatters ranged backlines and siege crews.',
        lore: 'Bred on the clover plains below Valemont, Lancer chargers wear lamellar barding stamped with the Four Crowns.',
        tacticalNote: 'Flank around enemy infantry to crush Archers, Necromancers, and undefended Catapults.',
        strongAgainst: ['Archers', 'Siege Engines', 'Casters'],
        weakAgainst: ['Pikemen', 'Fortified Walls', 'Air Gunships'],
        abilities: ['Shock Charge', 'High Mobility'],
    },
    {
        id: 'healer',
        unitTypeId: 6,
        name: 'Radiant Cleric',
        faction: 'Humans',
        role: 'Ranged',
        tier: 'Specialist',
        portrait: portraitFor(6),
        accentColor: colorFor(6),
        stats: { hp: 95, damage: 8, armor: 1, range: 150, speed: 66, costGold: 120 },
        summary: 'Support priest who mends wounded allies during sustained engagements.',
        lore: 'Trained in the sunlit cloisters of the Radiant Order, Clerics weave stabilized Aether into restorative hymns.',
        tacticalNote: 'Mix 2–4 Clerics behind Footmen and Knights to multiply effective army health during prolonged pushes.',
        strongAgainst: ['Attrition Warfare', 'Plague Damage'],
        weakAgainst: ['Assassins', 'Focus Fire', 'Siege Splash'],
        abilities: ['Auto-Heal', 'Cleanse Blight'],
    },
    {
        id: 'mage',
        unitTypeId: 28,
        name: 'Aethermage',
        faction: 'Humans',
        role: 'Hero',
        tier: 'Hero',
        portrait: portraitFor(28),
        accentColor: colorFor(28),
        stats: { hp: 460, damage: 34, armor: 3, range: 195, speed: 78, costGold: 320 },
        summary: 'Arcane hero channeling elemental blasts, leyline storms, and mana restoration.',
        lore: 'Scholars of Vessaran\'s tower read the currents of the Concord Engine itself, turning raw Aether into searing barrages.',
        tacticalNote: 'Protect behind frontline tanks and level up Aether Storm to melt clustered enemy formations.',
        strongAgainst: ['Clustered Infantry', 'Heavy Armor', 'Towers'],
        weakAgainst: ['Dive Cavalry', 'Shadow Assassins'],
        abilities: ['Arcane Nova', 'Brilliance Aura', 'Blizzard Barrage'],
    },
    {
        id: 'king',
        unitTypeId: 15,
        name: 'Sovereign King',
        faction: 'Humans',
        role: 'Hero',
        tier: 'Hero',
        portrait: portraitFor(15),
        accentColor: colorFor(15),
        stats: { hp: 720, damage: 46, armor: 7, range: 40, speed: 82, costGold: 400 },
        summary: 'Frontline royal champion inspiring nearby troops with rallying command auras.',
        lore: 'Bearing the tempered greatsword of the Concord line, the King fights at the tip of the spear so no levy breaks.',
        tacticalNote: 'Lead assaults with the King to soak tower fire and empower surrounding soldiers with command buffs.',
        strongAgainst: ['Infantry Lines', 'Enemy Heroes', 'Gates'],
        weakAgainst: ['Focused Anti-Armor', 'Kiting Casters'],
        abilities: ['Royal Rally', 'Cleave Strike', 'Aegis Command'],
    },
    {
        id: 'paladin',
        unitTypeId: 21,
        name: 'Paladin of Dawn',
        faction: 'Humans',
        role: 'Hero',
        tier: 'Hero',
        portrait: portraitFor(21),
        accentColor: colorFor(21),
        stats: { hp: 640, damage: 38, armor: 6, range: 38, speed: 80, costGold: 350 },
        summary: 'Holy vanguard combining burst healing, devotion armor, and anti-undead smiting.',
        lore: 'Sworn beneath the golden brazier of Valemont, Paladins channel pure solar Aether that sears Blight on contact.',
        tacticalNote: 'Essential in Undead matchups; use Holy Light to save wounded heroes or burst down enemy Necromancers.',
        strongAgainst: ['Undead', 'Attrition Fights', 'Enemy Heroes'],
        weakAgainst: ['Mana Burn', 'Air Bombardment'],
        abilities: ['Holy Light', 'Devotion Aura', 'Divine Shield'],
    },
    {
        id: 'stormwing',
        unitTypeId: 24,
        name: 'Stormwing Rider',
        faction: 'Humans',
        role: 'Cavalry & Air',
        tier: 'Elite',
        portrait: portraitFor(24),
        accentColor: colorFor(24),
        stats: { hp: 280, damage: 34, armor: 3, range: 165, speed: 112, costGold: 240 },
        summary: 'Sky-borne gryphon rider hurling storm-forged hammers at ground and air foes.',
        lore: 'Nested atop the high crags of Stormforge, Stormwings bond for life with dwarven and Concord sky-lancers.',
        tacticalNote: 'Use elevation and impassable terrain to raid enemy workers or intercept Bone Dragons.',
        strongAgainst: ['Ground Melee', 'Siege Engines', 'Naval Vessels'],
        weakAgainst: ['Anti-Air Flak', 'Massed Archers'],
        abilities: ['Storm Hammer', 'Aerial Flight'],
    },
    {
        id: 'catapult',
        unitTypeId: 13,
        name: 'Siege Catapult',
        faction: 'Humans',
        role: 'Siege & Naval',
        tier: 'Specialist',
        portrait: portraitFor(13),
        accentColor: colorFor(13),
        stats: { hp: 185, damage: 65, armor: 2, range: 290, speed: 46, costGold: 210 },
        summary: 'Long-range artillery throwing flaming stone payloads against fortifications.',
        lore: 'Assembled by Concord Siege Workshops with iron torsion springs capable of cracking curtain walls from beyond tower reach.',
        tacticalNote: 'Always escort with infantry; target Watchtowers, Gates, and packed enemy archers.',
        strongAgainst: ['Buildings', 'Walls & Gates', 'Static Infantry'],
        weakAgainst: ['Cavalry', 'Air Units', 'Melee Flanks'],
        abilities: ['Siege Splash', 'Fortification Breaker'],
    },
    {
        id: 'battleship',
        unitTypeId: 47,
        name: 'Concord Dreadnought',
        faction: 'Humans',
        role: 'Siege & Naval',
        tier: 'Elite',
        portrait: portraitFor(47),
        accentColor: colorFor(47),
        stats: { hp: 620, damage: 58, armor: 6, range: 270, speed: 62, costGold: 360 },
        summary: 'Capital warship equipped with heavy broadsides for shore bombardment.',
        lore: 'Iron-ribbed flagship hulls of the Ironwake Admiralty rule the shipping lanes with triple-banked cannon decks.',
        tacticalNote: 'Clear enemy coastal batteries from deep water before landing Transport Ships on contested beaches.',
        strongAgainst: ['Coastal Towers', 'Frigates', 'Shore Armies'],
        weakAgainst: ['Air Bombers', 'Abyssal Kraken', 'Sea Mines'],
        abilities: ['Shore Bombardment', 'Heavy Broadside'],
    },
    {
        id: 'dawnfire_inquisitor',
        unitTypeId: 131,
        name: 'Dawnfire Inquisitor',
        faction: 'Humans',
        role: 'Infantry',
        tier: 'Elite',
        portrait: portraitFor(131),
        accentColor: '#f59e0b',
        stats: { hp: 310, damage: 34, armor: 6, range: 44, speed: 76, costGold: 260 },
        summary: 'Zealot Doctrine elite armored in consecrated brass and radiant halberds.',
        lore: 'Hand-picked from the Dawnfire Crusade, Inquisitors march through plague clouds chanting litanies that ignite surrounding foes.',
        tacticalNote: 'Unlocked via the Dawnfire Crusade Doctrine; devastating against Undead swarms and shielded lines.',
        strongAgainst: ['Undead', 'Infantry', 'Dark Casters'],
        weakAgainst: ['Heavy Siege', 'Air Focus'],
        abilities: ['Consecrated Smite', 'Doctrine Elite'],
    },
    {
        id: 'arcane_golem',
        unitTypeId: 132,
        name: 'Arcane Golem',
        faction: 'Humans',
        role: 'Infantry',
        tier: 'Elite',
        portrait: portraitFor(132),
        accentColor: '#818cf8',
        stats: { hp: 480, damage: 36, armor: 8, range: 120, speed: 58, costGold: 290 },
        summary: 'Magister Doctrine construct powered by crystallized Concord Aether.',
        lore: 'Sculpted from runic granite and animated by leyline coils, Arcane Golems shrug off spellfire while firing pulse bolts.',
        tacticalNote: 'Unlocked via the Aetherium Magisters Doctrine; absorbs enormous front-line punishment.',
        strongAgainst: ['Spellcasters', 'Towers', 'Light Infantry'],
        weakAgainst: ['Anti-Armor Siege', 'Kiting Air'],
        abilities: ['Spell Resistance', 'Aether Pulse'],
    },

    // --- UNDEAD (PALE DOMINION) ---
    {
        id: 'skeleton',
        unitTypeId: 16,
        name: 'Risen Skeleton',
        faction: 'Undead',
        role: 'Infantry',
        tier: 'Core',
        portrait: portraitFor(16),
        accentColor: colorFor(16),
        stats: { hp: 90, damage: 12, armor: 1, range: 30, speed: 72, costGold: 55 },
        summary: 'Relentless bone infantry raised cheaply in overwhelming numbers.',
        lore: 'Bound by pale threads of necromancy, fallen border guards march again without hunger, fear, or hesitation.',
        tacticalNote: 'Swarm enemy archers and absorb tower shots while Necromancers raise fresh reinforcements behind them.',
        strongAgainst: ['Isolated Ranged', 'Workers'],
        weakAgainst: ['Splash Siege', 'Paladins', 'Heavy Plate'],
        abilities: ['Blight Regen', 'Swarm Numbers'],
    },
    {
        id: 'necromancer',
        unitTypeId: 19,
        name: 'Dominion Necromancer',
        faction: 'Undead',
        role: 'Ranged',
        tier: 'Specialist',
        portrait: portraitFor(19),
        accentColor: colorFor(19),
        stats: { hp: 110, damage: 18, armor: 1, range: 185, speed: 66, costGold: 145 },
        summary: 'Dark arcanist who harvests battlefield corpses to raise fresh skeletal levies.',
        lore: 'Disciples of Morvane carry silver censers that drink lingering vitality from freshly fallen foes.',
        tacticalNote: 'Keep safely behind Giant Zombies and Carrion Carts to snowball skirmishes into unstoppable undead waves.',
        strongAgainst: ['Prolonged Battles', 'Infantry Trades'],
        weakAgainst: ['Cavalry Flanks', 'Paladins', 'Snipers'],
        abilities: ['Raise Dead', 'Unholy Frenzy'],
    },
    {
        id: 'giant_zombie',
        unitTypeId: 20,
        name: 'Plague Fleshhulk',
        faction: 'Undead',
        role: 'Infantry',
        tier: 'Elite',
        portrait: portraitFor(20),
        accentColor: colorFor(20),
        stats: { hp: 420, damage: 30, armor: 5, range: 38, speed: 56, costGold: 230 },
        summary: 'Stitched colossus soaked in toxic miasma that corrodes nearby enemies.',
        lore: 'Assembled inside the Ossuary Halls from fallen siege beasts and iron chains, Fleshhulks anchor the Dominion vanguard.',
        tacticalNote: 'March Fleshhulks directly into enemy infantry formations to maximize Disease Cloud damage.',
        strongAgainst: ['Melee Infantry', 'Light Formations'],
        weakAgainst: ['Air Units', 'Long-Range Siege'],
        abilities: ['Plague Cloud', 'Blight Regeneration'],
    },
    {
        id: 'carrion_cart',
        unitTypeId: 27,
        name: 'Carrion Cart',
        faction: 'Undead',
        role: 'Siege & Naval',
        tier: 'Specialist',
        portrait: portraitFor(27),
        accentColor: colorFor(27),
        stats: { hp: 200, damage: 60, armor: 2, range: 280, speed: 48, costGold: 215 },
        summary: 'Blighted siege engine hurling plague canisters and supplying corpses for Necromancers.',
        lore: 'Rolling ossuaries creak behind Morvane\'s legions, lobbing pestilent payloads over castle walls.',
        tacticalNote: 'Pair directly with Necromancers so Raise Dead never runs out of battlefield fuel.',
        strongAgainst: ['Fortifications', 'Clustered Infantry'],
        weakAgainst: ['Cavalry', 'Stormwings'],
        abilities: ['Plague Barrage', 'Corpse Storage'],
    },
    {
        id: 'bone_dragon',
        unitTypeId: 25,
        name: 'Bone Dragon',
        faction: 'Undead',
        role: 'Cavalry & Air',
        tier: 'Elite',
        portrait: portraitFor(25),
        accentColor: colorFor(25),
        stats: { hp: 520, damage: 52, armor: 5, range: 175, speed: 94, costGold: 380 },
        summary: 'Apex skeletal wyrm whose freezing breath slows armies and shatters towers.',
        lore: 'Unearthed from northern glaciers by Morvane\'s frost binders, Bone Dragons blot out the moon above besieged citadels.',
        tacticalNote: 'Use Frost Breath to freeze enemy defensive towers while ground forces storm the breach.',
        strongAgainst: ['Buildings', 'Ground Armies', 'Heavy Ships'],
        weakAgainst: ['Flak Cannons', 'Massed Sylvan Archers'],
        abilities: ['Frost Breath', 'Aerial Terror'],
    },
    {
        id: 'grave_knight',
        unitTypeId: 36,
        name: 'Grave Knight',
        faction: 'Undead',
        role: 'Hero',
        tier: 'Hero',
        portrait: portraitFor(36),
        accentColor: colorFor(36),
        stats: { hp: 660, damage: 42, armor: 6, range: 40, speed: 96, costGold: 360 },
        summary: 'Mounted death-commander accelerating undead armies with Unholy Aura.',
        lore: 'Caelen was the first knight to break his oath to Valemont, riding a pale charger whose hooves leave frost across summer grass.',
        tacticalNote: 'Harass enemy expansions early and use Death Coil to heal your own Fleshhulks or snipe retreating foes.',
        strongAgainst: ['Workers', 'Enemy Heroes', 'Extended Fights'],
        weakAgainst: ['Paladins', 'Heavy Pikemen'],
        abilities: ['Death Coil', 'Unholy Aura', 'Animate Dead'],
    },
    {
        id: 'rimecaller',
        unitTypeId: 37,
        name: 'Rimecaller',
        faction: 'Undead',
        role: 'Hero',
        tier: 'Hero',
        portrait: portraitFor(37),
        accentColor: colorFor(37),
        stats: { hp: 500, damage: 44, armor: 4, range: 205, speed: 78, costGold: 370 },
        summary: 'Frost-bound lich hero unleashing shattering ice novas and lethal decay.',
        lore: 'Hierarch Morvane hovers inches above the frozen earth, his phylactery humming with the stolen cadence of the Concord Engine.',
        tacticalNote: 'Combine Frost Nova with Grave Knight Death Coil for devastating hero-focus burst.',
        strongAgainst: ['Clustered Armies', 'Heavy Frontlines'],
        weakAgainst: ['High-Mobility Dive', 'Spell Immunity'],
        abilities: ['Frost Nova', 'Frost Armor', 'Death and Decay'],
    },

    // --- ORCS (ASHEN CLANS) ---
    {
        id: 'stormseer',
        unitTypeId: 34,
        name: 'Stormseer',
        faction: 'Orcs',
        role: 'Hero',
        tier: 'Hero',
        portrait: portraitFor(34),
        accentColor: colorFor(34),
        stats: { hp: 540, damage: 38, armor: 4, range: 190, speed: 88, costGold: 350 },
        summary: 'Shamanic warlord summoning Totem Wolves and chaining storm lightning across ranks.',
        lore: 'Warchief Korvath reads thunderheads over Redcrag as omens of conquest, calling ancestral wolves from volcanic embers.',
        tacticalNote: 'Open with Totem Wolves to scout and pressure enemy workers while leveling Chain Lightning.',
        strongAgainst: ['Workers', 'Light Infantry', 'Early Skirmishes'],
        weakAgainst: ['Purge Effects', 'Heavy Single-Target Heroes'],
        abilities: ['Chain Lightning', 'Feral Spirit Wolves', 'Earthquake'],
    },
    {
        id: 'ashwing_rider',
        unitTypeId: 64,
        name: 'Ashwing Rider',
        faction: 'Orcs',
        role: 'Cavalry & Air',
        tier: 'Specialist',
        portrait: portraitFor(64),
        accentColor: colorFor(64),
        stats: { hp: 235, damage: 28, armor: 2, range: 155, speed: 114, costGold: 205 },
        summary: 'Swift wyvern outrider launching poisoned spears from above volcanic ridges.',
        lore: 'Tamed atop the sulfur spires of Bloodgorge, Ashwings dive straight out of smoke clouds to scatter enemy supply columns.',
        tacticalNote: 'Raid unprotected flanks and snipe Siege Catapults or Clerics before enemy anti-air responds.',
        strongAgainst: ['Siege Units', 'Melee Frontlines', 'Workers'],
        weakAgainst: ['Archers', 'Guard Towers'],
        abilities: ['Venom Spears', 'Rapid Flight'],
    },
    {
        id: 'orc_juggernaut',
        unitTypeId: 58,
        name: 'Ashen Juggernaut',
        faction: 'Orcs',
        role: 'Siege & Naval',
        tier: 'Elite',
        portrait: portraitFor(58),
        accentColor: colorFor(58),
        stats: { hp: 560, damage: 62, armor: 6, range: 250, speed: 58, costGold: 340 },
        summary: 'Iron-plated war barge armed with heavy flame-mortars and ramming prows.',
        lore: 'Hammered from basalt-tempered hull plates, Ashen Juggernauts belch black smoke as they smash coastal blockades.',
        tacticalNote: 'Lead amphibious pushes with Juggernauts to draw shore cannon fire and flatten enemy docks.',
        strongAgainst: ['Coastal Forts', 'Enemy Ships'],
        weakAgainst: ['Air Strikes', 'Torpedo Skiffs'],
        abilities: ['Incendiary Broadside', 'Spiked Hull'],
    },
    {
        id: 'iron_juggernaut',
        unitTypeId: 133,
        name: 'Ironclad Steam Juggernaut',
        faction: 'Orcs',
        role: 'Siege & Naval',
        tier: 'Elite',
        portrait: portraitFor(133),
        accentColor: '#ea580c',
        stats: { hp: 520, damage: 50, armor: 8, range: 110, speed: 62, costGold: 310 },
        summary: 'Foundry Doctrine armored war-engine belching superheated shrapnel.',
        lore: 'Built in Redcrag\'s subterranean steam foundries, these riveted walkers smash straight through stone castle gates.',
        tacticalNote: 'Unlocked via Ironclad Foundry Steam-Tech; pair with Shaman Bloodlust to crush fortifications.',
        strongAgainst: ['Gates & Walls', 'Infantry Lines'],
        weakAgainst: ['Anti-Armor Cannons', 'Heavy Air'],
        abilities: ['Steam Ram', 'Spiked Armor'],
    },
    {
        id: 'void_soul_eater',
        unitTypeId: 134,
        name: 'Eclipse Soul-Eater',
        faction: 'Orcs',
        role: 'Ranged',
        tier: 'Elite',
        portrait: portraitFor(134),
        accentColor: '#a855f7',
        stats: { hp: 290, damage: 42, armor: 3, range: 190, speed: 78, costGold: 280 },
        summary: 'Eclipse Doctrine dark caster draining life-force from enemy champions.',
        lore: 'Outcast warlocks who studied the dark resonance of the Dimming, Soul-Eaters turn enemy strength into ash.',
        tacticalNote: 'Unlocked via Eclipse Necromancy; focus high-health enemy heroes and elite monsters.',
        strongAgainst: ['High-HP Elites', 'Heroes'],
        weakAgainst: ['Fast Cavalry', 'Focus Fire'],
        abilities: ['Soul Drain', 'Shadow Bolt'],
    },

    // --- NIGHT ELVES (VERDANT WARDENS) ---
    {
        id: 'sylvan_archer',
        unitTypeId: 42,
        name: 'Sylvan Archer',
        faction: 'NightElves',
        role: 'Ranged',
        tier: 'Core',
        portrait: portraitFor(42),
        accentColor: colorFor(42),
        stats: { hp: 90, damage: 18, armor: 1, range: 195, speed: 82, costGold: 85 },
        summary: 'Long-range forest sentinel capable of Shadowmeld ambushes under nightfall.',
        lore: 'Carved from living ironwood, Sylvan warbows loose silent shafts that strike true through dense Thornwood fog.',
        tacticalNote: 'Abuse superior range and night Shadowmeld to ambush marching armies before they reach your base.',
        strongAgainst: ['Air Units', 'Slow Infantry', 'Casters'],
        weakAgainst: ['Cavalry', 'Heavy Siege'],
        abilities: ['Shadowmeld', 'Extended Range'],
    },
    {
        id: 'moonstalker',
        unitTypeId: 41,
        name: 'Moonstalker Huntress',
        faction: 'NightElves',
        role: 'Cavalry & Air',
        tier: 'Specialist',
        portrait: portraitFor(41),
        accentColor: colorFor(41),
        stats: { hp: 215, damage: 22, armor: 3, range: 95, speed: 108, costGold: 155 },
        summary: 'Panther-mounted skirmisher hurling bouncing moon-glaives through formations.',
        lore: 'Theron Leafblade\'s silent riders patrol the leyline crossroads by starlight, striking with crescent steel.',
        tacticalNote: 'Excel at raiding workers and slicing through lightly armored archer lines with bouncing glaives.',
        strongAgainst: ['Archers', 'Workers', 'Light Infantry'],
        weakAgainst: ['Heavy Armor', 'Pikemen'],
        abilities: ['Moon Glaive Bounce', 'Night Stealth'],
    },
    {
        id: 'bough_ballista',
        unitTypeId: 44,
        name: 'Bough Ballista',
        faction: 'NightElves',
        role: 'Siege & Naval',
        tier: 'Specialist',
        portrait: portraitFor(44),
        accentColor: colorFor(44),
        stats: { hp: 180, damage: 58, armor: 2, range: 295, speed: 54, costGold: 205 },
        summary: 'Living-wood siege engine launching piercing ironwood bolts across entire ranks.',
        lore: 'Grown rather than hammered, each Bough Ballista flexes with the tensile fury of a centuries-old thorn-oak.',
        tacticalNote: 'Line up shots along narrow corridors to impale multiple infantry behind enemy gates.',
        strongAgainst: ['Towers', 'Line Infantry', 'Gates'],
        weakAgainst: ['Cavalry', 'Air Dive'],
        abilities: ['Vorpal Piercing Bolt', 'Long Reach'],
    },
    {
        id: 'twinmaw',
        unitTypeId: 67,
        name: 'Twinmaw Wyrm',
        faction: 'NightElves',
        role: 'Cavalry & Air',
        tier: 'Elite',
        portrait: portraitFor(67),
        accentColor: colorFor(67),
        stats: { hp: 460, damage: 48, armor: 4, range: 170, speed: 96, costGold: 350 },
        summary: 'Two-headed canopy chimera bathing enemy bastions in corrosive Aether lightning.',
        lore: 'Awakened only when the Evergrove faces existential peril, Twinmaws roost high in the cloud-canopy above Deephollow.',
        tacticalNote: 'Pair with Sylvan Archers for anti-air cover while Twinmaws melt fortified citadels below.',
        strongAgainst: ['Buildings', 'Heavy Ground Armor'],
        weakAgainst: ['Anti-Air Interceptors', 'Flak Cannons'],
        abilities: ['Corrosive Breath', 'Chain Lightning'],
    },
    {
        id: 'forest_avatar',
        unitTypeId: 40,
        name: 'Forest Avatar',
        faction: 'NightElves',
        role: 'Hero',
        tier: 'Hero',
        portrait: portraitFor(40),
        accentColor: colorFor(40),
        stats: { hp: 620, damage: 36, armor: 5, range: 165, speed: 80, costGold: 360 },
        summary: 'Druidic guardian rooting enemies in entangling vines and summoning Force of Nature.',
        lore: 'Sylvaris walks with bark and starlight woven across his shoulders, speaking with the voice of every root beneath Stormforge.',
        tacticalNote: 'Trap enemy heroes with Entangling Roots and maintain army longevity with Tranquility.',
        strongAgainst: ['Melee Armies', 'Hero Picks', 'Extended Sieges'],
        weakAgainst: ['Burst Focus', 'Dispel Magic'],
        abilities: ['Entangling Roots', 'Thorns Aura', 'Tranquility'],
    },
    {
        id: 'shadow_warden',
        unitTypeId: 138,
        name: 'Shadow Warden',
        faction: 'NightElves',
        role: 'Infantry',
        tier: 'Elite',
        portrait: portraitFor(138),
        accentColor: '#14b8a6',
        stats: { hp: 295, damage: 38, armor: 4, range: 65, speed: 102, costGold: 265 },
        summary: 'Stalker Doctrine assassin blinking past frontlines to eliminate high-value casters.',
        lore: 'Cloaked in woven twilight silk, Shadow Wardens guard the Deephollow prisons and hunt oathbreakers without mercy.',
        tacticalNote: 'Unlocked via Warden Shadow-Stalkers Doctrine; blink onto Necromancers and Siege Crews.',
        strongAgainst: ['Casters', 'Siege Units', 'Isolated Heroes'],
        weakAgainst: ['True Sight Towers', 'Heavy Plate Tanks'],
        abilities: ['Shadow Blink', 'Fan of Knives'],
    },

    // --- NEUTRAL HEROES & WORLD BOSSES ---
    {
        id: 'caskwarden',
        unitTypeId: 53,
        name: 'Ironpaw Caskwarden',
        faction: 'Neutral',
        role: 'Hero',
        tier: 'Hero',
        portrait: portraitFor(53),
        accentColor: colorFor(53),
        stats: { hp: 680, damage: 40, armor: 6, range: 40, speed: 82, costGold: 380 },
        summary: 'Tavern-hired brawler soaking immense punishment with fire-breath combos.',
        lore: 'Wandering brewmaster of the highland taverns who joined the Ironwake armada for a barrel of royal amber and a worthy brawl.',
        tacticalNote: 'Hire at Neutral Taverns to add a durable crowd-control frontline to any faction army.',
        strongAgainst: ['Infantry Clumps', 'Melee Duels'],
        weakAgainst: ['Long-Range Kiting', 'Air Units'],
        abilities: ['Breath of Fire', 'Drunken Haze', 'Storm Split'],
    },
    {
        id: 'dark_ranger',
        unitTypeId: 54,
        name: 'Shadow Ranger',
        faction: 'Neutral',
        role: 'Hero',
        tier: 'Hero',
        portrait: portraitFor(54),
        accentColor: colorFor(54),
        stats: { hp: 490, damage: 42, armor: 3, range: 215, speed: 92, costGold: 360 },
        summary: 'Tavern-hired sharpshooter silencing enemy spellcasters and turning fallen foes.',
        lore: 'A nameless huntress who walks between the Mooncourt and the Pale Dominion, lending her black arrows to the highest strategic bid.',
        tacticalNote: 'Silence enemy Aethermages and Rimecallers at the start of major team fights.',
        strongAgainst: ['Spellcaster Heroes', 'Light Units'],
        weakAgainst: ['Heavy Armor Dive'],
        abilities: ['Silence', 'Black Arrow', 'Life Drain'],
    },
    {
        id: 'pyre_lord_ignis',
        unitTypeId: 155,
        name: 'Pyre-Lord Ignis',
        faction: 'Neutral',
        role: 'Mythic & Boss',
        tier: 'World Boss',
        portrait: portraitFor(155),
        accentColor: colorFor(155),
        stats: { hp: 3800, damage: 95, armor: 10, range: 170, speed: 62, costGold: 0 },
        summary: 'Colossal magma titan erupting with telegraphed volcanic shockwaves and meteor showers.',
        lore: 'Born deep beneath the Redcrag caldera when the Concord Engine cracked the mantle, Ignis guards the Heart of the Firelord.',
        tacticalNote: 'Watch ground telegraph rings carefully—spread ranged units and dodge magma slams to claim his Legendary Relic.',
        strongAgainst: ['Tightly Packed Armies', 'Wooden Structures'],
        weakAgainst: ['Micro-Dodging', 'Frost Slows', 'Spread Ranged'],
        abilities: ['Volcanic Slam Telegraph', 'Meteor Rain', 'Drops Heart of the Firelord'],
    },
    {
        id: 'abyssal_kraken',
        unitTypeId: 156,
        name: 'Abyssal Kraken',
        faction: 'Neutral',
        role: 'Mythic & Boss',
        tier: 'World Boss',
        portrait: portraitFor(156),
        accentColor: colorFor(156),
        stats: { hp: 4200, damage: 105, armor: 11, range: 195, speed: 56, costGold: 0 },
        summary: 'Ruler of the Siren Archipelago vortex, dragging ships down with Crushing Tentacles.',
        lore: 'Sailors whisper that the Kraken slumbered beneath the Maelstrom until Dominion bone fleets woke it with sunken relics.',
        tacticalNote: 'Engage with War Galleons and long-range Bombard vessels while focusing down summoned tentacles.',
        strongAgainst: ['Close-Range Fleets', 'Unescorted Transports'],
        weakAgainst: ['Long-Range Bombard', 'Aerial Support'],
        abilities: ['Maelstrom Undertow', 'Crushing Tentacles', 'Drops Eye of the Leviathan'],
    },
    {
        id: 'xalketh_void',
        unitTypeId: 157,
        name: "Xal'Keth Void Sovereign",
        faction: 'Neutral',
        role: 'Mythic & Boss',
        tier: 'World Boss',
        portrait: portraitFor(157),
        accentColor: colorFor(157),
        stats: { hp: 4600, damage: 115, armor: 12, range: 220, speed: 66, costGold: 0 },
        summary: 'Interdimensional harbinger tearing reality rifts and summoning Voidling swarms.',
        lore: 'Drawn through the thinning veil of the Dimming, Xal\'Keth carries the Forbidden Tome of the Void across shattered leyline altars.',
        tacticalNote: 'Bring Level 5+ Heroes with healing and interrupt his void-beam channels before Voidlings overwhelm your flank.',
        strongAgainst: ['Unprepared Armies', 'Low-Tier Swarms'],
        weakAgainst: ['Maxed Heroes', 'Holy & Radiant Damage'],
        abilities: ['Void Rift Beam', 'Summon Voidlings', 'Drops Tome of the Void'],
    },
    {
        id: 'mountain_titan',
        unitTypeId: 92,
        name: 'Mountain Titan',
        faction: 'Neutral',
        role: 'Mythic & Boss',
        tier: 'World Boss',
        portrait: portraitFor(92),
        accentColor: '#94a3b8',
        stats: { hp: 3200, damage: 84, armor: 14, range: 55, speed: 48, costGold: 0 },
        summary: 'Primordial granite colossus guarding the crossroads vaults of the ancient dunes.',
        lore: 'Carved before the First Age from living bedrock, the Titan awakens only when treasure seekers breach its basalt circle.',
        tacticalNote: 'Use armor-piercing siege or magic damage to bypass its granite hide and claim the Titan\'s Heart.',
        strongAgainst: ['Light Melee', 'Physical Volley'],
        weakAgainst: ['Magic Damage', 'Siege Engines'],
        abilities: ['Seismic Stomp', 'Granite Shell', 'Drops Heart of the Titan'],
    },
];

// ==========================================
// 3. MYTHICAL ARTIFACTS & RELICS
// ==========================================

function formatItemStats(item: ItemDef | undefined): string[] {
    if (!item) return [];
    const lines: string[] = [];
    const b = item.bonusStats;
    if (b?.damage) lines.push(`+${b.damage} Attack Damage`);
    if (b?.hp) lines.push(`+${b.hp} Max Health`);
    if (b?.armor) lines.push(`+${b.armor} Armor`);
    if (b?.speed) lines.push(`+${b.speed} Move Speed`);
    if (b?.lifesteal) lines.push(`+${Math.round(b.lifesteal * 100)}% Lifesteal`);
    if (item.onUse) lines.push('Activatable Hero Relic Ability');
    return lines;
}

function getRecipeIngredientNames(resultId: string): string[] | undefined {
    const recipe = RECIPES.find((r) => r.resultId === resultId);
    if (!recipe) return undefined;
    return recipe.ingredients.map((ingId) => ITEM_DATABASE[ingId]?.name || ingId);
}

function buildItemArtifact(cfg: {
    id: string;
    category: Exclude<CodexArtifactCategory, 'Relic Boon'>;
    rarity: CodexArtifactEntry['rarity'];
    icon: string;
    accentColor: string;
    sourceLabel: string;
    discoveryHint: string;
    campaignUnlockScenarioId?: string;
    lore: string;
}): CodexArtifactEntry {
    const def = ITEM_DATABASE[cfg.id];
    const recipeComponents = getRecipeIngredientNames(cfg.id);
    return {
        id: cfg.id,
        name: def?.name || cfg.id,
        category: cfg.category,
        rarity: cfg.rarity,
        icon: cfg.icon,
        accentColor: cfg.accentColor,
        sourceLabel: cfg.sourceLabel,
        discoveryHint: cfg.discoveryHint,
        campaignUnlockScenarioId: cfg.campaignUnlockScenarioId,
        gameplayEffect: def?.description || '',
        statBonuses: formatItemStats(def),
        recipeComponents,
        lore: cfg.lore,
    };
}

function buildBoonArtifact(cfg: {
    boonId: string;
    sourceLabel: string;
    discoveryHint: string;
    campaignUnlockScenarioId?: string;
    lore: string;
}): CodexArtifactEntry {
    const boon: BoonDefinition | undefined = ALL_BOONS.find((b) => b.id === cfg.boonId);
    const rarityMap: Record<string, CodexArtifactEntry['rarity']> = {
        common: 'Common',
        rare: 'Rare',
        legendary: 'Mythic',
    };
    const colorMap: Record<string, string> = {
        common: '#60a5fa',
        rare: '#c084fc',
        legendary: '#f59e0b',
    };
    const rarityKey = boon?.rarity || 'rare';
    return {
        id: `boon:${cfg.boonId}`,
        name: boon?.name || cfg.boonId,
        category: 'Relic Boon',
        rarity: rarityMap[rarityKey] || 'Rare',
        icon: boon?.icon || 'sparkles',
        accentColor: colorMap[rarityKey] || '#d4a84b',
        sourceLabel: cfg.sourceLabel,
        discoveryHint: cfg.discoveryHint,
        campaignUnlockScenarioId: cfg.campaignUnlockScenarioId,
        gameplayEffect: boon?.description || '',
        statBonuses: [`Empire-Wide Relic Boon (${rarityMap[rarityKey] || 'Rare'})`, '+0.5 Favor/sec Synergy per Stack'],
        lore: cfg.lore,
    };
}

export const CODEX_ARTIFACTS: readonly CodexArtifactEntry[] = [
    // --- WORLD BOSS RELICS ---
    buildItemArtifact({
        id: 'relic_shard',
        category: 'Boss Relic',
        rarity: 'Epic',
        icon: 'gem',
        accentColor: '#38bdf8',
        sourceLabel: 'Concord Archive · Ancient Reliquary',
        discoveryHint: 'Archived by default in the Valemont Reliquary; additional shards drop from ancient shrines.',
        lore: 'A resonant splinter sheared from the Concord Engine during its forging. Even cold, it hums whenever a champion draws near a leyline nexus.',
    }),
    buildItemArtifact({
        id: 'relic_titan_heart',
        category: 'Boss Relic',
        rarity: 'Legendary',
        icon: 'mountain',
        accentColor: '#f59e0b',
        sourceLabel: 'World Boss · Mountain Titan',
        discoveryHint: 'Slay the Mountain Titan in Monster Hunter: Titans of the Dunes or equip the Heart on a Hero.',
        campaignUnlockScenarioId: 'boss_hunt',
        lore: 'Pulsing with earthen inertia, this basalt core beat for three millennia beneath the dune crossroads before mortals dared wake its keeper.',
    }),
    buildItemArtifact({
        id: 'relic_broodmother_eye',
        category: 'Boss Relic',
        rarity: 'Legendary',
        icon: 'eye',
        accentColor: '#a855f7',
        sourceLabel: 'World Boss · Dragon Broodmother',
        discoveryHint: 'Complete Act IV Ch. 2 (The Sleeping Roots) or claim the Eye from a Dragon Broodmother.',
        campaignUnlockScenarioId: 'ne_ch2',
        lore: 'Faceted like cut obsidian, the Broodmother\'s gaze pierces nocturnal fog and reveals the faintest flicker of hostile Aether.',
    }),
    buildItemArtifact({
        id: 'relic_leviathan_trident',
        category: 'Boss Relic',
        rarity: 'Legendary',
        icon: 'anchor',
        accentColor: '#06b6d4',
        sourceLabel: 'High Seas · Sea Leviathan',
        discoveryHint: 'Complete The Isle of Daggers or Archipelago of Sirens, or loot the Sea Leviathan.',
        campaignUnlockScenarioId: 'highseas_ch1',
        lore: 'Salt-crusted bronze wrought before the first shipyard stood. A single thrust calls a cresting wave that breaks enemy formations.',
    }),
    buildItemArtifact({
        id: 'relic_phoenix_core',
        category: 'Boss Relic',
        rarity: 'Mythic',
        icon: 'flame',
        accentColor: '#fb7185',
        sourceLabel: 'World Boss · Ash Phoenix / Titan Vault',
        discoveryHint: 'Complete Monster Hunter: Titans of the Dunes or recover the Phoenix Core in battle.',
        campaignUnlockScenarioId: 'boss_hunt',
        lore: 'An ember that refuses to cool even in northern blizzards. Legends say its bearer rises from fatal blows in a ring of blinding fire.',
    }),
    buildItemArtifact({
        id: 'relic_heart_firelord',
        category: 'Boss Relic',
        rarity: 'Mythic',
        icon: 'flame',
        accentColor: '#ef4444',
        sourceLabel: 'World Boss · Pyre-Lord Ignis',
        discoveryHint: 'Defeat Pyre-Lord Ignis or complete Act III Ch. 3 (The Sealed Cache).',
        campaignUnlockScenarioId: 'orc_ch3',
        lore: 'Torn from the molten chest of Pyre-Lord Ignis, this cinder heart turns every blade swing into a sweeping arc of volcanic flame.',
    }),
    buildItemArtifact({
        id: 'relic_eye_leviathan',
        category: 'Boss Relic',
        rarity: 'Mythic',
        icon: 'droplet',
        accentColor: '#22d3ee',
        sourceLabel: 'World Boss · Abyssal Kraken',
        discoveryHint: 'Defeat the Abyssal Kraken in The Siege of Ironwake Isles or Archipelago of Sirens.',
        campaignUnlockScenarioId: 'highseas_ch4',
        lore: 'Recovered from the Siren Maelstrom, the Eye bends currents and slows every blade raised against its bearer.',
    }),
    buildItemArtifact({
        id: 'relic_tome_void',
        category: 'Boss Relic',
        rarity: 'Mythic',
        icon: 'book-open',
        accentColor: '#c084fc',
        sourceLabel: "World Boss · Xal'Keth Void Sovereign",
        discoveryHint: "Vanquish Xal'Keth or complete Siege of the Dread Citadel.",
        campaignUnlockScenarioId: 'siege_citadel',
        lore: 'Bound in starless leather whose ink rearranges itself when read aloud. Every spell cast from its pages drains vitality straight from the cosmos.',
    }),

    // --- MYSTIC RUNEFORGE ARTIFACTS ---
    buildItemArtifact({
        id: 'artifact_flamebringer',
        category: 'Forged Artifact',
        rarity: 'Mythic',
        icon: 'sword',
        accentColor: '#f97316',
        sourceLabel: 'Mystic Runeforge · Act I Finale',
        discoveryHint: 'Forge at a Mystic Runeforge or complete Act I Ch. 4.',
        campaignUnlockScenarioId: 'human_ch4',
        lore: 'Tempered in Dragonblood oil and inlaid with Ruby shards, Flamebringer was commissioned by the Four Crowns to purge Blighted citadels.',
    }),
    buildItemArtifact({
        id: 'artifact_frostmourne',
        category: 'Forged Artifact',
        rarity: 'Mythic',
        icon: 'snowflake',
        accentColor: '#60a5fa',
        sourceLabel: 'Mystic Runeforge · Act II Ch. 2',
        discoveryHint: 'Forge at a Mystic Runeforge or complete Act II Ch. 2 (The Concord Seal).',
        campaignUnlockScenarioId: 'undead_ch2',
        lore: 'A runeblade quenched in glacier meltwater from Morvane\'s tomb. Each strike drinks heat from bone and steel alike.',
    }),
    buildItemArtifact({
        id: 'artifact_thunderfury',
        category: 'Forged Artifact',
        rarity: 'Mythic',
        icon: 'zap',
        accentColor: '#facc15',
        sourceLabel: 'Mystic Runeforge · Act III Ch. 2',
        discoveryHint: 'Forge at a Mystic Runeforge or complete Act III Ch. 2 (The Leyline Road).',
        campaignUnlockScenarioId: 'orc_ch2',
        lore: 'Caged storm-glass runs down the fuller of this wind-blade, letting Redcrag champions move like lightning between volley lines.',
    }),
    buildItemArtifact({
        id: 'artifact_dragon_plate',
        category: 'Forged Artifact',
        rarity: 'Legendary',
        icon: 'shield',
        accentColor: '#f87171',
        sourceLabel: 'Mystic Runeforge · Act I Ch. 2',
        discoveryHint: 'Forge at a Mystic Runeforge or complete Act I Ch. 2.',
        campaignUnlockScenarioId: 'human_ch2',
        lore: 'Interlocking crimson scales hammered over Valemont steel; wearers walk untouched through catapult fire and oil trenches.',
    }),
    buildItemArtifact({
        id: 'artifact_glacial_cuirass',
        category: 'Forged Artifact',
        rarity: 'Legendary',
        icon: 'shield-half',
        accentColor: '#38bdf8',
        sourceLabel: 'Mystic Runeforge · Act II Ch. 3',
        discoveryHint: 'Forge at a Mystic Runeforge or complete Act II Ch. 3 (The Font of Aurelia).',
        campaignUnlockScenarioId: 'undead_ch3',
        lore: 'Carved from permafrost that never thaws under summer sun, encasing its bearer in living frost that repairs dents on contact.',
    }),
    buildItemArtifact({
        id: 'artifact_arcane_singularity',
        category: 'Forged Artifact',
        rarity: 'Mythic',
        icon: 'sparkles',
        accentColor: '#a78bfa',
        sourceLabel: 'Mystic Runeforge · Act IV Finale',
        discoveryHint: 'Forge at a Mystic Runeforge or complete Act IV Ch. 3 (Silencing the Engine).',
        campaignUnlockScenarioId: 'ne_ch3',
        lore: 'A suspended drop of condensed leyline Aether orbiting a platinum ring. Arcanists who bear it cast as though standing beside the Engine itself.',
    }),

    // --- SYNTHESIZED LEGENDARIES ---
    buildItemArtifact({
        id: 'orb_elements',
        category: 'Synthesized',
        rarity: 'Legendary',
        icon: 'sun',
        accentColor: '#fbbf24',
        sourceLabel: 'Synthesis · Fire + Frost Orbs',
        discoveryHint: 'Synthesize Orb of Fire and Orb of Frost in a Hero inventory.',
        lore: 'Cataloged in the Royal Academy\'s earliest folios, this twin-natured sphere balances winter sleet and forge-flame in a single palm.',
    }),
    buildItemArtifact({
        id: 'mask_of_death',
        category: 'Synthesized',
        rarity: 'Legendary',
        icon: 'skull',
        accentColor: '#ef4444',
        sourceLabel: 'Synthesis · Act II Ch. 1',
        discoveryHint: 'Combine Vampiric Mask and Claws of Attack, or complete Act II Ch. 1.',
        campaignUnlockScenarioId: 'undead_ch1',
        lore: 'Worn by Ossuary duelists who traded their mortal breath for endless stamina on the killing field.',
    }),
    buildItemArtifact({
        id: 'boots_of_elusion',
        category: 'Synthesized',
        rarity: 'Legendary',
        icon: 'footprints',
        accentColor: '#34d399',
        sourceLabel: 'Synthesis · Act IV Ch. 1',
        discoveryHint: 'Combine Boots of Speed and Talisman of Evasion, or complete Act IV Ch. 1.',
        campaignUnlockScenarioId: 'ne_ch1',
        lore: 'Stitched from shadow-deer sinew by Thornwood scouts so arrows pass harmlessly through the blur of their stride.',
    }),
    buildItemArtifact({
        id: 'aegis_immortal',
        category: 'Synthesized',
        rarity: 'Mythic',
        icon: 'shield-alert',
        accentColor: '#60a5fa',
        sourceLabel: 'Synthesis · Act I Ch. 3',
        discoveryHint: 'Combine Ring of Protection +5, Periapt of Vitality, and Ring of Regeneration, or complete Act I Ch. 3.',
        campaignUnlockScenarioId: 'human_ch3',
        lore: 'Three royal heirlooms fused during the siege of Valemont; its bearer stands unbroken long after lesser banners fall.',
    }),
    buildItemArtifact({
        id: 'tome_mastery',
        category: 'Synthesized',
        rarity: 'Mythic',
        icon: 'scroll-text',
        accentColor: '#d946ef',
        sourceLabel: 'Synthesis · Act IV Ch. 3',
        discoveryHint: 'Combine Crown of Kings and Medallion of Mana, or complete Act IV Ch. 3.',
        campaignUnlockScenarioId: 'ne_ch3',
        lore: 'The unified ledger of sovereign command and leyline architecture—few leaders have ever held both halves of its wisdom at once.',
    }),

    // --- RELIC BOONS ---
    buildBoonArtifact({
        boonId: 'holy_radiance',
        sourceLabel: 'Relic Boon · Concord Litany',
        discoveryHint: 'Claim Holy Radiance during a Relic Boon Draft.',
        lore: 'The foundational oath of the Radiant Order: steel raised in defense of the living drinks dawn-light with every strike.',
    }),
    buildBoonArtifact({
        boonId: 'ironclad_bastion',
        sourceLabel: 'Relic Boon · Act I Ch. 1',
        discoveryHint: 'Claim Ironclad Bastion in a Boon Draft or complete Act I Ch. 1.',
        campaignUnlockScenarioId: 'human_ch1',
        lore: 'Masons of Valemont swore that a wall blessed with iron-oath mortar will hold until the last bell stops ringing.',
    }),
    buildBoonArtifact({
        boonId: 'heroic_mastery',
        sourceLabel: 'Relic Boon · Act I Ch. 4',
        discoveryHint: 'Claim Heroic Mastery in a Boon Draft or complete Act I Ch. 4.',
        campaignUnlockScenarioId: 'human_ch4',
        lore: 'Passed down only to captains who broke a siege outnumbered three to one, sharpening heroic command into living legend.',
    }),
    buildBoonArtifact({
        boonId: 'corpse_combustion',
        sourceLabel: 'Relic Boon · Act II Ch. 1',
        discoveryHint: 'Claim Corpse Combustion in a Boon Draft or complete Act II Ch. 1.',
        campaignUnlockScenarioId: 'undead_ch1',
        lore: 'Volatile Aether lingering in risen bone detonates upon collapse, turning fallen dominion vanguards into living mines.',
    }),
    buildBoonArtifact({
        boonId: 'blood_frenzy',
        sourceLabel: 'Relic Boon · Act III Ch. 1',
        discoveryHint: 'Claim Blood Frenzy in a Boon Draft or complete Act III Ch. 1.',
        campaignUnlockScenarioId: 'orc_ch1',
        lore: 'When the Redcrag war drums strike double time, every axe swings as though driven by volcanic wind.',
    }),
    buildBoonArtifact({
        boonId: 'avatar_of_wrath',
        sourceLabel: 'Relic Boon · Act III Ch. 3',
        discoveryHint: 'Claim Avatar of Wrath in a Boon Draft or complete Act III Ch. 3.',
        campaignUnlockScenarioId: 'orc_ch3',
        lore: 'At the brink of defeat, an ancient surge of Aether wraps a wounded champion in impervious golden fury.',
    }),
    buildBoonArtifact({
        boonId: 'chain_lightning',
        sourceLabel: 'Relic Boon · Arcane Maze TD',
        discoveryHint: 'Claim Chain Lightning in a Boon Draft or complete Arcane Maze TD.',
        campaignUnlockScenarioId: 'td_arena',
        lore: 'Captured from Stormforge thunderheads, crackling arcs leap from blade to bow across tightly packed enemy cohorts.',
    }),
];

// ==========================================
// 4. QUERY & FILTER HELPERS
// ==========================================

export function getFactionScenarios(faction: CodexFactionEntry): ScenarioConfig[] {
    return faction.campaignScenarioIds
        .map((id) => Scenarios[id])
        .filter((s): s is ScenarioConfig => Boolean(s));
}

export type CodexSearchScope = 'all' | 'factions' | 'units' | 'artifacts';

export const CODEX_QUICK_KEYWORDS: readonly string[] = [
    'Hero',
    'World Boss',
    'Frost',
    'Runeforge',
    'Blight',
    'Siege',
    'Naval',
    'Aether',
];

export interface CodexGlobalSearchResult {
    factions: CodexFactionEntry[];
    units: CodexUnitEntry[];
    artifacts: CodexArtifactEntry[];
    totalCount: number;
    tokens: string[];
}

export function tokenizeSearchQuery(query: string): string[] {
    return Array.from(
        new Set(
            query
                .toLowerCase()
                .split(/[\s,]+/)
                .map((t) => t.trim())
                .filter(Boolean),
        ),
    );
}

function matchesAllTokens(haystack: string, tokens: readonly string[]): boolean {
    if (tokens.length === 0) return true;
    const lower = haystack.toLowerCase();
    return tokens.every((token) => lower.includes(token));
}

export function filterCodexFactions(
    factions: readonly CodexFactionEntry[],
    query: string,
): CodexFactionEntry[] {
    const tokens = tokenizeSearchQuery(query);
    if (tokens.length === 0) return [...factions];
    return factions.filter((f) => {
        const haystack = [
            f.id,
            f.title,
            f.epithet,
            f.capital,
            f.foundingEra,
            f.resourceDoctrine,
            f.overview,
            f.asymmetryHeadline,
            f.campaignActLabel,
            ...f.asymmetryMechanics.map((m) => `${m.name} ${m.effect}`),
            ...f.doctrines.map((d) => `${d.title} ${d.passiveTitle} ${d.passiveDesc} ${d.unitTitle} ${d.lore}`),
            ...f.notableChampions.map((c) => `${c.name} ${c.title} ${c.bio}`),
            ...f.chronicleEras.map((e) => `${e.era} ${e.title} ${e.summary}`),
        ].join(' ');
        return matchesAllTokens(haystack, tokens);
    });
}

export function filterCodexUnits(
    units: readonly CodexUnitEntry[],
    filter: CodexUnitFilter,
): CodexUnitEntry[] {
    const tokens = tokenizeSearchQuery(filter.query);
    return units.filter((u) => {
        if (filter.faction !== 'All' && u.faction !== filter.faction) return false;
        if (filter.role !== 'All' && u.role !== filter.role) return false;
        if (tokens.length === 0) return true;
        const haystack = [
            u.name,
            u.faction,
            CODEX_FACTION_LABELS[u.faction],
            u.role,
            u.tier,
            u.summary,
            u.lore,
            u.tacticalNote,
            ...u.abilities,
            ...u.strongAgainst,
            ...u.weakAgainst,
        ].join(' ');
        return matchesAllTokens(haystack, tokens);
    });
}

export function filterCodexArtifacts(
    artifacts: readonly CodexArtifactEntry[],
    discoveredSet: ReadonlySet<string>,
    filter: CodexArtifactFilter,
): CodexArtifactEntry[] {
    const tokens = tokenizeSearchQuery(filter.query);
    return artifacts.filter((a) => {
        const isDiscovered = discoveredSet.has(a.id);
        if (filter.category !== 'All' && a.category !== filter.category) return false;
        if (filter.status === 'Discovered' && !isDiscovered) return false;
        if (filter.status === 'Undiscovered' && isDiscovered) return false;
        if (tokens.length === 0) return true;
        const haystack = isDiscovered
            ? [
                  a.name,
                  a.category,
                  a.rarity,
                  a.sourceLabel,
                  a.gameplayEffect,
                  a.lore,
                  ...a.statBonuses,
                  ...(a.recipeComponents || []),
              ].join(' ')
            : [a.category, a.rarity, a.sourceLabel, a.discoveryHint, 'sealed', 'undiscovered'].join(' ');
        return matchesAllTokens(haystack, tokens);
    });
}

export function searchCodexGlobal(
    query: string,
    discoveredSet: ReadonlySet<string>,
    scope: CodexSearchScope = 'all',
): CodexGlobalSearchResult {
    const tokens = tokenizeSearchQuery(query);
    const factions =
        scope === 'all' || scope === 'factions'
            ? filterCodexFactions(CODEX_FACTIONS, query)
            : [];
    const units =
        scope === 'all' || scope === 'units'
            ? filterCodexUnits(CODEX_UNITS, { faction: 'All', role: 'All', query })
            : [];
    const artifacts =
        scope === 'all' || scope === 'artifacts'
            ? filterCodexArtifacts(CODEX_ARTIFACTS, discoveredSet, {
                  category: 'All',
                  status: 'All',
                  query,
              })
            : [];

    return {
        factions,
        units,
        artifacts,
        totalCount: factions.length + units.length + artifacts.length,
        tokens,
    };
}

export function getCodexCompletionStats(
    discoveredSet: ReadonlySet<string>,
    completedScenarios: readonly string[],
): CodexCompletionStats {
    const completedSet = new Set(completedScenarios);
    const campaignScenarioIds = new Set<string>();
    for (const faction of CODEX_FACTIONS) {
        for (const id of faction.campaignScenarioIds) {
            if (Scenarios[id]) campaignScenarioIds.add(id);
        }
    }
    let completedChapters = 0;
    campaignScenarioIds.forEach((id) => {
        if (completedSet.has(id)) completedChapters++;
    });

    let discoveredArtifacts = 0;
    for (const artifact of CODEX_ARTIFACTS) {
        if (discoveredSet.has(artifact.id)) discoveredArtifacts++;
    }

    return {
        discoveredArtifacts,
        totalArtifacts: CODEX_ARTIFACTS.length,
        completedChapters,
        totalChapters: campaignScenarioIds.size,
        totalUnits: CODEX_UNITS.length,
        totalFactions: CODEX_FACTIONS.length,
    };
}

export function isLegendaryArtifact(artifact: CodexArtifactEntry): boolean {
    return artifact.rarity === 'Legendary' || artifact.rarity === 'Mythic';
}

export function filterArtifactsBySubTab(
    artifacts: readonly CodexArtifactEntry[],
    subTab: ArtifactSubTabId,
): CodexArtifactEntry[] {
    if (subTab === 'legendary') {
        return artifacts.filter(isLegendaryArtifact);
    }
    if (subTab === 'boons') {
        return artifacts.filter((a) => a.category === 'Relic Boon');
    }
    return [...artifacts];
}

export function getLegendaryArtifactStats(discoveredSet: ReadonlySet<string>): {
    discovered: number;
    total: number;
} {
    const legendary = CODEX_ARTIFACTS.filter(isLegendaryArtifact);
    let discovered = 0;
    for (const a of legendary) {
        if (discoveredSet.has(a.id)) discovered++;
    }
    return { discovered, total: legendary.length };
}

export interface UnitStatBarEntry {
    id: 'hp' | 'damage' | 'armor' | 'range' | 'speed';
    label: string;
    valueText: string;
    pct: number;
}

export interface UnitStatComparison {
    scaleLabel: string;
    effectiveToughness: number;
    bars: UnitStatBarEntry[];
}

export function computeUnitStatComparison(unit: CodexUnitEntry): UnitStatComparison {
    const isBoss = unit.tier === 'World Boss';
    const cohort = CODEX_UNITS.filter((u) => (isBoss ? u.tier === 'World Boss' : u.tier !== 'World Boss'));

    const maxHp = Math.max(1, ...cohort.map((u) => u.stats.hp));
    const maxDamage = Math.max(1, ...cohort.map((u) => u.stats.damage));
    const maxArmor = Math.max(1, ...cohort.map((u) => u.stats.armor));
    const maxRange = Math.max(1, ...CODEX_UNITS.map((u) => u.stats.range));
    const maxSpeed = Math.max(1, ...CODEX_UNITS.map((u) => u.stats.speed));

    const clampPct = (val: number, max: number) => Math.max(6, Math.min(100, Math.round((val / max) * 100)));
    // Armor reduces incoming physical damage (~6% effective durability per point)
    const effectiveToughness = Math.round(unit.stats.hp * (1 + unit.stats.armor * 0.06));

    return {
        scaleLabel: isBoss ? 'World Boss Scale' : 'Standard Army Scale',
        effectiveToughness,
        bars: [
            { id: 'hp', label: 'Vitality', valueText: `${unit.stats.hp} HP`, pct: clampPct(unit.stats.hp, maxHp) },
            { id: 'damage', label: 'Firepower', valueText: `${unit.stats.damage} DMG`, pct: clampPct(unit.stats.damage, maxDamage) },
            { id: 'armor', label: 'Protection', valueText: `${unit.stats.armor} ARM`, pct: clampPct(unit.stats.armor, maxArmor) },
            {
                id: 'range',
                label: 'Reach',
                valueText: unit.stats.range <= 60 ? 'Melee' : `${unit.stats.range} RNG`,
                pct: clampPct(unit.stats.range, maxRange),
            },
            { id: 'speed', label: 'Mobility', valueText: `${unit.stats.speed} SPD`, pct: clampPct(unit.stats.speed, maxSpeed) },
        ],
    };
}

export type ResolvedCodexBookmark =
    | {
          record: CodexBookmarkRecord;
          kind: 'faction';
          faction: CodexFactionEntry;
      }
    | {
          record: CodexBookmarkRecord;
          kind: 'unit';
          unit: CodexUnitEntry;
      }
    | {
          record: CodexBookmarkRecord;
          kind: 'artifact';
          artifact: CodexArtifactEntry;
          discovered: boolean;
      };

/**
 * Resolves persisted bookmark records against the live Codex catalog, dropping
 * any stale or unknown IDs while preserving the stored ordering and artifact
 * discovery state.
 */
export function resolveCodexBookmarks(
    records: readonly CodexBookmarkRecord[],
    discoveredSet: ReadonlySet<string>,
    kindFilter: CodexBookmarkKind | 'all' = 'all',
): ResolvedCodexBookmark[] {
    const resolved: ResolvedCodexBookmark[] = [];
    for (const record of records) {
        if (kindFilter !== 'all' && record.kind !== kindFilter) continue;
        if (record.kind === 'faction') {
            const faction = CODEX_FACTIONS.find((f) => f.id === record.entryId);
            if (faction) {
                resolved.push({ record, kind: 'faction', faction });
            }
        } else if (record.kind === 'unit') {
            const unit = CODEX_UNITS.find((u) => u.id === record.entryId);
            if (unit) {
                resolved.push({ record, kind: 'unit', unit });
            }
        } else if (record.kind === 'artifact') {
            const artifact = CODEX_ARTIFACTS.find((a) => a.id === record.entryId);
            if (artifact) {
                resolved.push({
                    record,
                    kind: 'artifact',
                    artifact,
                    discovered: discoveredSet.has(artifact.id),
                });
            }
        }
    }
    return resolved;
}


