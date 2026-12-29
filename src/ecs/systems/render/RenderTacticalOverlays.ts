/**
 * Tactical Battlefield Overlays:
 * - Selected unit range previews, dashed geometry, & formation guides
 * - Waypoints, patrol loops, rally pennants, & ground order pings
 * - Strategic NATO LOD icons when zoomed out
 * - Construction site scaffolding & unit materialization bar
 */
import * as PIXI from 'pixi.js';
import type { GameContext } from '../../Systems';
import { constructionStage, STAGE_HEIGHT } from '../../../economy/ConstructionRules';
import { materializeFraction } from '../../../economy/Materialize';
import {
    Combat,
    ComponentMask,
    Faction,
    Flying,
    FormationOffsetX,
    FormationOffsetY,
    GarrisonedIn,
    HeroProgression,
    Masks,
    MoraleState,
    Patrol,
    Render,
    Selected,
    Squad,
    SquadTargetX,
    SquadTargetY,
    Transform,
    UnitLayer,
    UnitType,
} from '../../Components';
import { computeRangePreview } from '../../../render/CombatVisuals';
import {
    classifyRallyTarget,
    computePathChevrons,
    getOrderPingPalette,
    getRallyVisualStyle,
    type RallyTargetKind,
} from '../../../render/GroundOrderPings';
import { isStaticStructure } from '../../structureTypes';

/** Sprite tint per construction stage: raw timber, framed, plastered, nearly finished. */
export const STAGE_TINT: readonly number[] = [0x8b7355, 0xb8a27a, 0xd8ccb0, 0xf2eee4];

export interface ConstructionGfx {
    sprite: PIXI.Sprite;
    ui: PIXI.Graphics;
    /** Sprite scale.y before construction squashed it; undefined when not under construction. */
    constBaseScaleY?: number;
}

/**
 * Draws a structure under construction rising from its base: the sprite is cut
 * down to the current stage's height (bottom edge fixed) and a foundation plus
 * scaffolding is drawn over the part still to build. Restores the sprite once
 * the site is finished.
 */
export function drawConstructionSite(g: ConstructionGfx, i: number, progress: number): void {
    const sprite = g.sprite;
    if (progress <= 0) {
        if (g.constBaseScaleY !== undefined) {
            sprite.scale.y = g.constBaseScaleY;
            sprite.y = 0;
            g.constBaseScaleY = undefined;
        }
        return;
    }
    if (g.constBaseScaleY === undefined) g.constBaseScaleY = sprite.scale.y;
    const stage = constructionStage(progress);
    const frac = STAGE_HEIGHT[stage];
    const fullH = Math.abs(sprite.texture.height * g.constBaseScaleY);
    sprite.scale.y = g.constBaseScaleY * frac;
    sprite.y = fullH * (1 - frac) / 2; // keep the bottom edge where the finished building stands

    const r = Math.max(12, Render.radius[i]);
    const top = -fullH / 2;
    const bottom = fullH / 2;
    const builtTop = bottom - fullH * frac;
    // Foundation slab
    g.ui.rect(-r, bottom - 4, r * 2, 5).fill({ color: 0x6b5b45, alpha: 0.9 });
    // Scaffold poles over the whole height, planks over the unbuilt part
    const poles = [-r, -r / 3, r / 3, r];
    for (const x of poles) {
        g.ui.moveTo(x, bottom).lineTo(x, top).stroke({ width: 1.5, color: 0x8b5a2b, alpha: 0.9 });
    }
    for (let y = builtTop; y > top; y -= 8) {
        g.ui.moveTo(-r, y).lineTo(r, y).stroke({ width: 1, color: 0xa0703c, alpha: 0.8 });
    }
    if (stage < 2) {
        // Cross-bracing while the frame is still open
        g.ui.moveTo(-r, bottom).lineTo(r, top).stroke({ width: 1, color: 0x8b5a2b, alpha: 0.6 });
        g.ui.moveTo(r, bottom).lineTo(-r, top).stroke({ width: 1, color: 0x8b5a2b, alpha: 0.6 });
    }
}

/** Violet bar above a summoned / hired unit while it materializes. */
export function drawMaterializeBar(g: { ui: PIXI.Graphics }, i: number): void {
    const f = materializeFraction(i);
    g.ui.rect(-12, -34, 24, 3).fill({ color: 0x000000, alpha: 0.7 });
    g.ui.rect(-12, -34, 24 * f, 3).fill({ color: 0xc084fc });
}

