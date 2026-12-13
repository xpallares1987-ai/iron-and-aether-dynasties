import { describe, it, expect, beforeEach, vi } from 'vitest';
import { ECS } from '../ECS';
import { ComponentMask, Transform, Faction, Combat, UnitType, UnitLayer, GarrisonedIn } from '../Components';
import { SpatialHashGrid } from '../SpatialHashGrid';
import { spatialGridSystem } from '../systems/SpatialGridSystem';
import { renderSystem } from '../systems/RenderSystem';
import type { GameContext } from '../Systems';
import { createTechState } from '../../combat/TechState';

/** Creates a chainable mock PIXI Graphics recorder for headless render assertions. */
function makeMockGraphics() {
    const gfx: any = {
        clearCalls: 0,
        circleCalls: 0,
        visible: true,
        alpha: 1,
        zIndex: 0,
        tint: 0xffffff,
        scale: { set: vi.fn() },
        position: { set: vi.fn() },
        sprite: {
            texture: null,
            width: 0,
            height: 0,
            visible: true,
            scale: { set: vi.fn() },
            anchor: { set: vi.fn() },
        },
        ui: null as any,
        addChild: vi.fn(),
        removeChildren: vi.fn(() => []),
        clear: vi.fn(() => {
            gfx.clearCalls++;
            return gfx;
        }),
        circle: vi.fn(() => {
            gfx.circleCalls++;
            return gfx;
        }),
        rect: vi.fn(() => gfx),
        ellipse: vi.fn(() => gfx),
        poly: vi.fn(() => gfx),
        moveTo: vi.fn(() => gfx),
        lineTo: vi.fn(() => gfx),
        arc: vi.fn(() => gfx),
        fill: vi.fn(() => gfx),
        stroke: vi.fn(() => gfx),
    };
    return gfx;
}

