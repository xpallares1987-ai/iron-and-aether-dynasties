import { describe, it, expect } from 'vitest';
import { EditorTileType, type CustomMapData } from '../../config/CustomScenarioTypes';
import {
    getSymmetricTileCoordinates,
    getSymmetricWorldPoints,
    getSymmetryAxisGuides,
    mirrorFactionForSymmetry,
    mirrorMapFromHalf,
    type SymmetryMode,
} from '../MapSymmetry';
import { computeTerrainSymmetryPct, validateMapFairness } from '../MapFairnessValidator';
import { MapEditorCanvas, type EditorHistoryState } from '../MapEditorCanvas';

function createBlankMap(cols = 60, rows = 60): CustomMapData {
    const tileGrid: number[][] = [];
    for (let x = 0; x < cols; x++) {
        tileGrid.push(new Array(rows).fill(EditorTileType.Grass));
    }
    return {
        id: 'test_fairness_map',
        name: 'Test Skirmish',
        author: 'Tester',
        description: 'Synthetic test map',
        createdAt: 1,
        cols,
        rows,
        biome: 'temperate',
        tileGrid,
        playerBase: { x: 200, y: 200 },
        enemyBase: { x: cols * 20 - 200, y: rows * 20 - 200 },
        resourceNodes: [
            { x: 260, y: 200 },
            { x: cols * 20 - 260, y: rows * 20 - 200 },
        ],
        treeNodes: [
            { x: 180, y: 280 },
            { x: 220, y: 280 },
            { x: cols * 20 - 180, y: rows * 20 - 280 },
            { x: cols * 20 - 220, y: rows * 20 - 280 },
        ],
        stoneNodes: [
            { x: 260, y: 260 },
            { x: cols * 20 - 260, y: rows * 20 - 260 },
        ],
        camps: [
            { id: 1, tier: 1, x: 420, y: 240, name: 'Outpost Camp' },
            { id: 2, tier: 1, x: cols * 20 - 420, y: rows * 20 - 240, name: 'Outpost Camp' },
        ],
        shops: [],
        placedBuildings: [],
        placedUnits: [],
        playerFaction: 'Humans',
        aiFaction: 'Orcs',
        startingGold: 500,
        startingWood: 250,
        startingStone: 100,
        startingFoodCap: 20,
        aiDifficulty: 'Medium',
        victoryCondition: 'destroy_base',
    } as unknown as CustomMapData;
}

function createMockCanvasElement(width = 800, height = 600): HTMLCanvasElement {
    const noop = () => {};
    const ctx2d: Record<string, unknown> = {
        fillStyle: '',
        strokeStyle: '',
        lineWidth: 1,
        font: '',
        textAlign: 'left',
        textBaseline: 'alphabetic',
        globalAlpha: 1,
        save: noop,
        restore: noop,
        scale: noop,
        translate: noop,
        clearRect: noop,
        fillRect: noop,
        strokeRect: noop,
        beginPath: noop,
        moveTo: noop,
        lineTo: noop,
        closePath: noop,
        arc: noop,
        fill: noop,
        stroke: noop,
        setLineDash: noop,
        fillText: noop,
    };
    const canvas: Record<string, unknown> = {
        width,
        height,
        style: {},
        parentElement: { clientWidth: width, clientHeight: height },
        getContext: () => ctx2d,
        getBoundingClientRect: () => ({ left: 0, top: 0, width, height }),
        addEventListener: noop,
        removeEventListener: noop,
    };
    return canvas as unknown as HTMLCanvasElement;
}

