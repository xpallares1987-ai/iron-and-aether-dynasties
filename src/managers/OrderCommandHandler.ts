import type { Game } from '../Game';
import { MAX_ENTITIES } from '../ecs/Components';
import {
    Masks, ComponentMask, Selected, Faction, Transform, UnitType,
    WorkerState, Squad, Patrol, SquadTargetX, SquadTargetY,
    FormationOffsetX, FormationOffsetY, Combat, WorkerTargetEntity, CarryType
} from '../ecs/Components';

export class OrderCommandHandler {
    private game: Game;
    public nextSquadId: number = 0;

    constructor(game: Game) {
        this.game = game;
    }

    public issuePatrolCommand(x: number, y: number): void {
        for (let i = 0; i < MAX_ENTITIES; i++) {
            if ((Masks[i] & ComponentMask.Selected) !== 0 && Selected[i] === 1 && Faction[i] === 0) {
                if (UnitType[i] !== 4 && UnitType[i] !== 5 && UnitType[i] !== 7 && UnitType[i] !== 9 && UnitType[i] !== 10 && UnitType[i] !== 11) {
                    Patrol.active[i] = 1;
                    Patrol.startX[i] = Transform.x[i];
                    Patrol.startY[i] = Transform.y[i];
                    Patrol.targetX[i] = x;
                    Patrol.targetY[i] = y;
                    Patrol.movingToTarget[i] = 1;
                }
            }
        }
        
        for (let p = 0; p < 10; p++) {
            const angle = (p / 10) * Math.PI * 2;
            this.game.combatManager.spawnParticle(x, y, 0x00ffff, 2, 0.4, Math.cos(angle) * 50, Math.sin(angle) * 50);
        }
    }

    /**
     * Right-click / Command-mode move for the local selection. Facade: the
     * order itself runs through Game.issueOrder (lockstep), see
     * executeMoveOrder.
     */
    public issueMoveCommand(x: number, y: number): void {
        let anySelected = false;
        for (let i = 0; i < MAX_ENTITIES; i++) {
            if ((Masks[i] & ComponentMask.Faction) !== 0 && Selected[i] === 1) {
                anySelected = true;
                break;
            }
        }

        if (!anySelected) {
            for (let i = 0; i < MAX_ENTITIES; i++) {
                Selected[i] = 0;
            }
            return;
        }

        this.game.issueOrder({ type: 'MOVE', entityIds: this.game.getLocalSelectedIds(), targetX: x, targetY: y });
    }

