import type { Game } from '../Game';
import { worldToScreen } from '../core/CameraView';
import { MAX_ENTITIES } from '../core/Constants';
import { Masks, ComponentMask, Transform, Selected, Faction, UnitType, GarrisonedIn } from '../ecs/Components';

export class SelectionHandler {
    private game: Game;

    constructor(game: Game) {
        this.game = game;
    }

    private toScreen(wx: number, wy: number, out: { x: number; y: number }): void {
        worldToScreen(this.game.camera, this.game.activeCameraRig, wx, wy, window.innerWidth, window.innerHeight, out);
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
        // The drag is a rectangle on screen; with a rotated/tilted camera that is not an
        // axis-aligned world rectangle, so test every unit in screen space.
        const s0 = this.game.worldToScreen(box.startX, box.startY);
        const s1 = this.game.worldToScreen(box.endX, box.endY);
        const minX = Math.min(s0.x, s1.x);
        const maxX = Math.max(s0.x, s1.x);
        const minY = Math.min(s0.y, s1.y);
        const maxY = Math.max(s0.y, s1.y);
        const p = { x: 0, y: 0 };

        if (!isShiftDown) {
            this.clearSelection();
        }

        const mask = ComponentMask.Transform | ComponentMask.Selected | ComponentMask.Faction;
        let selectedAny = false;
        let primaryUnit = -1;
        for (let i = 0; i < MAX_ENTITIES; i++) {
            if ((Masks[i] & mask) === mask) {
                // Units housed in a building or transport (garrison, builders) are hidden: not selectable.
                if (Faction[i] === this.game.localPlayerIndex && GarrisonedIn[i] === -1) { 
                    this.toScreen(Transform.x[i], Transform.y[i], p);
                    const x = p.x;
                    const y = p.y;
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
            if ((Masks[i] & searchMask) === searchMask && Faction[i] === this.game.localPlayerIndex) {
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
            
            const vw = window.innerWidth, vh = window.innerHeight;
            const p = { x: 0, y: 0 };

            let firstId = -1;
            for (let i = 0; i < MAX_ENTITIES; i++) {
                if ((Masks[i] & searchMask) === searchMask && Faction[i] === this.game.localPlayerIndex && UnitType[i] === clickedType && GarrisonedIn[i] === -1) {
                    this.toScreen(Transform.x[i], Transform.y[i], p);
                    if (p.x >= 0 && p.x <= vw && p.y >= 0 && p.y <= vh) {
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
