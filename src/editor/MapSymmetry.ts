import type { CustomMapData, PlacedEntityData } from '../config/CustomScenarioTypes';

export type SymmetryMode = 'none' | 'horizontal' | 'vertical' | 'diagonal' | 'quad' | 'radial4';

export interface SymmetricWorldPoint {
    x: number;
    y: number;
    isMirrored: boolean;
}

export interface SymmetryGuideLine {
    x1: number;
    y1: number;
    x2: number;
    y2: number;
}

/**
 * Computes deduplicated in-bounds symmetric tile coordinates for a given (cx, cy) tile.
 * Index 0 is always the primary (cursor) tile when in bounds.
 */
export function getSymmetricTileCoordinates(
    cx: number,
    cy: number,
    cols: number,
    rows: number,
    mode: SymmetryMode,
): [number, number][] {
    const raw: [number, number][] = [[cx, cy]];

    if (mode === 'horizontal') {
        raw.push([cols - 1 - cx, cy]);
    } else if (mode === 'vertical') {
        raw.push([cx, rows - 1 - cy]);
    } else if (mode === 'diagonal') {
        // Point-symmetric across map center works cleanly on both square and rectangular maps,
        // while keeping exact anti-diagonal reflection when cols === rows.
        if (cols === rows) {
            raw.push([rows - 1 - cy, cols - 1 - cx]);
        } else {
            raw.push([cols - 1 - cx, rows - 1 - cy]);
        }
    } else if (mode === 'quad') {
        raw.push([cols - 1 - cx, cy]);
        raw.push([cx, rows - 1 - cy]);
        raw.push([cols - 1 - cx, rows - 1 - cy]);
    } else if (mode === 'radial4') {
        // 90°, 180°, 270° rotational symmetry normalized to cols x rows
        const nx = cols > 1 ? cx / (cols - 1) : 0.5;
        const ny = rows > 1 ? cy / (rows - 1) : 0.5;
        raw.push([Math.round((1 - ny) * (cols - 1)), Math.round(nx * (rows - 1))]);
        raw.push([cols - 1 - cx, rows - 1 - cy]);
        raw.push([Math.round(ny * (cols - 1)), Math.round((1 - nx) * (rows - 1))]);
    }

    const seen = new Set<string>();
    const results: [number, number][] = [];
    for (const [tx, ty] of raw) {
        if (tx < 0 || tx >= cols || ty < 0 || ty >= rows) continue;
        const key = `${tx},${ty}`;
        if (seen.has(key)) continue;
        seen.add(key);
        results.push([tx, ty]);
    }
    return results;
}

/**
 * Computes deduplicated symmetric world pixel coordinates (map width = cols * tileSize, height = rows * tileSize).
 */
export function getSymmetricWorldPoints(
    wx: number,
    wy: number,
    cols: number,
    rows: number,
    mode: SymmetryMode,
    tileSize: number = 20,
): SymmetricWorldPoint[] {
    const mapW = cols * tileSize;
    const mapH = rows * tileSize;
    const clampX = (v: number) => Math.max(tileSize * 0.5, Math.min(mapW - tileSize * 0.5, v));
    const clampY = (v: number) => Math.max(tileSize * 0.5, Math.min(mapH - tileSize * 0.5, v));

    const candidates: SymmetricWorldPoint[] = [{ x: clampX(wx), y: clampY(wy), isMirrored: false }];

    if (mode === 'horizontal') {
        candidates.push({ x: clampX(mapW - wx), y: clampY(wy), isMirrored: true });
    } else if (mode === 'vertical') {
        candidates.push({ x: clampX(wx), y: clampY(mapH - wy), isMirrored: true });
    } else if (mode === 'diagonal') {
        if (cols === rows) {
            candidates.push({ x: clampX(mapH - wy), y: clampY(mapW - wx), isMirrored: true });
        } else {
            candidates.push({ x: clampX(mapW - wx), y: clampY(mapH - wy), isMirrored: true });
        }
    } else if (mode === 'quad') {
        candidates.push({ x: clampX(mapW - wx), y: clampY(wy), isMirrored: true });
        candidates.push({ x: clampX(wx), y: clampY(mapH - wy), isMirrored: true });
        candidates.push({ x: clampX(mapW - wx), y: clampY(mapH - wy), isMirrored: true });
    } else if (mode === 'radial4') {
        const nx = mapW > 0 ? wx / mapW : 0.5;
        const ny = mapH > 0 ? wy / mapH : 0.5;
        candidates.push({ x: clampX((1 - ny) * mapW), y: clampY(nx * mapH), isMirrored: true });
        candidates.push({ x: clampX(mapW - wx), y: clampY(mapH - wy), isMirrored: true });
        candidates.push({ x: clampX(ny * mapW), y: clampY((1 - nx) * mapH), isMirrored: true });
    }

    const deduped: SymmetricWorldPoint[] = [];
    for (const pt of candidates) {
        const duplicate = deduped.some(existing => Math.hypot(existing.x - pt.x, existing.y - pt.y) < 4);
        if (!duplicate) deduped.push(pt);
    }
    return deduped;
}