export function drawStrategicNatoIcons(
    selectionGraphics: PIXI.Graphics,
    gameCtx: GameContext,
    activeCount: number,
    dense: Int32Array,
): void {
    if (gameCtx.camera.scale >= 0.45) return;
    const iconScale = Math.min(2.8, 0.45 / gameCtx.camera.scale);
    const sz = 8 * iconScale;
    const viewLayer = gameCtx.currentViewLayer || 0;

    for (let k = 0; k < activeCount; k++) {
        const i = dense[k];
        if ((Masks[i] & ComponentMask.Transform) === 0 || Combat.hp[i] <= 0) continue;
        if (GarrisonedIn[i] !== -1) continue;
        if (UnitLayer[i] !== viewLayer) continue;

        const ux = Transform.x[i];
        const uy = Transform.y[i];
        const fac = Faction[i];
        const ut = UnitType[i];
        const isHero = (Masks[i] & ComponentMask.Hero) !== 0 || HeroProgression.level[i] > 0;
        const isFlyer = Flying[i] === 1;

        const iconColor = fac === 0 ? 0x38bdf8 : (fac === 1 ? 0xef4444 : 0xf59e0b);

        if (Selected[i] === 1) {
            selectionGraphics.circle(ux, uy, sz * 1.5).stroke({ width: 2.5, color: 0x22c55e, alpha: 0.95 });
        }

        if (isHero) {
            selectionGraphics.circle(ux, uy, sz * 1.3).fill({ color: 0xf59e0b }).stroke({ width: 2, color: 0xffffff });
            selectionGraphics.poly([
                ux, uy - sz * 1.1,
                ux + sz * 0.4, uy - sz * 0.2,
                ux + sz * 1.0, uy,
                ux + sz * 0.4, uy + sz * 0.4,
                ux, uy + sz * 0.8,
                ux - sz * 0.4, uy + sz * 0.4,
                ux - sz * 1.0, uy,
                ux - sz * 0.4, uy - sz * 0.2,
            ]).fill({ color: 0x78350f });
        } else if (isFlyer) {
            selectionGraphics.poly([
                ux, uy - sz * 1.2,
                ux + sz * 1.1, uy + sz * 0.8,
                ux, uy + sz * 0.3,
                ux - sz * 1.1, uy + sz * 0.8,
            ]).fill({ color: iconColor }).stroke({ width: 1.5, color: 0xffffff });
        } else if (ut === 13 || ut === 26 || ut === 27 || (ut >= 230 && ut <= 232)) {
            selectionGraphics.circle(ux, uy, sz).fill({ color: 0x0f172a }).stroke({ width: 2, color: iconColor });
            selectionGraphics.circle(ux, uy, sz * 0.4).fill({ color: iconColor });
        } else if (ut === 8 || ut === 21 || ut === 35) {
            selectionGraphics.rect(ux - sz, uy - sz * 0.7, sz * 2, sz * 1.4).fill({ color: iconColor }).stroke({ width: 1.5, color: 0xffffff });
            selectionGraphics.moveTo(ux - sz, uy + sz * 0.7);
            selectionGraphics.lineTo(ux + sz, uy - sz * 0.7);
            selectionGraphics.stroke({ width: 1.8, color: 0x000000 });
        } else if (ut === 2 || ut === 17 || ut === 43) {
            selectionGraphics.poly([
                ux, uy - sz,
                ux + sz, uy,
                ux, uy + sz,
                ux - sz, uy,
            ]).fill({ color: iconColor }).stroke({ width: 1.5, color: 0xffffff });
            selectionGraphics.moveTo(ux, uy - sz * 0.6);
            selectionGraphics.lineTo(ux, uy + sz * 0.6);
            selectionGraphics.stroke({ width: 1.5, color: 0x000000 });
        } else if (ut === 1) {
            selectionGraphics.poly([
                ux - sz * 0.8, uy - sz * 0.6,
                ux + sz * 0.8, uy - sz * 0.6,
                ux, uy + sz * 0.8,
            ]).fill({ color: iconColor }).stroke({ width: 1.2, color: 0xffffff });
        } else if (ut === 4 || ut === 5 || ut === 7 || ut === 9 || ut === 10 || ut === 11 || ut === 22 || ut === 23 || ut === 240) {
            selectionGraphics.rect(ux - sz * 1.2, uy - sz * 1.2, sz * 2.4, sz * 2.4).fill({ color: 0x1e293b }).stroke({ width: 2, color: iconColor });
        } else if (ut >= 260 && ut <= 263) {
            selectionGraphics.circle(ux, uy, sz * 1.2).fill({ color: 0x0f172a }).stroke({ width: 2, color: 0xfacc15 });
            selectionGraphics.poly([
                ux + sz * 0.2, uy - sz * 0.8,
                ux - sz * 0.4, uy,
                ux, uy,
                ux - sz * 0.2, uy + sz * 0.8,
                ux + sz * 0.4, uy,
                ux, uy,
            ]).fill({ color: 0xfacc15 });
        } else {
            selectionGraphics.poly([
                ux, uy - sz,
                ux + sz, uy,
                ux, uy + sz,
                ux - sz, uy,
            ]).fill({ color: iconColor }).stroke({ width: 1.5, color: 0xffffff });
            selectionGraphics.moveTo(ux - sz * 0.5, uy - sz * 0.5);
            selectionGraphics.lineTo(ux + sz * 0.5, uy + sz * 0.5);
            selectionGraphics.moveTo(ux - sz * 0.5, uy + sz * 0.5);
            selectionGraphics.lineTo(ux + sz * 0.5, uy - sz * 0.5);
            selectionGraphics.stroke({ width: 1.5, color: 0x000000 });
        }
    }
}

