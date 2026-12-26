import { EditorTileType, type CustomMapData } from '../config/CustomScenarioTypes';

export interface MapPathabilityResult {
    /** True when bases are in bounds on walkable terrain and a ground route connects them. */
    valid: boolean;
    /** True when a 4-connected walkable ground path exists from playerBase to enemyBase. */
    reachable: boolean;
    /** Shortest ground path length in tiles, or -1 if unreachable. */
    shortestPathTiles: number;
    /** Actionable validation warnings (empty when valid and well-formed). */
    warnings: string[];
}

const TILE_SIZE = 20;
const VALID_TILE_MIN = 0;
const VALID_TILE_MAX = 6;

function isWalkableEditorTile(tile: number | undefined): boolean {
    return tile !== undefined && tile !== EditorTileType.Water && tile !== EditorTileType.Rock;
}

/**
 * Validates custom map structure and runs a typed-array BFS between playerBase and enemyBase
 * to verify ground connectivity (detecting maps sealed off by water/cliffs or bases placed on
 * impassable terrain).
 */
export function validateMapPathability(map: Pick<CustomMapData, 'cols' | 'rows' | 'tileGrid' | 'playerBase' | 'enemyBase' | 'resourceNodes'>): MapPathabilityResult {
    const warnings: string[] = [];
    const { cols, rows, tileGrid, playerBase, enemyBase } = map;

    if (!Number.isInteger(cols) || !Number.isInteger(rows) || cols < 8 || rows < 8) {
        return {
            valid: false,
            reachable: false,
            shortestPathTiles: -1,
            warnings: ['Map dimensions must be integers of at least 8x8 tiles.'],
        };
    }

    if (!Array.isArray(tileGrid) || tileGrid.length !== cols) {
        return {
            valid: false,
            reachable: false,
            shortestPathTiles: -1,
            warnings: ['Tile grid does not match map column count.'],
        };
    }

    const startCol = Math.floor((playerBase?.x ?? -1) / TILE_SIZE);
    const startRow = Math.floor((playerBase?.y ?? -1) / TILE_SIZE);
    const endCol = Math.floor((enemyBase?.x ?? -1) / TILE_SIZE);
    const endRow = Math.floor((enemyBase?.y ?? -1) / TILE_SIZE);

    const inBounds = (c: number, r: number) => c >= 0 && c < cols && r >= 0 && r < rows;

    if (!inBounds(startCol, startRow)) {
        warnings.push('Player Base is outside map boundaries.');
    } else if (!isWalkableEditorTile(tileGrid[startCol]?.[startRow])) {
        warnings.push('Player Base sits on impassable terrain (Water or Rock).');
    }

    if (!inBounds(endCol, endRow)) {
        warnings.push('Enemy Base is outside map boundaries.');
    } else if (!isWalkableEditorTile(tileGrid[endCol]?.[endRow])) {
        warnings.push('Enemy Base sits on impassable terrain (Water or Rock).');
    }

    if (!map.resourceNodes || map.resourceNodes.length === 0) {
        warnings.push('Map has no Gold Mines placed.');
    }

    if (
        !inBounds(startCol, startRow) ||
        !inBounds(endCol, endRow) ||
        !isWalkableEditorTile(tileGrid[startCol]?.[startRow]) ||
        !isWalkableEditorTile(tileGrid[endCol]?.[endRow])
    ) {
        return { valid: false, reachable: false, shortestPathTiles: -1, warnings };
    }

    if (startCol === endCol && startRow === endRow) {
        warnings.push('Player Base and Enemy Base overlap on the same tile.');
        return { valid: false, reachable: true, shortestPathTiles: 0, warnings };
    }

    // Typed-array BFS over cols x rows
    const total = cols * rows;
    const visited = new Uint8Array(total);
    const dist = new Int32Array(total);
    const queue = new Int32Array(total);

    const startIdx = startRow * cols + startCol;
    const endIdx = endRow * cols + endCol;
    visited[startIdx] = 1;
    dist[startIdx] = 0;

    let head = 0;
    let tail = 0;
    queue[tail++] = startIdx;

    while (head < tail) {
        const curr = queue[head++];
        if (curr === endIdx) {
            return {
                valid: warnings.length === 0,
                reachable: true,
                shortestPathTiles: dist[curr],
                warnings,
            };
        }

        const c = curr % cols;
        const r = (curr - c) / cols;
        const nextDist = dist[curr] + 1;

        // 4-connected neighbors
        if (c + 1 < cols) {
            const ni = curr + 1;
            if (!visited[ni] && isWalkableEditorTile(tileGrid[c + 1]?.[r])) {
                visited[ni] = 1;
                dist[ni] = nextDist;
                queue[tail++] = ni;
            }
        }
        if (c - 1 >= 0) {
            const ni = curr - 1;
            if (!visited[ni] && isWalkableEditorTile(tileGrid[c - 1]?.[r])) {
                visited[ni] = 1;
                dist[ni] = nextDist;
                queue[tail++] = ni;
            }
        }
        if (r + 1 < rows) {
            const ni = curr + cols;
            if (!visited[ni] && isWalkableEditorTile(tileGrid[c]?.[r + 1])) {
                visited[ni] = 1;
                dist[ni] = nextDist;
                queue[tail++] = ni;
            }
        }
        if (r - 1 >= 0) {
            const ni = curr - cols;
            if (!visited[ni] && isWalkableEditorTile(tileGrid[c]?.[r - 1])) {
                visited[ni] = 1;
                dist[ni] = nextDist;
                queue[tail++] = ni;
            }
        }
    }

    warnings.push('No walkable ground path connects Player Base and Enemy Base (naval/air transport only).');
    return { valid: false, reachable: false, shortestPathTiles: -1, warnings };
}

