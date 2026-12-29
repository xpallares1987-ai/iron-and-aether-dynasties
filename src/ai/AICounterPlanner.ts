import {
    Combat,
    ComponentMask,
    Faction,
    Flying,
    Masks,
    Transform,
    UnitType,
    snapshotActiveEntities,
} from '../ecs/Components';
import { isBuildingType, isTownHall } from '../ecs/structureTypes';
import type { AIDifficultyLevel } from './AIDifficulty';
import type { AIPersonalityId } from './AIPersonality';

export type CounterFocusId =
    | 'Balanced'
    | 'Anti-Cavalry'
    | 'Siege Breaker'
    | 'Anti-Air'
    | 'Skirmish Counter'
    | 'Fortify Defense';

export type BarracksUnitKey = 'Fighter' | 'Pikeman' | 'Archer' | 'Cavalry' | 'Healer';

export interface EnemyThreatProfile {
    melee: number;
    ranged: number;
    cavalry: number;
    flyers: number;
    siege: number;
    casters: number;
    towers: number;
    walls: number;
    heroes: number;
    totalCombatUnits: number;
    enemyNearBase: boolean;
    enemyNearBaseCount: number;
}

export interface CounterUnitPlan {
    focus: CounterFocusId;
    focusLabel: string;
    weights: Record<BarracksUnitKey, number>;
    preferSiegeRam: boolean;
    adaptationStrength: number;
}

export interface CounterStructurePlan {
    extraTowers: number;
    extraBarracks: number;
    earlySiegeWorkshop: boolean;
    earlyAirBuilding: boolean;
    priorityBuilding: 'None' | 'SiegeWorkshop' | 'AirBuilding' | 'Tower' | 'Barracks';
}

const CAVALRY_TYPES = new Set<number>([8, 57, 59, 61, 62, 65, 66]);
const RANGED_TYPES = new Set<number>([2, 13, 17, 28, 35, 38, 41, 43]);
const SIEGE_TYPES = new Set<number>([10, 26, 27, 47, 54, 55, 58, 63, 67, 153]);
const CASTER_TYPES = new Set<number>([11, 14, 19, 37, 39, 42]);
const TOWER_TYPES = new Set<number>([4, 22, 23, 45]);
const WALL_TYPES = new Set<number>([24, 32]);
const FLYER_TYPES = new Set<number>([48, 49, 50, 56, 60, 64, 77, 79]);

export type ThreatRole =
    | 'melee'
    | 'ranged'
    | 'cavalry'
    | 'flyer'
    | 'siege'
    | 'caster'
    | 'tower'
    | 'wall'
    | 'other';

export function classifyUnitThreatRole(unitType: number, isFlying: boolean = false): ThreatRole {
    if (TOWER_TYPES.has(unitType)) return 'tower';
    if (WALL_TYPES.has(unitType)) return 'wall';
    if (unitType === 1 || isBuildingType(unitType)) return 'other';
    if (isFlying || FLYER_TYPES.has(unitType)) return 'flyer';
    if (CAVALRY_TYPES.has(unitType)) return 'cavalry';
    if (SIEGE_TYPES.has(unitType)) return 'siege';
    if (RANGED_TYPES.has(unitType)) return 'ranged';
    if (CASTER_TYPES.has(unitType)) return 'caster';
    return 'melee';
}