describe('MapSymmetry', () => {
    it('mirrors tile coordinates cleanly across all 6 SymmetryModes with deduplication', () => {
        expect(getSymmetricTileCoordinates(10, 5, 40, 40, 'none')).toEqual([[10, 5]]);
        expect(getSymmetricTileCoordinates(10, 5, 40, 40, 'horizontal')).toEqual([
            [10, 5],
            [29, 5],
        ]);
        expect(getSymmetricTileCoordinates(10, 5, 40, 40, 'vertical')).toEqual([
            [10, 5],
            [10, 34],
        ]);
        expect(getSymmetricTileCoordinates(10, 5, 40, 40, 'diagonal')).toEqual([
            [10, 5],
            [34, 29],
        ]);
        expect(getSymmetricTileCoordinates(10, 5, 40, 40, 'quad')).toHaveLength(4);
        expect(getSymmetricTileCoordinates(10, 5, 40, 40, 'radial4')).toHaveLength(4);

        // Center point on odd-sized grid deduplicates down to 1 tile
        expect(getSymmetricTileCoordinates(10, 10, 21, 21, 'quad')).toEqual([[10, 10]]);
    });

    it('mirrors world coordinates, flips player/enemy factions, and generates axis guides', () => {
        const quadPts = getSymmetricWorldPoints(200, 150, 60, 60, 'quad', 20);
        expect(quadPts).toHaveLength(4);
        expect(quadPts[0].isMirrored).toBe(false);
        expect(quadPts.slice(1).every((p) => p.isMirrored)).toBe(true);

        expect(mirrorFactionForSymmetry(0, false)).toBe(0);
        expect(mirrorFactionForSymmetry(0, true)).toBe(1);
        expect(mirrorFactionForSymmetry(1, true)).toBe(0);
        expect(mirrorFactionForSymmetry(2, true)).toBe(2);
        expect(mirrorFactionForSymmetry(3, true)).toBe(3);

        expect(getSymmetryAxisGuides(60, 60, 'none')).toHaveLength(0);
        expect(getSymmetryAxisGuides(60, 60, 'horizontal')).toHaveLength(1);
        expect(getSymmetryAxisGuides(60, 60, 'vertical')).toHaveLength(1);
        expect(getSymmetryAxisGuides(60, 60, 'diagonal')).toHaveLength(1);
        expect(getSymmetryAxisGuides(60, 60, 'quad')).toHaveLength(2);
        expect(getSymmetryAxisGuides(60, 60, 'radial4')).toHaveLength(2);
    });

    it('mirrors asymmetric terrain, resources, creeps, and placed units from primary half', () => {
        const map = createBlankMap(60, 60);
        // Paint asymmetric water patch on left half only
        for (let x = 5; x < 10; x++) {
            for (let y = 5; y < 10; y++) {
                map.tileGrid[x][y] = EditorTileType.Water;
            }
        }
        // Unbalanced gold/trees/units only on player side
        map.resourceNodes = [{ x: 240, y: 200 }];
        map.treeNodes = [{ x: 180, y: 260 }, { x: 210, y: 260 }];
        map.stoneNodes = [{ x: 260, y: 280 }];
        map.camps = [{ id: 1, tier: 2, x: 380, y: 220, name: 'Ogre Mound' }];
        map.placedUnits = [
            { id: 'u1', category: 'unit', type: 'Fighter', name: 'Fighter', faction: 0, x: 220, y: 240 },
        ];
        map.enemyBase = { x: 700, y: 700 };

        mirrorMapFromHalf(map, 'horizontal');

        expect(map.tileGrid[54][5]).toBe(EditorTileType.Water);
        expect(map.enemyBase).toEqual({ x: 1000, y: 200 });
        expect(map.resourceNodes).toHaveLength(2);
        expect(map.treeNodes).toHaveLength(4);
        expect(map.stoneNodes).toHaveLength(2);
        expect(map.camps).toHaveLength(2);
        expect(map.placedUnits).toHaveLength(2);
        expect(map.placedUnits.map((u) => u.faction).sort()).toEqual([0, 1]);
        expect(computeTerrainSymmetryPct(map, 'horizontal')).toBe(100);
    });
});

