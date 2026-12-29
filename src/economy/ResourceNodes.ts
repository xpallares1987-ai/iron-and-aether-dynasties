export type ResourceNodeKind = 'gold' | 'wood' | 'stone';
export type DepletionStage = 'full' | 'worn' | 'low' | 'depleted';

export interface ResourceNode {
    x: number;
    y: number;
    amount?: number;
    maxAmount?: number;
    lowAlertSent?: boolean;
    depleted?: boolean;
}

export const DEFAULT_NODE_RESERVES: Record<ResourceNodeKind, number> = {
    gold: 2400,
    wood: 1400,
    stone: 1800,
};

export const OPTIMAL_WORKERS_PER_NODE = 6;
export const LOW_RESERVE_THRESHOLD = 0.25;

export interface HarvestNodeResult {
    harvested: number;
    remaining: number;
    ratio: number;
    stage: DepletionStage;
    justCrossedLow: boolean;
    justDepleted: boolean;
}

export function ensureNodeReserves(nodes: ResourceNode[], kind: ResourceNodeKind): void {
    const defMax = DEFAULT_NODE_RESERVES[kind];
    for (let i = 0; i < nodes.length; i++) {
        const n = nodes[i];
        if (typeof n.maxAmount !== 'number' || n.maxAmount <= 0) {
            n.maxAmount = defMax;
        }
        if (typeof n.amount !== 'number') {
            n.amount = n.maxAmount;
        }
        n.depleted = n.amount <= 0;
    }
}

export function getNodeDepletionStage(node: ResourceNode, kind: ResourceNodeKind): DepletionStage {
    const max = node.maxAmount && node.maxAmount > 0 ? node.maxAmount : DEFAULT_NODE_RESERVES[kind];
    const amt = typeof node.amount === 'number' ? node.amount : max;
    if (amt <= 0 || node.depleted) return 'depleted';
    const ratio = amt / max;
    if (ratio <= LOW_RESERVE_THRESHOLD) return 'low';
    if (ratio <= 0.65) return 'worn';
    return 'full';
}

export function harvestFromNode(
    node: ResourceNode,
    kind: ResourceNodeKind,
    requestedAmount: number
): HarvestNodeResult {
    const max = node.maxAmount && node.maxAmount > 0 ? node.maxAmount : DEFAULT_NODE_RESERVES[kind];
    node.maxAmount = max;
    if (typeof node.amount !== 'number') {
        node.amount = max;
    }

    if (node.amount <= 0 || requestedAmount <= 0) {
        node.amount = 0;
        node.depleted = true;
        return {
            harvested: 0,
            remaining: 0,
            ratio: 0,
            stage: 'depleted',
            justCrossedLow: false,
            justDepleted: false,
        };
    }

    const prevRatio = node.amount / max;
    const harvested = Math.min(node.amount, requestedAmount);
    node.amount = Math.max(0, node.amount - harvested);
    const ratio = node.amount / max;
    const justDepleted = node.amount <= 0;
    if (justDepleted) {
        node.depleted = true;
    }

    const justCrossedLow = !justDepleted && !node.lowAlertSent && prevRatio > LOW_RESERVE_THRESHOLD && ratio <= LOW_RESERVE_THRESHOLD;
    if (justCrossedLow) {
        node.lowAlertSent = true;
    }

    return {
        harvested,
        remaining: node.amount,
        ratio,
        stage: getNodeDepletionStage(node, kind),
        justCrossedLow,
        justDepleted,
    };
}

export function findNearestActiveNode(
    nodes: ResourceNode[],
    x: number,
    y: number,
    exclude?: ResourceNode
): ResourceNode | null {
    let best: ResourceNode | null = null;
    let bestDistSq = Infinity;
    for (let i = 0; i < nodes.length; i++) {
        const n = nodes[i];
        if (n === exclude) continue;
        if (n.depleted || (typeof n.amount === 'number' && n.amount <= 0)) continue;
        const dx = n.x - x;
        const dy = n.y - y;
        const dSq = dx * dx + dy * dy;
        if (dSq < bestDistSq) {
            bestDistSq = dSq;
            best = n;
        }
    }
    return best;
}

export interface NodeSaturationSnapshot {
    node: ResourceNode;
    kind: ResourceNodeKind;
    assigned: number;
    optimal: number;
    oversaturated: boolean;
    stage: DepletionStage;
    remaining: number;
    maxAmount: number;
}

export interface RebalanceWorkerInput {
    id: number;
    x: number;
    y: number;
    workerState: number; // 0/1=gold, 2/3=wood, 4/5=stone, 6=build, 7=idle/other
    isMoving: boolean;
}

export interface WorkerReassignment {
    workerId: number;
    targetKind: ResourceNodeKind;
    targetState: 0 | 2 | 4;
    nodeX: number;
    nodeY: number;
}

