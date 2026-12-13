import { describe, it, expect } from 'vitest';
import { resetMatchGlobals, MATCH_GLOBAL_NAMES } from '../matchGlobals';
import { ECS } from '../ECS';
import {
    CommanderState, TowerDefenseState, ActiveCraters, ActiveObserverWards, GroundItems,
    Garrison, HeroInventory, TransitTubeGarrison, GlobalEspionageTech, MoraleState,
    ActiveEntities, ComponentMask, Combat,
} from '../Components';

describe('resetMatchGlobals (audit C7)', () => {
    it('covers the match-wide exports and skips constants and ECS bookkeeping', () => {
        expect(MATCH_GLOBAL_NAMES).toContain('CommanderState');
        expect(MATCH_GLOBAL_NAMES).toContain('TowerDefenseState');
        expect(MATCH_GLOBAL_NAMES).toContain('Garrison');
        expect(MATCH_GLOBAL_NAMES).not.toContain('ComponentMask');
        expect(MATCH_GLOBAL_NAMES).not.toContain('ActiveEntities');
        expect(MATCH_GLOBAL_NAMES).not.toContain('Masks');
    });

    it('restores leftovers from a previous match in place', () => {
        const energy = CommanderState.energy;
        const craters = ActiveCraters.craters;
        CommanderState.energy[1] = 180;
        TowerDefenseState.lives = 3;
        TowerDefenseState.isTDMode = true;
        craters.push({} as never);
        ActiveObserverWards.nextId = 42;
        GroundItems.push({} as never);
        Garrison.set(7, [1, 2]);
        HeroInventory.set(9, []);
        TransitTubeGarrison[5].push(11);
        GlobalEspionageTech.ai.deepCover = true;

        resetMatchGlobals();

        expect(CommanderState.energy).toBe(energy);       // same object
        expect(CommanderState.energy[1]).toBe(0);
        expect(TowerDefenseState.lives).toBe(20);
        expect(TowerDefenseState.isTDMode).toBe(false);
        expect(ActiveCraters.craters).toBe(craters);
        expect(craters.length).toBe(0);
        expect(ActiveObserverWards.nextId).toBe(0);
        expect(GroundItems.length).toBe(0);
        expect(Garrison.size).toBe(0);
        expect(HeroInventory.size).toBe(0);
        expect(TransitTubeGarrison[5].length).toBe(0);
        expect(GlobalEspionageTech.ai.deepCover).toBe(false);
    });

    it('leaves per-entity columns and constants alone', () => {
        Combat.hp[3] = 77;
        const mask = ComponentMask.Transform;
        resetMatchGlobals();
        expect(Combat.hp[3]).toBe(77);
        expect(ComponentMask.Transform).toBe(mask);
        expect(ActiveEntities.dense).toBeInstanceOf(Int32Array);
    });
});

describe('new entities spawn with full morale (block 5 regression)', () => {
    it('morale and maxMorale default to 100 on a recycled ID', () => {
        const ecs = new ECS();
        ecs.reset();
        const a = ecs.createEntity(1);
        MoraleState.morale[a] = 5;
        MoraleState.isRouting[a] = 1;
        ecs.destroyEntity(a);
        const b = ecs.createEntity(1);
        expect(b).toBe(a);
        expect(MoraleState.morale[b]).toBe(100);
        expect(MoraleState.maxMorale[b]).toBe(100);
        expect(MoraleState.isRouting[b]).toBe(0);
    });
});
