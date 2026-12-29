import { cosmeticRandom } from '../core/DeterministicRandom';
import {
    CAMPAIGN_PACING, aiAttackChance, eligibleFollowUps, isProvinceInOpenAct, nextActReached, provinceTurnIncome,
} from './CampaignPacing';
import { ACTS } from './story/Lore';
import type { FinalChoice, StoryAct } from './story/Lore';
import {
    FINAL_DILEMMA_ID, HOLLOW_THRONE_PROVINCE, epilogueFor, finalThroneDilemma, isFinalChoiceId, newlyClosedActs, pickOmen, turnChronicle,
} from './story/Chronicle';
import type { ChronicleEntry } from './story/Chronicle';
import { DOCTRINES } from './Doctrines';
import {
    MAX_DEPLOYED_RETINUE,
    MAX_RETINUE_ROSTER,
    RECRUITABLE_RETINUE,
    TERRITORY_CHARTERS,
    VETERAN_TRAITS,
    WAR_COUNCIL_UPGRADES,
    computeCouncilModifiers,
    getVeteranCombatRating,
    getVeteranPromotionCost,
    type CouncilModifierSummary,
    type TerritoryCharterId,
    type VeteranTraitId,
} from './RetinueAndCouncil';

export type BiomeType = 'Plains' | 'Forest' | 'Mountain' | 'Coastal' | 'Volcanic' | 'Swamp' | 'Tundra' | 'Corrupted';

export interface ProvinceGarrison {
    unitType: number;
    count: number;
    rank: number; // 0 to 3 (Rank Stars)
}

export type ProvinceBuildingType = 
    | 'gold_mine' 
    | 'sawmill' 
    | 'quarry' 
    | 'marketplace' 
    | 'fortress_walls' 
    | 'ballista_bastion' 
    | 'barracks' 
    | 'archery_range' 
    | 'sanctum' 
    | 'siege_foundry';

export interface ProvinceBuildingDef {
    id: ProvinceBuildingType;
    name: string;
    category: 'Economy' | 'Defense' | 'Military';
    icon: string;
    cost: { gold: number; wood: number; stone: number };
    turnBonus: { gold?: number; wood?: number; stone?: number; glory?: number };
    description: string;
    battlePerk: string;
}

export const BUILDING_CATALOG: Record<ProvinceBuildingType, ProvinceBuildingDef> = {
    gold_mine: {
        id: 'gold_mine',
        name: 'Deep Gold Mine',
        category: 'Economy',
        icon: 'coins',
        cost: { gold: 120, wood: 40, stone: 40 },
        turnBonus: { gold: 60 },
        description: '+60 Gold income per strategic turn.',
        battlePerk: '+200 Starting Gold in RTS matches on this province.'
    },
    sawmill: {
        id: 'sawmill',
        name: 'Sawmill Guild',
        category: 'Economy',
        icon: 'trees',
        cost: { gold: 80, wood: 100, stone: 20 },
        turnBonus: { wood: 50 },
        description: '+50 Wood income per strategic turn.',
        battlePerk: '+200 Starting Wood in RTS matches on this province.'
    },
    quarry: {
        id: 'quarry',
        name: 'Masonry Quarry',
        category: 'Economy',
        icon: 'mountain',
        cost: { gold: 80, wood: 30, stone: 100 },
        turnBonus: { stone: 40 },
        description: '+40 Stone income per strategic turn.',
        battlePerk: '+100 Starting Stone in RTS matches on this province.'
    },
    marketplace: {
        id: 'marketplace',
        name: 'Grand Marketplace',
        category: 'Economy',
        icon: 'shopping-bag',
        cost: { gold: 150, wood: 60, stone: 30 },
        turnBonus: { glory: 25 },
        description: '+25 War Glory tribute per strategic turn.',
        battlePerk: '-15% Mercenary recruit gold cost.'
    },
    fortress_walls: {
        id: 'fortress_walls',
        name: 'Stone Fortress Walls',
        category: 'Defense',
        icon: 'shield',
        cost: { gold: 100, wood: 50, stone: 120 },
        turnBonus: {},
        description: '+35% Auto-Resolve Defense Combat Power.',
        battlePerk: '+500 Town Hall HP & starts with 1 pre-built Guard Tower.'
    },
    ballista_bastion: {
        id: 'ballista_bastion',
        name: 'Ballista Bastion',
        category: 'Defense',
        icon: 'shield-alert',
        cost: { gold: 140, wood: 80, stone: 80 },
        turnBonus: {},
        description: '+50% Province Garrison Auto-Resolve Attack Power.',
        battlePerk: 'Spawns +2 Cannon/Ballista Defense Towers at base.'
    },
    barracks: {
        id: 'barracks',
        name: 'Vanguard Barracks',
        category: 'Military',
        icon: 'sword',
        cost: { gold: 120, wood: 80, stone: 30 },
        turnBonus: {},
        description: 'Houses +3 Footmen in province garrison automatically.',
        battlePerk: 'Spawns +2 Rank-2 Veteran Footmen at match start.'
    },
    archery_range: {
        id: 'archery_range',
        name: 'Sharpshooter Range',
        category: 'Military',
        icon: 'target',
        cost: { gold: 120, wood: 100, stone: 20 },
        turnBonus: {},
        description: 'Houses +3 Archers in province garrison automatically.',
        battlePerk: 'Spawns +2 Rank-2 Veteran Sharpshooters at match start.'
    },
    sanctum: {
        id: 'sanctum',
        name: 'Mage Sanctum',
        category: 'Military',
        icon: 'sparkles',
        cost: { gold: 160, wood: 60, stone: 60 },
        turnBonus: {},
        description: 'Houses +1 Healer/Caster in province garrison automatically.',
        battlePerk: 'Spawns +1 Caster/Priest at match start.'
    },
    siege_foundry: {
        id: 'siege_foundry',
        name: 'Siege Foundry',
        category: 'Military',
        icon: 'hammer',
        cost: { gold: 180, wood: 120, stone: 80 },
        turnBonus: {},
        description: 'Houses +1 Catapult in province garrison automatically.',
        battlePerk: 'Spawns +1 Catapult / Demolisher at match start.'
    }
};

export interface StrategicDilemmaChoice {
    label: string;
    costText?: string;
    effectText: string;
    actionId: string;
}

export interface StrategicDilemma {
    id: string;
    title: string;
    icon: string;
    narrative: string;
    choices: StrategicDilemmaChoice[];
}

export interface GlobalOmen {
    id: string;
    title: string;
    icon: string;
    description: string;
    durationTurns: number;
    goldMultiplier?: number;
    woodMultiplier?: number;
    combatBonusFaction?: number;
    combatBonusMultiplier?: number;
}

export interface ProvinceNode {
    id: string;
    name: string;
    biome: BiomeType;
    owner: number; // 0: Player, 1: Enemy AI
    x: number; // Map X position (px in 1000x600 space)
    y: number; // Map Y position (px in 1000x600 space)
    neighbors: string[]; // Connected province IDs
    garrison: ProvinceGarrison[];
    buildings: ProvinceBuildingType[]; // Max 3 slots
    income: {
        gold: number;
        wood: number;
        stone: number;
        glory: number;
    };
    landmark?: {
        name: string;
        description: string;
        icon: string;
        bonusType: 'armor' | 'wood' | 'gold' | 'glory' | 'xp' | 'mana' | 'health' | 'towerHp';
        bonusValue: number;
    };
    isCapital?: boolean;
    /** Turns left before a freshly captured province pays income (CampaignPacing.pacifyTurns). */
    unrestTurns?: number;
    /** Active War Council territory charter enacted for this province. */
    councilCharter?: TerritoryCharterId | null;
}

export interface VeteranUnit {
    id: string;
    name: string;
    unitType: number;
    rank: number; // 1: Bronze, 2: Silver, 3: Gold
    battlesSurvived: number;
    kills: number;
    /** Whether this squad marches into active battles (max MAX_DEPLOYED_RETINUE). */
    deployed?: boolean;
    /** Assigned battle honor specialization trait. */
    traitId?: VeteranTraitId | null;
    /** Province where this veteran squad was raised. */
    originProvince?: string;
}

export interface PersistentHeroState {
    heroType: number;
    heroName: string;
    level: number;
    xp: number;
    maxXp: number;
    skillPoints: number;
    skill1Rank: number;
    skill2Rank: number;
    skill3Rank: number;
    ultimateRank: number;
    inventory: (string | null)[];
}

const CAMPAIGN_FACTIONS = ['Humans', 'Orcs', 'Undead', 'NightElves'] as const;
type CampaignFaction = typeof CAMPAIGN_FACTIONS[number];
/** Save data comes from localStorage: only accept a known faction before it reaches the UI. */
function isCampaignFaction(value: unknown): value is CampaignFaction {
    return typeof value === 'string' && (CAMPAIGN_FACTIONS as readonly string[]).includes(value);
}

