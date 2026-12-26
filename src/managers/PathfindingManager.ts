import { FlowField } from '../pathfinding/FlowField';
import { computeFlowField, IMPASSABLE_COST, type FlowFieldTarget } from '../pathfinding/computeFlowField';
import type { Game } from '../Game';
import { Masks, ComponentMask, Faction, UnitType, Transform, ActiveEntities } from '../ecs/Components';
export class PathfindingManager {
    private game: Game;
    
    public globalCostField: Uint8Array;
    public playerSquadFlowFields: FlowField[] = [];
    public enemyFlowField: FlowField;
    public enemyFlankFlowField: FlowField;
    public resourceFlowField: FlowField;
    public treeFlowField: FlowField;
    public stoneFlowField: FlowField;
    public baseFlowField: FlowField;
    public enemyBaseFlowField: FlowField;
    /** Flow field for player-side AI main army (AI-vs-AI mode). */
    public playerAIFlowField?: FlowField;
    /** Flow field for player-side AI flank army (AI-vs-AI mode). */
    public playerAIFlankFlowField?: FlowField;
    
    private nextFfId = 0;
    /** Bumped on every cost change, so cached fields know they are stale. */
    private costVersion = 0;
    /** Per flow field id: the inputs its arrays were last computed from. */
    private lastComputed = new Map<number, { costVersion: number; targetsKey: string }>();
    private cols = 0;
    private rows = 0;

    constructor(game: Game, cols: number, rows: number) {
        this.game = game;
        this.cols = cols;
        this.rows = rows;
        
        const size = this.cols * this.rows;
        this.globalCostField = new Uint8Array(size);
        this.globalCostField.fill(1);
        
        for (let i = 0; i < 10; i++) {
            const ff = new FlowField(this.nextFfId++, this.cols, this.rows, 20, this.globalCostField);
            this.playerSquadFlowFields.push(ff);
        }
        
        this.enemyFlowField = new FlowField(this.nextFfId++, this.cols, this.rows, 20, this.globalCostField);
        this.enemyFlankFlowField = new FlowField(this.nextFfId++, this.cols, this.rows, 20, this.globalCostField);
        
        this.resourceFlowField = new FlowField(this.nextFfId++, this.cols, this.rows, 20, this.globalCostField);
        
        this.treeFlowField = new FlowField(this.nextFfId++, this.cols, this.rows, 20, this.globalCostField);
        
        this.stoneFlowField = new FlowField(this.nextFfId++, this.cols, this.rows, 20, this.globalCostField);
        
        this.baseFlowField = new FlowField(this.nextFfId++, this.cols, this.rows, 20, this.globalCostField);
        
        this.enemyBaseFlowField = new FlowField(this.nextFfId++, this.cols, this.rows, 20, this.globalCostField);
    }

    /** Create the two extra flow fields needed by the player-side AI director. */
    public initPlayerAIFlowFields() {
        this.playerAIFlowField = new FlowField(this.nextFfId++, this.cols, this.rows, 20, this.globalCostField);
        this.playerAIFlankFlowField = new FlowField(this.nextFfId++, this.cols, this.rows, 20, this.globalCostField);
    }

    /**
     * Computes `ff` towards `targets`, synchronously, so the result is part of
     * the deterministic simulation (the name is kept for existing callers; it
     * no longer uses a worker). Skips the work when neither the targets nor
     * the cost field changed since this field was last computed, since the AI
     * re-issues the same targets every decision cycle.
     */
    public generateFlowFieldWorker(ff: FlowField, targets: FlowFieldTarget[]) {
        const targetsKey = targets.map(t => `${t.col},${t.row}`).join(';');
        const last = this.lastComputed.get(ff.id);
        if (last && last.costVersion === this.costVersion && last.targetsKey === targetsKey) return;
        computeFlowField(ff, this.globalCostField, targets);
        this.lastComputed.set(ff.id, { costVersion: this.costVersion, targetsKey });
    }

    public updateStaticFlowFields() {
        const playerBaseTargets: {col: number, row: number}[] = [];
        const enemyBaseTargets: {col: number, row: number}[] = [];

        const dense = ActiveEntities.dense;
        const count = ActiveEntities.count;
        for (let idx = 0; idx < count; idx++) {
            const i = dense[idx];
            if ((Masks[i] & ComponentMask.Faction) !== 0 && UnitType[i] === 5) {
                const target = {
                    col: Math.floor(Transform.x[i] / 20),
                    row: Math.floor(Transform.y[i] / 20)
                };
                if (Faction[i] === 0) playerBaseTargets.push(target);
                else enemyBaseTargets.push(target);
            }
        }
        
        if (playerBaseTargets.length > 0) this.generateFlowFieldWorker(this.baseFlowField, playerBaseTargets);
        if (enemyBaseTargets.length > 0) this.generateFlowFieldWorker(this.enemyBaseFlowField, enemyBaseTargets);

        const resourceTargets = this.game.mapManager.resourceNodes.map(r => ({
            col: Math.floor(r.x / 20),
            row: Math.floor(r.y / 20)
        }));
        this.generateFlowFieldWorker(this.resourceFlowField, resourceTargets);

        const treeTargets = this.game.mapManager.treeNodes.map(r => ({
            col: Math.floor(r.x / 20),
            row: Math.floor(r.y / 20)
        }));
        this.generateFlowFieldWorker(this.treeFlowField, treeTargets);

        const stoneTargets = this.game.mapManager.stoneNodes.map(r => ({
            col: Math.floor(r.x / 20),
            row: Math.floor(r.y / 20)
        }));
        this.generateFlowFieldWorker(this.stoneFlowField, stoneTargets);
    }

    /**
     * Call after writing globalCostField directly (map setup, water freezing),
     * so cached flow fields are recomputed on their next request.
     */
    public markCostFieldChanged() {
        this.costVersion++;
    }

    public toggleObstacle(col: number, row: number, state: boolean) {
        if (col >= 0 && col < this.cols && row >= 0 && row < this.rows) {
            const idx = row * this.cols + col;
            const cost = state ? IMPASSABLE_COST : 1;
            if (this.globalCostField[idx] !== cost) {
                this.globalCostField[idx] = cost;
                this.costVersion++;
            }
        }
    }
}
