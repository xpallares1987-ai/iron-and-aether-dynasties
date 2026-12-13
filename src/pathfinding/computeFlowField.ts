/** Grid cell coordinates of a flow-field target. */
export interface FlowFieldTarget {
    col: number;
    row: number;
}

/** The arrays a flow field computation writes into. */
export interface FlowFieldBuffers {
    cols: number;
    rows: number;
    integrationField: Uint16Array;
    flowFieldX: Float32Array;
    flowFieldY: Float32Array;
}

/** Cost value that marks an impassable cell. */
export const IMPASSABLE_COST = 255;
const UNREACHED = 65535;

/**
 * Fills `ff` with a flow field towards `targets` over `costField`.
 *
 * Integration field: a Dijkstra-style relaxation from every target over the
 * 8 neighbours, summing the entered cell's cost (impassable cells skipped).
 * Flow field: each passable cell points (unit vector) at its neighbour with
 * the lowest integration value; impassable and unreached-only cells get 0.
 *
 * Synchronous and pure (same inputs, same output), so it is safe to run
 * inside the lockstep simulation: every peer computes the same field on the
 * same tick. It used to run in a worker, whose results arrived at
 * timing-dependent ticks and made multiplayer and replays diverge.
 */
export function computeFlowField(ff: FlowFieldBuffers, costField: Uint8Array, targets: readonly FlowFieldTarget[]): void {
    const { cols, rows, integrationField, flowFieldX, flowFieldY } = ff;
    integrationField.fill(UNREACHED);
    const queue: number[] = [];

    for (const t of targets) {
        const col = Math.trunc(Number(t.col)), row = Math.trunc(Number(t.row));
        if (!(col >= 0 && col < cols && row >= 0 && row < rows)) continue;
        const targetIdx = row * cols + col;
        integrationField[targetIdx] = 0;
        queue.push(targetIdx);
    }

    let head = 0;
    while (head < queue.length) {
        const curr = queue[head++];
        const cCol = curr % cols;
        const cRow = Math.floor(curr / cols);
        for (let dy = -1; dy <= 1; dy++) {
            for (let dx = -1; dx <= 1; dx++) {
                if (dx === 0 && dy === 0) continue;
                const nc = cCol + dx;
                const nr = cRow + dy;
                if (nc < 0 || nc >= cols || nr < 0 || nr >= rows) continue;
                const n = nr * cols + nc;
                const cost = costField[n];
                if (cost === IMPASSABLE_COST) continue;
                const newIntegration = integrationField[curr] + cost;
                if (newIntegration < integrationField[n]) {
                    integrationField[n] = newIntegration;
                    queue.push(n);
                }
            }
        }
    }

    for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
            const idx = r * cols + c;
            if (costField[idx] === IMPASSABLE_COST) {
                flowFieldX[idx] = 0;
                flowFieldY[idx] = 0;
                continue;
            }
            let minInt = UNREACHED;
            let minDx = 0;
            let minDy = 0;
            for (let dy = -1; dy <= 1; dy++) {
                for (let dx = -1; dx <= 1; dx++) {
                    if (dx === 0 && dy === 0) continue;
                    const nc = c + dx;
                    const nr = r + dy;
                    if (nc < 0 || nc >= cols || nr < 0 || nr >= rows) continue;
                    const nIdx = nr * cols + nc;
                    if (integrationField[nIdx] < minInt) {
                        minInt = integrationField[nIdx];
                        minDx = dx;
                        minDy = dy;
                    }
                }
            }
            const len = Math.sqrt(minDx * minDx + minDy * minDy);
            if (len > 0) {
                flowFieldX[idx] = -minDx / len;
                flowFieldY[idx] = -minDy / len;
            } else {
                flowFieldX[idx] = 0;
                flowFieldY[idx] = 0;
            }
        }
    }
}