/** Numbers from the localStorage save: anything that is not a finite number falls back to the new-game value. */
function savedNumber(value: unknown, fallback: number): number {
    const n = Number(value);
    return Number.isFinite(n) ? n : fallback;
}

export interface CampaignSaveData {
    turnNumber: number;
    playerFaction: 'Humans' | 'Orcs' | 'Undead' | 'NightElves';
    aiFaction: 'Humans' | 'Orcs' | 'Undead' | 'NightElves';
    warGlory: number;
    treasuryGold: number;
    treasuryWood: number;
    treasuryStone: number;
    provinces: ProvinceNode[];
    unlockedDoctrines: string[];
    veterans: VeteranUnit[];
    heroState: PersistentHeroState;
    activeInvasionProvinceId: string | null;
    pendingCounterAttackProvinceId: string | null;
    activeOmen: GlobalOmen | null;
    activeDilemma: StrategicDilemma | null;
    /** Story act reached (1-3); absent in saves from before the pacing redesign. */
    actReached?: number;
    /** Dilemma choices taken so far (actionIds), for follow-up events. */
    decisions?: string[];
    /** Acts whose closing has been told in the chronicle. */
    actsClosed?: number[];
    /** Whether the dynasty prologue has been shown. */
    prologueSeen?: boolean;
    /** The final Hollow Throne decision, once taken. */
    finalChoice?: FinalChoice['id'] | null;
    /** Unlocked Dynasty War Council chamber upgrades. */
    councilUpgrades?: string[];
}

const STORAGE_KEY = 'rts_world_conquest_save_v1';

export class WorldCampaignManager {
    public turnNumber: number = 1;
    public playerFaction: 'Humans' | 'Orcs' | 'Undead' | 'NightElves' = 'Humans';
    public aiFaction: 'Humans' | 'Orcs' | 'Undead' | 'NightElves' = 'Undead';
    public warGlory: number = 100;
    public treasuryGold: number = 400;
    public treasuryWood: number = 300;
    public treasuryStone: number = 100;

    public provinces: Map<string, ProvinceNode> = new Map();
    public unlockedDoctrines: Set<string> = new Set();
    public councilUpgrades: Set<string> = new Set();
    public veterans: VeteranUnit[] = [];
    public heroState: PersistentHeroState = {
        heroType: 15,
        heroName: 'Lord Halric',
        level: 1,
        xp: 0,
        maxXp: 200,
        skillPoints: 1,
        skill1Rank: 0,
        skill2Rank: 0,
        skill3Rank: 0,
        ultimateRank: 0,
        inventory: ['potion_health', null, null, null, null, null]
    };

    public activeInvasionProvinceId: string | null = null;
    public pendingCounterAttackProvinceId: string | null = null;
    public activeOmen: GlobalOmen | null = null;
    public activeDilemma: StrategicDilemma | null = null;
    /** Highest story act opened so far; provinces of later acts cannot be contested yet. */
    public actReached: number = 1;
    /** Dilemma choices taken so far (actionIds). */
    public decisions: Set<string> = new Set();
    /** Acts whose closing hook has already been told in the chronicle. */
    public actsClosed: Set<number> = new Set();
    /** Whether the dynasty prologue has been shown for this campaign. */
    public prologueSeen: boolean = false;
    /** The final Hollow Throne decision, once taken. */
    public finalChoice: FinalChoice['id'] | null = null;
    private nextVeteranId: number = 3;

    private createVeteranId(): string {
        return `vet_${this.nextVeteranId++}`;
    }

    private syncNextVeteranId(): void {
        let maxNum = 2;
        for (const v of this.veterans) {
            const m = /^vet_(\d+)$/.exec(v.id);
            if (m) {
                const n = parseInt(m[1], 10);
                if (Number.isFinite(n) && n > maxNum) maxNum = n;
            }
        }
        this.nextVeteranId = maxNum + 1;
    }

    constructor() {
        if (this.hasSavedCampaign()) {
            this.loadCampaign();
        } else {
            this.initDefaultWorld();
        }
    }

    public hasSavedCampaign(): boolean {
        return !!localStorage.getItem(STORAGE_KEY);
    }

