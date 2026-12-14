import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../systems/passes/DiplomacyAurasPass', () => ({
    updateDiplomacyAndAurasPass: vi.fn(),
}));

import { combatSystem } from '../systems/CombatSystem';
import { updateDiplomacyAndAurasPass } from '../systems/passes/DiplomacyAurasPass';
import { ActiveEntities, Combat, ComponentMask, Masks, PoisonedBuildings } from '../Components';

/** Callable, infinitely chainable stub so unrelated ctx services are harmless no-ops. */
function stub(): any {
    const fn = () => stub();
    return new Proxy(fn, { get: (_t, p) => (p === Symbol.toPrimitive ? () => 0 : stub()) });
}

function makeCtx(dt: number): any {
    const known: Record<string, unknown> = {
        dt,
        playerFaction: 0,
        aiFaction: 1,
        grid: { query: () => [] },
    };
    return new Proxy(known, { get: (t, p: string) => (p in t ? t[p] : stub()) });
}

// Entity ids far from anything other suites touch.
const IDS = [9001, 9002, 9003, 9004, 9005];
const BUILDING = 9010;

describe('combatSystem global passes', () => {
    beforeEach(() => {
        vi.mocked(updateDiplomacyAndAurasPass).mockClear();
        // Live entities without a Transform: they are iterated but skip the per-entity body.
        IDS.forEach((id, k) => { ActiveEntities.dense[k] = id; Masks[id] = ComponentMask.Combat; Combat.hp[id] = 100; });
        ActiveEntities.count = IDS.length;
        Masks[BUILDING] = ComponentMask.Combat;
        Combat.hp[BUILDING] = 500;
    });

    afterEach(() => {
        for (const id of [...IDS, BUILDING]) { Masks[id] = 0; Combat.hp[id] = 0; }
        ActiveEntities.count = 0;
        PoisonedBuildings.length = 0;
    });

    it('runs the diplomacy pass once per tick, not once per live entity', () => {
        combatSystem(makeCtx(0.1));
        expect(updateDiplomacyAndAurasPass).toHaveBeenCalledTimes(1);
    });

    it('advances global timers by dt exactly once per tick', () => {
        PoisonedBuildings.push({ entityId: BUILDING, faction: 0, timer: 10, dps: 5 });
        combatSystem(makeCtx(0.1));
        expect(PoisonedBuildings[0].timer).toBeCloseTo(9.9, 5);
    });
});
