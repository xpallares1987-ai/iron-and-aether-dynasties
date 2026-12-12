// @ts-nocheck
const flowFields = new Map<number, {
    integrationField: Uint16Array,
    flowFieldX: Float32Array,
    flowFieldY: Float32Array,
    cols: number,
    rows: number,
    currentTargets: {col: number, row: number}[]
}>();

let globalCostField: Uint8Array | null = null;
let mapCols = 0;
let mapRows = 0;

self.onmessage = (e) => {
    const data = e.data;
    
    if (data.type === 'initCostField') {
        globalCostField = new Uint8Array(data.costFieldBuffer);
        mapCols = data.cols;
        mapRows = data.rows;
    } 
    else if (data.type === 'registerFlowField') {
        flowFields.set(data.id, {
            integrationField: new Uint16Array(data.integrationBuffer),
            flowFieldX: new Float32Array(data.flowXBuffer),
            flowFieldY: new Float32Array(data.flowYBuffer),
            cols: data.cols,
            rows: data.rows,
            currentTargets: []
        });
    }
    else if (data.type === 'generate') {
        const ff = flowFields.get(data.id);
        if (ff && globalCostField) {
            ff.currentTargets = data.targets;
            recalculate(ff, globalCostField, data.targets);
        }
    }
    else if (data.type === 'regenerateAll') {
        if (globalCostField) {
            for (const ff of flowFields.values()) {
                if (ff.currentTargets && ff.currentTargets.length > 0) {
                    recalculate(ff, globalCostField, ff.currentTargets);
                }
            }
        }
    }
};

function recalculate(ff: any, costField: Uint8Array, targets: {col: number, row: number}[]) {
    ff.integrationField.fill(65535);
    const queue: number[] = [];
    
    for (const t of targets) {
        const col = Math.trunc(Number(t.col)), row = Math.trunc(Number(t.row));
        if (!(col >= 0 && col < ff.cols && row >= 0 && row < ff.rows)) continue;
        const targetIdx = row * ff.cols + col;
        ff.integrationField[targetIdx] = 0;
        queue.push(targetIdx);
    }

    // BFS
    let head = 0;
    while (head < queue.length) {
        const curr = queue[head++];
        const cCol = curr % ff.cols;
        const cRow = Math.floor(curr / ff.cols);

        // Get Neighbors inline for performance
        for (let dy = -1; dy <= 1; dy++) {
            for (let dx = -1; dx <= 1; dx++) {
                if (dx === 0 && dy === 0) continue;
                const nc = cCol + dx;
                const nr = cRow + dy;
                
                if (nc >= 0 && nc < ff.cols && nr >= 0 && nr < ff.rows) {
                    const n = nr * ff.cols + nc;
                    const cost = costField[n];
                    if (cost === 255) continue;
                    
                    const currentIntegration = ff.integrationField[curr];
                    const newIntegration = currentIntegration + cost;

                    if (newIntegration < ff.integrationField[n]) {
                        ff.integrationField[n] = newIntegration;
                        queue.push(n);
                    }
                }
            }
        }
    }

    // Vector Field Generation
    for (let r = 0; r < ff.rows; r++) {
        for (let c = 0; c < ff.cols; c++) {
            const idx = r * ff.cols + c;
            if (costField[idx] === 255) {
                ff.flowFieldX[idx] = 0;
                ff.flowFieldY[idx] = 0;
                continue;
            }

            let minInt = 65535;
            let minDx = 0;
            let minDy = 0;

            for (let dy = -1; dy <= 1; dy++) {
                for (let dx = -1; dx <= 1; dx++) {
                    if (dx === 0 && dy === 0) continue;
                    const nc = c + dx;
                    const nr = r + dy;
                    if (nc >= 0 && nc < ff.cols && nr >= 0 && nr < ff.rows) {
                        const nIdx = nr * ff.cols + nc;
                        if (ff.integrationField[nIdx] < minInt) {
                            minInt = ff.integrationField[nIdx];
                            minDx = dx;
                            minDy = dy;
                        }
                    }
                }
            }

            const len = Math.sqrt(minDx * minDx + minDy * minDy);
            if (len > 0) {
                ff.flowFieldX[idx] = -minDx / len;
                ff.flowFieldY[idx] = -minDy / len;
            } else {
                ff.flowFieldX[idx] = 0;
                ff.flowFieldY[idx] = 0;
            }
        }
    }
}

