/**
 * Fog-of-War vision radii, faction vision-bound scanning, spatial visibility queries,
 * and Observer Ward / Flare Reveal vision stamping.
 */
import type { GameContext } from '../../Systems';
import {
    ActiveEntities,
    ActiveFlareReveals,
    ActiveObserverWards,
    Faction,
    Flying,
    Masks,
    UnitType,
} from '../../Components';
import { queryGridCircleInto, type SpatialGridLike } from '../../EntityPool';
import { factionToBit } from '../../SpatialHashGrid';

/** Returns the base vision radius (px) for an entity based on its UnitType and Flying state. */
export function getEntityVisionRadius(eid: number): number {
    const pType = UnitType[eid];
    if (pType === 5 || pType === 75 || pType === 76 || pType === 77 || pType === 78 || pType === 79 || pType === 80 || pType === 81) return 400; // Bases / Keeps / Fortresses / Trees of Ages
    if (pType === 4 || pType === 10 || pType === 45 || pType === 22 || pType === 23 || pType === 168) return 260; // Towers / Castle / Guard Tower / Coastal Cannon
    if (pType === 8 || pType === 21 || pType === 35 || pType === 152 || pType === 153) return 300; // Cavalry / Paladin / Totem Wolf — Scout 2x vision
    if (Flying[eid] === 1) return 280; // Aerial units — high altitude vision
    if (pType === 240) return 650; // Radar Tower — extended sensor
    if (pType === 3 || pType === 55 || pType === 14) return 50; // Projectiles
    if (pType === 31 || pType === 39 || pType === 95 || pType === 96) return 100; // Resource nodes / Fountains (small)
    return 150; // Standard infantry, workers, ranged, structures
}

/**
 * Computes the tightest upper-bound vision radius currently active for `visionFaction`
 * (and allied faction 3 when `allyVisionEnabled`), avoiding 650px Radar Tower queries when none exist.
 */
export function computeMaxVisionRadiusForFaction(
    visionFaction: number,
    allyVisionEnabled: boolean,
    renderMask: number,
    nightPenalty: number,
): number {
    const count = ActiveEntities.count;
    const dense = ActiveEntities.dense;
    let maxBase = 0;
    for (let k = 0; k < count; k++) {
        const id = dense[k];
        if ((Masks[id] & renderMask) !== renderMask) continue;
        const fac = Faction[id];
        if (fac !== visionFaction && !(allyVisionEnabled && fac === 3)) continue;
        const r = getEntityVisionRadius(id);
        if (r > maxBase) {
            maxBase = r;
            if (maxBase >= 650) break; // Maximum possible vision radius reached
        }
    }
    return maxBase * nightPenalty;
}

/**
 * Zero-allocation Fog of War visibility test for an enemy/neutral point `(x, y)`.
 * Uses faction-pruned circular SpatialHashGrid lookup with precomputed squared distances,
 * falling back to Observer Wards and Flare Reveals.
 */
export function isPointVisibleInFow(
    grid: SpatialGridLike,
    x: number,
    y: number,
    visionFaction: number,
    allyVisionEnabled: boolean,
    nightPenalty: number,
    maxVisionRadius: number,
    renderMask: number,
    queryBuf: Int32Array,
    distSqBuf: Float32Array,
): boolean {
    if (maxVisionRadius > 0) {
        const visionFactionMask = factionToBit(visionFaction) | (allyVisionEnabled ? factionToBit(3) : 0);
        const nearCount = queryGridCircleInto(grid, x, y, maxVisionRadius, queryBuf, 0, visionFactionMask, distSqBuf);
        for (let ni = 0; ni < nearCount; ni++) {
            const pid = queryBuf[ni];
            const pFac = Faction[pid];
            if ((pFac === visionFaction || (allyVisionEnabled && pFac === 3)) && (Masks[pid] & renderMask) === renderMask) {
                const pVision = getEntityVisionRadius(pid) * nightPenalty;
                if (distSqBuf[ni] <= pVision * pVision) {
                    return true;
                }
            }
        }
    }

    // Check active Observer Ward vision
    for (let w = 0; w < ActiveObserverWards.wards.length; w++) {
        const ward = ActiveObserverWards.wards[w];
        if (ward.faction === visionFaction || (allyVisionEnabled && ward.faction === 3)) {
            const dx = x - ward.x;
            const dy = y - ward.y;
            if (dx * dx + dy * dy <= ward.radius * ward.radius) {
                return true;
            }
        }
    }

    // Check active Flare Reveal areas
    for (let f = 0; f < ActiveFlareReveals.flares.length; f++) {
        const flare = ActiveFlareReveals.flares[f];
        if (flare.faction !== visionFaction) continue;
        const dx = x - flare.x;
        const dy = y - flare.y;
        if (dx * dx + dy * dy <= flare.radius * flare.radius) {
            return true;
        }
    }

    return false;
}

/**
 * Ticks Observer Wards and Flare Reveals and stamps their active vision circles
 * into the Fog-of-War vision graphics and explored buffer.
 */
export function updateFowWardsAndFlares(
    gameCtx: GameContext,
    shouldUpdateFow: boolean,
    visionFaction: number,
    stampExplored: (wx: number, wy: number, radius: number) => void,
): void {
    if (!gameCtx.fowEnabled) return;

    for (let w = ActiveObserverWards.wards.length - 1; w >= 0; w--) {
        const ward = ActiveObserverWards.wards[w];
        ward.duration -= gameCtx.dt;
        if (ward.duration <= 0) {
            ActiveObserverWards.wards.splice(w, 1);
            continue;
        }
        if (shouldUpdateFow && ward.faction === visionFaction) {
            gameCtx.fowVisionGraphics.circle(ward.x, ward.y, ward.radius).fill({ color: 0xffffff, alpha: 1 });
            stampExplored(ward.x, ward.y, ward.radius);
        }
    }

    for (let f = ActiveFlareReveals.flares.length - 1; f >= 0; f--) {
        const flare = ActiveFlareReveals.flares[f];
        flare.duration -= gameCtx.dt;
        if (flare.duration <= 0) {
            ActiveFlareReveals.flares.splice(f, 1);
            continue;
        }
        if (shouldUpdateFow && flare.faction === visionFaction) {
            const alpha = Math.min(1, flare.duration / 1.5); // fade out last 1.5s
            gameCtx.fowVisionGraphics.circle(flare.x, flare.y, flare.radius).fill({ color: 0xffffff, alpha });
            stampExplored(flare.x, flare.y, flare.radius);
        }
    }
}
