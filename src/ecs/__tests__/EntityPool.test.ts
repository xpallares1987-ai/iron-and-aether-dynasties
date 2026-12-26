import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ECS } from '../ECS';
import { SpatialHashGrid } from '../SpatialHashGrid';
import {
    Int32ScratchPool,
    entityScratchPool,
    spatialQueryPool,
    snapshotActiveEntitiesInto,
    queryGridInto,
} from '../EntityPool';
import {
    ActiveEntities,
    Combat,
    ComponentMask,
    Faction,
    MAX_ENTITIES,
    Masks,
    Squad,
    Transform,
    UnitStance,
    UnitType,
} from '../Components';
import {
    STATIC_STRUCTURE_TYPES,
    TOWN_HALL_TIER,
    FLYING_UNIT_TYPES,
    NON_UNIT_TYPES,
    isStaticStructure,
    isTownHall,
    getTownHallTier,
    isBuildingType,
    isFlyingType,
    isPopulationUnit,
    isHeroTargetType,
    isCasterOrHealerType,
    isRangedOrTowerType,
    isSiegeStructTargetType,
} from '../structureTypes';
import { ARMOR_DAMAGE_MATRIX, calculateDamage, isBiologicalUnit } from '../../combat/DamageCalculator';
import { spatialGridSystem } from '../systems/SpatialGridSystem';
import { workerSystem } from '../systems/WorkerSystem';
import { combatSystem } from '../systems/CombatSystem';
import { movementSystem } from '../systems/MovementSystem';
import { createTechState } from '../../combat/TechState';
import { seedSimulationRandom } from '../../core/DeterministicRandom';
import { resetMatchGlobals } from '../matchGlobals';

describe('Int32ScratchPool', () => {
    it('reuses the exact same Int32Array buffer across acquire/release cycles', () => {
        const pool = new Int32ScratchPool(2, 64);
        expect(pool.activeDepth).toBe(0);
        expect(pool.poolSize).toBe(2);

        const first = pool.acquire();
        first[0] = 42;
        expect(pool.activeDepth).toBe(1);
        pool.release();
        expect(pool.activeDepth).toBe(0);

        const second = pool.acquire();
        expect(second).toBe(first);
        expect(second[0]).toBe(42);
        pool.release();
        expect(pool.activeDepth).toBe(0);
    });

    it('isolates nested re-entrant borrows and grows lazily if depth exceeds initial size', () => {
        const pool = new Int32ScratchPool(2, 16);
        const b0 = pool.acquire();
        const b1 = pool.acquire();
        const b2 = pool.acquire();

        expect(b0).not.toBe(b1);
        expect(b1).not.toBe(b2);
        expect(pool.activeDepth).toBe(3);
        expect(pool.poolSize).toBe(3);

        b0[0] = 10;
        b1[0] = 20;
        b2[0] = 30;

        pool.release();
        pool.release();
        pool.release();
        pool.release(); // Extra release is a safe no-op

        expect(pool.activeDepth).toBe(0);
        expect(b0[0]).toBe(10);
        expect(b1[0]).toBe(20);
        expect(b2[0]).toBe(30);
    });
});

