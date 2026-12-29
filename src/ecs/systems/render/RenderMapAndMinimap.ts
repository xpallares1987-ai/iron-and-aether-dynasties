/**
 * Static Map / Blight Redraw, Tactical Minimap Overlays, World Skirmish Objectives,
 * Resource Saturation Rings, and Environmental / Weather Particle Passes.
 */
import * as PIXI from 'pixi.js';
import type { GameContext } from '../../Systems';
import {
    ActiveCraters,
    ActiveEntities,
    ActiveObserverWards,
    ActiveSmokeScreens,
    AetheriumCrystalState,
    Combat,
    Faction,
    GlobalCelestialState,
    SacredSiteState,
    Transform,
    UnitType,
    WorkerState,
} from '../../Components';
import {
    getNodeDepletionStage,
    OPTIMAL_WORKERS_PER_NODE,
    type ResourceNode,
    type ResourceNodeKind,
} from '../../../economy/ResourceNodes';
import { SKIRMISH_OBJECTIVES } from '../../../world/SkirmishObjectives';
import { TileType } from '../../../map/MapGenerator';

/** Rebuilds dirty blight tiles and static map obstacle/resource sprites. */
export function redrawBlightAndStaticMap(gameCtx: GameContext): void {
    const { mapGraphics, blightGraphics } = gameCtx;

    if (gameCtx.blightNeedsRedraw) {
        blightGraphics.clear();
        const ff = gameCtx.enemyFlowField;
        for (let r = 0; r < ff.rows; r++) {
            for (let c = 0; c < ff.cols; c++) {
                const idx = r * ff.cols + c;
                if (gameCtx.blightMap[idx] === 1) {
                    blightGraphics.rect(c * ff.cellSize, r * ff.cellSize, ff.cellSize, ff.cellSize).fill({ color: 0x3d0c5f });
                } else if (gameCtx.blightMap[idx] === 2) {
                    blightGraphics.rect(c * ff.cellSize, r * ff.cellSize, ff.cellSize, ff.cellSize).fill({ color: 0x14532d });
                }
            }
        }
    }

    if (gameCtx.mapNeedsRedraw) {
        mapGraphics.clear();
        const ff = gameCtx.enemyFlowField;

        for (let r = 0; r < ff.rows; r++) {
            for (let c = 0; c < ff.cols; c++) {
                const idx = r * ff.cols + c;
                if (ff.costField[idx] === 255) {
                    const px = c * ff.cellSize + ff.cellSize / 2;
                    const py = r * ff.cellSize + ff.cellSize / 2;
                    mapGraphics.circle(px, py + 2, 4).fill({ color: 0x4a2e1b });
                    mapGraphics.circle(px, py - 4, 8).fill({ color: 0x064e3b });
                }
            }
        }

        const removedSprites = gameCtx.mapSpriteContainer.removeChildren();
        for (const s of removedSprites) {
            s.destroy();
        }

        for (const node of gameCtx.resourceNodes) {
            const sprite = new PIXI.Sprite(gameCtx.textures.mine);
            sprite.anchor.set(0.5);
            sprite.position.set(node.x, node.y);
            sprite.width = 40;
            sprite.height = 40;
            sprite.blendMode = 'multiply';
            gameCtx.mapSpriteContainer.addChild(sprite);
        }

        for (const node of gameCtx.treeNodes) {
            const sprite = new PIXI.Sprite(gameCtx.textures.tree);
            sprite.anchor.set(0.5);
            sprite.position.set(node.x, node.y);
            sprite.width = 40;
            sprite.height = 40;
            sprite.blendMode = 'multiply';
            gameCtx.mapSpriteContainer.addChild(sprite);
        }

        for (const node of gameCtx.stoneNodes) {
            const sprite = new PIXI.Sprite(gameCtx.textures.stone);
            sprite.anchor.set(0.5);
            sprite.position.set(node.x, node.y);
            sprite.width = 40;
            sprite.height = 40;
            sprite.blendMode = 'multiply';
            gameCtx.mapSpriteContainer.addChild(sprite);
        }

        gameCtx.mapNeedsRedraw = false;
    }
}

