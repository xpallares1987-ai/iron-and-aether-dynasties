import { ActiveEntities, Masks, ComponentMask, Selected, Faction, Transform, UnitType, Combat, MoraleState } from '../ecs/Components';
import { isTypingTarget } from '../core/keyboard';
import { BuildInteractionModeHandler } from './BuildInteractionModeHandler';
import { CameraInputHandler } from './CameraInputHandler';
import { pannedCamera } from '../core/CameraView';
import { ControlGroupHandler, type WorkerRole, type WorkerRoleBuckets } from './ControlGroupHandler';
import { BuildingPlacementHandler, type StructureBuildType } from './BuildingPlacementHandler';
import { OrderCommandHandler } from './OrderCommandHandler';
import { SelectionHandler } from './SelectionHandler';
import { isStaticStructure } from '../ecs/structureTypes';
import { computeDragFormationPreview, type DragFormationPreview, type DragFormationState } from '../morale/DragFormation';
import type { Game } from '../Game';

export class InputManager {
    public game: Game;
    public canvas: HTMLCanvasElement;

    public keys: { [key: string]: boolean } = {};
    public controlGroups: number[][] = Array.from({ length: 10 }, () => []);
    
    public initialPinchDist: number = 0;
    public initialScale: number = 1;
    public isPanning: boolean = false;

    public pointerDownX: number = 0;
    public pointerDownY: number = 0;
    public isDragging: boolean = false;
    public activePointers: Map<number, { x: number, y: number }> = new Map();
    public lastPointerUpTime: number = 0;
    public nextSquadId: number = 0;
    public wallDragStart: { x: number, y: number } | null = null;
    public wallDragCurrent: { x: number, y: number } | null = null;
    public formationDrag: DragFormationState | null = null;
    public selectionHandler: SelectionHandler;
    public orderCommandHandler: OrderCommandHandler;
    public buildingPlacementHandler: BuildingPlacementHandler;
    public controlGroupHandler: ControlGroupHandler;
    public cameraInputHandler: CameraInputHandler;
    public buildInteractionModeHandler: BuildInteractionModeHandler;

    constructor(game: Game, canvas: HTMLCanvasElement) {
        this.game = game;
        this.canvas = canvas;
        this.selectionHandler = new SelectionHandler(game);
        this.orderCommandHandler = new OrderCommandHandler(game);
        this.buildingPlacementHandler = new BuildingPlacementHandler(game);
        this.controlGroupHandler = new ControlGroupHandler(game);
        this.cameraInputHandler = new CameraInputHandler(game, canvas);
        this.buildInteractionModeHandler = new BuildInteractionModeHandler(game, (x, y, t) => this.buildStructureAt(x, y, t));
        this.controlGroups = this.controlGroupHandler.controlGroups;
        this.setupKeyboard();
        this.setupInput();
    }

    get isShiftDown() {
        return this.keys['ShiftLeft'] || this.keys['ShiftRight'];
    }

