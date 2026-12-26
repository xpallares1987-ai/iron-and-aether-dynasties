import { describe, it, expect, beforeEach } from 'vitest';
import { EditorTileType, type CustomMapData } from '../../config/CustomScenarioTypes';
import { validateImportedMapData, validateMapPathability } from '../MapPathability';
import { PRESET_MAPS } from '../PresetMaps';
import { WorldCampaignManager } from '../../campaign/WorldCampaignManager';

function makeMap(cols: number, rows: number, fill: EditorTileType = EditorTileType.Grass): CustomMapData {
    return {
        version: 1,
        id: 'test_map',
        name: 'Test Map',
        subtitle: 'Unit test map',
        description: 'Synthetic map for pathability tests',
        storyBriefing: '',
        createdAt: 0,
        modifiedAt: 0,
        cols,
        rows,
        tileGrid: Array.from({ length: cols }, () => Array.from({ length: rows }, () => fill)),
        playerFaction: 'Humans',
        aiFaction: 'Orcs',
        aiDifficulty: 'Medium',
        heroName: 'Lord Halric',
        heroType: 15,
        playerStart: { gold: 500, wood: 200, stone: 100, food: 50 },
        fowEnabled: false,
        playerBase: { x: 40, y: 40 },
        enemyBase: { x: (cols - 3) * 20, y: (rows - 3) * 20 },
        resourceNodes: [{ x: 100, y: 100 }],
        treeNodes: [],
        stoneNodes: [],
        camps: [],
        shops: [],
        placedUnits: [],
        placedBuildings: [],
        objectives: [],
    };
}

describe('MapPathability & Custom Map JSON Validation', () => {
    it('accepts an open walkable map and computes shortest 4-connected path length', () => {
        const map = makeMap(20, 20);
        const res = validateMapPathability(map);

        expect(res.valid).toBe(true);
        expect(res.reachable).toBe(true);
        expect(res.shortestPathTiles).toBe(30); // (2,2) -> (17,17) = 15 + 15
        expect(res.warnings).toHaveLength(0);
    });

    it('detects maps where water completely separates playerBase and enemyBase', () => {
        const map = makeMap(20, 20);
        for (let r = 0; r < 20; r++) {
            map.tileGrid[10][r] = EditorTileType.Water;
        }
        const res = validateMapPathability(map);

        expect(res.valid).toBe(false);
        expect(res.reachable).toBe(false);
        expect(res.shortestPathTiles).toBe(-1);
        expect(res.warnings.some(w => w.includes('No walkable ground path'))).toBe(true);
    });

    it('warns when a base sits on impassable terrain or gold mines are missing', () => {
        const map = makeMap(20, 20);
        map.tileGrid[2][2] = EditorTileType.Rock;
        map.resourceNodes = [];
        const res = validateMapPathability(map);

        expect(res.valid).toBe(false);
        expect(res.warnings.some(w => w.includes('Player Base sits on impassable terrain'))).toBe(true);
        expect(res.warnings.some(w => w.includes('no Gold Mines'))).toBe(true);
    });

    it('verifies built-in preset maps have valid in-bounds bases on walkable tiles and gold mines', () => {
        expect(PRESET_MAPS.length).toBeGreaterThan(0);
        for (const preset of PRESET_MAPS) {
            const res = validateMapPathability(preset);
            expect(res.warnings.some(w => w.includes('outside map boundaries'))).toBe(false);
            expect(res.warnings.some(w => w.includes('impassable terrain'))).toBe(false);
            expect(res.warnings.some(w => w.includes('no Gold Mines'))).toBe(false);
        }
    });

    it('rejects malformed imported JSON map payloads with out-of-range dimensions or tile IDs', () => {
        const validMap = makeMap(12, 12);
        expect(validateImportedMapData(validMap).cols).toBe(12);

        const badTile = makeMap(12, 12);
        badTile.tileGrid[3][4] = 99 as EditorTileType;
        expect(() => validateImportedMapData(badTile)).toThrow(/unknown tile ID/i);

        const badDims = { ...makeMap(12, 12), cols: 999 };
        expect(() => validateImportedMapData(badDims)).toThrow(/cols must be an integer/i);

        const badPoint = { ...makeMap(12, 12), playerBase: { x: Number.NaN, y: 10 } };
        expect(() => validateImportedMapData(badPoint)).toThrow(/playerBase/i);
    });
});

describe('WorldCampaignManager robustness', () => {
    const store = new Map<string, string>();
    beforeEach(() => {
        store.clear();
        const mockStorage = {
            get length() { return store.size; },
            clear: () => store.clear(),
            getItem: (k: string) => store.get(k) ?? null,
            key: (i: number) => Array.from(store.keys())[i] ?? null,
            removeItem: (k: string) => { store.delete(k); },
            setItem: (k: string, v: string) => { store.set(k, v); },
        };
        Object.defineProperty(globalThis, 'localStorage', {
            value: mockStorage,
            configurable: true,
            writable: true,
        });
    });

    it('backs up corrupt save data before resetting to a clean campaign', () => {
        const corruptBlob = '{not valid json!!!';
        localStorage.setItem('rts_world_conquest_save_v1', corruptBlob);

        const mgr = new WorldCampaignManager();
        expect(mgr.provinces.size).toBeGreaterThan(0);
        expect(localStorage.getItem('rts_world_conquest_save_v1_corrupt_backup')).toBe(corruptBlob);
    });

    it('generates unique veteran IDs even when multiple victories happen in the same tick and uses valid garrison unit types', () => {
        const mgr = new WorldCampaignManager();
        for (const p of mgr.provinces.values()) {
            for (const g of p.garrison) {
                expect(g.unitType).not.toBe(3);
                expect(g.unitType).not.toBe(4);
            }
        }

        const enemies = Array.from(mgr.provinces.values()).filter(p => p.owner === 1);
        mgr.onBattleResolved(true, enemies[0].id);
        mgr.onBattleResolved(true, enemies[1].id);

        const ids = mgr.veterans.map(v => v.id);
        expect(new Set(ids).size).toBe(ids.length);
        expect(ids.length).toBeGreaterThanOrEqual(4);
    });

    it('applies garrison casualties when auto-resolving a province invasion', () => {
        const mgr = new WorldCampaignManager();
        const allProvs = Array.from(mgr.provinces.values());
        const playerProv = allProvs.find(
            p => p.owner === 0 && p.neighbors.some(nId => mgr.provinces.get(nId)?.owner === 1)
        )!;
        const enemyProv = allProvs.find(
            p => p.owner === 1 && playerProv.neighbors.includes(p.id)
        )!;
        // Stack a large staging garrison so losses are measurably visible
        playerProv.garrison = [{ unitType: 0, count: 20, rank: 1 }];
        const sourceBefore = playerProv.garrison.reduce((sum, g) => sum + g.count, 0);
        const enemyBefore = enemyProv.garrison.reduce((sum, g) => sum + g.count, 0);

        const res = mgr.autoResolveInvasion(playerProv.id, enemyProv.id, false);
        const sourceAfter = playerProv.garrison.reduce((sum, g) => sum + g.count, 0);

        expect(sourceAfter).toBeLessThan(sourceBefore);
        if (res.victory) {
            expect(enemyProv.owner).toBe(0);
            expect(enemyProv.garrison.length).toBeGreaterThan(0);
        } else {
            const enemyAfter = enemyProv.garrison.reduce((sum, g) => sum + g.count, 0);
            expect(enemyAfter).toBeLessThanOrEqual(enemyBefore);
        }
    });
});
