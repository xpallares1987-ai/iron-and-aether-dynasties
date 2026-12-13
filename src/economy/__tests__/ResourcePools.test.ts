import { describe, it, expect, beforeEach, vi } from 'vitest';
import { canAffordFor, spendFor, refundFor, type ResourcePoolHolder } from '../ResourcePools';
import { HeroManager } from '../../managers/HeroManager';
import { SubterraneanManager } from '../../combat/SubterraneanManager';
import type { Game } from '../../Game';
import type { CombatManager } from '../../managers/CombatManager';
import { Masks, UnitType, Faction, Combat, HeroProgression } from '../../ecs/Components';

function pools(): ResourcePoolHolder {
    return { resources: 1000, wood: 500, stone: 300, food: 200, aiResources: 1000, aiWood: 500, aiStone: 300, aiFood: 200 };
}

/** A fake Game whose spend helpers use the real pool rules. */
function fakeGame(localPlayerIndex = 0) {
    const p = pools();
    return Object.assign(p, {
        localPlayerIndex,
        canAffordFor: (f: number, c: object) => canAffordFor(p, f, c),
        spendFor: (f: number, c: object) => spendFor(p, f, c),
        refundFor: (f: number, c: object) => refundFor(p, f, c),
        renderManager: { spawnDamageText: vi.fn() },
        audio: { playSpatial: vi.fn() },
        effectManager: { addShockwave: vi.fn() },
    });
}

describe('ResourcePools', () => {
    it('charges faction 0 from the host pools and any other faction from the ai pools', () => {
        const p = pools();
        expect(spendFor(p, 0, { gold: 100, wood: 50 })).toBe(true);
        expect(p.resources).toBe(900); expect(p.wood).toBe(450); expect(p.aiResources).toBe(1000);
        expect(spendFor(p, 1, { stone: 30, food: 20 })).toBe(true);
        expect(p.aiStone).toBe(270); expect(p.aiFood).toBe(180); expect(p.stone).toBe(300);
    });

    it('charges nothing when any resource is short', () => {
        const p = pools();
        expect(canAffordFor(p, 1, { gold: 10, wood: 501 })).toBe(false);
        expect(spendFor(p, 1, { gold: 10, wood: 501 })).toBe(false);
        expect(p.aiResources).toBe(1000); expect(p.aiWood).toBe(500);
    });

    it('refunds into the faction pool', () => {
        const p = pools();
        refundFor(p, 1, { gold: 25 });
        refundFor(p, 0, { food: 5 });
        expect(p.aiResources).toBe(1025); expect(p.food).toBe(205);
    });
});

describe('manager costs charge the acting faction', () => {
    const HERO = 4100, BORER = 4101;
    let game: ReturnType<typeof fakeGame>;

    beforeEach(() => {
        game = fakeGame(0);
        for (const id of [HERO, BORER]) { Masks[id] = 1; Faction[id] = 1; Combat.hp[id] = 100; }
        UnitType[HERO] = 15; UnitType[BORER] = 143;
        HeroProgression.ascendancyPath[HERO] = 2;
    });

    it('respecAscendancy of a player-1 hero is paid from the ai pool', () => {
        const hm = new HeroManager(game as unknown as Game);
        (hm as unknown as { recalculateHeroStats: () => void }).recalculateHeroStats = () => {};
        expect(hm.respecAscendancy(HERO)).toBe(true);
        expect(game.aiResources).toBe(750);
        expect(game.resources).toBe(1000);
        expect(HeroProgression.ascendancyPath[HERO]).toBe(0);
    });

    it('respecAscendancy is refused without a charge, and without local feedback for the remote player', () => {
        game.aiResources = 100;
        const hm = new HeroManager(game as unknown as Game);
        expect(hm.respecAscendancy(HERO)).toBe(false);
        expect(game.aiResources).toBe(100);
        expect(HeroProgression.ascendancyPath[HERO]).toBe(2);
        expect(game.renderManager.spawnDamageText).not.toHaveBeenCalled();
    });

    it('excavateTransitTube of a player-1 borer is paid from the ai pool', () => {
        const sm = new SubterraneanManager(game as unknown as Game, {} as CombatManager);
        sm.spawnTransitTube = vi.fn(() => 77);
        expect(sm.excavateTransitTube(BORER)).toBe(77);
        expect(game.aiResources).toBe(900);
        expect(game.aiStone).toBe(250);
        expect(game.resources).toBe(1000);
        expect(game.stone).toBe(300);
    });

    it('excavateTransitTube is refused when the ai pool is short', () => {
        game.aiStone = 10;
        const sm = new SubterraneanManager(game as unknown as Game, {} as CombatManager);
        sm.spawnTransitTube = vi.fn(() => 77);
        expect(sm.excavateTransitTube(BORER)).toBe(-1);
        expect(sm.spawnTransitTube).not.toHaveBeenCalled();
        expect(game.aiResources).toBe(1000);
    });
});