/**
 * Draws tactical minimap overlays: elevation ridges & river fords, resource depletion rings,
 * skirmish objectives, expanding alert pings, and observer ward beacons.
 */
export function drawMinimapTacticalOverlays(gameCtx: GameContext): void {
    if (!gameCtx.minimapNeedsUpdate) return;
    const mmFilter = gameCtx.minimapFilter ?? 'all';

    // 1. Elevation Ridges & River Fords overlay
    if (mmFilter === 'elevation' && gameCtx.elevationMap && gameCtx.tileGrid) {
        const cols = gameCtx.tileGrid.length;
        const rows = gameCtx.tileGrid[0]?.length ?? 0;
        for (let r = 0; r < rows; r += 2) {
            for (let c = 0; c < cols; c += 2) {
                if (gameCtx.elevationMap[r * cols + c] >= 2) {
                    gameCtx.minimapGraphics.rect(c * 20, r * 20, 40, 40).fill({ color: 0xf59e0b, alpha: 0.42 });
                }
            }
        }
        if (gameCtx.riverFords) {
            for (const ford of gameCtx.riverFords) {
                gameCtx.minimapGraphics.circle(ford.x, ford.y, 26).fill({ color: 0x38bdf8, alpha: 0.85 });
                gameCtx.minimapGraphics.circle(ford.x, ford.y, 34).stroke({ color: 0xffffff, width: 6, alpha: 0.7 });
            }
        }
    }

    // 2. Economy live resource depletion rings
    if (mmFilter === 'economy') {
        const drawResNodes = (nodes: ResourceNode[] | undefined, kind: ResourceNodeKind, fullColor: number) => {
            if (!nodes) return;
            for (const n of nodes) {
                const stage = getNodeDepletionStage(n, kind);
                const col = stage === 'depleted' ? 0x7f1d1d : (stage === 'low' ? 0xf97316 : fullColor);
                gameCtx.minimapGraphics.circle(n.x, n.y, 28).fill({ color: col, alpha: stage === 'depleted' ? 0.55 : 0.92 });
                gameCtx.minimapGraphics.circle(n.x, n.y, 36).stroke({ color: stage === 'low' ? 0xfef08a : 0xffffff, width: 5, alpha: 0.65 });
            }
        };
        drawResNodes(gameCtx.resourceNodes, 'gold', 0xfacc15);
        drawResNodes(gameCtx.treeNodes, 'wood', 0x22c55e);
        drawResNodes(gameCtx.stoneNodes, 'stone', 0xcbd5e1);
    }

    // 3. Skirmish Objectives (Shrine, Supply Depot, Relic Tower)
    if (mmFilter === 'objectives' || mmFilter === 'all') {
        const emphasize = mmFilter === 'objectives';
        for (let s = 0; s < SKIRMISH_OBJECTIVES.length; s++) {
            const sx = SacredSiteState.x[s];
            const sy = SacredSiteState.y[s];
            if (!sx && !sy) continue;
            const owner = SacredSiteState.controllingFaction[s];
            const capProg = SacredSiteState.captureProgress[s];
            const capFac = SacredSiteState.capturingFaction[s];
            const ringCol = owner === 0 ? 0x3b82f6 : (owner === 1 ? 0xef4444 : SKIRMISH_OBJECTIVES[s].accentColor);
            const r = emphasize ? 42 : 24;
            gameCtx.minimapGraphics.poly([
                sx, sy - r,
                sx + r, sy,
                sx, sy + r,
                sx - r, sy,
            ], true).fill({ color: ringCol, alpha: emphasize ? 0.85 : 0.65 }).stroke({ color: 0xffffff, width: emphasize ? 10 : 6, alpha: 0.9 });
            if (capProg > 0) {
                const capCol = capFac === 0 ? 0x38bdf8 : 0xf97316;
                const haloR = r + 14 + Math.min(20, (capProg / 15) * 20);
                gameCtx.minimapGraphics.circle(sx, sy, haloR).stroke({ color: capCol, width: emphasize ? 10 : 7, alpha: 0.9 });
            }
        }
    }

    // 4. Minimap Pings (color-coded by alert category)
    if (gameCtx.minimapPings && gameCtx.minimapPings.length > 0) {
        for (const ping of gameCtx.minimapPings) {
            const ratio = 1 - (ping.life / ping.maxLife);
            const pingRadius = 18 + ratio * 95;
            const pingAlpha = Math.max(0, ping.life / ping.maxLife);
            const pingCol = ping.color ?? 0xff2222;
            gameCtx.minimapGraphics.circle(ping.x, ping.y, pingRadius).stroke({ color: pingCol, width: 14, alpha: pingAlpha });
        }
    }

    // 5. Observer Ward minimap beacons
    if (ActiveObserverWards.wards.length > 0) {
        for (const ward of ActiveObserverWards.wards) {
            if (ward.faction !== 0) continue;
            const lifeRatio = ward.duration / ward.maxDuration;
            const wardAlpha = 0.5 + lifeRatio * 0.5;
            gameCtx.minimapGraphics.circle(ward.x, ward.y, 7).fill({ color: 0x22c55e, alpha: wardAlpha });
            gameCtx.minimapGraphics.circle(ward.x, ward.y, 7).stroke({ width: 1.5, color: 0xffffff, alpha: wardAlpha * 0.8 });
        }
    }
}

