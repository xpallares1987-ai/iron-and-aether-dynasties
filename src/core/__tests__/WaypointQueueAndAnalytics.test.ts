import { describe, it, expect } from 'vitest';
import { WaypointManager, MAX_WAYPOINTS_PER_ENTITY } from '../WaypointQueue';
import {
    MatchAnalytics,
    ANALYTICS_SAMPLE_INTERVAL_SEC,
    type FactionLiveState,
} from '../MatchAnalytics';
import { isNetworkCommand } from '../../network/PacketGuard';
import { extractSeries } from '../../ui/modals/PostMatchScoreboard';

function makeLive(overrides: Partial<FactionLiveState> = {}): FactionLiveState {
    return {
        resourcesBanked: 200,
        armySize: 5,
        workers: 3,
        structures: 2,
        kills: 0,
        losses: 0,
        ...overrides,
    };
}

describe('WaypointManager', () => {
    it('enqueues, peeks, shifts, and clears queued waypoints in FIFO order', () => {
        const wm = new WaypointManager();
        wm.setActiveOrder(7, 'move', 100, 120);
        expect(wm.getActiveOrder(7)).toEqual({ kind: 'move', x: 100, y: 120 });

        expect(wm.enqueue(7, { kind: 'move', x: 200, y: 220 })).toBe(true);
        expect(wm.enqueue(7, { kind: 'attackMove', x: 300, y: 320 })).toBe(true);
        expect(wm.hasQueued(7)).toBe(true);
        expect(wm.peek(7)).toEqual({ kind: 'move', x: 200, y: 220 });
        expect(wm.getQueue(7)).toHaveLength(2);

        expect(wm.shift(7)).toEqual({ kind: 'move', x: 200, y: 220 });
        expect(wm.shift(7)).toEqual({ kind: 'attackMove', x: 300, y: 320 });
        expect(wm.shift(7)).toBeUndefined();
        expect(wm.hasQueued(7)).toBe(false);
    });

    it('enforces MAX_WAYPOINTS_PER_ENTITY cap', () => {
        const wm = new WaypointManager();
        for (let i = 0; i < MAX_WAYPOINTS_PER_ENTITY; i++) {
            expect(wm.enqueue(3, { kind: 'patrol', x: i * 10, y: i * 5 })).toBe(true);
        }
        expect(wm.enqueue(3, { kind: 'patrol', x: 999, y: 999 })).toBe(false);
        expect(wm.getQueue(3)).toHaveLength(MAX_WAYPOINTS_PER_ENTITY);
    });

    it('tracks production rally points and cleans up destroyed entities', () => {
        const wm = new WaypointManager();
        wm.setRallyPoint(42, 640, 480);
        wm.setActiveOrder(42, 'move', 640, 480);
        wm.enqueue(42, { kind: 'move', x: 700, y: 500 });

        expect(wm.getRallyPoint(42)).toEqual({ x: 640, y: 480 });
        expect(wm.getAllRallyPoints().size).toBe(1);

        wm.onEntityDestroyed(42);
        expect(wm.getRallyPoint(42)).toBeUndefined();
        expect(wm.getActiveOrder(42)).toBeUndefined();
        expect(wm.hasQueued(42)).toBe(false);
    });

    it('resets all state between matches', () => {
        const wm = new WaypointManager();
        wm.setActiveOrder(1, 'attackMove', 10, 20);
        wm.enqueue(1, { kind: 'move', x: 30, y: 40 });
        wm.setRallyPoint(9, 100, 100);
        wm.reset();

        expect(wm.getActiveOrder(1)).toBeUndefined();
        expect(wm.hasQueued(1)).toBe(false);
        expect(wm.getRallyPoint(9)).toBeUndefined();
    });
});

