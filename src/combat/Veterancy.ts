import { Combat, ComponentMask, Masks, MAX_ENTITIES, UnitType, VeterancyState } from '../ecs/Components';
import { isBuildingType } from '../ecs/structureTypes';

export interface VeterancyProfile {
    rank: number;
    title: string;
    shortTag: string;
    killsRequired: number;
    damageMult: number;
    maxHpMult: number;
    attackSpeedMult: number;
    armorReduction: number; // Fractional incoming damage reduction (e.g. 0.06 = 6%)
    color: number;
}

export const VETERANCY_RANKS: readonly VeterancyProfile[] = [
    {
        rank: 0,
        title: 'Recruit',
        shortTag: '',
        killsRequired: 0,
        damageMult: 1.0,
        maxHpMult: 1.0,
        attackSpeedMult: 1.0,
        armorReduction: 0,
        color: 0x94a3b8,
    },
    {
        rank: 1,
        title: 'Veteran',
        shortTag: '★',
        killsRequired: 2,
        damageMult: 1.12,
        maxHpMult: 1.10,
        attackSpeedMult: 1.05,
        armorReduction: 0.06,
        color: 0xf59e0b, // Warm bronze-amber
    },
    {
        rank: 2,
        title: 'Elite',
        shortTag: '★★',
        killsRequired: 5,
        damageMult: 1.25,
        maxHpMult: 1.22,
        attackSpeedMult: 1.12,
        armorReduction: 0.12,
        color: 0xe2e8f0, // Gleaming silver
    },
    {
        rank: 3,
        title: 'Legend',
        shortTag: '★★★',
        killsRequired: 10,
        damageMult: 1.40,
        maxHpMult: 1.35,
        attackSpeedMult: 1.20,
        armorReduction: 0.18,
        color: 0xfde047, // Radiant gold
    },
];

export interface PromotionResult {
    promoted: boolean;
    kills: number;
    newRank: number;
    title: string;
    shortTag: string;
    color: number;
    hpGain: number;
}

export function rankForKills(kills: number): number {
    for (let r = VETERANCY_RANKS.length - 1; r >= 1; r--) {
        if (kills >= VETERANCY_RANKS[r].killsRequired) return r;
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

/**
 * Records a kill for `killerId` and applies incremental stat promotions when
 * crossing a Veterancy rank threshold.
 */
export function recordUnitKill(killerId: number): PromotionResult | null {
    if (!isVeterancyEligible(killerId)) return null;

    const nextKills = Math.min(65535, VeterancyState.kills[killerId] + 1);
    VeterancyState.kills[killerId] = nextKills;

    const prevRank = VeterancyState.rank[killerId];
    const nextRank = rankForKills(nextKills);
    const nextProfile = getVeterancyProfile(nextRank);

    if (nextRank <= prevRank) {
        return {
            promoted: false,
            kills: nextKills,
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

    const oldMaxHp = Combat.maxHp[killerId];
    const newMaxHp = Math.round(oldMaxHp * hpScale);
    const hpGain = Math.max(0, newMaxHp - oldMaxHp);

    Combat.maxHp[killerId] = newMaxHp;
    // Grant the newly gained max HP plus a crisp 10% battle-surge heal
    Combat.hp[killerId] = Math.min(newMaxHp, Combat.hp[killerId] + hpGain + Math.round(newMaxHp * 0.1));
    Combat.damage[killerId] = Math.round(Combat.damage[killerId] * dmgScale * 10) / 10;
    VeterancyState.rank[killerId] = nextRank;

    return {
        promoted: true,
        kills: nextKills,
        newRank: nextRank,
        title: nextProfile.title,
        shortTag: nextProfile.shortTag,
        color: nextProfile.color,
        hpGain,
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

/** Formats a readable badge for the unit selection HUD (empty string for Recruits with 0 kills). */
export function formatVeterancySummary(entityId: number): string {
    if (entityId < 0 || entityId >= MAX_ENTITIES) return '';
    const rank = VeterancyState.rank[entityId];
    const kills = VeterancyState.kills[entityId];
    if (rank === 0 && kills === 0) return '';
    const profile = getVeterancyProfile(rank);
    const killWord = kills === 1 ? 'kill' : 'kills';
    if (rank === 0) return `${kills} ${killWord}`;
    return `${profile.shortTag} ${profile.title} (${kills} ${killWord})`;
}
