import { simulationRandom } from '../core/DeterministicRandom';
import {
    Combat,
    ComponentMask,
    Faction,
    FormationOffsetX,
    FormationOffsetY,
    Masks,
    MoraleState,
    Squad,
    SquadTargetX,
    SquadTargetY,
    Transform,
    UnitType,
    snapshotActiveEntities,
} from '../ecs/Components';
import { isBuildingType, isTownHall } from '../ecs/structureTypes';
import { computeFormationOffsets, getFormationInfo, type FormationType } from '../morale/Formations';
import type { WeatherType } from '../weather/WeatherManager';
import type { AIDifficultyProfile } from './AIDifficulty';
import type { AIPersonalityId, AIPersonalityProfile } from './AIPersonality';
import { analyzeEnemyComposition, chooseAICounterFormation } from './AITacticalFormations';
import type { ProductionBuildingRef } from './AIEconomyController';

export type AIWavePosture =
    | 'Gathering'
    | 'Assaulting'
    | 'Defending'
    | 'Retreating'
    | 'Raiding Objective';

export interface AIArmyCensusInput {
    myFactionId: number;
    enemyFactionId: number;
    mainSquadId: number;
    flankSquadId: number;
    objectiveSquadId: number;
    scoutSquadId: number;
    obeliskSquadId: number;
    retreatingHeroIds: ReadonlySet<number>;
}

export interface AIArmyCensus {
    px: number;
    py: number;
    enemyCount: number;
    wx: number;
    wy: number;
    workerCountWeight: number;
    necroId: number;
    targetId: number;
    myBaseId: number;
    myTotalHP: number;
    enemyTotalHP: number;
    currentArmySize: number;
    injuredAllyRatio: number;
    myTowers: { x: number; y: number }[];
    myBarracks: ProductionBuildingRef[];
    mySiegeWorkshops: ProductionBuildingRef[];
    myDocks: ProductionBuildingRef[];
    myAirBuildings: ProductionBuildingRef[];
}

/**
 * Single-pass ECS census scanning friendly/enemy forces, production structures,
 * and assigning non-reserved friendly combat units to main/flank squads.
 */
export function collectAIArmyCensus(input: AIArmyCensusInput): AIArmyCensus {
    let px = 0;
    let py = 0;
    let enemyCount = 0;
    let wx = 0;
    let wy = 0;
    let workerCountWeight = 0;
    let necroId = -1;
    let targetId = -1;
    let myBaseId = -1;
    let myTotalHP = 0;
    let enemyTotalHP = 0;
    let currentArmySize = 0;
    let myInjuredCount = 0;
    let myTotalCombatCount = 0;

    const myTowers: { x: number; y: number }[] = [];
    const myBarracks: ProductionBuildingRef[] = [];
    const mySiegeWorkshops: ProductionBuildingRef[] = [];
    const myDocks: ProductionBuildingRef[] = [];
    const myAirBuildings: ProductionBuildingRef[] = [];

    for (const i of snapshotActiveEntities()) {
        if ((Masks[i] & ComponentMask.Faction) === 0) continue;

        if (Faction[i] === input.enemyFactionId) {
            if (UnitType[i] === 1) {
                wx += Transform.x[i];
                wy += Transform.y[i];
                workerCountWeight++;
            } else if (isTownHall(UnitType[i])) {
                wx += Transform.x[i] * 0.1;
                wy += Transform.y[i] * 0.1;
                workerCountWeight += 0.1;
            }

            px += Transform.x[i];
            py += Transform.y[i];
            enemyCount++;
            if ((Masks[i] & ComponentMask.Combat) !== 0) {
                targetId = i;
                enemyTotalHP += Combat.hp[i];
            }
        } else if (Faction[i] === input.myFactionId) {
            const ut = UnitType[i];
            if (ut === 7) myBarracks.push({ id: i, x: Transform.x[i], y: Transform.y[i] });
            if (ut === 29) mySiegeWorkshops.push({ id: i, x: Transform.x[i], y: Transform.y[i] });
            if (ut === 46 || ut === 72 || ut === 73 || ut === 74) myDocks.push({ id: i, x: Transform.x[i], y: Transform.y[i] });
            if (ut === 68 || ut === 69 || ut === 70 || ut === 71) myAirBuildings.push({ id: i, x: Transform.x[i], y: Transform.y[i] });
            if (ut === 19) necroId = i;
            if (ut === 4 || ut === 45 || isTownHall(ut)) myTowers.push({ x: Transform.x[i], y: Transform.y[i] });

            if ((Masks[i] & ComponentMask.Combat) !== 0) {
                if (isTownHall(ut) && myBaseId === -1) {
                    myBaseId = i;
                }
                if (!isBuildingType(ut)) {
                    myTotalHP += Combat.hp[i];
                    if (ut !== 1 && ut !== 29 && ut !== 30 && ut !== 31) {
                        currentArmySize++;
                        myTotalCombatCount++;
                        if (Combat.maxHp[i] > 0 && Combat.hp[i] < Combat.maxHp[i] * 0.72) {
                            myInjuredCount++;
                        }
                        const isReservedSquad =
                            Squad[i] === input.objectiveSquadId ||
                            Squad[i] === input.scoutSquadId ||
                            Squad[i] === input.obeliskSquadId ||
                            input.retreatingHeroIds.has(i);
                        if (!isReservedSquad) {
                            if (ut === 8 || ut === 57 || ut === 59 || ut === 61 || ut === 62 || ut === 65 || ut === 66) {
                                Squad[i] = input.flankSquadId;
                            } else {
                                Squad[i] = input.mainSquadId;
                            }
                        }
                    }
                }
            }
        }
    }

    return {
        px,
        py,
        enemyCount,
        wx,
        wy,
        workerCountWeight,
        necroId,
        targetId,
        myBaseId,
        myTotalHP,
        enemyTotalHP,
        currentArmySize,
        injuredAllyRatio: myTotalCombatCount > 0 ? myInjuredCount / myTotalCombatCount : 0,
        myTowers,
        myBarracks,
        mySiegeWorkshops,
        myDocks,
        myAirBuildings,
    };
}

