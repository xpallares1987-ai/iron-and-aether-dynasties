import { describe, it, expect, beforeEach } from 'vitest';
import {
    applyWaveMilestoneTechUpgrades,
    maintainAIWorkers,
    runAIArmyProduction,
    runAIMarketTrading,
} from '../AIEconomyController';
import {
    collectAIArmyCensus,
    evaluateWeatherCelestialWaveTiming,
    executeAIWaveManeuvers,
    type AIFormationMemory,
} from '../AIWaveTacticsController';
import { AIDirector } from '../AIDirector';
import { getAIDifficultyProfile } from '../AIDifficulty';
import { getAIPersonalityProfile } from '../AIPersonality';
import {
    ActiveEntities,
    Combat,
    ComponentMask,
    Faction,
    GlobalCelestialState,
    Masks,
    Squad,
    SquadTargetX,
    SquadTargetY,
    Transform,
    UnitType,
} from '../../ecs/Components';
import { seedSimulationRandom } from '../../core/DeterministicRandom';

let nextTestEntityId = 1;
function resetTestEntities(): void {
    while (ActiveEntities.count > 0) {
        const id = ActiveEntities.dense[ActiveEntities.count - 1];
        Masks[id] = 0;
        Squad[id] = 0;
        ActiveEntities.remove(id);
    }
    Masks.fill(0);
    nextTestEntityId = 1;
}

function allocTestEntity(): number {
    const id = nextTestEntityId++;
    ActiveEntities.add(id);
    return id;
}

describe('AIEconomyController', () => {
    beforeEach(() => {
        resetTestEntities();
        seedSimulationRandom(77);
    });

    it('spawns workers up to wave/difficulty target when gold >= 50', () => {
        let gold = 120;
        let spawned = 0;
        const result = maintainAIWorkers({
            myFactionId: 1,
            currentWave: 1,
            myBase: { x: 400, y: 400 },
            profile: getAIDifficultyProfile('Normal'),
            personality: getAIPersonalityProfile('balanced'),
            getGold: () => gold,
            setGold: (v) => { gold = v; },
            spawnWorker: () => {
                spawned++;
                return allocTestEntity();
            },
        });

        expect(result.spawned).toBe(true);
        expect(spawned).toBe(1);
        expect(gold).toBe(70);
        expect(result.targetWorkers).toBe(7);
    });

    it('queues counter-planned barracks, siege, dock, and air wing units while respecting queue cap 2', () => {
        const queued: Array<{ buildingId: number; unitKey: string; factionId: number }> = [];
        const count = runAIArmyProduction({
            myFactionId: 1,
            myFactionName: 'Undead',
            myBarracks: [{ id: 10, x: 100, y: 100 }, { id: 11, x: 120, y: 100 }],
            mySiegeWorkshops: [{ id: 20, x: 140, y: 100 }],
            myDocks: [{ id: 30, x: 160, y: 100 }],
            myAirBuildings: [{ id: 40, x: 180, y: 100 }],
            currentArmySize: 3,
            waveTargetSize: 12,
            counterPlan: {
                focus: 'Siege Breaker',
                focusLabel: 'Siege Breaker',
                weights: { Fighter: 0.35, Archer: 0.25, Cavalry: 0.2, Pikeman: 0.1, Healer: 0.1 },
                preferSiegeRam: true,
                adaptationStrength: 0.7,
            },
            getTownHallTier: () => 3,
            getBuildingQueue: (id) => (id === 11 ? ['a', 'b'] : []), // building 11 is full
            queueUnit: (buildingId, unitKey, factionId) => {
                queued.push({ buildingId, unitKey, factionId });
            },
        });

        expect(count).toBe(4);
        expect(queued.some((q) => q.buildingId === 10)).toBe(true);
        expect(queued.some((q) => q.buildingId === 11)).toBe(false);
        expect(queued.some((q) => q.buildingId === 20 && (q.unitKey === 'Catapult' || q.unitKey === 'BatteringRam'))).toBe(true);
        expect(queued.some((q) => q.buildingId === 30 && (q.unitKey === 'Battleship' || q.unitKey === 'Frigate'))).toBe(true);
        expect(queued.some((q) => q.buildingId === 40 && (q.unitKey === 'RimeDrake' || q.unitKey === 'Stoneshrike'))).toBe(true);
    });

    it('executes commodity trading when wood/stone surplus or gold surplus conditions hold', () => {
        const calls: string[] = [];
        const profile = { ...getAIDifficultyProfile('Hard'), tradeAggression: 1.0 };
        const personality = { ...getAIPersonalityProfile('boom'), tradeAggressionScale: 1.0 };

        // Force deterministic low random roll via seed
        seedSimulationRandom(1);
        const action = runAIMarketTrading({
            myFactionId: 1,
            profile,
            personality,
            gold: 80,
            wood: 400,
            stone: 100,
            sellCommodity: (_f, r, a) => calls.push(`sell:${r}:${a}`),
            buyCommodity: (_f, r, a) => calls.push(`buy:${r}:${a}`),
        });

        expect(action).toBe('sold_wood');
        expect(calls).toEqual(['sell:wood:100']);
    });

    it('applies wave milestone weapon upgrades on even waves and armor/HP bumps on wave multiples of 3', () => {
        const grunt = allocTestEntity();
        Masks[grunt] = ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType;
        Faction[grunt] = 1;
        UnitType[grunt] = 0;
        Combat.maxHp[grunt] = 100;
        Combat.hp[grunt] = 100;

        const w6 = applyWaveMilestoneTechUpgrades(1, 6);
        expect(w6.meleeDelta).toBe(1);
        expect(w6.rangedDelta).toBe(1);
        expect(w6.armorDelta).toBe(10);
        expect(w6.buffedUnits).toBe(1);
        expect(Combat.maxHp[grunt]).toBe(110);
        expect(Combat.hp[grunt]).toBe(110);
    });
});

