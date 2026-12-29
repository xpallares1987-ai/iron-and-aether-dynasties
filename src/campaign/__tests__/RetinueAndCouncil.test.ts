import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { MAX_DEPLOYED_RETINUE, getVeteranStatBonuses } from '../RetinueAndCouncil';
import {
    buildBattleRetinuePreview,
    renderRetinueHeroModalContent,
    renderWarCouncilModalContent,
    type RetinueModalState,
    type WarCouncilModalState,
} from '../RetinueCouncilModals';
import type { WorldCampaignManager as Manager } from '../WorldCampaignManager';

let WorldCampaignManager: typeof Manager;
const store = new Map<string, string>();

class StubNode {
    public tag: string;
    public style: Record<string, string> = {};
    public attrs: Record<string, string> = {};
    public children: StubNode[] = [];
    public listeners: Record<string, Array<(ev?: unknown) => void>> = {};
    public disabled = false;
    public className = '';
    public title = '';
    private _text = '';

    constructor(tag: string) {
        this.tag = tag;
    }

    get textContent(): string {
        return this._text + this.children.map((c) => c.textContent).join(' ');
    }

    set textContent(v: string) {
        this._text = v;
    }

    setAttribute(k: string, v: string) {
        this.attrs[k] = v;
    }

    appendChild(c: StubNode) {
        this.children.push(c);
        return c;
    }

    append(...nodes: Array<StubNode | string>) {
        for (const n of nodes) {
            if (typeof n === 'string') {
                const t = new StubNode('#text');
                t.textContent = n;
                this.children.push(t);
            } else {
                this.children.push(n);
            }
        }
    }

    replaceChildren(...nodes: StubNode[]) {
        this.children = nodes;
    }

    addEventListener(ev: string, fn: (e?: unknown) => void) {
        (this.listeners[ev] ??= []).push(fn);
    }

    click() {
        if (this.disabled) return;
        (this.listeners['click'] ?? []).forEach((fn) => fn({ stopPropagation: () => {} }));
    }

    findAll(pred: (n: StubNode) => boolean): StubNode[] {
        const out: StubNode[] = [];
        if (pred(this)) out.push(this);
        for (const c of this.children) out.push(...c.findAll(pred));
        return out;
    }
}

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
});

function createCampaign(): Manager {
    const m = new WorldCampaignManager();
    m.initDefaultWorld('Humans');
    m.treasuryGold = 2500;
    m.treasuryWood = 1500;
    m.treasuryStone = 800;
    m.warGlory = 900;
    return m;
}