export interface WeatherCelestialWaveTimingInput {
    myFactionName: string;
    weather: WeatherType;
    season: string;
    isDay: boolean;
    celestialEvent: string;
    isWaterFrozen: boolean;
}

export interface WeatherCelestialWaveTiming {
    waveSizeMultiplier: number;
    shouldAccelerateWaveTimer: boolean;
    preferFrozenRiverFlank: boolean;
    preferNocturnalAmbush: boolean;
    reason: string | null;
}

/**
 * Computes weather, day/night, and celestial wave-timing adjustments so the AI
 * exploits Blood Moons, Undead nocturnal speed, frozen river crossings, and Sandstorm cover.
 */
export function evaluateWeatherCelestialWaveTiming(
    input: WeatherCelestialWaveTimingInput,
): WeatherCelestialWaveTiming {
    const isNight = !input.isDay;
    const isUndead = input.myFactionName === 'Undead';
    const isNightElves = input.myFactionName === 'NightElves';

    if (input.celestialEvent === 'BloodMoon') {
        return {
            waveSizeMultiplier: 0.82,
            shouldAccelerateWaveTimer: true,
            preferFrozenRiverFlank: input.isWaterFrozen,
            preferNocturnalAmbush: isNightElves && isNight,
            reason: 'Blood Moon Surge',
        };
    }

    if (isUndead && isNight) {
        return {
            waveSizeMultiplier: 0.85,
            shouldAccelerateWaveTimer: true,
            preferFrozenRiverFlank: input.isWaterFrozen,
            preferNocturnalAmbush: false,
            reason: 'Nocturnal Undead Push',
        };
    }

    if (input.isWaterFrozen && (input.weather === 'Blizzard' || input.season === 'Winter')) {
        return {
            waveSizeMultiplier: 0.92,
            shouldAccelerateWaveTimer: false,
            preferFrozenRiverFlank: true,
            preferNocturnalAmbush: isNightElves && isNight,
            reason: 'Frozen River Flank',
        };
    }

    if (input.weather === 'Sandstorm') {
        return {
            waveSizeMultiplier: 0.9,
            shouldAccelerateWaveTimer: false,
            preferFrozenRiverFlank: false,
            preferNocturnalAmbush: isNightElves && isNight,
            reason: 'Sandstorm Ambush Cover',
        };
    }

    if (input.weather === 'Thunderstorm' && input.celestialEvent === 'SolarEclipse') {
        return {
            waveSizeMultiplier: 0.88,
            shouldAccelerateWaveTimer: true,
            preferFrozenRiverFlank: false,
            preferNocturnalAmbush: isNightElves && isNight,
            reason: 'Arcane Storm Strike',
        };
    }

    return {
        waveSizeMultiplier: 1.0,
        shouldAccelerateWaveTimer: false,
        preferFrozenRiverFlank: false,
        preferNocturnalAmbush: isNightElves && isNight,
        reason: null,
    };
}

