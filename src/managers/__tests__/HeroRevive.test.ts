import { describe, it, expect, beforeEach } from 'vitest';
import { HeroManager } from '../HeroManager';
import type { FallenHeroData } from '../HeroManager';
import type { Game } from '../../Game';

function fallenHero(faction: number, id = `hero-${faction}`): FallenHeroData {
    return {
        id, heroType: 15, heroName: 'Test', faction, level: 4, xp: 0, maxXp: 900, skillPoints: 0,
        skill1Rank: 1, skill2Rank: 0, skill3Rank: 0, ultimateRank: 0,
        inventory: [], deathTime: 0, isReviving: false, reviveProgress: 0, reviveDuration: 30, altarId: -1,
    } as unknown as FallenHeroData;
}

describe('HeroManager revive cost', () => {
    let game: { resources: number; wood: number; aiResources: number; aiWood: number };
    let hm: HeroManager;

    beforeEach(() => {
        game = { resources: 5000, wood: 5000, aiResources: 5000, aiWood: 5000 };
        hm = new HeroManager(game as unknown as Game);
    });

    it('charges the player for a revive and refunds it on cancel', () => {
        const hero = fallenHero(0);
        hm.fallenHeroes.get(0)!.push(hero);
        const cost = hm.getReviveCost(hero, false);
        expect(cost.gold).toBeGreaterThan(0);

        expect(hm.startRevive(hero, 1)).toBe(true);
        expect(game.resources).toBe(5000 - cost.gold);
        expect(game.wood).toBe(5000 - cost.wood);
        expect(game.aiResources).toBe(5000);

        expect(hm.cancelRevive(hero.id)).toBe(true);
        expect(game.resources).toBe(5000);
        expect(game.wood).toBe(5000);
    });

    it('charges the AI pool for an AI hero', () => {
        const hero = fallenHero(1);
        hm.fallenHeroes.get(1)!.push(hero);
        const cost = hm.getReviveCost(hero, false);
        expect(hm.startRevive(hero, 1)).toBe(true);
        expect(game.aiResources).toBe(5000 - cost.gold);
        expect(game.resources).toBe(5000);
    });

    it('refuses when the faction cannot pay, and does not charge twice', () => {
        const hero = fallenHero(0);
        hm.fallenHeroes.get(0)!.push(hero);
        game.resources = 0;
        expect(hm.startRevive(hero, 1)).toBe(false);
        expect(hero.isReviving).toBe(false);

        game.resources = 5000;
        expect(hm.startRevive(hero, 1)).toBe(true);
        const after = game.resources;
        expect(hm.startRevive(hero, 1)).toBe(false);
        expect(game.resources).toBe(after);
    });

    it('does not refund a hero that is not reviving', () => {
        const hero = fallenHero(0);
        hm.fallenHeroes.get(0)!.push(hero);
        expect(hm.cancelRevive(hero.id)).toBe(false);
        expect(game.resources).toBe(5000);
    });
});
