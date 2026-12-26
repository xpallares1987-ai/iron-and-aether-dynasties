import * as Components from './Components';
import { MAX_ENTITIES } from './Components';

type EntityColumn =
    | Uint8Array | Int8Array | Uint16Array | Int16Array
    | Uint32Array | Int32Array | Float32Array | Float64Array;

interface ColumnDefault {
    column: EntityColumn;
    value: number;
}

function isEntityColumn(v: unknown): v is EntityColumn {
    return ArrayBuffer.isView(v) && !(v instanceof DataView) && (v as EntityColumn).length === MAX_ENTITIES;
}

// Excluded: the ECS bookkeeping itself (Masks, ActiveEntities), which ECS manages directly.
const EXCLUDED: ReadonlySet<unknown> = new Set<unknown>([Components.Masks, Components.ActiveEntities]);

/**
 * Every per-entity typed-array column exported by Components.ts, with the value it held
 * when the module loaded (0, -1, 100, ...). Captured before any entity exists, so the
 * first slot is the column's default. A recycled entity ID is reset to these values so it
 * never inherits state from the entity that used the ID before (audit C11).
 */
export const ENTITY_COLUMNS: readonly ColumnDefault[] = (() => {
    const out: ColumnDefault[] = [];
    const seen = new Set<EntityColumn>();
    const add = (col: EntityColumn) => {
        if (seen.has(col)) return;
        seen.add(col);
        out.push({ column: col, value: col[0] });
    };
    for (const exported of Object.values(Components)) {
        if (EXCLUDED.has(exported)) continue;
        if (isEntityColumn(exported)) { add(exported); continue; }
        if (exported && typeof exported === 'object' && !Array.isArray(exported) && !(exported instanceof Map)) {
            for (const field of Object.values(exported as Record<string, unknown>)) {
                if (isEntityColumn(field)) add(field);
            }
        }
    }
    return out;
})();

const ZERO_COLUMNS: EntityColumn[] = [];
const NON_ZERO_COLUMNS: EntityColumn[] = [];
const NON_ZERO_VALUES_LIST: number[] = [];

for (let c = 0; c < ENTITY_COLUMNS.length; c++) {
    const entry = ENTITY_COLUMNS[c];
    if (entry.value === 0) {
        ZERO_COLUMNS.push(entry.column);
    } else {
        NON_ZERO_COLUMNS.push(entry.column);
        NON_ZERO_VALUES_LIST.push(entry.value);
    }
}
const NON_ZERO_VALUES = new Float64Array(NON_ZERO_VALUES_LIST);

/** Restores every per-entity column of `id` to its default value. */
export function resetEntityColumns(id: number): void {
    const zeroLen = ZERO_COLUMNS.length;
    for (let c = 0; c < zeroLen; c++) {
        ZERO_COLUMNS[c][id] = 0;
    }
    const nzLen = NON_ZERO_COLUMNS.length;
    for (let c = 0; c < nzLen; c++) {
        NON_ZERO_COLUMNS[c][id] = NON_ZERO_VALUES[c];
    }
    Components.TransitTubeGarrison[id].length = 0;
    Components.Garrison.delete(id);
}
