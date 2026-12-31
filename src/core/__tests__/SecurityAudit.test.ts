import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { safeParseJson } from '../storage';
import { ReplayManager } from '../../replay/ReplayManager';
import { CustomMapStorage } from '../../editor/CustomMapStorage';
import { loadEntries, saveEntry } from '../../ui/LeaderboardManager';
import { AITournamentManager } from '../../tournament/AITournamentManager';
import { formatDuration, formatMatchTime, formatTime, unitTypeNames, UNIT_COLORS } from '../../ui/UIConstants';
import * as UnitDisplayCatalog from '../../app/UnitDisplayCatalog';
import { createFakeStorage } from '../../test-utils/fakeDom';

describe('Security Audit & Untrusted Input Hardening', () => {
    const origLocalStorage = globalThis.localStorage;

    beforeEach(() => {
        (globalThis as any).localStorage = createFakeStorage();
    });

    afterEach(() => {
        (globalThis as any).localStorage = origLocalStorage;
    });

    it('safeParseJson strips prototype-polluting keys and enforces size limits', () => {
        const malicious = '{"ok":1,"__proto__":{"polluted":true},"nested":{"constructor":{"x":1},"prototype":{"y":2},"safe":42}}';
        const parsed = safeParseJson(malicious) as Record<string, any>;
        expect(parsed.ok).toBe(1);
        expect(Object.prototype.hasOwnProperty.call(parsed, '__proto__')).toBe(false);
        expect(({} as any).polluted).toBeUndefined();
        expect(Object.prototype.hasOwnProperty.call(parsed.nested, 'constructor')).toBe(false);
        expect(Object.prototype.hasOwnProperty.call(parsed.nested, 'prototype')).toBe(false);
        expect(parsed.nested.safe).toBe(42);

        expect(() => safeParseJson('{"a":1}', 4)).toThrow(/maximum allowed size/i);
        expect(() => safeParseJson('{invalid')).toThrow();
    });

    it('ReplayManager.importReplayFromJSON drops unknown/polluting fields, sanitizes colors, and validates custom maps', () => {
        const craftedReplay = JSON.stringify({
            id: 'audit_replay_1',
            title: 'Audit Match',
            mapName: 'Skirmish Valley',
            mapSize: { cols: 99999, rows: -10 },
            turns: [],
            players: [
                {
                    name: 'Commander',
                    faction: 'InvalidFaction',
                    heroType: 21,
                    heroName: 'Paladin',
                    color: 'red; background:url(javascript:alert(1))',
                    isHost: true,
                },
            ],
            chatLog: [
                {
                    timestampMs: 1000,
                    senderName: 'Attacker',
                    senderColor: 'expression(alert(1))',
                    message: 'hello',
                },
            ],
            unexpectedAdminFlag: true,
        });

        const imported = ReplayManager.importReplayFromJSON(craftedReplay);
        expect(imported.id).toBe('audit_replay_1');
        expect((imported as any).unexpectedAdminFlag).toBeUndefined();
        expect(imported.mapSize).toEqual({ cols: 512, rows: 16 });
        expect(imported.players[0].faction).toBe('Humans');
        expect(imported.players[0].color).toBe('#3b82f6');
        expect(imported.chatLog[0].senderColor).toBe('#e2e8f0');

        const badCustomMapReplay = JSON.stringify({
            id: 'audit_replay_bad_map',
            turns: [],
            players: [],
            customMapData: { cols: 1000000, rows: 1000000, terrain: 'not-an-array' },
        });
        expect(() => ReplayManager.importReplayFromJSON(badCustomMapReplay)).toThrow(/custom map/i);

        const oversizedReplay = 'a'.repeat(5 * 1024 * 1024 + 10);
        expect(() => ReplayManager.importReplayFromJSON(oversizedReplay)).toThrow(/too large/i);
    });

    it('CustomMapStorage safely rejects corrupted storage payloads and oversized map imports', () => {
        globalThis.localStorage.setItem('rts_custom_maps_v1', JSON.stringify({ notAnArray: true }));
        const fallbackFromObj = CustomMapStorage.getAllMaps();
        expect(fallbackFromObj.length).toBeGreaterThan(0);
        expect(fallbackFromObj.every((m) => Array.isArray(m.tileGrid))).toBe(true);

        globalThis.localStorage.setItem('rts_custom_maps_v1', JSON.stringify([null, 42, { id: 'bad' }]));
        const fallbackFromMalformed = CustomMapStorage.getAllMaps();
        expect(fallbackFromMalformed.some((m) => m.id === 'bad')).toBe(false);
        expect(fallbackFromMalformed.every((m) => Array.isArray(m.tileGrid))).toBe(true);

        const oversizedMap = 'x'.repeat(2 * 1024 * 1024 + 16);
        expect(() => CustomMapStorage.importMapFromJSON(oversizedMap)).toThrow(/maximum allowed size|too large/i);
    });

    it('LeaderboardManager safely recovers from malformed or non-array localStorage data', () => {
        globalThis.localStorage.setItem('rts_leaderboard_v2', JSON.stringify({ corrupted: true }));
        expect(loadEntries()).toEqual([]);

        globalThis.localStorage.setItem(
            'rts_leaderboard_v2',
            JSON.stringify([{ id: '1', waves: 'not-a-number' }]),
        );
        expect(loadEntries()).toEqual([]);

        const saved = saveEntry({
            mode: 'HoldTheLine',
            outcome: 'Victory',
            waves: 9,
            kills: 120,
            unitsLost: 14,
            goldEarned: 3500,
            timeSurvived: 615,
            timestamp: Date.now(),
        });
        expect(saved.waves).toBe(9);
        expect(loadEntries()).toHaveLength(1);
    });

    it('AITournamentManager safely recovers from malformed stored state', () => {
        globalThis.localStorage.setItem('rts_ai_tournament_v1', '{"matches":{"sf1":null},"__proto__":{"pwned":1}}');
        const mgr = new AITournamentManager();
        const state = mgr.getState();
        expect(state.matches.sf1).toBeTruthy();
        expect(state.matches.sf2).toBeTruthy();
        expect(state.matches.final).toBeTruthy();
        expect(({} as any).pwned).toBeUndefined();
    });

    it('DRY catalogs and time formatters resolve from a single source of truth', () => {
        expect(UnitDisplayCatalog.unitTypeNames).toBe(unitTypeNames);
        expect(UnitDisplayCatalog.UNIT_COLORS).toBe(UNIT_COLORS);
        expect(UnitDisplayCatalog.formatMatchTime).toBe(formatMatchTime);
        expect(formatTime(65)).toBe('01:05');
        expect(formatTime(65, false)).toBe('1:05');
        expect(formatDuration(125)).toBe('2m 05s');
    });
});