describe('PacketGuard waypoint and rally extensions', () => {
    it('accepts SET_RALLY and boolean queue flags on MOVE/PATROL', () => {
        expect(isNetworkCommand({
            type: 'SET_RALLY',
            playerIndex: 0,
            entityIds: [12],
            targetX: 450,
            targetY: 320,
            timestamp: 1000,
        })).toBe(true);

        expect(isNetworkCommand({
            type: 'MOVE',
            playerIndex: 1,
            entityIds: [5, 6],
            targetX: 120,
            targetY: 240,
            queue: true,
            timestamp: 1001,
        })).toBe(true);
    });

    it('rejects non-boolean queue flags', () => {
        expect(isNetworkCommand({
            type: 'PATROL',
            playerIndex: 0,
            entityIds: [5],
            targetX: 100,
            targetY: 100,
            queue: 'yes',
            timestamp: 1002,
        })).toBe(false);
    });
});

describe('MatchAnalytics and PostMatchScoreboard series extraction', () => {
    it('samples on the deterministic 10s cadence and records forced end snapshots', () => {
        const ma = new MatchAnalytics();
        expect(ma.sampleIfDue(0, [makeLive({ armySize: 4 }), makeLive({ armySize: 6 })])).toBe(true);
        expect(ma.sampleIfDue(5, [makeLive({ armySize: 5 }), makeLive({ armySize: 7 })])).toBe(false);
        expect(ma.sampleIfDue(ANALYTICS_SAMPLE_INTERVAL_SEC, [makeLive({ armySize: 9 }), makeLive({ armySize: 8 })])).toBe(true);
        expect(ma.sampleIfDue(14.5, [makeLive({ armySize: 12 }), makeLive({ armySize: 3 })], true)).toBe(true);

        const summary = ma.getSummary(14.5, 'House Aurelia', 'Iron Horde');
        expect(summary.samples).toHaveLength(3);
        expect(summary.totals[0].peakArmy).toBe(12);
        expect(summary.totals[1].peakArmy).toBe(8);
        expect(summary.playerLabel).toBe('House Aurelia');
    });

    it('tracks resources, training, kills/losses, commands, and resets cleanly', () => {
        const ma = new MatchAnalytics();
        ma.recordResource(0, 0, 150);
        ma.recordResource(0, 1, 80);
        ma.recordUnitTrained(0);
        ma.recordUnitTrained(0);
        ma.recordEntityDestroyed(1, false); // faction 0 gets a kill, faction 1 loses a unit
        ma.recordEntityDestroyed(0, true);  // faction 0 loses a building, faction 1 gets a kill
        ma.recordCommand(0);

        ma.sampleIfDue(0, [makeLive({ resourcesBanked: 300, armySize: 10 }), makeLive({ resourcesBanked: 100, armySize: 4 })]);
        const summary = ma.getSummary(60);

        expect(summary.totals[0].goldGathered).toBe(150);
        expect(summary.totals[0].woodGathered).toBe(80);
        expect(summary.totals[0].unitsTrained).toBe(2);
        expect(summary.totals[0].kills).toBe(1);
        expect(summary.totals[0].buildingsLost).toBe(1);
        expect(summary.totals[0].commandsIssued).toBe(1);
        expect(summary.totals[1].unitsLost).toBe(1);
        expect(summary.overallScore[0]).toBeGreaterThan(summary.overallScore[1]);

        ma.reset();
        const emptySummary = ma.getSummary(0);
        expect(emptySummary.samples).toHaveLength(0);
        expect(emptySummary.totals[0].goldGathered).toBe(0);
    });

    it('extractSeries swaps player/opponent curves cleanly for guest localPlayerIndex = 1', () => {
        const ma = new MatchAnalytics();
        ma.recordResource(0, 0, 500);
        ma.sampleIfDue(0, [
            makeLive({ resourcesBanked: 400, armySize: 11, kills: 7 }),
            makeLive({ resourcesBanked: 150, armySize: 4, kills: 2 }),
        ]);
        const summary = ma.getSummary(10);

        const hostArmy = extractSeries(summary.samples, 'army', 0);
        const guestArmy = extractSeries(summary.samples, 'army', 1);
        expect(hostArmy.player).toEqual([11]);
        expect(hostArmy.opponent).toEqual([4]);
        expect(guestArmy.player).toEqual([4]);
        expect(guestArmy.opponent).toEqual([11]);

        const hostEcon = extractSeries(summary.samples, 'economy', 0);
        expect(hostEcon.player).toEqual([900]);
        expect(hostEcon.opponent).toEqual([150]);
    });
});
