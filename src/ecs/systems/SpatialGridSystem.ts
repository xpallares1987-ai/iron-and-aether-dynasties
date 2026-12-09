import type { GameContext } from '../Systems';
import { Masks, ComponentMask, Transform, ActiveEntities } from '../Components';

export function spatialGridSystem(ctx: GameContext) {
    ctx.grid.clear();
    const activeMask = ComponentMask.Transform;
    const count = ActiveEntities.count;
    const dense = ActiveEntities.dense;
    for (let k = 0; k < count; k++) {
        const i = dense[k];
        if ((Masks[i] & activeMask) === activeMask) {
            ctx.grid.insert(i, Transform.x[i], Transform.y[i]);
        }
    }
}
