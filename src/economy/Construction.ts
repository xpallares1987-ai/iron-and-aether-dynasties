import { ConstructionProgress, ConstructionTime, ConstructionAutoBuild, Combat, MAX_ENTITIES } from '../ecs/Components';
import { HALF_BUILT_PROGRESS, FOUNDATION_PROGRESS } from './ConstructionRules';

/**
 * Turns a freshly spawned structure into a construction site.
 * - `autoBuild` false: a half-built site that housed workers must finish.
 * - `autoBuild` true: a bare foundation that raises itself at single-builder speed
 *   (Undead / Night Elves, and AI builds, which have no workers to send).
 * Hit points follow progress. A build time of 0 leaves the structure finished.
 */
export function beginConstruction(id: number, seconds: number, autoBuild: boolean): void {
    if (id < 0 || id >= MAX_ENTITIES || seconds <= 0) return;
    const start = autoBuild ? FOUNDATION_PROGRESS : HALF_BUILT_PROGRESS;
    ConstructionProgress[id] = start;
    ConstructionTime[id] = seconds;
    ConstructionAutoBuild[id] = autoBuild ? 1 : 0;
    Combat.hp[id] = Math.max(1, Combat.maxHp[id] * start / 100);
}
