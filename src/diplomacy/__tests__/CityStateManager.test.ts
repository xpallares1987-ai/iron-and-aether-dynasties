import { afterEach, describe, expect, it, vi } from 'vitest';
import { CityStateManager } from '../CityStateManager';
import {
    ActiveEntities, CityStates, Combat, ComponentMask, Faction, Masks, Transform, UnitType,
    type CityStateData,
} from '../../ecs/Components';
import type { Game } from '../../Game';
import type { CombatManager } from '../../managers/CombatManager';

const CITY = 60;
const SOLDIER = 61;

function makeManager() {
    const game: any = {
        resources: 0, wood: 0, stone: 0,
        aiResources: 0, aiWood: 0, aiStone: 0,
        effectManager: { addShockwave: vi.fn() },
        renderManager: { spawnDamageText: vi.fn() },
        destroyEntity: vi.fn(),
    };
    const manager = new CityStateManager(game as Game, {} as CombatManager);
    const cs: CityStateData = {
        id: CITY, type: 'goblin', name: 'Test City',
        playerInfluence: 15, aiInfluence: 15, suzerain: -1,
        isPuppet: false, isRazed: false, callToArmsCooldown: 0,
        tradeTributeTimer: 45, questTargetCampId: -1, questRewardClaimed: false,
        x: 500, y: 500,
    };
    CityStates.push(cs);
    Masks[CITY] = ComponentMask.Transform | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType;
    Faction[CITY] = 2;
    UnitType[CITY] = 150;
    Transform.x[CITY] = 500;
    Transform.y[CITY] = 500;
    Combat.hp[CITY] = 1600;
    Combat.maxHp[CITY] = 1600;
    ActiveEntities.add(CITY);
    return { game, manager, cs };
}

function placeSoldier(faction: number, x: number, y: number, type = 0) {
    Masks[SOLDIER] = ComponentMask.Transform | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType;
    Faction[SOLDIER] = faction;
    UnitType[SOLDIER] = type;
    Transform.x[SOLDIER] = x;
    Transform.y[SOLDIER] = y;
    Combat.hp[SOLDIER] = 100;
    Combat.damage[SOLDIER] = 10;
    ActiveEntities.add(SOLDIER);
}

afterEach(() => {
    CityStates.length = 0;
    for (const id of [CITY, SOLDIER]) {
        ActiveEntities.remove(id);
        Masks[id] = 0; Faction[id] = 0; UnitType[id] = 0;
        Combat.hp[id] = 0; Combat.maxHp[id] = 0; Combat.damage[id] = 0;
    }
    vi.restoreAllMocks();
});

describe('city-state force preconditions', () => {
    it('raze at full HP gives no plunder, even with an army nearby', () => {
        const { game, manager, cs } = makeManager();
        placeSoldier(1, 520, 500);
        expect(manager.razeCityState(CITY, 1)).toBe(false);
        expect(cs.isRazed).toBe(false);
        expect(game.aiResources).toBe(0);
        expect(game.destroyEntity).not.toHaveBeenCalled();
    });

    it('weakened but no conqueror force nearby cannot be forced', () => {
        const { manager, cs } = makeManager();
        Combat.hp[CITY] = 300;
        placeSoldier(1, 1500, 1500);
        expect(manager.subjugateCityState(CITY, 1)).toBe(false);
        expect(cs.isPuppet).toBe(false);
        // A lone worker next to it does not count either.
        placeSoldier(1, 520, 500, 1);
        expect(manager.subjugateCityState(CITY, 1)).toBe(false);
    });

    it('weakened with a nearby army can be subjugated once, not repeatedly', () => {
        const { manager, cs } = makeManager();
        Combat.hp[CITY] = 300;
        placeSoldier(1, 520, 500);
        expect(manager.subjugateCityState(CITY, 1)).toBe(true);
        expect(cs.isPuppet).toBe(true);
        expect(cs.suzerain).toBe(1);
        Combat.hp[CITY] = 300; // subjugation reset HP to 800; weaken again
        expect(manager.subjugateCityState(CITY, 1)).toBe(false);
        // Nor can the conqueror raze its own puppet for plunder.
        expect(manager.razeCityState(CITY, 1)).toBe(false);
    });

    it('weakened city-state can be razed by the nearby conqueror for plunder', () => {
        const { game, manager, cs } = makeManager();
        Combat.hp[CITY] = 400;
        placeSoldier(0, 520, 500);
        expect(manager.razeCityState(CITY, 0)).toBe(true);
        expect(cs.isRazed).toBe(true);
        expect(game.resources).toBe(500);
        expect(game.wood).toBe(400);
        expect(game.stone).toBe(200);
        expect(manager.razeCityState(CITY, 0)).toBe(false);
        expect(game.resources).toBe(500);
    });
});