describe('SpatialHashGrid.queryInto & EntityPool helpers', () => {
    it('matches SpatialHashGrid.query() results exactly with zero heap allocations', () => {
        const grid = new SpatialHashGrid(30, 30, 100, MAX_ENTITIES);
        for (let id = 0; id < 200; id++) {
            grid.insert(id, (id % 20) * 35, Math.floor(id / 20) * 35);
        }

        const out = new Int32Array(256);
        const count = grid.queryInto(220, 140, 110, out);
        const legacy = grid.query(220, 140, 110);

        expect(count).toBe(legacy.length);
        expect(Array.from(out.subarray(0, count))).toEqual(legacy);
    });

    it('clamps output cleanly when the provided scratch buffer is smaller than matches', () => {
        const grid = new SpatialHashGrid(10, 10, 100, MAX_ENTITIES);
        for (let id = 1; id <= 25; id++) {
            grid.insert(id, 50, 50);
        }

        const tiny = new Int32Array(5);
        const count = queryGridInto(grid, 50, 50, 50, tiny);
        expect(count).toBe(5);
        // SpatialHashGrid buckets are singly-linked LIFO lists, so most-recently inserted IDs come first.
        expect(Array.from(tiny)).toEqual([25, 24, 23, 22, 21]);
    });

    it('snapshots ActiveEntities into a caller-provided Int32Array without allocating', () => {
        const ecs = new ECS();
        ecs.reset();
        const ids = [
            ecs.createEntity(ComponentMask.Transform),
            ecs.createEntity(ComponentMask.Transform),
            ecs.createEntity(ComponentMask.Transform),
        ];
        const out = new Int32Array(16);
        const count = snapshotActiveEntitiesInto(out);
        expect(count).toBe(3);
        expect(Array.from(out.subarray(0, count))).toEqual(ids);
        ecs.reset();
    });
});

describe('Typed-array lookup table parity', () => {
    it('keeps structureTypes bitmask tables in 100% parity with exported Sets/Maps', () => {
        for (let t = 0; t < 350; t++) {
            expect(isStaticStructure(t)).toBe(STATIC_STRUCTURE_TYPES.has(t));
            expect(isTownHall(t)).toBe(TOWN_HALL_TIER.has(t));
            expect(getTownHallTier(t)).toBe(TOWN_HALL_TIER.get(t) ?? 0);
            expect(isFlyingType(t)).toBe(FLYING_UNIT_TYPES.has(t));
            expect(isPopulationUnit(t)).toBe(!STATIC_STRUCTURE_TYPES.has(t) && !NON_UNIT_TYPES.has(t));
            expect(isBuildingType(t)).toBe(STATIC_STRUCTURE_TYPES.has(t));
        }

        // Spot-check specialized combat targeting flags
        expect(isHeroTargetType(21)).toBe(true);
        expect(isHeroTargetType(28)).toBe(true);
        expect(isHeroTargetType(0)).toBe(false);
        expect(isCasterOrHealerType(6)).toBe(true);
        expect(isCasterOrHealerType(19)).toBe(true);
        expect(isCasterOrHealerType(1)).toBe(false);
        expect(isRangedOrTowerType(4)).toBe(true);
        expect(isRangedOrTowerType(45)).toBe(true);
        expect(isRangedOrTowerType(0)).toBe(false);
        expect(isSiegeStructTargetType(11)).toBe(true);
        expect(isSiegeStructTargetType(145)).toBe(true);
        expect(isSiegeStructTargetType(0)).toBe(false);
        expect(isBiologicalUnit(0)).toBe(true);
        expect(isBiologicalUnit(13)).toBe(false); // Catapult
    });

    it('matches flat ARMOR_DAMAGE_FLAT lookup against ARMOR_DAMAGE_MATRIX for every pair', () => {
        for (let dType = 0; dType < 5; dType++) {
            for (let aType = 0; aType < 3; aType++) {
                expect(calculateDamage(100, dType, aType)).toBeCloseTo(100 * ARMOR_DAMAGE_MATRIX[dType][aType], 5);
            }
        }
    });
});

