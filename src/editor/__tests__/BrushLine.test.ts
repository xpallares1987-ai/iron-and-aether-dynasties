import { describe, it, expect } from 'vitest';
import { getBresenhamLine } from '../MapEditorCanvas';

describe('getBresenhamLine', () => {
    it('returns a single tile when start equals end', () => {
        expect(getBresenhamLine(4, 7, 4, 7)).toEqual([{ col: 4, row: 7 }]);
    });

    it('fills every intermediate tile on horizontal and vertical drags', () => {
        expect(getBresenhamLine(1, 3, 5, 3)).toEqual([
            { col: 1, row: 3 },
            { col: 2, row: 3 },
            { col: 3, row: 3 },
            { col: 4, row: 3 },
            { col: 5, row: 3 },
        ]);
        expect(getBresenhamLine(2, 5, 2, 2)).toEqual([
            { col: 2, row: 5 },
            { col: 2, row: 4 },
            { col: 2, row: 3 },
            { col: 2, row: 2 },
        ]);
    });

    it('produces a continuous 8-connected diagonal stroke without gaps', () => {
        const pts = getBresenhamLine(0, 0, 10, 4);
        expect(pts[0]).toEqual({ col: 0, row: 0 });
        expect(pts[pts.length - 1]).toEqual({ col: 10, row: 4 });
        expect(pts.length).toBe(11);
        for (let i = 1; i < pts.length; i++) {
            const dx = Math.abs(pts[i].col - pts[i - 1].col);
            const dy = Math.abs(pts[i].row - pts[i - 1].row);
            expect(Math.max(dx, dy)).toBe(1);
        }
    });

    it('handles negative deltas symmetrically', () => {
        const pts = getBresenhamLine(8, 9, 3, 2);
        expect(pts[0]).toEqual({ col: 8, row: 9 });
        expect(pts[pts.length - 1]).toEqual({ col: 3, row: 2 });
        for (let i = 1; i < pts.length; i++) {
            const dx = Math.abs(pts[i].col - pts[i - 1].col);
            const dy = Math.abs(pts[i].row - pts[i - 1].row);
            expect(Math.max(dx, dy)).toBe(1);
        }
    });
});
