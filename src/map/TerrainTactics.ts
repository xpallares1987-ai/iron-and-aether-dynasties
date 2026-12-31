import { TileType } from './MapGenerator';

export const ELEVATION_LOW = 0;
export const ELEVATION_PLAINS = 1;
export const ELEVATION_HIGH = 2;

export interface HighGroundModifiers {
    damageMultiplier: number;
    visionMultiplier: number;
    isHighGround: boolean;
    isUphillPenalty: boolean;
}

export interface RiverFordPoint {
    col: number;
    row: number;
    x: number;
    y: number;
}

/**
 * Deterministic elevation field for high-ground tactical ridges and river chokepoints.
 * Water tiles sit at elevation 0; standard ground at 1; tactical plateaus/ridges at 2.
 * Base corners are kept flat (elevation 1) so starts remain symmetric and buildable.
 */
export function generateElevationMap(
    grid: TileType[][],
    cols: number,
    rows: number,
    seed: number = 1337
): Uint8Array {
    const map = new Uint8Array(cols * rows);
    const halfCols = cols * 0.5;
    const halfRows = rows * 0.5;

    for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
            const idx = r * cols + c;
            const tile = grid[c]?.[r] ?? TileType.Grass;
            if (tile === TileType.Water) {
                map[idx] = ELEVATION_LOW;
                continue;
            }
            if (tile === TileType.Rock) {
                map[idx] = ELEVATION_HIGH;
                continue;
            }

            // Keep spawn corners flat and fair (within 20 tiles of corners)
            const nearCorner =
                (c < 20 && r < 20) ||
                (c > cols - 21 && r > rows - 21) ||
                (c < 20 && r > rows - 21) ||
                (c > cols - 21 && r < 20);
            if (nearCorner || tile === TileType.Dirt) {
                map[idx] = ELEVATION_PLAINS;
                continue;
            }

            // Symmetric mid-map ridge bands overlooking rivers and central corridors
            const nx = (c - halfCols) / Math.max(1, halfCols);
            const ny = (r - halfRows) / Math.max(1, halfRows);
            const waveA = Math.sin((c * 0.11) + (seed * 0.013)) * Math.cos((r * 0.11) - (seed * 0.017));
            const waveB = Math.sin((nx * 3.1 + ny * 2.4) * Math.PI * 0.5);
            const ridgeScore = waveA * 0.65 + waveB * 0.35;

            // Only elevate inland tiles not immediately submerged
            const distCenter = Math.hypot(nx, ny);
            const isRidge = ridgeScore > 0.44 && distCenter > 0.14 && distCenter < 0.82;
            map[idx] = isRidge ? ELEVATION_HIGH : ELEVATION_PLAINS;
        }
    }

    // Light 1-pass smoothing to remove single-tile isolated spikes
    const smoothed = new Uint8Array(map);
    for (let r = 1; r < rows - 1; r++) {
        for (let c = 1; c < cols - 1; c++) {
            const idx = r * cols + c;
            if (map[idx] !== ELEVATION_HIGH) continue;
            let highNeighbors = 0;
            if (map[idx - 1] === ELEVATION_HIGH) highNeighbors++;
            if (map[idx + 1] === ELEVATION_HIGH) highNeighbors++;
            if (map[idx - cols] === ELEVATION_HIGH) highNeighbors++;
            if (map[idx + cols] === ELEVATION_HIGH) highNeighbors++;
            if (highNeighbors < 2) {
                smoothed[idx] = ELEVATION_PLAINS;
            }
        }
    }
    return smoothed;
}

/**
 * Carves passable shallow stone fords across contiguous water channels so maps
 * with rivers always have crisp tactical chokepoints in addition to built bridges.
 */
export function carveRiverFords(
    grid: TileType[][],
    cols: number,
    rows: number,
    tileSize: number = 20
): RiverFordPoint[] {
    const fords: RiverFordPoint[] = [];
    const sampleRows = [Math.floor(rows * 0.28), Math.floor(rows * 0.5), Math.floor(rows * 0.72)];

    for (const r of sampleRows) {
        if (r <= 2 || r >= rows - 3) continue;
        // Scan across row for narrow-to-medium water bands (2..12 tiles wide)
        let c = 6;
        while (c < cols - 6) {
            if (grid[c]?.[r] === TileType.Water) {
                const start = c;
                while (c < cols - 6 && grid[c]?.[r] === TileType.Water) c++;
                const span = c - start;
                if (span >= 2 && span <= 12) {
                    // Carve a 2-tile-high sandy/cobble ford chokepoint
                    for (let fc = start; fc < c; fc++) {
                        grid[fc][r] = TileType.Sand;
                        if (r + 1 < rows - 1 && grid[fc]?.[r + 1] === TileType.Water) {
                            grid[fc][r + 1] = TileType.Sand;
                        }
                    }
                    const midCol = Math.floor((start + c) * 0.5);
                    fords.push({
                        col: midCol,
                        row: r,
                        x: (midCol + 0.5) * tileSize,
                        y: (r + 0.5) * tileSize,
                    });
                }
            } else {
                c++;
            }
        }
    }

    return fords;
}

