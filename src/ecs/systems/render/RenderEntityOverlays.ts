/**
 * Per-Entity Overhead UI Bars, Badges, Status Tints, Ghost Memory & Minimap Dot Plotting.
 * Extracted from RenderSystem.ts to keep per-entity rendering concise and unit-testable.
 */
import type { GameContext } from '../../Systems';
import { constructionStage } from '../../../economy/ConstructionRules';
import { materializeFraction } from '../../../economy/Materialize';
import { getVeterancyXpProgress } from '../../../combat/Veterancy';
import {
    computeHeroXpBarSpec,
    computeHitFlashVisual,
    computeVeterancyHudSpec,
    getChevronOffsets,
} from '../../../render/CombatVisuals';
import { getCoreAbilityRingVisual } from '../../../combat/UnitAbilities';
import { isStaticStructure } from '../../structureTypes';
import {
    Combat,
    ComponentMask,
    CreepState,
    Garrison,
    GhostMemory,
    HeroProgression,
    HitFlashTimer,
    Masks,
    MoraleState,
    Render,
    StealthState,
    TacticalCoverState,
    WorldBossState,
} from '../../Components';
import { drawConstructionSite, drawMaterializeBar, STAGE_TINT } from './RenderTacticalOverlays';

export interface EntityOverlayParams {
    curFac: number;
    playerColor: number;
    curHp: number;
    curSel: number;
    curType: number;
    curBuff: number;
    curDType: number;
    curAType: number;
    curConst: number;
    curMat: number;
    curHeroLevel: number;
    curHeroXp: number;
    isPoisoned: boolean;
    isBurned: boolean;
    isSlowed: boolean;
    isStunned: boolean;
    isRegen: boolean;
    isProjectile: boolean;
    isWorker: boolean;
    isBigRing: boolean;
    isMediumRing: boolean;
    isTier2Fortress: boolean;
    isTier3Fortress: boolean;
    dt: number;
    nowMs?: number;
}

const GHOST_MEMORY_BUILDING_SET = new Set<number>([
    4, 5, 7, 9, 10, 11, 22, 23, 29, 30, 31, 32, 45, 46, 51, 52,
    68, 69, 70, 71, 72, 73, 74, 75, 76, 77, 78, 79, 80, 81,
    148, 168, 240, 241,
]);

const HERO_MINIMAP_SET = new Set<number>([15, 21, 28, 34, 36, 37, 40, 53, 54]);

/**
 * Draws per-entity overhead bars, boss banners, selection/buff rings, hero XP & skill-point crests,
 * veterancy chevrons, ability cooldown arcs, health/morale/cover/suppression bars, and hit-flash tints.
 */