    private setupKeyboard() {
        window.addEventListener('keydown', (e) => {
            if (this.game.isGameOver) return;
            // Typing in chat, lobby or editor fields must never set held movement/modifier flags.
            if (isTypingTarget(e)) return;
            this.keys[e.code] = true;
        });

        window.addEventListener('keyup', (e) => {
            this.keys[e.code] = false;
        });

        window.addEventListener('blur', () => {
            this.keys = {};
        });

        this.game.hotkeyRouter.register('gameplay', (e) => {
            if (!this.game.isPlaying || this.game.isGameOver) return false;
            if (this.game.isAIVsAI) return false; // Spectator mode: ignore gameplay keys
            if (this.game.keybinds?.isCapturing) return false;

            const kb = this.game.keybinds;
            if (kb ? kb.matches('commanderPower1', e) : e.key === 'F1') { e.preventDefault(); this.game.commanderManager?.startTargeting(this.game.localPlayerIndex, 1); return true; }
            if (kb ? kb.matches('commanderPower2', e) : e.key === 'F2') { e.preventDefault(); this.game.commanderManager?.startTargeting(this.game.localPlayerIndex, 2); return true; }
            if (kb ? kb.matches('commanderPower3', e) : e.key === 'F3') { e.preventDefault(); this.game.commanderManager?.startTargeting(this.game.localPlayerIndex, 3); return true; }
            if (kb ? kb.matches('commanderPower4', e) : e.key === 'F4') { e.preventDefault(); this.game.commanderManager?.startTargeting(this.game.localPlayerIndex, 4); return true; }

            if (e.key >= '0' && e.key <= '9' && !e.altKey && !e.metaKey) {
                const groupIdx = parseInt(e.key, 10);
                if (e.ctrlKey) {
                    e.preventDefault();
                    this.assignControlGroup(groupIdx);
                    return true;
                }
                this.selectControlGroup(groupIdx);
                return true;
            }

            // Never hijack browser shortcuts like Ctrl+R or Cmd+B
            if (e.ctrlKey || e.metaKey || e.altKey) return false;

            const key = e.key.toLowerCase();
            if (e.key === '.') {
                e.preventDefault();
                if (this.cycleIdleWorker(e.shiftKey) !== -1) {
                    this.game.audio.playUIClick();
                }
                return true;
            }
            if (key === 'a' && this.game.getLocalSelectedIds().length > 0) {
                this.game.interactionMode = 'AttackMove';
                return true;
            }
            if (key === 'g') { this.game.spawnMode = 'Stormwing'; return true; }
            if (key === 'r') { this.game.spawnMode = 'BatteringRam'; return true; }
            if (kb ? kb.matches('ungarrison', e) : key === 'u') {
                if (this.game.getSelectionSummary().length > 0) {
                    this.game.requestUngarrisonSelected();
                    return true;
                }
                return false;
            }
            if (kb ? kb.matches('rallyHorn', e) : key === 'v') { this.game.requestOfficerAbility('rallyHorn'); return true; }
            if (kb ? kb.matches('fearRoar', e) : key === 'b') { this.game.requestOfficerAbility('fearRoar'); return true; }
            if (kb ? kb.matches('holdLine', e) : key === 'h') { this.game.requestOfficerAbility('holdLine'); return true; }

            return false;
        });
    }

    public assignControlGroup(groupIdx: number): void {
        this.controlGroupHandler.assignControlGroup(groupIdx);
    }

    public selectControlGroup(groupIdx: number, addToSelection: boolean = this.isShiftDown): void {
        this.controlGroupHandler.selectControlGroup(groupIdx, addToSelection);
    }

    public centerOnControlGroup(groupIdx: number): boolean {
        return this.controlGroupHandler.centerOnControlGroup(groupIdx);
    }

    public cycleIdleWorker(addToSelection: boolean = false): number {
        return this.controlGroupHandler.cycleIdleWorker(addToSelection);
    }

    public getWorkerRoleBuckets(): WorkerRoleBuckets {
        return this.controlGroupHandler.getWorkerRoleBuckets();
    }

    public cycleWorkerRole(role: WorkerRole, addToSelection: boolean = false): number {
        return this.controlGroupHandler.cycleWorkerRole(role, addToSelection);
    }

    public selectIdleArmy(addToSelection: boolean = false): number {
        return this.controlGroupHandler.selectIdleArmy(addToSelection);
    }

