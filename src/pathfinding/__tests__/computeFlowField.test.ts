import { describe, expect, it } from 'vitest';
import { computeFlowField, IMPASSABLE_COST, type FlowFieldBuffers } from '../computeFlowField';
import { PathfindingManager } from '../../managers/PathfindingManager';
import type { Game } from '../../Game';

function buffers(cols: number, rows: number): FlowFieldBuffers {
    const size = cols * rows;
    return { cols, rows, integrationField: new Uint16Array(size), flowFieldX: new Float32Array(size), flowFieldY: new Float32Array(size) };
}

describe('computeFlowField', () => {
    // The vector sign is pinned to the original worker's convention
    // (-direction to the lowest neighbour); these tests check the axis only.
    it('integrates costs from the target and aligns every open cell with its lowest neighbour', () => {
        const cols = 5, rows = 1;
        const cost = new Uint8Array(cols).fill(1);
        const ff = buffers(cols, rows);
        computeFlowField(ff, cost, [{ col: 0, row: 0 }]);
        expect(Array.from(ff.integrationField)).toEqual([0, 1, 2, 3, 4]);
        for (let c = 1; c < cols; c++) {
            expect(Math.abs(ff.flowFieldX[c])).toBe(1);
            expect(Math.abs(ff.flowFieldY[c])).toBe(0);
        }
    });

    it('routes around walls and leaves impassable cells at zero flow', () => {
        // 3x3 with a wall in the middle column except the bottom row.
        const cols = 3, rows = 3;
        const cost = new Uint8Array(cols * rows).fill(1);
        cost[0 * cols + 1] = IMPASSABLE_COST;
        cost[1 * cols + 1] = IMPASSABLE_COST;
        const ff = buffers(cols, rows);
        computeFlowField(ff, cost, [{ col: 0, row: 0 }]);
        expect(ff.integrationField[1]).toBe(65535);
        expect(ff.flowFieldX[1]).toBe(0);
        expect(ff.flowFieldY[1]).toBe(0);
        // Top-right cell follows the column (around the wall), not into it.
        const tr = 0 * cols + 2;
        expect(Math.abs(ff.flowFieldX[tr])).toBe(0);
        expect(Math.abs(ff.flowFieldY[tr])).toBe(1);
        expect(ff.integrationField[tr]).toBe(4);
    });

    it('ignores out-of-range targets and is deterministic', () => {
        const cols = 8, rows = 6;
        const cost = new Uint8Array(cols * rows);
        for (let i = 0; i < cost.length; i++) cost[i] = (i * 7) % 5 === 0 ? IMPASSABLE_COST : 1 + (i % 3);
        const targets = [{ col: 3, row: 2 }, { col: -1, row: 0 }, { col: 99, row: 99 }];
        const a = buffers(cols, rows), b = buffers(cols, rows);
        computeFlowField(a, cost, targets);
        computeFlowField(b, cost, targets);
        expect(Array.from(b.integrationField)).toEqual(Array.from(a.integrationField));
        expect(Array.from(b.flowFieldX)).toEqual(Array.from(a.flowFieldX));
        expect(Array.from(b.flowFieldY)).toEqual(Array.from(a.flowFieldY));
    });
});

describe('PathfindingManager flow fields', () => {
    const makeManager = () => new PathfindingManager({} as Game, 10, 10);

    it('computes synchronously, so the field is ready on the same tick', () => {
        const pm = makeManager();
        const ff = pm.enemyFlowField;
        pm.generateFlowFieldWorker(ff, [{ col: 5, row: 5 }]);
        expect(ff.integrationField[5 * 10 + 5]).toBe(0);
        expect(ff.integrationField[5 * 10 + 6]).toBe(1);
    });

    it('recomputes after an obstacle or a direct cost change, not otherwise', () => {
        const pm = makeManager();
        const ff = pm.enemyFlowField;
        pm.generateFlowFieldWorker(ff, [{ col: 0, row: 0 }]);
        // Corrupt the output: a skipped (memoized) call leaves it, a recompute fixes it.
        ff.integrationField[0] = 123;
        pm.generateFlowFieldWorker(ff, [{ col: 0, row: 0 }]);
        expect(ff.integrationField[0]).toBe(123);

        pm.toggleObstacle(9, 9, true);
        pm.generateFlowFieldWorker(ff, [{ col: 0, row: 0 }]);
        expect(ff.integrationField[0]).toBe(0);
        expect(ff.integrationField[99]).toBe(65535);

        pm.globalCostField[99] = 1;
        pm.markCostFieldChanged();
        pm.generateFlowFieldWorker(ff, [{ col: 0, row: 0 }]);
        expect(ff.integrationField[99]).not.toBe(65535);
    });
});
