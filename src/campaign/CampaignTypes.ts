import type { FinalChoice } from './story/Lore';
import type {
    CouncilModifierSummary,
    TerritoryCharterId,
    VeteranTraitId,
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
        battlePerk: '+200 Starting Gold in RTS matches on this province.',
    },
    sawmill: {
        id: 'sawmill',
        name: 'Sawmill Guild',
        category: 'Economy',
        icon: 'trees',
        cost: { gold: 80, wood: 100, stone: 20 },
        turnBonus: { wood: 50 },
        description: '+50 Wood income per strategic turn.',
        battlePerk: '+200 Starting Wood in RTS matches on this province.',
    },
    quarry: {
        id: 'quarry',
        name: 'Masonry Quarry',
        category: 'Economy',
        icon: 'mountain',
        cost: { gold: 80, wood: 30, stone: 100 },
        turnBonus: { stone: 40 },
        description: '+40 Stone income per strategic turn.',
        battlePerk: '+100 Starting Stone in RTS matches on this province.',
    },
    marketplace: {
        id: 'marketplace',
        name: 'Grand Marketplace',
        category: 'Economy',
        icon: 'shopping-bag',
        cost: { gold: 150, wood: 60, stone: 30 },
        turnBonus: { glory: 25 },
        description: '+25 War Glory tribute per strategic turn.',
        battlePerk: '-15% Mercenary recruit gold cost.',
    },
    fortress_walls: {
        id: 'fortress_walls',
        name: 'Stone Fortress Walls',
        category: 'Defense',
        icon: 'shield',
        cost: { gold: 100, wood: 50, stone: 120 },
        turnBonus: {},
        description: '+35% Auto-Resolve Defense Combat Power.',
        battlePerk: '+500 Town Hall HP & starts with 1 pre-built Guard Tower.',
    },
    ballista_bastion: {
        id: 'ballista_bastion',
        name: 'Ballista Bastion',
        category: 'Defense',
        icon: 'shield-alert',
        cost: { gold: 140, wood: 80, stone: 80 },
        turnBonus: {},
        description: '+50% Province Garrison Auto-Resolve Attack Power.',
        battlePerk: 'Spawns +2 Cannon/Ballista Defense Towers at base.',
    },
    barracks: {
        id: 'barracks',
        name: 'Vanguard Barracks',
        category: 'Military',
        icon: 'sword',
        cost: { gold: 120, wood: 80, stone: 30 },
        turnBonus: {},
        description: 'Houses +3 Footmen in province garrison automatically.',
        battlePerk: 'Spawns +2 Rank-2 Veteran Footmen at match start.',
    },
    archery_range: {
        id: 'archery_range',
        name: 'Sharpshooter Range',
        category: 'Military',
        icon: 'target',
        cost: { gold: 120, wood: 100, stone: 20 },
        turnBonus: {},
        description: 'Houses +3 Archers in province garrison automatically.',
        battlePerk: 'Spawns +2 Rank-2 Veteran Sharpshooters at match start.',
    },
    sanctum: {
        id: 'sanctum',
        name: 'Mage Sanctum',
        category: 'Military',
        icon: 'sparkles',
        cost: { gold: 160, wood: 60, stone: 60 },
        turnBonus: {},
        description: 'Houses +1 Healer/Caster in province garrison automatically.',
        battlePerk: 'Spawns +1 Caster/Priest at match start.',
    },
    siege_foundry: {
        id: 'siege_foundry',
        name: 'Siege Foundry',
        category: 'Military',
        icon: 'hammer',
        cost: { gold: 180, wood: 120, stone: 80 },
        turnBonus: {},
        description: 'Houses +1 Catapult in province garrison automatically.',
        battlePerk: 'Spawns +1 Catapult / Demolisher at match start.',
    },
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

export const CAMPAIGN_FACTIONS = ['Humans', 'Orcs', 'Undead', 'NightElves'] as const;
export type CampaignFaction = typeof CAMPAIGN_FACTIONS[number];

export interface CampaignSaveData {
    turnNumber: number;
    playerFaction: CampaignFaction;
    aiFaction: CampaignFaction;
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

/**
 * Shared mutable campaign state interface used by the decomposed
 * Persistence, Economy/Turn, and Battle-Bridge modules without circular imports.
 */
export interface CampaignStateContext {
    turnNumber: number;
    playerFaction: CampaignFaction;
    aiFaction: CampaignFaction;
    warGlory: number;
    treasuryGold: number;
    treasuryWood: number;
    treasuryStone: number;
    provinces: Map<string, ProvinceNode>;
    unlockedDoctrines: Set<string>;
    councilUpgrades: Set<string>;
    veterans: VeteranUnit[];
    heroState: PersistentHeroState;
    activeInvasionProvinceId: string | null;
    pendingCounterAttackProvinceId: string | null;
    activeOmen: GlobalOmen | null;
    activeDilemma: StrategicDilemma | null;
    actReached: number;
    decisions: Set<string>;
    actsClosed: Set<number>;
    prologueSeen: boolean;
    finalChoice: FinalChoice['id'] | null;
    createVeteranId(): string;
    syncNextVeteranId(): void;
    getCouncilSummary(): CouncilModifierSummary;
    getDeployedVeterans(): VeteranUnit[];
    isFinalChoicePending(): boolean;
    offerFinalChoiceIfDue(): boolean;
    saveCampaign(): void;
}
