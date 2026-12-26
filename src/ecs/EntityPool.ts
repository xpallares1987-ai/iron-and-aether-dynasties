import { ActiveEntities, MAX_ENTITIES } from './Components';
import type { SpatialHashGrid } from './SpatialHashGrid';

/**
 * Re-entrant stack-based pool of pre-allocated Int32Array buffers.
 * Callers acquire a buffer, write into it, read up to `count`, and release it in LIFO order
 * (typically via try/finally). Zero heap allocations occur during steady-state ticks, even
 * under deeply nested or recursive combat/death triggers.
 */
export class Int32ScratchPool {
    private readonly buffers: Int32Array[] = [];
    private depth = 0;
    private readonly capacity: number;

    constructor(initialDepth: number = 8, capacity: number = MAX_ENTITIES) {
        this.capacity = capacity;
        for (let i = 0; i < initialDepth; i++) {
            this.buffers.push(new Int32Array(capacity));
        }
    }

    /** Borrows the next scratch buffer on the stack. Must be paired with `release()`. */
    acquire(): Int32Array {
        const idx = this.depth++;
        if (idx >= this.buffers.length) {
            this.buffers.push(new Int32Array(this.capacity));
        }
        return this.buffers[idx];
    }

    /** Returns the most recently acquired scratch buffer to the pool. */
    release(): void {
        if (this.depth > 0) {
            this.depth--;
        }
    }

    /** Current nesting depth (0 when all borrowed buffers have been released). */
    get activeDepth(): number {
        return this.depth;
    }

    /** Total pre-allocated buffers currently held by the pool. */
    get poolSize(): number {
        return this.buffers.length;
    }
}

/** Shared re-entrant scratch pool for active-entity snapshots and temporary ID lists. */
export const entityScratchPool = new Int32ScratchPool(8, MAX_ENTITIES);

/** Shared re-entrant scratch pool for SpatialHashGrid radius queries. */
export const spatialQueryPool = new Int32ScratchPool(12, MAX_ENTITIES);

/** Borrows a pre-allocated Int32Array(MAX_ENTITIES) for active entity snapshots or temporary ID lists. */
export function acquireEntityBuffer(): Int32Array {
    return entityScratchPool.acquire();
}

/** Releases the most recently borrowed entity scratch buffer. */
export function releaseEntityBuffer(): void {
    entityScratchPool.release();
}

/** Borrows a pre-allocated Int32Array(MAX_ENTITIES) for spatial hash grid queries. */
export function acquireQueryBuffer(): Int32Array {
    return spatialQueryPool.acquire();
}

/** Releases the most recently borrowed spatial query buffer. */
export function releaseQueryBuffer(): void {
    spatialQueryPool.release();
}

/**
 * Copies the current dense active entity IDs into `out` without allocating a subarray or slice.
 * Returns the number of IDs written. Safe to iterate even if the loop body spawns or destroys entities.
 */
export function snapshotActiveEntitiesInto(out: Int32Array): number {
    const count = ActiveEntities.count;
    const dense = ActiveEntities.dense;
    const limit = count < out.length ? count : out.length;
    for (let k = 0; k < limit; k++) {
        out[k] = dense[k];
    }
    return limit;
}

/**
 * Executes a zero-allocation spatial query into `out`, returning the number of candidate entity IDs written.
 * Falls back gracefully to `grid.query()` when running against minimal mock grids in unit tests.
 */
export function queryGridInto(
    grid: SpatialHashGrid | { query(x: number, y: number, r: number): number[]; queryInto?: (x: number, y: number, r: number, out: Int32Array) => number },
    x: number,
    y: number,
    radius: number,
    out: Int32Array
): number {
    if (typeof grid.queryInto === 'function') {
        return grid.queryInto(x, y, radius, out);
    }
    const fallback = grid.query(x, y, radius);
    const limit = fallback.length < out.length ? fallback.length : out.length;
    for (let i = 0; i < limit; i++) {
        out[i] = fallback[i];
    }
    return limit;
}