export function drawDashedCircle(
    gfx: PIXI.Graphics,
    cx: number,
    cy: number,
    radius: number,
    color: number,
    width: number,
    alpha: number,
    segments: number = 36,
): void {
    if (radius < 10) return;
    const step = (Math.PI * 2) / segments;
    const dashFrac = 0.56;
    for (let s = 0; s < segments; s++) {
        const a0 = s * step;
        const a1 = a0 + step * dashFrac;
        gfx.moveTo(cx + Math.cos(a0) * radius, cy + Math.sin(a0) * radius);
        gfx.lineTo(cx + Math.cos(a1) * radius, cy + Math.sin(a1) * radius);
    }
    gfx.stroke({ width, color, alpha });
}

export function drawSelectedRangePreviews(
    gfx: PIXI.Graphics,
    gameCtx: GameContext,
    activeCount: number,
    dense: Int32Array,
): void {
    const viewLayer = gameCtx.currentViewLayer || 0;
    const mode = gameCtx.interactionMode;
    let drawn = 0;
    const MAX_RINGS = 12;

    for (let k = 0; k < activeCount && drawn < MAX_RINGS; k++) {
        const i = dense[k];
        if ((Masks[i] & ComponentMask.Transform) === 0 || Combat.hp[i] <= 0) continue;
        if (Selected[i] !== 1) continue;
        if (GarrisonedIn[i] !== -1) continue;
        if (UnitLayer[i] !== viewLayer) continue;

        const isHero = (Masks[i] & ComponentMask.Hero) !== 0;
        const spec = computeRangePreview(UnitType[i], Combat.attackRange[i], isHero, mode);
        if (!spec) continue;

        const ux = Transform.x[i];
        const uy = Transform.y[i];
        if (spec.fillAlpha > 0) {
            gfx.circle(ux, uy, spec.radius).fill({ color: spec.color, alpha: spec.fillAlpha });
        }
        drawDashedCircle(gfx, ux, uy, spec.radius, spec.color, 1.5, spec.alpha, spec.radius >= 180 ? 44 : 32);

        if (spec.secondaryRadius && spec.secondaryColor) {
            drawDashedCircle(gfx, ux, uy, spec.secondaryRadius, spec.secondaryColor, 1.2, 0.34, 48);
        }
        drawn++;
    }
}

export function drawDashedSegment(
    gfx: PIXI.Graphics,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    dashLen: number,
    gapLen: number,
    color: number,
    width: number,
    alpha: number,
): void {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const total = Math.hypot(dx, dy);
    if (total < 1) return;
    const ux = dx / total;
    const uy = dy / total;
    const step = dashLen + gapLen;
    for (let d = 0; d < total; d += step) {
        const end = Math.min(total, d + dashLen);
        gfx.moveTo(x1 + ux * d, y1 + uy * d);
        gfx.lineTo(x1 + ux * end, y1 + uy * end);
    }
    gfx.stroke({ width, color, alpha });
}