    public initDefaultWorld(playerFaction: 'Humans' | 'Orcs' | 'Undead' | 'NightElves' = 'Humans', heroType: number = 15) {
        this.turnNumber = 1;
        this.actReached = 1;
        this.decisions.clear();
        this.actsClosed.clear();
        this.prologueSeen = false;
        this.finalChoice = null;
        this.playerFaction = playerFaction;
        this.aiFaction = playerFaction === 'Undead' ? 'Humans' : 'Undead';
        this.warGlory = 100;
        this.treasuryGold = 500;
        this.treasuryWood = 400;
        this.treasuryStone = 150;
        this.unlockedDoctrines.clear();
        this.councilUpgrades.clear();
        this.veterans = [
            {
                id: 'vet_1',
                name: 'Royal Footman Veteran',
                unitType: 0,
                rank: 1,
                battlesSurvived: 1,
                kills: 4,
                deployed: true,
                traitId: 'vanguard_plate',
                originProvince: 'Dawnmere Heartland',
            },
            {
                id: 'vet_2',
                name: 'Sharpshooter Vanguard',
                unitType: 2,
                rank: 1,
                battlesSurvived: 1,
                kills: 6,
                deployed: true,
                traitId: 'keen_volley',
                originProvince: 'Whispering Woods',
            },
        ];
        this.syncNextVeteranId();

        this.heroState = {
            heroType,
            heroName: heroType === 15 ? 'King Halric' : (heroType === 21 ? 'Paladin Aldric' : (heroType === 28 ? 'Aethermage Vessaran' : (heroType === 34 ? 'Stormseer Korvath' : 'Commander'))),
            level: 1,
            xp: 0,
            maxXp: 200,
            skillPoints: 1,
            skill1Rank: 0,
            skill2Rank: 0,
            skill3Rank: 0,
            ultimateRank: 0,
            inventory: ['potion_health', 'boots_speed', null, null, null, null]
        };

        this.provinces.clear();

        const defaultNodes: ProvinceNode[] = [
            // Row 1 (West / Player Heartland)
            {
                id: 'p_sunstrider',
                name: 'Dawnmere Heartland',
                biome: 'Plains',
                owner: 0,
                x: 120,
                y: 300,
                neighbors: ['p_whispering_woods', 'p_silverstrand', 'p_ironcrag'],
                garrison: [{ unitType: 0, count: 4, rank: 1 }, { unitType: 2, count: 3, rank: 1 }],
                buildings: ['gold_mine', 'barracks'],
                income: { gold: 120, wood: 80, stone: 40, glory: 20 },
                landmark: { name: 'Grand Citadel of Dawn', description: '+20% global starting population supply and farm output.', icon: 'crown', bonusType: 'gold', bonusValue: 20 },
                isCapital: true
            },
            {
                id: 'p_whispering_woods',
                name: 'Whispering Woods',
                biome: 'Forest',
                owner: 0,
                x: 240,
                y: 150,
                neighbors: ['p_sunstrider', 'p_ancient_grove', 'p_ironcrag'],
                garrison: [{ unitType: 2, count: 4, rank: 1 }],
                buildings: ['sawmill'],
                income: { gold: 60, wood: 140, stone: 20, glory: 15 },
                landmark: { name: 'Ancient Lumber Mills', description: '+50 Wood tribute per strategic turn.', icon: 'trees', bonusType: 'wood', bonusValue: 50 }
            },
            {
                id: 'p_silverstrand',
                name: 'Silverstrand Coast',
                biome: 'Coastal',
                owner: 0,
                x: 220,
                y: 460,
                neighbors: ['p_sunstrider', 'p_serpent_isle', 'p_shadowmire'],
                garrison: [{ unitType: 0, count: 3, rank: 1 }, { unitType: 49, count: 1, rank: 1 }],
                buildings: ['marketplace'],
                income: { gold: 140, wood: 60, stone: 30, glory: 15 },
                landmark: { name: 'Harbor of Tides', description: 'Unlocks Naval Transport & War Frigates in adjacent invasions.', icon: 'anchor', bonusType: 'gold', bonusValue: 40 }
            },

            // Row 2 (Central Frontiers)
            {
                id: 'p_ironcrag',
                name: 'Ironcrag Foothills',
                biome: 'Mountain',
                owner: 0,
                x: 360,
                y: 280,
                neighbors: ['p_sunstrider', 'p_whispering_woods', 'p_stormforge', 'p_bloodgorge'],
                garrison: [{ unitType: 0, count: 5, rank: 1 }, { unitType: 22, count: 1, rank: 1 }],
                buildings: ['quarry', 'fortress_walls'],
                income: { gold: 80, wood: 40, stone: 120, glory: 20 },
                landmark: { name: 'Dwarven Deep Quarry', description: '+20% Armor to all melee infantry.', icon: 'shield', bonusType: 'armor', bonusValue: 20 }
            },
            {
                id: 'p_ancient_grove',
                name: 'Ancient Moon-Grove',
                biome: 'Forest',
                owner: 1,
                x: 420,
                y: 110,
                neighbors: ['p_whispering_woods', 'p_frostpeak', 'p_stormforge'],
                garrison: [{ unitType: 84, count: 6, rank: 1 }, { unitType: 88, count: 3, rank: 1 }],
                buildings: ['archery_range'],
                income: { gold: 70, wood: 150, stone: 30, glory: 25 },
                landmark: { name: 'Font of Aurelia', description: 'Restores +15 HP/s to all friendly units within friendly borders.', icon: 'moon', bonusType: 'health', bonusValue: 15 }
            },
            {
                id: 'p_shadowmire',
                name: 'Shadowmire Marshes',
                biome: 'Swamp',
                owner: 1,
                x: 390,
                y: 480,
                neighbors: ['p_silverstrand', 'p_bloodgorge', 'p_serpent_isle'],
                garrison: [{ unitType: 83, count: 6, rank: 1 }, { unitType: 86, count: 2, rank: 1 }],
                buildings: ['sanctum'],
                income: { gold: 90, wood: 90, stone: 30, glory: 20 },
                landmark: { name: 'Witchweed Bog', description: 'Reduces enemy army invasion movement speed by 25%.', icon: 'zap', bonusType: 'mana', bonusValue: 25 }
            },

            // Row 3 (Mid-Empire Strategic Chokepoints)
            {
                id: 'p_stormforge',
                name: 'Stormforge Plateau',
                biome: 'Mountain',
                owner: 1,
                x: 550,
                y: 200,
                neighbors: ['p_ancient_grove', 'p_ironcrag', 'p_frostpeak', 'p_dragonreach'],
                garrison: [{ unitType: 87, count: 4, rank: 2 }, { unitType: 86, count: 3, rank: 2 }],
                buildings: ['quarry', 'ballista_bastion'],
                income: { gold: 100, wood: 60, stone: 140, glory: 35 },
                landmark: { name: 'Arcane Leyline Spire', description: '+30% Hero XP gain in all tactical encounters.', icon: 'sparkles', bonusType: 'xp', bonusValue: 30 }
            },
            {
                id: 'p_bloodgorge',
                name: 'Bloodgorge Canyon',
                biome: 'Corrupted',
                owner: 1,
                x: 530,
                y: 380,
                neighbors: ['p_ironcrag', 'p_shadowmire', 'p_dragonreach', 'p_grimhold'],
                garrison: [{ unitType: 0, count: 6, rank: 2 }, { unitType: 2, count: 4, rank: 2 }],
                buildings: ['barracks'],
                income: { gold: 110, wood: 70, stone: 80, glory: 30 },
                landmark: { name: 'War Drums of Slaughter', description: '+15% Attack Speed to all combat units.', icon: 'swords', bonusType: 'glory', bonusValue: 15 }
            },
            {
                id: 'p_serpent_isle',
                name: 'Serpent\'s Reef',
                biome: 'Coastal',
                owner: 1,
                x: 480,
                y: 540,
                neighbors: ['p_silverstrand', 'p_shadowmire', 'p_emerald_sanctuary'],
                garrison: [{ unitType: 91, count: 3, rank: 2 }, { unitType: 60, count: 2, rank: 2 }],
                buildings: ['gold_mine'],
                income: { gold: 160, wood: 50, stone: 40, glory: 25 },
                landmark: { name: 'Pearl of the Deep Kraken', description: '+50 Gold tribute per turn and water walking mobility.', icon: 'anchor', bonusType: 'gold', bonusValue: 50 }
            },

            // Row 4 (East / Enemy Strongholds)
            {
                id: 'p_frostpeak',
                name: 'Frostpeak Highlands',
                biome: 'Tundra',
                owner: 1,
                x: 700,
                y: 120,
                neighbors: ['p_ancient_grove', 'p_stormforge', 'p_blighted_citadel'],
                garrison: [{ unitType: 88, count: 8, rank: 2 }, { unitType: 87, count: 4, rank: 2 }],
                buildings: ['fortress_walls', 'archery_range'],
                income: { gold: 90, wood: 80, stone: 110, glory: 40 },
                landmark: { name: 'Glacial Vault', description: 'Slows attacker units by 20% when defending.', icon: 'snowflake', bonusType: 'health', bonusValue: 20 }
            },
            {
                id: 'p_dragonreach',
                name: 'Dragonreach Caldera',
                biome: 'Volcanic',
                owner: 1,
                x: 720,
                y: 280,
                neighbors: ['p_stormforge', 'p_bloodgorge', 'p_blighted_citadel', 'p_grimhold'],
                garrison: [{ unitType: 89, count: 4, rank: 3 }, { unitType: 0, count: 6, rank: 2 }],
                buildings: ['gold_mine', 'siege_foundry'],
                income: { gold: 120, wood: 60, stone: 90, glory: 50 },
                landmark: { name: 'Dragon Nether-Roost', description: 'Attacks deal +15 Fire Splash Damage.', icon: 'flame', bonusType: 'glory', bonusValue: 50 }
            },
            {
                id: 'p_grimhold',
                name: 'Grimhold Bastion',
                biome: 'Mountain',
                owner: 1,
                x: 690,
                y: 440,
                neighbors: ['p_bloodgorge', 'p_dragonreach', 'p_emerald_sanctuary', 'p_blighted_citadel'],
                garrison: [{ unitType: 90, count: 5, rank: 2 }, { unitType: 22, count: 2, rank: 2 }],
                buildings: ['fortress_walls', 'ballista_bastion'],
                income: { gold: 100, wood: 80, stone: 150, glory: 35 },
                landmark: { name: 'Blackstone Bastion', description: '+40% Tower HP and defensive armor.', icon: 'shield-alert', bonusType: 'towerHp', bonusValue: 40 }
            },
            {
                id: 'p_emerald_sanctuary',
                name: 'Emerald Sanctuary',
                biome: 'Forest',
                owner: 1,
                x: 650,
                y: 550,
                neighbors: ['p_serpent_isle', 'p_grimhold'],
                garrison: [{ unitType: 85, count: 8, rank: 2 }, { unitType: 40, count: 1, rank: 2 }],
                buildings: ['sanctum', 'sawmill'],
                income: { gold: 110, wood: 160, stone: 50, glory: 30 },
                landmark: { name: 'Sanctuary of Life', description: '+25 HP/s healing and +1 bonus hero consumable charge.', icon: 'heart', bonusType: 'health', bonusValue: 25 }
            },

            // Enemy Capital Citadel
            {
                id: 'p_blighted_citadel',
                name: 'Obsidian Necropolis',
                biome: 'Corrupted',
                owner: 1,
                x: 880,
                y: 280,
                neighbors: ['p_frostpeak', 'p_dragonreach', 'p_grimhold'],
                garrison: [{ unitType: 0, count: 10, rank: 3 }, { unitType: 2, count: 6, rank: 3 }, { unitType: 90, count: 4, rank: 3 }],
                buildings: ['fortress_walls', 'ballista_bastion', 'siege_foundry'],
                income: { gold: 200, wood: 150, stone: 150, glory: 80 },
                landmark: { name: 'Throne of the Damned', description: 'Enemy Citadel. Conquer to achieve total World Conquest!', icon: 'skull', bonusType: 'glory', bonusValue: 100 },
                isCapital: true
            }
        ];

        for (const n of defaultNodes) {
            this.provinces.set(n.id, n);
        }

        this.saveCampaign();
    }

    public saveCampaign() {
        const data: CampaignSaveData = {
            turnNumber: this.turnNumber,
            playerFaction: this.playerFaction,
            aiFaction: this.aiFaction,
            warGlory: this.warGlory,
            treasuryGold: this.treasuryGold,
            treasuryWood: this.treasuryWood,
            treasuryStone: this.treasuryStone,
            provinces: Array.from(this.provinces.values()),
            unlockedDoctrines: Array.from(this.unlockedDoctrines),
            veterans: this.veterans,
            heroState: this.heroState,
            activeInvasionProvinceId: this.activeInvasionProvinceId,
            pendingCounterAttackProvinceId: this.pendingCounterAttackProvinceId,
            activeOmen: this.activeOmen,
            activeDilemma: this.activeDilemma,
            actReached: this.actReached,
            decisions: Array.from(this.decisions),
            actsClosed: Array.from(this.actsClosed),
            prologueSeen: this.prologueSeen,
            finalChoice: this.finalChoice,
            councilUpgrades: Array.from(this.councilUpgrades)
        };
        localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    }

