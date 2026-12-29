import { Combat, ComponentMask, Masks, MAX_ENTITIES, UnitType, VeterancyState } from '../ecs/Components';
import { isBuildingType } from '../ecs/structureTypes';

export interface VeterancyProfile {
    rank: number;
    title: string;
    shortTag: string;
    killsRequired: number;
    xpRequired: number;
    damageMult: number;
    maxHpMult: number;
    attackSpeedMult: number;
    armorReduction: number; // Fractional incoming damage reduction (e.g. 0.06 = 6%)
    color: number;
    accentColor: number;
}

export const XP_PER_KILL = 50;

export const VETERANCY_RANKS: readonly VeterancyProfile[] = [
    {
        rank: 0,
        title: 'Recruit',
        shortTag: '',
        killsRequired: 0,
        xpRequired: 0,
        damageMult: 1.0,
        maxHpMult: 1.0,
        attackSpeedMult: 1.0,
        armorReduction: 0,
        color: 0x38bdf8, // Crisp cyan for Recruit XP progress
        accentColor: 0x94a3b8,
    },
    {
        rank: 1,
        title: 'Veteran',
        shortTag: '★',
        killsRequired: 2,
        xpRequired: 100,
        damageMult: 1.12,
        maxHpMult: 1.10,
        attackSpeedMult: 1.05,
        armorReduction: 0.06,
        color: 0xf59e0b, // Warm bronze-amber
        accentColor: 0xfde68a,
    },
    {
        rank: 2,
        title: 'Elite',
        shortTag: '★★',
        killsRequired: 5,
        xpRequired: 250,
        damageMult: 1.25,
        maxHpMult: 1.22,
        attackSpeedMult: 1.12,
        armorReduction: 0.12,
        color: 0xe2e8f0, // Gleaming silver
        accentColor: 0xffffff,
    },
    {
        rank: 3,
        title: 'Legend',
        shortTag: '★★★',
        killsRequired: 10,
        xpRequired: 500,
        damageMult: 1.40,
        maxHpMult: 1.35,
        attackSpeedMult: 1.20,
        armorReduction: 0.18,
        color: 0xfde047, // Radiant gold
        accentColor: 0xfef9c3,
    },
];

export interface PromotionResult {
    promoted: boolean;
    kills: number;
    xp: number;
    newRank: number;
    title: string;
    shortTag: string;
    color: number;
    hpGain: number;
}

export interface VeterancyXpProgress {
    rank: number;
    xp: number;
    kills: number;
    currentFloorXp: number;
    nextRankXp: number;
    /** Progress within the current rank tier in [0, 1]. Always 1 at max rank. */
    progress: number;
    isMaxRank: boolean;
    hasCombatXp: boolean;
    profile: VeterancyProfile;
}

export function rankForKills(kills: number): number {
    for (let r = VETERANCY_RANKS.length - 1; r >= 1; r--) {
        if (kills >= VETERANCY_RANKS[r].killsRequired) return r;
    }
    return 0;
}

export function rankForXp(xp: number): number {
    for (let r = VETERANCY_RANKS.length - 1; r >= 1; r--) {
        if (xp >= VETERANCY_RANKS[r].xpRequired) return r;
    }
    return 0;
}

export function getVeterancyProfile(rank: number): VeterancyProfile {
    const idx = Math.max(0, Math.min(VETERANCY_RANKS.length - 1, rank | 0));
    return VETERANCY_RANKS[idx];
}

/**
 * Only non-hero, non-building, non-worker combat units earn Veterancy ranks.
 * Heroes already use the HeroProgression XP/leveling system.
 */
export function isVeterancyEligible(entityId: number): boolean {
    if (entityId < 0 || entityId >= MAX_ENTITIES) return false;
    const mask = Masks[entityId];
    if ((mask & ComponentMask.Combat) === 0) return false;
    if ((mask & ComponentMask.Hero) !== 0) return false;
    if (Combat.hp[entityId] <= 0 || Combat.maxHp[entityId] <= 1) return false;
    const uType = UnitType[entityId];
    if (uType === 1 || uType === 3 || uType === 14 || uType === 38 || uType === 55) return false;
    if (isBuildingType(uType)) return false;
    return true;
}

function applyRankPromotion(entityId: number, prevRank: number, nextRank: number, kills: number, xp: number): PromotionResult {
    const nextProfile = getVeterancyProfile(nextRank);
    if (nextRank <= prevRank) {
        return {
            promoted: false,
            kills,
            xp,
            newRank: prevRank,
            title: nextProfile.title,
            shortTag: nextProfile.shortTag,
            color: nextProfile.color,
            hpGain: 0,
        };
    }

    const prevProfile = getVeterancyProfile(prevRank);
    const dmgScale = nextProfile.damageMult / prevProfile.damageMult;
    const hpScale = nextProfile.maxHpMult / prevProfile.maxHpMult;

    const oldMaxHp = Combat.maxHp[entityId];
    const newMaxHp = Math.round(oldMaxHp * hpScale);
    const hpGain = Math.max(0, newMaxHp - oldMaxHp);

    Combat.maxHp[entityId] = newMaxHp;
    // Grant the newly gained max HP plus a crisp 10% battle-surge heal
    Combat.hp[entityId] = Math.min(newMaxHp, Combat.hp[entityId] + hpGain + Math.round(newMaxHp * 0.1));
    Combat.damage[entityId] = Math.round(Combat.damage[entityId] * dmgScale * 10) / 10;
    VeterancyState.rank[entityId] = nextRank;

    return {
        promoted: true,
        kills,
        xp,
        newRank: nextRank,
        title: nextProfile.title,
        shortTag: nextProfile.shortTag,
        color: nextProfile.color,
        hpGain,
    };
}

