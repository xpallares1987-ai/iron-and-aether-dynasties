/**
 * World Boss Telegraph Overlays, Persistent Hazard Auras, Ground Item Drops & Hero Spell VFX.
 * Extracted from RenderSystem.ts to keep boss combat clarity crisp and modular.
 */
import * as PIXI from 'pixi.js';
import type { GameContext } from '../../Systems';
import {
    ActiveHazardAuras,
    Combat,
    GroundItems,
    Transform,
    UnitLayer,
    UnitType,
    WorldBossState,
} from '../../Components';
import {
    getTelegraphDurationForBoss,
    getWorldBossProfile,
} from '../../../combat/BossTelegraphs';
import { drawDashedCircle, drawDashedSegment } from './RenderTacticalOverlays';

/**
 * Draws bobbing in-world hero item drops within the visible camera bounds.
 */
export function drawGroundItemDrops(
    particleGraphics: PIXI.Graphics,
    viewLeft: number,
    viewRight: number,
    viewTop: number,
    viewBottom: number,
): void {
    if (GroundItems.length === 0) return;
    for (let idx = 0; idx < GroundItems.length; idx++) {
        const gItem = GroundItems[idx];
        if (
            gItem.x >= viewLeft - 30 &&
            gItem.x <= viewRight + 30 &&
            gItem.y >= viewTop - 30 &&
            gItem.y <= viewBottom + 30
        ) {
            const py = gItem.y + gItem.bounceOffset;
            particleGraphics.ellipse(gItem.x, gItem.y + 6, 8, 4).fill({ color: 0x000000, alpha: 0.35 });
            particleGraphics.circle(gItem.x, py, 6).fill({ color: 0xfbbf24, alpha: 0.9 }).stroke({ color: 0xffffff, width: 1.5 });
            particleGraphics.circle(gItem.x, py, 2.5).fill({ color: 0xffffff, alpha: 1.0 });
        }
    }
}

/**
 * Draws high-clarity World Boss telegraph danger zones (outer dashed boundary,
 * directional tether line from boss, rotating hazard ticks, filling blast core,
 * imminent detonation flash) plus Phase 2 invulnerability shields and persistent
 * Magma / Whirlpool / Void Rift hazard zones.
 */
