/** Default world-space spatial hash cell size (px). Balances cell count vs per-cell bucket occupancy for RTS combat ranges (25–300px). */
export const DEFAULT_SPATIAL_CELL_SIZE = 80;

/** Bitmask flags stored per entity and OR-aggregated per spatial cell for O(1) bucket skipping. */
export const SPATIAL_FLAG_NONE = 0;
export const SPATIAL_FLAG_COMBAT = 1 << 0;
export const SPATIAL_FLAG_PROJECTILE = 1 << 1;
export const SPATIAL_FLAG_FLYING = 1 << 2;
export const SPATIAL_FLAG_STRUCTURE = 1 << 3;
export const SPATIAL_FLAG_CORPSE = 1 << 4;
export const SPATIAL_FLAG_HERO = 1 << 5;

/** Faction bitmask helpers (bits 0..3 for factions 0..3, bit 4 for any other faction). */
export const ALL_FACTION_BITS = 0b11111;

export function factionToBit(faction: number): number {
    return (faction >= 0 && faction <= 3) ? (1 << faction) : (1 << 4);
}

/** Creates a SpatialHashGrid sized to cover `worldWidth x worldHeight` with `cellSize` buckets. */
export function createSpatialHashGridForWorld(
    worldWidth: number,
    worldHeight: number,
    cellSize: number = DEFAULT_SPATIAL_CELL_SIZE,
    maxEntities: number = 10000
): SpatialHashGrid {
    const safeCell = Math.max(1, cellSize);
    const cols = Math.max(1, Math.ceil(worldWidth / safeCell));
    const rows = Math.max(1, Math.ceil(worldHeight / safeCell));
    return new SpatialHashGrid(cols, rows, safeCell, maxEntities);
}

export class SpatialHashGrid {
    public head: Int32Array;
    public next: Int32Array;
    public cols: number;
    public rows: number;
    public cellSize: number;
    public readonly invCellSize: number;
    public maxEntities: number;

    /** Co-located per-entity spatial snapshot populated on insert for cache-friendly distance & filter checks. */
    public readonly posX: Float32Array;
    public readonly posY: Float32Array;
    public readonly entityFlags: Uint8Array;
    public readonly entityFaction: Int8Array;

    /** Per-cell aggregate masks enabling O(1) cell skipping when no matching entity exists in a bucket. */
    public readonly cellFlags: Uint8Array;
    public readonly cellFactionMask: Uint8Array;
    public readonly cellCombatFactionMask: Uint8Array;

    /** Tracks only occupied cells so clear() is O(touchedCells) instead of scanning every empty cell. */
    private readonly touchedCells: Int32Array;
    private touchedCount = 0;

    /** True when entities were inserted with typed spatial metadata (flags & faction) this tick. */
    public hasTypedMetadata = false;

    constructor(cols: number, rows: number, cellSize: number, maxEntities: number) {
        this.cols = cols;
        this.rows = rows;
        this.cellSize = cellSize;
        this.invCellSize = 1 / cellSize;
        this.maxEntities = maxEntities;

        const cellCount = cols * rows;
        this.head = new Int32Array(cellCount).fill(-1);
        this.next = new Int32Array(maxEntities);
        this.posX = new Float32Array(maxEntities);
        this.posY = new Float32Array(maxEntities);
        this.entityFlags = new Uint8Array(maxEntities);
        this.entityFaction = new Int8Array(maxEntities).fill(-1);
        this.cellFlags = new Uint8Array(cellCount);
        this.cellFactionMask = new Uint8Array(cellCount);
        this.cellCombatFactionMask = new Uint8Array(cellCount);
        this.touchedCells = new Int32Array(cellCount);
        this.touchedCount = 0;
    }

    clear() {
        const head = this.head;
        const cellFlags = this.cellFlags;
        const cellFactionMask = this.cellFactionMask;
        const cellCombatFactionMask = this.cellCombatFactionMask;
        const touched = this.touchedCells;
        const count = this.touchedCount;
        for (let i = 0; i < count; i++) {
            const idx = touched[i];
            head[idx] = -1;
            cellFlags[idx] = 0;
            cellFactionMask[idx] = 0;
            cellCombatFactionMask[idx] = 0;
        }
        this.touchedCount = 0;
        this.hasTypedMetadata = false;
    }

