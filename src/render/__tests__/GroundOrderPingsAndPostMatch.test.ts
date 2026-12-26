import { describe, it, expect } from 'vitest';
import { MatchAnalytics } from '../../core/MatchAnalytics';
import { pickFeaturedMvp, renderPostMatchScoreboard } from '../../ui/modals/PostMatchScoreboard';
import {
    GroundOrderPingStore,
    classifyRallyTarget,
    computePathChevrons,
    getOrderPingPalette,
    getRallyVisualStyle,
} from '../GroundOrderPings';
import { ALL_ICONS } from '../../ui/IconHelper';

describe('MatchAnalytics MVP Veteran Tracking & Post-Match Scoreboard', () => {
    it('tracks highest-kill veteran per faction, fallen status, and promotion counts', () => {
        const analytics = new MatchAnalytics();
        analytics.recordVeteranKill(10, 0, 0, 2, 1, true);
        analytics.recordVeteranKill(11, 2, 0, 6, 2, true);
        analytics.recordVeteranKill(11, 2, 0, 7, 2, false);
        analytics.recordVeteranKill(25, 8, 1, 5, 2, true);
        analytics.markVeteranFallen(11);

        const summary = analytics.getSummary(240, 'Humans (You)', 'Orcs (Hard AI)');
        expect(summary.veteransPromoted).toEqual([2, 1]);
        expect(summary.mvpByFaction?.[0]).toEqual({
            entityId: 11,
            unitType: 2,
            faction: 0,
            kills: 7,
            rank: 2,
            survived: false,
        });
        expect(summary.mvpByFaction?.[1]).toEqual({
            entityId: 25,
            unitType: 8,
            faction: 1,
            kills: 5,
            rank: 2,
            survived: true,
        });
        expect(summary.overallMvp?.entityId).toBe(11);

        const featured = pickFeaturedMvp(summary, 0);
        expect(featured?.isPlayer).toBe(true);
        expect(featured?.record.kills).toBe(7);

        analytics.reset();
        const fresh = analytics.getSummary(0);
        expect(fresh.overallMvp).toBeNull();
        expect(fresh.veteransPromoted).toEqual([0, 0]);
    });

    it('renders MVP veteran card and interactive Resources tab in PostMatchScoreboard', () => {
        class StubEl {
            public tag: string;
            public style: Record<string, string> = {};
            public attrs: Record<string, string> = {};
            public children: StubEl[] = [];
            public listeners: Record<string, Array<() => void>> = {};
            private _text: string = '';
            constructor(tag: string) { this.tag = tag; }
            get textContent(): string {
                return this._text + this.children.map(c => c.textContent).join(' ');
            }
            set textContent(v: string) { this._text = v; }
            setAttribute(k: string, v: string) { this.attrs[k] = v; }
            appendChild(c: StubEl) { this.children.push(c); return c; }
            replaceChildren(...nodes: StubEl[]) { this.children = nodes; }
            addEventListener(ev: string, fn: () => void) {
                (this.listeners[ev] ??= []).push(fn);
            }
            click() { (this.listeners['click'] ?? []).forEach(fn => fn()); }
            findAll(pred: (n: StubEl) => boolean): StubEl[] {
                const out: StubEl[] = [];
                if (pred(this)) out.push(this);
                for (const c of this.children) out.push(...c.findAll(pred));
                return out;
            }
        }
        const prevDoc = (globalThis as any).document;
        (globalThis as any).document = {
            createElement: (tag: string) => new StubEl(tag),
            createElementNS: (_ns: string, tag: string) => new StubEl(tag),
        };
        try {
            const analytics = new MatchAnalytics();
            analytics.recordResource(0, 0, 1200);
            analytics.recordResource(0, 1, 800);
            analytics.recordResource(1, 0, 900);
            analytics.recordVeteranKill(42, 0, 0, 10, 3, true);
            analytics.sampleIfDue(0, [
                { resourcesBanked: 200, armySize: 5, workers: 4, structures: 1, kills: 0, losses: 0 },
                { resourcesBanked: 200, armySize: 5, workers: 4, structures: 1, kills: 0, losses: 0 },
            ], true);
            analytics.sampleIfDue(120, [
                { resourcesBanked: 500, armySize: 18, workers: 8, structures: 4, kills: 12, losses: 3 },
                { resourcesBanked: 350, armySize: 12, workers: 7, structures: 3, kills: 4, losses: 10 },
            ], true);

            const host = new StubEl('div');
            renderPostMatchScoreboard(host as unknown as HTMLElement, analytics.getSummary(120, 'Humans (You)', 'Orcs (AI)'), 0);

            expect(host.textContent).toContain('MVP VETERAN');
            expect(host.textContent).toContain('Legend');
            expect(host.textContent).toContain('SURVIVED');

            const tabs = host.findAll(n => n.attrs['role'] === 'tab');
            const resourcesTab = tabs.find(t => t.textContent.trim() === 'Resources');
            expect(resourcesTab).toBeDefined();
            resourcesTab!.click();
            expect(host.textContent).toContain('Gold');
            expect(host.textContent).toContain('1,200');
            expect(host.textContent).toContain('Wood');
        } finally {
            (globalThis as any).document = prevDoc;
        }
    });
});

describe('GroundOrderPings & Tactical Rally/Waypoint Helpers', () => {
    it('spawns, updates, caps, and expires ground order pings cleanly', () => {
        const store = new GroundOrderPingStore();
        store.spawn(100, 200, 'move');
        store.spawn(150, 250, 'attackMove');
        expect(store.getActive()).toHaveLength(2);

        const moveDur = getOrderPingPalette('move').duration;
        store.update(moveDur + 0.01);
        // Move ping expires, attackMove has slightly longer duration and remains briefly
        expect(store.getActive().every(p => p.kind !== 'move')).toBe(true);

        store.update(1.0);
        expect(store.getActive()).toHaveLength(0);

        for (let i = 0; i < 40; i++) {
            store.spawn(i * 10, i * 10, 'rally');
        }
        expect(store.getActive().length).toBeLessThanOrEqual(24);
        store.reset();
        expect(store.getActive()).toHaveLength(0);
    });

    it('classifies rally points onto gold, wood, stone, or open ground with matching styles', () => {
        const gold = [{ x: 300, y: 300 }];
        const wood = [{ x: 500, y: 500 }];
        const stone = [{ x: 700, y: 700 }];

        expect(classifyRallyTarget(310, 305, gold, wood, stone)).toBe('gold');
        expect(classifyRallyTarget(510, 495, gold, wood, stone)).toBe('wood');
        expect(classifyRallyTarget(690, 710, gold, wood, stone)).toBe('stone');
        expect(classifyRallyTarget(100, 100, gold, wood, stone)).toBe('ground');

        expect(getRallyVisualStyle('gold').lineColor).not.toBe(getRallyVisualStyle('wood').lineColor);
        expect(getRallyVisualStyle('stone').lineColor).not.toBe(getRallyVisualStyle('ground').lineColor);
    });

    it('computes directional chevrons along rally and waypoint paths', () => {
        const chevrons = computePathChevrons(0, 0, 200, 0, 50, 10);
        expect(chevrons.length).toBeGreaterThanOrEqual(3);
        for (const c of chevrons) {
            expect(c.y).toBeCloseTo(0, 5);
            expect(c.angle).toBeCloseTo(0, 5);
        }
        expect(computePathChevrons(0, 0, 10, 0, 50, 0)).toEqual([]);
    });

    it('registers the microchip icon in Lucide ALL_ICONS registry', () => {
        expect(ALL_ICONS).toHaveProperty('Microchip');
    });
});
