import type { GameContext } from '../Systems';
import { Masks, ComponentMask, Transform, MAX_ENTITIES } from '../Components';

export function spatialGridSystem(ctx: GameContext) {
    ctx.grid.clear();
    const activeMask = ComponentMask.Transform;
    for (let i = 0; i < MAX_ENTITIES; i++) {
        if ((Masks[i] & activeMask) === activeMask) {
            ctx.grid.insert(i, Transform.x[i], Transform.y[i]);
        }
    }
}