    public loadCampaign(): boolean {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (!raw) return false;
        try {
            const data: CampaignSaveData = JSON.parse(raw);
            this.turnNumber = savedNumber(data.turnNumber, 1);
            this.playerFaction = isCampaignFaction(data.playerFaction) ? data.playerFaction : 'Humans';
            this.aiFaction = isCampaignFaction(data.aiFaction) ? data.aiFaction : 'Undead';
            this.warGlory = savedNumber(data.warGlory, 100);
            this.treasuryGold = savedNumber(data.treasuryGold, 500);
            this.treasuryWood = savedNumber(data.treasuryWood, 400);
            this.treasuryStone = savedNumber(data.treasuryStone, 150);
            this.provinces.clear();
            for (const p of data.provinces) {
                if (!p.buildings) p.buildings = [];
                if (p.councilCharter && !(p.councilCharter in TERRITORY_CHARTERS)) {
                    p.councilCharter = null;
                }
                this.provinces.set(p.id, p);
            }
            this.unlockedDoctrines = new Set(data.unlockedDoctrines || []);
            this.councilUpgrades = new Set(
                Array.isArray(data.councilUpgrades)
                    ? data.councilUpgrades.filter((id) => typeof id === 'string' && id in WAR_COUNCIL_UPGRADES)
                    : [],
            );
            this.veterans = Array.isArray(data.veterans) ? data.veterans : [];
            let deployedSeen = 0;
            for (const v of this.veterans) {
                if (v.deployed === undefined) {
                    v.deployed = deployedSeen < MAX_DEPLOYED_RETINUE;
                }
                if (v.deployed) deployedSeen++;
                if (v.traitId && !(v.traitId in VETERAN_TRAITS)) {
                    v.traitId = null;
                }
            }
            this.syncNextVeteranId();
            this.heroState = data.heroState;
            this.activeInvasionProvinceId = data.activeInvasionProvinceId;
            this.pendingCounterAttackProvinceId = data.pendingCounterAttackProvinceId;
            this.activeOmen = data.activeOmen || null;
            this.activeDilemma = data.activeDilemma || null;
            const savedAct = Math.trunc(savedNumber(data.actReached, 1));
            this.actReached = Math.min(ACTS.length, Math.max(1, savedAct));
            this.decisions = new Set(Array.isArray(data.decisions) ? data.decisions.filter(d => typeof d === 'string') : []);
            this.actsClosed = new Set(Array.isArray(data.actsClosed) ? data.actsClosed.filter(n => ACTS.some(a => a.number === n)) : []);
            // Saves from before the chronicle: a campaign already under way has had its opening.
            this.prologueSeen = typeof data.prologueSeen === 'boolean' ? data.prologueSeen : this.turnNumber > 1;
            this.finalChoice = isFinalChoiceId(data.finalChoice) ? data.finalChoice : null;
            return true;
        } catch (e) {
            console.error('Failed to load campaign save:', e);
            try {
                localStorage.setItem(`${STORAGE_KEY}_corrupt_backup`, raw);
            } catch {
                // Storage quota may be exceeded
            }
            this.initDefaultWorld();
            return false;
        }
    }

    public resetCampaign() {
        localStorage.removeItem(STORAGE_KEY);
        this.initDefaultWorld(this.playerFaction, this.heroState.heroType);
    }

    // --- MODULAR PROVINCE INFRASTRUCTURE (3 SLOTS) ---
    public buildProvinceInfrastructure(provinceId: string, buildingType: ProvinceBuildingType): boolean {
        const prov = this.provinces.get(provinceId);
        if (!prov || prov.owner !== 0) return false;
        if (!prov.buildings) prov.buildings = [];
        if (prov.buildings.length >= 3) return false;

        const def = BUILDING_CATALOG[buildingType];
        if (!def) return false;

        if (this.treasuryGold < def.cost.gold || this.treasuryWood < def.cost.wood || this.treasuryStone < def.cost.stone) {
            return false;
        }

        this.treasuryGold -= def.cost.gold;
        this.treasuryWood -= def.cost.wood;
        this.treasuryStone -= def.cost.stone;

        prov.buildings.push(buildingType);

        // Immediate garrison expansion if military structure
        if (buildingType === 'barracks') {
            const existing = prov.garrison.find(g => g.unitType === 0);
            if (existing) existing.count += 3;
            else prov.garrison.push({ unitType: 0, count: 3, rank: 1 });
        } else if (buildingType === 'archery_range') {
            const existing = prov.garrison.find(g => g.unitType === 2);
            if (existing) existing.count += 3;
            else prov.garrison.push({ unitType: 2, count: 3, rank: 1 });
        } else if (buildingType === 'sanctum') {
            const existing = prov.garrison.find(g => g.unitType === 6);
            if (existing) existing.count += 1;
            else prov.garrison.push({ unitType: 6, count: 1, rank: 1 });
        } else if (buildingType === 'siege_foundry') {
            const existing = prov.garrison.find(g => g.unitType === 13);
            if (existing) existing.count += 1;
            else prov.garrison.push({ unitType: 13, count: 1, rank: 1 });
        }

        this.saveCampaign();
        return true;
    }

    public demolishProvinceBuilding(provinceId: string, slotIndex: number): boolean {
        const prov = this.provinces.get(provinceId);
        if (!prov || prov.owner !== 0 || !prov.buildings || slotIndex < 0 || slotIndex >= prov.buildings.length) {
            return false;
        }

        const bType = prov.buildings[slotIndex];
        const def = BUILDING_CATALOG[bType];
        if (def) {
            // 50% salvage refund
            this.treasuryGold += Math.round(def.cost.gold * 0.5);
            this.treasuryWood += Math.round(def.cost.wood * 0.5);
            this.treasuryStone += Math.round(def.cost.stone * 0.5);
        }

        prov.buildings.splice(slotIndex, 1);
        this.saveCampaign();
        return true;
    }

    // --- COMBAT POWER MATRIX & AUTO-RESOLVE ---
    public calculateCombatPower(sourceProvince: ProvinceNode, targetProvince: ProvinceNode, isDefending: boolean = false): {
        attackerPower: number;
        defenderPower: number;
        winChance: number;
        attackerLossRatio: number;
        defenderLossRatio: number;
        description: string;
    } {
        const getUnitValue = (unitType: number, rank: number) => {
            let base = 25;
            if (unitType === 0 || unitType === 3) base = 20; // Footman / Grunt
            else if (unitType === 2 || unitType === 84) base = 24; // Archer / Marksman
            else if (unitType === 8 || unitType === 88) base = 42; // Cavalry / Moonstalker
            else if (unitType === 6 || unitType === 86) base = 38; // Healer / Druid
            else if (unitType === 13 || unitType === 90) base = 55; // Catapult / Demolisher
            else if (unitType === 21 || unitType === 28 || unitType === 34 || unitType === 36 || unitType === 40) base = 85; // Hero / Giant
            const rankMultiplier = rank === 3 ? 1.75 : (rank === 2 ? 1.35 : 1.0);
            return base * rankMultiplier;
        };

        // 1. Calculate Attacker Power
        let attackerPower = 0;
        const attackerGarrison = isDefending ? targetProvince.garrison : sourceProvince.garrison;
        for (const g of attackerGarrison) {
            attackerPower += getUnitValue(g.unitType, g.rank) * g.count;
        }

        // Add Hero, Deployed Retinue & War Council bonuses if player is attacking
        const council = this.getCouncilSummary();
        if (!isDefending) {
            attackerPower += 80 + ((this.heroState.level + council.heroBonusLevels) * 25);
            for (const v of this.getDeployedVeterans()) {
                attackerPower += getVeteranCombatRating(v.unitType, v.rank, v.traitId);
            }
            attackerPower += council.autoResolvePowerBonus;
            if (this.unlockedDoctrines.has('log_veteran_drill')) attackerPower *= 1.2;
        } else {
            // AI Attacking bonus based on turn number
            attackerPower *= (1 + this.turnNumber * CAMPAIGN_PACING.aiPowerPerTurn);
        }

        // 2. Calculate Defender Power
        let defenderPower = 0;
        const defenderGarrison = isDefending ? sourceProvince.garrison : targetProvince.garrison;
        const defenderProv = isDefending ? sourceProvince : targetProvince;

        for (const g of defenderGarrison) {
            defenderPower += getUnitValue(g.unitType, g.rank) * g.count;
        }

        // Defender Infrastructure & Territory Charter Buffs
        if (defenderProv.buildings) {
            for (const b of defenderProv.buildings) {
                if (b === 'fortress_walls') defenderPower += 130;
                if (b === 'ballista_bastion') defenderPower += 160;
            }
        }
        if (defenderProv.owner === 0 && defenderProv.councilCharter) {
            const charter = TERRITORY_CHARTERS[defenderProv.councilCharter];
            if (charter) defenderPower += charter.defensePowerBonus;
        }
        if (isDefending) {
            for (const v of this.getDeployedVeterans()) {
                defenderPower += Math.round(getVeteranCombatRating(v.unitType, v.rank, v.traitId) * 0.75);
            }
            defenderPower += Math.round(council.autoResolvePowerBonus * 0.75);
        }

        // Landmark & Biome Defense Bonuses
        if (defenderProv.landmark) defenderPower += 50;
        if (defenderProv.biome === 'Mountain' || defenderProv.biome === 'Forest') defenderPower *= 1.15;
        if (defenderProv.isCapital) defenderPower += 200;

        // Active Global Omen combat modifier
        if (this.activeOmen && this.activeOmen.combatBonusMultiplier) {
            if (this.activeOmen.combatBonusFaction === 0 && !isDefending) attackerPower *= this.activeOmen.combatBonusMultiplier;
            else if (this.activeOmen.combatBonusFaction === 1 && isDefending) attackerPower *= this.activeOmen.combatBonusMultiplier;
        }

        const totalPower = attackerPower + defenderPower;
        const winChance = totalPower > 0 ? attackerPower / totalPower : 0.5;

        // Casualty Projections
        let attackerLossRatio: number;
        let defenderLossRatio: number;

        let description: string;
        if (winChance >= 0.78) {
            description = 'Decisive Victory';
            attackerLossRatio = 0.08;
            defenderLossRatio = 0.85;
        } else if (winChance >= 0.60) {
            description = 'Favorable Advantage';
            attackerLossRatio = 0.20;
            defenderLossRatio = 0.65;
        } else if (winChance >= 0.45) {
            description = 'Contested Battle';
            attackerLossRatio = 0.40;
            defenderLossRatio = 0.40;
        } else if (winChance >= 0.25) {
            description = 'Pyrrhic / Hazardous';
            attackerLossRatio = 0.65;
            defenderLossRatio = 0.25;
        } else {
            description = 'Crushing Defeat';
            attackerLossRatio = 0.85;
            defenderLossRatio = 0.10;
        }

        return {
            attackerPower: Math.round(attackerPower),
            defenderPower: Math.round(defenderPower),
            winChance: Math.round(winChance * 100) / 100,
            attackerLossRatio,
            defenderLossRatio,
            description
        };
    }

