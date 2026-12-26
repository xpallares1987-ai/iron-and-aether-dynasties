import { afterEach, describe, expect, it, vi } from 'vitest';
import {
    BuildingPlacementHandler, isStructureBuildType, structureBuildCost, wallDragCells,
} from '../BuildingPlacementHandler';
import {
    ActiveEntities, Combat, ComponentMask, ConstructionAutoBuild, ConstructionProgress, ConstructionTime,
    Faction, Masks, Selected, Transform, UnitType, WorkerState, WorkerTargetEntity,
} from '../../ecs/Components';
import { BUILD_TIME_SECONDS, FOUNDATION_PROGRESS } from '../../economy/ConstructionRules';
import { refundFor, spendFor, type ResourceCost } from '../../economy/ResourcePools';
import type { Game } from '../../Game';

const WORKER = 40;
const HOST_WORKER = 41;
const OCCUPANT = 42;
const BUILT = 500;

function makeHandler(localPlayerIndex = 1) {
    vi.stubGlobal('window', { innerWidth: 800, innerHeight: 600 });
    const game: any = {
        localPlayerIndex,
        playerFaction: 'Humans',
        aiFaction: 'Orcs',
        cols: 100,
        rows: 100,
        resources: 1000, wood: 1000, stone: 1000, food: 1000,
        aiResources: 1000, aiWood: 1000, aiStone: 1000, aiFood: 1000,
        camera: { x: 0, y: 0, scale: 1 },
        issueOrder: vi.fn(),
        audio: { playSpatial: vi.fn() },
        pathfindingManager: {
            globalCostField: new Uint8Array(100 * 100),
            toggleObstacle: vi.fn(),
        },
        mapManager: { blightMap: new Uint8Array(100 * 100) },
        combatManager: {
            spawnBarracks: vi.fn(() => BUILT),
            spawnWall: vi.fn(() => BUILT),
        },
        tdManager: { buildElementalTower: vi.fn(() => true) },
        ecs: { destroyEntity: vi.fn() },
    };
    game.spendFor = (faction: number, cost: ResourceCost) => spendFor(game, faction, cost);
    game.refundFor = (faction: number, cost: ResourceCost) => refundFor(game, faction, cost);
    return { game, handler: new BuildingPlacementHandler(game as Game) };
}

function placeWorker(id: number, faction: number) {
    Masks[id] = ComponentMask.Transform | ComponentMask.Selected | ComponentMask.Faction
        | ComponentMask.UnitType | ComponentMask.Combat;
    Faction[id] = faction;
    UnitType[id] = 1;
    Combat.hp[id] = 100;
    Selected[id] = 1;
    ActiveEntities.add(id);
}