/**
 * Pure deterministic worker rebalance planner.
 * Reassigns idle workers and surplus workers from oversaturated or depleted nodes
 * toward under-saturated active Gold, Wood, and Stone nodes.
 */
export function planWorkerRebalance(
    workers: RebalanceWorkerInput[],
    goldNodes: ResourceNode[],
    treeNodes: ResourceNode[],
    stoneNodes: ResourceNode[],
    optimalPerNode: number = OPTIMAL_WORKERS_PER_NODE
): WorkerReassignment[] {
    interface Slot {
        kind: ResourceNodeKind;
        state: 0 | 2 | 4;
        node: ResourceNode;
        assignedIds: number[];
    }

    const activeSlots: Slot[] = [];
    const addSlots = (nodes: ResourceNode[], kind: ResourceNodeKind, state: 0 | 2 | 4) => {
        for (const n of nodes) {
            if (n.depleted || (typeof n.amount === 'number' && n.amount <= 0)) continue;
            activeSlots.push({ kind, state, node: n, assignedIds: [] });
        }
    };
    addSlots(goldNodes, 'gold', 0);
    addSlots(treeNodes, 'wood', 2);
    addSlots(stoneNodes, 'stone', 4);

    if (activeSlots.length === 0) return [];

    const freeWorkers: RebalanceWorkerInput[] = [];
    for (const w of workers) {
        if (w.workerState === 6) continue; // Do not pull active builders off construction sites
        const isGatherState = w.workerState >= 0 && w.workerState <= 5;
        if (!isGatherState) {
            freeWorkers.push(w);
            continue;
        }
        const kind: ResourceNodeKind = (w.workerState === 0 || w.workerState === 1)
            ? 'gold'
            : (w.workerState === 2 || w.workerState === 3)
                ? 'wood'
                : 'stone';

        // Find closest active slot of the worker's current resource kind
        let bestSlot: Slot | null = null;
        let bestD2 = Infinity;
        for (const s of activeSlots) {
            if (s.kind !== kind) continue;
            const dx = w.x - s.node.x;
            const dy = w.y - s.node.y;
            const d2 = dx * dx + dy * dy;
            if (d2 < bestD2) {
                bestD2 = d2;
                bestSlot = s;
            }
        }

        if (!bestSlot) {
            // All nodes of this kind depleted — liberate worker for redistribution
            freeWorkers.push(w);
        } else {
            bestSlot.assignedIds.push(w.id);
        }
    }

    // Pull surplus workers from oversaturated slots (> optimalPerNode)
    const workerById = new Map<number, RebalanceWorkerInput>();
    for (const w of workers) workerById.set(w.id, w);

    for (const slot of activeSlots) {
        while (slot.assignedIds.length > optimalPerNode) {
            const overflowId = slot.assignedIds.pop()!;
            const w = workerById.get(overflowId);
            if (w) freeWorkers.push(w);
        }
    }

    // Also rebalance extreme imbalance (e.g. 5 on gold, 0 on wood) even when none are idle
    if (freeWorkers.length === 0 && activeSlots.length >= 2) {
        const sortedDesc = [...activeSlots].sort((a, b) => b.assignedIds.length - a.assignedIds.length);
        const heaviest = sortedDesc[0];
        const lightest = sortedDesc[sortedDesc.length - 1];
        if (heaviest.assignedIds.length - lightest.assignedIds.length >= 2) {
            const toMove = Math.floor((heaviest.assignedIds.length - lightest.assignedIds.length) / 2);
            for (let m = 0; m < toMove; m++) {
                const movedId = heaviest.assignedIds.pop();
                if (movedId !== undefined) {
                    const w = workerById.get(movedId);
                    if (w) freeWorkers.push(w);
                }
            }
        }
    }

    const plan: WorkerReassignment[] = [];
    for (const w of freeWorkers) {
        // Choose under-saturated slot with lowest saturation count, tie-breaking by nearest distance
        let targetSlot: Slot | null = null;
        let bestScore = Infinity;
        for (const s of activeSlots) {
            const dist = Math.hypot(w.x - s.node.x, w.y - s.node.y);
            const overPenalty = s.assignedIds.length >= optimalPerNode ? 10000 : 0;
            const score = overPenalty + s.assignedIds.length * 450 + dist;
            if (score < bestScore) {
                bestScore = score;
                targetSlot = s;
            }
        }
        if (!targetSlot) break;
        targetSlot.assignedIds.push(w.id);
        plan.push({
            workerId: w.id,
            targetKind: targetSlot.kind,
            targetState: targetSlot.state,
            nodeX: targetSlot.node.x,
            nodeY: targetSlot.node.y,
        });
    }

    return plan;
}
