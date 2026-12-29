import { describe, it, expect, vi } from 'vitest';
import { MatchAnalytics, computeCellEffectiveness, HEATMAP_COLS, HEATMAP_ROWS } from '../../core/MatchAnalytics';
import { renderPostMatchScoreboard } from '../modals/PostMatchScoreboard';
import { formatSectorCoord } from '../modals/PostMatchD3Charts';
import type { ReplayData } from '../../replay/ReplayTypes';

class MockDomNode {
    public tag: string;
    public style: Record<string, string> = {};
    public attrs: Record<string, string> = {};
    public children: MockDomNode[] = [];
    public listeners: Record<string, Array<(ev?: unknown) => void>> = {};
    private _text: string = '';

    constructor(tag: string) {
        this.tag = tag;
    }

    get textContent(): string {
        return this._text + this.children.map(c => c.textContent).join(' ');
    }

    set textContent(v: string) {
        this._text = v;
    }

    setAttribute(k: string, v: string) {
        this.attrs[k] = v;
    }

    appendChild(c: MockDomNode) {
        this.children.push(c);
        return c;
    }

    replaceChildren(...nodes: MockDomNode[]) {
        this.children = nodes;
    }

    addEventListener(ev: string, fn: (e?: unknown) => void) {
        (this.listeners[ev] ??= []).push(fn);
    }

    click() {
        const ev = { stopPropagation: () => {} };
        (this.listeners['click'] ?? []).forEach(fn => fn(ev));
    }

    findAll(pred: (n: MockDomNode) => boolean): MockDomNode[] {
        const out: MockDomNode[] = [];
        if (pred(this)) out.push(this);
        for (const c of this.children) out.push(...c.findAll(pred));
        return out;
    }
}