afterEach(() => {
    for (const id of [WORKER, HOST_WORKER, OCCUPANT]) {
        ActiveEntities.remove(id);
        Masks[id] = 0; Faction[id] = 0; UnitType[id] = 0; Selected[id] = 0;
        Combat.hp[id] = 0; WorkerState[id] = 0; WorkerTargetEntity[id] = -1;
    }
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

describe('BuildingPlacementHandler input side', () => {
    it('emits BUILD_STRUCTURE for the local player instead of mutating the ECS', () => {
        const { game, handler } = makeHandler(1);
        placeWorker(WORKER, 1);
        placeWorker(HOST_WORKER, 0);
        handler.buildStructureAt(105, 205, 'Barracks');
        expect(game.issueOrder).toHaveBeenCalledWith({
            type: 'BUILD_STRUCTURE', buildingType: 'Barracks',
            targetX: 105, targetY: 205, entityIds: [WORKER],
        });
        expect(game.combatManager.spawnBarracks).not.toHaveBeenCalled();
        expect(game.resources).toBe(1000);
        expect(game.aiResources).toBe(1000);
    });

    it('emits one wall order per dragged segment', () => {
        const { game, handler } = makeHandler(1);
        handler.requestWallDragLine(10, 10, 50, 10);
        expect(game.issueOrder).toHaveBeenCalledTimes(3);
        expect(game.issueOrder.mock.calls.map((c: any[]) => [c[0].targetX, c[0].buildingType]))
            .toEqual([[10, 'Wall'], [30, 'Wall'], [50, 'Wall']]);
        expect(wallDragCells(10, 10, 50, 50)).toEqual([
            { col: 0, row: 0 }, { col: 1, row: 1 }, { col: 2, row: 2 },
        ]);
    });
});

describe('BuildingPlacementHandler execution side', () => {
    it('charges the guest pool, spawns for faction 1 and assigns its worker', () => {
        const { game, handler } = makeHandler(0);
        placeWorker(WORKER, 1);
        expect(handler.executeBuildStructure(105, 205, 'Barracks', 1, [WORKER])).toBe(true);
        expect(game.combatManager.spawnBarracks).toHaveBeenCalledWith(1, 110, 210);
        expect(game.aiResources).toBe(1000 - 150);
        expect(game.resources).toBe(1000);
        expect(WorkerState[WORKER]).toBe(6);
        expect(WorkerTargetEntity[WORKER]).toBe(BUILT);
    });

    it('rejects unaffordable, out-of-bounds and occupied-wall builds without charging', () => {
        const { game, handler } = makeHandler(0);
        game.aiResources = 10;
        expect(handler.executeBuildStructure(105, 205, 'Barracks', 1)).toBe(false);
        expect(game.aiResources).toBe(10);
        game.aiResources = 1000;
        expect(handler.executeBuildStructure(-50, 205, 'Barracks', 1)).toBe(false);
        Masks[OCCUPANT] = ComponentMask.Transform | ComponentMask.Combat;
        Transform.x[OCCUPANT] = 110;
        Transform.y[OCCUPANT] = 210;
        Combat.hp[OCCUPANT] = 100;
        ActiveEntities.add(OCCUPANT);
        expect(handler.executeBuildStructure(105, 205, 'Wall', 1)).toBe(false);
        expect(game.combatManager.spawnWall).not.toHaveBeenCalled();
        expect(game.aiWood).toBe(1000);
        expect(game.aiStone).toBe(1000);
    });

    it('a wall segment raises itself from the foundation and leaves the worker free', () => {
        const { game, handler } = makeHandler(0);
        placeWorker(WORKER, 1);
        Combat.maxHp[BUILT] = 400;
        try {
            expect(handler.executeBuildStructure(105, 205, 'Wall', 1, [WORKER])).toBe(true);
            expect(game.combatManager.spawnWall).toHaveBeenCalled();
            expect(ConstructionProgress[BUILT]).toBe(FOUNDATION_PROGRESS);
            expect(ConstructionTime[BUILT]).toBe(BUILD_TIME_SECONDS.Wall);
            expect(ConstructionAutoBuild[BUILT]).toBe(1);
            expect(WorkerState[WORKER]).toBe(0);
        } finally {
            ConstructionProgress[BUILT] = 0; ConstructionTime[BUILT] = 0; ConstructionAutoBuild[BUILT] = 0;
            Combat.maxHp[BUILT] = 0; Combat.hp[BUILT] = 0;
        }
    });

    it('catalogue is closed and superweapon cost follows the builder race', () => {
        expect(isStructureBuildType('Castle')).toBe(true);
        expect(isStructureBuildType('Superweapon')).toBe(true);
        expect(isStructureBuildType('bld_castle')).toBe(false);
        expect(isStructureBuildType('unit_footman')).toBe(false);
        expect(structureBuildCost('Superweapon', 'NightElves')).toEqual({ gold: 1500, wood: 800 });
        expect(structureBuildCost('Superweapon', 'Orcs')).toEqual({ gold: 1500, stone: 800 });
        expect(structureBuildCost('Barracks', 'Orcs').gold).toBe(150);
    });
});
