import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ECS } from '../ECS';
import {
    DEFAULT_SPATIAL_CELL_SIZE,
    SPATIAL_FLAG_COMBAT,
    SPATIAL_FLAG_CORPSE,
    SPATIAL_FLAG_FLYING,
    createSpatialHashGridForWorld,
    factionToBit,
} from '../SpatialHashGrid';
import {
    ActiveEntities,
    Combat,
    ComponentMask,
    Faction,
    GarrisonedIn,
    MAX_ENTITIES,
    Masks,
    Squad,
    Transform,
    UnitLayer,
    UnitStance,
    UnitType,
    Velocity,
} from '../Components';
import { entityScratchPool, spatialQueryPool } from '../EntityPool';
import { spatialGridSystem } from '../systems/SpatialGridSystem';
import { combatSystem } from '../systems/CombatSystem';
import {
    findBestCombatTarget,
    findProjectileImpactTarget,
    queryCombatAlliesInRadius,
    queryCombatEnemiesInRadius,
    queryCorpsesInRadius,
    type CombatTargetQueryResult,
} from '../systems/passes/CombatSpatialQueries';
import { createTechState } from '../../combat/TechState';
import { seedSimulationRandom } from '../../core/DeterministicRandom';
import { resetMatchGlobals } from '../matchGlobals';

describe('SpatialHashGrid metadata, circular queries, and dirty-cell clearing', () => {
    it('sizes world grids cleanly with createSpatialHashGridForWorld and clears only touched cells', () => {
        const grid = createSpatialHashGridForWorld(2400, 2400, DEFAULT_SPATIAL_CELL_SIZE, MAX_ENTITIES);
        expect(grid.cellSize).toBe(80);
        expect(grid.cols).toBe(30);
        expect(grid.rows).toBe(30);

        grid.insert(10, 120, 120, SPATIAL_FLAG_COMBAT, 0);
        grid.insert(11, 200, 200, SPATIAL_FLAG_COMBAT, 1);

        const out = new Int32Array(32);
        expect(grid.queryCircleInto(120, 120, 50, out, SPATIAL_FLAG_COMBAT, factionToBit(0))).toBe(1);
        expect(out[0]).toBe(10);

        grid.clear();
        expect(grid.queryCircleInto(120, 120, 500, out, SPATIAL_FLAG_COMBAT, 0)).toBe(0);
        expect(grid.hasTypedMetadata).toBe(false);
    });

    it('prunes out-of-circle corner entities and wrong-faction/flag cells in queryCircleInto', () => {
        const grid = createSpatialHashGridForWorld(1000, 1000, 80, MAX_ENTITIES);
        // Inside circle (dist = 50 <= 60)
        grid.insert(1, 250, 200, SPATIAL_FLAG_COMBAT, 1);
        // Same cell neighborhood but outside circle (dist = sqrt(50^2 + 50^2) = 70.7 > 60)
        grid.insert(2, 250, 250, SPATIAL_FLAG_COMBAT, 1);
        // Ally inside circle (wrong faction)
        grid.insert(3, 210, 200, SPATIAL_FLAG_COMBAT, 0);
        // Corpse inside circle (non-combat)
        grid.insert(4, 205, 205, SPATIAL_FLAG_CORPSE, 1);
        // Flying enemy inside circle
        grid.insert(5, 220, 210, SPATIAL_FLAG_COMBAT | SPATIAL_FLAG_FLYING, 1);

        const out = new Int32Array(32);
        const distSqOut = new Float32Array(32);

        const enemyCount = grid.queryCircleInto(200, 200, 60, out, SPATIAL_FLAG_COMBAT, factionToBit(1), distSqOut);
        const enemyIds = Array.from(out.subarray(0, enemyCount)).sort((a, b) => a - b);
        expect(enemyIds).toEqual([1, 5]);

        const flyerCount = grid.queryCircleInto(200, 200, 60, out, SPATIAL_FLAG_COMBAT | SPATIAL_FLAG_FLYING, factionToBit(1));
        expect(Array.from(out.subarray(0, flyerCount))).toEqual([5]);

        const corpseCount = queryCorpsesInRadius(grid, 200, 200, 60, out);
        expect(Array.from(out.subarray(0, corpseCount))).toEqual([4]);

        // Mid-tick death invalidation skips entity immediately without rebuilding the grid
        grid.markCombatInactive(1);
        const afterDeathCount = grid.queryCircleInto(200, 200, 60, out, SPATIAL_FLAG_COMBAT, factionToBit(1));
        expect(Array.from(out.subarray(0, afterDeathCount))).toEqual([5]);
    });
});

