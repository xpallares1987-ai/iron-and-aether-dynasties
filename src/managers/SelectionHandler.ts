import type { Game } from '../Game';
import { MAX_ENTITIES } from '../core/Constants';
import { Masks, ComponentMask, Transform, Selected, Faction, UnitType } from '../ecs/Components';

export class SelectionHandler {
    private game: Game;

    constructor(game: Game) {
        this.game = game;
    }

    public clearSelection(): void {
        for (let i = 0; i < MAX_ENTITIES; i++) {
            if ((Masks[i] & ComponentMask.Selected) !== 0) {
                Selected[i] = 0;
            }
        }
    }

    public selectUnitsInBox(isShiftDown: boolean): void {
        const box = this.game.selectionBox;
        const minX = Math.min(box.startX, box.endX);
        const maxX = Math.max(box.startX, box.endX);
        const minY = Math.min(box.startY, box.endY);
        const maxY = Math.max(box.startY, box.endY);

        if (!isShiftDown) {
            this.clearSelection();
        }

        const mask = ComponentMask.Transform | ComponentMask.Selected | ComponentMask.Faction;
        let selectedAny = false;
        let primaryUnit = -1;
        for (let i = 0; i < MAX_ENTITIES; i++) {
            if ((Masks[i] & mask) === mask) {
                if (Faction[i] === 0) { 
                    const x = Transform.x[i];
                    const y = Transform.y[i];
                    if (x >= minX && x <= maxX && y >= minY && y <= maxY) {
                        Selected[i] = 1;
                        selectedAny = true;
                        if (primaryUnit === -1) primaryUnit = i;
                    }
                }
            }
        }
        if (selectedAny && primaryUnit !== -1) {
            this.game.voice.onUnitSelected(primaryUnit);
            this.game.audio.playUnitSelectSound(Faction[primaryUnit], Transform.x[primaryUnit], Transform.y[primaryUnit], this.game.camera.x, this.game.camera.y);
        }
    }

    public selectUnitsByTypeOnScreen(x: number, y: number, isShiftDown: boolean): void {
        const searchMask = ComponentMask.Transform | ComponentMask.Selected | ComponentMask.Faction | ComponentMask.UnitType;
        let clickedType = -1;
        for (let i = 0; i < MAX_ENTITIES; i++) {
            if ((Masks[i] & searchMask) === searchMask && Faction[i] === 0) {
                const dx = Transform.x[i] - x;
                const dy = Transform.y[i] - y;
                if (dx * dx + dy * dy < 400) { 
                    clickedType = UnitType[i];
                    break;
                }
            }
        }

        if (clickedType !== -1) {
            if (!isShiftDown) {
                this.clearSelection();
            }
            
            const camX = this.game.camera.x;
            const camY = this.game.camera.y;
            const camScale = this.game.camera.scale;
            const viewLeft = -camX / camScale;
            const viewRight = (window.innerWidth - camX) / camScale;
            const viewTop = -camY / camScale;
            const viewBottom = (window.innerHeight - camY) / camScale;

            let firstId = -1;
            for (let i = 0; i < MAX_ENTITIES; i++) {
                if ((Masks[i] & searchMask) === searchMask && Faction[i] === 0 && UnitType[i] === clickedType) {
                    const tx = Transform.x[i];
                    const ty = Transform.y[i];
                    if (tx >= viewLeft && tx <= viewRight && ty >= viewTop && ty <= viewBottom) {
                        Selected[i] = 1;
                        if (firstId === -1) firstId = i;
                    }
                }
            }
            if (firstId !== -1) {
                this.game.voice.onUnitSelected(firstId);
                this.game.audio.playUnitSelectSound(Faction[firstId], Transform.x[firstId], Transform.y[firstId], this.game.camera.x, this.game.camera.y);
            }
        }
    }
}
