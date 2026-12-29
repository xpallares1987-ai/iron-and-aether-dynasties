import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
    ActiveEntities,
    ActiveFlakClouds,
    ActiveSatchelCharges,
    ActiveSeismicFissures,
    Combat,
    ComponentMask,
    Faction,
    Flying,
    HeroCooldowns,
    Masks,
    PoisonedBuildings,
    RelicVaultState,
    StatusEffects,
    Transform,
    UnitType,
} from '../Components';
import {
    SPATIAL_FLAG_COMBAT,
    SPATIAL_FLAG_FLYING,
    SpatialHashGrid,
    createSpatialHashGridForWorld,
} from '../SpatialHashGrid';
import { computeRelicVaultMasks, createCombatRuntime } from '../systems/combat/CombatContextRuntime';
import { updateNeutralLandmark } from '../systems/combat/CombatBossAndLandmarks';
import { updateGlobalBattlefieldHazards } from '../systems/combat/CombatSpecialUnitsAndHazards';
import type { GameContext } from '../Systems';

function createMinimalCombatCtx(grid: SpatialHashGrid): GameContext {
    return {
        dt: 0.5,
        grid,
        darkness: 0,
        playerFaction: 'Humans',
        aiFaction: 'Orcs',
        playerBase: { x: 100, y: 100 },
        enemyBase: { x: 900, y: 900 },
        tileGrid: new Array(20).fill(null).map(() => new Array(20).fill(0)),
        blightMap: new Uint8Array(400),
        camera: { x: 0, y: 0, scale: 1 },
        audio: { playSpatial: () => {} },
        spawnParticle: () => {},
        spawnDamageText: () => {},
        spawnCorpse: () => {},
        destroyEntity: () => {},
        addResource: () => {},
        addResourceAI: () => {},
        toggleObstacle: () => {},
        onGameOver: () => {},
    } as unknown as GameContext;
}

