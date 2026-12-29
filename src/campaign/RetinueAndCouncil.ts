/**
 * Persistent Veteran Retinue & Territory War Council Upgrades catalog and pure calculation helpers.
 * All upgrades and veteran honors carry live mechanical effects into both Strategic Campaign
 * auto-resolve / tribute turns and live RTS battles.
 */

export const MAX_DEPLOYED_RETINUE = 5;
export const MAX_RETINUE_ROSTER = 10;

export type VeteranTraitId =
    | 'vanguard_plate'
    | 'keen_volley'
    | 'field_medic'
    | 'siege_breaker'
    | 'swift_stride'
    | 'royal_banner';

export interface VeteranTraitDef {
    id: VeteranTraitId;
    name: string;
    roleTag: string;
    costGold: number;
    costGlory: number;
    hpBonusPct: number;
    dmgBonusPct: number;
    autoResolveBonus: number;
    summary: string;
}

export const VETERAN_TRAITS: Record<VeteranTraitId, VeteranTraitDef> = {
    vanguard_plate: {
        id: 'vanguard_plate',
        name: 'Bulwark Plate',
        roleTag: 'Frontline',
        costGold: 90,
        costGlory: 20,
        hpBonusPct: 0.25,
        dmgBonusPct: 0.05,
        autoResolveBonus: 18,
        summary: '+25% HP, +5% Damage in RTS battles; +18 Auto-Resolve power.',
    },
    keen_volley: {
        id: 'keen_volley',
        name: 'Deadeye Volley',
        roleTag: 'Marksman',
        costGold: 95,
        costGlory: 25,
        hpBonusPct: 0.05,
        dmgBonusPct: 0.24,
        autoResolveBonus: 20,
        summary: '+24% Damage, +5% HP in RTS battles; +20 Auto-Resolve power.',
    },
    field_medic: {
        id: 'field_medic',
        name: 'Battlefield Ward',
        roleTag: 'Support',
        costGold: 85,
        costGlory: 25,
        hpBonusPct: 0.18,
        dmgBonusPct: 0.14,
        autoResolveBonus: 16,
        summary: '+18% HP & +14% Spell/Attack Power; reduces battle casualty risk.',
    },
    siege_breaker: {
        id: 'siege_breaker',
        name: 'Bastion Breaker',
        roleTag: 'Siege',
        costGold: 120,
        costGlory: 30,
        hpBonusPct: 0.15,
        dmgBonusPct: 0.28,
        autoResolveBonus: 26,
        summary: '+28% Damage vs enemy lines; +26 Auto-Resolve siege power.',
    },
    swift_stride: {
        id: 'swift_stride',
        name: 'Forced March',
        roleTag: 'Raider',
        costGold: 80,
        costGlory: 15,
        hpBonusPct: 0.10,
        dmgBonusPct: 0.16,
        autoResolveBonus: 15,
        summary: '+16% Damage & +10% HP; excels in rapid border strikes.',
    },
    royal_banner: {
        id: 'royal_banner',
        name: 'Dynasty Standard',
        roleTag: 'Command',
        costGold: 130,
        costGlory: 40,
        hpBonusPct: 0.20,
        dmgBonusPct: 0.20,
        autoResolveBonus: 30,
        summary: '+20% HP & +20% Damage; grants +15 bonus Glory on victory.',
    },
};

export interface RetinueRecruitTemplate {
    id: string;
    name: string;
    unitType: number;
    role: string;
    costGold: number;
    costWood: number;
    costGlory: number;
    startingRank: number;
    defaultTrait?: VeteranTraitId;
    description: string;
}

export const RECRUITABLE_RETINUE: readonly RetinueRecruitTemplate[] = [
    {
        id: 'recruit_shieldbearers',
        name: 'Ironwall Shieldbearers',
        unitType: 0,
        role: 'Heavy Infantry',
        costGold: 110,
        costWood: 40,
        costGlory: 20,
        startingRank: 1,
        description: 'Armored vanguard infantry who hold the line in every invasion.',
    },
    {
        id: 'recruit_longbows',
        name: 'Hawkseye Sharpshooters',
        unitType: 2,
        role: 'Ranged Marksmen',
        costGold: 115,
        costWood: 70,
        costGlory: 20,
        startingRank: 1,
        description: 'Long-range volley specialists who thin enemy charges early.',
    },
    {
        id: 'recruit_lancers',
        name: 'Suncrest Shock Lancers',
        unitType: 8,
        role: 'Heavy Cavalry',
        costGold: 165,
        costWood: 50,
        costGlory: 35,
        startingRank: 2,
        description: 'Mounted knights entering service at Silver Rank (★★).',
    },
    {
        id: 'recruit_priests',
        name: 'Dawnward Battle Priests',
        unitType: 6,
        role: 'Field Healers',
        costGold: 150,
        costWood: 45,
        costGlory: 30,
        startingRank: 1,
        description: 'Dedicated healers keeping your hero and retinue alive.',
    },
    {
        id: 'recruit_siege',
        name: 'Ironcrag Siege Battery',
        unitType: 13,
        role: 'Artillery',
        costGold: 190,
        costWood: 110,
        costGlory: 40,
        startingRank: 1,
        description: 'Field catapult crew built to crack enemy fortresses fast.',
    },
];