function drawDirectionalChevrons(
    gfx: PIXI.Graphics,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    color: number,
    alpha: number,
    phase: number,
): void {
    const chevrons = computePathChevrons(x1, y1, x2, y2, 62, phase);
    if (chevrons.length === 0) return;
    const arm = 5.5;
    for (let i = 0; i < chevrons.length; i++) {
        const c = chevrons[i];
        const leftAng = c.angle + Math.PI * 0.78;
        const rightAng = c.angle - Math.PI * 0.78;
        gfx.moveTo(c.x + Math.cos(leftAng) * arm, c.y + Math.sin(leftAng) * arm);
        gfx.lineTo(c.x, c.y);
        gfx.lineTo(c.x + Math.cos(rightAng) * arm, c.y + Math.sin(rightAng) * arm);
    }
    gfx.stroke({ width: 1.8, color, alpha });
}

function drawWaypointNode(gfx: PIXI.Graphics, x: number, y: number, color: number, radius: number = 5, outerHalo: boolean = false): void {
    if (outerHalo) {
        gfx.circle(x, y, radius + 4).stroke({ width: 1.3, color, alpha: 0.45 });
    }
    gfx.poly([
        x, y - radius,
        x + radius, y,
        x, y + radius,
        x - radius, y,
    ]).fill({ color, alpha: 0.92 }).stroke({ width: 1.4, color: 0x0f172a, alpha: 0.95 });
}

function drawRallyFlag(gfx: PIXI.Graphics, x: number, y: number, targetKind: RallyTargetKind, timeSec: number): void {
    const style = getRallyVisualStyle(targetKind);
    const pulse = 0.5 + 0.5 * Math.sin(timeSec * 5.2);
    const flutter = Math.sin(timeSec * 8.5 + x * 0.05) * 2.4;

    gfx.ellipse(x + 2, y + 2, 9, 4.5).fill({ color: 0x020617, alpha: 0.42 });
    gfx.circle(x, y, 7.5 + pulse * 3.5).stroke({ width: 1.5, color: style.lineColor, alpha: 0.45 + (1 - pulse) * 0.35 });
    gfx.circle(x, y, 4.5).fill({ color: style.flagColor, alpha: 0.35 }).stroke({ width: 1.6, color: style.lineColor, alpha: 0.92 });

    gfx.moveTo(x, y).lineTo(x, y - 26).stroke({ width: 2.2, color: 0xfef3c7, alpha: 0.96 });
    gfx.circle(x, y - 27, 2.2).fill({ color: 0xfde047, alpha: 0.98 });

    gfx.poly([
        x, y - 25,
        x + 17, y - 19 + flutter,
        x + 13, y - 15 + flutter * 0.6,
        x, y - 11,
    ])
        .fill({ color: style.flagColor, alpha: 0.96 })
        .stroke({ width: 1.3, color: style.strokeColor, alpha: 0.95 });
}

export function drawGroundOrderPings(gfx: PIXI.Graphics, gameCtx: GameContext): void {
    const pings = gameCtx.groundOrderPings?.getActive();
    if (!pings || pings.length === 0) return;

    for (let i = 0; i < pings.length; i++) {
        const ping = pings[i];
        const t = Math.max(0, Math.min(1, ping.age / ping.duration));
        const easeOut = 1 - (1 - t) * (1 - t);
        const fade = Math.max(0, 1 - t);
        const pal = getOrderPingPalette(ping.kind);

        const outerR = 4 + easeOut * pal.maxRadius;
        gfx.circle(ping.x, ping.y, outerR).stroke({ width: 2.2 * fade + 0.6, color: pal.primary, alpha: fade * 0.9 });

        const innerR = ping.kind === 'move' || ping.kind === 'gather'
            ? Math.max(2, pal.maxRadius * 0.58 * (1 - easeOut))
            : 3 + easeOut * (pal.maxRadius * 0.52);
        gfx.circle(ping.x, ping.y, innerR).stroke({ width: 1.5, color: pal.accent, alpha: fade * 0.85 });

        if (ping.kind === 'attackMove') {
            const tickOut = 6 + (1 - easeOut) * 10;
            const tickIn = Math.max(2, tickOut - 5);
            gfx.moveTo(ping.x - tickOut, ping.y).lineTo(ping.x - tickIn, ping.y);
            gfx.moveTo(ping.x + tickIn, ping.y).lineTo(ping.x + tickOut, ping.y);
            gfx.moveTo(ping.x, ping.y - tickOut).lineTo(ping.x, ping.y - tickIn);
            gfx.moveTo(ping.x, ping.y + tickIn).lineTo(ping.x, ping.y + tickOut);
            gfx.stroke({ width: 2, color: pal.accent, alpha: fade * 0.95 });
        } else if (ping.kind === 'patrol') {
            const d = 5 + easeOut * 8;
            gfx.poly([ping.x, ping.y - d, ping.x + d, ping.y, ping.x, ping.y + d, ping.x - d, ping.y])
                .stroke({ width: 1.6, color: pal.accent, alpha: fade * 0.85 });
        } else if (ping.kind === 'rally' || ping.kind === 'gather') {
            gfx.circle(ping.x, ping.y, 3.2 * fade + 1).fill({ color: pal.accent, alpha: fade * 0.9 });
        }
    }
}

