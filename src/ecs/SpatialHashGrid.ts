export class SpatialHashGrid {
    public head: Int32Array;
    public next: Int32Array;
    public cols: number;
    public rows: number;
    public cellSize: number;
    public maxEntities: number;

    constructor(cols: number, rows: number, cellSize: number, maxEntities: number) {
        this.cols = cols;
        this.rows = rows;
        this.cellSize = cellSize;
        this.maxEntities = maxEntities;
        this.head = new Int32Array(cols * rows);
        this.next = new Int32Array(maxEntities);
        this.clear();
    }

    clear() {
        this.head.fill(-1);
    }

    insert(entityId: number, x: number, y: number) {
        const col = Math.floor(x / this.cellSize);
        const row = Math.floor(y / this.cellSize);

        if (col >= 0 && col < this.cols && row >= 0 && row < this.rows) {
            const index = row * this.cols + col;
            this.next[entityId] = this.head[index];
            this.head[index] = entityId;
        }
    }

    query(x: number, y: number, radius: number): number[] {
        const results: number[] = [];
        const minCol = Math.max(0, Math.floor((x - radius) / this.cellSize));
        const maxCol = Math.min(this.cols - 1, Math.floor((x + radius) / this.cellSize));
        const minRow = Math.max(0, Math.floor((y - radius) / this.cellSize));
        const maxRow = Math.min(this.rows - 1, Math.floor((y + radius) / this.cellSize));

        for (let r = minRow; r <= maxRow; r++) {
            for (let c = minCol; c <= maxCol; c++) {
                let id = this.head[r * this.cols + c];
                while (id !== -1) {
                    results.push(id);
                    id = this.next[id];
                }
            }
        }
        return results;
    }
}
