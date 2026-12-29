import type { Game } from '../Game';
import { UnitTypeId } from '../core/Constants';
import { isStaticStructure } from '../ecs/structureTypes';
import { PRODUCTION_BUILDING_TYPES } from '../config/TrainableUnits';
import {
    ActiveEntities, Masks, ComponentMask, Selected, Faction, Transform, UnitType,
    WorkerState, Squad, Patrol, SquadTargetX, SquadTargetY, UnitStance,
    FormationOffsetX, FormationOffsetY, Combat, WorkerTargetEntity, CarryType, ConstructionProgress, MoraleState
} from '../ecs/Components';
import { computeFormationOffsets, type FormationType } from '../morale/Formations';
import { classifyRallyTarget } from '../render/GroundOrderPings';

export class OrderCommandHandler {
    private game: Game;
    public nextSquadId: number = 0;
    /** Live possess target markers (Transform-only entities) and their spot. */
    public possessMarkers = new Map<number, { x: number; y: number }>();

    constructor(game: Game) {
        this.game = game;
    }

    private isMobileEntity(entityId: number): boolean {
        const u = UnitType[entityId];
        return u !== 4 && u !== 5 && u !== 7 && u !== 9 && u !== 10 && u !== 11 && !isStaticStructure(u);
    }

    /**
     * Patrol order for the local selection. Facade: the order runs through
     * Game.issueOrder (lockstep), see executePatrolOrder.
     */
    public issuePatrolCommand(x: number, y: number, queue: boolean = false): void {
        const entityIds = this.game.getLocalSelectedIds();
        if (entityIds.length === 0) return;
        this.game.issueOrder({ type: 'PATROL', entityIds, targetX: x, targetY: y, ...(queue ? { queue: true } : {}) });
        this.game.groundOrderPings?.spawn(x, y, 'patrol');
        for (let p = 0; p < 10; p++) {
            const angle = (p / 10) * Math.PI * 2;
            this.game.combatManager.spawnParticle(x, y, 0x00ffff, 2, 0.4, Math.cos(angle) * 50, Math.sin(angle) * 50);
        }
    }

    /**
     * Executes a PATROL order at a turn boundary: mobile units among
     * `entityIds` (the issuer's own) patrol between where they stand and
     * (x, y), or append a patrol leg when `queue` is true. Buildings are skipped.
     */
    public executePatrolOrder(entityIds: readonly number[], x: number, y: number, queue: boolean = false): void {
        const wp = this.game.waypoints;
        for (const i of entityIds) {
            if (!this.isMobileEntity(i)) continue;
            const hasActiveMotion = wp?.getActiveOrder(i) !== undefined || Patrol.active[i] === 1;
            if (queue && hasActiveMotion && wp) {
                wp.enqueue(i, { kind: 'patrol', x, y });
            } else {
                wp?.clearQueue(i);
                Patrol.active[i] = 1;
                Patrol.startX[i] = Transform.x[i];
                Patrol.startY[i] = Transform.y[i];
                Patrol.targetX[i] = x;
                Patrol.targetY[i] = y;
                Patrol.movingToTarget[i] = 1;
                Squad[i] = -1;
                wp?.setActiveOrder(i, 'patrol', x, y);
            }
        }
    }

    /**
     * Sets the rally point for selected local production buildings.
     */
    public issueRallyCommand(x: number, y: number): void {
        const selectedIds = this.game.getLocalSelectedIds();
        const buildingIds = selectedIds.filter(
            id => PRODUCTION_BUILDING_TYPES.includes(UnitType[id]) && Combat.hp[id] > 0
        );
        if (buildingIds.length === 0) return;
        this.game.issueOrder({ type: 'SET_RALLY', entityIds: buildingIds, targetX: x, targetY: y });
        this.game.groundOrderPings?.spawn(x, y, 'rally');
        for (let p = 0; p < 8; p++) {
            const angle = (p / 8) * Math.PI * 2;
            this.game.combatManager.spawnParticle(x, y, 0xf59e0b, 2.5, 0.45, Math.cos(angle) * 42, Math.sin(angle) * 42);
        }
    }

    /**
     * Executes a SET_RALLY order at a turn boundary for the issuer's production buildings.
     */
    public executeSetRallyOrder(entityIds: readonly number[], x: number, y: number, faction: number): void {
        const wp = this.game.waypoints;
        if (!wp) return;
        let updated = 0;
        for (const id of entityIds) {
            if (Combat.hp[id] <= 0) continue;
            if (!PRODUCTION_BUILDING_TYPES.includes(UnitType[id])) continue;
            wp.setRallyPoint(id, x, y);
            updated++;
        }
        if (updated > 0 && faction === this.game.localPlayerIndex) {
            this.game.audio?.playUIClick();
        }
    }