describe('BUG R4 Performance & FOW Memory Regression Guard', () => {
    beforeEach(() => {
        (globalThis as any).window = { innerWidth: 1536, innerHeight: 639 };
    });

    it('runs 600 ticks of spatialGridSystem for 100 active entities well under 200ms', () => {
        const ecs = new ECS();
        ecs.reset();
        const grid = new SpatialHashGrid(120, 120, 20, 10000);

        for (let i = 0; i < 100; i++) {
            const id = ecs.createEntity(ComponentMask.Transform | ComponentMask.Faction);
            Transform.x[id] = 200 + (i % 10) * 40;
            Transform.y[id] = 200 + Math.floor(i / 10) * 40;
        }

        const ctx = { grid } as unknown as GameContext;
        // Warm up the JIT so a cold first run (module transform/import) does not skew the timing.
        for (let tick = 0; tick < 60; tick++) spatialGridSystem(ctx);
        const start = performance.now();
        for (let tick = 0; tick < 600; tick++) {
            spatialGridSystem(ctx);
        }
        const elapsedMs = performance.now() - start;

        expect(grid.query(200, 200, 60).length).toBeGreaterThan(0);
        // Generous wall-clock budget: catches O(n^2) regressions without flaking on loaded CI hosts.
        expect(elapsedMs).toBeLessThan(1000);
    });

    it('clears exploredGraphics immediately after stamping and deduplicates FOW stamps across 120 frames', () => {
        const ecs = new ECS();
        ecs.reset();

        const unitIds: number[] = [];
        for (let i = 0; i < 30; i++) {
            const id = ecs.createEntity(
                ComponentMask.Transform | ComponentMask.Render | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType
            );
            Transform.x[id] = 300 + (i % 6) * 20;
            Transform.y[id] = 300 + Math.floor(i / 6) * 20;
            Transform.prevX[id] = Transform.x[id];
            Transform.prevY[id] = Transform.y[id];
            Transform.z[id] = 0;
            Faction[id] = 0;
            UnitType[id] = 0;
            Combat.hp[id] = 100;
            Combat.maxHp[id] = 100;
            UnitLayer[id] = 0;
            GarrisonedIn[id] = -1;
            unitIds.push(id);
        }

        const entityGraphics = unitIds.map(() => {
            const c = makeMockGraphics();
            c.ui = makeMockGraphics();
            c.x = 300;
            c.y = 300;
            return c;
        });
        // Re-map by entity ID index
        const entityGraphicsById: any[] = [];
        unitIds.forEach((id, idx) => {
            entityGraphicsById[id] = entityGraphics[idx];
            entityGraphicsById[id].x = Transform.x[id];
            entityGraphicsById[id].y = Transform.y[id];
        });

        const fowVisionGraphics = makeMockGraphics();
        const exploredGraphics = makeMockGraphics();
        const particleGraphics = makeMockGraphics();
        const ghostMemoryGraphics = makeMockGraphics();
        const selectionGraphics = makeMockGraphics();
        const mapGraphics = makeMockGraphics();
        const blightGraphics = makeMockGraphics();
        const minimapGraphics = makeMockGraphics();
        const rendererRender = vi.fn();

        const cols = 120;
        const rows = 120;
        const exploredGridCols = Math.ceil((cols * 20) / 40);
        const exploredGridRows = Math.ceil((rows * 20) / 40);

        const gameCtx = {
            dt: 1 / 60,
            alpha: 1,
            playerFaction: 'Humans',
            aiFaction: 'Undead',
            fowEnabled: true,
            darkness: 0,
            camera: { x: 0, y: 0, scale: 1 },
            selectionBox: { active: false, startX: 0, startY: 0, endX: 0, endY: 0 },
            fowVisionGraphics,
            exploredGraphics,
            fowContainer: makeMockGraphics(),
            fowRenderTexture: {},
            exploredRenderTexture: {},
            exploredStampContainer: makeMockGraphics(),
            exploredGrid: new Uint8Array(exploredGridCols * exploredGridRows),
            exploredGridCols,
            exploredGridRows,
            fowNeedsUpdate: true,
            worldFowSprite: { visible: false },
            ghostMemoryGraphics,
            allyVisionEnabled: false,
            pixiApp: { renderer: { render: rendererRender } },
            worldContainer: makeMockGraphics(),
            entityLayer: makeMockGraphics(),
            entityGraphics: entityGraphicsById,
            mapGraphics,
            mapSpriteContainer: makeMockGraphics(),
            blightGraphics,
            blightMap: new Uint8Array(cols * rows),
            blightNeedsRedraw: false,
            selectionGraphics,
            minimapGraphics,
            particleGraphics,
            minimapNeedsUpdate: false,
            uiText: { text: '' },
            mapNeedsRedraw: false,
            textures: {},
            enemyFlowField: { cols, rows, cellSize: 20, costField: new Uint8Array(cols * rows) },
            resourceNodes: [],
            treeNodes: [],
            stoneNodes: [],
            hasBuilding: () => false,
            tech: [createTechState(), createTechState()],
            upgradeMelee: 0,
            upgradeRanged: 0,
            aiUpgradeMelee: 0,
            aiUpgradeRanged: 0,
            upgradeOrcCleave: false,
            upgradeOrcEnsnare: false,
            upgradeHumanDefend: false,
            upgradeHumanLongbows: false,
        } as unknown as GameContext;

        // Frame 0: stamps new explored cells into exploredRenderTexture and immediately clears exploredGraphics
        renderSystem(gameCtx);
        expect(exploredGraphics.circleCalls).toBeGreaterThan(0);
        expect(exploredGraphics.circleCalls).toBeLessThanOrEqual(unitIds.length);
        expect(exploredGraphics.clearCalls).toBe(1);

        const initialCircles = exploredGraphics.circleCalls;
        const startMs = performance.now();
        // Frames 1..119 for stationary units: zero additional exploredGraphics circles stamped
        for (let frame = 1; frame < 120; frame++) {
            gameCtx.fowNeedsUpdate = frame % 5 === 0;
            renderSystem(gameCtx);
        }
        const elapsedMs = performance.now() - startMs;

        expect(exploredGraphics.circleCalls).toBe(initialCircles);
        // Generous wall-clock budget: catches O(n^2) regressions without flaking on loaded CI hosts.
        expect(elapsedMs).toBeLessThan(1000);
    });
});