    /**
     * Executes a MOVE order for `faction` at a turn boundary (lockstep,
     * single-player and replay alike). `entityIds` are the issuer's own
     * entities, ascending. Smart-click targets (gate, rooted mine, friendly
     * building, resource) are resolved here, against the simulation state of
     * the turn, so every peer resolves them identically.
     */
    public executeMoveOrder(entityIds: readonly number[], x: number, y: number, faction: number): void {
        const isLocal = faction === this.game.localPlayerIndex;
        const squadId = this.nextSquadId;
        this.nextSquadId = (this.nextSquadId + 1) % 10;

        let clickedGate = -1;
        let clickedRootedMine = -1;
        let clickedFriendlyBuilding = -1;
        let workerStateTarget = -1;
        let clickedResource = false;

        for (let i = 0; i < MAX_ENTITIES; i++) {
            if ((Masks[i] & ComponentMask.Transform) !== 0 && (Masks[i] & ComponentMask.Combat) !== 0 && Combat.hp[i] > 0) {
                const u = UnitType[i];
                const dx = Transform.x[i] - x;
                const dy = Transform.y[i] - y;
                if (dx * dx + dy * dy < 900) { // ~30px radius
                    if (u === 32 && Faction[i] === faction) { // Interactive Gate
                        clickedGate = i;
                        break;
                    } else if (u === 44 && Faction[i] === faction) { // Rooted Gold Mine
                        clickedRootedMine = i;
                        break;
                    } else if (Faction[i] === faction && (u === 4 || u === 5 || u === 7 || u === 8 || u === 9 || u === 10 || u === 11 || u === 22 || u === 23 || u === 29 || u === 45 || u === 46 || u === 68 || u === 69 || u === 70 || u === 71 || u === 72 || u === 73 || u === 74 || u === 144 || u === 148)) {
                        clickedFriendlyBuilding = i;
                        break;
                    }
                }
            }
        }

        if (clickedGate !== -1) {
            this.game.combatManager.toggleGate(clickedGate);
            return;
        }
        
        for (const node of this.game.mapManager.resourceNodes) {
            if (Math.hypot(node.x - x, node.y - y) < 40) {
                workerStateTarget = 0; 
                clickedResource = true; break;
            }
        }
        if (!clickedResource) {
            for (const node of this.game.mapManager.treeNodes) {
                if (Math.hypot(node.x - x, node.y - y) < 40) {
                    workerStateTarget = 2; 
                    clickedResource = true; break;
                }
            }
        }
        if (!clickedResource) {
            for (const node of this.game.mapManager.stoneNodes) {
                if (Math.hypot(node.x - x, node.y - y) < 40) {
                    workerStateTarget = 4; 
                    break;
                }
            }
        }

        let orderLeader = -1;
        for (const i of entityIds) {
            if (orderLeader === -1) orderLeader = i;
            if (UnitType[i] === 1 && clickedRootedMine !== -1) {
                // Wisps entering Rooted Gold Mine
                WorkerState[i] = 7; // Moving to Entangle
                WorkerTargetEntity[i] = clickedRootedMine;
            } else if (UnitType[i] === 1 && clickedFriendlyBuilding !== -1 && Combat.hp[clickedFriendlyBuilding] < Combat.maxHp[clickedFriendlyBuilding]) {
                // Worker repair wall / gate / building
                WorkerState[i] = 9; // Repair state
                WorkerTargetEntity[i] = clickedFriendlyBuilding;
            } else if (clickedFriendlyBuilding !== -1 && UnitType[clickedFriendlyBuilding] === 11 && (UnitType[i] === 2 || UnitType[i] === 17 || UnitType[i] === 42 || UnitType[i] === 19 || UnitType[i] === 6 || UnitType[i] === 28 || UnitType[i] === 37 || UnitType[i] === 43 || UnitType[i] === 54)) {
                // Mount archer / ranged unit onto wall parapet platform
                this.game.combatManager.mountArcherOnWall(i, clickedFriendlyBuilding);
            } else if (clickedFriendlyBuilding !== -1 && UnitType[clickedFriendlyBuilding] === 144) {
                // Enter Subterranean Transit Tube Hub
                this.game.combatManager.garrisonIntoTube(clickedFriendlyBuilding, i);
            } else if (clickedFriendlyBuilding !== -1 && (UnitType[clickedFriendlyBuilding] === 4 || UnitType[clickedFriendlyBuilding] === 5 || UnitType[clickedFriendlyBuilding] === 7 || UnitType[clickedFriendlyBuilding] === 10 || UnitType[clickedFriendlyBuilding] === 29 || UnitType[clickedFriendlyBuilding] === 45 || UnitType[clickedFriendlyBuilding] === 75 || UnitType[clickedFriendlyBuilding] === 76 || UnitType[clickedFriendlyBuilding] === 77 || UnitType[clickedFriendlyBuilding] === 78 || UnitType[clickedFriendlyBuilding] === 79 || UnitType[clickedFriendlyBuilding] === 80 || UnitType[clickedFriendlyBuilding] === 81)) {
                // Garrison inside Watch Tower / Keep / Bunker / Citadel
                this.game.combatManager.garrisonUnit(i, clickedFriendlyBuilding);
            } else if (workerStateTarget !== -1) {
                WorkerState[i] = workerStateTarget;
            } else {
                WorkerState[i] = -1;
            }
        }

        if (orderLeader !== -1 && isLocal) {
            this.game.voice.onUnitOrder(orderLeader);
        }

        const selectedEntities: number[] = [];
        for (const i of entityIds) {
            if (UnitType[i] !== 4 && UnitType[i] !== 5 && UnitType[i] !== 7 && UnitType[i] !== 9 && UnitType[i] !== 10 && UnitType[i] !== 11) {
                selectedEntities.push(i);
            }
        }

        const count = selectedEntities.length;
        if (count > 0) {
            const spacing = 45;
            const cols = Math.ceil(Math.sqrt(count));
            
            for (let idx = 0; idx < count; idx++) {
                const i = selectedEntities[idx];
                const r = Math.floor(idx / cols);
                const c = idx % cols;
                
                const offsetX = (c - (cols - 1) / 2) * spacing;
                const offsetY = (r - (Math.ceil(count / cols) - 1) / 2) * spacing;

                Squad[i] = squadId;
                SquadTargetX[i] = x;
                SquadTargetY[i] = y;
                FormationOffsetX[i] = offsetX;
                FormationOffsetY[i] = offsetY;
                Patrol.active[i] = 0;
            }

            const col = Math.floor(x / 20);
            const row = Math.floor(y / 20);
            if (col >= 0 && col < this.game.cols && row >= 0 && row < this.game.rows) {
                this.game.pathfindingManager.generateFlowFieldWorker(this.game.pathfindingManager.playerSquadFlowFields[squadId], [{ col, row }]);
                for (let p = 0; isLocal && p < 8; p++) {
                    const angle = (p / 8) * Math.PI * 2;
                    this.game.combatManager.spawnParticle(x, y, 0x00ff00, 2, 0.4, Math.cos(angle) * 50, Math.sin(angle) * 50);
                }
            }
        }
    }

