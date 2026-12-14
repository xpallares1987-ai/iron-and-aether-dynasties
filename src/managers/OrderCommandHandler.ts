import type { Game } from '../Game';
import { MAX_ENTITIES } from '../ecs/Components';
import { UnitTypeId } from '../core/Constants';
import { isStaticStructure } from '../ecs/structureTypes';
import {
    Masks, ComponentMask, Selected, Faction, Transform, UnitType,
    WorkerState, Squad, Patrol, SquadTargetX, SquadTargetY,
    FormationOffsetX, FormationOffsetY, Combat, WorkerTargetEntity, CarryType, ConstructionProgress
} from '../ecs/Components';

export class OrderCommandHandler {
    private game: Game;
    public nextSquadId: number = 0;
    /** Live possess target markers (Transform-only entities) and their spot. */
    public possessMarkers = new Map<number, { x: number; y: number }>();

    constructor(game: Game) {
        this.game = game;
    }

    /**
     * Patrol order for the local selection. Facade: the order runs through
     * Game.issueOrder (lockstep), see executePatrolOrder.
     */
    public issuePatrolCommand(x: number, y: number): void {
        const entityIds = this.game.getLocalSelectedIds();
        if (entityIds.length === 0) return;
        this.game.issueOrder({ type: 'PATROL', entityIds, targetX: x, targetY: y });
        for (let p = 0; p < 10; p++) {
            const angle = (p / 10) * Math.PI * 2;
            this.game.combatManager.spawnParticle(x, y, 0x00ffff, 2, 0.4, Math.cos(angle) * 50, Math.sin(angle) * 50);
        }
    }

    /**
     * Executes a PATROL order at a turn boundary: mobile units among
     * `entityIds` (the issuer's own) patrol between where they stand and
     * (x, y). Buildings are skipped.
     */
    public executePatrolOrder(entityIds: readonly number[], x: number, y: number): void {
        for (const i of entityIds) {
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
                    } else if (u === UnitTypeId.RootedGoldMine && Faction[i] === faction) { // Rooted Gold Mine
                        clickedRootedMine = i;
                        break;
                    } else if (Faction[i] === faction && (isStaticStructure(u) || u === UnitTypeId.TransitTube)) {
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
            } else if (UnitType[i] === 1 && clickedFriendlyBuilding !== -1 && ConstructionProgress[clickedFriendlyBuilding] > 0) {
                // Join the construction site: the worker moves in and speeds it up
                WorkerState[i] = 6;
                WorkerTargetEntity[i] = clickedFriendlyBuilding;
            } else if (UnitType[i] === 1 && clickedFriendlyBuilding !== -1 && Combat.hp[clickedFriendlyBuilding] < Combat.maxHp[clickedFriendlyBuilding]) {
                // Worker repair wall / gate / building
                WorkerState[i] = 9; // Repair state
                WorkerTargetEntity[i] = clickedFriendlyBuilding;
            } else if (clickedFriendlyBuilding !== -1 && UnitType[clickedFriendlyBuilding] === 11 && (UnitType[i] === 2 || UnitType[i] === 17 || UnitType[i] === 42 || UnitType[i] === 19 || UnitType[i] === 6 || UnitType[i] === 28 || UnitType[i] === 37 || UnitType[i] === 43 || UnitType[i] === 54)) {
                // Mount archer / ranged unit onto wall parapet platform
                this.game.combatManager.mountArcherOnWall(i, clickedFriendlyBuilding);
            } else if (clickedFriendlyBuilding !== -1 && UnitType[clickedFriendlyBuilding] === UnitTypeId.TransitTube) {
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

    /**
     * Possess order for the local selection (Sprites turn a tree, a stone
     * node or a corpse into a creature). Facade: the order runs through
     * Game.issueOrder (lockstep), see executePossessOrder.
     */
    public issuePossessCommand(x: number, y: number): void {
        const entityIds = this.game.getLocalSelectedIds();
        if (entityIds.length === 0) return;
        this.game.issueOrder({ type: 'POSSESS', entityIds, targetX: x, targetY: y });
    }

    /**
     * Executes a POSSESS order at a turn boundary. The target is resolved
     * here, against the simulation state of the turn; only the issuer's
     * Sprites among `entityIds` take part, and no marker is created when none
     * does.
     */
    public executePossessOrder(entityIds: readonly number[], x: number, y: number): void {
        const sprites = entityIds.filter(i => UnitType[i] === 1 && Combat.hp[i] > 0);
        if (sprites.length === 0) return;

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

        this.sweepPossessMarkers();
        const markerId = this.game.ecs.createEntity(ComponentMask.Transform);
        if (markerId < 0) return;
        Transform.x[markerId] = targetX;
        Transform.y[markerId] = targetY;
        this.possessMarkers.set(markerId, { x: Transform.x[markerId], y: Transform.y[markerId] });

        for (const i of sprites) {
            WorkerState[i] = 8; // Possess state
            CarryType[i] = possessTargetType;
            WorkerTargetEntity[i] = markerId;
        }
    }

    /**
     * Destroys possess markers no Sprite is heading to any more (the Sprites
     * died or got another order). A marker the WorkerSystem already consumed
     * is only forgotten: its id may belong to a new entity by now.
     */
    public sweepPossessMarkers(): void {
        if (this.possessMarkers.size === 0) return;
        const referenced = new Set<number>();
        for (let i = 0; i < MAX_ENTITIES; i++) {
            if (WorkerState[i] === 8 && (Masks[i] & ComponentMask.Transform) !== 0) referenced.add(WorkerTargetEntity[i]);
        }
        for (const [id, at] of this.possessMarkers) {
            const stillMarker = Masks[id] === ComponentMask.Transform
                && Transform.x[id] === at.x && Transform.y[id] === at.y;
            if (!stillMarker) {
                this.possessMarkers.delete(id);
            } else if (!referenced.has(id)) {
                this.game.ecs.destroyEntity(id);
                this.possessMarkers.delete(id);
            }
        }
    }
}
