import { EditorTileType, type CustomMapData } from '../config/CustomScenarioTypes';
import { validateMapPathability } from './MapPathability';
import type { SymmetryMode } from './MapSymmetry';

export type FairnessStatus = 'pass' | 'warn' | 'fail';

export interface FairnessCheck {
    id: string;
    label: string;
    status: FairnessStatus;
    detail: string;
    hint?: string;
}

export interface MapFairnessMetrics {
    shortestPathTiles: number;
    baseDistancePx: number;
    playerNearGold: number;
    enemyNearGold: number;
    playerNearTrees: number;
    enemyNearTrees: number;
    playerNearStone: number;
    enemyNearStone: number;
    playerCreepWeight: number;
    enemyCreepWeight: number;
    passablePct: number;
    terrainSymmetryPct: number;
}

export interface MapFairnessReport {
    score: number;
    grade: 'S' | 'A' | 'B' | 'C' | 'F';
    readyForPlay: boolean;
    checks: FairnessCheck[];
    metrics: MapFairnessMetrics;
}

const TILE_SIZE = 20;
const BASE_EXPANSION_RADIUS_PX = 460;
const CREEP_PROXIMITY_RADIUS_PX = 620;

function isWalkable(tile: number | undefined): boolean {
    return tile !== undefined && tile !== EditorTileType.Water && tile !== EditorTileType.Rock;
}

function countWithinRadius(
    nodes: readonly { x: number; y: number }[],
    origin: { x: number; y: number },
    radius: number,
): number {
    let count = 0;
    for (let i = 0; i < nodes.length; i++) {
        if (Math.hypot(nodes[i].x - origin.x, nodes[i].y - origin.y) <= radius) {
            count++;
        }
    }
    return count;
}

/**
 * Evaluates terrain mirror similarity under the best of horizontal, vertical, or point/diagonal symmetry
 * (or the explicitly requested symmetry mode when provided and not 'none').
 */
export function computeTerrainSymmetryPct(
    map: Pick<CustomMapData, 'cols' | 'rows' | 'tileGrid'>,
    preferredMode: SymmetryMode = 'none',
): number {
    const { cols, rows, tileGrid } = map;
    if (!tileGrid || cols <= 0 || rows <= 0 || tileGrid.length !== cols) return 0;

    const total = cols * rows;
    const scoreAxis = (mapCoord: (x: number, y: number) => [number, number]): number => {
        let matches = 0;
        for (let x = 0; x < cols; x++) {
            const col = tileGrid[x];
            if (!col) continue;
            for (let y = 0; y < rows; y++) {
                const [mx, my] = mapCoord(x, y);
                if (col[y] === tileGrid[mx]?.[my]) matches++;
            }
        }
        return Math.round((matches / total) * 100);
    };

    const diagScore = () =>
        scoreAxis((x, y) => (cols === rows ? [rows - 1 - y, cols - 1 - x] : [cols - 1 - x, rows - 1 - y]));
    const horizScore = () => scoreAxis((x, y) => [cols - 1 - x, y]);
    const vertScore = () => scoreAxis((x, y) => [x, rows - 1 - y]);

    if (preferredMode === 'horizontal') return horizScore();
    if (preferredMode === 'vertical') return vertScore();
    if (preferredMode === 'diagonal') return diagScore();
    if (preferredMode === 'quad' || preferredMode === 'radial4') {
        return Math.round((horizScore() + vertScore()) / 2);
    }
    return Math.max(diagScore(), horizScore(), vertScore());
}

/**
 * Evaluates competitive balance and structural health of a custom RTS map.
 * Produces a 0–100 fairness score, letter grade, actionable pass/warn/fail checks, and raw metrics.
 */
