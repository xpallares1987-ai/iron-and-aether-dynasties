import { describe, it, expect, beforeEach } from 'vitest';
import { ProductionQueueStore, type ProductionQueueItem } from '../productionQueues';
import { ECS } from '../../ecs/ECS';
import { Combat } from '../../ecs/Components';

function item(name: string, gold: number): ProductionQueueItem {
    return { id: name, unitName: name, faction: 0, trainTime: 5, progress: 0, costs: { gold, wood: 0, stone: 0, food: 0 } };
}

describe('ProductionQueueStore (audit: queues tied to entity generation)', () => {
    let ecs: ECS;
    let refunded: ProductionQueueItem[];
    let store: ProductionQueueStore;

    beforeEach(() => {
        ecs = new ECS();
        ecs.reset();
        refunded = [];
        store = new ProductionQueueStore(ecs, i => refunded.push(i));
    });

    const spawnBuilding = () => {
        const id = ecs.createEntity(1);
        Combat.hp[id] = 500;
        return id;
    };

    it('keeps the queue of a living building', () => {
        const b = spawnBuilding();
        store.get(b).push(item('Fighter', 60));
        expect(store.releaseIfStale(b)).toBe(false);
        expect(store.get(b).length).toBe(1);
        expect(refunded).toEqual([]);
    });

    it('refunds the waiting units when the building is destroyed', () => {
        const b = spawnBuilding();
        store.get(b).push(item('Fighter', 60), item('Archer', 80));
        ecs.destroyEntity(b);
        expect(store.releaseIfStale(b)).toBe(true);
        expect(refunded.map(i => i.unitName)).toEqual(['Fighter', 'Archer']);
        expect(store.queues.has(b)).toBe(false);
    });

    it('refunds when the building is at 0 hp but not yet removed', () => {
        const b = spawnBuilding();
        store.get(b).push(item('Fighter', 60));
        Combat.hp[b] = 0;
        expect(store.releaseIfStale(b)).toBe(true);
        expect(refunded.length).toBe(1);
    });

    it('a recycled ID does not inherit the previous building queue', () => {
        const b = spawnBuilding();
        store.get(b).push(item('Knight', 150));
        ecs.destroyEntity(b);
        const reused = spawnBuilding();
        expect(reused).toBe(b);
        // The new entity is alive, but its generation differs from the queue's.
        const queue = store.get(reused);
        expect(queue).toEqual([]);
        expect(refunded.map(i => i.unitName)).toEqual(['Knight']);
    });

    it('clear() drops every queue without refunding', () => {
        const b = spawnBuilding();
        store.get(b).push(item('Fighter', 60));
        store.clear();
        expect(store.queues.size).toBe(0);
        expect(refunded).toEqual([]);
    });
});
