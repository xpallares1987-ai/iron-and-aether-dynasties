import { MaterializeTimer, MaterializeTotal, ActiveEntities, MAX_ENTITIES } from '../ecs/Components';

/**
 * Units that enter the battlefield outside the production queue (spell summons, hired
 * heroes and mercenaries, tamed pets, AI reinforcements, ...) do not act at once: they
 * "materialize" for a few seconds. While materializing a unit cannot move, attack or
 * work; it can be hit, so summoning in the middle of a fight has a cost.
 *
 * Units trained through a building's production queue already paid their time in the
 * queue and never materialize.
 */
export const MATERIALIZE_SECONDS = {
    /** Spell and ability summons (skeletons, spirit wolves, ...). */
    spellSummon: 2,
    /** Companion pets bonded at the kennel or summoned by heroes. */
    pet: 5,
    /** Workers spawned outside the queue (castle levy, AI expansion). */
    worker: 3,
    /** Mercenaries, faction recruits and other bought units. */
    hiredUnit: 8,
    /** Reinforcements that arrive by event, commander call or transport drop. */
    reinforcement: 6,
    /** Heavy war machines and elites (siege, borers, sky citadels, doctrine elites). */
    eliteUnit: 20,
    /** Heroes: hired at the tavern, summoned avatars, instant revivals. */
    hero: 15,
} as const;

export type MaterializeKind = keyof typeof MATERIALIZE_SECONDS;

/** Puts a freshly spawned unit in the materializing state. Returns the id for chaining. */
export function materialize(id: number, kind: MaterializeKind | number): number {
    if (id < 0 || id >= MAX_ENTITIES) return id;
    const seconds = typeof kind === 'number' ? kind : MATERIALIZE_SECONDS[kind];
    if (!(seconds > 0)) return id;
    MaterializeTimer[id] = seconds;
    MaterializeTotal[id] = seconds;
    return id;
}

export function isMaterializing(id: number): boolean {
    return MaterializeTimer[id] > 0;
}

/** 0 = just appeared, 1 = fully formed. */
export function materializeFraction(id: number): number {
    const total = MaterializeTotal[id];
    if (total <= 0) return 1;
    return Math.max(0, Math.min(1, 1 - MaterializeTimer[id] / total));
}

/** Advances every materializing unit. Runs once per simulation tick, in entity order. */
export function tickMaterializing(dt: number): void {
    const count = ActiveEntities.count;
    const dense = ActiveEntities.dense;
    for (let k = 0; k < count; k++) {
        const i = dense[k];
        if (MaterializeTimer[i] <= 0) continue;
        const left = MaterializeTimer[i] - dt;
        if (left <= 0) {
            MaterializeTimer[i] = 0;
            MaterializeTotal[i] = 0;
        } else {
            MaterializeTimer[i] = left;
        }
    }
}