    /**
     * Inserts an entity into its spatial hash bucket.
     * Passing `flags` and `faction` enables O(1) cell-level flag & faction bitmask pruning in combat queries.
     */
    insert(entityId: number, x: number, y: number, flags?: number, faction?: number) {
        const col = Math.floor(x * this.invCellSize);
        const row = Math.floor(y * this.invCellSize);

        if (col >= 0 && col < this.cols && row >= 0 && row < this.rows) {
            const index = row * this.cols + col;
            const prevHead = this.head[index];
            if (prevHead === -1) {
                this.touchedCells[this.touchedCount++] = index;
            }
            this.next[entityId] = prevHead;
            this.head[index] = entityId;

            this.posX[entityId] = x;
            this.posY[entityId] = y;

            if (flags !== undefined) {
                this.hasTypedMetadata = true;
                this.entityFlags[entityId] = flags;
                const fac = faction !== undefined ? faction : -1;
                this.entityFaction[entityId] = fac;
                this.cellFlags[index] |= flags;
                const fBit = factionToBit(fac);
                this.cellFactionMask[index] |= fBit;
                if ((flags & SPATIAL_FLAG_COMBAT) !== 0) {
                    this.cellCombatFactionMask[index] |= fBit;
                }
            } else {
                this.entityFlags[entityId] = 0;
                this.entityFaction[entityId] = -1;
            }
        }
    }

    /**
     * Clears the combat flag for an entity killed mid-tick so subsequent combat queries
     * in the same tick immediately skip it without rebuilding the grid.
     */
    markCombatInactive(entityId: number) {
        if (entityId >= 0 && entityId < this.maxEntities) {
            this.entityFlags[entityId] &= ~SPATIAL_FLAG_COMBAT;
        }
    }

    /**
     * Zero-allocation broad-phase AABB spatial lookup: writes all entity IDs in cells overlapping
     * `[x - radius, x + radius] x [y - radius, y + radius]` into `out` and returns the count.
     */
    queryInto(x: number, y: number, radius: number, out: Int32Array): number {
        const invCell = this.invCellSize;
        const minCol = Math.max(0, Math.floor((x - radius) * invCell));
        const maxCol = Math.min(this.cols - 1, Math.floor((x + radius) * invCell));
        const minRow = Math.max(0, Math.floor((y - radius) * invCell));
        const maxRow = Math.min(this.rows - 1, Math.floor((y + radius) * invCell));

        const head = this.head;
        const next = this.next;
        const cols = this.cols;
        const maxOut = out.length;
        let count = 0;

        for (let r = minRow; r <= maxRow; r++) {
            const rowOffset = r * cols;
            for (let c = minCol; c <= maxCol; c++) {
                let id = head[rowOffset + c];
                while (id !== -1) {
                    if (count < maxOut) {
                        out[count++] = id;
                    }
                    id = next[id];
                }
            }
        }
        return count;
    }

    /**
     * Zero-allocation exact circular radius query with O(1) cell-level flag & faction bitmask pruning.
     * - `requiredFlags`: entity must have all bits in `requiredFlags` (e.g. `SPATIAL_FLAG_COMBAT`).
     * - `factionMask`: when non-zero (and `requiredFlags` includes `SPATIAL_FLAG_COMBAT`), skips cells
     *   and entities whose faction bit is not present in `factionMask`.
     * - `outDistSq`: optional parallel Float32Array to record exact squared distance for each returned ID.
     */
    queryCircleInto(
        x: number,
        y: number,
        radius: number,
        out: Int32Array,
        requiredFlags: number = 0,
        factionMask: number = 0,
        outDistSq?: Float32Array
    ): number {
        const invCell = this.invCellSize;
        const minCol = Math.max(0, Math.floor((x - radius) * invCell));
        const maxCol = Math.min(this.cols - 1, Math.floor((x + radius) * invCell));
        const minRow = Math.max(0, Math.floor((y - radius) * invCell));
        const maxRow = Math.min(this.rows - 1, Math.floor((y + radius) * invCell));

        const head = this.head;
        const next = this.next;
        const posX = this.posX;
        const posY = this.posY;
        const cols = this.cols;
        const maxOut = out.length;
        const radiusSq = radius * radius;
        const useMeta = this.hasTypedMetadata && (requiredFlags !== 0 || factionMask !== 0);
        const checkCombatFaction = useMeta && factionMask !== 0 && (requiredFlags & SPATIAL_FLAG_COMBAT) !== 0;
        const checkAnyFaction = useMeta && factionMask !== 0 && !checkCombatFaction;

        const cellFlags = this.cellFlags;
        const cellFactionMask = this.cellFactionMask;
        const cellCombatFactionMask = this.cellCombatFactionMask;
        const entityFlags = this.entityFlags;
        const entityFaction = this.entityFaction;

        let count = 0;

        for (let r = minRow; r <= maxRow; r++) {
            const rowOffset = r * cols;
            for (let c = minCol; c <= maxCol; c++) {
                const cellIdx = rowOffset + c;
                let id = head[cellIdx];
                if (id === -1) continue;

                if (useMeta) {
                    if (requiredFlags !== 0 && (cellFlags[cellIdx] & requiredFlags) !== requiredFlags) continue;
                    if (checkCombatFaction && (cellCombatFactionMask[cellIdx] & factionMask) === 0) continue;
                    if (checkAnyFaction && (cellFactionMask[cellIdx] & factionMask) === 0) continue;
                }

                while (id !== -1) {
                    if (useMeta) {
                        if (requiredFlags !== 0 && (entityFlags[id] & requiredFlags) !== requiredFlags) {
                            id = next[id];
                            continue;
                        }
                        if (factionMask !== 0) {
                            const f = entityFaction[id];
                            const fBit = (f >= 0 && f <= 3) ? (1 << f) : (1 << 4);
                            if ((factionMask & fBit) === 0) {
                                id = next[id];
                                continue;
                            }
                        }
                    }

                    const dx = x - posX[id];
                    const dy = y - posY[id];
                    const distSq = dx * dx + dy * dy;
                    if (distSq <= radiusSq) {
                        if (count < maxOut) {
                            out[count] = id;
                            if (outDistSq) outDistSq[count] = distSq;
                            count++;
                        }
                    }
                    id = next[id];
                }
            }
        }
        return count;
    }