export function getElevationAtWorld(
    elevationMap: Uint8Array | undefined,
    cols: number,
    rows: number,
    tileSize: number,
    x: number,
    y: number
): number {
    if (!elevationMap || cols <= 0 || rows <= 0) return ELEVATION_PLAINS;
    const c = Math.max(0, Math.min(cols - 1, Math.floor(x / tileSize)));
    const r = Math.max(0, Math.min(rows - 1, Math.floor(y / tileSize)));
    return elevationMap[r * cols + c] ?? ELEVATION_PLAINS;
}

/**
 * Computes tactical damage and vision modifiers for elevation advantage.
 * Ranged and artillery units gain decisive leverage on high-ground ridges (+18% dmg, +25% vision).
 */
export function computeHighGroundModifiers(
    attackerElevation: number,
    defenderElevation: number,
    isRangedOrArtillery: boolean
): HighGroundModifiers {
    const diff = attackerElevation - defenderElevation;
    if (diff > 0) {
        return {
            damageMultiplier: isRangedOrArtillery ? 1.18 : 1.08,
            visionMultiplier: attackerElevation >= ELEVATION_HIGH ? 1.25 : 1.12,
            isHighGround: true,
            isUphillPenalty: false,
        };
    }
    if (diff < 0) {
        return {
            damageMultiplier: isRangedOrArtillery ? 0.88 : 0.94,
            visionMultiplier: 1.0,
            isHighGround: false,
            isUphillPenalty: true,
        };
    }
    return {
        damageMultiplier: 1.0,
        visionMultiplier: attackerElevation >= ELEVATION_HIGH ? 1.25 : 1.0,
        isHighGround: attackerElevation >= ELEVATION_HIGH,
        isUphillPenalty: false,
    };
}

export interface TerrainTacticalModifiers {
    name: string;
    shortBadge: string;
    tone: 'buff' | 'debuff' | 'alert' | 'neutral';
    speedMultiplier: number;
    /** Damage taken multiplier (>1 = exposed, <1 = defensive cover). */
    damageTakenMultiplier: number;
    visionMultiplier: number;
    summary: string;
}

/**
 * Computes tile + elevation tactical footing modifiers for ground units and HUD inspection.
 */
export function computeTerrainTileModifiers(
    tile: TileType,
    elevation: number,
    isWaterFrozen: boolean = false,
    factionName?: string,
): TerrainTacticalModifiers {
    if (tile === TileType.Water && isWaterFrozen) {
        return {
            name: 'Frozen Ice Bridge',
            shortBadge: 'Ice ⚠+12% Dmg',
            tone: 'alert',
            speedMultiplier: 0.92,
            damageTakenMultiplier: 1.12,
            visionMultiplier: 1.0,
            summary: 'Passable frozen river: exposed footing (+12% damage taken, melts when Blizzard ends).',
        };
    }

    if (elevation >= ELEVATION_HIGH || tile === TileType.Rock) {
        return {
            name: 'High Ground Ridge',
            shortBadge: 'Ridge ▲+18% Dmg',
            tone: 'buff',
            speedMultiplier: 0.96,
            damageTakenMultiplier: 0.92,
            visionMultiplier: 1.25,
            summary: 'Elevated ridge: +18% downhill ranged damage, +25% vision radius, -8% incoming damage.',
        };
    }

    if (tile === TileType.Blight) {
        const isUndead = factionName === 'Undead';
        return {
            name: 'Blighted Soil',
            shortBadge: isUndead ? 'Blight ▲+15% Spd' : 'Blight ▼-8% Spd',
            tone: isUndead ? 'buff' : 'debuff',
            speedMultiplier: isUndead ? 1.15 : 0.92,
            damageTakenMultiplier: isUndead ? 0.92 : 1.0,
            visionMultiplier: 1.0,
            summary: isUndead
                ? 'Unholy ground empowers Pale Dominion forces (+15% speed, -8% damage taken).'
                : 'Corrupted ground slows living troops (-8% march speed).',
        };
    }

    if (tile === TileType.Dirt) {
        return {
            name: 'Marching Road',
            shortBadge: 'Road ▲+8% Spd',
            tone: 'buff',
            speedMultiplier: 1.08,
            damageTakenMultiplier: 1.0,
            visionMultiplier: 1.0,
            summary: 'Hard-packed road grants +8% ground movement speed.',
        };
    }

    if (tile === TileType.Sand) {
        return {
            name: 'Sand / River Ford',
            shortBadge: 'Ford ▼Exposed',
            tone: 'debuff',
            speedMultiplier: 0.92,
            damageTakenMultiplier: 1.08,
            visionMultiplier: 1.0,
            summary: 'Loose sand & shallow ford: -8% speed and +8% incoming damage.',
        };
    }

    if (tile === TileType.Snow) {
        return {
            name: 'Deep Snow',
            shortBadge: 'Snow ▼-10% Spd',
            tone: 'debuff',
            speedMultiplier: 0.9,
            damageTakenMultiplier: 1.0,
            visionMultiplier: 1.0,
            summary: 'Snowdrifts slow ground infantry and siege (-10% march speed).',
        };
    }

    return {
        name: 'Open Plains',
        shortBadge: 'Plains',
        tone: 'neutral',
        speedMultiplier: 1.0,
        damageTakenMultiplier: 1.0,
        visionMultiplier: 1.0,
        summary: 'Standard level footing with no terrain penalties.',
    };
}