describe('MapFairnessValidator', () => {
    it('grades a balanced mirrored skirmish map as S and readyForPlay', () => {
        const map = createBlankMap(60, 60);
        const report = validateMapFairness(map, 'diagonal');
        expect(report.readyForPlay).toBe(true);
        expect(report.grade).toBe('S');
        expect(report.score).toBeGreaterThanOrEqual(92);
        expect(report.checks.every((c) => c.status === 'pass')).toBe(true);
        expect(report.metrics.terrainSymmetryPct).toBe(100);
    });

    it('fails unpathable maps with clear remediation hints', () => {
        const map = createBlankMap(60, 60);
        // Seal map down the middle with impassable rock wall
        for (let y = 0; y < map.rows; y++) {
            map.tileGrid[30][y] = EditorTileType.Rock;
        }
        const report = validateMapFairness(map);
        expect(report.readyForPlay).toBe(false);
        expect(report.grade).toBe('F');
        const pathCheck = report.checks.find((c) => c.id === 'pathability');
        expect(pathCheck?.status).toBe('fail');
        expect(pathCheck?.hint).toBeTruthy();
    });

    it('flags gold disparity and improves fairness score after Auto-Mirror Balance', () => {
        const map = createBlankMap(60, 60);
        // Remove enemy gold and paint unbalanced rock terrain
        map.resourceNodes = [{ x: 240, y: 200 }, { x: 280, y: 220 }];
        map.treeNodes = [{ x: 180, y: 260 }, { x: 220, y: 260 }];
        for (let x = 2; x < 24; x++) {
            for (let y = 2; y < 22; y++) {
                if (x > 14 && y > 14) map.tileGrid[x][y] = EditorTileType.Sand;
            }
        }
        map.enemyBase = { x: 760, y: 760 };

        const before = validateMapFairness(map);
        expect(before.readyForPlay).toBe(false);
        expect(before.checks.find((c) => c.id === 'goldParity')?.status).toBe('fail');

        mirrorMapFromHalf(map, 'diagonal');
        const after = validateMapFairness(map, 'diagonal');
        expect(after.readyForPlay).toBe(true);
        expect(after.score).toBeGreaterThan(before.score);
        expect(after.checks.find((c) => c.id === 'goldParity')?.status).toBe('pass');
        expect(after.metrics.terrainSymmetryPct).toBe(100);
    });
});

describe('MapEditorCanvas Undo/Redo History & Auto-Mirror Integration', () => {
    it('tracks labeled undo/redo steps, skips no-op duplicates, and reverts auto-mirror', () => {
        const prevWindow = (globalThis as any).window;
        const prevRaf = (globalThis as any).requestAnimationFrame;
        const prevCaf = (globalThis as any).cancelAnimationFrame;
        (globalThis as any).window = {
            addEventListener: () => {},
            removeEventListener: () => {},
        };
        (globalThis as any).requestAnimationFrame = () => 1;
        (globalThis as any).cancelAnimationFrame = () => {};

        try {
            const historyEvents: EditorHistoryState[] = [];
            const map = createBlankMap(40, 40);
            const canvas = createMockCanvasElement();
            const editor = new MapEditorCanvas(canvas, map, {
                onHistoryChange: (st) => historyEvents.push(st),
            });

            expect(editor.canUndo()).toBe(false);
            expect(editor.canRedo()).toBe(false);
            expect(editor.getHistoryState()).toMatchObject({
                undoCount: 0,
                redoCount: 0,
                canUndo: false,
                canRedo: false,
            });

            // No-op snapshot should not push duplicate history
            editor.saveHistoryState('No-op');
            expect(editor.canUndo()).toBe(false);

            // Mutate terrain via symmetry mode & save history
            editor.symmetryMode = 'horizontal' as SymmetryMode;
            editor.mapData.tileGrid[4][4] = EditorTileType.Water;
            editor.saveHistoryState('Paint Water');

            expect(editor.canUndo()).toBe(true);
            expect(editor.getHistoryState().undoCount).toBe(1);
            expect(editor.getHistoryState().lastAction).toBe('Paint Water');

            // Auto-mirror balances map and pushes labeled step
            editor.applyAutoMirrorBalance('horizontal');
            expect(editor.mapData.tileGrid[35][4]).toBe(EditorTileType.Water);
            expect(editor.getHistoryState().undoCount).toBe(2);
            expect(editor.getHistoryState().lastAction).toContain('Mirror Map');

            // Undo reverts Auto-Mirror
            expect(editor.undo()).toBe(true);
            expect(editor.mapData.tileGrid[35][4]).toBe(EditorTileType.Grass);
            expect(editor.mapData.tileGrid[4][4]).toBe(EditorTileType.Water);
            expect(editor.canRedo()).toBe(true);

            // Redo restores Auto-Mirror
            expect(editor.redo()).toBe(true);
            expect(editor.mapData.tileGrid[35][4]).toBe(EditorTileType.Water);

            // Undo twice returns to initial blank state
            expect(editor.undo()).toBe(true);
            expect(editor.undo()).toBe(true);
            expect(editor.mapData.tileGrid[4][4]).toBe(EditorTileType.Grass);
            expect(editor.undo()).toBe(false);
            expect(historyEvents.length).toBeGreaterThan(0);

            editor.destroy();
        } finally {
            (globalThis as any).window = prevWindow;
            (globalThis as any).requestAnimationFrame = prevRaf;
            (globalThis as any).cancelAnimationFrame = prevCaf;
        }
    });
});
