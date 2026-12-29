/**
 * Dynamic Day-Night Directional Cast Shadows & Warm Night Light Pools.
 * Extracted from RenderSystem for clear separation and direct unit testing.
 */
import * as PIXI from 'pixi.js';
import type { GameContext } from '../../Systems';
import {
    Combat,
    ComponentMask,
    Flying,
    GarrisonedIn,
    Masks,
    Render,
    Transform,
    UnitLayer,
    UnitType,
} from '../../Components';
import {
    computeEntityShadowSpec,
    computeNightLightSpec,
    type DayNightLightingState,
} from '../../../render/DayNightLighting';
import { isStaticStructure } from '../../structureTypes';

// Precomputed 10-point unit circle for zero-allocation rotated cast shadows.
const SHADOW_RING_STEPS = 10;
const SHADOW_UNIT_COS = new Float32Array(SHADOW_RING_STEPS);
const SHADOW_UNIT_SIN = new Float32Array(SHADOW_RING_STEPS);
for (let s = 0; s < SHADOW_RING_STEPS; s++) {
    const a = (s / SHADOW_RING_STEPS) * Math.PI * 2;
    SHADOW_UNIT_COS[s] = Math.cos(a);
    SHADOW_UNIT_SIN[s] = Math.sin(a);
}
const SHADOW_POLY_BUF: number[] = new Array(SHADOW_RING_STEPS * 2);

export function drawRotatedShadowEllipse(
    gfx: PIXI.Graphics,
    cx: number,
    cy: number,
    rx: number,
    ry: number,
    cosA: number,
    sinA: number,
    color: number,
    alpha: number,
): void {
    for (let s = 0; s < SHADOW_RING_STEPS; s++) {
        const lx = SHADOW_UNIT_COS[s] * rx;
        const ly = SHADOW_UNIT_SIN[s] * ry;
        SHADOW_POLY_BUF[s * 2] = cx + lx * cosA - ly * sinA;
        SHADOW_POLY_BUF[s * 2 + 1] = cy + lx * sinA + ly * cosA;
    }
    gfx.poly(SHADOW_POLY_BUF, true).fill({ color, alpha });
}

/**
 * Draws real-time directional cast shadows for visible trees, structures, units, heroes,
 * and altitude-offset flying units on the 2D battlefield canvas.
 */
export function drawDynamicShadows(
    gfx: PIXI.Graphics,
    gameCtx: GameContext,
    lighting: DayNightLightingState,
    activeCount: number,
    dense: Int32Array,
    viewLeft: number,
    viewRight: number,
    viewTop: number,
    viewBottom: number,
    padding: number,
): void {
    gfx.clear();
    if (!gfx.visible || lighting.shadowAlpha <= 0.01) return;

    const cosA = lighting.shadowDirX;
    const sinA = lighting.shadowDirY;
    const cullPad = padding + 90;
    const minX = viewLeft - cullPad;
    const maxX = viewRight + cullPad;
    const minY = viewTop - cullPad;
    const maxY = viewBottom + cullPad;

    // 1. Dynamic tree canopy shadows on the surface layer
    const viewLayer = gameCtx.currentViewLayer || 0;
    if (viewLayer === 0 && gameCtx.treeNodes.length > 0) {
        const treeCastDist = 11 * lighting.shadowLength;
        const treeRx = 13 * (0.9 + lighting.shadowLength * 0.36);
        const treeRy = 8.5;
        const treeAlpha = lighting.shadowAlpha * 0.72;
        const offX = cosA * treeCastDist;
        const offY = sinA * treeCastDist + 5;
        for (let t = 0; t < gameCtx.treeNodes.length; t++) {
            const node = gameCtx.treeNodes[t];
            if (node.x < minX || node.x > maxX || node.y < minY || node.y > maxY) continue;
            drawRotatedShadowEllipse(
                gfx,
                node.x + offX,
                node.y + offY,
                treeRx,
                treeRy,
                cosA,
                sinA,
                lighting.shadowColor,
                treeAlpha,
            );
        }
    }

    // 2. Entity ground-contact and directional cast shadows
    const alphaInterp = gameCtx.alpha;
    const entityGraphics = gameCtx.entityGraphics;
    const needMask = ComponentMask.Transform | ComponentMask.Render;

    for (let k = 0; k < activeCount; k++) {
        const i = dense[k];
        if ((Masks[i] & needMask) !== needMask) continue;
        if (GarrisonedIn[i] !== -1) continue;
        if (UnitLayer[i] !== viewLayer) continue;

        const ut = UnitType[i];
        if (ut === 3 || ut === 55) continue; // Projectiles don't cast heavy ground shadows
        if ((Masks[i] & ComponentMask.Combat) !== 0 && Combat.hp[i] <= 0) continue;

        const g = entityGraphics[i] as PIXI.Container | undefined;
        if (g && !g.visible) continue;

        const x = Transform.prevX[i] + (Transform.x[i] - Transform.prevX[i]) * alphaInterp;
        const y = Transform.prevY[i] + (Transform.y[i] - Transform.prevY[i]) * alphaInterp;
        if (x < minX || x > maxX || y < minY || y > maxY) continue;

        const z = Transform.z[i] || 0;
        const isFlying = Flying[i] === 1 || z > 2;
        const isStructure = isStaticStructure(ut);
        const isHero = (Masks[i] & ComponentMask.Hero) !== 0 || ut === 15;
        const baseRadius = Math.max(8, Render.radius[i] || (isStructure ? 22 : 11));

        const spec = computeEntityShadowSpec(baseRadius, isStructure, isHero, isFlying, z, lighting);

        if (!isFlying) {
            // Soft ambient-occlusion ground contact shadow directly beneath feet / foundation
            gfx.ellipse(x, y + baseRadius * 0.26, spec.contactRx, spec.contactRy)
                .fill({ color: spec.color, alpha: spec.alpha * 0.68 });
        }

        // Directional cast shadow elongated along the sun/moon ray
        drawRotatedShadowEllipse(
            gfx,
            x + spec.castOffsetX,
            y + spec.castOffsetY,
            spec.castRx,
            spec.castRy,
            cosA,
            sinA,
            spec.color,
            spec.alpha * (isFlying ? 0.80 : 0.66),
        );
    }
}