export type CouncilChamber = 'Marshal' | 'Steward' | 'Archmage';

export interface CouncilUpgradeDef {
    id: string;
    chamber: CouncilChamber;
    tier: 1 | 2 | 3;
    name: string;
    costGold: number;
    costGlory: number;
    prerequisiteId?: string;
    summary: string;
    effects: {
        retinueHpBonusPct?: number;
        retinueDmgBonusPct?: number;
        autoResolvePowerBonus?: number;
        startingGoldBonus?: number;
        startingWoodBonus?: number;
        startingStoneBonus?: number;
        tributeBonusPct?: number;
        extraGuardTowers?: number;
        heroBonusLevels?: number;
        gloryPerTurn?: number;
    };
}

export const WAR_COUNCIL_UPGRADES: Record<string, CouncilUpgradeDef> = {
    // Chamber 1: Marshal of the Vanguard
    marshal_iron_drills: {
        id: 'marshal_iron_drills',
        chamber: 'Marshal',
        tier: 1,
        name: 'Steel Vanguard Drills',
        costGold: 120,
        costGlory: 40,
        summary: 'All deployed Veteran Retinue squads gain +15% HP and +15% Attack Damage.',
        effects: { retinueHpBonusPct: 0.15, retinueDmgBonusPct: 0.15, autoResolvePowerBonus: 45 },
    },
    marshal_battle_banners: {
        id: 'marshal_battle_banners',
        chamber: 'Marshal',
        tier: 2,
        name: 'Standard of the First Banner',
        costGold: 180,
        costGlory: 75,
        prerequisiteId: 'marshal_iron_drills',
        summary: '+80 Auto-Resolve Vanguard Power and +1 pre-built Guard Tower in every battle.',
        effects: { autoResolvePowerBonus: 80, extraGuardTowers: 1 },
    },
    marshal_royal_guard: {
        id: 'marshal_royal_guard',
        chamber: 'Marshal',
        tier: 3,
        name: 'Dynasty Immortals Oath',
        costGold: 260,
        costGlory: 120,
        prerequisiteId: 'marshal_battle_banners',
        summary: 'Deployed Retinue gains an extra +25% HP/Dmg and +120 Auto-Resolve Power.',
        effects: { retinueHpBonusPct: 0.25, retinueDmgBonusPct: 0.25, autoResolvePowerBonus: 120 },
    },

    // Chamber 2: Steward of the Realm
    steward_war_chest: {
        id: 'steward_war_chest',
        chamber: 'Steward',
        tier: 1,
        name: 'Imperial War Chest',
        costGold: 100,
        costGlory: 35,
        summary: '+180 Starting Gold and +120 Starting Wood in every campaign RTS battle.',
        effects: { startingGoldBonus: 180, startingWoodBonus: 120 },
    },
    steward_crown_tithes: {
        id: 'steward_crown_tithes',
        chamber: 'Steward',
        tier: 2,
        name: 'Provincial Crown Tithes',
        costGold: 170,
        costGlory: 70,
        prerequisiteId: 'steward_war_chest',
        summary: '+20% strategic turn resource tribute across all pacified provinces.',
        effects: { tributeBonusPct: 0.20, gloryPerTurn: 15 },
    },
    steward_grand_granaries: {
        id: 'steward_grand_granaries',
        chamber: 'Steward',
        tier: 3,
        name: 'Grand Quartermaster Corps',
        costGold: 240,
        costGlory: 110,
        prerequisiteId: 'steward_crown_tithes',
        summary: '+250 Starting Gold, +150 Starting Wood, and +120 Starting Stone in every battle.',
        effects: { startingGoldBonus: 250, startingWoodBonus: 150, startingStoneBonus: 120 },
    },

    // Chamber 3: Archmage of the Aether
    archmage_aether_spires: {
        id: 'archmage_aether_spires',
        chamber: 'Archmage',
        tier: 1,
        name: 'Aether Relay Spires',
        costGold: 130,
        costGlory: 45,
        summary: '+20 War Glory per strategic turn and +10% Retinue Damage.',
        effects: { gloryPerTurn: 20, retinueDmgBonusPct: 0.10 },
    },
    archmage_hero_tutoring: {
        id: 'archmage_hero_tutoring',
        chamber: 'Archmage',
        tier: 2,
        name: 'Arcane War Academy',
        costGold: 190,
        costGlory: 85,
        prerequisiteId: 'archmage_aether_spires',
        summary: 'Your Campaign Hero deploys with +1 bonus Level in RTS battles and +60 Power.',
        effects: { heroBonusLevels: 1, autoResolvePowerBonus: 60 },
    },
    archmage_runic_wards: {
        id: 'archmage_runic_wards',
        chamber: 'Archmage',
        tier: 3,
        name: 'Runic Sanctuary Wards',
        costGold: 280,
        costGlory: 130,
        prerequisiteId: 'archmage_hero_tutoring',
        summary: '+20% Retinue HP, +1 Guard Tower, and +30 War Glory per strategic turn.',
        effects: { retinueHpBonusPct: 0.20, extraGuardTowers: 1, gloryPerTurn: 30 },
    },
};