    public autoResolveInvasion(sourceProvinceId: string, targetProvinceId: string, isDefending: boolean = false): {
        victory: boolean;
        summary: string;
        gloryGained: number;
        goldGained: number;
    } {
        const source = this.provinces.get(sourceProvinceId);
        const target = this.provinces.get(targetProvinceId);
        if (!source || !target) return { victory: false, summary: 'Invalid provinces', gloryGained: 0, goldGained: 0 };

        const matrix = this.calculateCombatPower(source, target, isDefending);
        const roll = cosmeticRandom();
        const won = roll < matrix.winChance;

        let gloryGained = 0;
        let goldGained = 0;

        const applyGarrisonLosses = (garrison: ProvinceGarrison[], lossRatio: number): ProvinceGarrison[] => {
            const surviveRatio = Math.max(0.15, 1 - Math.max(0, Math.min(0.9, lossRatio)));
            return garrison
                .map(g => ({ ...g, count: Math.max(0, Math.round(g.count * surviveRatio)) }))
                .filter(g => g.count > 0);
        };

        if (won) {
            if (!isDefending) {
                // Player captured target province
                target.owner = 0;
                gloryGained = target.isCapital ? 150 : 60;
                goldGained = target.income.gold * CAMPAIGN_PACING.captureLootScale;
                this.warGlory += gloryGained;
                this.treasuryGold += goldGained;
                this.treasuryWood += target.income.wood * CAMPAIGN_PACING.captureLootScale;
                target.unrestTurns = CAMPAIGN_PACING.pacifyTurns;
                this.offerFinalChoiceIfDue();

                // Apply attacker casualties to staging garrison and leave victorious detachment
                source.garrison = applyGarrisonLosses(source.garrison, matrix.attackerLossRatio * 0.5);
                if (source.garrison.length === 0) {
                    source.garrison = [{ unitType: 0, count: 2, rank: 1 }];
                }
                const survivingFoot = Math.max(1, Math.round(4 * (1 - matrix.attackerLossRatio * 0.6)));
                const survivingArch = Math.max(1, Math.round(2 * (1 - matrix.attackerLossRatio * 0.6)));
                target.garrison = [
                    { unitType: 0, count: survivingFoot, rank: 1 },
                    { unitType: 2, count: survivingArch, rank: 1 }
                ];

                // Hero XP Gain
                this.heroState.xp += 120;
                if (this.heroState.xp >= this.heroState.maxXp && this.heroState.level < 10) {
                    this.heroState.level++;
                    this.heroState.skillPoints++;
                    this.heroState.xp -= this.heroState.maxXp;
                    this.heroState.maxXp = Math.round(this.heroState.maxXp * 1.5);
                }

                // Veteran promotions (deployed squads earn combat experience & Dynasty Standard glory)
                for (const v of this.getDeployedVeterans()) {
                    v.battlesSurvived++;
                    v.kills += 4;
                    if (v.battlesSurvived >= 3 && v.rank < 2) v.rank = 2;
                    if (v.battlesSurvived >= 6 && v.rank < 3) v.rank = 3;
                    if (v.traitId === 'royal_banner') {
                        gloryGained += 15;
                        this.warGlory += 15;
                    }
                }
            } else {
                // Player successfully repelled AI defense
                gloryGained = 40;
                goldGained = 100;
                this.warGlory += gloryGained;
                this.treasuryGold += goldGained;
                source.garrison = applyGarrisonLosses(source.garrison, matrix.defenderLossRatio);
                if (source.garrison.length === 0) {
                    source.garrison = [{ unitType: 0, count: 2, rank: 1 }];
                }
            }
        } else {
            if (isDefending) {
                // Player lost defensive province
                source.owner = 1;
                source.garrison = [{ unitType: 0, count: 6, rank: 2 }];
            } else {
                // Failed assault inflicts attacker casualties on staging province & chips defender
                source.garrison = applyGarrisonLosses(source.garrison, matrix.attackerLossRatio);
                if (source.garrison.length === 0) {
                    source.garrison = [{ unitType: 0, count: 1, rank: 1 }];
                }
                target.garrison = applyGarrisonLosses(target.garrison, matrix.defenderLossRatio);
            }
        }

        this.activeInvasionProvinceId = null;
        this.pendingCounterAttackProvinceId = null;
        this.saveCampaign();

        const summary = won 
            ? `⚔️ Auto-Resolve VICTORY! Our forces captured ${target.name} (${matrix.description}). Awarded +${gloryGained} Glory & +${goldGained} Gold.`
            : `💀 Auto-Resolve DEFEAT! Assault on ${target.name} was repelled by fortified enemy lines.`;

        return { victory: won, summary, gloryGained, goldGained };
    }

