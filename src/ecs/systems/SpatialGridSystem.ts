import type { GameContext } from '../Systems';
import { Masks, ComponentMask, Transform, ActiveEntities, Combat, Faction, UnitType, GarrisonedIn } from '../Components';
import {
    SPATIAL_FLAG_COMBAT,
    SPATIAL_FLAG_CORPSE,
    SPATIAL_FLAG_FLYING,
    SPATIAL_FLAG_HERO,
    SPATIAL_FLAG_NONE,
    SPATIAL_FLAG_PROJECTILE,
    SPATIAL_FLAG_STRUCTURE,
} from '../SpatialHashGrid';
import { isBuildingType, isFlyingType } from '../structureTypes';

export function spatialGridSystem(ctx: GameContext) {
    const grid = ctx.grid;
    grid.clear();

    const activeMask = ComponentMask.Transform;
    const combatMask = ComponentMask.Combat;
    const heroMask = ComponentMask.Hero;
    const count = ActiveEntities.count;
    const dense = ActiveEntities.dense;

    for (let k = 0; k < count; k++) {
        const i = dense[k];
        const mask = Masks[i];
        if ((mask & activeMask) === activeMask) {
            const uType = UnitType[i];
            let flags = SPATIAL_FLAG_NONE;

            if (uType === 3 || uType === 14 || uType === 55) {
                flags |= SPATIAL_FLAG_PROJECTILE;
            } else if (uType === 38) {
                flags |= SPATIAL_FLAG_CORPSE;
            } else if ((mask & combatMask) !== 0 && Combat.hp[i] > 0 && GarrisonedIn[i] === -1) {
                flags |= SPATIAL_FLAG_COMBAT;
            }

            if (isFlyingType(uType)) flags |= SPATIAL_FLAG_FLYING;
            if (isBuildingType(uType)) flags |= SPATIAL_FLAG_STRUCTURE;
            if ((mask & heroMask) !== 0 || uType === 15) flags |= SPATIAL_FLAG_HERO;

            grid.insert(i, Transform.x[i], Transform.y[i], flags, Faction[i]);
        }
    }
}
