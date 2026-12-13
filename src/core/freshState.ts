/**
 * Copies every non-function own field of `fresh` onto `target`, so a long-lived manager
 * returns to the state its constructor gives it without changing identity: everything
 * that holds a reference to it (Game, CombatManager, UI) keeps working.
 *
 * `keep` names fields that hold render or DOM handles the target must keep (a Pixi
 * sprite still on stage, for instance): the next setup call cleans those up itself.
 *
 * `fresh` must be a newly constructed instance of the same class. Function-valued
 * fields are skipped on purpose: an arrow-function property of `fresh` closes over
 * `fresh`, and copying it would route calls to the throwaway instance.
 */
export function restoreFreshState<T extends object>(target: T, fresh: T, keep: readonly string[] = []): T {
    for (const key of Object.keys(fresh) as (keyof T)[]) {
        if (keep.includes(key as string)) continue;
        const value = fresh[key];
        if (typeof value === 'function') continue;
        target[key] = value;
    }
    return target;
}
