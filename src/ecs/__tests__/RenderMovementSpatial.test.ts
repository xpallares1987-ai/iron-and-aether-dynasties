import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
    ActiveEntities,
    ActiveFlareReveals,
    ActiveObserverWards,
    Combat,
    ComponentMask,
    Faction,
    Flying,
    GarrisonedIn,
    Masks,
    MaterializeTimer,
    Patrol,
    Squad,
    TacticalMicroState,
    Transform,
    UnitStance,
    UnitType,
    Velocity,
    WorkerState,
} from '../Components';
import {
    acquireDistSqBuffer,
    acquireQueryBuffer,
    releaseDistSqBuffer,
    releaseQueryBuffer,
    spatialDistSqPool,
    spatialQueryPool,
} from '../EntityPool';
import {
    createSpatialHashGridForWorld,
    factionToBit,
    SPATIAL_FLAG_COMBAT,
    SPATIAL_FLAG_NONE,
} from '../SpatialHashGrid';
import { spatialGridSystem } from '../systems/SpatialGridSystem';
import {
    computeMaxVisionRadiusForFaction,
    getEntityVisionRadius,
    isPointVisibleInFow,
} from '../systems/RenderSystem';
import { movementSystem } from '../systems/MovementSystem';

const CREATED_IDS: number[] = [];

function registerEntity(id: number): void {
    CREATED_IDS.push(id);
    ActiveEntities.add(id);
}

function resetEcsState(): void {
    for (const id of CREATED_IDS) {
        ActiveEntities.remove(id);
    }
    CREATED_IDS.length = 0;

    Masks.fill(0);
    Faction.fill(0);
    UnitType.fill(0);
    Flying.fill(0);
    Transform.x.fill(0);
    Transform.y.fill(0);
    Transform.prevX.fill(0);
    Transform.prevY.fill(0);
    Transform.rotation.fill(0);
    Velocity.x.fill(0);
    Velocity.y.fill(0);
    Combat.hp.fill(0);
    Combat.maxHp.fill(0);
    Combat.attackRange.fill(0);
    UnitStance.fill(0);
    Squad.fill(-1);
    Patrol.active.fill(0);
    WorkerState.fill(0);
    GarrisonedIn.fill(-1);
    MaterializeTimer.fill(0);
    TacticalMicroState.fallbackTimer.fill(0);
    ActiveObserverWards.wards.length = 0;
    ActiveFlareReveals.flares.length = 0;
}

function makeFlatFlowField(cols = 40, rows = 40, cellSize = 20) {
    const size = cols * rows;
    return {
        cols,
        rows,
        cellSize,
        flowFieldX: new Float32Array(size),
        flowFieldY: new Float32Array(size),
        costField: new Uint8Array(size).fill(1),
    };
}

