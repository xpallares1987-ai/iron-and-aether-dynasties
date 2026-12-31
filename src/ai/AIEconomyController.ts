import { simulationRandom } from '../core/DeterministicRandom';
import {
    Combat,
    ComponentMask,
    Faction,
    Masks,
    UnitType,
    snapshotActiveEntities,
} from '../ecs/Components';
import { materialize } from '../economy/Materialize';
import type { AIDifficultyProfile } from './AIDifficulty';
import type { AIPersonalityProfile } from './AIPersonality';
import { pickBarracksUnitFromPlan, type CounterUnitPlan } from './AICounterPlanner';

export interface ProductionBuildingRef {
    id: number;
    x: number;
    y: number;
}

export interface AIWorkerMaintenanceContext {
    myFactionId: number;
    currentWave: number;
    myBase: { x: number; y: number };
    profile: AIDifficultyProfile;
    personality: AIPersonalityProfile;
    getGold: () => number;
    setGold: (v: number) => void;
    spawnWorker: (x: number, y: number, factionId: number) => number;
}

export interface AIWorkerMaintenanceResult {
    workerCount: number;
    targetWorkers: number;
    spawned: boolean;
}

/**
 * Scales AI worker count with current wave, difficulty, and personality profile.
 */
export function maintainAIWorkers(ctx: AIWorkerMaintenanceContext): AIWorkerMaintenanceResult {
    let workerCount = 0;
    for (const i of snapshotActiveEntities()) {
        if ((Masks[i] & ComponentMask.Faction) !== 0 && Faction[i] === ctx.myFactionId && UnitType[i] === 1) {
            workerCount++;
        }
    }

    const maxWorkers = Math.max(4, Math.round(ctx.profile.maxWorkers * ctx.personality.maxWorkersScale));
    const targetWorkers = Math.min(maxWorkers, 5 + ctx.currentWave * 2);

    if (workerCount < targetWorkers && ctx.getGold() >= 50) {
        ctx.setGold(ctx.getGold() - 50);
        const wx = ctx.myBase.x + (simulationRandom() - 0.5) * 50;
        const wy = ctx.myBase.y + (simulationRandom() - 0.5) * 50;
        materialize(ctx.spawnWorker(wx, wy, ctx.myFactionId), 'worker');
        return { workerCount: workerCount + 1, targetWorkers, spawned: true };
    }

    return { workerCount, targetWorkers, spawned: false };
}

export interface AIArmyProductionContext {
    myFactionId: number;
    myFactionName: string;
    myBarracks: ProductionBuildingRef[];
    mySiegeWorkshops: ProductionBuildingRef[];
    myDocks: ProductionBuildingRef[];
    myAirBuildings: ProductionBuildingRef[];
    currentArmySize: number;
    waveTargetSize: number;
    counterPlan: CounterUnitPlan;
    getTownHallTier: (factionId: number) => number;
    getBuildingQueue: (buildingId: number) => unknown[];
    queueUnit: (buildingId: number, unitKey: string, factionId: number) => unknown;
}

/**
 * Queues counter-planned infantry, siege, naval, and air units across all AI production buildings.
 */
