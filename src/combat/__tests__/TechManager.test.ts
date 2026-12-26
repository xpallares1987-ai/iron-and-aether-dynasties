import { describe, it, expect, beforeEach, vi } from 'vitest';
import { TechManager } from '../TechManager';
import { createTechState, researchCost, recordResearch, techFor, NO_TECH, type TechState } from '../TechState';
import { canAffordFor, spendFor, refundFor, type ResourcePoolHolder } from '../../economy/ResourcePools';
import type { Game } from '../../Game';
import type { CombatManager } from '../../managers/CombatManager';
import { Masks, ComponentMask, UnitType, Faction, Combat, Transform, ActiveEntities } from '../../ecs/Components';

/** A fake Game with real pool rules and real per-faction tech state. */
function fakeGame(localPlayerIndex = 0) {
    const p: ResourcePoolHolder = { resources: 1000, wood: 500, stone: 300, food: 200, aiResources: 1000, aiWood: 500, aiStone: 300, aiFood: 200 };
    const tech: [TechState, TechState] = [createTechState(), createTechState()];
    return Object.assign(p, {
        tech,
        localPlayerIndex,
        playerFaction: 'Orcs' as const,
        aiFaction: 'Humans' as const,
        canAffordFor: (f: number, c: object) => canAffordFor(p, f, c),
        spendFor: (f: number, c: object) => spendFor(p, f, c),
        refundFor: (f: number, c: object) => refundFor(p, f, c),
        renderManager: { spawnDamageText: vi.fn() },
        audio: { playSpatial: vi.fn() },
    });
}

const HOST_KEEP = 4200, GUEST_KEEP = 4201, HOST_ARCHER = 4202, GUEST_ARCHER = 4203;

function place(id: number, faction: number, type: number, hp: number, range = 0) {
    Masks[id] = ComponentMask.Combat | ComponentMask.Transform;
    Faction[id] = faction; UnitType[id] = type;
    Combat.hp[id] = hp; Combat.maxHp[id] = hp; Combat.attackRange[id] = range;
    Transform.x[id] = 10; Transform.y[id] = 20;
    ActiveEntities.add(id);
}

describe('TechState', () => {
    it('prices Melee/Ranged/Armor from the faction level and one-off techs at a fixed price', () => {
        const s = createTechState();
        expect(researchCost(s, 'Melee')).toEqual({ gold: 100, wood: 50 });
        recordResearch(s, 'Melee');
        expect(s.Melee).toBe(1);
        expect(researchCost(s, 'Melee')).toEqual({ gold: 200, wood: 100 });
        recordResearch(s, 'Armor');
        expect(s.Armor).toBe(10);
        expect(researchCost(s, 'Armor')).toEqual({ gold: 300, wood: 200 });
        expect(researchCost(s, 'Gunpowder')).toEqual({ gold: 200, wood: 150 });
        recordResearch(s, 'Gunpowder');
        expect(s.Gunpowder).toBe(true);
    });

    it('gives factions other than 0 and 1 no tech', () => {
        const tech = [createTechState(), createTechState()];
        tech[1].BurningArrows = true;
        expect(techFor(tech, 1).BurningArrows).toBe(true);
        expect(techFor(tech, 0).BurningArrows).toBe(false);
        expect(techFor(tech, 2)).toBe(NO_TECH);
    });
});

describe('TechManager.researchUpgrade per faction', () => {
    let game: ReturnType<typeof fakeGame>;
    let combat: { spawnParticle: ReturnType<typeof vi.fn>; initCombatTypes: ReturnType<typeof vi.fn> };
    let tm: TechManager;

    beforeEach(() => {
        game = fakeGame(0);
        combat = { spawnParticle: vi.fn(), initCombatTypes: vi.fn() };
        tm = new TechManager(game as unknown as Game, combat as unknown as CombatManager);
        place(HOST_KEEP, 0, 4, 1000);
        place(GUEST_KEEP, 1, 4, 1000);
        place(HOST_ARCHER, 0, 2, 80, 150);
        place(GUEST_ARCHER, 1, 2, 80, 150);
    });

    it('player 1 pays from its own pools and only player 1 gets the level', () => {
        expect(tm.researchUpgrade('Melee', GUEST_KEEP, 1)).toBe(true);
        expect(game.aiResources).toBe(900);
        expect(game.aiWood).toBe(450);
        expect(game.resources).toBe(1000);
        expect(game.tech[1].Melee).toBe(1);
        expect(game.tech[0].Melee).toBe(0);
    });

    it('applies structure HP only to the researching faction and refuses a second purchase', () => {
        expect(tm.researchUpgrade('ReinforcedMasonry', GUEST_KEEP, 1)).toBe(true);
        expect(Combat.maxHp[GUEST_KEEP]).toBe(1400);
        expect(Combat.maxHp[HOST_KEEP]).toBe(1000);
        const gold = game.aiResources;
        expect(tm.researchUpgrade('ReinforcedMasonry', GUEST_KEEP, 1)).toBe(false);
        expect(game.aiResources).toBe(gold);
        expect(Combat.maxHp[GUEST_KEEP]).toBe(1400);
    });

    it('uses the race of the researching faction for Longbows', () => {
        expect(tm.researchUpgrade('HumanLongbows', GUEST_KEEP, 1)).toBe(true);
        expect(Combat.attackRange[GUEST_ARCHER]).toBe(180);
        expect(Combat.attackRange[HOST_ARCHER]).toBe(150);
        expect(game.tech[0].HumanLongbows).toBe(false);
    });

    it('charges nothing and records nothing when the faction cannot pay', () => {
        game.aiWood = 10;
        expect(tm.researchUpgrade('Gunpowder', GUEST_KEEP, 1)).toBe(false);
        expect(game.aiResources).toBe(1000);
        expect(game.tech[1].Gunpowder).toBe(false);
    });

    it('shows the local text only to the researcher but spawns particles on every peer', () => {
        tm.researchUpgrade('Ranged', GUEST_KEEP, 1);
        expect(combat.spawnParticle).toHaveBeenCalled();
        expect(game.renderManager.spawnDamageText).not.toHaveBeenCalled();
        expect(game.audio.playSpatial).not.toHaveBeenCalled();
        tm.researchUpgrade('Ranged', HOST_KEEP, 0);
        expect(game.renderManager.spawnDamageText).toHaveBeenCalledTimes(1);
    });

    it('rejects factions other than 0 and 1', () => {
        expect(tm.researchUpgrade('Melee', undefined, 2)).toBe(false);
        expect(game.aiResources).toBe(1000);
        expect(game.resources).toBe(1000);
    });
});
