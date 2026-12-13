import { describe, it, expect } from 'vitest';
import { ECS } from '../ECS';
import { ENTITY_COLUMNS } from '../componentColumns';
import {
    Combat, UnitType, Faction, GarrisonedIn, HeroProgression, NavalCombatState,
    TransitTubeGarrison, Masks, MAX_ENTITIES,
} from '../Components';

describe('ECS ID recycling (audit C11)', () => {
    it('registers the per-entity columns of Components.ts', () => {
        expect(ENTITY_COLUMNS.length).toBeGreaterThan(100);
        const cols = ENTITY_COLUMNS.map(c => c.column);
        expect(cols).toContain(UnitType);
        expect(cols).toContain(Combat.hp);
        expect(cols).not.toContain(Masks);
        for (const c of ENTITY_COLUMNS) expect(c.column.length).toBe(MAX_ENTITIES);
    });

    it('a recycled ID starts from the column defaults, not the previous entity', () => {
        const ecs = new ECS();
        ecs.reset();
        const a = ecs.createEntity(1);
        UnitType[a] = 261; Faction[a] = 1; Combat.hp[a] = 999;
        GarrisonedIn[a] = 42; HeroProgression.level[a] = 7;
        NavalCombatState.sailIntegrity[a] = 3;
        TransitTubeGarrison[a].push(5);
        ecs.destroyEntity(a);

        const b = ecs.createEntity(1);
        expect(b).toBe(a);
        expect(UnitType[b]).toBe(0);
        expect(Faction[b]).toBe(0);
        expect(Combat.hp[b]).toBe(0);
        expect(GarrisonedIn[b]).toBe(-1);
        expect(HeroProgression.level[b]).toBe(HeroProgression.level[MAX_ENTITIES - 1]);
        expect(NavalCombatState.sailIntegrity[b]).toBe(100);
        expect(TransitTubeGarrison[b]).toEqual([]);
        ecs.reset();
    });
});
