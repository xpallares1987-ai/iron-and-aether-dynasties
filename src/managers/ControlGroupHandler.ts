import type { Game } from '../Game';
import { MAX_ENTITIES } from '../core/Constants';
import { Masks, ComponentMask, Selected, Faction, Combat } from '../ecs/Components';

export class ControlGroupHandler {
    private game: Game;
    public controlGroups: number[][] = Array.from({ length: 10 }, () => []);

    constructor(game: Game) {
        this.game = game;
    }

    public assignControlGroup(groupIdx: number): void {
        if (groupIdx < 0 || groupIdx > 9) return;
        this.controlGroups[groupIdx] = [];
        for (let i = 0; i < MAX_ENTITIES; i++) {
            if ((Masks[i] & ComponentMask.Selected) !== 0 && Selected[i] === 1) {
                this.controlGroups[groupIdx].push(i);
            }
        }
    }

    public selectControlGroup(groupIdx: number, isShiftDown: boolean): void {
        if (groupIdx < 0 || groupIdx > 9) return;
        if (!isShiftDown) {
            for (let i = 0; i < MAX_ENTITIES; i++) {
                if ((Masks[i] & ComponentMask.Selected) !== 0) {
                    Selected[i] = 0;
                }
            }
        }
        for (const id of this.controlGroups[groupIdx]) {
            if (Masks[id] !== 0 && Combat.hp[id] > 0) {
                Selected[id] = 1;
            }
        }
    }

    public ungarrisonSelected(): void {
        for (let i = 0; i < MAX_ENTITIES; i++) {
            if ((Masks[i] & ComponentMask.Selected) !== 0 && Selected[i] === 1 && Faction[i] === 0) {
                this.game.combatManager.ungarrisonAll(i);
            }
        }
    }
}