    // --- STRATEGIC TURN RESOLUTION & DILEMMAS ---
    public endStrategicTurn(): {
        goldGained: number;
        woodGained: number;
        stoneGained: number;
        gloryGained: number;
        aiAttackProvince: ProvinceNode | null;
        dilemma: StrategicDilemma | null;
        omen: GlobalOmen | null;
        /** The act that opened at the end of this turn, if any (for the chronicle screen). */
        actOpened: StoryAct | null;
        /** Acts whose last province fell, told for the first time this turn. */
        actsClosed: StoryAct[];
        /** Ysolde's page for this turn. */
        chronicle: ChronicleEntry;
    } {
        const endedTurn = this.turnNumber;
        let omenIsNew = false;
        let goldGained = 0;
        let woodGained = 0;
        let stoneGained = 0;
        let gloryGained = 0;

        const council = this.getCouncilSummary();
        const incomeMult = (this.unlockedDoctrines.has('fort_imperial_tribute') ? 1.35 : 1.0) + council.tributeBonusPct;

        for (const prov of this.provinces.values()) {
            if (prov.owner === 0) {
                // Freshly conquered lands pay nothing while they are pacified.
                if (prov.unrestTurns && prov.unrestTurns > 0) {
                    prov.unrestTurns--;
                    continue;
                }
                const base = provinceTurnIncome(prov.income);
                let pGold = base.gold;
                let pWood = base.wood;
                let pStone = base.stone;
                let pGlory = base.glory;

                // Add provincial building turn bonuses
                if (prov.buildings) {
                    for (const b of prov.buildings) {
                        const bDef = BUILDING_CATALOG[b];
                        if (bDef && bDef.turnBonus) {
                            if (bDef.turnBonus.gold) pGold += bDef.turnBonus.gold;
                            if (bDef.turnBonus.wood) pWood += bDef.turnBonus.wood;
                            if (bDef.turnBonus.stone) pStone += bDef.turnBonus.stone;
                            if (bDef.turnBonus.glory) pGlory += bDef.turnBonus.glory;
                        }
                    }
                }

                // Add Territory War Council Charter turn bonuses
                if (prov.councilCharter) {
                    const charter = TERRITORY_CHARTERS[prov.councilCharter];
                    if (charter) {
                        pGold += charter.turnGoldBonus;
                        pWood += charter.turnWoodBonus;
                        pStone += charter.turnStoneBonus;
                        pGlory += charter.turnGloryBonus;
                    }
                }

                goldGained += Math.round(pGold * incomeMult);
                woodGained += Math.round(pWood * incomeMult);
                stoneGained += Math.round(pStone * incomeMult);
                gloryGained += Math.round(pGlory * incomeMult);
            }
        }
        gloryGained += council.gloryPerTurn;

        // Apply active omen modifiers
        if (this.activeOmen) {
            if (this.activeOmen.goldMultiplier) goldGained = Math.round(goldGained * this.activeOmen.goldMultiplier);
            if (this.activeOmen.woodMultiplier) woodGained = Math.round(woodGained * this.activeOmen.woodMultiplier);
            this.activeOmen.durationTurns--;
            if (this.activeOmen.durationTurns <= 0) this.activeOmen = null;
        } else if (cosmeticRandom() < 0.35) {
            // A new omen of the Dimming (a fresh copy: its duration counts down in place).
            this.activeOmen = pickOmen(cosmeticRandom());
            omenIsNew = true;
        }

        this.treasuryGold += goldGained;
        this.treasuryWood += woodGained;
        this.treasuryStone += stoneGained;
        this.warGlory += gloryGained;
        this.turnNumber++;

        // AI Strategic Routine: Builds infrastructure in its own territories
        for (const prov of this.provinces.values()) {
            if (prov.owner === 1 && (!prov.buildings || prov.buildings.length < 3) && cosmeticRandom() < 0.4) {
                if (!prov.buildings) prov.buildings = [];
                const aiChoices: ProvinceBuildingType[] = ['fortress_walls', 'ballista_bastion', 'barracks', 'archery_range', 'gold_mine'];
                const b = aiChoices[Math.floor(cosmeticRandom() * aiChoices.length)];
                if (!prov.buildings.includes(b)) prov.buildings.push(b);
            }
        }

        // AI Counter-Invasion Assessment
        let aiAttackProvince: ProvinceNode | null = null;
        const vulnerablePlayerProvinces: ProvinceNode[] = [];

        for (const prov of this.provinces.values()) {
            if (prov.owner === 0) {
                const hasEnemyNeighbor = prov.neighbors.some(nId => {
                    const n = this.provinces.get(nId);
                    return n && n.owner === 1;
                });
                if (hasEnemyNeighbor) {
                    vulnerablePlayerProvinces.push(prov);
                }
            }
        }

        const attackChance = aiAttackChance(this.turnNumber);
        if (vulnerablePlayerProvinces.length > 0 && cosmeticRandom() < attackChance) {
            aiAttackProvince = vulnerablePlayerProvinces[Math.floor(cosmeticRandom() * vulnerablePlayerProvinces.length)];
            this.pendingCounterAttackProvinceId = aiAttackProvince.id;
        } else {
            this.pendingCounterAttackProvinceId = null;
        }

        // Story acts: open the next act once the current one is won and its turn has come.
        const previousAct = this.actReached;
        this.actReached = nextActReached(this.actReached, this.turnNumber, id => this.provinces.get(id)?.owner === 0);
        const actOpened = this.actReached > previousAct ? ACTS.find(a => a.number === this.actReached) ?? null : null;

        // Acts whose last province has fallen close with their revelation, once.
        const actsClosed = newlyClosedActs(this.actsClosed, id => this.provinces.get(id)?.owner === 0);
        for (const act of actsClosed) this.actsClosed.add(act.number);

        // Strategic dilemma every turn; the Hollow Throne waits until it is answered.
        if (!this.offerFinalChoiceIfDue()) this.activeDilemma = this.generateRandomDilemma();

        let provincesHeld = 0;
        for (const prov of this.provinces.values()) if (prov.owner === 0) provincesHeld++;
        const chronicle = turnChronicle({
            turn: endedTurn,
            provincesHeld,
            provincesTotal: this.provinces.size,
            gold: goldGained,
            wood: woodGained,
            stone: stoneGained,
            glory: gloryGained,
            omen: this.activeOmen,
            omenIsNew,
            actsClosed,
            actOpened,
            attackedProvinceName: aiAttackProvince?.name ?? null,
        });

        this.saveCampaign();

        return {
            goldGained,
            woodGained,
            stoneGained,
            gloryGained,
            aiAttackProvince,
            dilemma: this.activeDilemma,
            omen: this.activeOmen,
            actOpened,
            actsClosed,
            chronicle
        };
    }

    /** True once the enemy citadel is ours and the throne has not been decided. */
    public isFinalChoicePending(): boolean {
        return this.finalChoice === null && this.provinces.get(HOLLOW_THRONE_PROVINCE)?.owner === 0;
    }

    /** Puts the Hollow Throne decision in front of the player when it is due. Returns whether it is pending. */
    public offerFinalChoiceIfDue(): boolean {
        if (!this.isFinalChoicePending()) return false;
        if (this.activeDilemma?.id !== FINAL_DILEMMA_ID) this.activeDilemma = finalThroneDilemma();
        return true;
    }

    /** The closing chronicle page, once the throne has been decided. */
    public getEpilogue(): ChronicleEntry | null {
        return this.finalChoice ? epilogueFor(this.finalChoice) : null;
    }

    public markPrologueSeen() {
        if (this.prologueSeen) return;
        this.prologueSeen = true;
        this.saveCampaign();
    }

    public generateRandomDilemma(): StrategicDilemma {
        // Earlier choices come back: an unanswered follow-up takes the turn half of the time.
        const followUps = eligibleFollowUps(this.decisions);
        if (followUps.length > 0 && cosmeticRandom() < 0.5) {
            const f = followUps[Math.floor(cosmeticRandom() * followUps.length)];
            return { id: f.id, title: f.title, icon: f.icon, narrative: f.narrative, choices: f.choices.map(c => ({ ...c })) };
        }

        const pool: StrategicDilemma[] = [
            {
                id: 'dilemma_tax_revolt',
                title: 'The Peasant Tax Revolt',
                icon: 'users',
                narrative: 'Provincial farmers and artisans in the heartland threaten to strike over heavy wartime tithes.',
                choices: [
                    { label: 'Enforce Order by Iron', costText: '-20 War Glory', effectText: '+180 Gold immediately into treasury.', actionId: 'tax_iron' },
                    { label: 'Lower Provincial Levies', costText: '-60 Gold', effectText: '+40 War Glory and +100 Wood tribute.', actionId: 'tax_relief' },
                    { label: 'Conscript the Agitators', costText: 'Free', effectText: 'Recruit +3 Militia Footmen into capital garrison.', actionId: 'tax_conscript' }
                ]
            },
            {
                id: 'dilemma_mercenary_corps',
                title: 'Rogue Mercenary Enclave',
                icon: 'shield',
                narrative: 'A seasoned mercenary warband offers their spears to your cause for a modest hiring fee.',
                choices: [
                    { label: 'Sign Royal Contract', costText: '-120 Gold', effectText: 'Gain 2 Elite Cavalry Veterans into army roster.', actionId: 'merc_hire' },
                    { label: 'Drive Out as Bandits', costText: 'Free', effectText: '+30 War Glory & 1 random Hero Weapon artifact.', actionId: 'merc_drive' }
                ]
            },
            {
                id: 'dilemma_crypt_excavation',
                title: 'Ancient Crypt Excavation',
                icon: 'skull',
                narrative: 'Miners uncovered a sealed subterranean tomb bearing forgotten runes and relics of power.',
                choices: [
                    { label: 'Plunder the Reliquary', costText: 'Free', effectText: '+220 Gold & +1 Hero Equipment Relic.', actionId: 'crypt_plunder' },
                    { label: 'Consecrate Holy Ground', costText: '-50 Gold', effectText: '+60 War Glory and +150 Hero XP.', actionId: 'crypt_consecrate' }
                ]
            },
            {
                id: 'dilemma_wandering_mage',
                title: 'Aethermage Spellblade Guild',
                icon: 'sparkles',
                narrative: 'High mages offer arcane tutelage to enhance your commander’s battle spells.',
                choices: [
                    { label: 'Purchase Arcane Elixirs', costText: '-100 Gold, -50 Stone', effectText: 'Hero instantly gains +1 Level & +1 Skill Point.', actionId: 'mage_level' },
                    { label: 'Commission Leyline Research', costText: '-50 Wood', effectText: '+35 War Glory and +100 Stone.', actionId: 'mage_glory' }
                ]
            }
        ];

        return pool[Math.floor(cosmeticRandom() * pool.length)];
    }