describe('AIWaveTacticsController & Weather-Aware Wave Timing', () => {
    beforeEach(() => {
        resetTestEntities();
        seedSimulationRandom(99);
    });

    it('evaluates weather and celestial surge directives accurately', () => {
        const bloodMoon = evaluateWeatherCelestialWaveTiming({
            myFactionName: 'Orcs',
            weather: 'Clear',
            season: 'Summer',
            isDay: false,
            celestialEvent: 'BloodMoon',
            isWaterFrozen: false,
        });
        expect(bloodMoon.waveSizeMultiplier).toBeLessThan(1.0);
        expect(bloodMoon.shouldAccelerateWaveTimer).toBe(true);
        expect(bloodMoon.reason).toBe('Blood Moon Surge');

        const undeadNight = evaluateWeatherCelestialWaveTiming({
            myFactionName: 'Undead',
            weather: 'Clear',
            season: 'Autumn',
            isDay: false,
            celestialEvent: 'None',
            isWaterFrozen: false,
        });
        expect(undeadNight.reason).toBe('Nocturnal Undead Push');
        expect(undeadNight.waveSizeMultiplier).toBeCloseTo(0.85, 3);

        const blizzardIce = evaluateWeatherCelestialWaveTiming({
            myFactionName: 'Humans',
            weather: 'Blizzard',
            season: 'Winter',
            isDay: true,
            celestialEvent: 'None',
            isWaterFrozen: true,
        });
        expect(blizzardIce.preferFrozenRiverFlank).toBe(true);
        expect(blizzardIce.reason).toBe('Frozen River Flank');
    });

    it('scans army census, assigns main vs flank squads, and preserves reserved scouts/objective raiders', () => {
        const fighter = allocTestEntity();
        Masks[fighter] = ComponentMask.Faction | ComponentMask.Combat | ComponentMask.Transform | ComponentMask.UnitType;
        Faction[fighter] = 1;
        UnitType[fighter] = 0;
        Combat.hp[fighter] = 100;
        Combat.maxHp[fighter] = 100;
        Squad[fighter] = 0;

        const cav = allocTestEntity();
        Masks[cav] = ComponentMask.Faction | ComponentMask.Combat | ComponentMask.Transform | ComponentMask.UnitType;
        Faction[cav] = 1;
        UnitType[cav] = 8; // Flanker
        Combat.hp[cav] = 60;
        Combat.maxHp[cav] = 100; // Injured (< 72%)
        Squad[cav] = 0;

        const scout = allocTestEntity();
        Masks[scout] = ComponentMask.Faction | ComponentMask.Combat | ComponentMask.Transform | ComponentMask.UnitType;
        Faction[scout] = 1;
        UnitType[scout] = 0;
        Combat.hp[scout] = 100;
        Combat.maxHp[scout] = 100;
        Squad[scout] = 16; // Reserved scout squad

        const census = collectAIArmyCensus({
            myFactionId: 1,
            enemyFactionId: 0,
            mainSquadId: 10,
            flankSquadId: 11,
            objectiveSquadId: 18,
            scoutSquadId: 16,
            obeliskSquadId: 14,
            retreatingHeroIds: new Set(),
        });

        expect(census.currentArmySize).toBe(3);
        expect(census.injuredAllyRatio).toBeCloseTo(1 / 3, 4);
        expect(Squad[fighter]).toBe(10);
        expect(Squad[cav]).toBe(11);
        expect(Squad[scout]).toBe(16);
    });

    it('executes widened frozen-river flanking maneuvers during Positioning and advances to Attacking', () => {
        const routedMain: Array<{ col: number; row: number }> = [];
        const routedFlank: Array<{ col: number; row: number }> = [];
        const mem: AIFormationMemory = { lastMainFormation: 0, lastFlankFormation: 0, lastFormationEvalTime: -999 };
        const profile = getAIDifficultyProfile('Normal');
        const personality = getAIPersonalityProfile('balanced');

        const u = allocTestEntity();
        Masks[u] = ComponentMask.Faction | ComponentMask.Combat | ComponentMask.Transform | ComponentMask.UnitType;
        Faction[u] = 1;
        UnitType[u] = 0;
        Combat.hp[u] = 200;
        Combat.maxHp[u] = 200;
        Squad[u] = 10;
        Transform.x[u] = 1000;
        Transform.y[u] = 1000;

        const census = collectAIArmyCensus({
            myFactionId: 1,
            enemyFactionId: 0,
            mainSquadId: 10,
            flankSquadId: 11,
            objectiveSquadId: 18,
            scoutSquadId: 16,
            obeliskSquadId: 14,
            retreatingHeroIds: new Set(),
        });

        const res = executeAIWaveManeuvers({
            myFactionId: 1,
            enemyFactionId: 0,
            mainSquadId: 10,
            flankSquadId: 11,
            cols: 120,
            rows: 120,
            gameTime: 25,
            simTick: 150,
            aiState: 'Attacking',
            flankPhase: 'Positioning',
            flankTimer: 0,
            aiPersonality: 'balanced',
            profile,
            personality,
            myBase: { x: 2000, y: 2000 },
            theirBase: { x: 400, y: 400 },
            rallyPoint: { x: 1800, y: 1800 },
            enemyNearBase: false,
            objectiveRaidActive: false,
            preferFrozenRiverFlank: true,
            census,
            formationMemory: mem,
            unclearedCamp: undefined,
            routeMainSquad: (col, row) => routedMain.push({ col, row }),
            routeFlankSquad: (col, row) => routedFlank.push({ col, row }),
        });

        expect(res.posture).toBe('Assaulting');
        expect(routedMain.length).toBe(1);
        expect(routedFlank.length).toBe(1);
        expect(SquadTargetX[10]).not.toBe(SquadTargetX[11]);
        expect(SquadTargetY[11]).toBeDefined();
    });

    it('preserves AIDirector facade telemetry and target scaling after modular decomposition', () => {
        GlobalCelestialState.isDay = false;
        GlobalCelestialState.currentEvent = 'BloodMoon';
        GlobalCelestialState.currentSeason = 'Winter';

        const mockGame = {
            isGameOver: false,
            gameTime: 10,
            simTick: 60,
            cols: 100,
            rows: 100,
            aiDifficulty: 'Hard',
            aiPersonality: 'aggressive',
            playerFaction: 'Humans',
            aiFaction: 'Undead',
            resources: 300,
            aiResources: 300,
            wood: 200,
            aiWood: 200,
            stone: 100,
            aiStone: 100,
            food: 100,
            aiFood: 100,
            currentScenario: { id: 'skirmish', objectives: [{ type: 'DestroyBase' }] },
            weatherManager: { currentWeather: 'Blizzard' },
            mapManager: { isWaterFrozen: true, playerBase: { x: 200, y: 200 }, enemyBase: { x: 1600, y: 1600 } },
        } as any;

        const director = new AIDirector(mockGame, false);
        director.resetForScenario();

        expect(director.myFactionId).toBe(1);
        expect(director.enemyFactionId).toBe(0);
        expect(director.myFactionName).toBe('Undead');
        const targets = director.getEffectiveTargets();
        expect(targets.maxWorkers).toBeGreaterThanOrEqual(4);
        expect(targets.waveTargetSize).toBeGreaterThanOrEqual(4);

        const telemetry = director.getTacticalTelemetry();
        expect(telemetry.difficulty).toBe('Hard');
        expect(telemetry.posture).toBe('Gathering');
        expect(telemetry.wave).toBe(director.currentWave);
    });
});
