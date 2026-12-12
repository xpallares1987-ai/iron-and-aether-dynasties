import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import {
    DIMMING_OMENS, FINAL_DILEMMA_ID, HOLLOW_THRONE_PROVINCE, epilogueFor, finalThroneDilemma, newlyClosedActs, pickOmen,
    prologueFor, turnChronicle,
} from '../story/Chronicle';
import { ACTS, DYNASTIES, FINAL_CHOICES, WORLD_PREMISE } from '../story/Lore';
import { seedSimulationRandom } from '../../core/DeterministicRandom';
import type { WorldCampaignManager as Manager } from '../WorldCampaignManager';

let WorldCampaignManager: typeof Manager;
const store = new Map<string, string>();

beforeAll(async () => {
    (globalThis as any).localStorage = {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => { store.set(k, v); },
        removeItem: (k: string) => { store.delete(k); },
    };
    ({ WorldCampaignManager } = await import('../WorldCampaignManager'));
});

beforeEach(() => {
    store.clear();
    seedSimulationRandom(4321);
});

function freshCampaign(): Manager {
    const m = new WorldCampaignManager();
    m.initDefaultWorld('Humans');
    return m;
}

function giveActToPlayer(m: Manager, actNumber: number) {
    for (const id of ACTS.find(a => a.number === actNumber)!.provinceIds) m.provinces.get(id)!.owner = 0;
}

describe('chronicle text', () => {
    it('opens with the world premise and the dynasty prologue', () => {
        const entry = prologueFor('Orcs');
        expect(entry.title).toContain(DYNASTIES.Orcs.name);
        expect(entry.paragraphs).toEqual([WORLD_PREMISE, DYNASTIES.Orcs.prologue, DYNASTIES.Orcs.cause]);
    });

    it('tells income, closed acts, a new act, the omen and an attack', () => {
        const entry = turnChronicle({
            turn: 3, provincesHeld: 4, provincesTotal: 12, gold: 120, wood: 40, stone: 10, glory: 5,
            omen: DIMMING_OMENS[0], omenIsNew: true, actsClosed: [ACTS[0]], actOpened: ACTS[1], attackedProvinceName: 'Shadowmire',
        });
        expect(entry.title).toBe(`Act 2: ${ACTS[1].title}`);
        const text = entry.paragraphs.join('\n');
        expect(text).toContain('3rd season');
        expect(text).toContain('120 Gold');
        expect(text).toContain(ACTS[0].closingHook);
        expect(text).toContain(ACTS[1].opening);
        expect(text).toContain(DIMMING_OMENS[0].title);
        expect(text).toContain('Shadowmire');
    });

    it('mentions a lingering omen only briefly', () => {
        const entry = turnChronicle({
            turn: 11, provincesHeld: 1, provincesTotal: 12, gold: 0, wood: 0, stone: 0, glory: 0,
            omen: DIMMING_OMENS[3], omenIsNew: false, actsClosed: [], actOpened: null, attackedProvinceName: null,
        });
        expect(entry.title).toBe('The Chronicle, Season 11');
        expect(entry.paragraphs[0]).toContain('11th season');
        expect(entry.paragraphs[1]).toBe(`${DIMMING_OMENS[3].title} lingered over the Vael.`);
    });

    it('ends with the outcome of the chosen fate', () => {
        for (const choice of FINAL_CHOICES) {
            expect(epilogueFor(choice.id).paragraphs[0]).toBe(choice.outcome);
        }
    });
});

describe('omens of the Dimming', () => {
    it('keeps the old omen ids so saved omens still load', () => {
        expect(DIMMING_OMENS.map(o => o.id)).toEqual(['omen_harvest', 'omen_bloodmoon', 'omen_solar', 'omen_blizzard']);
    });

    it('hands out a copy, so counting down one omen never touches the template', () => {
        const omen = pickOmen(0);
        omen.durationTurns = 0;
        expect(DIMMING_OMENS[0].durationTurns).toBeGreaterThan(0);
        expect(pickOmen(0.99).id).toBe('omen_blizzard');
        expect(pickOmen(1).id).toBe('omen_blizzard');
    });
});