    public resolveDilemma(actionId: string): string {
        let outcome = 'Dilemma resolved.';
        const firstTimeChosen = !this.decisions.has(actionId);
        this.decisions.add(actionId);
        const capital = this.provinces.get('p_sunstrider');
        if (isFinalChoiceId(actionId)) {
            if (!this.isFinalChoicePending()) {
                // Not offered, or already decided: ignore a stale choice.
                if (firstTimeChosen) this.decisions.delete(actionId);
                this.activeDilemma = null;
                this.saveCampaign();
                return 'The throne room is silent.';
            }
            this.finalChoice = actionId;
            if (actionId === 'shatter_throne') this.warGlory += 250;
            else this.treasuryGold += 600;
            outcome = epilogueFor(actionId).paragraphs[0];
        } else if (actionId === 'tavan_pay') {
            this.treasuryGold = Math.max(0, this.treasuryGold - 150);
            for (const v of this.veterans) if (v.name === 'Elite Mercenary Knight') v.rank = 3;
            this.warGlory += 40;
            outcome = 'Tavan Greaves took his pay. His knights will follow your banner to the end.';
        } else if (actionId === 'tavan_refuse') {
            this.veterans = this.veterans.filter(v => v.name !== 'Elite Mercenary Knight');
            outcome = 'Tavan Greaves rode away at dawn, and his company with him.';
        } else if (actionId === 'tavan_parley') {
            this.treasuryGold = Math.max(0, this.treasuryGold - 100);
            this.veterans.push({ id: `vet_tavan_${this.turnNumber}`, name: 'Elite Mercenary Knight', unitType: 8, rank: 2, battlesSurvived: 2, kills: 10 });
            outcome = 'Gold changed hands, and Tavan Greaves changed sides once more.';
        } else if (actionId === 'tavan_ambush') {
            const g = capital?.garrison[0];
            if (g) g.count = Math.max(0, g.count - 2);
            this.warGlory += 50;
            this.heroState.xp += 120;
            outcome = 'The ambush broke the exiled company, but the capital buried its own.';
        } else if (actionId === 'embers_garrison') {
            this.treasuryGold = Math.max(0, this.treasuryGold - 80);
            outcome = 'Soldiers stood watch over the granaries, and the fires stopped.';
        } else if (actionId === 'embers_ignore') {
            if (capital) capital.unrestTurns = Math.max(capital.unrestTurns ?? 0, 2);
            outcome = 'The heartland burned for two seasons. The capital sent no tribute.';
        } else if (actionId === 'grateful_volunteers') {
            capital?.garrison.push({ unitType: 0, count: 4, rank: 1 });
            outcome = 'Volunteers from the spared villages joined the capital garrison.';
        } else if (actionId === 'relics_ysolde') {
            this.warGlory += 60;
            this.heroState.xp += 100;
            outcome = 'Ysolde Marrow studied the hollow relics. Something had been drinking the Aether.';
        } else if (actionId === 'relics_sell') {
            this.warGlory = Math.max(0, this.warGlory - 30);
            this.treasuryGold += 150;
            outcome = 'The relics fetched 150 Gold in the southern markets.';
        } else if (actionId === 'tax_iron') {
            this.warGlory = Math.max(0, this.warGlory - 20);
            this.treasuryGold += 180;
            outcome = 'Royal enforcers crushed the strike, seizing 180 Gold.';
        } else if (actionId === 'tax_relief') {
            this.treasuryGold = Math.max(0, this.treasuryGold - 60);
            this.warGlory += 40;
            this.treasuryWood += 100;
            outcome = 'Peasants rejoiced at tax relief, offering supplies and 40 War Glory.';
        } else if (actionId === 'tax_conscript') {
            const cap = this.provinces.get('p_sunstrider');
            if (cap) cap.garrison.push({ unitType: 0, count: 3, rank: 1 });
            outcome = 'Rebels were drafted into the capital garrison.';
        } else if (actionId === 'merc_hire') {
            if (this.treasuryGold >= 120) {
                this.treasuryGold -= 120;
                this.veterans.push({ id: this.createVeteranId(), name: 'Elite Mercenary Knight', unitType: 8, rank: 2, battlesSurvived: 2, kills: 10 });
                outcome = 'Elite Mercenary Knights joined your campaign roster!';
            } else {
                // Not hired: no debt for Tavan Greaves to call in later.
                if (firstTimeChosen) this.decisions.delete('merc_hire');
                outcome = 'The treasury could not cover the contract. The mercenaries rode on.';
            }
        } else if (actionId === 'merc_drive') {
            this.warGlory += 30;
            outcome = 'Mercenaries were repelled. Gained 30 War Glory.';
        } else if (actionId === 'crypt_plunder') {
            this.treasuryGold += 220;
            outcome = 'Plundered the crypt for 220 Gold and ancient treasures!';
        } else if (actionId === 'crypt_consecrate') {
            this.treasuryGold = Math.max(0, this.treasuryGold - 50);
            this.warGlory += 60;
            this.heroState.xp += 150;
            outcome = 'Consecrated grounds, gaining 60 Glory and 150 Hero XP.';
        } else if (actionId === 'mage_level') {
            if (this.treasuryGold >= 100 && this.treasuryStone >= 50) {
                this.treasuryGold -= 100;
                this.treasuryStone -= 50;
                this.heroState.level++;
                this.heroState.skillPoints++;
                outcome = 'Hero drank arcane elixir, gaining +1 Level and +1 Skill Point!';
            }
        } else if (actionId === 'mage_glory') {
            this.treasuryWood = Math.max(0, this.treasuryWood - 50);
            this.warGlory += 35;
            this.treasuryStone += 100;
            outcome = 'Completed Leyline study, gaining 35 Glory and 100 Stone.';
        }

        this.activeDilemma = null;
        this.saveCampaign();
        return outcome;
    }

    // --- GARRISON DRAFTING ---
    public recruitGarrison(provinceId: string, unitType: number, costGold: number, costWood: number): boolean {
        const prov = this.provinces.get(provinceId);
        if (!prov || prov.owner !== 0) return false;
        if (this.treasuryGold < costGold || this.treasuryWood < costWood) return false;

        this.treasuryGold -= costGold;
        this.treasuryWood -= costWood;

        const existing = prov.garrison.find(g => g.unitType === unitType);
        if (existing) {
            existing.count += 2;
        } else {
            prov.garrison.push({ unitType, count: 2, rank: 1 });
        }

        this.saveCampaign();
        return true;
    }

    // --- DOCTRINE RESEARCH ---
    public unlockDoctrine(doctrineId: string): boolean {
        const doc = DOCTRINES[doctrineId];
        if (!doc) return false;
        if (this.unlockedDoctrines.has(doctrineId)) return false;
        if (this.warGlory < doc.cost) return false;
        if (doc.prerequisiteId && !this.unlockedDoctrines.has(doc.prerequisiteId)) return false;

        this.warGlory -= doc.cost;
        this.unlockedDoctrines.add(doctrineId);
        this.saveCampaign();
        return true;
    }

    // --- INVASION VERIFICATION ---
    public canInvade(targetProvinceId: string): boolean {
        const target = this.provinces.get(targetProvinceId);
        if (!target || target.owner === 0) return false;
        if (!isProvinceInOpenAct(targetProvinceId, this.actReached)) return false;

        return target.neighbors.some(nId => {
            const n = this.provinces.get(nId);
            return n && n.owner === 0;
        });
    }

    // --- PERSISTENT VETERAN RETINUE & WAR COUNCIL MANAGEMENT ---
    public getCouncilSummary(): CouncilModifierSummary {
        return computeCouncilModifiers(this.councilUpgrades);
    }

    public getDeployedVeterans(): VeteranUnit[] {
        return this.veterans.filter((v) => v.deployed !== false).slice(0, MAX_DEPLOYED_RETINUE);
    }

    public toggleVeteranDeployment(vetId: string): boolean {
        const vet = this.veterans.find((v) => v.id === vetId);
        if (!vet) return false;
        const currentlyDeployed = vet.deployed !== false;
        if (currentlyDeployed) {
            vet.deployed = false;
            this.saveCampaign();
            return true;
        }
        const deployedCount = this.veterans.filter((v) => v.deployed !== false).length;
        if (deployedCount >= MAX_DEPLOYED_RETINUE) return false;
        vet.deployed = true;
        this.saveCampaign();
        return true;
    }

    public recruitVeteran(templateId: string): VeteranUnit | null {
        if (this.veterans.length >= MAX_RETINUE_ROSTER) return null;
        const tpl = RECRUITABLE_RETINUE.find((t) => t.id === templateId);
        if (!tpl) return null;
        if (
            this.treasuryGold < tpl.costGold ||
            this.treasuryWood < tpl.costWood ||
            this.warGlory < tpl.costGlory
        ) {
            return null;
        }

        this.treasuryGold -= tpl.costGold;
        this.treasuryWood -= tpl.costWood;
        this.warGlory -= tpl.costGlory;

        const deployedCount = this.veterans.filter((v) => v.deployed !== false).length;
        const unit: VeteranUnit = {
            id: this.createVeteranId(),
            name: tpl.name,
            unitType: tpl.unitType,
            rank: tpl.startingRank,
            battlesSurvived: 0,
            kills: 0,
            deployed: deployedCount < MAX_DEPLOYED_RETINUE,
            traitId: tpl.defaultTrait ?? null,
            originProvince: 'Imperial Muster',
        };
        this.veterans.push(unit);
        this.saveCampaign();
        return unit;
    }