/**
 * Flips player (0) <-> AI (1) faction alignment on mirrored entity copies while preserving neutral (2, 3).
 */
export function mirrorFactionForSymmetry(faction: number, isMirrored: boolean): number {
    if (!isMirrored) return faction;
    if (faction === 0) return 1;
    if (faction === 1) return 0;
    return faction;
}

/**
 * Returns canvas axis guide lines for visualizing active symmetry planes in the Map Editor.
 */
export function getSymmetryAxisGuides(
    cols: number,
    rows: number,
    mode: SymmetryMode,
    tileSize: number = 20,
): SymmetryGuideLine[] {
    const w = cols * tileSize;
    const h = rows * tileSize;
    if (mode === 'horizontal') {
        return [{ x1: w / 2, y1: 0, x2: w / 2, y2: h }];
    }
    if (mode === 'vertical') {
        return [{ x1: 0, y1: h / 2, x2: w, y2: h / 2 }];
    }
    if (mode === 'diagonal') {
        return [{ x1: 0, y1: h, x2: w, y2: 0 }];
    }
    if (mode === 'quad' || mode === 'radial4') {
        return [
            { x1: w / 2, y1: 0, x2: w / 2, y2: h },
            { x1: 0, y1: h / 2, x2: w, y2: h / 2 },
        ];
    }
    return [];
}

function isInPrimaryHalf(x: number, y: number, w: number, h: number, mode: SymmetryMode): boolean {
    if (mode === 'horizontal') return x <= w / 2;
    if (mode === 'vertical') return y <= h / 2;
    if (mode === 'diagonal') return (x / Math.max(1, w)) + (y / Math.max(1, h)) <= 1.0001;
    if (mode === 'quad' || mode === 'radial4') return x <= w / 2 && y <= h / 2;
    return true;
}

/**
 * Mirrors the primary half/quadrant of a CustomMapData across the specified SymmetryMode
 * to automatically balance terrain, spawns, resources, creeps, shops, buildings, and units.
 * Mutates `mapData` in place (call saveHistoryState before/after in the editor).
 */