describe('acts closing', () => {
    it('closes an act once every province is held, and only once', () => {
        const owned = new Set(ACTS[0].provinceIds);
        const first = newlyClosedActs(new Set(), id => owned.has(id));
        expect(first.map(a => a.number)).toEqual([1]);
        expect(newlyClosedActs(new Set([1]), id => owned.has(id))).toEqual([]);
    });

    it('tells the closing hook in the turn chronicle and remembers it across a save', () => {
        const m = freshCampaign();
        giveActToPlayer(m, 1);
        const res = m.endStrategicTurn();
        expect(res.actsClosed.map(a => a.number)).toEqual([1]);
        expect(res.chronicle.paragraphs).toContain(ACTS[0].closingHook);

        const reloaded = new WorldCampaignManager();
        expect(reloaded.loadCampaign()).toBe(true);
        expect([...reloaded.actsClosed]).toEqual([1]);
        expect(reloaded.endStrategicTurn().actsClosed).toEqual([]);
    });
});

describe('the Hollow Throne', () => {
    it('is not offered before the citadel falls', () => {
        const m = freshCampaign();
        expect(m.isFinalChoicePending()).toBe(false);
        expect(m.resolveDilemma('shatter_throne')).toBe('The throne room is silent.');
        expect(m.finalChoice).toBeNull();
    });

    it('is offered once the citadel is ours and replaces the random dilemma', () => {
        const m = freshCampaign();
        m.provinces.get(HOLLOW_THRONE_PROVINCE)!.owner = 0;
        const res = m.endStrategicTurn();
        expect(res.dilemma?.id).toBe(FINAL_DILEMMA_ID);
        expect(res.dilemma?.choices.map(c => c.actionId)).toEqual(FINAL_CHOICES.map(c => c.id));
    });

    it('shattering grants glory, records the choice and survives a reload', () => {
        const m = freshCampaign();
        m.provinces.get(HOLLOW_THRONE_PROVINCE)!.owner = 0;
        m.offerFinalChoiceIfDue();
        const glory = m.warGlory;
        const outcome = m.resolveDilemma('shatter_throne');
        expect(outcome).toBe(FINAL_CHOICES.find(c => c.id === 'shatter_throne')!.outcome);
        expect(m.warGlory).toBe(glory + 250);
        expect(m.finalChoice).toBe('shatter_throne');
        expect(m.activeDilemma).toBeNull();
        expect(m.getEpilogue()?.title).toContain('Shatter');

        const reloaded = new WorldCampaignManager();
        reloaded.loadCampaign();
        expect(reloaded.finalChoice).toBe('shatter_throne');
        expect(reloaded.isFinalChoicePending()).toBe(false);
        // Decided: a later turn goes back to ordinary dilemmas.
        expect(reloaded.endStrategicTurn().dilemma?.id).not.toBe(FINAL_DILEMMA_ID);
    });

    it('claiming the throne fills the treasury instead', () => {
        const m = freshCampaign();
        m.provinces.get(HOLLOW_THRONE_PROVINCE)!.owner = 0;
        m.offerFinalChoiceIfDue();
        const gold = m.treasuryGold;
        m.resolveDilemma('claim_throne');
        expect(m.treasuryGold).toBe(gold + 600);
        expect(m.finalChoice).toBe('claim_throne');
    });

    it('describes each choice in the dilemma', () => {
        const d = finalThroneDilemma();
        expect(d.choices).toHaveLength(FINAL_CHOICES.length);
        for (const c of d.choices) expect(c.effectText.length).toBeGreaterThan(0);
    });
});

describe('prologue and old saves', () => {
    it('is unseen on a new campaign and seen once marked', () => {
        const m = freshCampaign();
        expect(m.prologueSeen).toBe(false);
        m.markPrologueSeen();
        const reloaded = new WorldCampaignManager();
        reloaded.loadCampaign();
        expect(reloaded.prologueSeen).toBe(true);
    });

    it('treats a save from before the chronicle as already under way', () => {
        const m = freshCampaign();
        m.endStrategicTurn();
        m.saveCampaign();
        const key = [...store.keys()][0];
        const data = JSON.parse(store.get(key)!);
        delete data.prologueSeen;
        delete data.actsClosed;
        delete data.finalChoice;
        store.set(key, JSON.stringify(data));

        const reloaded = new WorldCampaignManager();
        expect(reloaded.loadCampaign()).toBe(true);
        expect(reloaded.prologueSeen).toBe(true);
        expect(reloaded.actsClosed.size).toBe(0);
        expect(reloaded.finalChoice).toBeNull();
    });

    it('ignores a forged final choice in a save', () => {
        const m = freshCampaign();
        m.saveCampaign();
        const key = [...store.keys()][0];
        const data = JSON.parse(store.get(key)!);
        data.finalChoice = 'rule_forever';
        store.set(key, JSON.stringify(data));
        const reloaded = new WorldCampaignManager();
        reloaded.loadCampaign();
        expect(reloaded.finalChoice).toBeNull();
    });
});
