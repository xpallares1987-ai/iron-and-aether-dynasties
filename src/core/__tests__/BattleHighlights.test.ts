import { describe, it, expect } from 'vitest';
import { MatchAnalytics } from '../MatchAnalytics';
import {
    buildBattleReportBundle,
    computeMatchAwards,
    extractMatchHighlights,
    selectChartPins,
} from '../BattleHighlights';
import type { ReplayData } from '../../replay/ReplayTypes';

function makeReplayWithEvents(): ReplayData {
    return {
        id: 'rep-test-1',
        version: 3,
        title: 'Skirmish Test',
        mapName: 'Iron Valley',
        mapSize: { cols: 100, rows: 100 },
        isCustomMap: false,
        randomSeed: 42,
        dateRecorded: Date.now(),
        durationSecs: 240,
        winnerFaction: 'Humans',
        players: [],
        turns: [],
        chatLog: [],
        stats: [],
        combatEvents: [
            {
                timestampMs: 45000,
                turn: 10,
                kind: 'objective',
                faction: 0,
                x: 640,
                y: 420,
                summary: 'Player captured Aether Shrine',
                detail: '+25% Mana Regen',
            },
            {
                timestampMs: 112000,
                turn: 25,
                kind: 'hero_slain',
                faction: 1,
                x: 1180,
                y: 840,
                summary: 'Enemy Hero Slain',
                detail: 'Paladin fell at the northern ridge',
            },
            {
                // Duplicate hero_slain within 7.5s dedup window (should collapse)
                timestampMs: 115000,
                turn: 26,
                kind: 'hero_slain',
                faction: 1,
                x: 1190,
                y: 845,
                summary: 'Secondary Hero Event',
            },
            {
                timestampMs: 195000,
                turn: 42,
                kind: 'building_destroyed',
                faction: 1,
                x: 1620,
                y: 1210,
                summary: 'Enemy Stronghold Razed',
            },
        ],
    };
}

function makeAnalytics(): MatchAnalytics {
    const analytics = new MatchAnalytics();
    analytics.recordResource(0, 0, 2600);
    analytics.recordResource(0, 1, 1400);
    analytics.recordResource(1, 0, 1900);
    analytics.recordResource(1, 1, 900);
    for (let i = 0; i < 120; i++) analytics.recordCommand(0);
    for (let i = 0; i < 75; i++) analytics.recordCommand(1);
    analytics.recordObjectiveCaptured(0);
    analytics.recordObjectiveCaptured(0);
    analytics.recordObjectiveCaptured(1);

    analytics.sampleIfDue(0, [
        { resourcesBanked: 200, armySize: 4, workers: 4, structures: 1, kills: 0, losses: 0 },
        { resourcesBanked: 200, armySize: 4, workers: 4, structures: 1, kills: 0, losses: 0 },
    ], true);
    for (let i = 0; i < 2; i++) analytics.recordEntityDestroyed(1, false);
    for (let i = 0; i < 1; i++) analytics.recordEntityDestroyed(0, false);
    analytics.sampleIfDue(60, [
        { resourcesBanked: 450, armySize: 10, workers: 8, structures: 3, kills: 2, losses: 1 },
        { resourcesBanked: 650, armySize: 12, workers: 9, structures: 3, kills: 3, losses: 2 },
    ], true);
    for (let i = 0; i < 10; i++) analytics.recordEntityDestroyed(1, false);
    for (let i = 0; i < 3; i++) analytics.recordEntityDestroyed(0, false);
    analytics.sampleIfDue(120, [
        { resourcesBanked: 1200, armySize: 24, workers: 11, structures: 5, kills: 12, losses: 4 },
        { resourcesBanked: 800, armySize: 18, workers: 9, structures: 4, kills: 5, losses: 12 },
    ], true);
    for (let i = 0; i < 6; i++) analytics.recordEntityDestroyed(1, false);
    for (let i = 0; i < 2; i++) analytics.recordEntityDestroyed(0, false);
    analytics.sampleIfDue(240, [
        { resourcesBanked: 1800, armySize: 20, workers: 12, structures: 6, kills: 18, losses: 6 },
        { resourcesBanked: 500, armySize: 4, workers: 5, structures: 2, kills: 6, losses: 18 },
    ], true);

    return analytics;
}