export type TerritoryCharterId =
    | 'frontier_citadel'
    | 'royal_muster'
    | 'aether_beacon'
    | 'trade_charter';

export interface TerritoryCharterDef {
    id: TerritoryCharterId;
    name: string;
    costGold: number;
    costStone: number;
    costGlory: number;
    shortTag: string;
    summary: string;
    turnGoldBonus: number;
    turnWoodBonus: number;
    turnStoneBonus: number;
    turnGloryBonus: number;
    defensePowerBonus: number;
    battleGoldBonus: number;
    battleTownHallHp: number;
    battleExtraUnits?: { unitType: number; count: number; rank: number };
}

export const TERRITORY_CHARTERS: Record<TerritoryCharterId, TerritoryCharterDef> = {
    frontier_citadel: {
        id: 'frontier_citadel',
        name: 'Frontier Citadel Charter',
        costGold: 140,
        costStone: 80,
        costGlory: 25,
        shortTag: 'Citadel',
        summary: '+180 Province Defense Power, +600 Town Hall HP in defenses, +20 Stone/turn.',
        turnGoldBonus: 0,
        turnWoodBonus: 0,
        turnStoneBonus: 20,
        turnGloryBonus: 5,
        defensePowerBonus: 180,
        battleGoldBonus: 0,
        battleTownHallHp: 600,
    },
    royal_muster: {
        id: 'royal_muster',
        name: 'Royal Muster Charter',
        costGold: 150,
        costStone: 40,
        costGlory: 30,
        shortTag: 'Muster',
        summary: 'Drafts +2 Rank-2 Veterans in battles here; +90 Defense Power and +10 Glory/turn.',
        turnGoldBonus: 0,
        turnWoodBonus: 25,
        turnStoneBonus: 0,
        turnGloryBonus: 10,
        defensePowerBonus: 90,
        battleGoldBonus: 0,
        battleTownHallHp: 0,
        battleExtraUnits: { unitType: 0, count: 2, rank: 2 },
    },
    aether_beacon: {
        id: 'aether_beacon',
        name: 'Aether Beacon Charter',
        costGold: 130,
        costStone: 60,
        costGlory: 30,
        shortTag: 'Aether',
        summary: '+30 War Glory per turn and spawns +1 Rank-2 Battle Priest on battle start.',
        turnGoldBonus: 20,
        turnWoodBonus: 0,
        turnStoneBonus: 0,
        turnGloryBonus: 30,
        defensePowerBonus: 60,
        battleGoldBonus: 100,
        battleTownHallHp: 0,
        battleExtraUnits: { unitType: 6, count: 1, rank: 2 },
    },
    trade_charter: {
        id: 'trade_charter',
        name: 'Imperial Trade Charter',
        costGold: 120,
        costStone: 30,
        costGlory: 20,
        shortTag: 'Trade',
        summary: '+85 Gold & +40 Wood per strategic turn; +250 Starting Gold in local battles.',
        turnGoldBonus: 85,
        turnWoodBonus: 40,
        turnStoneBonus: 0,
        turnGloryBonus: 10,
        defensePowerBonus: 30,
        battleGoldBonus: 250,
        battleTownHallHp: 0,
    },
};

