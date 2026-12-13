import { afterEach, describe, expect, it } from 'vitest';
import { ECS } from '../../ecs/ECS';
import { ComponentMask, Masks, Transform, WorkerState, WorkerTargetEntity } from '../../ecs/Components';
import { OrderCommandHandler } from '../OrderCommandHandler';
import type { Game } from '../../Game';

const created: number[] = [];

function setup() {
    const ecs = new ECS();
    const handler = new OrderCommandHandler({ ecs } as unknown as Game);
    const marker = (x: number, y: number) => {
        const id = ecs.createEntity(ComponentMask.Transform);
        created.push(id);
        Transform.x[id] = x;
        Transform.y[id] = y;
        handler.possessMarkers.set(id, { x: Transform.x[id], y: Transform.y[id] });
        return id;
    };
    return { ecs, handler, marker };
}

afterEach(() => {
    for (const id of created) {
        Masks[id] = 0;
        WorkerState[id] = 0;
        WorkerTargetEntity[id] = 0;
    }
    created.length = 0;
});

describe('OrderCommandHandler possess markers', () => {
    it('destroys an orphaned marker and keeps one a possessing sprite still targets', () => {
        const { ecs, handler, marker } = setup();
        const orphan = marker(10, 10);
        const used = marker(20, 20);
        const sprite = ecs.createEntity(ComponentMask.Transform);
        created.push(sprite);
        WorkerState[sprite] = 8;
        WorkerTargetEntity[sprite] = used;

        handler.sweepPossessMarkers();

        expect(Masks[orphan]).toBe(0);
        expect(handler.possessMarkers.has(orphan)).toBe(false);
        expect(Masks[used]).toBe(ComponentMask.Transform);
        expect(handler.possessMarkers.has(used)).toBe(true);
    });

    it('forgets a recycled id without destroying the new entity', () => {
        const { handler, marker } = setup();
        const id = marker(30, 30);
        // The marker was destroyed elsewhere and its slot reused by a unit.
        Masks[id] = ComponentMask.Transform | ComponentMask.Faction;

        handler.sweepPossessMarkers();

        expect(handler.possessMarkers.has(id)).toBe(false);
        expect(Masks[id]).toBe(ComponentMask.Transform | ComponentMask.Faction);
    });
});