    /**
     * Attack-move order for the local selection (aggressive stance + waypoint chain).
     */
    public issueAttackMoveCommand(x: number, y: number, queue: boolean = false): void {
        const entityIds = this.game.getLocalSelectedIds();
        if (entityIds.length === 0) return;
        this.game.issueOrder({ type: 'ATTACK_MOVE', entityIds, targetX: x, targetY: y, ...(queue ? { queue: true } : {}) });
        this.game.groundOrderPings?.spawn(x, y, 'attackMove');
        for (let p = 0; p < 8; p++) {
            const angle = (p / 8) * Math.PI * 2;
            this.game.combatManager.spawnParticle(x, y, 0xf43f5e, 2, 0.4, Math.cos(angle) * 50, Math.sin(angle) * 50);
        }
    }

    /**
     * Right-click / Command-mode move for the local selection. If only
     * production buildings are selected, sets their rally point instead.
     * Facade: the order itself runs through Game.issueOrder (lockstep).
     */
    public issueMoveCommand(x: number, y: number, queue: boolean = false, facingAngle?: number): void {
        let anySelected = false;
        const activeCount = ActiveEntities.count;
        const activeDense = ActiveEntities.dense;
        for (let k = 0; k < activeCount; k++) {
            const i = activeDense[k];
            if ((Masks[i] & ComponentMask.Faction) !== 0 && Selected[i] === 1) {
                anySelected = true;
                break;
            }
        }

        if (!anySelected) {
            Selected.fill(0);
            return;
        }

        const selectedIds = this.game.getLocalSelectedIds();
        if (selectedIds.length === 0) return;

        // If every selected entity is a production building, right-click sets their rally point.
        const hasMobileUnit = selectedIds.some(id => this.isMobileEntity(id));
        const hasProductionBuilding = selectedIds.some(
            id => PRODUCTION_BUILDING_TYPES.includes(UnitType[id]) && Combat.hp[id] > 0
        );
        if (!hasMobileUnit && hasProductionBuilding) {
            this.issueRallyCommand(x, y);
            return;
        }

        const hasWorker = selectedIds.some(id => UnitType[id] === 1);
        const rallyTarget = hasWorker
            ? classifyRallyTarget(
                x, y,
                this.game.mapManager.resourceNodes,
                this.game.mapManager.treeNodes,
                this.game.mapManager.stoneNodes,
            )
            : 'ground';
        this.game.groundOrderPings?.spawn(x, y, rallyTarget !== 'ground' ? 'gather' : 'move');

        this.game.issueOrder({
            type: 'MOVE',
            entityIds: selectedIds,
            targetX: x,
            targetY: y,
            ...(queue ? { queue: true } : {}),
            ...(facingAngle !== undefined && Number.isFinite(facingAngle) ? { facingAngle } : {}),
        });
    }