export interface AIFormationMemory {
    lastMainFormation: FormationType;
    lastFlankFormation: FormationType;
    lastFormationEvalTime: number;
}

export interface AIFormationRecorder {
    isRecording?: boolean;
    recordCombatEvent?: (ev: {
        timestampMs: number;
        turn: number;
        kind: 'formation';
        faction: number;
        x: number;
        y: number;
        formation: FormationType;
        summary: string;
        detail: string;
    }) => void;
}

export function collectOpposingCombatTypes(enemyFactionId: number): number[] {
    const types: number[] = [];
    for (const i of snapshotActiveEntities()) {
        if ((Masks[i] & ComponentMask.Combat) === 0 || Combat.hp[i] <= 0) continue;
        if (Faction[i] !== enemyFactionId) continue;
        const ut = UnitType[i];
        if (ut === 1 || isBuildingType(ut)) continue;
        types.push(ut);
    }
    return types;
}

export function applyFormationGeometry(
    units: number[],
    cx: number,
    cy: number,
    targetX: number,
    targetY: number,
    formation: FormationType,
    previousFormation: FormationType,
    myFactionId: number,
    gameTime: number,
    simTick: number,
    replayManager?: AIFormationRecorder,
): FormationType {
    const N = units.length;
    if (N === 0) return previousFormation;
    const avgX = cx / N;
    const avgY = cy / N;
    const dx = targetX - avgX;
    const dy = targetY - avgY;
    const theta = (dx * dx + dy * dy > 100) ? Math.atan2(dy, dx) : 0;

    const offsets = computeFormationOffsets(units, formation, theta, (id) => UnitType[id]);
    for (let i = 0; i < offsets.length; i++) {
        const { entityId, offsetX, offsetY } = offsets[i];
        MoraleState.formationType[entityId] = formation;
        MoraleState.facingAngle[entityId] = theta;
        FormationOffsetX[entityId] = offsetX;
        FormationOffsetY[entityId] = offsetY;
    }

    if (formation !== previousFormation && replayManager?.isRecording && replayManager.recordCombatEvent) {
        const info = getFormationInfo(formation);
        replayManager.recordCombatEvent({
            timestampMs: gameTime * 1000,
            turn: Math.floor(simTick / 3),
            kind: 'formation',
            faction: myFactionId,
            x: avgX,
            y: avgY,
            formation,
            summary: `${myFactionId === 0 ? 'Player 1 AI' : 'AI Opponent'} countered with ${info.name} (${N} units)`,
            detail: info.buffSummary,
        });
    }
    return formation;
}

export interface AIWaveManeuverContext {
    myFactionId: number;
    enemyFactionId: number;
    mainSquadId: number;
    flankSquadId: number;
    cols: number;
    rows: number;
    gameTime: number;
    simTick: number;
    aiState: 'Gathering' | 'Attacking';
    flankPhase: 'Positioning' | 'Attacking';
    flankTimer: number;
    aiPersonality: AIPersonalityId;
    profile: AIDifficultyProfile;
    personality: AIPersonalityProfile;
    myBase: { x: number; y: number };
    theirBase: { x: number; y: number };
    rallyPoint: { x: number; y: number };
    enemyNearBase: boolean;
    objectiveRaidActive: boolean;
    preferFrozenRiverFlank: boolean;
    census: AIArmyCensus;
    formationMemory: AIFormationMemory;
    unclearedCamp: { x: number; y: number } | undefined;
    routeMainSquad: (col: number, row: number) => void;
    routeFlankSquad: (col: number, row: number) => void;
    replayManager?: AIFormationRecorder;
}

export interface AIWaveManeuverResult {
    posture: AIWavePosture;
    flankPhase: 'Positioning' | 'Attacking';
    flankTimer: number;
}

