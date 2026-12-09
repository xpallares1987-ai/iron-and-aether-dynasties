import type { Game } from '../Game';
import type { CombatManager } from '../managers/CombatManager';
import { MAX_ENTITIES } from '../core/Constants';
import {
    Masks, ComponentMask, Transform, Combat, UnitType,
    FortificationState, UnitStance, Garrison, GarrisonedIn, WorkerState
} from '../ecs/Components';

export class FortificationManager {
    private game: Game;
    private cm: CombatManager;

    constructor(game: Game, cm: CombatManager) {
        this.game = game;
        this.cm = cm;
    }

    public toggleGate(gateId: number) {
        if ((Masks[gateId] & ComponentMask.Transform) !== 0 && UnitType[gateId] === 32) {
            const curState = FortificationState.gateState[gateId];
            // Cycle: 0 (Auto) -> 1 (Open) -> 2 (Barred) -> 0 (Auto)
            const nextState = ((curState + 1) % 3) as 0 | 1 | 2;
            this.setGateState(gateId, nextState);
        }
    }

    public setGateState(gateId: number, state: 0 | 1 | 2) {
        if ((Masks[gateId] & ComponentMask.Transform) === 0 || UnitType[gateId] !== 32) return;
        FortificationState.gateState[gateId] = state;
        const col = Math.floor(Transform.x[gateId] / 20);
        const row = Math.floor(Transform.y[gateId] / 20);

        if (state === 1) { // Force Open
            UnitStance[gateId] = 1;
            this.game.pathfindingManager.toggleObstacle(col, row, false);
            this.game.renderManager.spawnDamageText(Transform.x[gateId], Transform.y[gateId], 'Gate Open', false, 0x38bdf8);
        } else if (state === 2) { // Barred / Locked (+50% armor)
            UnitStance[gateId] = 0;
            this.game.pathfindingManager.toggleObstacle(col, row, true);
            this.game.renderManager.spawnDamageText(Transform.x[gateId], Transform.y[gateId], 'Gate Barred (+50% Armor)', false, 0xef4444);
        } else { // Auto-Open (Smart)
            UnitStance[gateId] = 0;
            this.game.pathfindingManager.toggleObstacle(col, row, true);
            this.game.renderManager.spawnDamageText(Transform.x[gateId], Transform.y[gateId], 'Auto Gate (Smart)', false, 0x10b981);
        }
        this.game.audio.playSpatial('build', Transform.x[gateId], Transform.y[gateId], 0, 0);
    }

    public buildWallDragLine(startX: number, startY: number, endX: number, endY: number, faction: number): number {
        const startCol = Math.floor(startX / 20);
        const startRow = Math.floor(startY / 20);
        const endCol = Math.floor(endX / 20);
        const endRow = Math.floor(endY / 20);

        const dx = Math.abs(endCol - startCol);
        const dy = Math.abs(endRow - startRow);
        const sx = startCol < endCol ? 1 : -1;
        const sy = startRow < endRow ? 1 : -1;
        let err = dx - dy;

        let curCol = startCol;
        let curRow = startRow;
        const cells: { col: number; row: number }[] = [];

        while (true) {
            if (curCol >= 0 && curCol < this.game.cols && curRow >= 0 && curRow < this.game.rows) {
                cells.push({ col: curCol, row: curRow });
            }
            if (curCol === endCol && curRow === endRow) break;
            const e2 = 2 * err;
            if (e2 > -dy) { err -= dy; curCol += sx; }
            if (e2 < dx) { err += dx; curRow += sy; }
        }

        const stoneCostPerWall = 20;
        const woodCostPerWall = 10;
        let wallsBuilt = 0;

        for (const cell of cells) {
            const wx = cell.col * 20 + 10;
            const wy = cell.row * 20 + 10;

            // Check if tile already has a building/wall
            let occupied = false;
            for (let i = 0; i < MAX_ENTITIES; i++) {
                if ((Masks[i] & ComponentMask.Transform) !== 0 && Combat.hp[i] > 0) {
                    const c = Math.floor(Transform.x[i] / 20);
                    const r = Math.floor(Transform.y[i] / 20);
                    if (c === cell.col && r === cell.row) {
                        occupied = true;
                        break;
                    }
                }
            }
            if (occupied) continue;

            if (faction === 0) {
                if (this.game.stone < stoneCostPerWall || this.game.wood < woodCostPerWall) {
                    this.game.renderManager.spawnDamageText(wx, wy, 'Not Enough Stone/Wood!', false, 0xef4444);
                    break;
                }
                this.game.stone -= stoneCostPerWall;
                this.game.wood -= woodCostPerWall;
            }

            this.cm.spawnWall(faction, wx, wy);
            wallsBuilt++;
        }

        if (wallsBuilt > 0) {
            this.game.mapNeedsRedraw = true;
        }
        return wallsBuilt;
    }

    public mountArcherOnWall(unitId: number, wallId: number): boolean {
        if ((Masks[unitId] & ComponentMask.Transform) === 0 || (Masks[wallId] & ComponentMask.Transform) === 0) return false;
        if (UnitType[wallId] !== 11) return false; // Must be Wall

        let garrison = Garrison.get(wallId);
        if (!garrison) {
            garrison = [];
            Garrison.set(wallId, garrison);
        }

        if (garrison.length >= 2) {
            this.game.renderManager.spawnDamageText(Transform.x[wallId], Transform.y[wallId], 'Wall Parapet Full (2/2)', false, 0xef4444);
            return false;
        }

        garrison.push(unitId);
        GarrisonedIn[unitId] = wallId;
        Transform.z[unitId] = 12; // Elevated on parapet!
        Transform.x[unitId] = Transform.x[wallId] + (garrison.length === 1 ? -4 : 4);
        Transform.y[unitId] = Transform.y[wallId] - 2;
        Combat.attackRange[unitId] = Math.round(Combat.attackRange[unitId] * 1.5); // +50% Range buff!

        this.game.renderManager.spawnDamageText(Transform.x[unitId], Transform.y[unitId], 'Mounted Parapet (+50% Range & Cover)', false, 0x38bdf8);
        this.game.audio.playSpatial('hit', Transform.x[unitId], Transform.y[unitId], 0, 0);
        return true;
    }

    public dismountWall(wallId: number) {
        const garrison = Garrison.get(wallId);
        if (!garrison || garrison.length === 0) return;

        const wx = Transform.x[wallId];
        const wy = Transform.y[wallId];

        for (let i = 0; i < garrison.length; i++) {
            const u = garrison[i];
            if (Masks[u] !== 0) {
                GarrisonedIn[u] = -1;
                Transform.z[u] = 0; // Return to ground level
                Transform.x[u] = wx + (i === 0 ? -24 : 24);
                Transform.y[u] = wy + 20;
                Combat.attackRange[u] = Math.round(Combat.attackRange[u] / 1.5); // Restore normal range
                this.game.renderManager.spawnDamageText(Transform.x[u], Transform.y[u], 'Dismounted', false, 0xa78bfa);
            }
        }
        Garrison.set(wallId, []);
    }

    public repairFortification(workerId: number, targetId: number) {
        if ((Masks[workerId] & ComponentMask.WorkerState) === 0 || (Masks[targetId] & ComponentMask.Combat) === 0) return;
        WorkerState[workerId] = 9; // Repair state
        this.game.renderManager.spawnDamageText(Transform.x[workerId], Transform.y[workerId], 'Repairing Fortification', false, 0xfacc15);
    }
}
