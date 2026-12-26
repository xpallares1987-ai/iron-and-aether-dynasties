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

    /**
     * Zero-allocation spatial lookup: writes all entity IDs in cells overlapping
     * `[x - radius, x + radius] x [y - radius, y + radius]` into `out` and returns the count.
     */
    queryInto(x: number, y: number, radius: number, out: Int32Array): number {
        const invCell = 1 / this.cellSize;
        const minCol = Math.max(0, Math.floor((x - radius) * invCell));
        const maxCol = Math.min(this.cols - 1, Math.floor((x + radius) * invCell));
        const minRow = Math.max(0, Math.floor((y - radius) * invCell));
        const maxRow = Math.min(this.rows - 1, Math.floor((y + radius) * invCell));

        const head = this.head;
        const next = this.next;
        const cols = this.cols;
        const maxOut = out.length;
        let count = 0;

        for (let r = minRow; r <= maxRow; r++) {
            const rowOffset = r * cols;
            for (let c = minCol; c <= maxCol; c++) {
                let id = head[rowOffset + c];
                while (id !== -1) {
                    if (count < maxOut) {
                        out[count++] = id;
                    }
                    id = next[id];
                }
            }
        }
        return count;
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
