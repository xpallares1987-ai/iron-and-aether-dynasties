import { TileType } from '../map/MapGenerator';
import { IMPASSABLE_COST } from '../pathfinding/computeFlowField';

export interface BuildSpotPoint {
    x: number;
    y: number;
}

export interface SafeBuildSpotOptions {
    originX: number;
    originY: number;
    minRadius: number;
    maxRadius: number;
    cols: number;
    rows: number;
    tileSize?: number;
    tileGrid?: readonly (readonly TileType[])[];
    globalCostField?: Uint8Array;
    existingStructures: readonly BuildSpotPoint[];
    minClearance?: number;
    /** Optional directional bias vector (need not be normalized). */
    preferDirection?: { dx: number; dy: number };
    /** When true, avoids sealing narrow chokepoints by checking 8-neighbor connectivity. */
    isWall?: boolean;
    /** Deterministic PRNG returning [0, 1). */
    rnd: () => number;
    attempts?: number;
}

const DEFAULT_TILE_SIZE = 20;
const EDGE_MARGIN_TILES = 4;

/**
 * Checks whether a single map tile is walkable ground (not Water, Rock, or an obstacle).
 */
export function isTileBuildable(
    col: number,
    row: number,
    cols: number,
    rows: number,
    tileGrid?: readonly (readonly TileType[])[],
    globalCostField?: Uint8Array
): boolean {
    if (col < EDGE_MARGIN_TILES || col >= cols - EDGE_MARGIN_TILES) return false;
    if (row < EDGE_MARGIN_TILES || row >= rows - EDGE_MARGIN_TILES) return false;

    if (tileGrid && tileGrid.length > 0) {
        const colArr = tileGrid[col];
        if (!colArr) return false;
        const tile = colArr[row];
        if (tile === undefined || tile === TileType.Water || tile === TileType.Rock) {
            return false;
        }
    }

    if (globalCostField && globalCostField.length >= rows * cols) {
        if (globalCostField[row * cols + col] >= IMPASSABLE_COST) {
            return false;
        }
    }

    return true;
}

/**
 * Returns true if blocking (col, row) would split its walkable 8-neighborhood into
 * multiple disconnected components (i.e. sealing a narrow chokepoint or corridor).
 */
export function wouldSealChokepoint(
    col: number,
    row: number,
    cols: number,
    rows: number,
    tileGrid?: readonly (readonly TileType[])[],
    globalCostField?: Uint8Array
): boolean {
    // Ring of 8 neighbors in clockwise order around (col, row)
    const offsets: readonly [number, number][] = [
        [0, -1], [1, -1], [1, 0], [1, 1],
        [0, 1], [-1, 1], [-1, 0], [-1, -1],
    ];
    let transitions = 0;
    let walkableCount = 0;

    const ringWalkable = offsets.map(([dc, dr]) => {
        const w = isTileBuildable(col + dc, row + dr, cols, rows, tileGrid, globalCostField);
        if (w) walkableCount++;
        return w;
    });

    if (walkableCount <= 1) return true;

    for (let i = 0; i < 8; i++) {
        if (ringWalkable[i] && !ringWalkable[(i + 1) & 7]) {
            transitions++;
        }
    }
    // More than 1 walkable arc around the tile means blocking it pinches a corridor
    return transitions > 1;
}

/**
 * Finds a terrain-validated, clearance-checked build spot around (originX, originY).
 * Returns null if no valid placement exists within the search budget so the AI does
 * not waste resources placing structures on water, rock, existing buildings, or chokes.
 */
export function findSafeBuildSpot(opts: SafeBuildSpotOptions): BuildSpotPoint | null {
    const tileSize = opts.tileSize ?? DEFAULT_TILE_SIZE;
    const minClearance = opts.minClearance ?? 68;
    const minClearanceSq = minClearance * minClearance;
    const attempts = opts.attempts ?? 20;
    const footprintRadius = opts.isWall ? 0 : 1; // 3x3 walkable tiles for buildings, 1x1 for walls

    const hasDir = opts.preferDirection && (opts.preferDirection.dx !== 0 || opts.preferDirection.dy !== 0);
    const baseAngle = hasDir
        ? Math.atan2(opts.preferDirection!.dy, opts.preferDirection!.dx)
        : 0;

    const mapW = opts.cols * tileSize;
    const mapH = opts.rows * tileSize;
    const margin = EDGE_MARGIN_TILES * tileSize;

    for (let attempt = 0; attempt < attempts; attempt++) {
        const angle = hasDir && attempt < attempts * 0.65
            ? baseAngle + (opts.rnd() - 0.5) * Math.PI * 0.9
            : opts.rnd() * Math.PI * 2;
        const radius = opts.minRadius + opts.rnd() * Math.max(0, opts.maxRadius - opts.minRadius);

        const rawX = opts.originX + Math.cos(angle) * radius;
        const rawY = opts.originY + Math.sin(angle) * radius;
        const x = Math.max(margin, Math.min(mapW - margin, rawX));
        const y = Math.max(margin, Math.min(mapH - margin, rawY));

        const col = Math.floor(x / tileSize);
        const row = Math.floor(y / tileSize);

        // Validate terrain & obstacle footprint
        let terrainOk = true;
        for (let dc = -footprintRadius; dc <= footprintRadius && terrainOk; dc++) {
            for (let dr = -footprintRadius; dr <= footprintRadius; dr++) {
                if (!isTileBuildable(col + dc, row + dr, opts.cols, opts.rows, opts.tileGrid, opts.globalCostField)) {
                    terrainOk = false;
                    break;
                }
            }
        }
        if (!terrainOk) continue;

        if (opts.isWall && wouldSealChokepoint(col, row, opts.cols, opts.rows, opts.tileGrid, opts.globalCostField)) {
            continue;
        }

        // Validate clearance against existing structures & resource nodes
        let clear = true;
        for (let i = 0; i < opts.existingStructures.length; i++) {
            const s = opts.existingStructures[i];
            const dx = x - s.x;
            const dy = y - s.y;
            if (dx * dx + dy * dy < minClearanceSq) {
                clear = false;
                break;
            }
        }
        if (!clear) continue;

        return { x, y };
    }

    return null;
}