export function scanEnemyThreatProfile(
    myFactionId: number,
    enemyFactionId: number,
    nearBaseRadius: number = 1500
): EnemyThreatProfile {
    const profile: EnemyThreatProfile = {
        melee: 0,
        ranged: 0,
        cavalry: 0,
        flyers: 0,
        siege: 0,
        casters: 0,
        towers: 0,
        walls: 0,
        heroes: 0,
        totalCombatUnits: 0,
        enemyNearBase: false,
        enemyNearBaseCount: 0,
    };

    const myBases: { x: number; y: number }[] = [];
    const active = snapshotActiveEntities();
    for (let idx = 0; idx < active.length; idx++) {
        const i = active[idx];
        if ((Masks[i] & ComponentMask.Faction) !== 0 && Faction[i] === myFactionId && isTownHall(UnitType[i]) && Combat.hp[i] > 0) {
            myBases.push({ x: Transform.x[i], y: Transform.y[i] });
        }
    }

    const nearSq = nearBaseRadius * nearBaseRadius;
    for (let idx = 0; idx < active.length; idx++) {
        const i = active[idx];
        if ((Masks[i] & ComponentMask.Faction) === 0 || Faction[i] !== enemyFactionId) continue;
        if ((Masks[i] & ComponentMask.Combat) !== 0 && Combat.hp[i] <= 0) continue;

        const ut = UnitType[i];
        const isHero = (Masks[i] & ComponentMask.Hero) !== 0;
        if (isHero) profile.heroes++;

        const role = classifyUnitThreatRole(ut, Flying[i] === 1);
        switch (role) {
            case 'tower':
                profile.towers++;
                break;
            case 'wall':
                profile.walls++;
                break;
            case 'flyer':
                profile.flyers++;
                profile.totalCombatUnits++;
                break;
            case 'cavalry':
                profile.cavalry++;
                profile.totalCombatUnits++;
                break;
            case 'siege':
                profile.siege++;
                profile.totalCombatUnits++;
                break;
            case 'ranged':
                profile.ranged++;
                profile.totalCombatUnits++;
                break;
            case 'caster':
                profile.casters++;
                profile.totalCombatUnits++;
                break;
            case 'melee':
                profile.melee++;
                profile.totalCombatUnits++;
                break;
            default:
                break;
        }

        if (ut !== 1 && !isBuildingType(ut)) {
            for (let b = 0; b < myBases.length; b++) {
                const dx = Transform.x[i] - myBases[b].x;
                const dy = Transform.y[i] - myBases[b].y;
                if (dx * dx + dy * dy < nearSq) {
                    profile.enemyNearBase = true;
                    profile.enemyNearBaseCount++;
                    break;
                }
            }
        }
    }

    return profile;
}

export function getDifficultyAdaptationStrength(difficulty: AIDifficultyLevel): number {
    switch (difficulty) {
        case 'Easy':
            return 0.15;
        case 'Medium':
            return 0.55;
        case 'Hard':
            return 0.85;
        case 'Brutal':
        case 'Endless':
            return 1.0;
        default:
            return 0.55;
    }
}

function getBasePersonalityWeights(personality: AIPersonalityId): Record<BarracksUnitKey, number> {
    switch (personality) {
        case 'rusher':
            return { Fighter: 0.36, Pikeman: 0.12, Archer: 0.22, Cavalry: 0.24, Healer: 0.06 };
        case 'boomer':
            return { Fighter: 0.24, Pikeman: 0.16, Archer: 0.28, Cavalry: 0.18, Healer: 0.14 };
        case 'turtle':
            return { Fighter: 0.22, Pikeman: 0.24, Archer: 0.32, Cavalry: 0.08, Healer: 0.14 };
        case 'balanced':
        default:
            return { Fighter: 0.28, Pikeman: 0.16, Archer: 0.26, Cavalry: 0.18, Healer: 0.12 };
    }
}

function blendAndNormalizeWeights(
    base: Record<BarracksUnitKey, number>,
    target: Record<BarracksUnitKey, number>,
    alpha: number
): Record<BarracksUnitKey, number> {
    const keys: BarracksUnitKey[] = ['Fighter', 'Pikeman', 'Archer', 'Cavalry', 'Healer'];
    const out: Record<BarracksUnitKey, number> = {
        Fighter: 0,
        Pikeman: 0,
        Archer: 0,
        Cavalry: 0,
        Healer: 0,
    };
    let sum = 0;
    for (const k of keys) {
        const v = Math.max(0.02, base[k] * (1 - alpha) + target[k] * alpha);
        out[k] = v;
        sum += v;
    }
    for (const k of keys) {
        out[k] /= sum;
    }
    return out;
}

/**
 * Computes reactive barracks production weights and tactical counter focus
 * based on scouted/active opposing army composition, difficulty, and personality.
 */