describe('PostMatchScoreboard Battle Report & Replay Highlight Jump', () => {
    it('renders awards, side-by-side MVPs, SVG chart turning-point pins, and Highlights replay jump', () => {
        const prevDoc = (globalThis as any).document;
        (globalThis as any).document = {
            createElement: (tag: string) => new MockDomNode(tag),
            createElementNS: (_ns: string, tag: string) => new MockDomNode(tag),
        };

        try {
            const analytics = new MatchAnalytics();
            analytics.recordResource(0, 0, 2200);
            analytics.recordResource(1, 0, 1500);
            analytics.recordVeteranKill(10, 0, 0, 9, 3, true);
            analytics.recordVeteranKill(20, 8, 1, 6, 2, false);
            analytics.recordObjectiveCaptured(0);
            analytics.sampleIfDue(0, [
                { resourcesBanked: 200, armySize: 5, workers: 4, structures: 1, kills: 0, losses: 0 },
                { resourcesBanked: 200, armySize: 5, workers: 4, structures: 1, kills: 0, losses: 0 },
            ], true);
            analytics.sampleIfDue(120, [
                { resourcesBanked: 950, armySize: 20, workers: 10, structures: 4, kills: 14, losses: 4 },
                { resourcesBanked: 550, armySize: 12, workers: 8, structures: 3, kills: 5, losses: 12 },
            ], true);

            const replay: ReplayData = {
                id: 'rep-ui-1',
                version: 3,
                title: 'UI Test Match',
                mapName: 'Ashen Ridge',
                mapSize: { cols: 100, rows: 100 },
                isCustomMap: false,
                randomSeed: 7,
                dateRecorded: Date.now(),
                durationSecs: 120,
                players: [],
                turns: [],
                chatLog: [],
                stats: [],
                combatEvents: [
                    {
                        timestampMs: 52000,
                        turn: 12,
                        kind: 'objective',
                        faction: 0,
                        x: 710,
                        y: 480,
                        summary: 'Player captured War Relic Tower',
                        detail: '+15% Unit Damage',
                    },
                    {
                        timestampMs: 98000,
                        turn: 22,
                        kind: 'hero_slain',
                        faction: 1,
                        x: 1320,
                        y: 910,
                        summary: 'Enemy Hero Slain',
                    },
                ],
            };

            const onJump = vi.fn();
            const host = new MockDomNode('div');
            renderPostMatchScoreboard(
                host as unknown as HTMLElement,
                analytics.getSummary(120, 'Humans (You)', 'Orcs (AI)'),
                0,
                { replay, onJumpToReplay: onJump },
            );

            // 1. Side-by-side MVP & Match Awards strip rendered
            expect(host.textContent).toContain('MVP VETERAN');
            expect(host.textContent).toContain('ENEMY MVP');
            expect(host.textContent).toContain('Economy Juggernaut');
            expect(host.textContent).toContain('Relic Conqueror');

            // 2. Clickable turning-point pin directly on the SVG Economy chart
            const pins = host.findAll(n => typeof n.attrs['data-pin-id'] === 'string');
            expect(pins.length).toBeGreaterThan(0);
            pins[0].click();
            expect(onJump).toHaveBeenCalledTimes(1);

            // 3. Switch to Highlights tab and click Watch on the War Relic Tower capture
            const highlightsTab = host.findAll(n => n.attrs['data-tab'] === 'highlights')[0];
            expect(highlightsTab).toBeDefined();
            highlightsTab.click();
            expect(host.textContent).toContain('War Relic Tower');
            expect(host.textContent).toContain('Enemy Hero Slain');

            const jumpBtn = host.findAll(n => n.attrs['data-jump-ms'] === '52000')[0];
            expect(jumpBtn).toBeDefined();
            jumpBtn.click();
            expect(onJump).toHaveBeenLastCalledWith(52000, 710, 480);

            // 4. Switch to Scoreboard tab and verify Objectives Captured row appears
            const summaryTab = host.findAll(n => n.attrs['data-tab'] === 'summary')[0];
            summaryTab.click();
            expect(host.textContent).toContain('Objectives Captured');
        } finally {
            (globalThis as any).document = prevDoc;
        }
    });

    it('tracks and renders MVP Player and Unit Leaders (Top Damage Dealer, Healer, Resource Gatherer)', () => {
        const prevDoc = (globalThis as any).document;
        (globalThis as any).document = {
            createElement: (tag: string) => new MockDomNode(tag),
            createElementNS: (_ns: string, tag: string) => new MockDomNode(tag),
        };

        try {
            const analytics = new MatchAnalytics();
            // Resources + unit gathering
            analytics.recordResource(0, 0, 1800);
            analytics.recordResource(0, 1, 900);
            analytics.recordResource(1, 0, 1100);
            analytics.recordUnitResourceGathered(301, 2, 0, 620); // Peasant
            analytics.recordUnitResourceGathered(302, 2, 0, 940); // Top gatherer Peasant
            analytics.recordUnitResourceGathered(303, 17, 1, 710); // Enemy Acolyte

            // Damage + kills
            analytics.recordUnitDamage(101, 15, 0, 4820); // King (top damage dealer)
            analytics.recordUnitDamage(102, 8, 1, 3150);  // Enemy Knight
            analytics.recordVeteranKill(101, 15, 0, 11, 3, true);
            analytics.recordUnitDamage(-1, 5, 0, 400);    // Tower projectile (counts in faction total only)

            // Healing (with tie-breaking preferring surviving healer)
            analytics.recordUnitHeal(201, 6, 0, 1450);    // Priest (falls)
            analytics.markUnitFallen(201);
            analytics.recordUnitHeal(202, 21, 0, 1450);   // Paladin (survives, wins tie)
            analytics.recordUnitHeal(203, 36, 1, 820);    // Enemy Grave Knight

            analytics.sampleIfDue(0, [
                { resourcesBanked: 200, armySize: 5, workers: 4, structures: 1, kills: 0, losses: 0 },
                { resourcesBanked: 200, armySize: 5, workers: 4, structures: 1, kills: 0, losses: 0 },
            ], true);
            analytics.sampleIfDue(180, [
                { resourcesBanked: 1200, armySize: 22, workers: 10, structures: 5, kills: 16, losses: 3 },
                { resourcesBanked: 500, armySize: 10, workers: 7, structures: 3, kills: 3, losses: 16 },
            ], true);

            const summary = analytics.getSummary(180, 'Humans (You)', 'Undead (AI)');

            expect(summary.totalDamageDealt).toEqual([5220, 3150]);
            expect(summary.totalHealingDone).toEqual([2900, 820]);
            expect(summary.mvpPlayer?.faction).toBe(0);
            expect(summary.mvpPlayer?.label).toBe('Humans (You)');
            expect(summary.topUnits?.damageDealer?.entityId).toBe(101);
            expect(summary.topUnits?.damageDealer?.damageDealt).toBe(4820);
            expect(summary.topUnits?.healer?.entityId).toBe(202);
            expect(summary.topUnits?.healer?.survived).toBe(true);
            expect(summary.topUnits?.resourceGatherer?.entityId).toBe(302);
            expect(summary.topUnits?.resourceGatherer?.resourcesGathered).toBe(940);

            const host = new MockDomNode('div');
            renderPostMatchScoreboard(host as unknown as HTMLElement, summary, 0);

            const mvpCard = host.findAll(n => n.attrs['data-section'] === 'mvp-summary-card')[0];
            expect(mvpCard).toBeDefined();
            expect(mvpCard.textContent).toContain('Match MVP Player');
            expect(mvpCard.textContent).toContain('Humans (You)');
            expect(mvpCard.textContent).toContain('5,220');
            expect(mvpCard.textContent).toContain('2,900');

            const dmgSlot = mvpCard.findAll(n => n.attrs['data-unit-leader'] === 'damage')[0];
            expect(dmgSlot.textContent).toContain('Top Damage Dealer');
            expect(dmgSlot.textContent).toContain('4,820 dmg');
            expect(dmgSlot.textContent).toContain('11 kills');
            expect(dmgSlot.textContent).toContain('Survived');

            const healSlot = mvpCard.findAll(n => n.attrs['data-unit-leader'] === 'healer')[0];
            expect(healSlot.textContent).toContain('Top Healer');
            expect(healSlot.textContent).toContain('1,450 HP');
            expect(healSlot.textContent).toContain('Survived');

            const gatherSlot = mvpCard.findAll(n => n.attrs['data-unit-leader'] === 'gatherer')[0];
            expect(gatherSlot.textContent).toContain('Top Resource Gatherer');
            expect(gatherSlot.textContent).toContain('940 res');

            // Verify Scoreboard table includes Damage Dealt & Healing Done rows
            const summaryTab = host.findAll(n => n.attrs['data-tab'] === 'summary')[0];
            summaryTab.click();
            expect(host.textContent).toContain('Total Damage Dealt');
            expect(host.textContent).toContain('Total Healing Done');

            // Verify reset clears all unit performance records and renders graceful empty states
            analytics.reset();
            const emptySummary = analytics.getSummary(30, 'Humans (You)', 'Undead (AI)');
            expect(emptySummary.topUnits?.damageDealer).toBeNull();
            expect(emptySummary.topUnits?.healer).toBeNull();
            expect(emptySummary.topUnits?.resourceGatherer).toBeNull();

            const emptyHost = new MockDomNode('div');
            renderPostMatchScoreboard(emptyHost as unknown as HTMLElement, emptySummary, 0);
            expect(emptyHost.textContent).toContain('No combat damage recorded');
            expect(emptyHost.textContent).toContain('No healing recorded');
            expect(emptyHost.textContent).toContain('No harvesting recorded');
        } finally {
            (globalThis as any).document = prevDoc;
        }
    });

    it('renders interactive D3.js Damage & Healing and Resource Collection charts with mode switching and filtering', () => {
        const prevDoc = (globalThis as any).document;
        (globalThis as any).document = {
            createElement: (tag: string) => new MockDomNode(tag),
            createElementNS: (_ns: string, tag: string) => new MockDomNode(tag),
        };

        try {
            const analytics = new MatchAnalytics();
            analytics.sampleIfDue(0, [
                { resourcesBanked: 200, armySize: 4, workers: 4, structures: 1, kills: 0, losses: 0 },
                { resourcesBanked: 200, armySize: 4, workers: 4, structures: 1, kills: 0, losses: 0 },
            ], true);

            // Mid-game sample
            analytics.recordResource(0, 0, 750);
            analytics.recordResource(0, 1, 420);
            analytics.recordResource(0, 2, 180);
            analytics.recordResource(1, 0, 500);
            analytics.recordResource(1, 1, 310);
            analytics.recordUnitDamage(10, 0, 0, 1600);
            analytics.recordUnitDamage(20, 8, 1, 1100);
            analytics.recordUnitHeal(11, 6, 0, 450);
            analytics.sampleIfDue(60, [
                { resourcesBanked: 450, armySize: 12, workers: 8, structures: 3, kills: 6, losses: 3 },
                { resourcesBanked: 350, armySize: 10, workers: 7, structures: 2, kills: 3, losses: 6 },
            ], true);

            // Late-game sample
            analytics.recordResource(0, 0, 1250);
            analytics.recordResource(0, 1, 680);
            analytics.recordResource(0, 2, 320);
            analytics.recordResource(0, 3, 240);
            analytics.recordResource(1, 0, 900);
            analytics.recordResource(1, 1, 490);
            analytics.recordUnitDamage(10, 0, 0, 2900);
            analytics.recordUnitDamage(20, 8, 1, 1400);
            analytics.recordUnitHeal(11, 6, 0, 850);
            analytics.recordUnitHeal(21, 36, 1, 400);
            analytics.sampleIfDue(120, [
                { resourcesBanked: 800, armySize: 20, workers: 10, structures: 4, kills: 15, losses: 5 },
                { resourcesBanked: 420, armySize: 9, workers: 6, structures: 2, kills: 5, losses: 15 },
            ], true);

            const summary = analytics.getSummary(120, 'Humans (You)', 'Orcs (AI)');
            // Verify per-sample damage & resource snapshots were captured
            expect(summary.samples[2].factions[0].damageDealt).toBe(4500);
            expect(summary.samples[2].factions[0].goldGathered).toBe(2000);
            expect(summary.samples[2].factions[0].woodGathered).toBe(1100);

            const host = new MockDomNode('div');
            renderPostMatchScoreboard(host as unknown as HTMLElement, summary, 0);

            // 1. Switch to D3 Damage tab -> Cumulative mode with monotone SVG paths + Healing overlay
            const damageTab = host.findAll(n => n.attrs['data-tab'] === 'damage')[0];
            expect(damageTab).toBeDefined();
            damageTab.click();

            const damageChart = host.findAll(n => n.attrs['data-d3-chart'] === 'damage')[0];
            expect(damageChart).toBeDefined();
            const dmgLine = damageChart.findAll(n => n.attrs['data-series'] === 'player-damage-line')[0];
            expect(dmgLine?.attrs['d']).toContain('M');
            expect(damageChart.findAll(n => n.attrs['data-series'] === 'player-healing-line')).toHaveLength(1);
            expect(damageChart.textContent).toContain('4,500 dmg');

            // Toggle Healing overlay off -> healing path disappears
            const healToggle = damageChart.findAll(n => n.attrs['data-toggle-healing'] === 'true')[0];
            expect(healToggle).toBeDefined();
            healToggle.click();
            expect(damageChart.findAll(n => n.attrs['data-series'] === 'player-healing-line')).toHaveLength(0);

            // Switch to Damage Spikes (grouped D3 interval bars)
            const spikesBtn = damageChart.findAll(n => n.attrs['data-damage-mode'] === 'intervals')[0];
            expect(spikesBtn).toBeDefined();
            spikesBtn.click();
            const spikeBars = damageChart.findAll(n => typeof n.attrs['data-bar'] === 'string');
            expect(spikeBars.length).toBeGreaterThanOrEqual(4);
            expect(damageChart.textContent).toContain('Interval Damage Burst');

            // 2. Switch to D3 Resources tab -> Comparison grouped bars by default
            const resourcesTab = host.findAll(n => n.attrs['data-tab'] === 'resources')[0];
            expect(resourcesTab).toBeDefined();
            resourcesTab.click();

            const resChart = host.findAll(n => n.attrs['data-d3-chart'] === 'resources')[0];
            expect(resChart).toBeDefined();
            expect(resChart.findAll(n => typeof n.attrs['data-resource-bar'] === 'string')).toHaveLength(8);
            expect(resChart.textContent).toContain('2,000');
            expect(resChart.textContent).toContain('1,100');

            // Switch to D3 Stacked Collection Timeline + toggle a resource layer off + switch faction
            const timelineBtn = resChart.findAll(n => n.attrs['data-resource-mode'] === 'timeline')[0];
            expect(timelineBtn).toBeDefined();
            timelineBtn.click();
            expect(resChart.findAll(n => typeof n.attrs['data-stack-layer'] === 'string')).toHaveLength(4);

            const stoneFilter = resChart.findAll(n => n.attrs['data-resource-filter'] === 'stone')[0];
            stoneFilter.click();
            expect(resChart.findAll(n => typeof n.attrs['data-stack-layer'] === 'string')).toHaveLength(3);

            const factionToggle = resChart.findAll(n => n.attrs['data-resource-faction-toggle'] === 'true')[0];
            factionToggle.click();
            expect(resChart.textContent).toContain('Showing: Orcs (AI)');
        } finally {
            (globalThis as any).document = prevDoc;
        }
    });

    it('tracks spatial combat coordinates and renders interactive D3 Unit Performance Heatmap Matrix', () => {
        const prevDoc = (globalThis as any).document;
        (globalThis as any).document = {
            createElement: (tag: string) => new MockDomNode(tag),
            createElementNS: (_ns: string, tag: string) => new MockDomNode(tag),
        };

        try {
            const analytics = new MatchAnalytics();
            analytics.setWorldBounds(2000, 2000);

            // Sector 1: Player strong engagement at (560, 420) -> col=4 (E), row=2 (3) => E3
            analytics.recordUnitDamage(101, 15, 0, 2400, 560, 420, 45);
            analytics.recordUnitHeal(102, 6, 0, 900, 560, 420, 48);
            analytics.recordEntityDestroyed(1, false, 560, 420, 50); // player kill
            analytics.recordEntityDestroyed(1, false, 560, 420, 52); // player kill

            // Sector 2: Enemy counter-attack at (1560, 1420) -> col=12 (M), row=8 (9) => M9
            analytics.recordUnitDamage(201, 8, 1, 3100, 1560, 1420, 92);
            analytics.recordUnitHeal(202, 36, 1, 650, 1560, 1420, 95);
            analytics.recordEntityDestroyed(0, false, 1560, 1420, 96); // opponent kill

            analytics.sampleIfDue(0, [
                { resourcesBanked: 200, armySize: 5, workers: 4, structures: 1, kills: 0, losses: 0 },
                { resourcesBanked: 200, armySize: 5, workers: 4, structures: 1, kills: 0, losses: 0 },
            ], true);
            analytics.sampleIfDue(120, [
                { resourcesBanked: 850, armySize: 18, workers: 9, structures: 4, kills: 2, losses: 1 },
                { resourcesBanked: 620, armySize: 14, workers: 8, structures: 3, kills: 1, losses: 2 },
            ], true);

            const summary = analytics.getSummary(120, 'Humans (You)', 'Orcs (AI)');
            expect(summary.combatHeatmap).toBeDefined();
            expect(summary.combatHeatmap!.cols).toBe(HEATMAP_COLS);
            expect(summary.combatHeatmap!.rows).toBe(HEATMAP_ROWS);
            expect(summary.combatHeatmap!.cells).toHaveLength(2);

            const e3Cell = summary.combatHeatmap!.cells.find((c) => formatSectorCoord(c.col, c.row) === 'E3')!;
            const m9Cell = summary.combatHeatmap!.cells.find((c) => formatSectorCoord(c.col, c.row) === 'M9')!;
            expect(e3Cell).toBeDefined();
            expect(m9Cell).toBeDefined();
            expect(e3Cell.damageDealt[0]).toBe(2400);
            expect(e3Cell.healingDone[0]).toBe(900);
            expect(e3Cell.kills[0]).toBe(2);
            expect(e3Cell.topUnitType[0]).toBe(15);
            expect(computeCellEffectiveness(e3Cell, 0)).toBeGreaterThan(computeCellEffectiveness(e3Cell, 1));
            expect(computeCellEffectiveness(m9Cell, 1)).toBeGreaterThan(computeCellEffectiveness(m9Cell, 0));

            const replay: ReplayData = {
                id: 'rep-heatmap-1',
                version: 3,
                title: 'Heatmap Test',
                mapName: 'Ashen Ridge',
                mapSize: { cols: 100, rows: 100 },
                isCustomMap: false,
                randomSeed: 42,
                dateRecorded: Date.now(),
                durationSecs: 120,
                players: [],
                turns: [],
                chatLog: [],
                stats: [],
                combatEvents: [],
            };

            const onJump = vi.fn();
            const host = new MockDomNode('div');
            renderPostMatchScoreboard(host as unknown as HTMLElement, summary, 0, {
                replay,
                onJumpToReplay: onJump,
            });

            // Switch to Heatmap tab
            const heatmapTab = host.findAll(n => n.attrs['data-tab'] === 'heatmap')[0];
            expect(heatmapTab).toBeDefined();
            heatmapTab.click();

            const heatmapRoot = host.findAll(n => n.attrs['data-d3-chart'] === 'heatmap')[0];
            expect(heatmapRoot).toBeDefined();

            // Verify full 16x12 matrix rendered with 2 active combat cells
            const allCells = heatmapRoot.findAll(n => typeof n.attrs['data-heatmap-cell'] === 'string');
            expect(allCells).toHaveLength(HEATMAP_COLS * HEATMAP_ROWS);
            const activeCells = allCells.filter(n => n.attrs['data-active'] === 'true');
            expect(activeCells).toHaveLength(2);

            // Click sector E3 to pin it, verify golden selection stroke, inspector copy, and Watch Sector jump
            const e3Rect = heatmapRoot.findAll(n => n.attrs['data-sector'] === 'E3')[0];
            expect(e3Rect).toBeDefined();
            e3Rect.click();
            expect(e3Rect.attrs['stroke']).toBe('#fbbf24');

            const inspector = heatmapRoot.findAll(n => n.attrs['data-heatmap-inspector'] === 'true')[0];
            expect(inspector.textContent).toContain('Pinned Sector E3');
            expect(inspector.textContent).toContain('2,400');

            const jumpBtn = inspector.findAll(n => n.attrs['data-heatmap-jump'] === 'true')[0];
            expect(jumpBtn).toBeDefined();
            jumpBtn.click();
            expect(onJump).toHaveBeenCalledWith(e3Cell.peakTimeMs, e3Cell.x, e3Cell.y);

            // Switch metrics (damage, healing, kd) and faction scope (player, opponent)
            const dmgBtn = heatmapRoot.findAll(n => n.attrs['data-heatmap-metric'] === 'damage')[0];
            dmgBtn.click();
            expect(heatmapRoot.findAll(n => n.attrs['data-d3-mode'] === 'damage-both')).toHaveLength(1);
            expect(heatmapRoot.findAll(n => n.attrs['data-heatmap-inspector'] === 'true')[0].textContent).toContain('dmg');

            const healBtn = heatmapRoot.findAll(n => n.attrs['data-heatmap-metric'] === 'healing')[0];
            healBtn.click();
            expect(heatmapRoot.findAll(n => n.attrs['data-d3-mode'] === 'healing-both')).toHaveLength(1);
            expect(heatmapRoot.findAll(n => n.attrs['data-heatmap-inspector'] === 'true')[0].textContent).toContain('HP');

            const kdBtn = heatmapRoot.findAll(n => n.attrs['data-heatmap-metric'] === 'kd')[0];
            kdBtn.click();
            const playerScopeBtn = heatmapRoot.findAll(n => n.attrs['data-heatmap-scope'] === 'player')[0];
            playerScopeBtn.click();
            expect(heatmapRoot.findAll(n => n.attrs['data-d3-mode'] === 'kd-player')).toHaveLength(1);
            expect(heatmapRoot.findAll(n => n.attrs['data-heatmap-inspector'] === 'true')[0].textContent).toContain('net kills');

            // Verify fallback synthesis from ReplayData combatEvents when analytics spatial cells are empty
            analytics.reset();
            const emptySummary = analytics.getSummary(90, 'Humans (You)', 'Orcs (AI)');
            const fallbackReplay: ReplayData = {
                ...replay,
                combatEvents: [
                    {
                        timestampMs: 41000,
                        turn: 10,
                        kind: 'hero_slain',
                        faction: 1,
                        x: 1020,
                        y: 1020,
                        summary: 'Enemy Hero Slain',
                    },
                ],
            };
            const fallbackHost = new MockDomNode('div');
            renderPostMatchScoreboard(fallbackHost as unknown as HTMLElement, emptySummary, 0, {
                replay: fallbackReplay,
                onJumpToReplay: onJump,
            });
            fallbackHost.findAll(n => n.attrs['data-tab'] === 'heatmap')[0].click();
            const fallbackActive = fallbackHost.findAll(n => n.attrs['data-active'] === 'true');
            expect(fallbackActive).toHaveLength(1);

            // Verify graceful empty state when neither analytics nor replay has coordinates
            const noDataHost = new MockDomNode('div');
            renderPostMatchScoreboard(noDataHost as unknown as HTMLElement, emptySummary, 0);
            noDataHost.findAll(n => n.attrs['data-tab'] === 'heatmap')[0].click();
            expect(noDataHost.textContent).toContain('No spatial combat coordinates recorded for this match.');
        } finally {
            (globalThis as any).document = prevDoc;
        }
    });
});
