import {
    Combat,
    ComponentMask,
    Faction,
    Masks,
    SacredSiteState,
    Squad,
    SquadTargetX,
    SquadTargetY,
    TacticalMicroState,
    Transform,
    UnitType,
    snapshotActiveEntities,
} from '../ecs/Components';
import { isBuildingType } from '../ecs/structureTypes';
import { SKIRMISH_OBJECTIVES } from '../world/SkirmishObjectives';
import type { AIDifficultyLevel } from './AIDifficulty';
import type { AIPersonalityId } from './AIPersonality';

export interface ObjectiveSiteStatus {
    index: number;
    x: number;
    y: number;
    controllingFaction: number;
    capturingFaction: number;
    captureProgress: number;
}

export interface ObjectiveRaidTarget {
    siteIndex: number;
    name: string;
    shortName: string;
    x: number;
    y: number;
    score: number;
    isDefense: boolean;
}

export interface ObjectiveRaidSelectionInput {
    sites: readonly ObjectiveSiteStatus[];
    myFactionId: number;
    enemyFactionId: number;
    myBaseX: number;
    myBaseY: number;
    difficulty: AIDifficultyLevel;
    personality: AIPersonalityId;
    baseUnderAttack: boolean;
    availableArmyCount: number;
}

export interface ObjectiveRaidStateSnapshot {
    active: boolean;
    siteIndex: number;
    siteName: string;
    shortName: string;
    raiderCount: number;
    x: number;
    y: number;
    isDefense: boolean;
}

const SITE_SHORT_NAMES = ['Shrine', 'Depot', 'Relic'] as const;

export function readSkirmishObjectiveSites(): ObjectiveSiteStatus[] {
    const sites: ObjectiveSiteStatus[] = [];
    for (let s = 0; s < 3; s++) {
        sites.push({
            index: s,
            x: SacredSiteState.x[s],
            y: SacredSiteState.y[s],
            controllingFaction: SacredSiteState.controllingFaction[s],
            capturingFaction: SacredSiteState.capturingFaction[s],
            captureProgress: SacredSiteState.captureProgress[s],
        });
    }
    return sites;
}

function getMinArmyForObjectiveRaid(difficulty: AIDifficultyLevel, personality: AIPersonalityId): number {
    let minArmy = 5;
    if (difficulty === 'Easy') minArmy = 10;
    else if (difficulty === 'Medium') minArmy = 5;
    else if (difficulty === 'Hard') minArmy = 4;
    else minArmy = 3; // Brutal / Endless

    if (personality === 'rusher') minArmy = Math.max(3, minArmy - 1);
    if (personality === 'turtle') minArmy += 1;
    return minArmy;
}

function getDesiredRaiderCount(difficulty: AIDifficultyLevel, availableArmyCount: number): number {
    const cap = difficulty === 'Easy' ? 3 : difficulty === 'Medium' ? 4 : 5;
    const share = Math.max(2, Math.floor(availableArmyCount * 0.35));
    return Math.min(cap, share);
}

/**
 * Pure, deterministic scoring function that chooses which Skirmish Objective
 * (Aether Shrine, Supply Depot, or War Relic Tower) the AI should contest or defend.
 */
export function selectObjectiveRaidTarget(input: ObjectiveRaidSelectionInput): ObjectiveRaidTarget | null {
    if (input.baseUnderAttack) return null;

    const minArmy = getMinArmyForObjectiveRaid(input.difficulty, input.personality);
    if (input.availableArmyCount < minArmy) return null;

    let best: ObjectiveRaidTarget | null = null;

    for (let i = 0; i < input.sites.length; i++) {
        const site = input.sites[i];
        if (!Number.isFinite(site.x) || !Number.isFinite(site.y)) continue;
        if (site.x === 0 && site.y === 0) continue;

        const isOwnedByMe = site.controllingFaction === input.myFactionId;
        const isBeingCapturedByEnemy =
            site.capturingFaction === input.enemyFactionId && site.captureProgress > 0.5;

        // Already securely owned — no raid needed
        if (isOwnedByMe && !isBeingCapturedByEnemy) continue;

        const dist = Math.hypot(site.x - input.myBaseX, site.y - input.myBaseY);
        if (input.difficulty === 'Easy' && dist > 1800) continue;

        let score = 0;
        let isDefense = false;

        if (isOwnedByMe && isBeingCapturedByEnemy) {
            score += 95;
            isDefense = true;
        } else if (site.controllingFaction === input.enemyFactionId) {
            score += input.difficulty === 'Easy' ? 20 : input.difficulty === 'Medium' ? 58 : 82;
        } else {
            // Neutral site
            score += input.difficulty === 'Easy' ? 45 : 68;
        }

        // Already partially captured by us — finish the capture!
        if (site.capturingFaction === input.myFactionId && site.captureProgress > 1) {
            score += 22;
        }

        // Personality affinity:
        // 0 = Aether Shrine (Favor), 1 = Supply Depot (Gold+Food), 2 = War Relic Tower (+12% Dmg)
        if (input.personality === 'boomer' && site.index === 1) score += 26;
        else if (input.personality === 'rusher' && site.index === 2) score += 26;
        else if (input.personality === 'turtle' && site.index === 0) score += 24;
        else if (input.personality === 'balanced') score += 8;

        // Distance preference: prefer closer / mid-map objectives first
        score -= dist * 0.018;

        const def = SKIRMISH_OBJECTIVES[site.index];
        const name = def ? def.name : `Objective ${site.index + 1}`;
        const shortName = SITE_SHORT_NAMES[site.index] ?? 'Site';

        if (!best || score > best.score) {
            best = {
                siteIndex: site.index,
                name,
                shortName,
                x: site.x,
                y: site.y,
                score,
                isDefense,
            };
        }
    }

    return best;
}

