import { cosmeticRandom } from '../core/DeterministicRandom';
import { isPlainObject, safeParseJson } from '../core/storage';
import { downloadJsonFile } from '../ui/dom';
import type { CustomMapData } from '../config/CustomScenarioTypes';
import { PRESET_MAPS } from './PresetMaps';
import { validateImportedMapData } from './MapPathability';

const CUSTOM_MAPS_STORAGE_SLOT = 'rts_custom_maps_v1';
const MAX_IMPORT_MAP_CHARS = 2 * 1024 * 1024;

export class CustomMapStorage {
    public static getAllMaps(): CustomMapData[] {
        try {
            const raw = localStorage.getItem(CUSTOM_MAPS_STORAGE_SLOT);
            if (!raw) {
                // Initialize default preset maps on first load
                this.saveAllMaps(PRESET_MAPS);
                return [...PRESET_MAPS];
            }
            const parsed = safeParseJson(raw, MAX_IMPORT_MAP_CHARS);
            if (!Array.isArray(parsed)) return [...PRESET_MAPS];
            const maps = parsed.filter(
                (m): m is CustomMapData => isPlainObject(m) && typeof m.id === 'string' && Array.isArray(m.tileGrid),
            );
            if (maps.length === 0) return [...PRESET_MAPS];
            const refreshed = this.refreshPresets(maps);
            if (refreshed !== maps) this.saveAllMaps(refreshed);
            return refreshed;
        } catch (e) {
            console.error('Failed to load custom maps from localStorage:', e);
            return [...PRESET_MAPS];
        }
    }

    /**
     * Presets are seeded into storage only on first load, so later builds (renamed or
     * rebalanced presets) never reached existing installs. Replace stored preset copies the
     * user never edited (saveMap() bumps modifiedAt past createdAt) and add missing presets.
     * Returns the same array instance when nothing changed.
     */
    public static refreshPresets(maps: CustomMapData[]): CustomMapData[] {
        let changed = false;
        const result = maps.map(m => {
            const preset = PRESET_MAPS.find(p => p.id === m.id);
            if (!preset || m.modifiedAt !== m.createdAt) return m;
            if (JSON.stringify(m) === JSON.stringify(preset)) return m;
            changed = true;
            return JSON.parse(JSON.stringify(preset)) as CustomMapData;
        });
        for (const preset of PRESET_MAPS) {
            if (!result.some(m => m.id === preset.id)) {
                result.push(JSON.parse(JSON.stringify(preset)) as CustomMapData);
                changed = true;
            }
        }
        return changed ? result : maps;
    }

    public static saveAllMaps(maps: CustomMapData[]): void {
        try {
            localStorage.setItem(CUSTOM_MAPS_STORAGE_SLOT, JSON.stringify(maps));
        } catch (e) {
            console.error('Failed to save custom maps to localStorage:', e);
        }
    }

    public static getMap(id: string): CustomMapData | null {
        const maps = this.getAllMaps();
        const found = maps.find(m => m.id === id);
        if (found) return found;
        const preset = PRESET_MAPS.find(p => p.id === id);
        return preset || null;
    }

    public static saveMap(map: CustomMapData): void {
        const maps = this.getAllMaps();
        const idx = maps.findIndex(m => m.id === map.id);
        map.modifiedAt = Date.now();
        if (idx >= 0) {
            maps[idx] = map;
        } else {
            maps.unshift(map);
        }
        this.saveAllMaps(maps);
    }

    public static deleteMap(id: string): boolean {
        const maps = this.getAllMaps();
        const filtered = maps.filter(m => m.id !== id);
        if (filtered.length !== maps.length) {
            this.saveAllMaps(filtered);
            return true;
        }
        return false;
    }

    public static duplicateMap(id: string): CustomMapData | null {
        const original = this.getMap(id);
        if (!original) return null;

        const copy: CustomMapData = JSON.parse(JSON.stringify(original));
        copy.id = 'map_' + Date.now() + '_' + cosmeticRandom().toString(36).substring(2, 7);
        copy.name = `${original.name} (Copy)`;
        copy.createdAt = Date.now();
        copy.modifiedAt = Date.now();
        this.saveMap(copy);
        return copy;
    }

    public static exportMapAsJSON(map: CustomMapData): string {
        return JSON.stringify(map, null, 2);
    }

    public static downloadMapFile(map: CustomMapData): void {
        downloadJsonFile(map, map.name, 'rtsmap.json', 'custom_map');
    }

    public static importMapFromJSON(jsonStr: string): CustomMapData {
        const parsed = safeParseJson(jsonStr, MAX_IMPORT_MAP_CHARS);
        const data = validateImportedMapData(parsed);
        data.id = 'map_' + Date.now() + '_' + cosmeticRandom().toString(36).substring(2, 7);
        data.createdAt = Date.now();
        data.modifiedAt = Date.now();
        this.saveMap(data);
        return data;
    }
}
