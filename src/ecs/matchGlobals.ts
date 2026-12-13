import * as Components from './Components';
import { MAX_ENTITIES } from './Components';

/**
 * Match-wide state that Components.ts exports next to the per-entity columns: per-faction
 * arrays (commander energy, dynastic age, power grid...), singletons (celestial cycle,
 * tower-defense score, diplomacy) and active effect lists (craters, smoke, wards...).
 *
 * Nothing reset these between matches, so a restart inherited the previous match's
 * cooldowns, timers and effects (audit C7). The load-time values are snapshotted here
 * and restored in place, because other modules import these objects by reference.
 */

// Constant tables, and the ECS bookkeeping that ECS.reset() owns.
const NOT_MATCH_STATE: ReadonlySet<unknown> = new Set<unknown>([
    Components.ComponentMask,
    Components.AutoCastAbility,
    Components.ActiveEntities,
    Components.Masks,
    Components.TransitTubeGarrison, // per-entity lists: cleared below
]);

const isEntityColumn = (v: unknown): boolean =>
    ArrayBuffer.isView(v) && (v as unknown as ArrayLike<number>).length === MAX_ENTITIES;

type Snapshot = { target: object; value: unknown };

/** Deep copy of `v`, leaving out per-entity columns (componentColumns.ts owns those). */
function snapshotOf(v: unknown): unknown {
    if (ArrayBuffer.isView(v)) return isEntityColumn(v) ? undefined : (v as unknown as { slice(): unknown }).slice();
    if (v instanceof Map || v instanceof Set || Array.isArray(v)) return structuredClone(v);
    if (v && typeof v === 'object') {
        const out: Record<string, unknown> = {};
        for (const [k, f] of Object.entries(v)) {
            if (isEntityColumn(f)) continue;
            out[k] = snapshotOf(f);
        }
        return out;
    }
    return v;
}

/** Writes `snap` back into `target` in place (same object identities). */
function restoreInto(target: any, snap: any): void {
    if (ArrayBuffer.isView(target)) { (target as any).set(snap); return; }
    if (Array.isArray(target)) {
        target.length = 0;
        for (const item of snap) target.push(structuredClone(item));
        return;
    }
    if (target instanceof Map) {
        target.clear();
        for (const [k, v] of snap as Map<unknown, unknown>) target.set(k, structuredClone(v));
        return;
    }
    if (target instanceof Set) {
        target.clear();
        for (const v of snap as Set<unknown>) target.add(structuredClone(v));
        return;
    }
    for (const [k, v] of Object.entries(snap)) {
        const cur = target[k];
        if (cur && typeof cur === 'object' && v && typeof v === 'object') restoreInto(cur, v);
        else target[k] = v && typeof v === 'object' ? structuredClone(v) : v;
    }
}

/** Names of the exports treated as match state (exposed for tests). */
export const MATCH_GLOBAL_NAMES: readonly string[] = [];

const SNAPSHOTS: readonly Snapshot[] = (() => {
    const out: Snapshot[] = [];
    for (const [name, exported] of Object.entries(Components)) {
        if (!exported || typeof exported !== 'object') continue;
        if (NOT_MATCH_STATE.has(exported) || isEntityColumn(exported)) continue;
        const value = snapshotOf(exported);
        if (value && typeof value === 'object' && !ArrayBuffer.isView(value) && !Array.isArray(value)
            && !(value instanceof Map) && !(value instanceof Set) && Object.keys(value).length === 0) {
            continue; // only per-entity columns: nothing match-wide to restore
        }
        out.push({ target: exported, value });
        (MATCH_GLOBAL_NAMES as string[]).push(name);
    }
    return out;
})();

/** Restores all match-wide state of Components.ts to its load-time values. */
export function resetMatchGlobals(): void {
    for (const s of SNAPSHOTS) restoreInto(s.target, s.value);
    for (const list of Components.TransitTubeGarrison) list.length = 0;
}
