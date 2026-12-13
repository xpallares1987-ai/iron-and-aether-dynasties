export class FlowField {
    public integrationField: Uint16Array;
    public flowFieldX: Float32Array;
    public flowFieldY: Float32Array;

    public id: number;
    public cols: number;
    public rows: number;
    public cellSize: number;
    public costField: Uint8Array;

    constructor(
        id: number,
        cols: number, 
        rows: number, 
        cellSize: number,
        costField: Uint8Array
    ) {
        this.id = id;
        this.cols = cols;
        this.rows = rows;
        this.cellSize = cellSize;
        this.costField = costField;
        const size = cols * rows;
        this.integrationField = new Uint16Array(size);
        this.flowFieldX = new Float32Array(size);
        this.flowFieldY = new Float32Array(size);
    }
}