export function computeCounterUnitPlan(
    threat: EnemyThreatProfile,
    difficulty: AIDifficultyLevel,
    personality: AIPersonalityId,
    injuredAllyRatio: number = 0
): CounterUnitPlan {
    const alpha = getDifficultyAdaptationStrength(difficulty);
    const base = getBasePersonalityWeights(personality);
    const total = Math.max(1, threat.totalCombatUnits);

    let focus: CounterFocusId = 'Balanced';
    let focusLabel = 'Balanced Forces';
    let target: Record<BarracksUnitKey, number> = { ...base };
    let preferSiegeRam = false;

    const cavShare = threat.cavalry / total;
    const rangedSiegeShare = (threat.ranged + threat.siege + threat.casters) / total;
    const fortifications = threat.towers + threat.walls;

    if (threat.flyers >= 2) {
        focus = 'Anti-Air';
        focusLabel = 'Anti-Air Screen';
        target = { Fighter: 0.14, Pikeman: 0.10, Archer: 0.52, Cavalry: 0.08, Healer: 0.16 };
    } else if (threat.cavalry >= 3 && cavShare >= 0.24) {
        focus = 'Anti-Cavalry';
        focusLabel = 'Countering Cavalry';
        target = { Fighter: 0.14, Pikeman: 0.44, Archer: 0.22, Cavalry: 0.08, Healer: 0.12 };
    } else if (fortifications >= 3) {
        focus = 'Siege Breaker';
        focusLabel = 'Siege Breaker';
        target = { Fighter: 0.34, Pikeman: 0.18, Archer: 0.20, Cavalry: 0.10, Healer: 0.18 };
        preferSiegeRam = alpha >= 0.5;
    } else if ((threat.ranged + threat.siege) >= 4 && rangedSiegeShare >= 0.34) {
        focus = 'Skirmish Counter';
        focusLabel = 'Flanking Ranged';
        target = { Fighter: 0.20, Pikeman: 0.10, Archer: 0.18, Cavalry: 0.40, Healer: 0.12 };
    } else if (threat.enemyNearBase && threat.enemyNearBaseCount >= 3) {
        focus = 'Fortify Defense';
        focusLabel = 'Base Defense';
        target = { Fighter: 0.26, Pikeman: 0.24, Archer: 0.30, Cavalry: 0.08, Healer: 0.12 };
    }

    // Boost healer share slightly if our army is bruised
    if (injuredAllyRatio > 0.3 && alpha >= 0.5) {
        target = {
            ...target,
            Healer: Math.min(0.24, target.Healer + 0.06),
        };
    }

    const weights = focus === 'Balanced'
        ? blendAndNormalizeWeights(base, target, alpha * 0.5)
        : blendAndNormalizeWeights(base, target, alpha);

    // Easy AI rarely telegraphs or executes strict counter pivots
    if (difficulty === 'Easy' && focus !== 'Fortify Defense') {
        focus = 'Balanced';
        focusLabel = 'Standard Wave';
        preferSiegeRam = false;
    }

    return {
        focus,
        focusLabel,
        weights,
        preferSiegeRam,
        adaptationStrength: alpha,
    };
}

export function pickBarracksUnitFromPlan(plan: CounterUnitPlan, roll: number): BarracksUnitKey {
    const clamped = Math.max(0, Math.min(0.999999, roll));
    const order: BarracksUnitKey[] = ['Fighter', 'Pikeman', 'Archer', 'Cavalry', 'Healer'];
    let acc = 0;
    for (let i = 0; i < order.length; i++) {
        const key = order[i];
        acc += plan.weights[key];
        if (clamped < acc) return key;
    }
    return 'Fighter';
}

/**
 * Recommends reactive counter-buildings (early Siege Workshop against fortifications,
 * early Air Building against flyers/turtling, extra Guard Towers against rushes).
 */
export function computeCounterStructurePlan(
    threat: EnemyThreatProfile,
    difficulty: AIDifficultyLevel,
    personality: AIPersonalityId,
    currentWave: number
): CounterStructurePlan {
    const alpha = getDifficultyAdaptationStrength(difficulty);
    const fortifications = threat.towers + threat.walls;

    const earlySiegeWorkshop =
        alpha >= 0.5 && fortifications >= 3 && currentWave >= 1;
    const earlyAirBuilding =
        alpha >= 0.55 && (threat.flyers >= 2 || fortifications >= 4) && currentWave >= 1;

    let extraTowers = 0;
    if (threat.enemyNearBase && threat.enemyNearBaseCount >= 2 && alpha >= 0.5) {
        extraTowers += 2;
    } else if ((threat.cavalry >= 3 || threat.melee >= 6) && alpha >= 0.55) {
        extraTowers += 1;
    }
    if (personality === 'turtle') {
        extraTowers += 1;
    }

    let extraBarracks = 0;
    if (alpha >= 0.8 && threat.totalCombatUnits >= 10) {
        extraBarracks = 1;
    }

    let priorityBuilding: CounterStructurePlan['priorityBuilding'] = 'None';
    if (threat.enemyNearBase && extraTowers > 0) {
        priorityBuilding = 'Tower';
    } else if (earlySiegeWorkshop) {
        priorityBuilding = 'SiegeWorkshop';
    } else if (earlyAirBuilding) {
        priorityBuilding = 'AirBuilding';
    } else if (extraBarracks > 0) {
        priorityBuilding = 'Barracks';
    }

    return {
        extraTowers,
        extraBarracks,
        earlySiegeWorkshop,
        earlyAirBuilding,
        priorityBuilding,
    };
}
