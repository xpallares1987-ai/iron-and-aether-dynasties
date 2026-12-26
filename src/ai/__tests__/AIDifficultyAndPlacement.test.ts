import { describe, it, expect } from 'vitest';
import { AI_DIFFICULTY_PROFILES, getAIDifficultyProfile } from '../AIDifficulty';
import { findSafeBuildSpot, isTileBuildable, wouldSealChokepoint } from '../AIBuildPlacement';
import { TileType } from '../../map/MapGenerator';
import { IMPASSABLE_COST } from '../../pathfinding/computeFlowField';

function createGrid(cols: number, rows: number, fill: TileType = TileType.Grass): TileType[][] {
    return Array.from({ length: cols }, () => Array.from({ length: rows }, () => fill));
}

function makeSeqRnd(seed = 1): () => number {
    let s = seed >>> 0;
    return () => {
        s = (s * 1664525 + 1013904223) >>> 0;
        return s / 4294967296;
    };
}

describe('AIDifficulty profiles', () => {
    it('scales reaction speed, income, worker caps, and wave sizes monotonically from Easy to Brutal', () => {
        const easy = getAIDifficultyProfile('Easy');
        const medium = getAIDifficultyProfile('Medium');
        const hard = getAIDifficultyProfile('Hard');
        const brutal = getAIDifficultyProfile('Brutal');

        expect(easy.decisionIntervalSec).toBeGreaterThan(medium.decisionIntervalSec);
        expect(medium.decisionIntervalSec).toBeGreaterThan(hard.decisionIntervalSec);
        expect(hard.decisionIntervalSec).toBeGreaterThan(brutal.decisionIntervalSec);

        expect(easy.microDelaySec).toBeGreaterThan(medium.microDelaySec);
        expect(medium.microDelaySec).toBeGreaterThan(hard.microDelaySec);
        expect(hard.microDelaySec).toBeGreaterThan(brutal.microDelaySec);

        expect(easy.incomeMultiplier).toBeLessThan(medium.incomeMultiplier);
        expect(medium.incomeMultiplier).toBeLessThan(hard.incomeMultiplier);
        expect(hard.incomeMultiplier).toBeLessThan(brutal.incomeMultiplier);

        expect(easy.maxWorkers).toBeLessThan(medium.maxWorkers);
        expect(medium.maxWorkers).toBeLessThan(hard.maxWorkers);
        expect(hard.maxWorkers).toBeLessThan(brutal.maxWorkers);

        expect(easy.waveSizeScale).toBeLessThan(brutal.waveSizeScale);
        expect(AI_DIFFICULTY_PROFILES.Endless.level).toBe('Endless');
    });

    it('falls back to Medium for unknown or missing difficulty values', () => {
        expect(getAIDifficultyProfile(undefined)).toBe(AI_DIFFICULTY_PROFILES.Medium);
        expect(getAIDifficultyProfile(null)).toBe(AI_DIFFICULTY_PROFILES.Medium);
        expect(getAIDifficultyProfile('UnknownMode')).toBe(AI_DIFFICULTY_PROFILES.Medium);
    });
});

describe('AIBuildPlacement terrain and chokepoint validation', () => {
    it('rejects Water, Rock, out-of-margin tiles, and impassable flow-field cells', () => {
        const cols = 30;
        const rows = 30;
        const grid = createGrid(cols, rows, TileType.Grass);
        grid[10][10] = TileType.Water;
        grid[11][10] = TileType.Rock;

        const costField = new Uint8Array(cols * rows).fill(1);
        costField[12 * cols + 12] = IMPASSABLE_COST;

        expect(isTileBuildable(10, 10, cols, rows, grid, costField)).toBe(false);
        expect(isTileBuildable(11, 10, cols, rows, grid, costField)).toBe(false);
        expect(isTileBuildable(12, 12, cols, rows, grid, costField)).toBe(false);
        expect(isTileBuildable(1, 10, cols, rows, grid, costField)).toBe(false);
        expect(isTileBuildable(15, 15, cols, rows, grid, costField)).toBe(true);
    });

    it('detects narrow 1-tile corridors so walls do not seal chokepoints', () => {
        const cols = 30;
        const rows = 30;
        const grid = createGrid(cols, rows, TileType.Grass);
        // Build a horizontal rock wall along row 15 with a 1-tile opening at col 15
        for (let c = 0; c < cols; c++) {
            if (c !== 15) grid[c][15] = TileType.Rock;
        }

        expect(wouldSealChokepoint(15, 15, cols, rows, grid)).toBe(true);
        // Open plain tile away from the rock wall does not seal any choke
        expect(wouldSealChokepoint(15, 10, cols, rows, grid)).toBe(false);
    });

    it('finds a valid clear spot and avoids Water, Rock, and existing structures', () => {
        const cols = 40;
        const rows = 40;
        const grid = createGrid(cols, rows, TileType.Grass);
        // Flood the eastern half with water
        for (let c = 20; c < cols; c++) {
            for (let r = 0; r < rows; r++) {
                grid[c][r] = TileType.Water;
            }
        }
        const existing = [{ x: 300, y: 300 }];

        const spot = findSafeBuildSpot({
            originX: 300,
            originY: 300,
            minRadius: 80,
            maxRadius: 160,
            cols,
            rows,
            tileGrid: grid,
            existingStructures: existing,
            minClearance: 60,
            rnd: makeSeqRnd(42),
            attempts: 40,
        });

        expect(spot).not.toBeNull();
        const col = Math.floor(spot!.x / 20);
        const row = Math.floor(spot!.y / 20);
        expect(grid[col][row]).toBe(TileType.Grass);
        expect(Math.hypot(spot!.x - existing[0].x, spot!.y - existing[0].y)).toBeGreaterThanOrEqual(60);
    });

    it('returns null instead of placing on water when the entire area is unbuildable', () => {
        const cols = 24;
        const rows = 24;
        const grid = createGrid(cols, rows, TileType.Water);

        const spot = findSafeBuildSpot({
            originX: 240,
            originY: 240,
            minRadius: 40,
            maxRadius: 120,
            cols,
            rows,
            tileGrid: grid,
            existingStructures: [],
            rnd: makeSeqRnd(7),
            attempts: 25,
        });

        expect(spot).toBeNull();
    });
});
