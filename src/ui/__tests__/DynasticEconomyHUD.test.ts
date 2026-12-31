import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
    CityStates,
    Combat,
    DynasticAgeState,
    MajorDiplomacy,
    Masks,
} from '../../ecs/Components';
import { BattlefieldAlertFeed } from '../../core/BattlefieldAlerts';
import {
    DynasticEconomyHUD,
    collectDynasticEconomySnapshot,
    type DynasticEconomyGameAdapter,
} from '../hud/DynasticEconomyHUD';

class FakeElement {
    public tagName: string;
    public id: string = '';
    public className: string = '';
    public title: string = '';
    public textContent: string = '';
    public disabled: boolean = false;
    public children: FakeElement[] = [];
    public attributes: Record<string, string> = {};
    public listeners: Record<string, Array<(ev?: any) => void>> = {};
    public style: Record<string, string> = { cssText: '' };
    public parent: FakeElement | null = null;

    constructor(tag: string) {
        this.tagName = tag.toUpperCase();
    }

    public classList = {
        add: (...cls: string[]) => {
            const set = new Set(this.className.split(/\s+/).filter(Boolean));
            for (const c of cls) set.add(c);
            this.className = Array.from(set).join(' ');
        },
        remove: (...cls: string[]) => {
            const set = new Set(this.className.split(/\s+/).filter(Boolean));
            for (const c of cls) set.delete(c);
            this.className = Array.from(set).join(' ');
        },
        contains: (cls: string) => this.className.split(/\s+/).includes(cls),
    };

    public appendChild(child: FakeElement | { nodeValue?: string }): any {
        if (child instanceof FakeElement) {
            child.parent = this;
            this.children.push(child);
        } else if (child && typeof child.nodeValue === 'string') {
            this.textContent += child.nodeValue;
        }
        return child;
    }

    public replaceChildren(...nodes: any[]): void {
        this.children = [];
        this.textContent = '';
        for (const n of nodes) this.appendChild(n);
    }

    public setAttribute(k: string, v: string): void {
        this.attributes[k] = v;
    }

    public getAttribute(k: string): string | null {
        return this.attributes[k] ?? null;
    }

    public addEventListener(evt: string, fn: (ev?: any) => void): void {
        if (!this.listeners[evt]) this.listeners[evt] = [];
        this.listeners[evt].push(fn);
    }

    public click(): void {
        if (this.disabled) return;
        for (const fn of this.listeners['click'] || []) {
            fn({ stopPropagation: () => {}, preventDefault: () => {} });
        }
    }

    public querySelectorAll(_selector: string): FakeElement[] {
        return [];
    }

    public remove(): void {
        if (this.parent) {
            this.parent.children = this.parent.children.filter((c) => c !== this);
            this.parent = null;
        }
    }

    public collectText(): string {
        return [this.textContent, ...this.children.map((c) => c.collectText())].filter(Boolean).join(' ');
    }

    public findAll(pred: (el: FakeElement) => boolean): FakeElement[] {
        const out: FakeElement[] = [];
        if (pred(this)) out.push(this);
        for (const c of this.children) out.push(...c.findAll(pred));
        return out;
    }
}

let prevDocument: any;
let rootBody: FakeElement;

function installFakeDocument() {
    prevDocument = (globalThis as any).document;
    rootBody = new FakeElement('body');
    (globalThis as any).document = {
        body: rootBody,
        createElement: (tag: string) => new FakeElement(tag),
        createTextNode: (text: string) => ({ nodeValue: text }),
    };
}

function restoreDocument() {
    (globalThis as any).document = prevDocument;
}

function resetEcs() {
    CityStates.length = 0;
    Masks.fill(0);
    MajorDiplomacy.napTimer = 0;
    MajorDiplomacy.tributeDemanded = 0;
    MajorDiplomacy.tributeDemandTimer = 0;
    for (let f = 0; f < 4; f++) {
        DynasticAgeState.currentAge[f] = 1;
        DynasticAgeState.landmarkChoice1[f] = 0;
        DynasticAgeState.landmarkChoice2[f] = 0;
        DynasticAgeState.landmarkChoice3[f] = 0;
        DynasticAgeState.wonderEntityId[f] = -1;
        DynasticAgeState.wonderVictoryTimer[f] = 0;
        DynasticAgeState.sacredSiteVictoryTimer[f] = 0;
    }
}