describe('SpatialHashGrid cellFactionMask & RenderSystem FOW spatial queries', () => {
    beforeEach(resetEcsState);
    afterEach(resetEcsState);

    it('tracks cellFactionMask for non-combat entities and clears it on dirty-cell clear()', () => {
        const grid = createSpatialHashGridForWorld(1600, 1600, 80, 2000);
        // Non-combat entity (flags = 0) of faction 0 in cell (2, 2)
        grid.insert(10, 180, 180, SPATIAL_FLAG_NONE, 0);
        // Combat entity of faction 1 in cell (3, 2)
        grid.insert(11, 260, 180, SPATIAL_FLAG_COMBAT, 1);

        const out = acquireQueryBuffer();
        const distSq = acquireDistSqBuffer();
        try {
            const f0Count = grid.queryCircleInto(200, 180, 120, out, 0, factionToBit(0), distSq);
            expect(f0Count).toBe(1);
            expect(out[0]).toBe(10);
            expect(distSq[0]).toBe(400);

            const f1Count = grid.queryCircleInto(200, 180, 120, out, 0, factionToBit(1), distSq);
            expect(f1Count).toBe(1);
            expect(out[0]).toBe(11);
            expect(distSq[0]).toBe(3600);
        } finally {
            releaseDistSqBuffer();
            releaseQueryBuffer();
        }

        const cellIdx = Math.floor(180 / 80) * grid.cols + Math.floor(180 / 80);
        expect(grid.cellFactionMask[cellIdx]).toBe(factionToBit(0));

        grid.clear();
        expect(grid.cellFactionMask[cellIdx]).toBe(0);
    });

    it('tightens max vision radius per frame and checks FOW visibility with zero grid.query array allocations', () => {
        const renderMask = ComponentMask.Transform | ComponentMask.Render;
        const grid = createSpatialHashGridForWorld(3200, 3200, 80, 2000);

        // Player Footman (vision 150) at (300, 300)
        registerEntity(1);
        Masks[1] = renderMask | ComponentMask.Faction | ComponentMask.Combat;
        Faction[1] = 0;
        UnitType[1] = 0;
        Combat.hp[1] = 100;
        Transform.x[1] = 300;
        Transform.y[1] = 300;

        // Player Base (vision 400) at (1000, 1000)
        registerEntity(2);
        Masks[2] = renderMask | ComponentMask.Faction | ComponentMask.Combat;
        Faction[2] = 0;
        UnitType[2] = 5;
        Combat.hp[2] = 1000;
        Transform.x[2] = 1000;
        Transform.y[2] = 1000;

        // Allied faction 3 Cavalry (vision 300) at (2000, 500)
        registerEntity(3);
        Masks[3] = renderMask | ComponentMask.Faction | ComponentMask.Combat;
        Faction[3] = 3;
        UnitType[3] = 8;
        Combat.hp[3] = 150;
        Transform.x[3] = 2000;
        Transform.y[3] = 500;

        // Populate spatial hash via spatialGridSystem
        spatialGridSystem({ grid } as any);

        const querySpy = vi.spyOn(grid, 'query');

        // Without Radar Tower (UnitType 240), max vision radius is 400 (not 650!)
        expect(getEntityVisionRadius(1)).toBe(150);
        expect(getEntityVisionRadius(2)).toBe(400);
        expect(getEntityVisionRadius(3)).toBe(300);

        const dayMax = computeMaxVisionRadiusForFaction(0, true, renderMask, 1.0);
        expect(dayMax).toBe(400);

        // Night darkness = 0.6 => nightPenalty = 0.6 => max radius shrinks to 240
        const nightPenalty = 1 - (0.6 / 0.6) * 0.4;
        const nightMax = computeMaxVisionRadiusForFaction(0, true, renderMask, nightPenalty);
        expect(nightMax).toBeCloseTo(240, 4);

        const qBuf = acquireQueryBuffer();
        const dBuf = acquireDistSqBuffer();
        try {
            // Enemy within 150px of Footman -> visible in daytime
            expect(isPointVisibleInFow(grid, 420, 300, 0, true, 1.0, dayMax, renderMask, qBuf, dBuf)).toBe(true);
            // At night (150 * 0.6 = 90px vision), 120px away is hidden
            expect(isPointVisibleInFow(grid, 420, 300, 0, true, nightPenalty, nightMax, renderMask, qBuf, dBuf)).toBe(false);
            // Enemy 250px from Allied faction 3 Cavalry -> visible only when allyVisionEnabled is true
            expect(isPointVisibleInFow(grid, 2250, 500, 0, true, 1.0, dayMax, renderMask, qBuf, dBuf)).toBe(true);
            expect(isPointVisibleInFow(grid, 2250, 500, 0, false, 1.0, dayMax, renderMask, qBuf, dBuf)).toBe(false);

            // Observer Ward reveals an otherwise dark area
            expect(isPointVisibleInFow(grid, 2700, 2700, 0, false, 1.0, dayMax, renderMask, qBuf, dBuf)).toBe(false);
            ActiveObserverWards.wards.push({ id: 1, x: 2720, y: 2700, radius: 180, duration: 10, maxDuration: 30, faction: 0 });
            expect(isPointVisibleInFow(grid, 2700, 2700, 0, false, 1.0, dayMax, renderMask, qBuf, dBuf)).toBe(true);

            // Flare Reveal reveals an otherwise dark area
            expect(isPointVisibleInFow(grid, 1500, 2800, 0, false, 1.0, dayMax, renderMask, qBuf, dBuf)).toBe(false);
            ActiveFlareReveals.flares.push({ x: 1550, y: 2800, radius: 300, duration: 5, faction: 0 });
            expect(isPointVisibleInFow(grid, 1500, 2800, 0, false, 1.0, dayMax, renderMask, qBuf, dBuf)).toBe(true);
        } finally {
            releaseDistSqBuffer();
            releaseQueryBuffer();
        }

        // Zero calls to allocating grid.query()!
        expect(querySpy).not.toHaveBeenCalled();
        expect(spatialQueryPool.activeDepth).toBe(0);
        expect(spatialDistSqPool.activeDepth).toBe(0);
    });
});

