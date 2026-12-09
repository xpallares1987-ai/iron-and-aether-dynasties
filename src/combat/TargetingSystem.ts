import {
    Faction, Combat, Flying, StealthState
} from '../ecs/Components';


/** Check if a unit type is a static building/structure */
export function isStructureTarget(type: number): boolean {
    return type === 4 || type === 5 || type === 7 || type === 9 || type === 10 ||
           type === 11 || type === 22 || type === 23 || type === 32 || type === 45 ||
           type === 46 || type === 168 || (type >= 200 && type <= 240) ||
           (type >= 260 && type <= 263);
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