/**
 * Records a kill for `killerId`, grants kill XP, and applies incremental stat promotions
 * when crossing a Veterancy rank threshold.
 */
export function recordUnitKill(killerId: number): PromotionResult | null {
    if (!isVeterancyEligible(killerId)) return null;

    const nextKills = Math.min(65535, VeterancyState.kills[killerId] + 1);
    VeterancyState.kills[killerId] = nextKills;

    const nextXp = Math.min(65535, Math.max(VeterancyState.xp[killerId] + XP_PER_KILL, nextKills * XP_PER_KILL));
    VeterancyState.xp[killerId] = nextXp;

    const prevRank = VeterancyState.rank[killerId];
    const nextRank = Math.max(rankForKills(nextKills), rankForXp(nextXp));
    return applyRankPromotion(killerId, prevRank, nextRank, nextKills, nextXp);
}

/**
 * Awards combat XP when an eligible unit survives incoming damage or lands hits in battle.
 * Units that weather tough skirmishes visibly fill their XP bar and can earn promotions.
 */
export function recordCombatSurvivalXp(entityId: number, damageAmount: number, isDefender: boolean = true): PromotionResult | null {
    if (!isVeterancyEligible(entityId)) return null;
    if (damageAmount <= 0) return null;

    const maxHp = Math.max(1, Combat.maxHp[entityId]);
    const rawGain = isDefender
        ? Math.round((damageAmount / maxHp) * 48)
        : Math.round((damageAmount / maxHp) * 18);
    const xpGain = isDefender
        ? Math.max(4, Math.min(24, rawGain))
        : Math.max(3, Math.min(12, rawGain));

    const nextXp = Math.min(65535, VeterancyState.xp[entityId] + xpGain);
    VeterancyState.xp[entityId] = nextXp;

    const kills = VeterancyState.kills[entityId];
    const prevRank = VeterancyState.rank[entityId];
    const nextRank = Math.max(rankForKills(kills), rankForXp(nextXp));
    return applyRankPromotion(entityId, prevRank, nextRank, kills, nextXp);
}

/**
 * Computes normalized XP progress within the unit's current Veterancy tier for rendering
 * the overhead XP progression bar and chevron badge.
 */
export function getVeterancyXpProgress(entityId: number): VeterancyXpProgress {
    const valid = entityId >= 0 && entityId < MAX_ENTITIES;
    const rank = valid ? VeterancyState.rank[entityId] : 0;
    const kills = valid ? VeterancyState.kills[entityId] : 0;
    const rawXp = valid ? VeterancyState.xp[entityId] : 0;
    const xp = Math.max(rawXp, kills * XP_PER_KILL);
    const profile = getVeterancyProfile(rank);
    const maxRank = VETERANCY_RANKS.length - 1;
    const isMaxRank = rank >= maxRank;
    const currentFloorXp = profile.xpRequired;
    const nextRankXp = isMaxRank ? profile.xpRequired : VETERANCY_RANKS[rank + 1].xpRequired;
    const span = Math.max(1, nextRankXp - currentFloorXp);
    const progress = isMaxRank ? 1 : Math.max(0, Math.min(1, (xp - currentFloorXp) / span));

    return {
        rank,
        xp,
        kills,
        currentFloorXp,
        nextRankXp,
        progress,
        isMaxRank,
        hasCombatXp: rank > 0 || xp > 0 || kills > 0,
        profile,
    };
}

/** Multiplier applied to attack cooldown (lower = faster attacks). */
export function getVeterancyCooldownScale(entityId: number): number {
    if (entityId < 0 || entityId >= MAX_ENTITIES) return 1;
    const rank = VeterancyState.rank[entityId];
    if (rank === 0) return 1;
    return 1 / getVeterancyProfile(rank).attackSpeedMult;
}

/** Multiplier applied to incoming damage (lower = tougher veteran armor). */
export function getVeterancyDamageTakenScale(entityId: number): number {
    if (entityId < 0 || entityId >= MAX_ENTITIES) return 1;
    const rank = VeterancyState.rank[entityId];
    if (rank === 0) return 1;
    return 1 - getVeterancyProfile(rank).armorReduction;
}

/** Formats a readable badge for the unit selection HUD (empty string for fresh Recruits with 0 XP/kills). */
export function formatVeterancySummary(entityId: number): string {
    if (entityId < 0 || entityId >= MAX_ENTITIES) return '';
    const rank = VeterancyState.rank[entityId];
    const kills = VeterancyState.kills[entityId];
    const xp = VeterancyState.xp[entityId];
    if (rank === 0 && kills === 0 && xp === 0) return '';
    const profile = getVeterancyProfile(rank);
    const killWord = kills === 1 ? 'kill' : 'kills';
    if (rank === 0) {
        if (kills > 0) return `${kills} ${killWord}`;
        const nextXp = VETERANCY_RANKS[1].xpRequired;
        return `${profile.title} (${Math.min(xp, nextXp)}/${nextXp} XP)`;
    }
    if (kills === 0) return `${profile.shortTag} ${profile.title} (${xp} XP)`;
    return `${profile.shortTag} ${profile.title} (${kills} ${killWord})`;
}
