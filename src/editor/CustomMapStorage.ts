import type { CustomMapData } from '../config/CustomScenarioTypes';
import { PRESET_MAPS } from './PresetMaps';

const STORAGE_KEY = 'rts_custom_maps_v1';

export class CustomMapStorage {
    public static getAllMaps(): CustomMapData[] {
        try {
            const raw = localStorage.getItem(STORAGE_KEY);
            if (!raw) {
                // Initialize default preset maps on first load
                this.saveAllMaps(PRESET_MAPS);
                return [...PRESET_MAPS];
            }
            const maps: CustomMapData[] = JSON.parse(raw);
            return maps.length > 0 ? maps : [...PRESET_MAPS];
        } catch (e) {
            console.error('Failed to load custom maps from localStorage:', e);
            return [...PRESET_MAPS];
        }
    }

    public static saveAllMaps(maps: CustomMapData[]): void {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(maps));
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
        copy.id = 'map_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7);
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
        const json = this.exportMapAsJSON(map);
        const blob = new Blob([json], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        const sanitizedName = map.name.toLowerCase().replace(/[^a-z0-9]/g, '_');
        a.download = `${sanitizedName || 'custom_map'}.rtsmap.json`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
    }

    public static importMapFromJSON(jsonStr: string): CustomMapData {
        const data = JSON.parse(jsonStr);
        if (!data.cols || !data.rows || !data.tileGrid) {
            throw new Error('Invalid RTS map format: missing required dimensions or tileGrid.');
        }
        data.id = 'map_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7);
        data.createdAt = Date.now();
        data.modifiedAt = Date.now();
        this.saveMap(data);
        return data;
    }
}