    /**
     * Executes a MOVE or ATTACK_MOVE order for `faction` at a turn boundary
     * (lockstep, single-player and replay alike). `entityIds` are the issuer's
     * own entities, ascending. Smart-click targets (gate, rooted mine, friendly
     * building, resource) are resolved here, against the simulation state of
     * the turn, so every peer resolves them identically.
     */
    public executeMoveOrder(
        entityIds: readonly number[],
        x: number,
        y: number,
        faction: number,
        queue: boolean = false,
        kind: 'move' | 'attackMove' = 'move',
        explicitFacingAngle?: number,
    ): void {
        const isLocal = faction === this.game.localPlayerIndex;
        const wp = this.game.waypoints;

        // Shift-queued waypoints for units already on the move append without
        // interrupting their current path; idle units start moving immediately.
        if (queue && wp) {
            const toQueue: number[] = [];
            const toStartNow: number[] = [];
            for (const i of entityIds) {
                if (!this.isMobileEntity(i)) continue;
                if (wp.getActiveOrder(i) !== undefined || Patrol.active[i] === 1) {
                    toQueue.push(i);
                } else {
                    toStartNow.push(i);
                }
            }
            if (toQueue.length > 0) {
                for (const i of toQueue) {
                    wp.enqueue(i, { kind, x, y });
                }
                if (isLocal) {
                    const pColor = kind === 'attackMove' ? 0xf43f5e : 0x38bdf8;
                    for (let p = 0; p < 6; p++) {
                        const angle = (p / 6) * Math.PI * 2;
                        this.game.combatManager.spawnParticle(x, y, pColor, 2, 0.35, Math.cos(angle) * 38, Math.sin(angle) * 38);
                    }
                }
            }
            if (toStartNow.length === 0) return;
            entityIds = toStartNow;
        }

        const squadId = this.nextSquadId;
        this.nextSquadId = (this.nextSquadId + 1) % 10;

        let clickedGate = -1;
        let clickedRootedMine = -1;
        let clickedFriendlyBuilding = -1;
        let workerStateTarget = -1;
        let clickedResource = false;

        if (kind === 'move') {
            const activeCount = ActiveEntities.count;
            const activeDense = ActiveEntities.dense;
            for (let k = 0; k < activeCount; k++) {
                const i = activeDense[k];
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
            if (this.isMobileEntity(i)) {
                selectedEntities.push(i);
            }
        }

        const count = selectedEntities.length;
        if (count > 0) {
            // Determine dominant formation & march heading so squads preserve and
            // rotate their Wedge, Line, Square, Shield Wall, Phalanx, or Skirmish shape.
            const formCounts = [0, 0, 0, 0, 0, 0];
            let sumX = 0;
            let sumY = 0;
            for (let idx = 0; idx < count; idx++) {
                const id = selectedEntities[idx];
                sumX += Transform.x[id];
                sumY += Transform.y[id];
                const f = MoraleState.formationType[id];
                if (f >= 0 && f < 6) formCounts[f]++;
            }
            let dominantForm: FormationType = 0;
            let bestCount = -1;
            for (let f = 0; f < 6; f++) {
                if (formCounts[f] > bestCount) {
                    bestCount = formCounts[f];
                    dominantForm = f as FormationType;
                }
            }
            const cx = sumX / count;
            const cy = sumY / count;
            const marchAngle = (explicitFacingAngle !== undefined && Number.isFinite(explicitFacingAngle))
                ? explicitFacingAngle
                : (Math.hypot(x - cx, y - cy) > 4
                    ? Math.atan2(y - cy, x - cx)
                    : (MoraleState.facingAngle[selectedEntities[0]] || 0));

            const offsets = computeFormationOffsets(selectedEntities, dominantForm, marchAngle, (id) => UnitType[id]);

            SquadTargetX[squadId] = x;
            SquadTargetY[squadId] = y;

            for (let idx = 0; idx < offsets.length; idx++) {
                const { entityId: i, offsetX, offsetY } = offsets[idx];
                Squad[i] = squadId;
                FormationOffsetX[i] = offsetX;
                FormationOffsetY[i] = offsetY;
                MoraleState.facingAngle[i] = marchAngle;
                Patrol.active[i] = 0;
                if (kind === 'attackMove') {
                    UnitStance[i] = 0; // Aggressive engagement along route
                }
                if (wp) {
                    wp.clearQueue(i);
                    // Only track ground move/attack-move waypoint when not switching into a worker gather/build/repair task
                    if (UnitType[i] !== 1 || WorkerState[i] === -1) {
                        wp.setActiveOrder(i, kind, x, y);
                    } else {
                        wp.clearActiveOrder(i);
                    }
                }
            }

            const col = Math.floor(x / 20);
            const row = Math.floor(y / 20);
            if (col >= 0 && col < this.game.cols && row >= 0 && row < this.game.rows) {
                if (faction === 0) {
                    this.game.pathfindingManager.generateFlowFieldWorker(this.game.pathfindingManager.playerSquadFlowFields[squadId], [{ col, row }]);
                }
                const pColor = kind === 'attackMove' ? 0xf43f5e : 0x00ff00;
                for (let p = 0; isLocal && p < 8; p++) {
                    const angle = (p / 8) * Math.PI * 2;
                    this.game.combatManager.spawnParticle(x, y, pColor, 2, 0.4, Math.cos(angle) * 50, Math.sin(angle) * 50);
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
            const activeCount = ActiveEntities.count;
            const activeDense = ActiveEntities.dense;
            for (let k = 0; k < activeCount; k++) {
                const i = activeDense[k];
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
        const activeCount = ActiveEntities.count;
        const activeDense = ActiveEntities.dense;
        for (let k = 0; k < activeCount; k++) {
            const i = activeDense[k];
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
