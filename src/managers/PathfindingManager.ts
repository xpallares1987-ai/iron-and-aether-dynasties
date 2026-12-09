import { FlowField } from '../pathfinding/FlowField';
import FlowFieldWorkerUrl from '../pathfinding/FlowFieldWorker?worker&url';
import { Game } from '../Game';
import { Masks, ComponentMask, Faction, UnitType, MAX_ENTITIES, Transform } from '../ecs/Components';
export class PathfindingManager {
    private game: Game;
    private worker: Worker;
    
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
    private cols = 0;
    private rows = 0;

    constructor(game: Game, cols: number, rows: number) {
        this.game = game;
        this.cols = cols;
        this.rows = rows;
        
        const size = this.cols * this.rows;
        const costFieldBuffer = new SharedArrayBuffer(size);
        this.globalCostField = new Uint8Array(costFieldBuffer);
        this.globalCostField.fill(1); 
        
        this.worker = new Worker(FlowFieldWorkerUrl, { type: 'module' });
        this.worker.postMessage({
            type: 'initCostField',
            costFieldBuffer: this.globalCostField.buffer,
            cols: this.cols,
            rows: this.rows
        });
        
        for (let i = 0; i < 10; i++) {
            const ff = new FlowField(this.nextFfId++, this.cols, this.rows, 20, this.globalCostField);
            this.playerSquadFlowFields.push(ff);
            this.registerWorkerFlowField(ff);
        }
        
        this.enemyFlowField = new FlowField(this.nextFfId++, this.cols, this.rows, 20, this.globalCostField);
        this.registerWorkerFlowField(this.enemyFlowField);
        this.enemyFlankFlowField = new FlowField(this.nextFfId++, this.cols, this.rows, 20, this.globalCostField);
        this.registerWorkerFlowField(this.enemyFlankFlowField);
        
        this.resourceFlowField = new FlowField(this.nextFfId++, this.cols, this.rows, 20, this.globalCostField);
        this.registerWorkerFlowField(this.resourceFlowField);
        
        this.treeFlowField = new FlowField(this.nextFfId++, this.cols, this.rows, 20, this.globalCostField);
        this.registerWorkerFlowField(this.treeFlowField);
        
        this.stoneFlowField = new FlowField(this.nextFfId++, this.cols, this.rows, 20, this.globalCostField);
        this.registerWorkerFlowField(this.stoneFlowField);
        
        this.baseFlowField = new FlowField(this.nextFfId++, this.cols, this.rows, 20, this.globalCostField);
        this.registerWorkerFlowField(this.baseFlowField);
        
        this.enemyBaseFlowField = new FlowField(this.nextFfId++, this.cols, this.rows, 20, this.globalCostField);
        this.registerWorkerFlowField(this.enemyBaseFlowField);
    }

    private registerWorkerFlowField(ff: FlowField) {
        this.worker.postMessage({
            type: 'registerFlowField',
            id: ff.id,
            cols: ff.cols,
            rows: ff.rows,
            integrationBuffer: ff.integrationField.buffer,
            flowXBuffer: ff.flowFieldX.buffer,
            flowYBuffer: ff.flowFieldY.buffer
        });
    }

    /** Create the two extra flow fields needed by the player-side AI director. */
    public initPlayerAIFlowFields() {
        this.playerAIFlowField = new FlowField(this.nextFfId++, this.cols, this.rows, 20, this.globalCostField);
        this.registerWorkerFlowField(this.playerAIFlowField);
        this.playerAIFlankFlowField = new FlowField(this.nextFfId++, this.cols, this.rows, 20, this.globalCostField);
        this.registerWorkerFlowField(this.playerAIFlankFlowField);
    }

    public generateFlowFieldWorker(ff: FlowField, targets: {col: number, row: number}[]) {
        this.worker.postMessage({
            type: 'generate',
            id: ff.id,
            targets
        });
    }

    public updateStaticFlowFields() {
        const playerBaseTargets: {col: number, row: number}[] = [];
        const enemyBaseTargets: {col: number, row: number}[] = [];

        for (let i = 0; i < MAX_ENTITIES; i++) {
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

    public toggleObstacle(col: number, row: number, state: boolean) {
        if (col >= 0 && col < this.cols && row >= 0 && row < this.rows) {
            const idx = row * this.cols + col;
            // Assuming default grass cost is 2, dirt is 1, water is 255
            this.globalCostField[idx] = state ? 255 : 1; 
        }
    }
}
