import { describe, it, expect } from 'vitest';
import { CustomMapStorage } from '../CustomMapStorage';
import { PRESET_MAPS } from '../PresetMaps';
import type { CustomMapData } from '../../config/CustomScenarioTypes';

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

describe('CustomMapStorage.refreshPresets', () => {
    it('replaces an unedited stale preset copy with the current preset', () => {
        const stale = clone(PRESET_MAPS[0]);
        stale.name = 'Old Preset Name';
        const out = CustomMapStorage.refreshPresets([stale, ...clone(PRESET_MAPS.slice(1))]);
        expect(out[0].name).toBe(PRESET_MAPS[0].name);
    });

    it('keeps a preset the user edited (modifiedAt > createdAt)', () => {
        const edited = clone(PRESET_MAPS[0]);
        edited.name = 'My Remix';
        edited.modifiedAt = edited.createdAt + 1000;
        const out = CustomMapStorage.refreshPresets([edited, ...clone(PRESET_MAPS.slice(1))]);
        expect(out[0].name).toBe('My Remix');
    });

    it('adds missing presets and keeps user maps', () => {
        const userMap = { ...clone(PRESET_MAPS[0]), id: 'user_1', name: 'User Map' } as CustomMapData;
        const out = CustomMapStorage.refreshPresets([userMap]);
        expect(out.find(m => m.id === 'user_1')?.name).toBe('User Map');
        for (const p of PRESET_MAPS) expect(out.some(m => m.id === p.id)).toBe(true);
    });

    it('returns the same array when nothing changed', () => {
        const maps = clone(PRESET_MAPS);
        expect(CustomMapStorage.refreshPresets(maps)).toBe(maps);
    });
});
