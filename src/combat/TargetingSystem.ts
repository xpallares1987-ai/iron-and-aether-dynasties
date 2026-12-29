import {
    Faction, Combat, Flying, StealthState
} from '../ecs/Components';
import { isBuildingType } from '../ecs/structureTypes';


/** Check if a unit type is a static building/structure */
export function isStructureTarget(type: number): boolean {
    // 200-240 keeps the legacy targeting rule for that ID block (weapon teams included).
    return isBuildingType(type) || (type >= 200 && type <= 240);
}

/**
 * Calculates priority weight for choosing a target based on rock-paper-scissors matchup rules.
 * Higher score = higher priority target.
 */
export function getTargetPriorityScore(attackerType: number, targetType: number): number {
    let weight = 0;

    // Cavalry / Aerial / Fast Scouts -> Archers & Healers & Spellcasters
    if (attackerType === 8 || attackerType === 24 || attackerType === 25 || attackerType === 35) {
        if (targetType === 2 || targetType === 17 || targetType === 6 || targetType === 21 ||
            targetType === 28 || targetType === 19 || targetType === 34) {
            weight = 2;
        }
    }
    // Pikemen -> Cavalry & Mounted Units
    else if (attackerType === 12) {
        if (targetType === 8 || targetType === 24 || targetType === 25) {
            weight = 2;
        }
    }
    // Archers -> Light / Unarmored Infantry & Healers
    else if (attackerType === 2 || attackerType === 17 || attackerType === 42) {
        if (targetType === 6 || targetType === 21 || targetType === 2 || targetType === 17 ||
            targetType === 28 || targetType === 19) {
            weight = 2;
        }
    }
    // Catapults, Rams, Battleships -> Buildings / Fortifications
    else if (attackerType === 13 || attackerType === 27 || attackerType === 26 ||
             attackerType === 44 || attackerType === 47) {
        if (isStructureTarget(targetType)) {
            weight = 3;
        }
    }
    // Defensive Towers -> Siege, Heroes, Naval Vessels
    else if (attackerType === 4 || attackerType === 22 || attackerType === 23 ||
             attackerType === 45 || attackerType === 10) {
        if (targetType === 13 || targetType === 26 || targetType === 27 || targetType === 47 ||
            targetType === 50 || targetType === 15 || targetType === 21 || targetType === 28 ||
            targetType === 19) {
            weight = 2;
        }
    }
    // Coastal Shore Cannons -> Prioritize Naval Vessels
    else if (attackerType === 168) {
        if (targetType === 47 || targetType === 48 || targetType === 49 || targetType === 56 ||
            targetType === 57 || targetType === 58 || targetType === 59 || targetType === 60 ||
            targetType === 61 || targetType === 160) {
            weight = 5;
        } else {
            weight = 2;
        }
    }

    // Global rule: Deprioritize buildings for standard non-siege ground units
    const isBuilding = isStructureTarget(targetType);
    if (isBuilding && attackerType !== 13 && attackerType !== 27 && attackerType !== 26 &&
        attackerType !== 44 && attackerType !== 47 && attackerType !== 168) {
        weight = -1;
    }

    return weight;
}

export interface TargetingFilter {
    canAttackAir?: boolean;
    canAttackGround?: boolean;
    maxRange: number;
}

/**
 * Smart attack-move target prioritization combining matchup weight, low-HP focus fire,
 * high-threat targets (heroes/casters/siege), and strong wall/structure deprioritization
 * for standard combat units.
 */
export function computeSmartTargetScore(
    attackerType: number,
    targetType: number,
    targetHp: number,
    targetMaxHp: number,
    distSq: number,
    isHeroTarget: boolean = false,
    isCasterOrHealerTarget: boolean = false
): number {
    let score = -distSq * 0.1;
    const basePriority = getTargetPriorityScore(attackerType, targetType);
    score += basePriority * 10000;

    // Walls (11) & Gates (32) get extra deprioritization for non-siege attackers so armies focus threats first
    const isWallOrGate = targetType === 11 || targetType === 32;
    const isSiege = attackerType === 13 || attackerType === 26 || attackerType === 27 || attackerType === 44 || attackerType === 47;
    if (isWallOrGate && !isSiege) {
        score -= 22000;
    }

    // Smooth low-HP finish-off bonus (prioritizes wounded combat units over healthy structures)
    const isStruct = isStructureTarget(targetType);
    const maxHp = Math.max(1, targetMaxHp);
    const hpRatio = Math.max(0, Math.min(1, targetHp / maxHp));
    if (!isStruct || isSiege) {
        if (hpRatio < 0.25) score += 36000;
        else if (hpRatio < 0.50) score += 19000;
        else if (hpRatio < 0.75) score += 7000;
    }

    // High-threat targets
    if (isHeroTarget) score += 26000;
    if (isCasterOrHealerTarget) score += 21000;
    if (!isStruct && (targetType === 13 || targetType === 27 || targetType === 44)) {
        score += 16000; // Prioritize enemy artillery
    }

    return score;
}

/** Evaluates whether an attacker can legally target a victim */
export function isValidTarget(attackerId: number, targetId: number, filter?: TargetingFilter): boolean {
    if (attackerId === targetId) return false;
    if (Combat.hp[targetId] <= 0) return false;
    if (Faction[targetId] === Faction[attackerId]) return false;

    // Cloaked / Stealthed targets cannot be attacked unless revealed
    if (StealthState.isStealthed[targetId] === 1 && StealthState.isDetected[targetId] === 0) {
        return false;
    }


    // Flying check
    if (filter) {
        const isTargetFlying = Flying[targetId] === 1;
        if (isTargetFlying && filter.canAttackAir === false) return false;
        if (!isTargetFlying && filter.canAttackGround === false) return false;
    }

    return true;
}
