import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import {
    CAMPAIGN_PACING, aiAttackChance, eligibleFollowUps, nextActReached, provinceTurnIncome,
} from '../CampaignPacing';
import { ACTS } from '../story/Lore';
import { seedSimulationRandom } from '../../core/DeterministicRandom';
import type { WorldCampaignManager as Manager } from '../WorldCampaignManager';
import type { BUILDING_CATALOG as Catalog } from '../WorldCampaignManager';

let BUILDING_CATALOG: typeof Catalog;

let WorldCampaignManager: typeof Manager;
const store = new Map<string, string>();

beforeAll(async () => {
    (globalThis as any).localStorage = {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => { store.set(k, v); },
        removeItem: (k: string) => { store.delete(k); },
    };
    ({ WorldCampaignManager, BUILDING_CATALOG } = await import('../WorldCampaignManager'));
});

beforeEach(() => {
    store.clear();
    seedSimulationRandom(1234);
});

function freshCampaign(): Manager {
    const m = new WorldCampaignManager();
    m.initDefaultWorld('Humans');
    return m;
}

/** The first province of an act, with one neighbour handed to the player so adjacency is not the blocker. */
function actProvinceWithPlayerNeighbour(m: Manager, actNumber: number): string {
    const id = ACTS.find(a => a.number === actNumber)!.provinceIds[0];
    const prov = m.provinces.get(id)!;
    m.provinces.get(prov.neighbors[0])!.owner = 0;
    return id;
}

describe('campaign pacing rules', () => {
    it('pays a reduced share of base province income', () => {
        expect(provinceTurnIncome({ gold: 100, wood: 50, stone: 40, glory: 20 }))
            .toEqual({ gold: 60, wood: 30, stone: 24, glory: 15 });
    });

    it('ramps the enemy counter-attack chance slowly and caps it', () => {
        expect(aiAttackChance(1)).toBeCloseTo(0.17);
        expect(aiAttackChance(10)).toBeCloseTo(0.35);
        expect(aiAttackChance(100)).toBe(CAMPAIGN_PACING.aiAttackChance.max);
    });

    it('opens an act only when the previous act is won and its turn has come', () => {
        const act1 = ACTS.find(a => a.number === 1)!.provinceIds;
        const ownsAct1 = (id: string) => act1.includes(id);
        const opensAt = CAMPAIGN_PACING.actOpensAtTurn[2];
        expect(nextActReached(1, opensAt, () => false)).toBe(1);
        expect(nextActReached(1, opensAt - 1, ownsAct1)).toBe(1);
        expect(nextActReached(1, opensAt, ownsAct1)).toBe(2);
        expect(nextActReached(3, 1, () => false)).toBe(3);
    });
});

describe('WorldCampaignManager with pacing', () => {
    it('keeps later acts closed to invasion until the story reaches them', () => {
        const m = freshCampaign();
        const act2Target = actProvinceWithPlayerNeighbour(m, 2);
        expect(m.canInvade(act2Target)).toBe(false);

        for (const id of ACTS.find(a => a.number === 1)!.provinceIds) m.provinces.get(id)!.owner = 0;
        m.turnNumber = CAMPAIGN_PACING.actOpensAtTurn[2] - 2;
        expect(m.endStrategicTurn().actOpened).toBeNull();
        expect(m.canInvade(act2Target)).toBe(false);

        const res = m.endStrategicTurn();
        expect(res.actOpened?.number).toBe(2);
        expect(m.actReached).toBe(2);
        expect(m.canInvade(act2Target)).toBe(true);
    });

    it('pays no tribute from a province while it is pacified', () => {
        const m = freshCampaign();
        const capital = m.provinces.get('p_sunstrider')!;
        const quietTurn = () => { m.activeOmen = null; return m.endStrategicTurn().goldGained; };

        const normal = quietTurn();
        capital.unrestTurns = 2;
        const pacified = quietTurn();
        const buildingGold = (capital.buildings ?? []).reduce((sum, b) => sum + (BUILDING_CATALOG[b]?.turnBonus?.gold ?? 0), 0);
        expect(pacified).toBe(normal - provinceTurnIncome(capital.income).gold - buildingGold);
        expect(capital.unrestTurns).toBe(1);
    });

    it('turns earlier dilemma choices into follow-up events', () => {
        const m = freshCampaign();
        m.resolveDilemma('merc_drive');
        expect(eligibleFollowUps(m.decisions).map(e => e.id)).toEqual(['followup_tavan_return']);

        const seen = new Set<string>();
        for (let i = 0; i < 20; i++) seen.add(m.generateRandomDilemma().id);
        expect(seen.has('followup_tavan_return')).toBe(true);

        m.resolveDilemma('tavan_parley');
        expect(eligibleFollowUps(m.decisions)).toEqual([]);
        expect(m.veterans.some(v => v.name === 'Elite Mercenary Knight')).toBe(true);
    });

    it('does not record a mercenary contract the treasury could not pay', () => {
        const m = freshCampaign();
        m.treasuryGold = 0;
        m.resolveDilemma('merc_hire');
        expect(m.decisions.has('merc_hire')).toBe(false);
        expect(eligibleFollowUps(m.decisions)).toEqual([]);
    });

    it('saves and restores the act and past decisions, and loads older saves at act I', () => {
        const m = freshCampaign();
        m.actReached = 2;
        m.resolveDilemma('tax_relief');
        m.saveCampaign();

        const restored = new WorldCampaignManager();
        expect(restored.actReached).toBe(2);
        expect(restored.decisions.has('tax_relief')).toBe(true);

        const key = [...store.keys()][0];
        const legacy = JSON.parse(store.get(key)!);
        delete legacy.actReached;
        delete legacy.decisions;
        store.set(key, JSON.stringify(legacy));
        const fromLegacy = new WorldCampaignManager();
        expect(fromLegacy.actReached).toBe(1);
        expect(fromLegacy.decisions.size).toBe(0);
    });
});