export interface DispatchObjectiveRaidParams {
    myFactionId: number;
    enemyFactionId: number;
    objectiveSquadId: number;
    mainSquadId: number;
    myBaseX: number;
    myBaseY: number;
    difficulty: AIDifficultyLevel;
    personality: AIPersonalityId;
    baseUnderAttack: boolean;
    availableArmyCount: number;
    sites?: readonly ObjectiveSiteStatus[];
}

const SIEGE_EXCLUDED_FROM_RAIDS = new Set<number>([10, 30, 31, 47, 55, 58, 63, 67]);

/**
 * Evaluates all 3 Skirmish Objectives and assigns a nimble raid squad (`objectiveSquadId`)
 * to capture or defend the highest-value objective. Releases raiders cleanly when done
 * or when home base requires immediate defense.
 */
export function updateObjectiveRaidSquad(params: DispatchObjectiveRaidParams): ObjectiveRaidStateSnapshot {
    const sites = params.sites ?? readSkirmishObjectiveSites();
    const target = selectObjectiveRaidTarget({
        sites,
        myFactionId: params.myFactionId,
        enemyFactionId: params.enemyFactionId,
        myBaseX: params.myBaseX,
        myBaseY: params.myBaseY,
        difficulty: params.difficulty,
        personality: params.personality,
        baseUnderAttack: params.baseUnderAttack,
        availableArmyCount: params.availableArmyCount,
    });

    const active = snapshotActiveEntities();

    if (!target) {
        // Release any active objective raiders back to main army
        for (let idx = 0; idx < active.length; idx++) {
            const u = active[idx];
            if (Faction[u] === params.myFactionId && Squad[u] === params.objectiveSquadId) {
                Squad[u] = params.mainSquadId;
            }
        }
        return {
            active: false,
            siteIndex: -1,
            siteName: '',
            shortName: '',
            raiderCount: 0,
            x: 0,
            y: 0,
            isDefense: false,
        };
    }

    const desiredCount = getDesiredRaiderCount(params.difficulty, params.availableArmyCount);
    const existingRaiders: number[] = [];
    const candidates: { id: number; distSq: number }[] = [];

    for (let idx = 0; idx < active.length; idx++) {
        const u = active[idx];
        if ((Masks[u] & ComponentMask.Combat) === 0 || (Masks[u] & ComponentMask.Transform) === 0) continue;
        if (Faction[u] !== params.myFactionId || Combat.hp[u] <= 0) continue;
        if ((Masks[u] & ComponentMask.Hero) !== 0) continue; // Keep hero with main army / own micro
        if (TacticalMicroState.fallbackTimer[u] > 0) continue;

        const ut = UnitType[u];
        if (ut === 1 || isBuildingType(ut) || SIEGE_EXCLUDED_FROM_RAIDS.has(ut)) continue;

        if (Squad[u] === params.objectiveSquadId) {
            existingRaiders.push(u);
            continue;
        }

        const dx = Transform.x[u] - target.x;
        const dy = Transform.y[u] - target.y;
        candidates.push({ id: u, distSq: dx * dx + dy * dy });
    }

    // Top up raid squad with nearest eligible combat units
    if (existingRaiders.length < desiredCount && candidates.length > 0) {
        candidates.sort((a, b) => a.distSq - b.distSq);
        const needed = desiredCount - existingRaiders.length;
        for (let i = 0; i < Math.min(needed, candidates.length); i++) {
            const id = candidates[i].id;
            Squad[id] = params.objectiveSquadId;
            existingRaiders.push(id);
        }
    }

    SquadTargetX[params.objectiveSquadId] = target.x;
    SquadTargetY[params.objectiveSquadId] = target.y;

    return {
        active: existingRaiders.length > 0,
        siteIndex: target.siteIndex,
        siteName: target.name,
        shortName: target.shortName,
        raiderCount: existingRaiders.length,
        x: target.x,
        y: target.y,
        isDefense: target.isDefense,
    };
}