export function mirrorMapFromHalf(mapData: CustomMapData, mode: SymmetryMode, tileSize: number = 20): void {
    const effectiveMode: SymmetryMode = mode === 'none' ? 'diagonal' : mode;
    const { cols, rows } = mapData;
    const w = cols * tileSize;
    const h = rows * tileSize;

    // 1. Mirror Terrain Tiles from primary half/quadrant
    for (let x = 0; x < cols; x++) {
        for (let y = 0; y < rows; y++) {
            const cx = (x + 0.5) * tileSize;
            const cy = (y + 0.5) * tileSize;
            if (!isInPrimaryHalf(cx, cy, w, h, effectiveMode)) continue;
            const tile = mapData.tileGrid[x][y];
            const symCoords = getSymmetricTileCoordinates(x, y, cols, rows, effectiveMode);
            for (const [tx, ty] of symCoords) {
                mapData.tileGrid[tx][ty] = tile;
            }
        }
    }

    // 2. Mirror Enemy Base from Player Base (furthest symmetric point)
    const basePoints = getSymmetricWorldPoints(mapData.playerBase.x, mapData.playerBase.y, cols, rows, effectiveMode, tileSize);
    if (basePoints.length > 1) {
        let best = basePoints[1];
        let bestDist = -1;
        for (let i = 1; i < basePoints.length; i++) {
            const d = Math.hypot(basePoints[i].x - mapData.playerBase.x, basePoints[i].y - mapData.playerBase.y);
            if (d > bestDist) {
                bestDist = d;
                best = basePoints[i];
            }
        }
        mapData.enemyBase = { x: Math.round(best.x), y: Math.round(best.y) };
    }

    // 3. Mirror Point Lists (Gold, Trees, Stone)
    const mirrorPoints = (list: { x: number; y: number }[]) => {
        const primaries = list.filter(pt => isInPrimaryHalf(pt.x, pt.y, w, h, effectiveMode));
        const next: { x: number; y: number }[] = [];
        for (const pt of primaries) {
            const symPts = getSymmetricWorldPoints(pt.x, pt.y, cols, rows, effectiveMode, tileSize);
            for (const sp of symPts) {
                if (!next.some(e => Math.hypot(e.x - sp.x, e.y - sp.y) < 10)) {
                    next.push({ x: Math.round(sp.x), y: Math.round(sp.y) });
                }
            }
        }
        return next;
    };

    mapData.resourceNodes = mirrorPoints(mapData.resourceNodes);
    mapData.treeNodes = mirrorPoints(mapData.treeNodes);
    mapData.stoneNodes = mirrorPoints(mapData.stoneNodes);

    // 4. Mirror Creep Camps
    const primaryCamps = mapData.camps.filter(c => isInPrimaryHalf(c.x, c.y, w, h, effectiveMode));
    const nextCamps: CustomMapData['camps'] = [];
    let campId = 1;
    for (const c of primaryCamps) {
        const symPts = getSymmetricWorldPoints(c.x, c.y, cols, rows, effectiveMode, tileSize);
        for (const sp of symPts) {
            if (!nextCamps.some(e => Math.hypot(e.x - sp.x, e.y - sp.y) < 16)) {
                nextCamps.push({
                    id: campId++,
                    tier: c.tier,
                    x: Math.round(sp.x),
                    y: Math.round(sp.y),
                    name: c.name,
                });
            }
        }
    }
    mapData.camps = nextCamps;

    // 5. Mirror Shops
    const primaryShops = mapData.shops.filter(s => isInPrimaryHalf(s.x, s.y, w, h, effectiveMode));
    const nextShops: CustomMapData['shops'] = [];
    for (const s of primaryShops) {
        const symPts = getSymmetricWorldPoints(s.x, s.y, cols, rows, effectiveMode, tileSize);
        for (const sp of symPts) {
            if (!nextShops.some(e => Math.hypot(e.x - sp.x, e.y - sp.y) < 16)) {
                nextShops.push({ type: s.type, x: Math.round(sp.x), y: Math.round(sp.y) });
            }
        }
    }
    mapData.shops = nextShops;

    // 6. Mirror Placed Buildings & Units with faction flipping (0 <-> 1)
    const mirrorPlaced = (entities: PlacedEntityData[], prefix: string): PlacedEntityData[] => {
        const primaries = entities.filter(ent => isInPrimaryHalf(ent.x, ent.y, w, h, effectiveMode));
        const next: PlacedEntityData[] = [];
        let idx = 0;
        for (const ent of primaries) {
            const symPts = getSymmetricWorldPoints(ent.x, ent.y, cols, rows, effectiveMode, tileSize);
            for (const sp of symPts) {
                if (next.some(e => Math.hypot(e.x - sp.x, e.y - sp.y) < 10 && e.type === ent.type)) continue;
                next.push({
                    ...ent,
                    id: sp.isMirrored ? `${prefix}_sym_${idx++}_${ent.id}` : ent.id,
                    x: Math.round(sp.x),
                    y: Math.round(sp.y),
                    faction: mirrorFactionForSymmetry(ent.faction, sp.isMirrored),
                });
            }
        }
        return next;
    };

    mapData.placedBuildings = mirrorPlaced(mapData.placedBuildings, 'bld');
    mapData.placedUnits = mirrorPlaced(mapData.placedUnits, 'unit');
}