export function getVeteranUnitLabel(unitType: number): string {
    switch (unitType) {
        case 0: return 'Footman';
        case 2: return 'Sharpshooter';
        case 6: return 'Battle Priest';
        case 8: return 'Heavy Knight';
        case 13: return 'Siege Catapult';
        case 84: return 'Marksman';
        case 86: return 'Druid';
        case 88: return 'Moonstalker';
        default: return `Vanguard #${unitType}`;
    }
}

export function getVeteranPromotionCost(currentRank: number): { gold: number; glory: number } | null {
    if (currentRank >= 3) return null;
    if (currentRank <= 1) return { gold: 100, glory: 25 };
    return { gold: 175, glory: 55 };
}

export function getVeteranStatBonuses(
    rank: number,
    traitId: VeteranTraitId | null | undefined,
    councilHpPct: number,
    councilDmgPct: number,
    hasDoctrineDrill: boolean,
): { hpPct: number; dmgPct: number } {
    const safeRank = Math.max(1, Math.min(3, Math.floor(rank || 1)));
    const trait = traitId ? VETERAN_TRAITS[traitId] : undefined;
    const drillBonus = hasDoctrineDrill ? 0.25 : 0;
    const hpPct = (safeRank * 0.15) + drillBonus + (trait?.hpBonusPct ?? 0) + councilHpPct;
    const dmgPct = (safeRank * 0.15) + drillBonus + (trait?.dmgBonusPct ?? 0) + councilDmgPct;
    return { hpPct, dmgPct };
}

export function getVeteranCombatRating(unitType: number, rank: number, traitId?: VeteranTraitId | null): number {
    let base = 26;
    if (unitType === 0) base = 24;
    else if (unitType === 2) base = 28;
    else if (unitType === 6) base = 40;
    else if (unitType === 8) base = 46;
    else if (unitType === 13) base = 58;
    const rankMult = rank >= 3 ? 1.8 : (rank === 2 ? 1.38 : 1.0);
    const traitBonus = traitId && VETERAN_TRAITS[traitId] ? VETERAN_TRAITS[traitId].autoResolveBonus : 0;
    return Math.round(base * rankMult * 1.25 + traitBonus);
}

export interface CouncilModifierSummary {
    retinueHpBonusPct: number;
    retinueDmgBonusPct: number;
    autoResolvePowerBonus: number;
    startingGoldBonus: number;
    startingWoodBonus: number;
    startingStoneBonus: number;
    tributeBonusPct: number;
    extraGuardTowers: number;
    heroBonusLevels: number;
    gloryPerTurn: number;
    unlockedCount: number;
    totalCount: number;
}

export function computeCouncilModifiers(unlockedIds: ReadonlySet<string>): CouncilModifierSummary {
    const out: CouncilModifierSummary = {
        retinueHpBonusPct: 0,
        retinueDmgBonusPct: 0,
        autoResolvePowerBonus: 0,
        startingGoldBonus: 0,
        startingWoodBonus: 0,
        startingStoneBonus: 0,
        tributeBonusPct: 0,
        extraGuardTowers: 0,
        heroBonusLevels: 0,
        gloryPerTurn: 0,
        unlockedCount: 0,
        totalCount: Object.keys(WAR_COUNCIL_UPGRADES).length,
    };

    for (const id of unlockedIds) {
        const def = WAR_COUNCIL_UPGRADES[id];
        if (!def) continue;
        out.unlockedCount++;
        out.retinueHpBonusPct += def.effects.retinueHpBonusPct ?? 0;
        out.retinueDmgBonusPct += def.effects.retinueDmgBonusPct ?? 0;
        out.autoResolvePowerBonus += def.effects.autoResolvePowerBonus ?? 0;
        out.startingGoldBonus += def.effects.startingGoldBonus ?? 0;
        out.startingWoodBonus += def.effects.startingWoodBonus ?? 0;
        out.startingStoneBonus += def.effects.startingStoneBonus ?? 0;
        out.tributeBonusPct += def.effects.tributeBonusPct ?? 0;
        out.extraGuardTowers += def.effects.extraGuardTowers ?? 0;
        out.heroBonusLevels += def.effects.heroBonusLevels ?? 0;
        out.gloryPerTurn += def.effects.gloryPerTurn ?? 0;
    }

    return out;
}