describe('Extracted CombatSystem modules', () => {
    const createdIds: number[] = [];
    let grid: SpatialHashGrid;

    const addEntity = (
        id: number,
        faction: number,
        type: number,
        x: number,
        y: number,
        hp = 100,
        maxHp = 100,
        isFlying = false,
    ) => {
        createdIds.push(id);
        ActiveEntities.add(id);
        Masks[id] = ComponentMask.Transform | ComponentMask.Faction | ComponentMask.Combat;
        Faction[id] = faction;
        UnitType[id] = type;
        Transform.x[id] = x;
        Transform.y[id] = y;
        Combat.hp[id] = hp;
        Combat.maxHp[id] = maxHp;
        Flying[id] = isFlying ? 1 : 0;
        const flags = SPATIAL_FLAG_COMBAT | (isFlying ? SPATIAL_FLAG_FLYING : 0);
        grid.insert(id, x, y, flags, faction);
    };

    beforeEach(() => {
        Masks.fill(0);
        Faction.fill(0);
        UnitType.fill(0);
        Combat.hp.fill(0);
        Combat.maxHp.fill(0);
        Flying.fill(0);
        StatusEffects.slowTimer.fill(0);
        StatusEffects.poisonTimer.fill(0);
        HeroCooldowns.battleCry.fill(0);
        RelicVaultState.pedestal1.fill(0);
        RelicVaultState.pedestal2.fill(0);
        RelicVaultState.pedestal3.fill(0);
        ActiveFlakClouds.length = 0;
        ActiveSeismicFissures.length = 0;
        ActiveSatchelCharges.length = 0;
        PoisonedBuildings.length = 0;
        grid = createSpatialHashGridForWorld(1200, 1200, 80, 1000);
    });

    afterEach(() => {
        for (const id of createdIds) ActiveEntities.remove(id);
        createdIds.length = 0;
        ActiveFlakClouds.length = 0;
        ActiveSeismicFissures.length = 0;
        ActiveSatchelCharges.length = 0;
        PoisonedBuildings.length = 0;
    });

    it('computeRelicVaultMasks builds faction bitmasks for Titan Heart and Phoenix Core', () => {
        addEntity(10, 0, 117, 100, 100, 500, 500);
        RelicVaultState.pedestal1[10] = 1; // Titan's Heart for faction 0
        addEntity(11, 1, 117, 500, 500, 500, 500);
        RelicVaultState.pedestal2[11] = 4; // Phoenix Core for faction 1
        addEntity(12, 0, 117, 200, 200, 0, 500); // Destroyed vault ignored
        RelicVaultState.pedestal3[12] = 4;

        const dense = new Int32Array([10, 11, 12]);
        const masks = computeRelicVaultMasks(dense, 3);
        expect(masks.titanHeartMask).toBe(1 << 0);
        expect(masks.phoenixCoreMask).toBe(1 << 1);
    });

    it('createCombatRuntime detects blight tiles and calculates positive damage', () => {
        const ctx = createMinimalCombatCtx(grid);
        // Tile (col=2, row=3) on a 20-col map => index 3*20 + 2 = 62
        ctx.blightMap![62] = 1;
        const rt = createCombatRuntime(ctx);

        expect(rt.isOnBlight(45, 65)).toBe(true);
        expect(rt.isOnBlight(5, 5)).toBe(false);

        addEntity(20, 0, 0, 120, 120, 100, 100);
        addEntity(21, 1, 0, 150, 120, 100, 100);
        const dmg = rt.calculateDamage(20, 0, 0, 21, 20, false);
        expect(dmg).toBeGreaterThan(0);
    });

    it('updateNeutralLandmark heals injured units at Wellspring of Vigor and accelerates cooldowns at Wellspring of Aether', () => {
        const ctx = createMinimalCombatCtx(grid);
        addEntity(30, 3, 95, 200, 200, 500, 500); // Wellspring of Vigor
        addEntity(31, 0, 0, 240, 200, 50, 100); // Injured fighter nearby
        updateNeutralLandmark(ctx, 30);
        expect(Combat.hp[31]).toBeCloseTo(62.5, 4); // +25 * 0.5s

        addEntity(32, 3, 96, 600, 200, 500, 500); // Wellspring of Aether
        addEntity(33, 0, 15, 630, 200, 200, 200); // Hero with active cooldown
        HeroCooldowns.battleCry[33] = 10;
        updateNeutralLandmark(ctx, 32);
        expect(HeroCooldowns.battleCry[33]).toBeCloseTo(9.0, 4); // -2.0 * 0.5s
    });

    it('updateGlobalBattlefieldHazards updates flak clouds, expires fissures, defuses/detonates satchels, and poisons workers', () => {
        const ctx = createMinimalCombatCtx(grid);

        // 1. Flak cloud damages & slows enemy flying unit
        addEntity(40, 1, 50, 300, 300, 200, 200, true);
        ActiveFlakClouds.push({ x: 300, y: 300, radius: 70, life: 2.0, maxLife: 3.0, faction: 0 });

        // 2. Expiring seismic fissure is removed
        ActiveSeismicFissures.push({ x: 0, y: 0, radius: 50, angle: 0, life: 0.25, maxLife: 5.0 });

        // 3. Satchel charge detonates when timer hits 0 and damages nearby enemies
        addEntity(41, 1, 0, 500, 500, 300, 300);
        ActiveSatchelCharges.push({
            id: 1,
            targetEntity: -1,
            x: 500,
            y: 500,
            timer: 0.4,
            maxTimer: 5.0,
            damage: 150,
            radius: 80,
            faction: 0,
            defuseProgress: 0,
            isBeingDefused: false,
        });

        // 4. Poisoned building damages enemy workers nearby
        addEntity(42, 1, 5, 700, 700, 800, 800);
        addEntity(43, 1, 1, 720, 700, 100, 100); // Enemy worker
        PoisonedBuildings.push({ entityId: 42, timer: 5.0, dps: 20, faction: 0 });

        updateGlobalBattlefieldHazards(ctx);

        expect(Combat.hp[40]).toBeCloseTo(187.5, 4); // -25 * 0.5
        expect(StatusEffects.slowTimer[40]).toBe(1.0);
        expect(ActiveSeismicFissures).toHaveLength(0);
        expect(ActiveSatchelCharges).toHaveLength(0);
        expect(Combat.hp[41]).toBe(150); // 300 - 150
        expect(Combat.hp[43]).toBeCloseTo(90, 4); // 100 - 20 * 0.5
        expect(StatusEffects.poisonTimer[43]).toBe(3.0);
    });
});