describe('CombatSpatialQueries collision & target acquisition', () => {
    let ecs: ECS;

    beforeEach(() => {
        vi.stubGlobal('window', { innerWidth: 1280, innerHeight: 720 });
        ecs = new ECS();
        ecs.reset();
        resetMatchGlobals();
        seedSimulationRandom(4242);
    });

    afterEach(() => {
        ecs.reset();
        resetMatchGlobals();
        vi.unstubAllGlobals();
    });

    function spawnUnit(opts: {
        x: number;
        y: number;
        faction: number;
        unitType: number;
        hp?: number;
        maxHp?: number;
        range?: number;
        garrisoned?: number;
    }): number {
        const mask = ComponentMask.Transform | ComponentMask.Combat | ComponentMask.Faction;
        const id = ecs.createEntity(mask);
        Masks[id] = mask;
        Transform.x[id] = opts.x;
        Transform.y[id] = opts.y;
        Transform.prevX[id] = opts.x;
        Transform.prevY[id] = opts.y;
        Faction[id] = opts.faction;
        UnitType[id] = opts.unitType;
        UnitLayer[id] = 0;
        GarrisonedIn[id] = opts.garrisoned ?? -1;
        Combat.hp[id] = opts.hp ?? 100;
        Combat.maxHp[id] = opts.maxHp ?? 100;
        Combat.attackRange[id] = opts.range ?? 120;
        return id;
    }

    it('detects projectile collisions across spatial hash cell boundaries and ignores allies/projectiles', () => {
        const grid = createSpatialHashGridForWorld(1000, 1000, 80, MAX_ENTITIES);
        // Place enemy just across the x=80 cell boundary from projectile at x=78
        const enemy = spawnUnit({ x: 82, y: 100, faction: 1, unitType: 0 });
        const ally = spawnUnit({ x: 79, y: 100, faction: 0, unitType: 0 });
        const farEnemy = spawnUnit({ x: 92, y: 100, faction: 1, unitType: 0 });

        const proj = ecs.createEntity(ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Faction);
        Transform.x[proj] = 78;
        Transform.y[proj] = 100;
        Faction[proj] = 0;
        UnitType[proj] = 3;

        spatialGridSystem({ grid } as any);

        const hit = findProjectileImpactTarget(grid, proj, 78, 100, 0, 6);
        expect(hit).toBe(enemy);
        expect(hit).not.toBe(ally);
        expect(hit).not.toBe(farEnemy);

        // Once enemy dies mid-tick, collision skips it immediately
        grid.markCombatInactive(enemy);
        expect(findProjectileImpactTarget(grid, proj, 78, 100, 0, 6)).toBe(-1);
    });

    it('respects NAP, flying filters, siege-vs-building pruning, garrisoning, and defensive kiting', () => {
        const grid = createSpatialHashGridForWorld(1000, 1000, 80, MAX_ENTITIES);
        const meleeAttacker = spawnUnit({ x: 200, y: 200, faction: 0, unitType: 0, range: 150 });
        const enemyFlyer = spawnUnit({ x: 220, y: 200, faction: 1, unitType: 24 }); // Stormwing flyer
        const enemyGround = spawnUnit({ x: 260, y: 200, faction: 1, unitType: 0 });
        const enemyTower = spawnUnit({ x: 290, y: 200, faction: 1, unitType: 4 }); // Guard Tower (building)
        const garrisonedEnemy = spawnUnit({ x: 205, y: 200, faction: 1, unitType: 0, garrisoned: enemyTower });
        const creepEnemy = spawnUnit({ x: 310, y: 200, faction: 2, unitType: 83 });

        spatialGridSystem({ grid } as any);

        const res: CombatTargetQueryResult = { targetEnemy: -1, targetScore: -Infinity, closestThreatId: -1, closestThreatDistSq: 0 };

        // 1. Melee cannot target flyer or garrisoned enemy -> picks enemyGround
        findBestCombatTarget(grid, meleeAttacker, 200, 200, 150, 0, 0, 0, false, false, false, false, false, res);
        expect(res.targetEnemy).toBe(enemyGround);
        expect(res.targetEnemy).not.toBe(enemyFlyer);
        expect(res.targetEnemy).not.toBe(garrisonedEnemy);

        // 2. NAP suppresses faction 1 targets -> picks neutral creep
        findBestCombatTarget(grid, meleeAttacker, 200, 200, 150, 0, 0, 0, false, false, false, true, false, res);
        expect(res.targetEnemy).toBe(creepEnemy);

        // 3. Siege weapon (ram/cart) skips non-structure cells and targets building only
        findBestCombatTarget(grid, meleeAttacker, 200, 200, 150, 26, 0, 0, false, false, true, false, false, res);
        expect(res.targetEnemy).toBe(enemyTower);

        // 4. Ranged kite check finds closest hostile threat (enemyFlyer at 20px)
        findBestCombatTarget(grid, meleeAttacker, 200, 200, 150, 2, 0, 0, false, true, false, false, true, res);
        expect(res.closestThreatId).toBe(enemyFlyer);
        expect(res.closestThreatDistSq).toBeCloseTo(400, 3);

        // Verify helper wrappers return exact enemy vs ally sets
        const buf = new Int32Array(32);
        const alliesCount = queryCombatAlliesInRadius(grid, 200, 200, 150, 0, buf);
        expect(Array.from(buf.subarray(0, alliesCount))).toEqual([meleeAttacker]);

        const enemiesCount = queryCombatEnemiesInRadius(grid, 200, 200, 150, 0, buf);
        const enemySet = new Set(Array.from(buf.subarray(0, enemiesCount)));
        expect(enemySet.has(enemyGround)).toBe(true);
        expect(enemySet.has(enemyTower)).toBe(true);
        expect(enemySet.has(garrisonedEnemy)).toBe(false);
        expect(enemySet.has(meleeAttacker)).toBe(false);
    });

    it('handles a 600-unit + 80-projectile battle across 20 ticks efficiently with zero pool leaks', () => {
        const grid = createSpatialHashGridForWorld(2400, 2400, DEFAULT_SPATIAL_CELL_SIZE, MAX_ENTITIES);
        const tech = [createTechState(), createTechState()] as [ReturnType<typeof createTechState>, ReturnType<typeof createTechState>];
        const unitMask = ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Combat | ComponentMask.Faction;

        // 300 Player vs 300 Enemy fighters spread across a large battlefield clash
        for (let n = 0; n < 600; n++) {
            const id = ecs.createEntity(unitMask);
            const faction = n < 300 ? 0 : 1;
            const col = n % 25;
            const row = Math.floor((n % 300) / 25);
            Masks[id] = unitMask;
            UnitType[id] = n % 3 === 0 ? 2 : 0; // Archers + Footmen
            Faction[id] = faction;
            Squad[id] = -1;
            UnitStance[id] = 0;
            UnitLayer[id] = 0;
            GarrisonedIn[id] = -1;
            Transform.x[id] = (faction === 0 ? 600 : 640) + col * 10;
            Transform.y[id] = 600 + row * 10;
            Transform.prevX[id] = Transform.x[id];
            Transform.prevY[id] = Transform.y[id];
            Combat.hp[id] = 45;
            Combat.maxHp[id] = 45;
            Combat.damage[id] = 28;
            Combat.attackRange[id] = UnitType[id] === 2 ? 140 : 25;
            Combat.attackCooldown[id] = 0;
            Combat.damageType[id] = 0;
            Combat.armorType[id] = 0;
        }

        // Add 80 live projectiles landing in the clash zone
        for (let p = 0; p < 80; p++) {
            const pid = ecs.createEntity(unitMask);
            Masks[pid] = unitMask;
            UnitType[pid] = p % 5 === 0 ? 14 : 3;
            Faction[pid] = p % 2;
            Transform.x[pid] = 640 + (p % 20) * 10;
            Transform.y[pid] = 600 + Math.floor(p / 20) * 10;
            Transform.z[pid] = 1;
            Velocity.x[pid] = 0;
            Velocity.y[pid] = 0;
            Velocity.z[pid] = -50;
            Combat.damage[pid] = 25;
            Combat.damageType[pid] = 1;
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
            resourceFlowField: null,
            treeFlowField: null,
            stoneFlowField: null,
            baseFlowField: null,
            enemyBaseFlowField: null,
            grid,
            playerBase: { x: 100, y: 100 },
            enemyBase: { x: 2200, y: 2200 },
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

        const startingActive = ActiveEntities.count;
        expect(startingActive).toBe(680);

        const startMs = performance.now();
        for (let tick = 0; tick < 20; tick++) {
            spatialGridSystem(ctx);
            combatSystem(ctx);
            expect(entityScratchPool.activeDepth).toBe(0);
            expect(spatialQueryPool.activeDepth).toBe(0);
        }
        const elapsedMs = performance.now() - startMs;

        expect(projectilesSpawned).toBeGreaterThan(0);
        expect(ActiveEntities.count).toBeLessThan(startingActive);
        // Generous upper bound to prevent CI flakiness while guarding against O(N^2) regressions
        expect(elapsedMs).toBeLessThan(1500);
    });
});