export function drawTacticalWaypointsAndRallies(
    gfx: PIXI.Graphics,
    gameCtx: GameContext,
    activeCount: number,
    dense: Int32Array,
): void {
    const wpMgr = gameCtx.waypoints!;
    const timeSec = gameCtx.gameTime ?? 0;
    const marchPhase = (timeSec * 42) % 62;
    const drawnChains = new Set<string>();
    const drawnRallies = new Set<string>();

    for (let k = 0; k < activeCount; k++) {
        const i = dense[k];
        if ((Masks[i] & ComponentMask.Transform) === 0 || Combat.hp[i] <= 0) continue;
        if (Selected[i] !== 1) continue;
        if (GarrisonedIn[i] !== -1) continue;
        if (UnitLayer[i] !== (gameCtx.currentViewLayer || 0)) continue;

        const ux = Transform.x[i];
        const uy = Transform.y[i];

        const rally = wpMgr.getRallyPoint(i);
        if (rally) {
            const targetKind = classifyRallyTarget(
                rally.x,
                rally.y,
                gameCtx.resourceNodes,
                gameCtx.treeNodes,
                gameCtx.stoneNodes,
            );
            const rStyle = getRallyVisualStyle(targetKind);
            drawDashedSegment(gfx, ux, uy, rally.x, rally.y, 10, 7, rStyle.lineColor, 2.1, 0.85);
            drawDirectionalChevrons(gfx, ux, uy, rally.x, rally.y, rStyle.lineColor, 0.9, marchPhase);
            const rKey = `${Math.round(rally.x / 4)},${Math.round(rally.y / 4)}`;
            if (!drawnRallies.has(rKey)) {
                drawnRallies.add(rKey);
                drawRallyFlag(gfx, rally.x, rally.y, targetKind, timeSec);
            }
            continue;
        }

        const queue = wpMgr.getQueue(i);
        if (Patrol.active[i] === 1) {
            const sx = Patrol.startX[i];
            const sy = Patrol.startY[i];
            const tx = Patrol.targetX[i];
            const ty = Patrol.targetY[i];
            const destX = Patrol.movingToTarget[i] === 1 ? tx : sx;
            const destY = Patrol.movingToTarget[i] === 1 ? ty : sy;
            drawDashedSegment(gfx, ux, uy, destX, destY, 8, 6, 0x22d3ee, 1.5, 0.55);

            const chainKey = `P:${Math.round(sx / 8)},${Math.round(sy / 8)}->${Math.round(tx / 8)},${Math.round(ty / 8)}:${queue.length}`;
            if (!drawnChains.has(chainKey)) {
                drawnChains.add(chainKey);
                drawDashedSegment(gfx, sx, sy, tx, ty, 9, 6, 0x22d3ee, 2, 0.84);
                drawDirectionalChevrons(gfx, sx, sy, tx, ty, 0x22d3ee, 0.82, marchPhase);
                drawWaypointNode(gfx, sx, sy, 0x22d3ee, 4.5, false);
                drawWaypointNode(gfx, tx, ty, 0x22d3ee, 5.5, true);

                let prevX = tx;
                let prevY = ty;
                let hasQueuedPatrol = false;
                for (let qIdx = 0; qIdx < queue.length; qIdx++) {
                    const node = queue[qIdx];
                    const nColor = node.kind === 'attackMove' ? 0xf43f5e : (node.kind === 'patrol' ? 0x22d3ee : 0x22c55e);
                    drawDashedSegment(gfx, prevX, prevY, node.x, node.y, 8, 6, nColor, 2, 0.85);
                    drawDirectionalChevrons(gfx, prevX, prevY, node.x, node.y, nColor, 0.8, marchPhase);
                    drawWaypointNode(gfx, node.x, node.y, nColor, 5, qIdx === queue.length - 1);
                    if (node.kind === 'patrol') hasQueuedPatrol = true;
                    prevX = node.x;
                    prevY = node.y;
                }
                if (hasQueuedPatrol) {
                    drawDashedSegment(gfx, prevX, prevY, sx, sy, 6, 6, 0x22d3ee, 1.4, 0.45);
                }
            }
            continue;
        }

        const active = wpMgr.getActiveOrder(i);
        if (!active && queue.length === 0) continue;

        const first = active ?? queue[0];
        const firstColor = first.kind === 'attackMove' ? 0xf43f5e : (first.kind === 'patrol' ? 0x22d3ee : 0x22c55e);
        drawDashedSegment(gfx, ux, uy, first.x, first.y, 8, 6, firstColor, 1.5, 0.45);

        const chainSig = `${first.kind}:${Math.round(first.x / 8)},${Math.round(first.y / 8)}:${queue.length}`;
        if (!drawnChains.has(chainSig)) {
            drawnChains.add(chainSig);
            drawDirectionalChevrons(gfx, ux, uy, first.x, first.y, firstColor, 0.72, marchPhase);
            drawWaypointNode(gfx, first.x, first.y, firstColor, 5, queue.length === 0);
            let prevX = first.x;
            let prevY = first.y;
            const startIdx = active ? 0 : 1;
            for (let qIdx = startIdx; qIdx < queue.length; qIdx++) {
                const node = queue[qIdx];
                const nColor = node.kind === 'attackMove' ? 0xf43f5e : (node.kind === 'patrol' ? 0x22d3ee : 0x22c55e);
                drawDashedSegment(gfx, prevX, prevY, node.x, node.y, 9, 6, nColor, 2, 0.85);
                drawDirectionalChevrons(gfx, prevX, prevY, node.x, node.y, nColor, 0.85, marchPhase);
                drawWaypointNode(gfx, node.x, node.y, nColor, 5, qIdx === queue.length - 1);
                prevX = node.x;
                prevY = node.y;
            }
        }
    }
}