export function drawEntityStatusOverlays(g: any, i: number, p: EntityOverlayParams): void {
    const nowMs = p.nowMs ?? Date.now();
    const { curFac, playerColor, curHp, curSel, curType, curBuff, curDType, curAType, curConst, curMat } = p;

    // 1. World Boss Overhead Phase & Enrage Bar
    if (WorldBossState.isWorldBoss[i] === 1 && curHp > 0) {
        const bossPhase = WorldBossState.phase[i];
        const isEnraged = WorldBossState.isEnraged[i] === 1;
        const isTrans = WorldBossState.transitionTimer[i] > 0;
        const bMaxHp = Combat.maxHp[i] || 1;

        g.ui.rect(-35, -45, 70, 7).fill({ color: 0x1e293b });
        const hpRatio = Math.max(0, curHp / bMaxHp);
        const barCol = isEnraged ? 0xdc2626 : (bossPhase === 2 ? 0xf59e0b : 0xef4444);
        g.ui.rect(-34, -44, 68 * hpRatio, 5).fill({ color: barCol });
        g.ui.rect(-35, -45, 70, 7).stroke({ color: 0xfbbf24, width: 1.5 });
        g.ui.rect(-35 + 68 * 0.33, -45, 1, 7).fill({ color: 0xffffff });
        g.ui.rect(-35 + 68 * 0.66, -45, 1, 7).fill({ color: 0xffffff });

        if (isTrans) {
            g.ui.roundRect(-30, -58, 60, 10, 3).fill({ color: 0x3b82f6 }).stroke({ color: 0xffffff, width: 1 });
        } else if (isEnraged) {
            const pulse = (Math.sin(nowMs * 0.01) + 1) * 0.5;
            g.ui.circle(0, -52, 6 + pulse * 2).fill({ color: 0xef4444 });
        }
    }

    // 2. Tactical Stealth & True Sight Visibility
    if (StealthState.isStealthed[i] === 1) {
        if (curFac === 0) {
            g.sprite.alpha = 0.45;
        } else if (StealthState.isDetected[i] === 1) {
            g.sprite.visible = true;
            g.sprite.alpha = 0.80;
        } else {
            g.sprite.visible = false;
            g.ui.visible = false;
        }
    } else {
        if (curFac !== 0) g.sprite.visible = true;
        g.sprite.alpha = 1.0;
    }

    // 3. Selection Ring
    if (curSel === 1) {
        const radiusX = p.isBigRing ? 45 : (p.isMediumRing ? 25 : 16);
        const radiusY = radiusX * 0.6;
        const color = curFac === 0 ? playerColor : (curFac === 2 ? 0xf59e0b : (curFac === 3 ? 0x10b981 : 0xef4444));
        g.ui.ellipse(0, radiusY * 0.5, radiusX, radiusY).stroke({ width: 2, color });
    }

    // 4. Buff Ring
    if (curBuff > 0) {
        const radiusX = p.isBigRing ? 48 : (p.isMediumRing ? 28 : 19);
        const radiusY = radiusX * 0.6;
        let buffColor = 0xffffff;
        if (curBuff === 1) buffColor = 0x8888ff;
        else if (curBuff === 2) buffColor = 0xff4444;
        else if (curBuff === 3) buffColor = 0xff8888;
        else if (curBuff === 4) buffColor = 0x888888;
        g.ui.ellipse(0, radiusY * 0.5, radiusX, radiusY).stroke({ width: 2, color: buffColor, alpha: 0.7 });
    }

    // 5. Garrison Passenger Pips
    if (Garrison.has(i)) {
        const passengers = Garrison.get(i)!;
        if (passengers.length > 0) {
            for (let idx = 0; idx < passengers.length; idx++) {
                const pipX = -((passengers.length - 1) * 3) + idx * 6;
                g.ui.circle(pipX, -30, 2.5).fill({ color: 0x38bdf8 }).stroke({ color: 0xffffff, width: 0.5 });
            }
        }
    }

    // 6. Hero XP Bar, Level Crest & Unspent Skill Point Beacon
    const hasHealthBar = (curHp < Combat.maxHp[i] || curSel === 1) && !p.isProjectile;
    const isHero = (Masks[i] & ComponentMask.Hero) !== 0;
    if (isHero) {
        g.ui.ellipse(0, 8, 18, 10).stroke({ width: 1.5, color: 0xfbbf24, alpha: 0.8 });
        const hLevel = p.curHeroLevel || 1;
        const heroXpSpec = computeHeroXpBarSpec(hLevel, p.curHeroXp, HeroProgression.maxXp[i] || 100, hasHealthBar);
        if (heroXpSpec.showXpBar) {
            g.ui.rect(heroXpSpec.xpBarX, heroXpSpec.xpBarY, heroXpSpec.xpBarWidth, heroXpSpec.xpBarHeight)
                .fill({ color: 0x0f172a, alpha: 0.9 })
                .stroke({ width: 0.6, color: 0x475569, alpha: 0.85 });
            const fillW = heroXpSpec.xpBarWidth * heroXpSpec.xpFillRatio;
            if (fillW > 0.4) {
                g.ui.rect(heroXpSpec.xpBarX, heroXpSpec.xpBarY, fillW, heroXpSpec.xpBarHeight).fill({ color: heroXpSpec.xpFillColor });
                g.ui.rect(heroXpSpec.xpBarX, heroXpSpec.xpBarY, fillW, 0.9).fill({ color: heroXpSpec.xpHighlightColor, alpha: 0.7 });
            }
        }
        g.ui.circle(0, heroXpSpec.badgeCenterY, 4.0)
            .fill({ color: heroXpSpec.badgeColor })
            .stroke({ color: 0xffffff, width: 1.1 });

        // Bright emerald "+" beacon above hero badge whenever skill points are waiting
        if (HeroProgression.skillPoints[i] > 0) {
            const spY = heroXpSpec.badgeCenterY - 8;
            g.ui.circle(0, spY, 3.8).fill({ color: 0x10b981 }).stroke({ color: 0xfef08a, width: 1 });
        }
    }

    // 7. Unit Veterancy Chevrons & XP Bar
    if (!isHero && !p.isProjectile && curHp > 0) {
        const vetProg = getVeterancyXpProgress(i);
        const vetHud = computeVeterancyHudSpec(vetProg.rank, vetProg.progress, vetProg.hasCombatXp, hasHealthBar);
        if (vetHud) {
            if (vetHud.hasLegendAura) {
                g.ui.ellipse(0, 8, 16, 8.5).stroke({ width: 1.4, color: vetHud.chevronColor, alpha: 0.65 });
            }
            if (vetHud.showXpBar) {
                g.ui.rect(vetHud.xpBarX, vetHud.xpBarY, vetHud.xpBarWidth, vetHud.xpBarHeight)
                    .fill({ color: vetHud.xpTrackColor, alpha: 0.9 })
                    .stroke({ width: 0.6, color: 0x334155, alpha: 0.9 });
                const fillW = vetHud.xpBarWidth * vetHud.xpFillRatio;
                if (fillW > 0.4) {
                    g.ui.rect(vetHud.xpBarX, vetHud.xpBarY, fillW, vetHud.xpBarHeight).fill({ color: vetHud.xpFillColor });
                    g.ui.rect(vetHud.xpBarX, vetHud.xpBarY, fillW, 0.85).fill({ color: vetHud.xpHighlightColor, alpha: 0.72 });
                }
            }
            if (vetHud.showChevronBadge) {
                const bw = vetHud.badgeWidth;
                const bh = vetHud.badgeHeight;
                const bx = vetHud.badgeCenterX - bw / 2;
                const by = vetHud.badgeCenterY - bh / 2;
                g.ui.roundRect(bx, by, bw, bh, 2.5)
                    .fill({ color: vetHud.badgeBgColor, alpha: 0.92 })
                    .stroke({ width: 1.1, color: vetHud.badgeBorderColor, alpha: 0.95 });
                const offsets = getChevronOffsets(vetHud.chevronCount, vetHud.badgeCenterY + 0.4);
                for (let c = 0; c < offsets.length; c++) {
                    const cx = offsets[c].x;
                    const cy = offsets[c].y;
                    g.ui.moveTo(cx - 2.3, cy + 1.4).lineTo(cx, cy - 1.9).lineTo(cx + 2.3, cy + 1.4)
                        .stroke({ width: 1.5, color: vetHud.chevronColor, alpha: 1.0 });
                }
                if (vetHud.hasCrownPip) {
                    const py = by - 2.2;
                    g.ui.poly([0, py - 2.2, 2.2, py, 0, py + 2.2, -2.2, py])
                        .fill({ color: vetHud.chevronColor })
                        .stroke({ width: 0.7, color: 0x0f172a, alpha: 0.9 });
                }
            }
        }
    }

    // 8. Core Unit Ability Cooldown Rings, Class Insignias & Fortress Battlements
    if (!p.isProjectile && curHp > 0) {
        const abRing = getCoreAbilityRingVisual(i);
        if (abRing) {
            if (abRing.activeRatio > 0) {
                const startAng = -Math.PI / 2;
                g.ui.arc(0, 4, 17, startAng, startAng + abRing.activeRatio * Math.PI * 2).stroke({ width: 2.2, color: abRing.color, alpha: 0.92 });
                g.ui.circle(0, 4, 16).fill({ color: abRing.color, alpha: 0.14 });
            } else if (abRing.cooldownRatio > 0) {
                const rx = 14; const ry = -14;
                g.ui.circle(rx, ry, 4.2).fill({ color: 0x0f172a, alpha: 0.85 });
                g.ui.arc(rx, ry, 4.2, -Math.PI / 2, -Math.PI / 2 + (1 - abRing.cooldownRatio) * Math.PI * 2).stroke({ width: 1.5, color: abRing.color, alpha: 0.9 });
            }
        }

        const bannerCol = curFac === 0 ? 0x38bdf8 : (curFac === 1 ? 0xef4444 : 0x94a3b8);
        if (curType === 2 || curType === 16 || curType === 42) {
            g.ui.poly([-13, -4, -9, -4, -9, 1, -11, 4, -13, 1]).fill({ color: bannerCol, alpha: 0.9 }).stroke({ width: 0.8, color: 0x0f172a });
        } else if (curType === 4 || curType === 17 || curType === 23 || curType === 38 || curType === 43) {
            g.ui.arc(-11, -2, 4.5, -Math.PI * 0.65, Math.PI * 0.65).stroke({ width: 1.4, color: bannerCol, alpha: 0.9 });
        } else if (curType === 8 || curType === 24 || curType === 31 || curType === 39 || curType === 152) {
            g.ui.moveTo(11, 2).lineTo(11, -14).stroke({ width: 1.4, color: 0xe2e8f0, alpha: 0.9 });
            g.ui.poly([11, -14, 18, -11, 11, -8]).fill({ color: bannerCol, alpha: 0.95 });
        } else if (curType === 13 || curType === 26 || curType === 27 || curType === 44) {
            g.ui.circle(-14, 6, 4.5).stroke({ width: 1.6, color: 0xd97706, alpha: 0.9 });
            g.ui.circle(14, 6, 4.5).stroke({ width: 1.6, color: 0xd97706, alpha: 0.9 });
        }

        if (p.isTier2Fortress) {
            g.ui.rect(-24, -26, 8, 6).fill({ color: bannerCol, alpha: 0.9 }).stroke({ width: 1, color: 0xf8fafc });
            g.ui.rect(16, -26, 8, 6).fill({ color: bannerCol, alpha: 0.9 }).stroke({ width: 1, color: 0xf8fafc });
        } else if (p.isTier3Fortress) {
            g.ui.rect(-26, -28, 9, 7).fill({ color: bannerCol, alpha: 0.95 }).stroke({ width: 1, color: 0xfbbf24 });
            g.ui.rect(17, -28, 9, 7).fill({ color: bannerCol, alpha: 0.95 }).stroke({ width: 1, color: 0xfbbf24 });
            g.ui.poly([0, -35, 6, -26, -6, -26]).fill({ color: 0xfbbf24, alpha: 0.95 }).stroke({ width: 1, color: 0x0f172a });
        }
    }

    // 9. Regional Mini-Boss, Coastal Cannon, Shipwreck & Sleeping Creep Accents
    if (curType === 92 || curType === 93 || curType === 94) {
        const bossAuraColor = curType === 92 ? 0xd97706 : (curType === 93 ? 0xb91c1c : 0x0f766e);
        g.ui.ellipse(0, 14, 40, 20).stroke({ width: 2.5, color: bossAuraColor, alpha: 0.8 });
    }
    if (curType === 72) {
        g.ui.circle(0, -8, 7).stroke({ width: 2, color: 0x475569 });
        g.ui.circle(0, -8, 3.5).fill({ color: 0xf97316 });
    }
    if (curType === 73) {
        g.ui.ellipse(0, 0, 18, 10).stroke({ width: 1.5, color: 0x38bdf8, alpha: 0.6 });
        g.ui.circle(0, -4, 4).fill({ color: 0xfbbf24, alpha: 0.9 });
    }
    if (CreepState.isSleeping[i] === 1) {
        g.ui.circle(0, -26, 3.0).fill({ color: 0x93c5fd });
    }

    // 10. Health, Damage-Trail, Morale, Cover, Suppression, Routing & Construction Bars
    if (hasHealthBar) {
        const actualPct = Math.max(0, curHp / Combat.maxHp[i]);
        const dispPct = Math.max(0, g.displayedHp / Combat.maxHp[i]);
        g.ui.rect(-12, -22, 24, 4).fill({ color: 0x000000 });
        if (dispPct > actualPct) {
            g.ui.rect(-12, -22, 24 * dispPct, 4).fill({ color: 0xffffff });
        }
        g.ui.rect(-12, -22, 24 * actualPct, 4).fill({ color: 0x22c55e });

        if (Combat.maxHp[i] > 1 && !p.isWorker) {
            let dColor = 0xcccccc;
            if (curDType === 1) dColor = 0xffff00;
            else if (curDType === 2) dColor = 0x9933ff;
            else if (curDType === 3) dColor = 0xff6600;

            let aColor = 0x88ff88;
            if (curAType === 1) aColor = 0x888888;
            else if (curAType === 2) aColor = 0xaa5500;

            g.ui.circle(-16, -20, 2.5).fill({ color: dColor });
            g.ui.circle(16, -20, 2.5).fill({ color: aColor });

            const mVal = MoraleState.morale[i];
            const mPct = Math.max(0, Math.min(1, mVal / 100));
            const mCol = mVal >= 80 ? 0x06b6d4 : (mVal >= 40 ? 0x22c55e : (mVal >= 15 ? 0xfacc15 : 0xef4444));
            g.ui.rect(-12, -17, 24, 2.5).fill({ color: 0x000000 });
            g.ui.rect(-12, -17, 24 * mPct, 2.5).fill({ color: mCol });

            const cType = TacticalCoverState.coverType[i];
            if (cType > 0) {
                const cColor = cType === 2 ? 0x22c55e : (cType === 1 ? 0xeab308 : (cType === 3 ? 0x38bdf8 : 0xef4444));
                g.ui.circle(0, -22, 3.5).fill({ color: cColor }).stroke({ width: 1, color: 0xffffff, alpha: 0.9 });
            }

            const suppVal = TacticalCoverState.suppression[i];
            if (suppVal > 0) {
                const sPct = Math.min(1, suppVal / 100);
                const sCol = suppVal >= 100 ? 0xef4444 : 0xf59e0b;
                g.ui.rect(-12, -19.5, 24, 1.8).fill({ color: 0x000000 });
                g.ui.rect(-12, -19.5, 24 * sPct, 1.8).fill({ color: sCol });
                if (TacticalCoverState.isPinned[i] === 1) {
                    g.ui.rect(-8, -26, 16, 3).fill({ color: 0xef4444, alpha: 0.85 });
                }
            }

            if (MoraleState.isRouting[i] === 1) {
                const wave = Math.sin(nowMs * 0.01) * 2;
                g.ui.rect(-2, -32 + wave, 6, 4).fill({ color: 0xffffff });
                g.ui.rect(-3, -34, 1.5, 8).fill({ color: 0x64748b });
            }
        }

        if (curConst > 0) {
            g.ui.rect(-12, -28, 24, 4).fill({ color: 0x000000 });
            g.ui.rect(-12, -28, 24 * (curConst / 100), 4).fill({ color: 0x88ccff });
        }
    }

    drawConstructionSite(g, i, curConst);
    if (curMat > 0) drawMaterializeBar(g, i);

    // 11. Hit Flash & Status Tints
    if (HitFlashTimer[i] > 0) {
        const flashVis = computeHitFlashVisual(HitFlashTimer[i]);
        HitFlashTimer[i] -= p.dt;
        if (HitFlashTimer[i] <= 0) {
            HitFlashTimer[i] = 0;
            g.sprite.blendMode = 'normal';
            g.isDrawn = false;
        } else {
            g.sprite.tint = 0xfffbeb;
            g.sprite.blendMode = flashVis.useAdditive ? 'add' : 'normal';
            g.sprite.alpha = 1.0;
            if (!p.isProjectile) {
                const hitRad = Math.max(10, Render.radius[i] || 12) * (1 + (1 - flashVis.intensity) * 0.35);
                g.ui.circle(0, 0, hitRad).stroke({ width: 2, color: 0xffffff, alpha: flashVis.intensity * 0.72 });
            }
        }
    } else if (curConst > 0) {
        g.sprite.tint = STAGE_TINT[constructionStage(curConst)];
    } else if (p.isStunned) {
        g.sprite.tint = 0x888888;
    } else if (p.isBurned) {
        g.sprite.tint = 0xff7700;
    } else if (p.isPoisoned) {
        g.sprite.tint = 0x00ff00;
    } else if (p.isSlowed) {
        g.sprite.tint = 0x00aaff;
    } else if (p.isRegen) {
        g.sprite.tint = 0xffff00;
    }

    if (curMat > 0) {
        g.sprite.alpha = 0.25 + 0.65 * materializeFraction(i);
        g.sprite.tint = 0xb8d8ff;
    }
}