export function validateMapFairness(
    map: CustomMapData,
    preferredSymmetry: SymmetryMode = 'none',
): MapFairnessReport {
    const checks: FairnessCheck[] = [];
    let score = 100;

    const pathRes = validateMapPathability(map);
    const mapW = map.cols * TILE_SIZE;
    const mapH = map.rows * TILE_SIZE;
    const baseDistPx = Math.round(Math.hypot(map.enemyBase.x - map.playerBase.x, map.enemyBase.y - map.playerBase.y));

    // 1. Ground Pathability & Rush Distance
    if (!pathRes.reachable) {
        score -= 40;
        checks.push({
            id: 'pathability',
            label: 'Ground Pathability',
            status: 'fail',
            detail: pathRes.warnings[0] || 'No ground route connects Player and Enemy bases.',
            hint: 'Paint a passable Grass, Dirt, or Road bridge between both bases.',
        });
    } else if (pathRes.shortestPathTiles < 24) {
        score -= 14;
        checks.push({
            id: 'pathability',
            label: 'Ground Pathability',
            status: 'warn',
            detail: `Connected (${pathRes.shortestPathTiles} tiles), but bases are very close.`,
            hint: 'Separate bases by at least 24 tiles to prevent instant worker rushes.',
        });
    } else {
        checks.push({
            id: 'pathability',
            label: 'Ground Pathability',
            status: 'pass',
            detail: `Verified ground route: ${pathRes.shortestPathTiles} tiles (${baseDistPx}px).`,
        });
    }

    // 2. Spawn Position Symmetry (center distance balance)
    const centerX = mapW / 2;
    const centerY = mapH / 2;
    const pCenterDist = Math.hypot(map.playerBase.x - centerX, map.playerBase.y - centerY);
    const eCenterDist = Math.hypot(map.enemyBase.x - centerX, map.enemyBase.y - centerY);
    const maxCenterDist = Math.max(1, pCenterDist, eCenterDist);
    const centerDiffRatio = Math.abs(pCenterDist - eCenterDist) / maxCenterDist;

    if (baseDistPx < 220) {
        score -= 20;
        checks.push({
            id: 'spawnSymmetry',
            label: 'Spawn Symmetry',
            status: 'fail',
            detail: `Bases are only ${baseDistPx}px apart.`,
            hint: 'Move Player and Enemy spawns to opposite corners or flanks.',
        });
    } else if (centerDiffRatio > 0.16) {
        score -= 10;
        checks.push({
            id: 'spawnSymmetry',
            label: 'Spawn Symmetry',
            status: 'warn',
            detail: `Center offset mismatch (${Math.round(centerDiffRatio * 100)}%).`,
            hint: 'Use Mirror Map or place spawns equidistant from the map center.',
        });
    } else {
        checks.push({
            id: 'spawnSymmetry',
            label: 'Spawn Symmetry',
            status: 'pass',
            detail: `Balanced center spacing (${Math.round(centerDiffRatio * 100)}% delta).`,
        });
    }

    // 3. Gold Mine Parity
    const playerNearGold = countWithinRadius(map.resourceNodes, map.playerBase, BASE_EXPANSION_RADIUS_PX);
    const enemyNearGold = countWithinRadius(map.resourceNodes, map.enemyBase, BASE_EXPANSION_RADIUS_PX);
    const goldDiff = Math.abs(playerNearGold - enemyNearGold);

    if (map.resourceNodes.length === 0 || (playerNearGold === 0 && enemyNearGold === 0)) {
        score -= 25;
        checks.push({
            id: 'goldParity',
            label: 'Gold Mine Parity',
            status: 'fail',
            detail: `Player: ${playerNearGold} / Enemy: ${enemyNearGold} nearby gold mines.`,
            hint: 'Place at least 1 Gold Mine within 460px of each starting base.',
        });
    } else if (playerNearGold === 0 || enemyNearGold === 0) {
        score -= 20;
        checks.push({
            id: 'goldParity',
            label: 'Gold Mine Parity',
            status: 'fail',
            detail: `Unbalanced start — Player: ${playerNearGold} vs Enemy: ${enemyNearGold} gold.`,
            hint: 'Give both bases an equal number of starting Gold Mines.',
        });
    } else if (goldDiff > 0) {
        score -= Math.min(14, goldDiff * 7);
        checks.push({
            id: 'goldParity',
            label: 'Gold Mine Parity',
            status: 'warn',
            detail: `Player: ${playerNearGold} vs Enemy: ${enemyNearGold} gold mines within 460px.`,
            hint: 'Enable Symmetry or run Mirror Map to match gold mines.',
        });
    } else {
        checks.push({
            id: 'goldParity',
            label: 'Gold Mine Parity',
            status: 'pass',
            detail: `Equal starting gold (${playerNearGold} vs ${enemyNearGold}, ${map.resourceNodes.length} total).`,
        });
    }

    // 4. Lumber & Stone Parity
    const playerNearTrees = countWithinRadius(map.treeNodes, map.playerBase, BASE_EXPANSION_RADIUS_PX);
    const enemyNearTrees = countWithinRadius(map.treeNodes, map.enemyBase, BASE_EXPANSION_RADIUS_PX);
    const playerNearStone = countWithinRadius(map.stoneNodes, map.playerBase, BASE_EXPANSION_RADIUS_PX);
    const enemyNearStone = countWithinRadius(map.stoneNodes, map.enemyBase, BASE_EXPANSION_RADIUS_PX);

    const treeDiff = Math.abs(playerNearTrees - enemyNearTrees);
    const stoneDiff = Math.abs(playerNearStone - enemyNearStone);

    if (playerNearTrees === 0 || enemyNearTrees === 0) {
        score -= 10;
        checks.push({
            id: 'lumberStoneParity',
            label: 'Lumber & Stone Parity',
            status: 'warn',
            detail: `Trees ${playerNearTrees}:${enemyNearTrees} | Stone ${playerNearStone}:${enemyNearStone}.`,
            hint: 'Ensure both bases have nearby Tree Groves for early economy.',
        });
    } else if (treeDiff > 2 || stoneDiff > 1) {
        score -= 8;
        checks.push({
            id: 'lumberStoneParity',
            label: 'Lumber & Stone Parity',
            status: 'warn',
            detail: `Trees ${playerNearTrees}:${enemyNearTrees} | Stone ${playerNearStone}:${enemyNearStone}.`,
            hint: 'Mirror resource nodes to equalize lumber and stone access.',
        });
    } else {
        checks.push({
            id: 'lumberStoneParity',
            label: 'Lumber & Stone Parity',
            status: 'pass',
            detail: `Trees ${playerNearTrees}:${enemyNearTrees} | Stone ${playerNearStone}:${enemyNearStone}.`,
        });
    }

    // 5. Creep Camp Balance
    let playerCreepWeight = 0;
    let enemyCreepWeight = 0;
    for (const c of map.camps) {
        const dp = Math.hypot(c.x - map.playerBase.x, c.y - map.playerBase.y);
        const de = Math.hypot(c.x - map.enemyBase.x, c.y - map.enemyBase.y);
        if (dp <= CREEP_PROXIMITY_RADIUS_PX && dp + 40 < de) playerCreepWeight += c.tier;
        else if (de <= CREEP_PROXIMITY_RADIUS_PX && de + 40 < dp) enemyCreepWeight += c.tier;
    }

    const creepDiff = Math.abs(playerCreepWeight - enemyCreepWeight);
    if (map.camps.length > 0 && creepDiff > 2) {
        score -= 8;
        checks.push({
            id: 'creepBalance',
            label: 'Creep Camp Balance',
            status: 'warn',
            detail: `Near-base creep tier weight ${playerCreepWeight} vs ${enemyCreepWeight}.`,
            hint: 'Mirror creep camps so both heroes have equal XP routes.',
        });
    } else {
        checks.push({
            id: 'creepBalance',
            label: 'Creep Camp Balance',
            status: 'pass',
            detail: map.camps.length === 0
                ? 'No creep camps placed (pure skirmish).'
                : `Balanced creep weight (${playerCreepWeight} vs ${enemyCreepWeight}, ${map.camps.length} camps).`,
        });
    }

    // 6. Passable Terrain & Mirror Symmetry
    let passableCount = 0;
    const totalTiles = Math.max(1, map.cols * map.rows);
    for (let x = 0; x < map.cols; x++) {
        const col = map.tileGrid[x];
        if (!col) continue;
        for (let y = 0; y < map.rows; y++) {
            if (isWalkable(col[y])) passableCount++;
        }
    }
    const passablePct = Math.round((passableCount / totalTiles) * 100);
    const terrainSymmetryPct = computeTerrainSymmetryPct(map, preferredSymmetry);

    if (passablePct < 30) {
        score -= 16;
        checks.push({
            id: 'terrainPlayability',
            label: 'Terrain & Symmetry',
            status: 'fail',
            detail: `Only ${passablePct}% passable land (${terrainSymmetryPct}% symmetric).`,
            hint: 'Clear excess Water or Rock cliffs so armies can maneuver.',
        });
    } else if (passablePct < 45 || terrainSymmetryPct < 65) {
        score -= 7;
        checks.push({
            id: 'terrainPlayability',
            label: 'Terrain & Symmetry',
            status: 'warn',
            detail: `${passablePct}% passable land | ${terrainSymmetryPct}% terrain symmetry.`,
            hint: 'Use Auto-Mirror Balance to raise terrain symmetry above 85%.',
        });
    } else {
        checks.push({
            id: 'terrainPlayability',
            label: 'Terrain & Symmetry',
            status: 'pass',
            detail: `${passablePct}% passable land | ${terrainSymmetryPct}% terrain symmetry.`,
        });
    }

    const clampedScore = Math.max(0, Math.min(100, Math.round(score)));
    const readyForPlay = !checks.some(c => c.status === 'fail');
    const grade: MapFairnessReport['grade'] =
        !readyForPlay ? 'F'
        : clampedScore >= 92 ? 'S'
        : clampedScore >= 80 ? 'A'
        : clampedScore >= 65 ? 'B'
        : clampedScore >= 50 ? 'C'
        : 'F';

    return {
        score: clampedScore,
        grade,
        readyForPlay,
        checks,
        metrics: {
            shortestPathTiles: pathRes.shortestPathTiles,
            baseDistancePx: baseDistPx,
            playerNearGold,
            enemyNearGold,
            playerNearTrees,
            enemyNearTrees,
            playerNearStone,
            enemyNearStone,
            playerCreepWeight,
            enemyCreepWeight,
            passablePct,
            terrainSymmetryPct,
        },
    };
}