describe('Persistent Veteran Retinue & Dynasty War Council', () => {
    it('supports recruiting, deployment cap, promotion, trait assignment, and persistence', () => {
        const m = createCampaign();
        expect(m.getDeployedVeterans()).toHaveLength(2);

        const recruited = m.recruitVeteran('recruit_lancers');
        expect(recruited).not.toBeNull();
        expect(recruited!.unitType).toBe(8);
        expect(recruited!.rank).toBe(2);
        expect(m.getDeployedVeterans()).toHaveLength(3);

        // Recruit up to deployment cap (5) + 1 in reserve
        expect(m.recruitVeteran('recruit_priests')).not.toBeNull();
        expect(m.recruitVeteran('recruit_siege')).not.toBeNull();
        const sixth = m.recruitVeteran('recruit_shieldbearers');
        expect(sixth).not.toBeNull();
        expect(m.getDeployedVeterans()).toHaveLength(MAX_DEPLOYED_RETINUE);
        expect(sixth!.deployed).toBe(false);

        // Cannot deploy 6th while 5 are deployed
        expect(m.toggleVeteranDeployment(sixth!.id)).toBe(false);
        // Move vet_1 to reserve, then deploy 6th
        expect(m.toggleVeteranDeployment('vet_1')).toBe(true);
        expect(m.toggleVeteranDeployment(sixth!.id)).toBe(true);
        expect(m.getDeployedVeterans()).toHaveLength(MAX_DEPLOYED_RETINUE);

        // Promote vet_1 and assign Battle Honor trait
        expect(m.promoteVeteran('vet_1')).toBe(true);
        expect(m.veterans.find((v) => v.id === 'vet_1')!.rank).toBe(2);
        expect(m.assignVeteranTrait('vet_1', 'royal_banner')).toBe(true);
        expect(m.veterans.find((v) => v.id === 'vet_1')!.traitId).toBe('royal_banner');

        // Verify stat calculation reflects rank + trait + council + doctrine
        const stats = getVeteranStatBonuses(2, 'royal_banner', 0.15, 0.15, true);
        expect(stats.hpPct).toBeCloseTo(0.90);
        expect(stats.dmgPct).toBeCloseTo(0.90);

        // Verify save/load restores retinue traits & deployment state
        m.saveCampaign();
        const loaded = new WorldCampaignManager();
        expect(loaded.veterans.find((v) => v.id === 'vet_1')!.traitId).toBe('royal_banner');
        expect(loaded.getDeployedVeterans()).toHaveLength(MAX_DEPLOYED_RETINUE);
    });

    it('unlocks War Council decrees and Territory Charters and applies them to battle & turn modifiers', () => {
        const m = createCampaign();
        const capital = m.provinces.get('p_sunstrider')!;
        const target = m.provinces.get('p_ancient_grove')!;

        const beforePower = m.calculateCombatPower(capital, target, false).attackerPower;

        // Tier 2 blocked until Tier 1 unlocked
        expect(m.unlockCouncilUpgrade('marshal_battle_banners')).toBe(false);
        expect(m.unlockCouncilUpgrade('marshal_iron_drills')).toBe(true);
        expect(m.unlockCouncilUpgrade('marshal_battle_banners')).toBe(true);
        expect(m.unlockCouncilUpgrade('steward_war_chest')).toBe(true);
        expect(m.unlockCouncilUpgrade('archmage_aether_spires')).toBe(true);
        expect(m.unlockCouncilUpgrade('archmage_hero_tutoring')).toBe(true);

        const afterPower = m.calculateCombatPower(capital, target, false).attackerPower;
        expect(afterPower).toBeGreaterThan(beforePower + 150);

        // Enact Territory Charter on player capital (cannot enact on enemy province)
        expect(m.enactProvinceCharter('p_ancient_grove', 'trade_charter')).toBe(false);
        expect(m.enactProvinceCharter('p_sunstrider', 'trade_charter')).toBe(true);

        const mods = m.getBattleModifiers('p_sunstrider', true);
        expect(mods.bonusGold).toBeGreaterThanOrEqual(450); // gold_mine + steward_war_chest + trade_charter
        expect(mods.retinueHpBonusPct).toBeCloseTo(0.15);
        expect(mods.retinueDmgBonusPct).toBeCloseTo(0.25); // marshal 15% + archmage 10%
        expect(mods.heroBonusLevels).toBe(1);
        expect(mods.extraGuardTowers).toBeGreaterThanOrEqual(1);

        // Save/load preserves War Council decrees and Province Charters
        m.saveCampaign();
        const reloaded = new WorldCampaignManager();
        expect(reloaded.councilUpgrades.has('marshal_battle_banners')).toBe(true);
        expect(reloaded.provinces.get('p_sunstrider')!.councilCharter).toBe('trade_charter');
    });

    it('renders interactive Retinue, War Council, and Battle Preview UI with working click handlers', () => {
        const prevDoc = (globalThis as any).document;
        (globalThis as any).document = {
            createElement: (tag: string) => new StubNode(tag),
            createTextNode: (txt: string) => {
                const n = new StubNode('#text');
                n.textContent = txt;
                return n;
            },
        };

        try {
            const m = createCampaign();
            const host = new StubNode('div');
            let stateChanges = 0;
            const retinueState: RetinueModalState = { activeTab: 'retinue', expandedTraitVetId: null };

            renderRetinueHeroModalContent(host as unknown as HTMLElement, m, retinueState, {
                onStateChanged: () => { stateChanges++; },
                onNotice: () => {},
            });

            expect(host.textContent).toContain('Royal Footman Veteran');
            expect(host.textContent).toContain('2 / 5 Active');

            // Recruit a squad via UI button
            const recruitBtn = host.findAll((n) => n.attrs['data-recruit-retinue'] === 'recruit_priests')[0];
            expect(recruitBtn).toBeDefined();
            recruitBtn.click();
            expect(m.veterans).toHaveLength(3);
            expect(stateChanges).toBeGreaterThan(0);

            // Switch to Hero tab and spend skill point
            const heroTab = host.findAll((n) => n.attrs['data-retinue-tab'] === 'hero')[0];
            heroTab.click();
            const skillBtn = host.findAll((n) => n.attrs['data-hero-skill'] === '1')[0];
            expect(skillBtn).toBeDefined();
            skillBtn.click();
            expect(m.heroState.skill1Rank).toBe(1);
            expect(m.heroState.skillPoints).toBe(0);

            // Render War Council modal, enact a Chamber Decree and a Territory Charter
            const councilHost = new StubNode('div');
            const councilState: WarCouncilModalState = { activeTab: 'chambers', selectedProvinceId: 'p_sunstrider' };
            renderWarCouncilModalContent(councilHost as unknown as HTMLElement, m, councilState, {
                onStateChanged: () => { stateChanges++; },
                onNotice: () => {},
            });

            const unlockBtn = councilHost.findAll((n) => n.attrs['data-council-unlock'] === 'marshal_iron_drills')[0];
            expect(unlockBtn).toBeDefined();
            unlockBtn.click();
            expect(m.councilUpgrades.has('marshal_iron_drills')).toBe(true);

            const chartersTab = councilHost.findAll((n) => n.attrs['data-council-tab'] === 'charters')[0];
            chartersTab.click();
            const enactBtn = councilHost.findAll((n) => n.attrs['data-enact-charter'] === 'frontier_citadel')[0];
            expect(enactBtn).toBeDefined();
            enactBtn.click();
            expect(m.provinces.get('p_sunstrider')!.councilCharter).toBe('frontier_citadel');

            // Render Battle Retinue Preview
            const preview = buildBattleRetinuePreview(m, m.provinces.get('p_sunstrider')!) as unknown as StubNode;
            expect(preview.textContent).toContain('Deployed Retinue (3/5)');
            expect(preview.textContent).toContain('Frontier Citadel Charter');
        } finally {
            (globalThis as any).document = prevDoc;
        }
    });
});