export function runAIArmyProduction(ctx: AIArmyProductionContext): number {
    if (ctx.currentArmySize >= ctx.waveTargetSize) return 0;

    let queued = 0;

    for (const b of ctx.myBarracks) {
        const queue = ctx.getBuildingQueue(b.id);
        if (queue.length >= 2) continue;

        const unitKey = pickBarracksUnitFromPlan(ctx.counterPlan, simulationRandom());
        ctx.queueUnit(b.id, unitKey, ctx.myFactionId);
        queued++;
    }

    for (const s of ctx.mySiegeWorkshops) {
        const queue = ctx.getBuildingQueue(s.id);
        if (queue.length >= 2) continue;
        const siegeUnit = ctx.counterPlan.preferSiegeRam && simulationRandom() < 0.45 ? 'BatteringRam' : 'Catapult';
        ctx.queueUnit(s.id, siegeUnit, ctx.myFactionId);
        queued++;
    }

    // Faction Naval Fleet Production
    const currentTier = ctx.getTownHallTier(ctx.myFactionId);
    for (const d of ctx.myDocks) {
        const queue = ctx.getBuildingQueue(d.id);
        if (queue.length >= 2) continue;
        const r = simulationRandom();
        if (currentTier >= 3 && r < 0.5) {
            ctx.queueUnit(d.id, 'Battleship', ctx.myFactionId);
        } else {
            ctx.queueUnit(d.id, 'Frigate', ctx.myFactionId);
        }
        queued++;
    }

    // Faction Air Wing Production
    for (const a of ctx.myAirBuildings) {
        const queue = ctx.getBuildingQueue(a.id);
        if (queue.length >= 2) continue;
        const fac = ctx.myFactionName;
        const r = simulationRandom();
        if (fac === 'Undead') {
            ctx.queueUnit(a.id, (currentTier >= 3 && r < 0.4) ? 'RimeDrake' : 'Stoneshrike', ctx.myFactionId);
        } else if (fac === 'Orcs') {
            ctx.queueUnit(a.id, 'AshwingRider', ctx.myFactionId);
        } else if (fac === 'NightElves') {
            ctx.queueUnit(a.id, (currentTier >= 3 && r < 0.4) ? 'Twinmaw' : 'ThornwingRider', ctx.myFactionId);
        } else {
            ctx.queueUnit(a.id, (currentTier >= 3 && r < 0.4) ? 'Stormwing' : 'AetherSkiff', ctx.myFactionId);
        }
        queued++;
    }

    return queued;
}

export interface AIMarketTradingContext {
    myFactionId: number;
    profile: AIDifficultyProfile;
    personality: AIPersonalityProfile;
    gold: number;
    wood: number;
    stone: number;
    sellCommodity: (factionId: number, resource: 'wood' | 'stone', amount: number) => void;
    buyCommodity: (factionId: number, resource: 'wood' | 'stone', amount: number) => void;
}

export type AIMarketTradeAction = 'sold_wood' | 'sold_stone' | 'bought_wood' | 'none';

/**
 * Balances AI gold, wood, and stone reserves via the Grand Exchange marketplace.
 */
export function runAIMarketTrading(ctx: AIMarketTradingContext): AIMarketTradeAction {
    const effectiveTradeAggression = Math.min(0.85, ctx.profile.tradeAggression * ctx.personality.tradeAggressionScale);
    if (simulationRandom() >= effectiveTradeAggression) return 'none';

    if (ctx.wood >= 350 && ctx.gold < 150) {
        ctx.sellCommodity(ctx.myFactionId, 'wood', 100);
        return 'sold_wood';
    }
    if (ctx.stone >= 250 && ctx.gold < 150) {
        ctx.sellCommodity(ctx.myFactionId, 'stone', 100);
        return 'sold_stone';
    }
    if (ctx.gold >= 400 && ctx.wood < 80) {
        ctx.buyCommodity(ctx.myFactionId, 'wood', 100);
        return 'bought_wood';
    }
    return 'none';
}

export interface AIWaveTechUpgradeResult {
    meleeDelta: number;
    rangedDelta: number;
    armorDelta: number;
    buffedUnits: number;
}

/**
 * Applies milestone weapon and armor upgrades when the AI launches a new attack wave.
 */
export function applyWaveMilestoneTechUpgrades(myFactionId: number, currentWave: number): AIWaveTechUpgradeResult {
    let meleeDelta = 0;
    let rangedDelta = 0;
    let armorDelta = 0;
    let buffedUnits = 0;

    if (currentWave > 0 && currentWave % 2 === 0) {
        meleeDelta = 1;
        rangedDelta = 1;
    }

    if (currentWave > 0 && currentWave % 3 === 0) {
        armorDelta = 10;
        for (const i of snapshotActiveEntities()) {
            if ((Masks[i] & ComponentMask.Combat) !== 0 && Faction[i] === myFactionId) {
                const ut = UnitType[i];
                if (ut !== 4 && ut !== 5 && ut !== 7 && ut !== 9 && ut !== 32) {
                    Combat.maxHp[i] += 10;
                    Combat.hp[i] += 10;
                    buffedUnits++;
                }
            }
        }
    }

    return { meleeDelta, rangedDelta, armorDelta, buffedUnits };
}