/**
 * Tracks last-seen enemy structures under Fog of War and renders grey ghost footprints.
 */
export function updateGhostMemoryOverlay(
    gameCtx: GameContext,
    i: number,
    curFac: number,
    curType: number,
    x: number,
    y: number,
    isVisibleInFow: boolean,
): void {
    if (!gameCtx.fowEnabled || curFac === 0) return;
    const isBuilding =
        GHOST_MEMORY_BUILDING_SET.has(curType) ||
        (curType >= 200 && curType <= 239) ||
        (curType >= 260 && curType <= 263);
    if (!isBuilding) return;

    if (isVisibleInFow) {
        GhostMemory.hasBeenSeen[i] = 1;
        GhostMemory.lastSeenX[i] = x;
        GhostMemory.lastSeenY[i] = y;
        GhostMemory.lastSeenUnitType[i] = curType;
        GhostMemory.lastSeenFaction[i] = curFac;
    } else if (GhostMemory.hasBeenSeen[i] === 1) {
        const gx = GhostMemory.lastSeenX[i];
        const gy = GhostMemory.lastSeenY[i];
        const ghostSize = (curType === 5 || curType === 10 || (curType >= 75 && curType <= 81)) ? 26
            : (curType === 4 || curType === 22 || curType === 23 || curType === 45) ? 16
            : (curType === 11) ? 10
            : 18;
        gameCtx.ghostMemoryGraphics
            .rect(gx - ghostSize, gy - ghostSize, ghostSize * 2, ghostSize * 2)
            .stroke({ width: 1.5, color: 0x8899aa, alpha: 0.35 });
    }
}

