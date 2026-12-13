import { describe, it, expect, beforeEach, vi } from 'vitest';
import { readStoredJson, isStringArray, isNumberRecord, isPlainObject } from '../storage';

const store = new Map<string, string>();
beforeEach(() => {
    store.clear();
    vi.stubGlobal('localStorage', {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => { store.set(k, v); },
    });
    vi.spyOn(console, 'warn').mockImplementation(() => {});
});

describe('readStoredJson', () => {
    it('returns the fallback for a missing key', () => {
        expect(readStoredJson('k', [], isStringArray)).toEqual([]);
    });

    it('returns the fallback for corrupt JSON instead of throwing', () => {
        store.set('rts_settings', '{not json');
        expect(readStoredJson('rts_settings', {}, isPlainObject)).toEqual({});
    });

    it('returns the fallback for a value of the wrong shape', () => {
        store.set('rts_completed_scenarios', '{"a":1}');
        expect(readStoredJson('rts_completed_scenarios', [], isStringArray)).toEqual([]);
        store.set('rts_scenario_stars', '{"a":"x"}');
        expect(readStoredJson('rts_scenario_stars', {}, isNumberRecord)).toEqual({});
        store.set('rts_settings', 'null');
        expect(readStoredJson('rts_settings', {}, isPlainObject)).toEqual({});
    });

    it('returns a valid stored value', () => {
        store.set('rts_scenario_stars', '{"m1":3}');
        expect(readStoredJson('rts_scenario_stars', {}, isNumberRecord)).toEqual({ m1: 3 });
    });

    it('survives localStorage itself throwing (privacy mode)', () => {
        vi.stubGlobal('localStorage', { getItem: () => { throw new Error('denied'); } });
        expect(readStoredJson('k', ['x'], isStringArray)).toEqual(['x']);
    });
});
