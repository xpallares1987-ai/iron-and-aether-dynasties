import type { Game } from '../Game';
import {
    ActiveEntities,
    Combat,
    ComponentMask,
    Faction,
    GarrisonedIn,
    Masks,
    Patrol,
    Selected,
    Squad,
    Transform,
    UnitType,
    Velocity,
    WorkerState,
} from '../ecs/Components';
import { isBuildingType, isPopulationUnit } from '../ecs/structureTypes';

const DOUBLE_TAP_WINDOW_MS = 350;

export class ControlGroupHandler {
    private game: Game;
    public controlGroups: number[][] = Array.from({ length: 10 }, () => []);
    private lastSelectGroup: number = -1;
    private lastSelectTimeMs: number = 0;
    private lastIdleWorkerIndex: number = -1;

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

    public getAliveMembers(groupIdx: number): number[] {
        if (groupIdx < 0 || groupIdx > 9) return [];
        const members = this.controlGroups[groupIdx];
        const alive: number[] = [];
        for (let i = 0; i < members.length; i++) {
            const id = members[i];
            if (Masks[id] !== 0 && Combat.hp[id] > 0 && Faction[id] === this.game.localPlayerIndex) {
                alive.push(id);
            }
        }
        return alive;
    }

    public centerOnControlGroup(groupIdx: number): boolean {
        const alive = this.getAliveMembers(groupIdx);
        if (alive.length === 0) return false;
        let cx = 0;
        let cy = 0;
        for (let i = 0; i < alive.length; i++) {
            cx += Transform.x[alive[i]];
            cy += Transform.y[alive[i]];
        }
        cx /= alive.length;
        cy /= alive.length;
        this.game.panCameraToWorld(cx, cy);
        return true;
    }

    public selectControlGroup(groupIdx: number, isShiftDown: boolean, nowMs: number = performance.now()): void {
        if (groupIdx < 0 || groupIdx > 9) return;
        const isDoubleTap = !isShiftDown && this.lastSelectGroup === groupIdx && (nowMs - this.lastSelectTimeMs) <= DOUBLE_TAP_WINDOW_MS;
        this.lastSelectGroup = groupIdx;
        this.lastSelectTimeMs = nowMs;

        if (!isShiftDown) {
            this.clearSelection();
        }
        let selectedCount = 0;
        for (const id of this.controlGroups[groupIdx]) {
            if (Masks[id] !== 0 && Combat.hp[id] > 0 && Faction[id] === this.game.localPlayerIndex) {
                Selected[id] = 1;
                selectedCount++;
            }
        }
        if (isDoubleTap && selectedCount > 0) {
            this.centerOnControlGroup(groupIdx);
        }
    }

    /** Returns alive local workers that are idle (not harvesting, returning, repairing, moving, or patrolling). */
    public getIdleWorkers(): number[] {
        const idle: number[] = [];
        const dense = ActiveEntities.dense;
        const count = ActiveEntities.count;
        const localFac = this.game.localPlayerIndex;
        for (let idx = 0; idx < count; idx++) {
            const i = dense[idx];
            if ((Masks[i] & ComponentMask.Transform) === 0 || (Masks[i] & ComponentMask.Faction) === 0) continue;
            if (Faction[i] !== localFac || UnitType[i] !== 1 || Combat.hp[i] <= 0) continue;
            if (GarrisonedIn[i] !== -1) continue;
            if (WorkerState[i] !== 0) continue;
            if (Patrol.active[i] === 1) continue;
            if (Squad[i] >= 0) continue;
            const speedSq = Velocity.x[i] * Velocity.x[i] + Velocity.y[i] * Velocity.y[i];
            if (speedSq > 4) continue;
            idle.push(i);
        }
        return idle;
    }

    /** Cycles through idle workers, selects the next one (or adds with Shift), and centers the camera. */
    public cycleIdleWorker(addToSelection: boolean = false): number {
        const idle = this.getIdleWorkers();
        if (idle.length === 0) {
            this.lastIdleWorkerIndex = -1;
            return -1;
        }
        this.lastIdleWorkerIndex = (this.lastIdleWorkerIndex + 1) % idle.length;
        const workerId = idle[this.lastIdleWorkerIndex];
        if (!addToSelection) this.clearSelection();
        Selected[workerId] = 1;
        this.game.panCameraToWorld(Transform.x[workerId], Transform.y[workerId]);
        return workerId;
    }

    /** Returns alive local combat units (non-worker, non-building) currently idle without active movement or patrol. */
    public getIdleCombatUnits(): number[] {
        const idle: number[] = [];
        const dense = ActiveEntities.dense;
        const count = ActiveEntities.count;
        const localFac = this.game.localPlayerIndex;
        for (let idx = 0; idx < count; idx++) {
            const i = dense[idx];
            if ((Masks[i] & ComponentMask.Transform) === 0 || (Masks[i] & ComponentMask.Combat) === 0) continue;
            if (Faction[i] !== localFac || Combat.hp[i] <= 0) continue;
            if (GarrisonedIn[i] !== -1) continue;
            const ut = UnitType[i];
            if (ut === 1 || isBuildingType(ut) || !isPopulationUnit(ut)) continue;
            if (Patrol.active[i] === 1 || Squad[i] >= 0) continue;
            const speedSq = Velocity.x[i] * Velocity.x[i] + Velocity.y[i] * Velocity.y[i];
            if (speedSq > 4) continue;
            idle.push(i);
        }
        return idle;
    }

    /** Selects all idle local combat units and centers the camera on their centroid. */
    public selectIdleArmy(addToSelection: boolean = false): number {
        const idle = this.getIdleCombatUnits();
        if (idle.length === 0) return 0;
        if (!addToSelection) this.clearSelection();
        let cx = 0;
        let cy = 0;
        for (let i = 0; i < idle.length; i++) {
            const id = idle[i];
            Selected[id] = 1;
            cx += Transform.x[id];
            cy += Transform.y[id];
        }
        this.game.panCameraToWorld(cx / idle.length, cy / idle.length);
        return idle.length;
    }

    public ungarrisonSelected(): void {
        this.game.requestUngarrisonSelected();
    }

    private clearSelection(): void {
        const dense = ActiveEntities.dense;
        const count = ActiveEntities.count;
        for (let idx = 0; idx < count; idx++) {
            const i = dense[idx];
            if ((Masks[i] & ComponentMask.Selected) !== 0) {
                Selected[i] = 0;
            }
        }
    }
}