function makeAdapter(overrides: Partial<DynasticEconomyGameAdapter> = {}): DynasticEconomyGameAdapter {
    return {
        localPlayerIndex: 0,
        resources: 250,
        wood: 300,
        stone: 150,
        food: 450,
        gameTime: 120,
        economyManager: {
            tradeRoutes: [
                { caravanId: 10, faction: 0, tier: 1, profitPerTrip: 140, status: 'Outbound' },
                { caravanId: 11, faction: 0, tier: 2, profitPerTrip: 310, status: 'Returning' },
            ],
            activeFutures: [
                { faction: 0, commodity: 'wood', type: 'long', timeRemaining: 28 },
            ],
            supplyLineCollapseTimer: new Float32Array(4),
        },
        ...overrides,
    };
}

describe('DynasticEconomyHUD', () => {
    beforeEach(() => {
        installFakeDocument();
        resetEcs();
    });

    afterEach(() => {
        restoreDocument();
        resetEcs();
    });

    it('collects Age readiness, active Landmarks, City-State Suzerainty, and Trade bonuses accurately', () => {
        DynasticAgeState.currentAge[0] = 2;
        DynasticAgeState.landmarkChoice1[0] = 170; // Chamber of Commerce (+15% trade)
        CityStates.push({
            id: 50,
            type: 'goblin',
            name: 'Gearling Free-City of Brassport',
            playerInfluence: 85,
            aiInfluence: 20,
            suzerain: 0,
            isPuppet: false,
            isRazed: false,
            callToArmsCooldown: 0,
            tradeTributeTimer: 15,
            questTargetCampId: -1,
            questRewardClaimed: false,
            x: 900,
            y: 700,
        });

        const alerts = new BattlefieldAlertFeed();
        alerts.push({
            category: 'economy',
            priority: 'high',
            title: 'Brassport Tribute Arrived',
            detail: '+75 Gold, +30 Wood',
            x: 900,
            y: 700,
            gameTimeSec: 120,
        });

        const snap = collectDynasticEconomySnapshot(
            makeAdapter({ food: 600, resources: 300, alerts }),
        );

        expect(snap.currentAge).toBe(2);
        expect(snap.nextAge).toBe(3);
        expect(snap.canAffordNext).toBe(false);
        expect(snap.readinessPct).toBe(50); // 600/1200 food (50%) and 300/600 gold (50%)
        expect(snap.activeLandmarks.map((l) => l.unitType)).toEqual([170]);
        expect(snap.profitBonusPct).toBeCloseTo(0.15);
        expect(snap.marketDiscountPct).toBeCloseTo(0.20);
        expect(snap.suzerainCount).toBe(1);
        expect(snap.activeCaravans).toBe(2);
        expect(snap.totalProfitPerTrip).toBe(450);
        expect(snap.activeFuturesCount).toBe(1);
        expect(snap.latestTradeAlert?.title).toBe('Brassport Tribute Arrived');
    });

    it('renders Age stepper, City-State cards, urgent banners, alert ticker, and wires all interactive callbacks', () => {
        DynasticAgeState.currentAge[0] = 1;
        CityStates.push({
            id: 77,
            type: 'centaur',
            name: 'Centaur Clan of the Steppes',
            playerInfluence: 90,
            aiInfluence: 10,
            suzerain: 0,
            isPuppet: false,
            isRazed: false,
            callToArmsCooldown: 0,
            tradeTributeTimer: 20,
            questTargetCampId: -1,
            questRewardClaimed: false,
            x: 1120,
            y: 640,
        });
        MajorDiplomacy.tributeDemanded = 150;
        MajorDiplomacy.tributeDemandTimer = 25;

        const alerts = new BattlefieldAlertFeed();
        alerts.push({
            category: 'economy',
            priority: 'critical',
            title: 'Trade Caravan Sacked!',
            detail: 'Recover 90g Plunder Chest',
            x: 520,
            y: 410,
            gameTimeSec: 120,
        });

        const calls: string[] = [];
        const focused: Array<[number, number]> = [];
        const hud = new DynasticEconomyHUD({
            onOpenAgeModal: () => calls.push('age'),
            onOpenDiplomacyModal: () => calls.push('diplomacy'),
            onOpenMarketModal: () => calls.push('market'),
            onFocusPosition: (x, y) => focused.push([x, y]),
            onGiftCityStateGold: (id) => calls.push(`gift:${id}`),
            onCallCityStateToArms: (id) => calls.push(`levy:${id}`),
            onPayExtortion: () => calls.push('pay-extortion'),
            onRejectExtortion: () => calls.push('reject-extortion'),
        });

        const collapseTimers = new Float32Array(4);
        collapseTimers[0] = 18;

        hud.setVisible(true);
        hud.update(makeAdapter({
            alerts,
            economyManager: {
                tradeRoutes: [{ caravanId: 1, faction: 0, tier: 1, profitPerTrip: 120, status: 'Outbound' }],
                activeFutures: [],
                supplyLineCollapseTimer: collapseTimers,
            },
        }));

        const el = hud.getElement() as unknown as FakeElement;
        const text = el.collectText();
        expect(text).toContain('Advance Age II');
        expect(text).toContain('Centaur Steppes');
        expect(text).toContain('Tribute Demand: 150g');
        expect(text).toContain('Supply Collapse (-20% Prod)');
        expect(text).toContain('Trade Caravan Sacked!');

        // Trigger every interactive control
        el.findAll((n) => n.getAttribute('data-deh-action') === 'open-age')[0].click();
        el.findAll((n) => n.getAttribute('data-deh-action') === 'open-market')[0].click();
        el.findAll((n) => n.getAttribute('data-deh-action') === 'open-diplomacy')[0].click();
        el.findAll((n) => n.getAttribute('data-cs-gift') === '77')[0].click();
        el.findAll((n) => n.getAttribute('data-cs-levy') === '77')[0].click();
        el.findAll((n) => n.getAttribute('data-deh-action') === 'pay-extortion')[0].click();
        el.findAll((n) => n.getAttribute('data-deh-action') === 'reject-extortion')[0].click();
        el.findAll((n) => n.getAttribute('data-cs-focus') === '77')[0].click();
        el.findAll((n) => n.getAttribute('data-deh-action') === 'focus-trade-alert')[0].click();

        expect(calls).toEqual([
            'age',
            'market',
            'diplomacy',
            'gift:77',
            'levy:77',
            'pay-extortion',
            'reject-extortion',
        ]);
        expect(focused).toEqual([
            [1120, 640],
            [520, 410],
        ]);

        // Compact mode toggle hides City-State grid & alert ticker cleanly
        const toggle = el.findAll((n) => n.getAttribute('data-deh-action') === 'toggle-collapse')[0];
        toggle.click();
        expect(hud.isCollapsed()).toBe(true);
        expect(el.classList.contains('is-compact')).toBe(true);
        expect(el.findAll((n) => n.className.includes('deh-cs-grid')).length).toBe(0);

        // Expand restores full strip
        el.findAll((n) => n.getAttribute('data-deh-action') === 'toggle-collapse')[0].click();
        expect(hud.isCollapsed()).toBe(false);
        expect(el.findAll((n) => n.className.includes('deh-cs-grid')).length).toBe(1);

        hud.destroy();
    });

    it('shows Wonder Victory Defense banner in Age IV when a Wonder is active', () => {
        DynasticAgeState.currentAge[0] = 4;
        DynasticAgeState.wonderEntityId[0] = 5;
        Masks[5] = 1;
        Combat.hp[5] = 6000;
        DynasticAgeState.wonderVictoryTimer[0] = 325;

        const hud = new DynasticEconomyHUD();
        hud.setVisible(true);
        hud.update(makeAdapter());

        const text = (hud.getElement() as unknown as FakeElement).collectText();
        expect(text).toContain('Wonder Active');
        expect(text).toContain('Wonder Victory Defense');
        expect(text).toContain('5:25');
    });
});
