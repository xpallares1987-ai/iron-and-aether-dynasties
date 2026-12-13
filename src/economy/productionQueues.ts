import { Masks, Combat } from '../ecs/Components';

export interface ProductionQueueItem {
    id: string;
    unitName: string;
    faction: number;
    trainTime: number;
    progress: number;
    costs: { gold: number, wood: number, stone: number, food: number };
}

/**
 * Production queues keyed by building entity ID, each tied to the entity generation it
 * was created for (see ECS.getGeneration). When the building dies, or its ID is
 * recycled for another entity, the queue is released and every waiting unit is refunded,
 * so resources are never lost and a new entity never inherits someone else's queue.
 */
export class ProductionQueueStore {
    public readonly queues: Map<number, ProductionQueueItem[]> = new Map();
    private readonly generations: Map<number, number> = new Map();
    private readonly ecs: { getGeneration(id: number): number };
    private readonly refund: (item: ProductionQueueItem) => void;

    constructor(ecs: { getGeneration(id: number): number }, refund: (item: ProductionQueueItem) => void) {
        this.ecs = ecs;
        this.refund = refund;
    }

    /** The queue of a living building, created empty on first use. */
    public get(buildingId: number): ProductionQueueItem[] {
        this.releaseIfStale(buildingId);
        let queue = this.queues.get(buildingId);
        if (!queue) {
            queue = [];
            this.queues.set(buildingId, queue);
            this.generations.set(buildingId, this.ecs.getGeneration(buildingId));
        }
        return queue;
    }

    /** Releases (and refunds) the queue if its building is gone. Returns true if released. */
    public releaseIfStale(buildingId: number): boolean {
        const queue = this.queues.get(buildingId);
        if (!queue) return false;
        const alive = Masks[buildingId] !== 0 && Combat.hp[buildingId] > 0
            && this.generations.get(buildingId) === this.ecs.getGeneration(buildingId);
        if (alive) return false;
        for (const item of queue) this.refund(item);
        this.queues.delete(buildingId);
        this.generations.delete(buildingId);
        return true;
    }

    /** Drops every queue without refunds (new match: resources are reset anyway). */
    public clear(): void {
        this.queues.clear();
        this.generations.clear();
    }
}
