import { describe, it, expect, beforeAll } from 'vitest';
import { ACTS, CHARACTERS, DYNASTIES, ENEMY_SOVEREIGN, actForProvince } from '../Lore';
import type { DynastyFaction } from '../Lore';

let provinces: Map<string, { owner: number }>;

beforeAll(async () => {
    const store = new Map<string, string>();
    (globalThis as any).localStorage = {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => { store.set(k, v); },
        removeItem: (k: string) => { store.delete(k); },
    };
    const { WorldCampaignManager } = await import('../../WorldCampaignManager');
    provinces = new WorldCampaignManager().provinces;
});

describe('campaign story bible', () => {
    it('places every enemy province of the default world in exactly one act', () => {
        const inActs = ACTS.flatMap(a => a.provinceIds);
        const enemy = [...provinces].filter(([, p]) => p.owner === 1).map(([id]) => id);
        expect(new Set(inActs).size).toBe(inActs.length);
        expect([...inActs].sort()).toEqual([...enemy].sort());
    });

    it('ends the last act at the enemy citadel', () => {
        expect(ACTS[ACTS.length - 1].provinceIds.at(-1)).toBe('p_blighted_citadel');
        expect(actForProvince('p_blighted_citadel')?.number).toBe(3);
        expect(actForProvince('p_sunstrider')).toBeUndefined();
    });

    it('has a dynasty with a prologue for every playable faction', () => {
        for (const f of ['Humans', 'Orcs', 'Undead', 'NightElves'] as DynastyFaction[]) {
            expect(DYNASTIES[f].faction).toBe(f);
            expect(DYNASTIES[f].prologue.length).toBeGreaterThan(40);
        }
    });

    it('names an enemy sovereign for every faction the AI can play', () => {
        // initDefaultWorld: AI is Undead, or Humans when the player picks Undead.
        for (const ai of ['Undead', 'Humans'] as DynastyFaction[]) {
            const id = ENEMY_SOVEREIGN[ai];
            expect(CHARACTERS.find(c => c.id === id)?.role).toBe('sovereign');
        }
    });
});