/**
 * Draws Skirmish Objective crests & capture rings, Resource Node depletion & worker
 * saturation pips, and viewport-culled river currents & swaying foliage.
 */
export function drawWorldObjectivesAndResources(
    selectionGraphics: PIXI.Graphics,
    gameCtx: GameContext,
    viewLeft: number,
    viewRight: number,
    viewTop: number,
    viewBottom: number,
    camScale: number,
): void {
    // 1. Capturable Skirmish Objectives
    for (let s = 0; s < 3; s++) {
        const sx = SacredSiteState.x[s];
        const sy = SacredSiteState.y[s];
        if (sx === 0 && sy === 0) continue;

        const objDef = SKIRMISH_OBJECTIVES[s];
        const ctrl = SacredSiteState.controllingFaction[s];
        const prog = SacredSiteState.captureProgress[s];
        const sColor = ctrl === 0 ? 0x38bdf8 : (ctrl === 1 ? 0xef4444 : (ctrl === 2 ? 0xa855f7 : (ctrl === 3 ? 0x22c55e : (objDef ? objDef.accentColor : 0x94a3b8))));
        const pulse = Math.sin(Date.now() * 0.005 + s) * 3;

        selectionGraphics.circle(sx, sy, 70 + pulse).stroke({ width: 2.2, color: sColor, alpha: 0.78 });
        selectionGraphics.circle(sx, sy, 70).fill({ color: sColor, alpha: 0.1 });
        if (s === 0) {
            selectionGraphics.poly([sx, sy - 16, sx + 14, sy, sx, sy + 16, sx - 14, sy]).fill({ color: sColor, alpha: 0.88 }).stroke({ width: 1.5, color: 0xf8fafc });
        } else if (s === 1) {
            selectionGraphics.roundRect(sx - 13, sy - 11, 26, 22, 3).fill({ color: sColor, alpha: 0.88 }).stroke({ width: 1.5, color: 0xfef3c7 });
        } else {
            selectionGraphics.poly([sx, sy - 18, sx + 12, sy + 12, sx - 12, sy + 12]).fill({ color: sColor, alpha: 0.88 }).stroke({ width: 1.5, color: 0xf8fafc });
        }

        if (prog > 0) {
            const arcAngle = (prog / 15.0) * Math.PI * 2;
            selectionGraphics.arc(sx, sy, 36, -Math.PI / 2, -Math.PI / 2 + arcAngle).stroke({ width: 3.8, color: 0xfbbf24, alpha: 0.95 });
        }
    }

    // 2. Resource Node Depletion Rings & Live Worker Saturation Pips (n/6)
    const drawResourceNodeOverlays = (nodes: ResourceNode[], kind: ResourceNodeKind, baseColor: number) => {
        for (let nIdx = 0; nIdx < nodes.length; nIdx++) {
            const node = nodes[nIdx];
            if (node.x < viewLeft - 60 || node.x > viewRight + 60 || node.y < viewTop - 60 || node.y > viewBottom + 60) continue;
            const stage = getNodeDepletionStage(node, kind);
            const maxAmt = node.maxAmount && node.maxAmount > 0 ? node.maxAmount : 1800;
            const amt = typeof node.amount === 'number' ? node.amount : maxAmt;
            const ratio = Math.max(0, Math.min(1, amt / maxAmt));

            let assigned = 0;
            const dCount = ActiveEntities.count;
            const dArr = ActiveEntities.dense;
            for (let k = 0; k < dCount; k++) {
                const eid = dArr[k];
                if (UnitType[eid] !== 1 || Faction[eid] !== 0 || Combat.hp[eid] <= 0) continue;
                const ws = WorkerState[eid];
                const matchesKind = (kind === 'gold' && (ws === 0 || ws === 1))
                    || (kind === 'wood' && (ws === 2 || ws === 3))
                    || (kind === 'stone' && (ws === 4 || ws === 5));
                if (!matchesKind) continue;
                const dx = Transform.x[eid] - node.x;
                const dy = Transform.y[eid] - node.y;
                if (dx * dx + dy * dy <= 14400) assigned++;
            }

            const ringColor = stage === 'depleted' ? 0x475569 : (stage === 'low' ? 0xef4444 : (stage === 'worn' ? 0xf59e0b : baseColor));
            if (stage === 'depleted') {
                selectionGraphics.circle(node.x, node.y, 18).fill({ color: 0x0f172a, alpha: 0.55 }).stroke({ width: 1.5, color: 0x475569, alpha: 0.8 });
            } else {
                selectionGraphics.arc(node.x, node.y, 22, -Math.PI / 2, -Math.PI / 2 + ratio * Math.PI * 2)
                    .stroke({ width: 2.2, color: ringColor, alpha: 0.8 });
            }

            if (assigned > 0 || stage === 'low') {
                const badgeW = 36;
                const bx = node.x - badgeW / 2;
                const by = node.y - 31;
                const oversat = assigned > OPTIMAL_WORKERS_PER_NODE;
                selectionGraphics.roundRect(bx, by, badgeW, 7, 2)
                    .fill({ color: 0x0f172a, alpha: 0.86 })
                    .stroke({ width: 1, color: oversat ? 0xef4444 : (assigned >= OPTIMAL_WORKERS_PER_NODE ? 0x22c55e : 0x64748b), alpha: 0.9 });
                const pips = Math.min(OPTIMAL_WORKERS_PER_NODE, assigned);
                for (let p = 0; p < OPTIMAL_WORKERS_PER_NODE; p++) {
                    const pipColor = p < pips ? (oversat ? 0xef4444 : 0x4ade80) : 0x334155;
                    selectionGraphics.rect(bx + 3 + p * 5.2, by + 2, 3.8, 3).fill({ color: pipColor });
                }
            }
        }
    };
    drawResourceNodeOverlays(gameCtx.resourceNodes as ResourceNode[], 'gold', 0xfbbf24);
    drawResourceNodeOverlays(gameCtx.treeNodes as ResourceNode[], 'wood', 0x4ade80);
    drawResourceNodeOverlays(gameCtx.stoneNodes as ResourceNode[], 'stone', 0x94a3b8);

    // 3. Viewport-culled Animated River Currents & Swaying Foliage Details
    if (gameCtx.tileGrid && gameCtx.currentViewLayer === 0) {
        const tAnim = Date.now() * 0.0022;
        const cStart = Math.max(0, Math.floor(viewLeft / 20));
        const cEnd = Math.min(gameCtx.tileGrid.length - 1, Math.ceil(viewRight / 20));
        const rStart = Math.max(0, Math.floor(viewTop / 20));
        const rEnd = Math.min((gameCtx.tileGrid[0]?.length ?? 1) - 1, Math.ceil(viewBottom / 20));
        const step = camScale < 0.45 ? 4 : 2;
        for (let cx = cStart; cx <= cEnd; cx += step) {
            const colTiles = gameCtx.tileGrid[cx];
            if (!colTiles) continue;
            for (let ry = rStart; ry <= rEnd; ry += step) {
                const tile = colTiles[ry];
                if (tile === TileType.Water) {
                    const drift = ((tAnim * 9 + (cx * 7 + ry * 11)) % 14);
                    const wx = cx * 20 + 2 + drift * 0.6;
                    const wy = ry * 20 + 8 + Math.sin(tAnim + cx) * 2.5;
                    selectionGraphics.moveTo(wx, wy).lineTo(wx + 6, wy).stroke({ width: 1.1, color: 0xbae6fd, alpha: 0.32 });
                } else if (tile === TileType.Grass && ((cx * 17 + ry * 31) % 19) === 0) {
                    const sway = Math.sin(tAnim * 1.4 + cx * 0.5 + ry * 0.3) * 2.2;
                    const gx = cx * 20 + 10;
                    const gy = ry * 20 + 14;
                    selectionGraphics.moveTo(gx, gy).lineTo(gx + sway, gy - 6).stroke({ width: 1.1, color: 0x4ade80, alpha: 0.4 });
                }
            }
        }
    }
}

