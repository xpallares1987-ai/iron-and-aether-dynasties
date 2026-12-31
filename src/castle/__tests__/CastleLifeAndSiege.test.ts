import { describe, it, expect, beforeEach, vi } from 'vitest';
import { CastleManager } from '../CastleManager';
import {
    ActiveEntities,
    ActivePitchInfernos,
    CastleLifeState,
    Combat,
    ComponentMask,
    ConstructionProgress,
    Faction,
    FortificationState,
    FortificationTrapState,
    Garrison,
    Masks,
    Transform,
    UnitStance,
    UnitType,
} from '../../ecs/Components';
import { BattlefieldAlertFeed } from '../../core/BattlefieldAlerts';

function registerEntity(
    id: number,
    faction: number,
    unitType: number,
    x: number,
    y: number,
    hp: number,
    maxHp: number = hp,
) {
    Masks[id] = ComponentMask.Transform | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType;
    Faction[id] = faction;
    UnitType[id] = unitType;
    Transform.x[id] = x;
    Transform.y[id] = y;
    Combat.hp[id] = hp;
    Combat.maxHp[id] = maxHp;
    ConstructionProgress[id] = 0;
    FortificationState.gateState[id] = 0;
    FortificationTrapState.isDrawbridgeRaised[id] = 0;
    FortificationTrapState.boilingOilCd[id] = 0;
    FortificationTrapState.isPitchTrap[id] = 0;
    UnitStance[id] = 0;

    const idx = ActiveEntities.count++;
    ActiveEntities.dense[idx] = id;
    ActiveEntities.indices[id] = idx;
}

function createMockGame() {
    const alerts = new BattlefieldAlertFeed();
    const spawnWorker = vi.fn(() => 99);
    const destroyEntity = vi.fn((id: number) => {
        Combat.hp[id] = 0;
        Masks[id] = 0;
    });
    const toggleObstacle = vi.fn();
    const spawnDamageText = vi.fn();
    const addMinimapPing = vi.fn();
    const playSpatial = vi.fn();

    const game: any = {
        localPlayerIndex: 0,
        gameTime: 10,
        resources: 200,
        aiResources: 200,
        alerts,
        mapManager: {
            playerBase: { x: 300, y: 320 },
            enemyBase: { x: 1600, y: 1200 },
        },
        pathfindingManager: { toggleObstacle },
        renderManager: {
            spawnDamageText,
            addMinimapPing,
            spawnSpeechBubble: vi.fn(),
        },
        audio: { playSpatial },
        combatManager: { spawnWorker },
        ecs: { destroyEntity },
        spendFor(faction: number, cost: { gold?: number }) {
            const g = cost.gold ?? 0;
            if (faction === 0) {
                if (game.resources < g) return false;
                game.resources -= g;
                return true;
            }
            if (game.aiResources < g) return false;
            game.aiResources -= g;
            return true;
        },
    };
    return {
        game,
        alerts,
        spawnWorker,
        destroyEntity,
        toggleObstacle,
        spawnDamageText,
        addMinimapPing,
    };
}

