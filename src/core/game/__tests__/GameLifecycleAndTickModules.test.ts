import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
    collectGameFactionVitalCounts,
    computeSkirmishHudObjective,
    consecrateGameDoctrine,
    quitGameToMenu,
    resetGameMatchState,
    sampleGameMatchAnalytics,
} from '../GameMatchLifecycle';
import {
    sampleGameReplayTelemetry,
    stepBlightTerritoryMap,
    stepProductionQueues,
} from '../GameSimulationTick';
import {
    ActiveEntities,
    Combat,
    ComponentMask,
    ConstructionProgress,
    Faction,
    Masks,
    MoraleState,
    SacredSiteState,
    Transform,
    UnitType,
} from '../../../ecs/Components';
import { ProductionQueueStore } from '../../../economy/productionQueues';
import { BattlefieldAlertFeed } from '../../BattlefieldAlerts';
import { MatchAnalytics } from '../../MatchAnalytics';
import { WaypointManager } from '../../WaypointQueue';

function registerUnit(
    id: number,
    faction: number,
    unitType: number,
    x: number,
    y: number,
    hp: number = 100,
) {
    Masks[id] = ComponentMask.Transform | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType;
    Faction[id] = faction;
    UnitType[id] = unitType;
    Transform.x[id] = x;
    Transform.y[id] = y;
    Combat.hp[id] = hp;
    Combat.maxHp[id] = hp;
    ConstructionProgress[id] = 0;
    MoraleState.facingAngle[id] = 0;
    MoraleState.formationType[id] = 0;

    const idx = ActiveEntities.count++;
    ActiveEntities.dense[idx] = id;
    ActiveEntities.indices[id] = idx;
}

function makeMockGame() {
    const productionQueueStore = new ProductionQueueStore({ getGeneration: () => 1 }, () => {});
    const alerts = new BattlefieldAlertFeed();
    const matchAnalytics = new MatchAnalytics();
    const waypoints = new WaypointManager();

    const game: any = {
        cols: 40,
        rows: 40,
        localPlayerIndex: 0,
        isMultiplayer: false,
        isAIVsAI: false,
        isPlaying: true,
        isGameOver: false,
        isPaused: true,
        gameTime: 25,
        simTick: 60,
        resources: 500,
        wood: 200,
        stone: 100,
        food: 300,
        favor: 80,
        aiResources: 400,
        aiWood: 150,
        aiStone: 80,
        aiFood: 100,
        aiFavor: 50,
        killsBlue: 6,
        lossesBlue: 2,
        killsRed: 3,
        lossesRed: 6,
        playerFaction: 'Undead',
        aiFaction: 'Humans',
        playerDoctrine: 'IronHorde',
        aiDoctrine: 'Shadowmoon',
        activeSubgroupType: 2,
        sacredHoldTimers: [12, 4],
        camera: { x: 0, y: 0, scale: 1 },
        mapNeedsRedraw: false,
        timeSinceAiUpdate: 4,
        timeSinceBlightUpdate: 0,
        blightPrevBuffer: null,
        pendingResourceDeltas: [{ kind: 'gold', delta: 50 }],
        nextReplayMoveSampleSec: 0,
        nextReplayStatsSampleSec: 0,
        productionQueueStore,
        get productionQueues() { return productionQueueStore.queues; },
        alerts,
        matchAnalytics,
        waypoints,
        minimapPings: [{ x: 10, y: 10, life: 1, maxLife: 1 }],
        heroManager: {
            isHero: (id: number) => UnitType[id] === 21 || UnitType[id] === 34,
        },
        powerManager: {
            getProductionSpeedMultiplier: vi.fn(() => 1.0),
        },
        castleManager: {
            getEconomySpeedMultiplier: vi.fn(() => 1.25),
        },
        combatManager: {
            spawnUnitByName: vi.fn(),
            upgradeTownHall: vi.fn(),
            spawnParticle: vi.fn(),
        },
        mapManager: {
            playerBase: { x: 200, y: 200 },
            blightMap: new Uint8Array(40 * 40),
        },
        renderManager: {
            spawnDamageText: vi.fn(),
            addMinimapPing: vi.fn(),
        },
        audio: {
            playSpatial: vi.fn(),
        },
        inputManager: {
            orderCommandHandler: {
                executeMoveOrder: vi.fn(),
            },
        },
        lockstepController: {
            isMultiplayerActive: true,
            peerConn: { disconnect: vi.fn() },
            stopMultiplayer: vi.fn(),
        },
        inGameComms: {
            setLagModalVisible: vi.fn(),
        },
        replayManager: {
            isRecording: true,
            cancelRecording: vi.fn(),
            recordMovementSnapshot: vi.fn(),
            recordStatsSample: vi.fn(),
        },
    };
    return game;
}