/**
 * Validates raw JSON data imported as a CustomMapData file before saving it to localStorage.
 * Throws a descriptive Error if dimensions, tile IDs, or spawn coordinates are malformed.
 */
export function validateImportedMapData(raw: unknown): CustomMapData {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        throw new Error('Invalid RTS map format: expected a JSON object.');
    }
    const data = raw as Record<string, unknown>;
    const cols = data.cols;
    const rows = data.rows;
    const tileGrid = data.tileGrid;

    if (typeof cols !== 'number' || !Number.isInteger(cols) || cols < 8 || cols > 512) {
        throw new Error('Invalid RTS map format: cols must be an integer between 8 and 512.');
    }
    if (typeof rows !== 'number' || !Number.isInteger(rows) || rows < 8 || rows > 512) {
        throw new Error('Invalid RTS map format: rows must be an integer between 8 and 512.');
    }
    if (!Array.isArray(tileGrid) || tileGrid.length !== cols) {
        throw new Error('Invalid RTS map format: tileGrid column count does not match cols.');
    }
    for (let x = 0; x < cols; x++) {
        const col = tileGrid[x];
        if (!Array.isArray(col) || col.length !== rows) {
            throw new Error(`Invalid RTS map format: tileGrid column ${x} length does not match rows.`);
        }
        for (let y = 0; y < rows; y++) {
            const t = col[y];
            if (typeof t !== 'number' || !Number.isInteger(t) || t < VALID_TILE_MIN || t > VALID_TILE_MAX) {
                throw new Error(`Invalid RTS map format: unknown tile ID at (${x}, ${y}).`);
            }
        }
    }

    const isValidPoint = (p: unknown): p is { x: number; y: number } =>
        !!p && typeof p === 'object' &&
        typeof (p as Record<string, unknown>).x === 'number' && Number.isFinite((p as Record<string, unknown>).x) &&
        typeof (p as Record<string, unknown>).y === 'number' && Number.isFinite((p as Record<string, unknown>).y);

    if (data.playerBase !== undefined && !isValidPoint(data.playerBase)) {
        throw new Error('Invalid RTS map format: playerBase must have finite x and y coordinates.');
    }
    if (data.enemyBase !== undefined && !isValidPoint(data.enemyBase)) {
        throw new Error('Invalid RTS map format: enemyBase must have finite x and y coordinates.');
    }
    for (const key of ['resourceNodes', 'treeNodes', 'stoneNodes'] as const) {
        const arr = data[key];
        if (arr !== undefined) {
            if (!Array.isArray(arr) || arr.length > 4096 || !arr.every(isValidPoint)) {
                throw new Error(`Invalid RTS map format: ${key} contains invalid coordinates or exceeds 4096 items.`);
            }
        }
    }

    return data as unknown as CustomMapData;
}