function applyAIDefensiveFormation(
    ctx: AIWaveManeuverContext,
    anchorX: number,
    anchorY: number,
    underHeavyPressure: boolean,
): void {
    if (ctx.gameTime - ctx.formationMemory.lastFormationEvalTime < 3.5) return;
    ctx.formationMemory.lastFormationEvalTime = ctx.gameTime;

    const defenders: number[] = [];
    let cx = 0;
    let cy = 0;
    for (const i of snapshotActiveEntities()) {
        if ((Masks[i] & ComponentMask.Transform) === 0 || (Masks[i] & ComponentMask.Combat) === 0) continue;
        if (Faction[i] !== ctx.myFactionId || Combat.hp[i] <= 0) continue;
        if (Squad[i] === ctx.mainSquadId || Squad[i] === ctx.flankSquadId) {
            defenders.push(i);
            cx += Transform.x[i];
            cy += Transform.y[i];
        }
    }
    if (defenders.length === 0) return;

    SquadTargetX[ctx.mainSquadId] = anchorX;
    SquadTargetY[ctx.mainSquadId] = anchorY;
    SquadTargetX[ctx.flankSquadId] = anchorX;
    SquadTargetY[ctx.flankSquadId] = anchorY;

    const enemyComp = analyzeEnemyComposition(collectOpposingCombatTypes(ctx.enemyFactionId));
    const defForm = chooseAICounterFormation({
        difficulty: ctx.profile.level,
        role: 'defense',
        squadSize: defenders.length,
        enemy: enemyComp,
        underHeavyPressure,
        personality: ctx.aiPersonality,
    });
    ctx.formationMemory.lastMainFormation = applyFormationGeometry(
        defenders,
        cx,
        cy,
        ctx.theirBase.x,
        ctx.theirBase.y,
        defForm,
        ctx.formationMemory.lastMainFormation,
        ctx.myFactionId,
        ctx.gameTime,
        ctx.simTick,
        ctx.replayManager,
    );
}

function applyAIAssaultFormations(
    ctx: AIWaveManeuverContext,
    mainTargetX: number,
    mainTargetY: number,
    flankTargetX: number,
    flankTargetY: number,
): void {
    SquadTargetX[ctx.mainSquadId] = mainTargetX;
    SquadTargetY[ctx.mainSquadId] = mainTargetY;
    SquadTargetX[ctx.flankSquadId] = flankTargetX;
    SquadTargetY[ctx.flankSquadId] = flankTargetY;

    const mainUnits: number[] = [];
    const flankUnits: number[] = [];
    let mainCx = 0;
    let mainCy = 0;
    let flankCx = 0;
    let flankCy = 0;

    for (const i of snapshotActiveEntities()) {
        if ((Masks[i] & ComponentMask.Transform) !== 0 && Faction[i] === ctx.myFactionId && Combat.hp[i] > 0) {
            if (Squad[i] === ctx.mainSquadId) {
                mainUnits.push(i);
                mainCx += Transform.x[i];
                mainCy += Transform.y[i];
            } else if (Squad[i] === ctx.flankSquadId) {
                flankUnits.push(i);
                flankCx += Transform.x[i];
                flankCy += Transform.y[i];
            }
        }
    }

    const shouldReeval = ctx.gameTime - ctx.formationMemory.lastFormationEvalTime >= 3.5;
    let mainForm = ctx.formationMemory.lastMainFormation;
    let flankForm = ctx.formationMemory.lastFlankFormation;
    if (shouldReeval) {
        ctx.formationMemory.lastFormationEvalTime = ctx.gameTime;
        const enemyComp = analyzeEnemyComposition(collectOpposingCombatTypes(ctx.enemyFactionId));
        mainForm = chooseAICounterFormation({
            difficulty: ctx.profile.level,
            role: 'assault_main',
            squadSize: mainUnits.length,
            enemy: enemyComp,
            personality: ctx.aiPersonality,
        });
        flankForm = chooseAICounterFormation({
            difficulty: ctx.profile.level,
            role: 'assault_flank',
            squadSize: flankUnits.length,
            enemy: enemyComp,
            personality: ctx.aiPersonality,
        });
    }

    ctx.formationMemory.lastMainFormation = applyFormationGeometry(
        mainUnits,
        mainCx,
        mainCy,
        mainTargetX,
        mainTargetY,
        mainForm,
        ctx.formationMemory.lastMainFormation,
        ctx.myFactionId,
        ctx.gameTime,
        ctx.simTick,
        ctx.replayManager,
    );
    ctx.formationMemory.lastFlankFormation = applyFormationGeometry(
        flankUnits,
        flankCx,
        flankCy,
        flankTargetX,
        flankTargetY,
        flankForm,
        ctx.formationMemory.lastFlankFormation,
        ctx.myFactionId,
        ctx.gameTime,
        ctx.simTick,
        ctx.replayManager,
    );
}

/**
 * Resolves AI retreat, base defense, creep-camp clearing, rallying, and
 * two-prong flanking assault maneuvers plus counter-formations.
 */
