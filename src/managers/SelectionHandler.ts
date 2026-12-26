import type { Game } from '../Game';
import { worldToScreen } from '../core/CameraView';
import { Masks, ComponentMask, Transform, Selected, Faction, UnitType, GarrisonedIn, ActiveEntities } from '../ecs/Components';

/**
 * Resolves the active subgroup type for a selection while keeping all units selected.
 * Returns null when nothing is selected; keeps currentSubgroup if still present;
 * otherwise selects the most abundant unit type (tie-broken by lowest UnitTypeId).
 */
export function resolveActiveSubgroup(
    selectionTypes: readonly number[],
    currentSubgroup: number | null
): number | null {
    if (selectionTypes.length === 0) return null;
    if (currentSubgroup !== null && selectionTypes.includes(currentSubgroup)) {
        return currentSubgroup;
    }
    const counts = new Map<number, number>();
    for (const t of selectionTypes) {
        counts.set(t, (counts.get(t) ?? 0) + 1);
    }
    let bestType = -1;
    let bestCount = -1;
    for (const [t, count] of counts.entries()) {
        if (count > bestCount || (count === bestCount && t < bestType)) {
            bestCount = count;
            bestType = t;
        }
    }
    return bestType === -1 ? null : bestType;
}

/**
 * Cycles the active subgroup forward (Tab) or backward (Shift+Tab) across the
 * sorted unique unit types in the current selection without deselecting any unit.
 */
export function cycleSubgroup(
    selectionTypes: readonly number[],
    currentSubgroup: number | null,
    reverse: boolean = false
): number | null {
    if (selectionTypes.length === 0) return null;
    const uniqueTypes = Array.from(new Set(selectionTypes)).sort((a, b) => a - b);
    if (uniqueTypes.length <= 1) return uniqueTypes[0] ?? null;

    const active = resolveActiveSubgroup(selectionTypes, currentSubgroup);
    const curIdx = active !== null ? uniqueTypes.indexOf(active) : 0;
    const safeIdx = curIdx === -1 ? 0 : curIdx;
    const nextIdx = reverse
        ? (safeIdx - 1 + uniqueTypes.length) % uniqueTypes.length
        : (safeIdx + 1) % uniqueTypes.length;
    return uniqueTypes[nextIdx];
}

export class SelectionHandler {
    private game: Game;

    constructor(game: Game) {
        this.game = game;
    }

    private toScreen(wx: number, wy: number, out: { x: number; y: number }): void {
        worldToScreen(this.game.camera, this.game.activeCameraRig, wx, wy, window.innerWidth, window.innerHeight, out);
    }

    public clearSelection(): void {
        const dense = ActiveEntities.dense;
        const count = ActiveEntities.count;
        for (let idx = 0; idx < count; idx++) {
            const i = dense[idx];
            if ((Masks[i] & ComponentMask.Selected) !== 0) {
                Selected[i] = 0;
            }
        }
        this.game.activeSubgroupType = null;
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
        const dense = ActiveEntities.dense;
        const count = ActiveEntities.count;
        for (let idx = 0; idx < count; idx++) {
            const i = dense[idx];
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
        const dense = ActiveEntities.dense;
        const count = ActiveEntities.count;
        for (let idx = 0; idx < count; idx++) {
            const i = dense[idx];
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
            const selDense = ActiveEntities.dense;
            const selCount = ActiveEntities.count;
            for (let idx = 0; idx < selCount; idx++) {
                const i = selDense[idx];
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