    public promoteVeteran(vetId: string): boolean {
        const vet = this.veterans.find((v) => v.id === vetId);
        if (!vet || vet.rank >= 3) return false;
        const cost = getVeteranPromotionCost(vet.rank);
        if (!cost) return false;
        if (this.treasuryGold < cost.gold || this.warGlory < cost.glory) return false;

        this.treasuryGold -= cost.gold;
        this.warGlory -= cost.glory;
        vet.rank = Math.min(3, vet.rank + 1);
        this.saveCampaign();
        return true;
    }

    public assignVeteranTrait(vetId: string, traitId: VeteranTraitId): boolean {
        const vet = this.veterans.find((v) => v.id === vetId);
        const trait = VETERAN_TRAITS[traitId];
        if (!vet || !trait) return false;
        if (vet.traitId === traitId) return false;
        if (this.treasuryGold < trait.costGold || this.warGlory < trait.costGlory) return false;

        this.treasuryGold -= trait.costGold;
        this.warGlory -= trait.costGlory;
        vet.traitId = traitId;
        this.saveCampaign();
        return true;
    }

    public spendHeroSkillPoint(slot: 1 | 2 | 3 | 4): boolean {
        if (this.heroState.skillPoints <= 0) return false;
        if (slot === 4) {
            if (this.heroState.level < 4 || this.heroState.ultimateRank >= 1) return false;
            this.heroState.ultimateRank++;
        } else if (slot === 1) {
            if (this.heroState.skill1Rank >= 3) return false;
            this.heroState.skill1Rank++;
        } else if (slot === 2) {
            if (this.heroState.skill2Rank >= 3) return false;
            this.heroState.skill2Rank++;
        } else {
            if (this.heroState.skill3Rank >= 3) return false;
            this.heroState.skill3Rank++;
        }
        this.heroState.skillPoints--;
        this.saveCampaign();
        return true;
    }

    public unlockCouncilUpgrade(upgradeId: string): boolean {
        const def = WAR_COUNCIL_UPGRADES[upgradeId];
        if (!def) return false;
        if (this.councilUpgrades.has(upgradeId)) return false;
        if (def.prerequisiteId && !this.councilUpgrades.has(def.prerequisiteId)) return false;
        if (this.treasuryGold < def.costGold || this.warGlory < def.costGlory) return false;

        this.treasuryGold -= def.costGold;
        this.warGlory -= def.costGlory;
        this.councilUpgrades.add(upgradeId);
        this.saveCampaign();
        return true;
    }

    public enactProvinceCharter(provinceId: string, charterId: TerritoryCharterId): boolean {
        const prov = this.provinces.get(provinceId);
        const def = TERRITORY_CHARTERS[charterId];
        if (!prov || prov.owner !== 0 || !def) return false;
        if (prov.councilCharter === charterId) return false;
        if (
            this.treasuryGold < def.costGold ||
            this.treasuryStone < def.costStone ||
            this.warGlory < def.costGlory
        ) {
            return false;
        }

        this.treasuryGold -= def.costGold;
        this.treasuryStone -= def.costStone;
        this.warGlory -= def.costGlory;
        prov.councilCharter = charterId;
        this.saveCampaign();
        return true;
    }

    // --- BATTLE MODIFIERS FOR RTS MATCH ---
    public getBattleModifiers(provinceId: string, isDefending: boolean): {
        bonusGold: number;
        bonusWood: number;
        bonusStone: number;
        extraTowers: number;
        extraGuardTowers: number;
        extraUnits: { unitType: number; count: number; rank: number }[];
        townHallHpBonus: number;
        retinueHpBonusPct: number;
        retinueDmgBonusPct: number;
        heroBonusLevels: number;
    } {
        const prov = this.provinces.get(provinceId);
        const council = this.getCouncilSummary();
        let bonusGold = council.startingGoldBonus;
        let bonusWood = council.startingWoodBonus;
        let bonusStone = council.startingStoneBonus;
        let extraTowers = 0;
        let extraGuardTowers = council.extraGuardTowers;
        let townHallHpBonus = 0;
        const extraUnits: { unitType: number; count: number; rank: number }[] = [];

        if (prov && prov.buildings) {
            for (const b of prov.buildings) {
                if (b === 'gold_mine') bonusGold += 200;
                else if (b === 'sawmill') bonusWood += 200;
                else if (b === 'quarry') bonusStone += 100;
                else if (b === 'fortress_walls') { townHallHpBonus += 500; extraGuardTowers += 1; }
                else if (b === 'ballista_bastion') extraTowers += 2;
                else if (b === 'barracks') extraUnits.push({ unitType: 0, count: 2, rank: 2 });
                else if (b === 'archery_range') extraUnits.push({ unitType: 2, count: 2, rank: 2 });
                else if (b === 'sanctum') extraUnits.push({ unitType: 6, count: 1, rank: 2 });
                else if (b === 'siege_foundry') extraUnits.push({ unitType: 13, count: 1, rank: 1 });
            }
        }

        if (prov && prov.owner === 0 && prov.councilCharter) {
            const charter = TERRITORY_CHARTERS[prov.councilCharter];
            if (charter) {
                bonusGold += charter.battleGoldBonus;
                townHallHpBonus += charter.battleTownHallHp;
                if (charter.battleExtraUnits) {
                    extraUnits.push({ ...charter.battleExtraUnits });
                }
            }
        }

        // Deployed Retinue squads are spawned directly in Game.startWorldConquestBattle with full trait stats.
        // Keep extraUnits strictly for provincial infrastructure + charter garrisons.
        void isDefending;

        return {
            bonusGold,
            bonusWood,
            bonusStone,
            extraTowers,
            extraGuardTowers,
            extraUnits,
            townHallHpBonus,
            retinueHpBonusPct: council.retinueHpBonusPct,
            retinueDmgBonusPct: council.retinueDmgBonusPct,
            heroBonusLevels: council.heroBonusLevels,
        };
    }

    // --- POST BATTLE RESOLUTION ---
    public onBattleResolved(won: boolean, provinceId: string, heroUpdate?: Partial<PersistentHeroState>) {
        const prov = this.provinces.get(provinceId);
        if (!prov) return;

        if (won) {
            prov.owner = 0; // Captured by player
            const gloryReward = prov.isCapital ? 150 : 60;
            const goldReward = prov.income.gold * CAMPAIGN_PACING.captureLootScale;
            const woodReward = prov.income.wood * CAMPAIGN_PACING.captureLootScale;
            prov.unrestTurns = CAMPAIGN_PACING.pacifyTurns;

            this.warGlory += gloryReward;
            this.treasuryGold += goldReward;
            this.treasuryWood += woodReward;

            prov.garrison = [
                { unitType: 0, count: 4, rank: 1 },
                { unitType: 2, count: 2, rank: 1 }
            ];

            for (const vet of this.getDeployedVeterans()) {
                vet.battlesSurvived++;
                vet.kills += 3;
                if (vet.battlesSurvived >= 3 && vet.rank < 2) vet.rank = 2;
                if (vet.battlesSurvived >= 6 && vet.rank < 3) vet.rank = 3;
                if (vet.traitId === 'royal_banner') {
                    this.warGlory += 15;
                }
            }

            if (this.veterans.length < MAX_RETINUE_ROSTER) {
                const deployedCount = this.veterans.filter((v) => v.deployed !== false).length;
                const earnedType = prov.biome === 'Forest' ? 2 : (prov.biome === 'Mountain' ? 8 : 0);
                this.veterans.push({
                    id: this.createVeteranId(),
                    name: `${prov.name} Vanguard Veteran`,
                    unitType: earnedType,
                    rank: 1,
                    battlesSurvived: 1,
                    kills: 5,
                    deployed: deployedCount < MAX_DEPLOYED_RETINUE,
                    traitId: null,
                    originProvince: prov.name,
                });
            }
            this.offerFinalChoiceIfDue();
        } else {
            if (prov.owner === 0) {
                prov.owner = 1;
                prov.garrison = [{ unitType: 0, count: 5, rank: 2 }];
            }
        }

        if (heroUpdate) {
            Object.assign(this.heroState, heroUpdate);
        }

        this.activeInvasionProvinceId = null;
        this.pendingCounterAttackProvinceId = null;
        this.saveCampaign();
    }

    public isCampaignWon(): boolean {
        for (const prov of this.provinces.values()) {
            if (prov.owner !== 0) return false;
        }
        return true;
    }

    public isCampaignLost(): boolean {
        for (const prov of this.provinces.values()) {
            if (prov.owner === 0) return false;
        }
        return true;
    }
}