describe('High-unit-count skirmish ECS stress test', () => {
    let ecs: ECS;

    beforeEach(() => {
        vi.stubGlobal('window', { innerWidth: 1280, innerHeight: 720 });
        ecs = new ECS();
        ecs.reset();
        resetMatchGlobals();
        seedSimulationRandom(1337);
    });

    afterEach(() => {
        ecs.reset();
        resetMatchGlobals();
        vi.unstubAllGlobals();
    });

    it('simulates 400 clashing units across 20 ticks without leaking pooled scratch buffers', () => {
        const grid = new SpatialHashGrid(30, 30, 100, MAX_ENTITIES);
        const tech = [createTechState(), createTechState()] as [ReturnType<typeof createTechState>, ReturnType<typeof createTechState>];
        const unitMask = ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Combat | ComponentMask.Faction;

        // Spawn 200 faction-0 fighters vs 200 faction-1 fighters in an overlapping clash zone
        for (let n = 0; n < 400; n++) {
            const id = ecs.createEntity(unitMask);
            const faction = n < 200 ? 0 : 1;
            const col = n % 20;
            const row = Math.floor((n % 200) / 20);
            Masks[id] = unitMask;
            UnitType[id] = n % 3 === 0 ? 2 : 0; // Mix of ranged archers and melee footmen
            Faction[id] = faction;
            Squad[id] = -1;
            UnitStance[id] = 0;
            Transform.x[id] = (faction === 0 ? 400 : 415) + col * 8;
            Transform.y[id] = 400 + row * 8;
            Transform.prevX[id] = Transform.x[id];
            Transform.prevY[id] = Transform.y[id];
            Combat.hp[id] = 30;
            Combat.maxHp[id] = 30;
            Combat.damage[id] = 45;
            Combat.attackRange[id] = UnitType[id] === 2 ? 120 : 25;
            Combat.attackCooldown[id] = 0;
            Combat.damageType[id] = 0;
            Combat.armorType[id] = 0;
        }

        let projectilesSpawned = 0;
        const noop = () => {};
        const ctx: any = {
            dt: 1 / 20,
            playerFaction: 'Humans',
            aiFaction: 'Orcs',
            fowEnabled: false,
            darkness: 0,
            playerSquadFlowFields: [],
            enemyFlowField: null,
            enemyFlankFlowField: null,
            playerAIFlowField: null,
            playerAIFlankFlowField: null,
            resourceFlowField: null,
            treeFlowField: null,
            stoneFlowField: null,
            baseFlowField: null,
            enemyBaseFlowField: null,
            grid,
            playerBase: { x: 100, y: 100 },
            enemyBase: { x: 900, y: 900 },
            resourceNodes: [],
            treeNodes: [],
            stoneNodes: [],
            addResource: noop,
            addResourceAI: noop,
            spawnProjectile: () => { projectilesSpawned++; },
            spawnParticle: noop,
            spawnDamageText: noop,
            toggleObstacle: noop,
            onGameOver: noop,
            destroyEntity: (id: number) => ecs.destroyEntity(id),
            spawnSkeleton: noop,
            spawnCorpse: noop,
            spawnSylvanUnit: noop,
            hasBuilding: () => false,
            tech,
            upgradeMelee: 0,
            upgradeRanged: 0,
            aiUpgradeMelee: 0,
            aiUpgradeRanged: 0,
            camera: { x: 0, y: 0, scale: 1 },
            audio: { playSpatial: noop, playSpireSound: noop },
            currentWeather: 'Clear',
        };

        const initialEntityPoolSize = entityScratchPool.poolSize;
        const initialQueryPoolSize = spatialQueryPool.poolSize;
        const startingCount = ActiveEntities.count;
        expect(startingCount).toBe(400);

        for (let tick = 0; tick < 20; tick++) {
            spatialGridSystem(ctx);
            workerSystem(ctx);
            combatSystem(ctx);
            movementSystem(ctx);

            // Every acquired scratch buffer must be released at end of tick
            expect(entityScratchPool.activeDepth).toBe(0);
            expect(spatialQueryPool.activeDepth).toBe(0);
        }

        // Verify combat actually progressed and pool sizes stayed bounded without runaway allocation
        expect(projectilesSpawned).toBeGreaterThan(0);
        expect(ActiveEntities.count).toBeLessThan(startingCount);
        expect(entityScratchPool.poolSize).toBe(initialEntityPoolSize);
        expect(spatialQueryPool.poolSize).toBe(initialQueryPoolSize);
    });
});