describe('MovementSystem fused circular spatial queries', () => {
    beforeEach(resetEcsState);
    afterEach(resetEcsState);

    it('chases enemies, stops in attack range, separates overlapping allies, and never allocates via grid.query()', () => {
        const grid = createSpatialHashGridForWorld(1600, 1600, 80, 2000);
        const moveMask = ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Faction | ComponentMask.Combat;

        // Player Fighter (id 10) at (200, 200), range 25, aggressive stance
        registerEntity(10);
        Masks[10] = moveMask;
        Faction[10] = 0;
        UnitType[10] = 0;
        Combat.hp[10] = 100;
        Combat.attackRange[10] = 25;
        UnitStance[10] = 0;
        Transform.x[10] = 200;
        Transform.y[10] = 200;

        // Enemy Fighter (id 11) at (280, 200) -> 80px east (within 120px aggro radius, outside 25px range)
        registerEntity(11);
        Masks[11] = moveMask;
        Faction[11] = 1;
        UnitType[11] = 0;
        Combat.hp[11] = 100;
        Combat.attackRange[11] = 25;
        UnitStance[11] = 2; // Passive so it stays put
        Transform.x[11] = 280;
        Transform.y[11] = 200;

        // Overlapping Ally Fighter (id 12) at (200, 210) -> 10px south (triggers separation)
        registerEntity(12);
        Masks[12] = moveMask;
        Faction[12] = 0;
        UnitType[12] = 0;
        Combat.hp[12] = 100;
        Combat.attackRange[12] = 25;
        UnitStance[12] = 2;
        Transform.x[12] = 200;
        Transform.y[12] = 210;

        spatialGridSystem({ grid } as any);
        const querySpy = vi.spyOn(grid, 'query');

        const ff = makeFlatFlowField();
        const ctx: any = {
            dt: 0.05,
            darkness: 0,
            playerFaction: 'Humans',
            aiFaction: 'Orcs',
            grid,
            playerSquadFlowFields: [],
            enemyFlowField: ff,
            enemyFlankFlowField: ff,
            resourceFlowField: ff,
            treeFlowField: ff,
            stoneFlowField: ff,
            baseFlowField: ff,
            enemyBaseFlowField: ff,
            playerBase: { x: 100, y: 100 },
            enemyBase: { x: 1400, y: 1400 },
            spawnParticle: () => {},
        };

        const startX10 = Transform.x[10];
        const startY12 = Transform.y[12];
        movementSystem(ctx);

        // Fighter 10 aggressively chased east toward enemy 11
        expect(Transform.x[10]).toBeGreaterThan(startX10);
        // Ally 12 separated south away from Fighter 10
        expect(Transform.y[12]).toBeGreaterThan(startY12);

        // Zero allocating grid.query() calls & zero pool leaks
        expect(querySpy).not.toHaveBeenCalled();
        expect(spatialQueryPool.activeDepth).toBe(0);
        expect(spatialDistSqPool.activeDepth).toBe(0);
    });

    it('processes a 240-unit dense skirmish tick quickly with zero scratch pool leaks', () => {
        const grid = createSpatialHashGridForWorld(2400, 2400, 80, 2000);
        const moveMask = ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Faction | ComponentMask.Combat;

        for (let k = 0; k < 240; k++) {
            const id = 100 + k;
            registerEntity(id);
            Masks[id] = moveMask;
            Faction[id] = k < 120 ? 0 : 1;
            UnitType[id] = k % 3 === 0 ? 2 : 0;
            Combat.hp[id] = 100;
            Combat.attackRange[id] = k % 3 === 0 ? 110 : 25;
            UnitStance[id] = 0;
            Transform.x[id] = 600 + (k % 20) * 24;
            Transform.y[id] = 600 + Math.floor(k / 20) * 24;
        }

        spatialGridSystem({ grid } as any);
        const ff = makeFlatFlowField();
        const ctx: any = {
            dt: 0.016,
            darkness: 0,
            playerFaction: 'Humans',
            aiFaction: 'Orcs',
            grid,
            playerSquadFlowFields: [],
            enemyFlowField: ff,
            enemyFlankFlowField: ff,
            resourceFlowField: ff,
            treeFlowField: ff,
            stoneFlowField: ff,
            baseFlowField: ff,
            enemyBaseFlowField: ff,
            playerBase: { x: 100, y: 100 },
            enemyBase: { x: 2200, y: 2200 },
            spawnParticle: () => {},
        };

        // Warm up JIT before timing under parallel test workers
        movementSystem(ctx);
        const t0 = performance.now();
        for (let step = 0; step < 5; step++) {
            movementSystem(ctx);
        }
        const elapsedMs = performance.now() - t0;

        expect(elapsedMs).toBeLessThan(400);
        expect(spatialQueryPool.activeDepth).toBe(0);
        expect(spatialDistSqPool.activeDepth).toBe(0);
    });
});