describe('BattleHighlights & Match Awards Engine', () => {
    it('extracts ranked, deduplicated chronological highlights with spatial replay anchors', () => {
        const summary = makeAnalytics().getSummary(240, 'Humans (You)', 'Orcs (Hard AI)');
        const replay = makeReplayWithEvents();
        const highlights = extractMatchHighlights(summary, replay, 0);

        expect(highlights.length).toBeGreaterThanOrEqual(4);
        // Chronological order
        for (let i = 1; i < highlights.length; i++) {
            expect(highlights[i].timestampMs).toBeGreaterThanOrEqual(highlights[i - 1].timestampMs);
        }
        // Hero event deduplication (only one hero_slain within 7.5s)
        const heroEvents = highlights.filter(h => h.category === 'hero');
        expect(heroEvents).toHaveLength(1);
        expect(heroEvents[0].x).toBe(1180);
        expect(heroEvents[0].y).toBe(840);
        expect(heroEvents[0].hasReplayAnchor).toBe(true);

        // Objective capture and stronghold siege are both captured
        expect(highlights.some(h => h.category === 'objective' && h.title.includes('Aether Shrine'))).toBe(true);
        expect(highlights.some(h => h.category === 'siege' && h.title.includes('Stronghold'))).toBe(true);
    });

    it('synthesizes analytics turning points even without replay combat events', () => {
        const summary = makeAnalytics().getSummary(240, 'Humans (You)', 'Orcs (Hard AI)');
        const highlights = extractMatchHighlights(summary, null, 0);

        expect(highlights.some(h => h.title === 'Decisive Battlefield Clash')).toBe(true);
        expect(highlights.some(h => h.title === 'Peak Force Mobilization')).toBe(true);
        expect(highlights.some(h => h.category === 'economy')).toBe(true);
        expect(highlights.every(h => !h.hasReplayAnchor)).toBe(true);
    });

    it('selects metric-appropriate chart pins capped at 4 per metric', () => {
        const summary = makeAnalytics().getSummary(240, 'Humans (You)', 'Orcs (Hard AI)');
        const bundle = buildBattleReportBundle(summary, makeReplayWithEvents(), 0);
        const pins = selectChartPins(bundle.highlights);

        expect(pins.economy.length).toBeLessThanOrEqual(4);
        expect(pins.army.length).toBeLessThanOrEqual(4);
        expect(pins.combat.length).toBeLessThanOrEqual(4);
        expect(pins.combat.some(p => p.category === 'hero' || p.category === 'combat')).toBe(true);
    });

    it('computes quantitative Match Awards including Relic Conqueror when objectives were captured', () => {
        const analytics = makeAnalytics();
        const summary = analytics.getSummary(240, 'Humans (You)', 'Orcs (Hard AI)');
        const awards = computeMatchAwards(summary, 0);

        expect(awards).toHaveLength(4);
        expect(awards[0].title).toBe('Economy Juggernaut');
        expect(awards[0].winner).toBe('player');
        expect(awards[1].title).toBe('Combat Efficiency');
        expect(awards[1].winner).toBe('player');
        expect(awards[2].title).toBe('Peak Force');
        expect(awards[2].winner).toBe('player');
        expect(awards[3].title).toBe('Relic Conqueror');
        expect(awards[3].winner).toBe('player');
    });

    it('handles empty short matches gracefully without throwing', () => {
        const empty = new MatchAnalytics().getSummary(0, 'Player', 'AI');
        const bundle = buildBattleReportBundle(empty, null, 0);
        expect(bundle.highlights).toEqual([]);
        expect(bundle.chartPins.economy).toEqual([]);
        expect(bundle.awards).toHaveLength(4);
        expect(bundle.awards[3].title).toBe('Command Tempo');
    });
});
