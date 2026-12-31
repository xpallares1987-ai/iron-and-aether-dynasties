import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
    ActiveEntities,
    ActiveRadarBlips,
    ActiveSatelliteScans,
    Combat,
    ComponentMask,
    ConstructionProgress,
    EspionageState,
    Faction,
    GeneratorState,
    Masks,
    PowerGridState,
    RadarState,
    Selected,
    SuperweaponState,
    Transform,
    UnitType,
} from '../../ecs/Components';
import { BattlefieldAlertFeed } from '../../core/BattlefieldAlerts';
import { PowerManager } from '../../power/PowerManager';
import { SuperweaponManager } from '../SuperweaponManager';
import { RadarManager } from '../../radar/RadarManager';

function registerActiveEntity(id: number): void {
    if (ActiveEntities.indices[id] !== -1) return;
    const idx = ActiveEntities.count++;
    ActiveEntities.dense[idx] = id;
    ActiveEntities.indices[id] = idx;
}

function resetStrategicECS(): void {
    ActiveEntities.count = 0;
    ActiveEntities.indices.fill(-1);
    Masks.fill(0);
    Combat.hp.fill(0);
    Combat.maxHp.fill(0);
    UnitType.fill(0);
    Faction.fill(0);
    Transform.x.fill(0);
    Transform.y.fill(0);
    Selected.fill(0);
    ConstructionProgress.fill(0);
    GeneratorState.generatorTier.fill(0);
    GeneratorState.powerOutput.fill(0);
    GeneratorState.disabledTimer.fill(0);
    GeneratorState.sparkTimer.fill(0);
    PowerGridState.production.fill(0);
    PowerGridState.consumption.fill(0);
    PowerGridState.batteryCharge.fill(0);
    PowerGridState.maxBatteryCapacity.fill(0);
    PowerGridState.batteryDischargeRate.fill(0);
    PowerGridState.deficitRatio.fill(0);
    PowerGridState.blackoutAlertTimer.fill(0);
    PowerGridState.status = ['Normal', 'Normal', 'Normal', 'Normal'];
    RadarState.radarRadius.fill(0);
    RadarState.isJammer.fill(0);
    RadarState.satelliteSweepTimer.fill(0);
    EspionageState.isDisguised.fill(0);
    ActiveRadarBlips.blips = [];
    ActiveSatelliteScans.scans = [];
}

function createMockGame(initialGold = 500) {
    const alerts = new BattlefieldAlertFeed();
    const minimapPings: Array<{ x: number; y: number; color: number }> = [];
    const combatEvents: Array<Record<string, unknown>> = [];

    const game: any = {
        localPlayerIndex: 0,
        gameTime: 100,
        resources: initialGold,
        aiResources: 500,
        alerts,
        mapManager: {
            playerBase: { x: 200, y: 200 },
            enemyBase: { x: 1800, y: 1200 },
        },
        renderManager: {
            spawnDamageText: vi.fn(),
            addMinimapPing: vi.fn((x: number, y: number, color: number) => {
                minimapPings.push({ x, y, color });
            }),
            triggerScreenShake: vi.fn(),
        },
        effectManager: {
            spawnParticle: vi.fn(),
            spawnOrbitalIonBeam: vi.fn(),
            spawnChronosphereWarp: vi.fn(),
            spawnVoidRiftVortex: vi.fn(),
        },
        audio: {
            playSpatial: vi.fn(),
        },
        replayManager: {
            recordCombatEvent: vi.fn((ev: Record<string, unknown>) => combatEvents.push(ev)),
        },
        ecs: {
            destroyEntity: vi.fn((id: number) => {
                Masks[id] = 0;
                Combat.hp[id] = 0;
            }),
        },
        spendFor: vi.fn((faction: number, cost: { gold?: number }) => {
            const g = cost.gold ?? 0;
            if (faction === 0) {
                if (game.resources < g) return false;
                game.resources -= g;
                return true;
            }
            if (game.aiResources < g) return false;
            game.aiResources -= g;
            return true;
        }),
        grid: {
            queryRadius: vi.fn(() => []),
        },
    };

    game.powerManager = new PowerManager(game);
    game.superweaponManager = new SuperweaponManager(game);
    game.radarManager = new RadarManager(game);

    return { game, alerts, minimapPings, combatEvents };
}