    public issuePossessCommand(x: number, y: number): void {
        let possessTargetType = -1; // 0=tree, 1=stone, 2=corpse
        let targetX = x;
        let targetY = y;

        // Check trees (radius 30)
        for (let i = 0; i < this.game.mapManager.treeNodes.length; i++) {
            const node = this.game.mapManager.treeNodes[i];
            if (Math.hypot(node.x - x, node.y - y) < 30) {
                possessTargetType = 0;
                targetX = node.x; targetY = node.y;
                break;
            }
        }

        // Check stone (radius 30)
        if (possessTargetType === -1) {
            for (let i = 0; i < this.game.mapManager.stoneNodes.length; i++) {
                const node = this.game.mapManager.stoneNodes[i];
                if (Math.hypot(node.x - x, node.y - y) < 30) {
                    possessTargetType = 1;
                    targetX = node.x; targetY = node.y;
                    break;
                }
            }
        }

        // Check corpses (radius 40)
        if (possessTargetType === -1) {
            for (let i = 0; i < MAX_ENTITIES; i++) {
                if ((Masks[i] & ComponentMask.Transform) !== 0 && UnitType[i] === 38) { // Corpse
                    if (Math.hypot(Transform.x[i] - x, Transform.y[i] - y) < 40) {
                        possessTargetType = 2;
                        targetX = Transform.x[i]; targetY = Transform.y[i];
                        break;
                    }
                }
            }
        }

        if (possessTargetType === -1) return;

        const markerId = this.game.ecs.createEntity(ComponentMask.Transform);
        Transform.x[markerId] = targetX;
        Transform.y[markerId] = targetY;

        for (let i = 0; i < MAX_ENTITIES; i++) {
            if (Selected[i] === 1 && UnitType[i] === 1) { // Selected Sprite
                WorkerState[i] = 8; // Possess state
                CarryType[i] = possessTargetType;
                WorkerTargetEntity[i] = markerId;
            }
        }
    }
}
