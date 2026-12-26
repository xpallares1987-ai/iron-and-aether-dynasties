import type { Game } from '../Game';
import { Masks, ComponentMask, Selected, Combat, Faction, ActiveEntities } from '../ecs/Components';

export class ControlGroupHandler {
    private game: Game;
    public controlGroups: number[][] = Array.from({ length: 10 }, () => []);

    constructor(game: Game) {
        this.game = game;
    }

    public assignControlGroup(groupIdx: number): void {
        if (groupIdx < 0 || groupIdx > 9) return;
        this.controlGroups[groupIdx] = [];
        const dense = ActiveEntities.dense;
        const count = ActiveEntities.count;
        for (let idx = 0; idx < count; idx++) {
            const i = dense[idx];
            if ((Masks[i] & ComponentMask.Selected) !== 0 && Selected[i] === 1 && Faction[i] === this.game.localPlayerIndex) {
                this.controlGroups[groupIdx].push(i);
            }
        }
    }

    public selectControlGroup(groupIdx: number, isShiftDown: boolean): void {
        if (groupIdx < 0 || groupIdx > 9) return;
        if (!isShiftDown) {
            const dense = ActiveEntities.dense;
            const count = ActiveEntities.count;
            for (let idx = 0; idx < count; idx++) {
                const i = dense[idx];
                if ((Masks[i] & ComponentMask.Selected) !== 0) {
                    Selected[i] = 0;
                }
            }
        }
        for (const id of this.controlGroups[groupIdx]) {
            if (Masks[id] !== 0 && Combat.hp[id] > 0 && Faction[id] === this.game.localPlayerIndex) {
                Selected[id] = 1;
            }
        }
    }

    public ungarrisonSelected(): void {
        this.game.requestUngarrisonSelected();
    }
}
