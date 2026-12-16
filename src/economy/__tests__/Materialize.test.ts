import { afterEach, describe, expect, it } from 'vitest';
import { ActiveEntities, MaterializeTimer, MaterializeTotal } from '../../ecs/Components';
import {
    isMaterializing, materialize, materializeFraction, MATERIALIZE_SECONDS, tickMaterializing,
} from '../Materialize';

const A = 300;
const B = 301;

function activate(...ids: number[]) {
    ActiveEntities.count = 0;
    for (const id of ids) ActiveEntities.dense[ActiveEntities.count++] = id;
}

afterEach(() => {
    for (const id of [A, B]) { MaterializeTimer[id] = 0; MaterializeTotal[id] = 0; }
    ActiveEntities.count = 0;
});

describe('Materialize', () => {
    it('every way of bringing a unit in takes time, heroes and elites the longest', () => {
        for (const s of Object.values(MATERIALIZE_SECONDS)) expect(s).toBeGreaterThan(0);
        expect(MATERIALIZE_SECONDS.hero).toBeGreaterThan(MATERIALIZE_SECONDS.hiredUnit);
        expect(MATERIALIZE_SECONDS.eliteUnit).toBeGreaterThan(MATERIALIZE_SECONDS.hiredUnit);
        expect(MATERIALIZE_SECONDS.spellSummon).toBeLessThan(MATERIALIZE_SECONDS.reinforcement);
    });

    it('a materialized unit is not ready until its time has passed', () => {
        activate(A);
        expect(materialize(A, 'hiredUnit')).toBe(A);
        expect(isMaterializing(A)).toBe(true);
        expect(materializeFraction(A)).toBe(0);

        tickMaterializing(MATERIALIZE_SECONDS.hiredUnit / 2);
        expect(isMaterializing(A)).toBe(true);
        expect(materializeFraction(A)).toBeCloseTo(0.5, 5);

        tickMaterializing(MATERIALIZE_SECONDS.hiredUnit / 2 + 0.01);
        expect(isMaterializing(A)).toBe(false);
        expect(materializeFraction(A)).toBe(1);
        expect(MaterializeTotal[A]).toBe(0);
    });

    it('accepts an explicit duration and ignores failed spawns and zero times', () => {
        activate(A, B);
        expect(materialize(-1, 'hero')).toBe(-1);
        materialize(A, 0);
        expect(isMaterializing(A)).toBe(false);
        materialize(B, 3);
        expect(MaterializeTimer[B]).toBe(3);
    });

    it('only ticks active entities, so freed ids keep no stale timer running', () => {
        activate(A);
        materialize(A, 4);
        materialize(B, 4);
        tickMaterializing(1);
        expect(MaterializeTimer[A]).toBeCloseTo(3, 5);
        expect(MaterializeTimer[B]).toBe(4);
    });
});