export function drawWorldBossTelegraphsAndHazards(
    particleGraphics: PIXI.Graphics,
    activeCount: number,
    dense: Int32Array,
    viewLeft: number,
    viewRight: number,
    viewTop: number,
    viewBottom: number,
    currentViewLayer: number = 0,
    nowMs: number = Date.now(),
): void {
    for (let idx = 0; idx < activeCount; idx++) {
        const b = dense[idx];
        if (WorldBossState.isWorldBoss[b] !== 1 || Combat.hp[b] <= 0) continue;
        if ((UnitLayer[b] || 0) !== currentViewLayer) continue;

        const bx = Transform.x[b];
        const by = Transform.y[b];
        const ut = UnitType[b];
        const isEnraged = WorldBossState.isEnraged[b] === 1;
        const profile = getWorldBossProfile(ut);
        const tColor = profile.telegraph.primaryColor;
        const accentColor = profile.telegraph.accentColor;

        // Phase 2 Untargetable Shield Barrier Ring
        if (WorldBossState.transitionTimer[b] > 0) {
            const shieldPulse = Math.sin(nowMs * 0.008 + b) * 4;
            particleGraphics.circle(bx, by, 54 + shieldPulse).fill({ color: 0x38bdf8, alpha: 0.14 });
            drawDashedCircle(particleGraphics, bx, by, 56 + shieldPulse, 0x7dd3fc, 2.2, 0.85, 24);
        }

        // Phase 3 Enraged Bloodlust Ground Ring
        if (isEnraged) {
            const ragePulse = Math.sin(nowMs * 0.012 + b) * 3;
            particleGraphics.circle(bx, by, 44 + ragePulse).stroke({ color: 0xef4444, width: 2.4, alpha: 0.78 });
        }

        // Active Telegraph Blast Warning Zone
        const tTimer = WorldBossState.telegraphTimer[b];
        if (tTimer > 0) {
            const tx = WorldBossState.telegraphX[b];
            const ty = WorldBossState.telegraphY[b];
            const trad = WorldBossState.telegraphRadius[b] || profile.telegraph.baseRadius;
            const duration = getTelegraphDurationForBoss(ut, isEnraged);
            const tPct = Math.max(0, Math.min(1, 1 - tTimer / Math.max(0.1, duration)));
            const urgent = tPct >= 0.72;
            const pulse = 0.5 + 0.5 * Math.sin(nowMs * (urgent ? 0.025 : 0.012));

            // 1. Directional tether from boss to impact epicenter
            drawDashedSegment(particleGraphics, bx, by, tx, ty, 8, 6, accentColor, 1.8, 0.65);

            // 2. Outer impact perimeter (solid danger rim + dashed inner ring)
            particleGraphics.circle(tx, ty, trad).fill({ color: tColor, alpha: 0.12 + pulse * 0.06 });
            particleGraphics.circle(tx, ty, trad).stroke({
                color: urgent ? 0xffffff : tColor,
                width: urgent ? 3.0 : 2.2,
                alpha: 0.92,
            });
            drawDashedCircle(particleGraphics, tx, ty, trad * 0.92, accentColor, 1.4, 0.72, 28);

            // 3. Expanding cast-progress fill circle
            const fillR = Math.max(8, trad * tPct);
            particleGraphics.circle(tx, ty, fillR).fill({ color: tColor, alpha: 0.24 + tPct * 0.22 });
            particleGraphics.circle(tx, ty, fillR).stroke({ color: accentColor, width: 1.6, alpha: 0.85 });

            // 4. Rotating cardinal warning ticks around epicenter
            const rot = nowMs * 0.003;
            for (let t = 0; t < 4; t++) {
                const ang = rot + (t * Math.PI) / 2;
                const r0 = trad - 10;
                const r1 = trad + 6;
                particleGraphics.moveTo(tx + Math.cos(ang) * r0, ty + Math.sin(ang) * r0);
                particleGraphics.lineTo(tx + Math.cos(ang) * r1, ty + Math.sin(ang) * r1);
            }
            particleGraphics.stroke({ width: 2.2, color: urgent ? 0xfef08a : accentColor, alpha: 0.9 });

            // 5. Center impact target reticle
            particleGraphics.circle(tx, ty, 6 + pulse * 3).fill({ color: urgent ? 0xffffff : accentColor, alpha: 0.85 });
        }
    }

    // Persistent Post-Detonation Hazard Auras (Magma / Whirlpool / Void Rift)
    if (ActiveHazardAuras.length > 0) {
        for (let idx = 0; idx < ActiveHazardAuras.length; idx++) {
            const aura = ActiveHazardAuras[idx];
            if (
                aura.x >= viewLeft - aura.radius &&
                aura.x <= viewRight + aura.radius &&
                aura.y >= viewTop - aura.radius &&
                aura.y <= viewBottom + aura.radius
            ) {
                const aCol = aura.type === 'magma' ? 0xef4444 : (aura.type === 'whirlpool' ? 0x06b6d4 : 0xa855f7);
                const lifeAlpha = Math.max(0.25, Math.min(1, aura.life / Math.max(1, aura.maxLife)));
                const pulse = (Math.sin(nowMs * 0.006 + aura.x) + 1) * 0.5;
                particleGraphics.circle(aura.x, aura.y, aura.radius + pulse * 4).fill({ color: aCol, alpha: 0.30 * lifeAlpha });
                particleGraphics.circle(aura.x, aura.y, aura.radius * 0.55).fill({ color: aCol, alpha: 0.22 * lifeAlpha });
                particleGraphics.circle(aura.x, aura.y, aura.radius).stroke({ color: 0xffffff, width: 1.5, alpha: 0.55 * lifeAlpha });
            }
        }
    }
}

/**
 * Renders active hero spell VFX beams, shockwaves, runes, and projectiles.
 */
export function drawHeroSpellVfx(
    gameCtx: GameContext,
    viewLeft: number,
    viewTop: number,
    viewRight: number,
    viewBottom: number,
): void {
    if (gameCtx.effectManager) {
        gameCtx.effectManager.render(gameCtx.particleGraphics, viewLeft, viewTop, viewRight, viewBottom);
    }
}