export function drawSelectedFormationGuides(
    gfx: PIXI.Graphics,
    gameCtx: GameContext,
    activeCount: number,
    dense: Int32Array,
): void {
    const viewLayer = gameCtx.currentViewLayer || 0;
    const selectedMobile: number[] = [];
    const formCounts = [0, 0, 0, 0, 0, 0];
    let cx = 0;
    let cy = 0;
    let cosSum = 0;
    let sinSum = 0;

    for (let k = 0; k < activeCount; k++) {
        const i = dense[k];
        if ((Masks[i] & ComponentMask.Transform) === 0 || Combat.hp[i] <= 0) continue;
        if (Selected[i] !== 1) continue;
        if (GarrisonedIn[i] !== -1 || UnitLayer[i] !== viewLayer) continue;
        const ut = UnitType[i];
        if (isStaticStructure(ut) || ut === 4 || ut === 5 || ut === 7 || ut === 9 || ut === 10 || ut === 11) continue;
        selectedMobile.push(i);
        cx += Transform.x[i];
        cy += Transform.y[i];
        const ang = MoraleState.facingAngle[i] || 0;
        cosSum += Math.cos(ang);
        sinSum += Math.sin(ang);
        const f = MoraleState.formationType[i] || 0;
        if (f >= 0 && f < formCounts.length) formCounts[f]++;
    }

    const n = selectedMobile.length;
    if (n === 0) return;

    let dominant = 0;
    let bestCount = formCounts[0];
    for (let f = 1; f < formCounts.length; f++) {
        if (formCounts[f] > bestCount) {
            bestCount = formCounts[f];
            dominant = f;
        }
    }
    if (dominant === 0 && n < 3) return;

    cx /= n;
    cy /= n;
    const facing = (cosSum * cosSum + sinSum * sinSum > 0.001) ? Math.atan2(sinSum, cosSum) : 0;
    const fx = Math.cos(facing);
    const fy = Math.sin(facing);
    const rx = -fy;
    const ry = fx;

    let maxDist = 28;
    for (let k = 0; k < n; k++) {
        const id = selectedMobile[k];
        const d = Math.hypot(Transform.x[id] - cx, Transform.y[id] - cy);
        if (d > maxDist) maxDist = d;
    }
    const span = Math.min(125, Math.max(30, maxDist + 12));
    const toWorld = (fwd: number, right: number): [number, number] => [
        cx + fx * fwd + rx * right,
        cy + fy * fwd + ry * right,
    ];

    if (dominant === 1) {
        const [tipX, tipY] = toWorld(span * 0.95, 0);
        const [leftX, leftY] = toWorld(-span * 0.6, -span * 0.78);
        const [rightX, rightY] = toWorld(-span * 0.6, span * 0.78);
        gfx.moveTo(leftX, leftY).lineTo(tipX, tipY).lineTo(rightX, rightY)
            .stroke({ width: 2.4, color: 0xf59e0b, alpha: 0.72 });
        const [iTipX, iTipY] = toWorld(span * 0.55, 0);
        const [iLeftX, iLeftY] = toWorld(-span * 0.3, -span * 0.44);
        const [iRightX, iRightY] = toWorld(-span * 0.3, span * 0.44);
        gfx.moveTo(iLeftX, iLeftY).lineTo(iTipX, iTipY).lineTo(iRightX, iRightY)
            .stroke({ width: 1.5, color: 0xfef08a, alpha: 0.42 });
    } else if (dominant === 2) {
        const steps = 10;
        const arcSpan = Math.PI * 0.68;
        for (let s = 0; s <= steps; s++) {
            const a = facing - arcSpan / 2 + (arcSpan * s) / steps;
            const px = cx + Math.cos(a) * span * 0.85;
            const py = cy + Math.sin(a) * span * 0.85;
            if (s === 0) gfx.moveTo(px, py);
            else gfx.lineTo(px, py);
        }
        gfx.stroke({ width: 3.2, color: 0x38bdf8, alpha: 0.78 });
    } else if (dominant === 3) {
        const [lX, lY] = toWorld(span * 0.45, -span * 0.9);
        const [rX, rY] = toWorld(span * 0.45, span * 0.9);
        gfx.moveTo(lX, lY).lineTo(rX, rY).stroke({ width: 2.5, color: 0x22d3ee, alpha: 0.78 });
        const pikes = 5;
        for (let p = 0; p < pikes; p++) {
            const lateral = -span * 0.75 + (span * 1.5 * p) / (pikes - 1);
            const [bX, bY] = toWorld(span * 0.45, lateral);
            const [tX, tY] = toWorld(span * 0.92, lateral);
            gfx.moveTo(bX, bY).lineTo(tX, tY).stroke({ width: 1.8, color: 0xa5f3fc, alpha: 0.72 });
        }
    } else if (dominant === 4) {
        const [nX, nY] = toWorld(span * 0.95, 0);
        const [eX, eY] = toWorld(0, span * 0.95);
        const [sX, sY] = toWorld(-span * 0.95, 0);
        const [wX, wY] = toWorld(0, -span * 0.95);
        drawDashedSegment(gfx, nX, nY, eX, eY, 7, 6, 0x34d399, 1.8, 0.65);
        drawDashedSegment(gfx, eX, eY, sX, sY, 7, 6, 0x34d399, 1.8, 0.65);
        drawDashedSegment(gfx, sX, sY, wX, wY, 7, 6, 0x34d399, 1.8, 0.65);
        drawDashedSegment(gfx, wX, wY, nX, nY, 7, 6, 0x34d399, 1.8, 0.65);
    } else if (dominant === 5) {
        const h = span * 0.82;
        const [flX, flY] = toWorld(h, -h);
        const [frX, frY] = toWorld(h, h);
        const [brX, brY] = toWorld(-h, h);
        const [blX, blY] = toWorld(-h, -h);
        gfx.poly([flX, flY, frX, frY, brX, brY, blX, blY])
            .stroke({ width: 2.4, color: 0xfbbf24, alpha: 0.76 });
        const inner = h * 0.48;
        const [iflX, iflY] = toWorld(inner, -inner);
        const [ifrX, ifrY] = toWorld(inner, inner);
        const [ibrX, ibrY] = toWorld(-inner, inner);
        const [iblX, iblY] = toWorld(-inner, -inner);
        gfx.poly([iflX, iflY, ifrX, ifrY, ibrX, ibrY, iblX, iblY])
            .stroke({ width: 1.4, color: 0x60a5fa, alpha: 0.42 });
    } else {
        const [lX, lY] = toWorld(span * 0.42, -span * 0.8);
        const [rX, rY] = toWorld(span * 0.42, span * 0.8);
        const [midX, midY] = toWorld(span * 0.42, 0);
        const [tipX, tipY] = toWorld(span * 0.72, 0);
        gfx.moveTo(lX, lY).lineTo(rX, rY).stroke({ width: 1.8, color: 0x38bdf8, alpha: 0.5 });
        gfx.moveTo(midX, midY).lineTo(tipX, tipY).stroke({ width: 1.8, color: 0x38bdf8, alpha: 0.55 });
    }

    const squadId = Squad[selectedMobile[0]];
    if (squadId >= 0 && squadId < 10) {
        const tx = SquadTargetX[squadId];
        const ty = SquadTargetY[squadId];
        if (Math.hypot(tx - cx, ty - cy) > 36) {
            const slotColor = dominant === 1 ? 0xf59e0b
                : dominant === 5 ? 0xfbbf24
                : dominant === 4 ? 0x34d399
                : 0x38bdf8;
            for (let k = 0; k < n; k++) {
                const id = selectedMobile[k];
                if (Squad[id] !== squadId) continue;
                const sx = tx + FormationOffsetX[id];
                const sy = ty + FormationOffsetY[id];
                gfx.circle(sx, sy, 3.2).stroke({ width: 1.3, color: slotColor, alpha: 0.55 });
            }
        }
    }
}

