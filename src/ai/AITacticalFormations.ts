import type { AIDifficultyLevel } from './AIDifficulty';
import { getAIPersonalityProfile, type AIPersonalityId } from './AIPersonality';
import { isCavalryUnit, type FormationType } from '../morale/Formations';

export interface EnemyCompositionSnapshot {
    total: number;
    cavalry: number;
    ranged: number;
    siegeOrCaster: number;
    melee: number;
}

export interface AICounterFormationInput {
    difficulty: AIDifficultyLevel;
    role: 'assault_main' | 'assault_flank' | 'defense';
    squadSize: number;
    enemy: EnemyCompositionSnapshot;
    /** True when the defending force is heavily outnumbered or enemies are near the base. */
    underHeavyPressure?: boolean;
    /** Optional AI personality bias used when no hard enemy counter takes precedence. */
    personality?: AIPersonalityId;
}

const SIEGE_AND_CASTER_TYPES = new Set<number>([13, 19, 26, 27, 28, 37, 42, 54, 153]);
const RANGED_TYPES = new Set<number>([2, 17, 43]);

/** Classifies a list of enemy unit types into tactical counter categories. */
export function analyzeEnemyComposition(unitTypes: readonly number[]): EnemyCompositionSnapshot {
    let cavalry = 0;
    let ranged = 0;
    let siegeOrCaster = 0;
    let melee = 0;

    for (let i = 0; i < unitTypes.length; i++) {
        const ut = unitTypes[i];
        if (isCavalryUnit(ut)) cavalry++;
        else if (SIEGE_AND_CASTER_TYPES.has(ut)) siegeOrCaster++;
        else if (RANGED_TYPES.has(ut)) ranged++;
        else melee++;
    }

    return {
        total: unitTypes.length,
        cavalry,
        ranged,
        siegeOrCaster,
        melee,
    };
}

/**
 * Selects the optimal AI counter-formation for assaults and base defense.
 * Scales cleanly with difficulty:
 *  - Easy: Standard Line (0) only.
 *  - Medium: Personality-flavored assault/defense formations.
 *  - Hard / Brutal / Endless: Full rock-paper-scissors counter-formations with personality fallback.
 */
export function chooseAICounterFormation(input: AICounterFormationInput): FormationType {
    const { difficulty, role, squadSize, enemy, underHeavyPressure = false, personality } = input;
    if (squadSize < 3 || difficulty === 'Easy') {
        return 0; // Standard Line
    }

    const pProfile = getAIPersonalityProfile(personality);

    if (difficulty === 'Medium') {
        if (role === 'defense') return underHeavyPressure ? 5 : (personality ? pProfile.preferredDefenseFormation : 2);
        return role === 'assault_flank' || role === 'assault_main'
            ? (personality ? pProfile.preferredAssaultFormation : 1)
            : 0;
    }

    // Hard / Brutal / Endless: true tactical counter-formations
    const total = Math.max(1, enemy.total);
    const cavRatio = enemy.cavalry / total;
    const rangedRatio = enemy.ranged / total;
    const siegeRatio = enemy.siegeOrCaster / total;

    if (role === 'assault_flank') {
        // Flank cavalry / fast raiders: disperse against siege/magic, otherwise Wedge punch
        if (enemy.siegeOrCaster >= 2 && siegeRatio >= 0.25) return 4; // Loose Skirmish
        return 1; // Wedge charge
    }

    if (role === 'defense') {
        // Base defense: brace against cavalry first, Square Box when surrounded/outnumbered, Shield Wall vs archers
        if (enemy.cavalry >= 2 && cavRatio >= 0.28) return 3; // Phalanx anti-cavalry
        if (underHeavyPressure) return 5; // Square Box 360° flank immunity
        if (enemy.siegeOrCaster >= 2 && siegeRatio >= 0.25) return 4; // Loose Skirmish vs siege
        if (enemy.ranged >= 3 && rangedRatio >= 0.35) return 2; // Shield Wall vs archers
        return pProfile.preferredDefenseFormation;
    }

    // Main assault force: counter dominant threat, else personality preferred assault formation
    if (enemy.cavalry >= 2 && cavRatio >= 0.3) return 3;          // Phalanx vs cavalry
    if (enemy.siegeOrCaster >= 2 && siegeRatio >= 0.25) return 4; // Loose Skirmish vs siege/casters
    if (enemy.ranged >= 3 && rangedRatio >= 0.38) return 2;       // Shield Wall vs heavy archers
    return pProfile.preferredAssaultFormation;
}