describe('GameMatchLifecycle & GameSimulationTick extracted modules', () => {
    beforeEach(() => {
        ActiveEntities.count = 0;
        ActiveEntities.indices.fill(-1);
        SacredSiteState.controllingFaction.fill(-1);
    });

    it('counts faction Town Halls, buildings, and heroes accurately while honoring excludeEntityId', () => {
        const game = makeMockGame();
        registerUnit(1, 0, 5, 100, 100, 1500); // Player Town Hall (UnitType 5)
        registerUnit(2, 0, 7, 140, 100, 800);  // Player Barracks (UnitType 7)
        registerUnit(3, 0, 21, 180, 100, 600); // Player Paladin Hero
        registerUnit(4, 1, 5, 700, 700, 1500); // Enemy Town Hall
        registerUnit(5, 1, 34, 740, 700, 600); // Enemy Stormseer Hero

        const all = collectGameFactionVitalCounts(game);
        expect(all).toEqual({
            playerTownHalls: 1,
            enemyTownHalls: 1,
            playerBuildings: 2,
            enemyBuildings: 1,
            playerHeroesAlive: 1,
            enemyHeroesAlive: 1,
        });

        const excludingPlayerHero = collectGameFactionVitalCounts(game, 3);
        expect(excludingPlayerHero.playerHeroesAlive).toBe(0);
    });

    it('resets per-match state, consecrates doctrines, and cleanly quits multiplayer matches to menu', () => {
        const game = makeMockGame();
        game.lockstepController.isMultiplayerActive = false;

        resetGameMatchState(game);
        expect(game.resources).toBe(250);
        expect(game.playerDoctrine).toBeNull();
        expect(game.pendingResourceDeltas.length).toBe(0);
        expect(game.isPaused).toBe(false);

        consecrateGameDoctrine(game, 0, 'IronHorde');
        expect(game.playerDoctrine).toBe('IronHorde');
        expect(game.renderManager.spawnDamageText).toHaveBeenCalled();

        consecrateGameDoctrine(game, 1, 'Shadowmoon');
        expect(game.aiDoctrine).toBe('Shadowmoon');

        game.lockstepController.isMultiplayerActive = true;
        game.isMultiplayer = true;
        quitGameToMenu(game);
        expect(game.replayManager.cancelRecording).toHaveBeenCalledTimes(1);
        expect(game.lockstepController.peerConn.disconnect).toHaveBeenCalledTimes(1);
        expect(game.lockstepController.stopMultiplayer).toHaveBeenCalledTimes(1);
        expect(game.isPlaying).toBe(false);
        expect(game.isMultiplayer).toBe(false);
        expect(game.activeSubgroupType).toBeNull();
    });

    it('applies both Power Grid and Castle Popularity economy speed multipliers in stepProductionQueues', () => {
        const game = makeMockGame();
        registerUnit(10, 0, 7, 250, 260, 800); // Completed Barracks

        game.powerManager.getProductionSpeedMultiplier = vi.fn(() => 1.2); // Overdrive +20%
        game.castleManager.getEconomySpeedMultiplier = vi.fn(() => 1.25); // Thriving +25%
        game.productionQueueStore.get(10).push({
            id: '1',
            unitName: 'Fighter',
            faction: 0,
            progress: 0,
            trainTime: 3.0,
            costs: { gold: 50, wood: 0, stone: 0, food: 0 },
        });

        // 1.0s * 1.2 * 1.25 = 1.5s progress
        stepProductionQueues(game, 1.0);
        expect(game.productionQueues.get(10)?.[0].progress).toBeCloseTo(1.5, 5);
        expect(game.combatManager.spawnUnitByName).not.toHaveBeenCalled();

        // Another 1.0s completes training at 3.0s
        stepProductionQueues(game, 1.0);
        expect(game.combatManager.spawnUnitByName).toHaveBeenCalledTimes(1);
        expect(game.productionQueues.get(10)?.length).toBe(0);
    });

    it('updates Undead blight ground map once per second and flags mapNeedsRedraw', () => {
        const game = makeMockGame();
        registerUnit(15, 0, 5, 200, 200, 1500); // Undead Town Hall at tile (10,10)

        stepBlightTerritoryMap(game, 0.5);
        expect(game.mapNeedsRedraw).toBe(false);

        stepBlightTerritoryMap(game, 0.5);
        expect(game.mapNeedsRedraw).toBe(true);
        expect(game.mapManager.blightMap[10 * 40 + 10]).toBe(1);
    });

    it('samples match analytics, skirmish HUD objective, and replay telemetry cleanly', () => {
        const game = makeMockGame();
        game.currentScenario = {
            id: 'skirmish_test',
            name: 'Skirmish',
            objectives: [],
            modifiers: { victoryMode: 'KingOfTheHill', scoreLimit: 1000 },
        };
        registerUnit(20, 0, 0, 300, 300, 100); // Player Fighter
        registerUnit(21, 1, 5, 600, 600, 1500); // Enemy Town Hall

        const hudText = computeSkirmishHudObjective(game);
        expect(typeof hudText).toBe('string');

        sampleGameMatchAnalytics(game, true);
        const summary = game.matchAnalytics.getSummary(game.gameTime, 'P1', 'P2');
        expect(summary.samples.length).toBeGreaterThanOrEqual(1);

        sampleGameReplayTelemetry(game, true);
        expect(game.replayManager.recordMovementSnapshot).toHaveBeenCalledTimes(1);
        expect(game.replayManager.recordStatsSample).toHaveBeenCalledTimes(1);
        expect(game.nextReplayMoveSampleSec).toBe(27);
        expect(game.nextReplayStatsSampleSec).toBe(30);
    });
});