/**
 * Draws the live right-click Drag-Formation ghost preview:
 * rotated unit destination slots, frontline axis, anchor reticle, and facing arrow.
 */
export function drawDragFormationPreview(
    gfx: PIXI.Graphics,
    gameCtx: GameContext,
): void {
    const preview = gameCtx.dragFormationPreview;
    if (!preview || !preview.isDragged || preview.slots.length === 0) return;

    const { anchorX, anchorY, currentX, currentY, facingAngle, formationColor, slots } = preview;
    const fx = Math.cos(facingAngle);
    const fy = Math.sin(facingAngle);
    const rx = -fy;
    const ry = fx;

    // 1. Anchor ring & dashed facing arrow to cursor
    gfx.circle(anchorX, anchorY, 6).fill({ color: formationColor, alpha: 0.25 }).stroke({ width: 2, color: formationColor, alpha: 0.92 });
    const arrowLen = Math.min(110, Math.max(32, preview.dragDistance));
    const tipX = anchorX + fx * arrowLen;
    const tipY = anchorY + fy * arrowLen;
    drawDashedSegment(gfx, anchorX, anchorY, currentX, currentY, 7, 5, formationColor, 2, 0.85);

    const headSize = 10;
    const leftAng = facingAngle + Math.PI * 0.78;
    const rightAng = facingAngle - Math.PI * 0.78;
    gfx.poly([
        tipX, tipY,
        tipX + Math.cos(leftAng) * headSize, tipY + Math.sin(leftAng) * headSize,
        tipX + Math.cos(rightAng) * headSize, tipY + Math.sin(rightAng) * headSize,
    ]).fill({ color: formationColor, alpha: 0.95 });

    // 2. Frontline reference bar perpendicular to facing direction
    let maxRight = 22;
    let maxFwd = 10;
    for (let i = 0; i < slots.length; i++) {
        const dx = slots[i].x - anchorX;
        const dy = slots[i].y - anchorY;
        const lateral = Math.abs(dx * rx + dy * ry);
        const fwd = dx * fx + dy * fy;
        if (lateral > maxRight) maxRight = lateral;
        if (fwd > maxFwd) maxFwd = fwd;
    }
    const barHalf = maxRight + 10;
    const barFwd = maxFwd + 12;
    const bLX = anchorX + fx * barFwd - rx * barHalf;
    const bLY = anchorY + fy * barFwd - ry * barHalf;
    const bRX = anchorX + fx * barFwd + rx * barHalf;
    const bRY = anchorY + fy * barFwd + ry * barHalf;
    gfx.moveTo(bLX, bLY).lineTo(bRX, bRY).stroke({ width: 2.2, color: formationColor, alpha: 0.72 });

    // 3. Individual unit ghost destination slots with directional tick
    for (let i = 0; i < slots.length; i++) {
        const s = slots[i];
        gfx.circle(s.x, s.y, 6.5)
            .fill({ color: formationColor, alpha: 0.24 })
            .stroke({ width: 1.6, color: formationColor, alpha: 0.92 });
        gfx.moveTo(s.x + fx * 3, s.y + fy * 3)
            .lineTo(s.x + fx * 9, s.y + fy * 9)
            .stroke({ width: 1.6, color: 0xfef9c3, alpha: 0.9 });
    }
}