    private setupInput() {
        this.canvas.addEventListener('contextmenu', (e) => {
            e.preventDefault();
        });

        this.canvas.addEventListener('pointerdown', (e) => {
            if (this.game.isGameOver) return;
            if (e.clientX < 200 && e.clientY > window.innerHeight - 200) return;
            if (this.cameraInputHandler.beginRigDrag(e)) return;
            this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

            // In AI-vs-AI mode, allow panning/zooming but block all gameplay clicks
            if (this.game.isAIVsAI) {
                if (this.activePointers.size === 2) {
                    const pts = Array.from(this.activePointers.values());
                    const dx = pts[0].x - pts[1].x;
                    const dy = pts[0].y - pts[1].y;
                    this.initialPinchDist = Math.sqrt(dx*dx + dy*dy);
                    this.initialScale = this.game.camera.scale;
                    return;
                }
                this.isPanning = true;
                this.pointerDownX = e.clientX;
                this.pointerDownY = e.clientY;
                this.game.initialCameraX = this.game.camera.x;
                this.game.initialCameraY = this.game.camera.y;
                return;
            }

            if (this.activePointers.size === 2) {
                const pts = Array.from(this.activePointers.values());
                const dx = pts[0].x - pts[1].x;
                const dy = pts[0].y - pts[1].y;
                this.initialPinchDist = Math.sqrt(dx*dx + dy*dy);
                this.initialScale = this.game.camera.scale;
                this.isPanning = false;
                this.game.selectionBox.active = false;
                return;
            }

            const { x: wx, y: wy } = this.game.screenToWorld(e.clientX, e.clientY);

            if (this.game.commanderManager && this.game.commanderManager.activeTargetingSlot) {
                if (e.button === 2) {
                    this.game.commanderManager.cancelTargeting();
                    return;
                }
                // startTargeting already checked energy and cooldown; the
                // power itself runs as a lockstep order (checked again there).
                const slot = this.game.commanderManager.activeTargetingSlot.slot;
                this.game.commanderManager.cancelTargeting();
                this.game.requestCommanderPower(slot, wx, wy);
                return;
            }

            if (e.button === 2) {
                // Cancel build placement or special targeting modes back to Select
                if (this.game.interactionMode !== 'Select' && this.game.interactionMode !== 'Command') {
                    this.wallDragStart = null;
                    this.wallDragCurrent = null;
                    this.game.interactionMode = 'Select';
                    return;
                }
                if (this.game.superweaponManager
                    && this.game.superweaponManager.activeTargetingFaction === this.game.localPlayerIndex) {
                    this.game.superweaponManager.cancelTargeting();
                    return;
                }

                // Re-crew Abandoned Weapon Kit on right-click
                const nearbyKits = this.game.grid.query(wx, wy, 24);
                for (const kitId of nearbyKits) {
                    if (UnitType[kitId] === 233) {
                        const count = ActiveEntities.count;
                        const dense = ActiveEntities.dense;
                        for (let k = 0; k < count; k++) {
                            const sId = dense[k];
                            if ((Masks[sId] & ComponentMask.Selected) !== 0 && Selected[sId] === 1 && Faction[sId] === this.game.localPlayerIndex && Combat.hp[sId] > 0) {
                                if (UnitType[sId] === 0 || UnitType[sId] === 1 || UnitType[sId] === 2 || UnitType[sId] === 6) {
                                    this.game.requestUiAction('reCrewWeaponKit', { actor: sId, target: kitId });
                                    return;
                                }
                            }
                        }
                    }
                }

                // Begin right-click Drag-Formation if mobile units are selected; otherwise dispatch instant rally/move
                const selectedIds = this.game.getLocalSelectedIds();
                const mobileIds = selectedIds.filter((id) => {
                    const u = UnitType[id];
                    return u !== 4 && u !== 5 && u !== 7 && u !== 9 && u !== 10 && u !== 11 && !isStaticStructure(u);
                });
                if (mobileIds.length > 0) {
                    this.formationDrag = {
                        active: true,
                        anchorX: wx,
                        anchorY: wy,
                        currentX: wx,
                        currentY: wy,
                        queue: e.shiftKey || this.isShiftDown,
                        isAttackMove: false,
                        entityIds: mobileIds,
                    };
                } else {
                    // Instant rally point or empty-selection clear
                    this.issueMoveCommand(wx, wy, e.shiftKey || this.isShiftDown);
                }
                return;
            }

            if (e.altKey && this.game.inGameComms) {
                this.game.inGameComms.triggerTacticalPing(wx, wy, e.shiftKey ? 'defend' : 'attack');
                return;
            }

            if (this.game.renderManager && this.game.renderManager.radialMenu && this.game.renderManager.radialMenu.visible) {
                const radialMenu = this.game.renderManager.radialMenu;
                const distF = Math.hypot(wx - (radialMenu.x - 40), wy - (radialMenu.y + 20));
                if (distF <= 20) {
                    this.game.spawnMode = 'Fighter';
                    radialMenu.visible = false;
                    return;
                }
                const distA = Math.hypot(wx - (radialMenu.x + 40), wy - (radialMenu.y + 20));
                if (distA <= 20) {
                    this.game.spawnMode = 'Archer';
                    radialMenu.visible = false;
                    return;
                }
                const distH = Math.hypot(wx - radialMenu.x, wy - (radialMenu.y - 40));
                if (distH <= 20) {
                    this.game.spawnMode = 'Healer';
                    radialMenu.visible = false;
                    return;
                }
                const distW = Math.hypot(wx - radialMenu.x, wy - (radialMenu.y + 50));
                if (distW <= 20) {
                    this.game.spawnMode = 'Worker';
                    radialMenu.visible = false;
                    return;
                }
                radialMenu.visible = false;
            }

            if (this.game.superweaponManager
                && this.game.superweaponManager.activeTargetingFaction === this.game.localPlayerIndex) {
                this.game.superweaponManager.cancelTargeting();
                this.game.requestUiAction('superweaponStrike', { x: wx, y: wy });
                return;
            }

            if (this.game.interactionMode === 'BuildWall') {
                this.wallDragStart = { x: wx, y: wy };
                this.wallDragCurrent = { x: wx, y: wy };
                return;
            }
            if (this.buildInteractionModeHandler.handleInteractionMode(this.game.interactionMode, wx, wy)) {
                return;
            }

            this.pointerDownX = e.clientX;
            this.pointerDownY = e.clientY;
            this.isDragging = false;
            
            if (this.game.interactionMode === 'Select') {
                this.game.selectionBox = { active: true, startX: wx, startY: wy, endX: wx, endY: wy };
            } else if (this.game.interactionMode === 'Command' || this.game.interactionMode === 'AttackMove' || this.game.interactionMode === 'Patrol') {
                this.isPanning = true;
                this.game.initialCameraX = this.game.camera.x;
                this.game.initialCameraY = this.game.camera.y;
            }
        });

        this.canvas.addEventListener('pointermove', (e) => {
            if (this.cameraInputHandler.moveRigDrag(e)) return;
            if (this.activePointers.has(e.pointerId)) {
                this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
            }

            if (this.activePointers.size === 2) {
                const pts = Array.from(this.activePointers.values());
                const dx = pts[0].x - pts[1].x;
                const dy = pts[0].y - pts[1].y;
                const dist = Math.sqrt(dx*dx + dy*dy);
                
                let scale = this.initialScale * (dist / this.initialPinchDist);
                scale = Math.max(0.08, Math.min(scale, 3.5));
                
                this.game.camera.scale = scale;
                this.game.renderManager.worldContainer.scale.set(this.game.camera.scale);
                this.game.mapNeedsRedraw = true;
                return;
            }

            const { x: wx, y: wy } = this.game.screenToWorld(e.clientX, e.clientY);
            (window as any).__lastWorldMouse = { x: wx, y: wy };

            if (this.wallDragStart) {
                this.wallDragCurrent = { x: wx, y: wy };
                return;
            }

            if (this.formationDrag?.active) {
                this.formationDrag.currentX = wx;
                this.formationDrag.currentY = wy;
                return;
            }

            if (this.game.selectionBox.active) {
                this.game.selectionBox.endX = wx;
                this.game.selectionBox.endY = wy;
                this.isDragging = true;
            } else if (this.isPanning) {
                const dx = e.clientX - this.pointerDownX;
                const dy = e.clientY - this.pointerDownY;
                if (Math.abs(dx) > 5 || Math.abs(dy) > 5) {
                    this.isDragging = true;
                }
                const p = pannedCamera(this.game.activeCameraRig, this.game.initialCameraX, this.game.initialCameraY, dx, dy);
                this.game.camera.x = p.x;
                this.game.camera.y = p.y;
                this.game.renderManager.applyWorldTransform();
            }
        });

        this.canvas.addEventListener('pointerup', (e) => {
            if (this.cameraInputHandler.endRigDrag(e)) return;
            if (!this.activePointers.has(e.pointerId)) return;
            this.activePointers.delete(e.pointerId);

            if (this.activePointers.size === 0) {
                this.isPanning = false;
            }

            // Block selection/command input in AI-vs-AI (spectator) mode
            if (this.game.isAIVsAI) {
                this.isDragging = false;
                return;
            }

            const { x: wx, y: wy } = this.game.screenToWorld(e.clientX, e.clientY);

            if (this.formationDrag?.active && e.button === 2) {
                const drag = this.formationDrag;
                drag.currentX = wx;
                drag.currentY = wy;
                this.formationDrag = null;
                const preview = computeDragFormationPreview(
                    drag,
                    (id) => MoraleState.formationType[id] || 0,
                    (id) => UnitType[id],
                );
                if (preview.isDragged) {
                    this.issueMoveCommand(drag.anchorX, drag.anchorY, drag.queue, preview.facingAngle);
                } else {
                    this.issueMoveCommand(drag.anchorX, drag.anchorY, drag.queue);
                }
                this.isDragging = false;
                return;
            }

            if (this.wallDragStart) {
                const start = this.wallDragStart;
                this.wallDragStart = null;
                this.wallDragCurrent = null;
                this.buildingPlacementHandler.requestWallDragLine(start.x, start.y, wx, wy);
                this.game.interactionMode = 'Select';
                return;
            }

            if (this.game.selectionBox.active) {
                this.game.selectionBox.active = false;
                if (this.isDragging) {
                    this.selectUnitsInBox();
                } else {
                    const now = performance.now();
                    const isDoubleClick = (now - this.lastPointerUpTime) < 300;
                    this.lastPointerUpTime = now;

                    if (isDoubleClick) {
                        this.selectUnitsByTypeOnScreen(wx, wy);
                    } else {
                        if (!this.isShiftDown) {
                            this.clearSelection();
                        }
                        let clickedUnit = -1;
                        let minD = 30 * 30;
                        const count = ActiveEntities.count;
                        const dense = ActiveEntities.dense;
                        for (let k = 0; k < count; k++) {
                            const i = dense[k];
                            if ((Masks[i] & ComponentMask.Selected) !== 0 && (Masks[i] & ComponentMask.Transform) !== 0 && Faction[i] === this.game.localPlayerIndex) {
                                const dx = Transform.x[i] - wx;
                                const dy = Transform.y[i] - wy;
                                const d = dx * dx + dy * dy;
                                if (d < minD) {
                                    minD = d;
                                    clickedUnit = i;
                                }
                            }
                        }
                        if (clickedUnit !== -1) {
                            Selected[clickedUnit] = 1;
                            this.game.voice.onUnitSelected(clickedUnit);
                            this.game.audio.playUnitSelectSound(Faction[clickedUnit], Transform.x[clickedUnit], Transform.y[clickedUnit], this.game.camera.x, this.game.camera.y);
                        }
                    }
                }
            } else if (this.game.interactionMode === 'Command' || this.game.interactionMode === 'AttackMove' || this.game.interactionMode === 'Patrol') {
                if (!this.isDragging) {
                    const queue = e.shiftKey || this.isShiftDown;
                    if (this.game.interactionMode === 'Patrol') {
                        this.issuePatrolCommand(wx, wy, queue);
                        if (!queue) this.game.interactionMode = 'Select';
                    } else if (this.game.interactionMode === 'AttackMove') {
                        this.issueAttackMoveCommand(wx, wy, queue);
                        if (!queue) this.game.interactionMode = 'Select';
                    } else {
                        this.issueMoveCommand(wx, wy, queue);
                    }
                }
            }
            
            this.isDragging = false;
        });

        this.canvas.addEventListener('pointercancel', (e) => {
            this.cameraInputHandler.endRigDrag(e);
            this.activePointers.delete(e.pointerId);
            this.game.selectionBox.active = false;
            this.formationDrag = null;
            this.isPanning = false;
        });

        // Wheel zoom handled by CameraInputHandler
    }