describe('Superweapons, Power Grid, and Radar Warfare Systems', () => {
    beforeEach(() => {
        resetStrategicECS();
    });

    it('tracks Power Grid normal, brownout, blackout, EMP/sabotage, and overdrive surge', () => {
        const { game, alerts } = createMockGame(200);
        const pm: PowerManager = game.powerManager;

        // 2x Tier 1 Generator (70 MW) vs Silo (60 MW) + Radar (25 MW) = 85 MW => 15/85 = 17.6% deficit => Brownout
        const gen1 = 1;
        registerActiveEntity(gen1);
        Masks[gen1] = ComponentMask.Transform | ComponentMask.Combat;
        Faction[gen1] = 0;
        Combat.hp[gen1] = 400;
        Combat.maxHp[gen1] = 400;
        UnitType[gen1] = 260; // 35 MW

        const gen2 = 4;
        registerActiveEntity(gen2);
        Masks[gen2] = ComponentMask.Transform | ComponentMask.Combat;
        Faction[gen2] = 0;
        Combat.hp[gen2] = 400;
        Combat.maxHp[gen2] = 400;
        UnitType[gen2] = 260; // 35 MW

        const siloId = 2;
        registerActiveEntity(siloId);
        Masks[siloId] = ComponentMask.Transform | ComponentMask.Combat;
        Faction[siloId] = 0;
        Combat.hp[siloId] = 2000;
        UnitType[siloId] = 222; // 60 MW

        const radarId = 3;
        registerActiveEntity(radarId);
        Masks[radarId] = ComponentMask.Transform | ComponentMask.Combat;
        Faction[radarId] = 0;
        Combat.hp[radarId] = 500;
        UnitType[radarId] = 240; // 25 MW

        pm.update(0.1);
        let summary = pm.getPowerSummary(0);
        expect(summary.production).toBe(70);
        expect(summary.consumption).toBe(85);
        expect(summary.status).toBe('Brownout');
        expect(pm.getSuperweaponChargeRate(0)).toBe(0.75);
        expect(pm.isRadarFlickering(0)).toBe(true);
        expect(alerts.getActive(game.gameTime).some((a) => a.title.includes('Brownout'))).toBe(true);

        // Activate Emergency Power Overdrive (+45 MW => 115/85 MW => Normal + 1.25x superweapon charge!)
        expect(pm.activateOverdrive(0)).toBe(true);
        expect(game.resources).toBe(200 - pm.OVERDRIVE_COST_GOLD);
        pm.update(0.1);
        summary = pm.getPowerSummary(0);
        expect(summary.status).toBe('Normal');
        expect(summary.production).toBe(115);
        expect(summary.overdriveRemaining).toBeGreaterThan(14);
        expect(pm.getSuperweaponChargeRate(0)).toBe(1.25);
        expect(pm.getProductionSpeedMultiplier(0)).toBe(1.15);

        // Cannot re-trigger overdrive while active or on cooldown
        expect(pm.activateOverdrive(0)).toBe(false);

        // Disable both generators via EMP & Sabotage while overdrive expires => 0/85 MW => Blackout
        pm.resetOverdrive();
        PowerGridState.blackoutAlertTimer.fill(0);
        pm.empDisable(gen1, 15);
        game.gameTime += 10;
        expect(pm.sabotageGenerator(gen2, 25)).toBe(true);
        pm.update(0.1);
        summary = pm.getPowerSummary(0);
        expect(summary.status).toBe('Blackout');
        expect(summary.disabledGenerators).toBe(2);
        expect(pm.getSuperweaponChargeRate(0)).toBe(0);
        expect(pm.isRadarOffline(0)).toBe(true);
        expect(alerts.getActive(game.gameTime).some((a) => a.title.includes('Blackout'))).toBe(true);
        expect(alerts.getActive(game.gameTime).some((a) => a.title.includes('Sabotaged'))).toBe(true);
    });

    it('uses Battery Bank capacitors to stabilize deficits until depleted', () => {
        const { game } = createMockGame();
        const pm: PowerManager = game.powerManager;

        // 1x Tier 1 Generator (35 MW) + 1x Battery Bank (300 MW·s) vs 1x Silo (60 MW) => 25 MW deficit buffered by battery
        const genId = 10;
        registerActiveEntity(genId);
        Masks[genId] = ComponentMask.Transform | ComponentMask.Combat;
        Faction[genId] = 0;
        Combat.hp[genId] = 400;
        UnitType[genId] = 260; // 35 MW

        const batId = 11;
        registerActiveEntity(batId);
        Masks[batId] = ComponentMask.Transform | ComponentMask.Combat;
        Faction[batId] = 0;
        Combat.hp[batId] = 400;
        UnitType[batId] = 263; // Battery Bank (300 MW·s, 60 MW max discharge)
        PowerGridState.batteryCharge[0] = 80;

        const siloId = 12;
        registerActiveEntity(siloId);
        Masks[siloId] = ComponentMask.Transform | ComponentMask.Combat;
        Faction[siloId] = 0;
        Combat.hp[siloId] = 2000;
        UnitType[siloId] = 222; // 60 MW

        pm.update(1.0);
        const summary = pm.getPowerSummary(0);
        expect(summary.status).toBe('Normal');
        expect(summary.maxBatteryCapacity).toBe(300);
        expect(summary.batteryDischargeRate).toBe(25);
        expect(summary.batteryCharge).toBeCloseTo(55, 1);
    });

    it('charges Superweapons faster under Overdrive, freezes in Blackout, emits alerts & records strikes', () => {
        const { game, alerts, combatEvents } = createMockGame();
        const pm: PowerManager = game.powerManager;
        const sm: SuperweaponManager = game.superweaponManager;

        // Build Ion Cannon Silo (222, 60 MW) + Tier 2 Generator (261, 85 MW)
        const genId = 20;
        registerActiveEntity(genId);
        Masks[genId] = ComponentMask.Transform | ComponentMask.Combat;
        Faction[genId] = 0;
        Combat.hp[genId] = 500;
        UnitType[genId] = 261; // 85 MW

        const siloId = 21;
        registerActiveEntity(siloId);
        Masks[siloId] = ComponentMask.Transform | ComponentMask.Combat;
        Faction[siloId] = 0;
        Combat.hp[siloId] = 2000;
        UnitType[siloId] = 222;
        Transform.x[siloId] = 320;
        Transform.y[siloId] = 410;

        sm.registerSuperweaponBuilt(0, siloId, 222);
        expect(alerts.getActive(game.gameTime).some((a) => a.title.includes('Online'))).toBe(true);

        // Charge 10s in Normal power => 290s remaining
        pm.update(0.1);
        sm.update(10);
        let swSummary = sm.getSuperweaponSummary(0)!;
        expect(swSummary).not.toBeNull();
        expect(swSummary.chargeRemaining).toBeCloseTo(290, 1);
        expect(swSummary.isFrozenByPower).toBe(false);

        // Charge 10s during Overdrive (+25% rate) => 12.5s progress => 277.5s remaining
        pm.activateOverdrive(0);
        pm.update(0.1);
        sm.update(10);
        swSummary = sm.getSuperweaponSummary(0)!;
        expect(swSummary.isAcceleratedByOverdrive).toBe(true);
        expect(swSummary.chargeRemaining).toBeCloseTo(277.5, 1);

        // Freeze during Blackout (EMP disables generator)
        pm.resetOverdrive();
        pm.empDisable(genId, 20);
        pm.update(0.1);
        sm.update(10);
        swSummary = sm.getSuperweaponSummary(0)!;
        expect(swSummary.isFrozenByPower).toBe(true);
        expect(swSummary.chargeRemaining).toBeCloseTo(277.5, 1);

        // Restore power & finish charge => Ready alert
        GeneratorState.disabledTimer[genId] = 0;
        pm.update(0.1);
        SuperweaponState.chargeTimer[0] = 0.5;
        sm.update(1.0);
        expect(sm.getSuperweaponSummary(0)?.isReady).toBe(true);
        expect(alerts.getActive(game.gameTime).some((a) => a.title.includes('Ready'))).toBe(true);

        // Place an enemy unit at strike target (1200, 900) and execute strike
        const enemyId = 22;
        registerActiveEntity(enemyId);
        Masks[enemyId] = ComponentMask.Transform | ComponentMask.Combat;
        Faction[enemyId] = 1;
        Combat.hp[enemyId] = 500;
        Combat.maxHp[enemyId] = 500;
        Transform.x[enemyId] = 1200;
        Transform.y[enemyId] = 900;

        game.gameTime += 10;
        sm.startTargeting(0);
        expect(sm.activeTargetingFaction).toBe(0);
        expect(sm.executeStrike(0, 1200, 900)).toBe(true);
        expect(Combat.hp[enemyId]).toBeLessThanOrEqual(0);
        expect(sm.activeTargetingFaction).toBe(-1);
        expect(combatEvents.some((e) => e.kind === 'objective')).toBe(true);
        expect(alerts.getActive(game.gameTime).some((a) => a.title.includes('Deployed'))).toBe(true);
    });

    it('runs Radar scans, masks jammed sectors, flags cloaked infiltrators, and dispatches Satellite Sweeps', () => {
        const { game, alerts } = createMockGame();
        const rm: RadarManager = game.radarManager;

        // Friendly Tier 2 generator (85 MW) + radar tower (25 MW)
        const genId = 30;
        registerActiveEntity(genId);
        Masks[genId] = ComponentMask.Transform | ComponentMask.Combat;
        Faction[genId] = 0;
        Combat.hp[genId] = 500;
        UnitType[genId] = 261;

        const radarId = 31;
        registerActiveEntity(radarId);
        Masks[radarId] = ComponentMask.Transform | ComponentMask.Combat;
        Faction[radarId] = 0;
        Combat.hp[radarId] = 450;
        UnitType[radarId] = 240;
        Transform.x[radarId] = 400;
        Transform.y[radarId] = 400;
        RadarState.radarRadius[radarId] = 750;

        // Enemy disguised Shadow Infiltrator inside radar radius
        const spyId = 32;
        registerActiveEntity(spyId);
        Masks[spyId] = ComponentMask.Transform | ComponentMask.Combat;
        Faction[spyId] = 1;
        Combat.hp[spyId] = 180;
        Transform.x[spyId] = 650;
        Transform.y[spyId] = 420;
        EspionageState.isDisguised[spyId] = 1;

        // Enemy unit hidden inside an enemy Mobile Radar Jammer perimeter
        const jammerId = 33;
        registerActiveEntity(jammerId);
        Masks[jammerId] = ComponentMask.Transform | ComponentMask.Combat;
        Faction[jammerId] = 1;
        Combat.hp[jammerId] = 300;
        Transform.x[jammerId] = 900;
        Transform.y[jammerId] = 400;
        RadarState.isJammer[jammerId] = 1;

        const hiddenUnitId = 34;
        registerActiveEntity(hiddenUnitId);
        Masks[hiddenUnitId] = ComponentMask.Transform | ComponentMask.Combat;
        Faction[hiddenUnitId] = 1;
        Combat.hp[hiddenUnitId] = 200;
        Transform.x[hiddenUnitId] = 920;
        Transform.y[hiddenUnitId] = 410;

        game.powerManager.update(0.1);
        rm.update(0.6); // triggers scan (interval 0.5s)

        const summary = rm.getRadarSummary(0);
        expect(summary.radarCount).toBe(1);
        expect(summary.isOffline).toBe(false);
        expect(summary.activeBlips).toBe(1); // spy detected; jammer & hidden unit masked by jammer!
        expect(summary.cloakedContacts).toBe(1);
        expect(summary.readyRadarId).toBe(radarId);
        expect(alerts.getActive(game.gameTime).some((a) => a.title.includes('Cloaked Infiltrator'))).toBe(true);

        // Trigger lockstep-safe Satellite Sweep
        expect(rm.triggerFactionSatelliteScan(0, 920, 410)).toBe(true);
        expect(ActiveSatelliteScans.scans.length).toBe(1);
        const postScan = rm.getRadarSummary(0);
        expect(postScan.readyRadarId).toBe(-1);
        expect(postScan.bestSatelliteCooldown).toBeGreaterThan(40);
        expect(postScan.activeScanRemaining).toBeGreaterThan(10);

        // Cannot re-trigger while on cooldown
        expect(rm.triggerFactionSatelliteScan(0, 920, 410)).toBe(false);
    });
});