/**
 * Draws warm flickering additive torch, hearth, tower beacon, hero aura, and ember light pools
 * during dusk, night, solar eclipses, and dark campaign scenarios.
 */
export function drawNightLightPools(
    gfx: PIXI.Graphics,
    gameCtx: GameContext,
    lighting: DayNightLightingState,
    activeCount: number,
    dense: Int32Array,
    viewLeft: number,
    viewRight: number,
    viewTop: number,
    viewBottom: number,
    padding: number,
): void {
    gfx.clear();
    if (lighting.nightGlowFactor <= 0.03) return;

    const cullPad = padding + 140;
    const minX = viewLeft - cullPad;
    const maxX = viewRight + cullPad;
    const minY = viewTop - cullPad;
    const maxY = viewBottom + cullPad;

    const viewLayer = gameCtx.currentViewLayer || 0;
    const alphaInterp = gameCtx.alpha;
    const timeSec = gameCtx.gameTime ?? 0;
    const entityGraphics = gameCtx.entityGraphics;
    const needMask = ComponentMask.Transform | ComponentMask.Render;

    let drawn = 0;
    const MAX_NIGHT_LIGHTS = 120;

    for (let k = 0; k < activeCount && drawn < MAX_NIGHT_LIGHTS; k++) {
        const i = dense[k];
        if ((Masks[i] & needMask) !== needMask) continue;
        if (GarrisonedIn[i] !== -1) continue;
        if (UnitLayer[i] !== viewLayer) continue;

        const ut = UnitType[i];
        const isProjectile = ut === 3 || ut === 55;
        if (!isProjectile && (Masks[i] & ComponentMask.Combat) !== 0 && Combat.hp[i] <= 0) continue;

        const g = entityGraphics[i] as PIXI.Container | undefined;
        if (g && !g.visible) continue;

        const isStructure = !isProjectile && isStaticStructure(ut);
        const isHero = !isProjectile && ((Masks[i] & ComponentMask.Hero) !== 0 || ut === 15);
        const spec = computeNightLightSpec(ut, isStructure, isHero, isProjectile, lighting, timeSec, i);
        if (!spec) continue;

        const x = Transform.prevX[i] + (Transform.x[i] - Transform.prevX[i]) * alphaInterp;
        const y = Transform.prevY[i] + (Transform.y[i] - Transform.prevY[i]) * alphaInterp - (Transform.z[i] || 0);
        if (x < minX || x > maxX || y < minY || y > maxY) continue;

        // Three soft concentric additive rings approximate a smooth warm radial light pool
        gfx.circle(x, y, spec.radius).fill({ color: spec.color, alpha: spec.alpha * 0.24 });
        gfx.circle(x, y, spec.radius * 0.62).fill({ color: spec.color, alpha: spec.alpha * 0.36 });
        gfx.circle(x, y, spec.innerRadius).fill({ color: spec.coreColor, alpha: spec.alpha * 0.42 });
        drawn++;
    }
}