export function executeAIWaveManeuvers(ctx: AIWaveManeuverContext): AIWaveManeuverResult {
    const clampCol = (wx: number) => Math.max(0, Math.min(ctx.cols - 1, Math.floor(wx / 20)));
    const clampRow = (wy: number) => Math.max(0, Math.min(ctx.rows - 1, Math.floor(wy / 20)));

    let flankPhase = ctx.flankPhase;
    let flankTimer = ctx.flankTimer;

    const effectiveRetreatRatio = Math.min(0.85, ctx.profile.retreatHpRatio * ctx.personality.retreatHpRatioScale);
    const isRetreating = ctx.census.enemyTotalHP > 500 && ctx.census.myTotalHP < ctx.census.enemyTotalHP * effectiveRetreatRatio;

    if (isRetreating && ctx.census.myTowers.length > 0) {
        const retreatTarget = ctx.census.myTowers[Math.floor(simulationRandom() * ctx.census.myTowers.length)];
        const col = Math.floor(retreatTarget.x / 20);
        const row = Math.floor(retreatTarget.y / 20);
        if (col >= 0 && col < ctx.cols && row >= 0 && row < ctx.rows) {
            ctx.routeMainSquad(col, row);
        }
        ctx.routeFlankSquad(col, row);
        applyAIDefensiveFormation(ctx, retreatTarget.x, retreatTarget.y, true);
        return { posture: 'Retreating', flankPhase, flankTimer };
    }

    if (ctx.aiState === 'Gathering') {
        if (ctx.enemyNearBase) {
            const col = clampCol(ctx.myBase.x);
            const row = clampRow(ctx.myBase.y);
            ctx.routeMainSquad(col, row);
            ctx.routeFlankSquad(col, row);
            applyAIDefensiveFormation(ctx, ctx.myBase.x, ctx.myBase.y, ctx.census.enemyTotalHP > ctx.census.myTotalHP * 1.15);
            return { posture: 'Defending', flankPhase, flankTimer };
        }

        const posture: AIWavePosture = ctx.objectiveRaidActive ? 'Raiding Objective' : 'Gathering';
        if (ctx.unclearedCamp && ctx.census.currentArmySize >= 4) {
            const col = clampCol(ctx.unclearedCamp.x);
            const row = clampRow(ctx.unclearedCamp.y);
            ctx.routeMainSquad(col, row);
            ctx.routeFlankSquad(col, row);
        } else {
            const col = clampCol(ctx.rallyPoint.x);
            const row = clampRow(ctx.rallyPoint.y);
            ctx.routeMainSquad(col, row);
            ctx.routeFlankSquad(col, row);
        }
        return { posture, flankPhase, flankTimer };
    }

    // Attacking state with Flanking Maneuvers
    flankTimer += ctx.profile.decisionIntervalSec;
    if (flankTimer > ctx.profile.flankPositioningSec) {
        flankPhase = 'Attacking';
    }

    let enemyArmyX = ctx.theirBase.x;
    let enemyArmyY = ctx.theirBase.y;
    if (ctx.census.enemyCount > 0) {
        enemyArmyX = ctx.census.px / ctx.census.enemyCount;
        enemyArmyY = ctx.census.py / ctx.census.enemyCount;
    }

    let myBaseX = ctx.myBase.x;
    let myBaseY = ctx.myBase.y;
    if (ctx.census.myBaseId !== -1) {
        myBaseX = Transform.x[ctx.census.myBaseId];
        myBaseY = Transform.y[ctx.census.myBaseId];
    }

    const dx = enemyArmyX - myBaseX;
    const dy = enemyArmyY - myBaseY;
    const dist = Math.hypot(dx, dy) || 1;
    const nx = dx / dist;
    const ny = dy / dist;

    let mainTargetX = enemyArmyX;
    let mainTargetY = enemyArmyY;
    let flankTargetX = enemyArmyX;
    let flankTargetY = enemyArmyY;

    if (flankPhase === 'Positioning') {
        mainTargetX = enemyArmyX - nx * 400;
        mainTargetY = enemyArmyY - ny * 400;

        // During Blizzard/Winter frozen rivers, widen flank offset to bypass bridge bottlenecks
        const flankOffset = ctx.preferFrozenRiverFlank ? 620 : 500;
        flankTargetX = enemyArmyX - ny * flankOffset;
        flankTargetY = enemyArmyY + nx * flankOffset;
    }

    applyAIAssaultFormations(ctx, mainTargetX, mainTargetY, flankTargetX, flankTargetY);

    ctx.routeMainSquad(clampCol(mainTargetX), clampRow(mainTargetY));
    ctx.routeFlankSquad(clampCol(flankTargetX), clampRow(flankTargetY));

    return { posture: 'Assaulting', flankPhase, flankTimer };
}