    /**
     * Zero-buffer-copy exact circular collision check returning the first matching entity ID or -1.
     * Used for projectile impact detection, proximity mines, and gate/trigger checks.
     */
    findFirstInRadius(
        x: number,
        y: number,
        radius: number,
        excludeId: number = -1,
        requiredFlags: number = 0,
        factionMask: number = 0,
        strictLessThan: boolean = false
    ): number {
        const invCell = this.invCellSize;
        const minCol = Math.max(0, Math.floor((x - radius) * invCell));
        const maxCol = Math.min(this.cols - 1, Math.floor((x + radius) * invCell));
        const minRow = Math.max(0, Math.floor((y - radius) * invCell));
        const maxRow = Math.min(this.rows - 1, Math.floor((y + radius) * invCell));

        const head = this.head;
        const next = this.next;
        const posX = this.posX;
        const posY = this.posY;
        const cols = this.cols;
        const radiusSq = radius * radius;
        const useMeta = this.hasTypedMetadata && (requiredFlags !== 0 || factionMask !== 0);
        const checkCombatFaction = useMeta && factionMask !== 0 && (requiredFlags & SPATIAL_FLAG_COMBAT) !== 0;
        const checkAnyFaction = useMeta && factionMask !== 0 && !checkCombatFaction;

        const cellFlags = this.cellFlags;
        const cellFactionMask = this.cellFactionMask;
        const cellCombatFactionMask = this.cellCombatFactionMask;
        const entityFlags = this.entityFlags;
        const entityFaction = this.entityFaction;

        for (let r = minRow; r <= maxRow; r++) {
            const rowOffset = r * cols;
            for (let c = minCol; c <= maxCol; c++) {
                const cellIdx = rowOffset + c;
                let id = head[cellIdx];
                if (id === -1) continue;

                if (useMeta) {
                    if (requiredFlags !== 0 && (cellFlags[cellIdx] & requiredFlags) !== requiredFlags) continue;
                    if (checkCombatFaction && (cellCombatFactionMask[cellIdx] & factionMask) === 0) continue;
                    if (checkAnyFaction && (cellFactionMask[cellIdx] & factionMask) === 0) continue;
                }

                while (id !== -1) {
                    if (id !== excludeId) {
                        if (useMeta) {
                            if (requiredFlags !== 0 && (entityFlags[id] & requiredFlags) !== requiredFlags) {
                                id = next[id];
                                continue;
                            }
                            if (factionMask !== 0) {
                                const f = entityFaction[id];
                                const fBit = (f >= 0 && f <= 3) ? (1 << f) : (1 << 4);
                                if ((factionMask & fBit) === 0) {
                                    id = next[id];
                                    continue;
                                }
                            }
                        }
                        const dx = x - posX[id];
                        const dy = y - posY[id];
                        const distSq = dx * dx + dy * dy;
                        if (strictLessThan ? distSq < radiusSq : distSq <= radiusSq) {
                            return id;
                        }
                    }
                    id = next[id];
                }
            }
        }
        return -1;
    }

    query(x: number, y: number, radius: number): number[] {
        const results: number[] = [];
        const invCell = this.invCellSize;
        const minCol = Math.max(0, Math.floor((x - radius) * invCell));
        const maxCol = Math.min(this.cols - 1, Math.floor((x + radius) * invCell));
        const minRow = Math.max(0, Math.floor((y - radius) * invCell));
        const maxRow = Math.min(this.rows - 1, Math.floor((y + radius) * invCell));

        const head = this.head;
        const next = this.next;
        const cols = this.cols;

        for (let r = minRow; r <= maxRow; r++) {
            const rowOffset = r * cols;
            for (let c = minCol; c <= maxCol; c++) {
                let id = head[rowOffset + c];
                while (id !== -1) {
                    results.push(id);
                    id = next[id];
                }
            }
        }
        return results;
    }
}