/**
 * Plots a single FOW-visible entity onto the tactical minimap respecting active filter modes.
 */
export function drawMinimapEntityDot(
    gameCtx: GameContext,
    curFac: number,
    curType: number,
    playerColor: number,
    x: number,
    y: number,
): void {
    const mmFilter = gameCtx.minimapFilter ?? 'all';
    const isStruct = isStaticStructure(curType);
    const isWorkerUnit = curType === 1;
    const isHeroDot = HERO_MINIMAP_SET.has(curType);
    let showOnMinimap = true;
    let color = curFac === 0 ? playerColor : 0xf87171;
    let markerSize = isHeroDot ? 7 : (isStruct ? 6 : 4);
    let markerAlpha = 1;

    if (mmFilter === 'military') {
        if (isWorkerUnit || curFac === 3) showOnMinimap = false;
        else if (isStruct) markerAlpha = 0.35;
        else markerSize = isHeroDot ? 9 : 6;
    } else if (mmFilter === 'economy') {
        if (isWorkerUnit) {
            color = curFac === 0 ? 0x22d3ee : 0xfb923c;
            markerSize = 6;
        } else if (isStruct) {
            markerAlpha = 0.45;
        } else {
            showOnMinimap = false;
        }
    } else if (mmFilter === 'objectives' || mmFilter === 'elevation') {
        markerAlpha = isStruct ? 0.35 : 0.6;
        markerSize = isHeroDot ? 6 : 3;
    }

    if (!showOnMinimap) return;

    if (curFac === 2) {
        if (curType === 92 || curType === 93 || curType === 94 || curType === 155 || curType === 156 || curType === 157) {
            color = 0xfacc15;
            markerSize = 7;
        } else if (curType === 89 || curType === 90 || curType === 91) {
            color = 0xef4444;
        } else if (curType === 86 || curType === 87 || curType === 88) {
            color = 0xf59e0b;
        } else {
            color = 0x22c55e;
        }
    } else if (curFac === 3) {
        color = curType === 95 ? 0x22c55e : (curType === 96 ? 0x38bdf8 : 0xfbbf24);
        markerSize = 5;
    }

    gameCtx.minimapGraphics.rect(x - markerSize / 2, y - markerSize / 2, markerSize, markerSize).fill({ color, alpha: markerAlpha });
    if (isHeroDot && (mmFilter === 'all' || mmFilter === 'military')) {
        gameCtx.minimapGraphics.circle(x, y, 8).stroke({ color: 0xfbbf24, width: 2, alpha: 0.9 });
    }
}