    public buildStructureAt(x: number, y: number, type: StructureBuildType): void {
        this.buildingPlacementHandler.buildStructureAt(x, y, type);
    }

    public clearSelection(): void {
        this.selectionHandler.clearSelection();
    }

    public selectUnitsInBox(): void {
        this.selectionHandler.selectUnitsInBox(this.isShiftDown);
    }

    public selectUnitsByTypeOnScreen(x: number, y: number): void {
        this.selectionHandler.selectUnitsByTypeOnScreen(x, y, this.isShiftDown);
    }

    public issuePatrolCommand(x: number, y: number, queue: boolean = false): void {
        this.orderCommandHandler.issuePatrolCommand(x, y, queue);
    }

    public getDragFormationPreview(): DragFormationPreview | null {
        if (!this.formationDrag?.active) return null;
        return computeDragFormationPreview(
            this.formationDrag,
            (id) => MoraleState.formationType[id] || 0,
            (id) => UnitType[id],
        );
    }

    public issueMoveCommand(x: number, y: number, queue: boolean = false, facingAngle?: number): void {
        this.orderCommandHandler.issueMoveCommand(x, y, queue, facingAngle);
    }

    public issueAttackMoveCommand(x: number, y: number, queue: boolean = false): void {
        this.orderCommandHandler.issueAttackMoveCommand(x, y, queue);
    }

    public issueRallyCommand(x: number, y: number): void {
        this.orderCommandHandler.issueRallyCommand(x, y);
    }

    public issuePossessCommand(x: number, y: number): void {
        this.orderCommandHandler.issuePossessCommand(x, y);
    }
}