describe('CastleManager — Stronghold Castle Life, Morale Economy & Siege Fortifications', () => {
    beforeEach(() => {
        ActiveEntities.count = 0;
        ActiveEntities.indices.fill(-1);
        Garrison.clear();
        ActivePitchInfernos.infernos.length = 0;
        for (let f = 0; f < 4; f++) {
            CastleLifeState.popularity[f] = 75;
            CastleLifeState.rationLevel[f] = 2;
            CastleLifeState.taxRate[f] = 0;
            CastleLifeState.aleConsumption[f] = 1;
            CastleLifeState.foodStock[f] = { bread: 20, apples: 10, meat: 10, ale: 10, pitch: 15 };
            CastleLifeState.taxTimer[f] = 0;
            CastleLifeState.migrationTimer[f] = 0;
            CastleLifeState.speechTimer[f] = 0;
        }
    });

    it('maps popularity into Stronghold tiers, economy speed multipliers, and morale bonuses', () => {
        const { game } = createMockGame();
        const castle = new CastleManager(game);

        CastleLifeState.popularity[0] = 86;
        expect(castle.getStrongholdTier(86)).toBe('Thriving');
        expect(castle.getEconomySpeedMultiplier(0)).toBe(1.25);
        expect(castle.getMoraleBonusPct(0)).toBe(10);

        CastleLifeState.popularity[0] = 65;
        expect(castle.getStrongholdTier(65)).toBe('Stable');
        expect(castle.getEconomySpeedMultiplier(0)).toBe(1.0);
        expect(castle.getMoraleBonusPct(0)).toBe(0);

        CastleLifeState.popularity[0] = 42;
        expect(castle.getStrongholdTier(42)).toBe('Restless');
        expect(castle.getEconomySpeedMultiplier(0)).toBe(0.85);
        expect(castle.getMoraleBonusPct(0)).toBe(-5);

        CastleLifeState.popularity[0] = 20;
        expect(castle.getStrongholdTier(20)).toBe('Revolting');
        expect(castle.getEconomySpeedMultiplier(0)).toBe(0.70);
        expect(castle.getMoraleBonusPct(0)).toBe(-15);
    });

    it('hosts a Royal Garrison Feast with gold deduction, +20 popularity, +15% morale, cooldown, and alert', () => {
        const { game, alerts } = createMockGame();
        const castle = new CastleManager(game);

        const basePop = castle.calculatePopularity(0);
        expect(basePop).toBe(68); // 50 + 0 rations + 14 diversity + 4 ale + 0 tax

        expect(castle.hostRoyalFeast(0)).toBe(true);
        expect(game.resources).toBe(140);
        expect(castle.isFeastActive(0)).toBe(true);
        expect(castle.feastTimer[0]).toBe(castle.FEAST_DURATION_SEC);
        expect(castle.feastCooldown[0]).toBe(castle.FEAST_COOLDOWN_SEC);
        expect(CastleLifeState.popularity[0]).toBe(88);
        expect(castle.getEconomySpeedMultiplier(0)).toBe(1.25);
        expect(castle.getMoraleBonusPct(0)).toBe(25); // +10 Thriving + 15 Feast

        // Cannot re-trigger while active or on cooldown
        expect(castle.hostRoyalFeast(0)).toBe(false);
        expect(alerts.getActive(game.gameTime).some((a) => a.title.includes('Royal Garrison Feast'))).toBe(true);

        // Advance past feast duration; popularity drops back to baseline while cooldown ticks down
        castle.update(21);
        expect(castle.isFeastActive(0)).toBe(false);
        expect(CastleLifeState.popularity[0]).toBe(68);
        expect(castle.feastCooldown[0]).toBeCloseTo(29, 1);

        // Cannot afford feast when gold < 60 after cooldown expires
        castle.update(30);
        expect(castle.feastCooldown[0]).toBe(0);
        game.resources = 25;
        expect(castle.hostRoyalFeast(0)).toBe(false);
    });

    it('toggles Stronghold Siege Lockdown across all friendly Gates and Drawbridges and restores them to Auto', () => {
        const { game, alerts, toggleObstacle } = createMockGame();
        const castle = new CastleManager(game);

        registerEntity(10, 0, 32, 400, 420, 900, 900); // Friendly Gate
        registerEntity(11, 0, 253, 460, 420, 700, 700); // Friendly Drawbridge
        registerEntity(12, 1, 32, 1400, 1000, 900, 900); // Enemy Gate (must not be touched)

        const sealed = castle.toggleStrongholdLockdown(0, true);
        expect(sealed).toBe(2);
        expect(FortificationState.gateState[10]).toBe(2);
        expect(FortificationTrapState.isDrawbridgeRaised[11]).toBe(1);
        expect(FortificationState.gateState[12]).toBe(0);
        expect(toggleObstacle).toHaveBeenCalledTimes(2);
        expect(castle.getStrongholdSummary(0).isLockdownActive).toBe(true);
        expect(alerts.getActive(game.gameTime).some((a) => a.title.includes('Siege Lockdown'))).toBe(true);

        // Re-open all passages
        game.gameTime += 12;
        const opened = castle.toggleStrongholdLockdown(0, false);
        expect(opened).toBe(2);
        expect(FortificationState.gateState[10]).toBe(0);
        expect(FortificationTrapState.isDrawbridgeRaised[11]).toBe(0);
        expect(castle.getStrongholdSummary(0).isLockdownActive).toBe(false);
    });

    it('ignites only completed friendly Pitch Traps into blazing infernos and emits an alert', () => {
        const { game, alerts, destroyEntity } = createMockGame();
        const castle = new CastleManager(game);

        registerEntity(20, 0, 254, 520, 380, 100, 100);
        FortificationTrapState.isPitchTrap[20] = 1;
        ConstructionProgress[20] = 0;

        registerEntity(21, 0, 254, 560, 380, 100, 100);
        FortificationTrapState.isPitchTrap[21] = 1;
        ConstructionProgress[21] = 0.5; // Still under construction -> skipped

        registerEntity(22, 1, 254, 1500, 900, 100, 100);
        FortificationTrapState.isPitchTrap[22] = 1; // Enemy trap -> skipped

        const ignited = castle.igniteAllPitchTraps(0);
        expect(ignited).toBe(1);
        expect(ActivePitchInfernos.infernos.length).toBe(1);
        expect(ActivePitchInfernos.infernos[0].x).toBe(520);
        expect(destroyEntity).toHaveBeenCalledWith(20);
        expect(FortificationTrapState.isPitchTrap[21]).toBe(1);
        expect(alerts.getActive(game.gameTime).some((a) => a.title.includes('Pitch Inferno'))).toBe(true);
    });

    it('reports complete StrongholdSummary telemetry including damaged walls, parapet archers, oil pots, and breach coords', () => {
        const { game } = createMockGame();
        const castle = new CastleManager(game);

        registerEntity(30, 0, 11, 600, 440, 1000, 1000); // Intact wall with 2 mounted archers
        Garrison.set(30, [101, 102]);
        registerEntity(31, 0, 11, 640, 440, 500, 1000); // Breached wall (<92% HP)
        registerEntity(32, 0, 252, 620, 430, 300, 300); // Ready Boiling Oil Pot
        registerEntity(33, 0, 252, 660, 430, 300, 300); // Cooling Boiling Oil Pot
        FortificationTrapState.boilingOilCd[33] = 8;
        registerEntity(34, 0, 254, 680, 450, 100, 100); // Completed Pitch Trap
        FortificationTrapState.isPitchTrap[34] = 1;

        const summary = castle.getStrongholdSummary(0);
        expect(summary.wallCount).toBe(2);
        expect(summary.damagedWalls).toBe(1);
        expect(summary.mountedArchers).toBe(2);
        expect(summary.oilPotCount).toBe(2);
        expect(summary.readyOilPots).toBe(1);
        expect(summary.pitchTrapCount).toBe(1);
        expect(summary.siegeAlertActive).toBe(true);
        expect(summary.firstDamagedFortPos).toEqual({ x: 640, y: 440 });
    });

    it('spawns peasant immigrants at base coordinates (x, y, faction) when popularity >= 75 and triggers starvation alert when granary runs dry', () => {
        const { game, alerts, spawnWorker } = createMockGame();
        const castle = new CastleManager(game);

        // Add 4 peasants so consumption & desertion thresholds apply
        registerEntity(40, 0, 1, 310, 330, 100, 100);
        registerEntity(41, 0, 1, 320, 330, 100, 100);
        registerEntity(42, 0, 1, 330, 330, 100, 100);
        registerEntity(43, 0, 1, 340, 330, 100, 100);

        castle.setRationLevel(0, 4); // +16 rations => pop 84 (>= 75)
        CastleLifeState.migrationTimer[0] = 14;
        castle.update(1.0);

        expect(spawnWorker).toHaveBeenCalledTimes(1);
        const [sx, sy, sFac] = spawnWorker.mock.calls[0] as unknown as [number, number, number];
        expect(sx).toBeGreaterThan(250);
        expect(sx).toBeLessThan(350);
        expect(sy).toBe(360); // base.y (320) + 40
        expect(sFac).toBe(0);

        // Now empty the granary and verify forced zero rations + starvation alert
        game.gameTime += 12;
        CastleLifeState.foodStock[0] = { bread: 0, apples: 0, meat: 0, ale: 0, pitch: 0 };
        CastleLifeState.rationLevel[0] = 2;
        castle.update(1.0);

        expect(CastleLifeState.rationLevel[0]).toBe(0);
        expect(alerts.getActive(game.gameTime).some((a) => a.title.includes('Granary Empty'))).toBe(true);
    });
});