/**
 * Draws Aetherium Crystal patches, blast craters, volumetric smoke screens,
 * Underdark spore motes, seasonal floating particles, and weather effects.
 */
export function drawEnvironmentalAndWeatherEffects(
    selectionGraphics: PIXI.Graphics,
    gameCtx: GameContext,
    viewLeft: number,
    viewRight: number,
    viewTop: number,
    viewBottom: number,
): void {
    // Spreading Aetherium Crystal Fields
    for (const patch of AetheriumCrystalState.crystalPatches) {
        if (patch.amount <= 0) continue;
        const pulse = Math.sin(Date.now() * 0.003 + patch.x) * 2;
        const rad = Math.min(35, 15 + (patch.amount / patch.maxAmount) * 20);

        selectionGraphics.circle(patch.x, patch.y, rad + pulse).fill({ color: 0x10b981, alpha: 0.25 });
        selectionGraphics.circle(patch.x, patch.y, rad).stroke({ width: 1.5, color: 0x34d399, alpha: 0.8 });

        for (let c = 0; c < 5; c++) {
            const ang = (c / 5) * Math.PI * 2;
            const cx = patch.x + Math.cos(ang) * (rad * 0.6);
            const cy = patch.y + Math.sin(ang) * (rad * 0.6);
            selectionGraphics.circle(cx, cy, 4 + pulse * 0.5).fill({ color: 0x6ee7b7, alpha: 0.9 });
        }
    }

    // Dynamic Blast Craters
    for (const crater of ActiveCraters.craters) {
        selectionGraphics.circle(crater.x, crater.y, crater.radius).fill({ color: 0x0f172a, alpha: 0.75 });
        selectionGraphics.circle(crater.x, crater.y, crater.radius).stroke({ width: 2, color: 0x334155, alpha: 0.8 });
        selectionGraphics.circle(crater.x, crater.y, crater.radius * 0.5).fill({ color: 0x020617, alpha: 0.9 });
    }

    // Tactical Volumetric Smoke Screens
    for (const smoke of ActiveSmokeScreens.smokeScreens) {
        const pulse = Math.sin(Date.now() * 0.003 + smoke.x) * 4;
        selectionGraphics.circle(smoke.x, smoke.y, smoke.radius + pulse).fill({ color: 0x94a3b8, alpha: 0.35 });
        selectionGraphics.circle(smoke.x, smoke.y, smoke.radius * 0.7 + pulse).fill({ color: 0xe2e8f0, alpha: 0.25 });
        for (let p = 0; p < 6; p++) {
            const pa = (p / 6) * Math.PI * 2 + Date.now() * 0.001;
            const px = smoke.x + Math.cos(pa) * (smoke.radius * 0.5);
            const py = smoke.y + Math.sin(pa) * (smoke.radius * 0.5);
            selectionGraphics.circle(px, py, 18).fill({ color: 0xcbd5e1, alpha: 0.3 });
        }
    }

    const vWidth = viewRight - viewLeft;
    const vHeight = viewBottom - viewTop;
    const now = Date.now();

    // Underdark Ambient Bioluminescent Spore Motes
    if (gameCtx.currentViewLayer === 1) {
        for (let s = 0; s < 25; s++) {
            const sx = viewLeft + ((now * 0.05 + s * 97) % vWidth);
            const sy = viewTop + ((now * 0.03 + s * 131) % vHeight);
            const sCol = s % 2 === 0 ? 0x22d3ee : 0xa855f7;
            selectionGraphics.circle(sx, sy, 1.5).fill({ color: sCol, alpha: 0.6 });
        }
    }

    // Seasonal Atmospheric Floating Particle Overlays
    const season = GlobalCelestialState.currentSeason;
    if (season === 'Autumn') {
        for (let l = 0; l < 25; l++) {
            const lx = viewLeft + ((now * 0.08 + Math.sin(now * 0.001 + l) * 20 + l * 83) % vWidth);
            const ly = viewTop + ((now * 0.12 + l * 107) % vHeight);
            gameCtx.particleGraphics.ellipse(lx, ly, 4, 2).fill({ color: l % 2 === 0 ? 0xd97706 : 0xb45309, alpha: 0.65 });
        }
    } else if (season === 'Spring') {
        for (let p = 0; p < 20; p++) {
            const px = viewLeft + ((now * 0.06 + Math.sin(now * 0.001 + p) * 15 + p * 91) % vWidth);
            const py = viewTop + ((now * 0.08 + p * 113) % vHeight);
            gameCtx.particleGraphics.circle(px, py, 2.5).fill({ color: 0xf472b6, alpha: 0.55 });
        }
    } else if (season === 'Winter') {
        for (let s = 0; s < 30; s++) {
            const sx = viewLeft + ((now * 0.1 + Math.sin(now * 0.001 + s) * 15 + s * 67) % vWidth);
            const sy = viewTop + ((now * 0.2 + s * 79) % vHeight);
            gameCtx.particleGraphics.circle(sx, sy, 2).fill({ color: 0xffffff, alpha: 0.6 });
        }
    }

    // Dynamic Weather Atmospheric Particle Effects & Sky Flash
    const weather = gameCtx.currentWeather;
    if (weather === 'Rain') {
        for (let r = 0; r < 40; r++) {
            const rx = viewLeft + ((now * 0.4 + r * 67) % vWidth);
            const ry = viewTop + ((now * 0.9 + r * 83) % vHeight);
            gameCtx.particleGraphics.moveTo(rx, ry);
            gameCtx.particleGraphics.lineTo(rx - 4, ry + 16);
            gameCtx.particleGraphics.stroke({ width: 1.5, color: 0x38bdf8, alpha: 0.6 });
        }
    } else if (weather === 'Blizzard') {
        for (let s = 0; s < 55; s++) {
            const sx = viewLeft + ((now * 0.25 + Math.sin(now * 0.002 + s) * 30 + s * 53) % vWidth);
            const sy = viewTop + ((now * 0.35 + s * 71) % vHeight);
            const snowSize = (s % 3) + 2;
            gameCtx.particleGraphics.circle(sx, sy, snowSize).fill({ color: 0xffffff, alpha: 0.75 });
        }
    } else if (weather === 'Sandstorm') {
        for (let d = 0; d < 30; d++) {
            const dx = viewLeft + ((now * 0.6 + d * 97) % vWidth);
            const dy = viewTop + ((now * 0.15 + d * 61) % vHeight);
            gameCtx.particleGraphics.ellipse(dx, dy, 12, 4).fill({ color: 0xd97706, alpha: 0.35 });
        }
    } else if (weather === 'Thunderstorm') {
        for (let r = 0; r < 50; r++) {
            const rx = viewLeft + ((now * 0.5 + r * 59) % vWidth);
            const ry = viewTop + ((now * 1.1 + r * 79) % vHeight);
            gameCtx.particleGraphics.moveTo(rx, ry);
            gameCtx.particleGraphics.lineTo(rx - 6, ry + 20);
            gameCtx.particleGraphics.stroke({ width: 1.8, color: 0x818cf8, alpha: 0.65 });
        }
    }

    if (gameCtx.lightningFlashAlpha && gameCtx.lightningFlashAlpha > 0) {
        selectionGraphics.rect(viewLeft, viewTop, vWidth, vHeight).fill({ color: 0xffffff, alpha: gameCtx.lightningFlashAlpha * 0.65 });
    }
}
