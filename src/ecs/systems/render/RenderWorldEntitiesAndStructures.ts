/**
 * World-Space Entity Auras, Specialized Structure Renderers, Battlefield Hazards,
 * Radar/EW Networks & Stronghold Fortification Overlays.
 * Extracted from RenderSystem.ts to separate world-layer tactical overlays from core ECS sprite orchestration.
 */
import * as PIXI from 'pixi.js';
import { cosmeticRandom } from '../../../core/DeterministicRandom';
import { isIdentityRig, screenToWorld, worldToScreen, type CameraRig } from '../../../core/CameraView';
import type { GameContext } from '../../Systems';
import {
    ActiveFlakClouds,
    ActivePitchInfernos,
    ActiveRadarBlips,
    ActiveSatchelCharges,
    ActiveSatelliteScans,
    ActiveSeismicFissures,
    AerialState,
    AvatarState,
    Combat,
    ComponentMask,
    Faction,
    Flying,
    FortificationTrapState,
    GeneratorState,
    GlobalCelestialState,
    HeroProgression,
    HeroRunes,
    Masks,
    NavalCombatState,
    ObeliskState,
    OutpostState,
    PetCompanionState,
    PoisonedBuildings,
    PowerGridState,
    RadarState,
    RelicVaultState,
    Render,
    Selected,
    SiegeTowerState,
    StealthState,
    SuperweaponState,
    TradeCaravanState,
    Transform,
    UnitType,
} from '../../Components';

/**
 * Draws the drag-selection box (including tilted camera parallelogram projection)
 * and wall drag-to-build placement preview tiles.
 */
export function drawSelectionBoxAndWallPreview(
    selectionGraphics: PIXI.Graphics,
    gameCtx: GameContext,
    camRig: CameraRig,
): void {
    if (gameCtx.selectionBox.active) {
        const box = gameCtx.selectionBox;
        if (isIdentityRig(camRig)) {
            selectionGraphics.rect(box.startX, box.startY, box.endX - box.startX, box.endY - box.startY);
        } else {
            const vw = window.innerWidth, vh = window.innerHeight;
            const a = worldToScreen(gameCtx.camera, camRig, box.startX, box.startY, vw, vh);
            const b = worldToScreen(gameCtx.camera, camRig, box.endX, box.endY, vw, vh);
            const c1 = screenToWorld(gameCtx.camera, camRig, b.x, a.y, vw, vh);
            const c2 = screenToWorld(gameCtx.camera, camRig, a.x, b.y, vw, vh);
            selectionGraphics.poly([box.startX, box.startY, c1.x, c1.y, box.endX, box.endY, c2.x, c2.y], true);
        }
        selectionGraphics.fill({ color: 0x00ff00, alpha: 0.2 });
        selectionGraphics.stroke({ width: 1, color: 0x00ff00 });
    }

    const wStart = (gameCtx as any).wallDragStart;
    const wCur = (gameCtx as any).wallDragCurrent;
    if (wStart && wCur) {
        const startCol = Math.floor(wStart.x / 20);
        const startRow = Math.floor(wStart.y / 20);
        const endCol = Math.floor(wCur.x / 20);
        const endRow = Math.floor(wCur.y / 20);

        const dx = Math.abs(endCol - startCol);
        const dy = Math.abs(endRow - startRow);
        const sx = startCol < endCol ? 1 : -1;
        const sy = startRow < endRow ? 1 : -1;
        let err = dx - dy;

        let curCol = startCol;
        let curRow = startRow;
        while (true) {
            selectionGraphics.rect(curCol * 20, curRow * 20, 20, 20).fill({ color: 0x38bdf8, alpha: 0.4 }).stroke({ width: 1.5, color: 0x60a5fa });
            if (curCol === endCol && curRow === endRow) break;
            const e2 = 2 * err;
            if (e2 > -dy) { err -= dy; curCol += sx; }
            if (e2 < dx) { err += dx; curRow += sy; }
        }
    }
}

/**
 * Draws world-space unit & structure overlays: naval grappling/sonar, hero rune/ascendancy/mythic halos,
 * obelisks, relic vaults, underdark portals, divine avatars, trade routes, TD spires, superweapons,
 * power generators, blackout short-circuits, crew weapons, aircraft shadows, and night searchlights.
 */
export function drawWorldEntityAurasAndMechanics(
    selectionGraphics: PIXI.Graphics,
    gameCtx: GameContext,
    activeCount: number,
    dense: Int32Array,
    nowMs: number = Date.now(),
): void {
    for (let k = 0; k < activeCount; k++) {
        const i = dense[k];
        if ((Masks[i] & ComponentMask.Transform) === 0 || Combat.hp[i] <= 0) continue;

        const ut = UnitType[i];
        const gTarg = NavalCombatState.grappleTarget[i];
        if (gTarg !== -1 && gTarg > i && (Masks[gTarg] & ComponentMask.Transform) !== 0 && Combat.hp[gTarg] > 0) {
            selectionGraphics.moveTo(Transform.x[i], Transform.y[i]);
            selectionGraphics.lineTo(Transform.x[gTarg], Transform.y[gTarg]);
            selectionGraphics.stroke({ width: 3, color: 0x78350f });
        }
        if (NavalCombatState.sonarActive[i] === 1) {
            const sonarPct = ((nowMs * 0.002) % 1);
            selectionGraphics.circle(Transform.x[i], Transform.y[i], 350 * sonarPct).stroke({ width: 2, color: 0x38bdf8, alpha: 1 - sonarPct });
        }
        if (ut === 106) { // Capturable Outpost Zone & Progress Ring
            const ox = Transform.x[i];
            const oy = Transform.y[i];
            const ctrl = OutpostState.controllingFaction[i];
            const zoneColor = ctrl === 0 ? 0x3b82f6 : (ctrl === 1 ? 0xef4444 : 0xfbbf24);
            selectionGraphics.circle(ox, oy, 90).stroke({ width: 1.5, color: zoneColor, alpha: 0.35 });

            const prog = OutpostState.captureProgress[i];
            if (prog > 0) {
                const capFac = OutpostState.capturingFaction[i];
                const ringColor = capFac === 0 ? 0x38bdf8 : 0xef4444;
                const pct = prog / 8.0;
                const startAngle = -Math.PI / 2;
                selectionGraphics.arc(ox, oy, 42, startAngle, startAngle + pct * Math.PI * 2).stroke({ width: 4, color: ringColor, alpha: 0.9 });
            }
        }
        if (ut === 108 && Selected[i] === 1 && TradeCaravanState.hasRoute[i] === 1) {
            selectionGraphics.moveTo(TradeCaravanState.homeX[i], TradeCaravanState.homeY[i]);
            selectionGraphics.lineTo(TradeCaravanState.targetX[i], TradeCaravanState.targetY[i]);
            selectionGraphics.stroke({ width: 2, color: 0xfbbf24, alpha: 0.75 });
        }

        // Hero Socketed Elemental Aura Halos
        if ((Masks[i] & ComponentMask.Hero) !== 0) {
            const hx = Transform.x[i];
            const hy = Transform.y[i];
            const wRune = HeroRunes.weaponRune[i];
            const aRune = HeroRunes.armorRune[i];
            if (wRune > 0 || aRune > 0) {
                const runeColors = [0xffffff, 0xef4444, 0x38bdf8, 0xfacc15, 0xa855f7, 0x22c55e];
                const auraColor = runeColors[wRune || aRune] || 0xffffff;
                const pulse = 18 + Math.sin(nowMs * 0.005) * 3;
                selectionGraphics.circle(hx, hy, pulse).stroke({ width: 2, color: auraColor, alpha: 0.65 });
                if (cosmeticRandom() < 0.05) {
                    gameCtx.spawnParticle(hx, hy, auraColor, 2, 0.4, (cosmeticRandom() - 0.5) * 20, -15);
                }
            }

            if (HeroProgression.ascendancyPath[i] > 0) {
                const asc = HeroProgression.ascendancyPath[i];
                const ascColor = asc === 1 ? 0xfbbf24 : 0xa855f7;
                const rot = nowMs * 0.003;
                selectionGraphics.circle(hx, hy, 22).stroke({ width: 2, color: ascColor, alpha: 0.75 });
                selectionGraphics.circle(hx, hy, 26).stroke({ width: 1.5, color: ascColor, alpha: 0.45 });
                const ox1 = hx + Math.cos(rot) * 24;
                const oy1 = hy + Math.sin(rot) * 24;
                const ox2 = hx - Math.cos(rot) * 24;
                const oy2 = hy - Math.sin(rot) * 24;
                selectionGraphics.circle(ox1, oy1, 3).fill({ color: ascColor, alpha: 0.9 });
                selectionGraphics.circle(ox2, oy2, 3).fill({ color: ascColor, alpha: 0.9 });
                if (cosmeticRandom() < 0.06) {
                    gameCtx.spawnParticle(hx, hy, ascColor, 2, 0.5, (cosmeticRandom() - 0.5) * 15, -25);
                }
            }

            if (PetCompanionState.isMounted[i] === 1) {
                selectionGraphics.circle(hx, hy, 28).stroke({ width: 3, color: 0xfbbf24, alpha: 0.85 });
                if (cosmeticRandom() < 0.08) {
                    gameCtx.spawnParticle(hx, hy, 0xfbbf24, 2.5, 0.35, (cosmeticRandom() - 0.5) * 30, -20);
                }
            }
        }

        // Pet Companion Tether Line (when selected)
        if (PetCompanionState.bondedHeroId[i] !== -1 && Selected[i] === 1) {
            const heroId = PetCompanionState.bondedHeroId[i];
            if (Masks[heroId] !== 0 && Combat.hp[heroId] > 0) {
                selectionGraphics.moveTo(Transform.x[i], Transform.y[i]);
                selectionGraphics.lineTo(Transform.x[heroId], Transform.y[heroId]);
                selectionGraphics.stroke({ width: 1.5, color: 0x22c55e, alpha: 0.6 });
            }
        }

        // Sentry Ward (115) True Sight Radius & Duration Ring
        if (ut === 115) {
            const wx = Transform.x[i];
            const wy = Transform.y[i];
            selectionGraphics.circle(wx, wy, 250).stroke({ width: 1.5, color: 0x38bdf8, alpha: 0.35 });
            const remainingPct = Math.max(0, StealthState.wardTimer[i] / 120.0);
            const startAngle = -Math.PI / 2;
            selectionGraphics.arc(wx, wy, 14, startAngle, startAngle + remainingPct * Math.PI * 2).stroke({ width: 2.5, color: 0x38bdf8, alpha: 0.85 });
        }

        // Ancient Obelisk (116) Sacred Circle, Channeling & Charge Ring
        if (ut === 116) {
            const ox = Transform.x[i];
            const oy = Transform.y[i];
            const ctrl = ObeliskState.controllingFaction[i];
            const oType = ObeliskState.obeliskType[i];
            const oColors = [0xffffff, 0xf59e0b, 0x818cf8, 0x06b6d4, 0x10b981];
            const ringColor = ctrl === 0 ? 0x22c55e : (ctrl === 1 ? 0xef4444 : 0xffffff);

            selectionGraphics.circle(ox, oy, 120).stroke({ width: 2, color: ringColor, alpha: 0.45 });
            selectionGraphics.circle(ox, oy, 110).stroke({ width: 1, color: oColors[oType], alpha: 0.25 });

            if (ObeliskState.channelProgress[i] > 0) {
                const cPct = Math.min(1.0, ObeliskState.channelProgress[i] / 10.0);
                const chanColor = ObeliskState.channelingFaction[i] === 0 ? 0x22c55e : 0xef4444;
                selectionGraphics.arc(ox, oy, 125, -Math.PI / 2, -Math.PI / 2 + cPct * Math.PI * 2).stroke({ width: 4, color: chanColor, alpha: 0.9 });
            }

            const chargePct = Math.min(1.0, ObeliskState.chargeTimer[i] / 90.0);
            selectionGraphics.arc(ox, oy, 24, -Math.PI / 2, -Math.PI / 2 + chargePct * Math.PI * 2).stroke({ width: 3, color: oColors[oType], alpha: 0.85 });

            if (ObeliskState.isReady[i] === 1) {
                const pulse = 32 + Math.sin(nowMs * 0.006) * 4;
                selectionGraphics.circle(ox, oy, pulse).stroke({ width: 2.5, color: oColors[oType], alpha: 0.9 });
                if (cosmeticRandom() < 0.08) {
                    gameCtx.spawnParticle(ox, oy, oColors[oType], 3, 0.6, (cosmeticRandom() - 0.5) * 30, -35);
                }
            }

            if (ObeliskState.activeMiracleTimer[i] > 0) {
                const tx = ObeliskState.miracleTargetX[i];
                const ty = ObeliskState.miracleTargetY[i];
                selectionGraphics.circle(tx, ty, 220).stroke({ width: 2.5, color: oColors[oType], alpha: 0.75 });
                selectionGraphics.circle(tx, ty, 100).stroke({ width: 1.5, color: 0xffffff, alpha: 0.5 });
            }
        }

        // Faction Relic Vault (117) 3-Pedestal Mystical Aura & Floating Relics
        if (ut === 117) {
            const vx = Transform.x[i];
            const vy = Transform.y[i];
            const rColors = [0x475569, 0xef4444, 0xf97316, 0x06b6d4, 0xf59e0b];
            selectionGraphics.circle(vx, vy, 42).stroke({ width: 2, color: 0xfef08a, alpha: 0.5 });

            const pOffsets = [{ x: -22, y: -26 }, { x: 0, y: -36 }, { x: 22, y: -26 }];
            const pRelics = [RelicVaultState.pedestal1[i], RelicVaultState.pedestal2[i], RelicVaultState.pedestal3[i]];
            for (let p = 0; p < 3; p++) {
                const r = pRelics[p];
                const px = vx + pOffsets[p].x;
                const py = vy + pOffsets[p].y + Math.sin(nowMs * 0.004 + p * 1.5) * 3;
                const col = rColors[r];
                selectionGraphics.circle(px, py, 6).fill({ color: col, alpha: r > 0 ? 0.9 : 0.4 });
                selectionGraphics.circle(px, py, 8).stroke({ width: 1.5, color: col, alpha: r > 0 ? 1.0 : 0.5 });
                if (r > 0 && cosmeticRandom() < 0.05) {
                    gameCtx.spawnParticle(px, py, col, 2, 0.4, (cosmeticRandom() - 0.5) * 15, -15);
                }
            }
        }

        // Cave Entrance & Tunnel Shaft Portal Vortex (118, 119)
        if (ut === 118 || ut === 119) {
            const px = Transform.x[i];
            const py = Transform.y[i];
            const isShaft = ut === 119;
            const pColor = isShaft ? 0xd97706 : 0x8b5cf6;
            const angle = (nowMs * 0.003) % (Math.PI * 2);
            selectionGraphics.circle(px, py, isShaft ? 22 : 28).stroke({ width: 2, color: pColor, alpha: 0.8 });
            selectionGraphics.circle(px, py, isShaft ? 14 : 18).stroke({ width: 1.5, color: 0xffffff, alpha: 0.5 });
            if (cosmeticRandom() < 0.08) {
                const rDist = cosmeticRandom() * 20;
                gameCtx.spawnParticle(px + Math.cos(angle) * rDist, py + Math.sin(angle) * rDist, pColor, 2, 0.4, -Math.sin(angle) * 20, Math.cos(angle) * 20);
            }
        }

        // Glow-Crystal Mineral Node Shimmer (120)
        if (ut === 120) {
            const gx = Transform.x[i];
            const gy = Transform.y[i];
            selectionGraphics.circle(gx, gy, 18).stroke({ width: 1.5, color: 0x22d3ee, alpha: 0.6 });
            if (cosmeticRandom() < 0.05) {
                gameCtx.spawnParticle(gx + (cosmeticRandom() - 0.5) * 25, gy + (cosmeticRandom() - 0.5) * 25, 0x22d3ee, 2, 0.5, 0, -10);
            }
        }

        // Magma Wurm Infernal Circle (123)
        if (ut === 123) {
            const mx = Transform.x[i];
            const my = Transform.y[i];
            selectionGraphics.circle(mx, my, 40).stroke({ width: 2.5, color: 0xef4444, alpha: 0.7 });
            if (cosmeticRandom() < 0.1) {
                gameCtx.spawnParticle(mx + (cosmeticRandom() - 0.5) * 40, my + (cosmeticRandom() - 0.5) * 40, 0xf97316, 3, 0.5, 0, -20);
            }
        }

        // Divine Avatar Mythic Auras & 90s Manifestation Arc (124..127)
        if (ut >= 124 && ut <= 127) {
            const ax = Transform.x[i];
            const ay = Transform.y[i];
            const aCol = ut === 125 ? 0xdc2626 : (ut === 126 ? 0x38bdf8 : (ut === 127 ? 0xc084fc : 0xfef08a));
            const durPct = Math.max(0, AvatarState.durationRemaining[i] / 90.0);
            selectionGraphics.circle(ax, ay, 36).stroke({ width: 2.5, color: aCol, alpha: 0.85 });
            selectionGraphics.circle(ax, ay, 24).stroke({ width: 1.5, color: 0xffffff, alpha: 0.5 });
            const barW = 40;
            selectionGraphics.rect(ax - barW / 2, ay - 42, barW, 4).fill({ color: 0x000000, alpha: 0.6 });
            selectionGraphics.rect(ax - barW / 2, ay - 42, barW * durPct, 4).fill({ color: aCol, alpha: 0.9 });
            if (cosmeticRandom() < 0.1) {
                gameCtx.spawnParticle(ax + (cosmeticRandom() - 0.5) * 30, ay + (cosmeticRandom() - 0.5) * 30, aCol, 2, 0.4, (cosmeticRandom() - 0.5) * 15, -25);
            }
        }

        // Siege Tower Lowered Assault Ramp (128)
        if (ut === 128 && SiegeTowerState.isDocked[i] === 1) {
            const sx = Transform.x[i];
            const sy = Transform.y[i];
            const wId = SiegeTowerState.dockedWallId[i];
            if (wId !== -1 && Masks[wId] !== 0) {
                const wx = Transform.x[wId];
                const wy = Transform.y[wId];
                selectionGraphics.moveTo(sx, sy).lineTo(wx, wy).stroke({ width: 6, color: 0x78716c, alpha: 0.9 });
                selectionGraphics.moveTo(sx, sy).lineTo(wx, wy).stroke({ width: 2, color: 0xfbbf24, alpha: 0.8 });
            }
        }

        // Trade Caravan Glowing Route Lines (108)
        if (ut === 108 && TradeCaravanState.hasRoute[i] === 1) {
            const tier = TradeCaravanState.caravanTier[i] || 1;
            const rCol = tier === 3 ? 0x7c3aed : (tier === 2 ? 0x38bdf8 : 0xf59e0b);
            selectionGraphics.moveTo(TradeCaravanState.homeX[i], TradeCaravanState.homeY[i]);
            selectionGraphics.lineTo(TradeCaravanState.targetX[i], TradeCaravanState.targetY[i]);
            selectionGraphics.stroke({ width: 2.5, color: rCol, alpha: 0.35 });
            selectionGraphics.circle(Transform.x[i], Transform.y[i], 14).stroke({ width: 1.5, color: rCol, alpha: 0.65 });
        }

        // Plundered Cargo Chest Shimmer (161)
        if (ut === 161) {
            const px = Transform.x[i];
            const py = Transform.y[i];
            const pulse = Math.sin(nowMs * 0.005) * 3;
            selectionGraphics.rect(px - 10, py - 8, 20, 16).fill({ color: 0x78350f, alpha: 0.95 });
            selectionGraphics.rect(px - 10, py - 8, 20, 16).stroke({ width: 2, color: 0xfbbf24, alpha: 0.9 });
            selectionGraphics.circle(px, py, 14 + pulse).stroke({ width: 1.5, color: 0xfbbf24, alpha: 0.6 });
        }

        // Mythic Ascended Demigod Celestial Halo Aura
        if (HeroProgression.isMythicAscended[i] === 1) {
            const hx = Transform.x[i];
            const hy = Transform.y[i];
            const pulse = Math.sin(nowMs * 0.006) * 4;
            selectionGraphics.circle(hx, hy, 22 + pulse).stroke({ width: 2.5, color: 0xffd700, alpha: 0.85 });
            selectionGraphics.circle(hx, hy, 28 + pulse * 1.5).stroke({ width: 1.2, color: 0xfef08a, alpha: 0.6 });
            const angle = nowMs * 0.003;
            for (let s = 0; s < 4; s++) {
                const sa = angle + (s * Math.PI) / 2;
                selectionGraphics.circle(hx + Math.cos(sa) * (25 + pulse), hy + Math.sin(sa) * (25 + pulse), 2.5).fill({ color: 0xffffff, alpha: 0.9 });
            }
        }

        // Celestial Ascension Shrine (162)
        if (ut === 162) {
            const sx = Transform.x[i];
            const sy = Transform.y[i];
            const pulse = Math.sin(nowMs * 0.004) * 3;
            selectionGraphics.circle(sx, sy, 32 + pulse).stroke({ width: 2.5, color: 0x38bdf8, alpha: 0.85 });
            selectionGraphics.circle(sx, sy, 20).fill({ color: 0x0284c7, alpha: 0.4 });
            selectionGraphics.circle(sx, sy, 8).fill({ color: 0x38bdf8, alpha: 0.9 });
        }

        // Specialized Heroic/Mercenary/Dynastic Units & Structures (164-194)
        if (ut === 164) {
            const tx = Transform.x[i]; const ty = Transform.y[i];
            selectionGraphics.circle(tx, ty, 16).fill({ color: 0x78350f, alpha: 0.9 }).stroke({ width: 2, color: 0xd97706, alpha: 0.9 });
            selectionGraphics.circle(tx, ty, 6).fill({ color: 0xf59e0b, alpha: 1.0 });
        } else if (ut === 165) {
            const gx = Transform.x[i]; const gy = Transform.y[i];
            const pulse = Math.sin(nowMs * 0.005) * 2;
            selectionGraphics.rect(gx - 20, gy - 20, 40, 40).fill({ color: 0x451a03, alpha: 0.9 }).stroke({ width: 2.5, color: 0xb45309, alpha: 0.9 });
            selectionGraphics.circle(gx - 10, gy + 15, 5 + pulse).fill({ color: 0xf97316, alpha: 0.8 });
            selectionGraphics.circle(gx + 10, gy + 15, 5 + pulse).fill({ color: 0xf97316, alpha: 0.8 });
        } else if (ut === 166) {
            const lx = Transform.x[i]; const ly = Transform.y[i];
            const pulse = Math.sin(nowMs * 0.004) * 4;
            selectionGraphics.ellipse(lx, ly, 30 + pulse, 18).fill({ color: 0x14532d, alpha: 0.9 }).stroke({ width: 2, color: 0x4ade80, alpha: 0.9 });
            selectionGraphics.circle(lx + 15, ly, 5).fill({ color: 0x86efac, alpha: 1.0 });
        } else if (ut === 167) {
            const kx = Transform.x[i]; const ky = Transform.y[i];
            const pulse = Math.sin(nowMs * 0.005) * 3;
            selectionGraphics.circle(kx, ky, 24 + pulse).stroke({ width: 2, color: 0xa855f7, alpha: 0.85 });
            selectionGraphics.circle(kx, ky, 12).fill({ color: 0x9333ea, alpha: 0.7 });
        } else if (ut >= 170 && ut <= 193) {
            const lx = Transform.x[i]; const ly = Transform.y[i];
            const pulse = Math.sin(nowMs * 0.003) * 2;
            selectionGraphics.circle(lx, ly, 34 + pulse).stroke({ width: 2.5, color: 0xfbbf24, alpha: 0.85 });
            selectionGraphics.rect(lx - 24, ly - 24, 48, 48).stroke({ width: 1.5, color: 0xfef08a, alpha: 0.6 });
        } else if (ut === 194) {
            const wx = Transform.x[i]; const wy = Transform.y[i];
            const pulse = Math.sin(nowMs * 0.004) * 4;
            selectionGraphics.circle(wx, wy, 48 + pulse).stroke({ width: 3.5, color: 0xf59e0b, alpha: 0.9 });
            selectionGraphics.circle(wx, wy, 60).fill({ color: 0xfef08a, alpha: 0.15 });
        } else if (ut >= 200 && ut <= 210) {
            const tx = Transform.x[i]; const ty = Transform.y[i];
            const pulse = Math.sin(nowMs * 0.005 + i) * 2;
            const coreColor = Render.color[i] || 0x38bdf8;
            selectionGraphics.circle(tx, ty, 22).fill({ color: 0x1e293b }).stroke({ width: 2, color: coreColor, alpha: 0.9 });
            selectionGraphics.circle(tx, ty, 9 + pulse).fill({ color: coreColor, alpha: 0.9 });
            selectionGraphics.circle(tx, ty, 14 + pulse * 1.5).stroke({ width: 1.5, color: 0xffffff, alpha: 0.6 });
            if (ut === 210) {
                const rot = nowMs * 0.003;
                for (let arm = 0; arm < 3; arm++) {
                    const a = rot + arm * (Math.PI * 2 / 3);
                    selectionGraphics.circle(tx + Math.cos(a) * 26, ty + Math.sin(a) * 26, 4).fill({ color: 0xec4899, alpha: 0.8 });
                }
            }
        } else if (ut >= 220 && ut <= 225) {
            const sx = Transform.x[i]; const sy = Transform.y[i];
            const pulse = Math.sin(nowMs * 0.004) * 3;
            selectionGraphics.circle(sx, sy, 38).fill({ color: 0x0f172a }).stroke({ width: 2.5, color: Render.color[i] || 0xef4444, alpha: 0.9 });
            const coreCol = ut === 222 ? 0x38bdf8 : (ut === 223 ? 0xf59e0b : (ut === 224 ? 0xa855f7 : 0xec4899));
            selectionGraphics.circle(sx, sy, 18 + pulse).fill({ color: coreCol, alpha: 0.85 });
            selectionGraphics.circle(sx, sy, 26 + pulse).stroke({ width: 1.5, color: 0xffffff, alpha: 0.6 });
        }

        // Iron Curtain Magnetic Invulnerability Dome
        if (SuperweaponState.ironCurtainTimer[i] > 0) {
            const ix = Transform.x[i]; const iy = Transform.y[i];
            const rad = Render.radius[i] || 16;
            const wave = Math.sin(nowMs * 0.01) * 3;
            selectionGraphics.circle(ix, iy, rad + 8 + wave).fill({ color: 0xf59e0b, alpha: 0.3 }).stroke({ width: 2.5, color: 0xfef08a, alpha: 0.9 });
        }

        // Power Grid Generators (260-263)
        if (ut >= 260 && ut <= 263) {
            drawPowerGeneratorOverlay(selectionGraphics, i, ut, nowMs);
        }

        // Short-circuit / Sparking on Powered Structures during Blackout
        const isPowerDrainStructure = ut === 152 || (ut >= 200 && ut <= 210) || (ut >= 215 && ut <= 225) || ut === 240 || ut === 241;
        if (isPowerDrainStructure && PowerGridState.status[Faction[i]] === 'Blackout') {
            const px = Transform.x[i]; const py = Transform.y[i];
            if ((nowMs + i * 73) % 400 < 120) {
                const sx = px + (cosmeticRandom() - 0.5) * 36;
                const sy = py + (cosmeticRandom() - 0.5) * 36;
                selectionGraphics.moveTo(px, py).lineTo(sx, sy).stroke({ width: 1.8, color: 0x38bdf8, alpha: 0.9 });
                selectionGraphics.circle(sx, sy, 3).fill({ color: 0xffffff });
            }
            selectionGraphics.circle(px, py - 32, 6).fill({ color: 0x000000, alpha: 0.85 }).stroke({ width: 1.2, color: 0xef4444 });
            selectionGraphics.moveTo(px - 3, py - 35).lineTo(px + 3, py - 29);
            selectionGraphics.moveTo(px + 3, py - 35).lineTo(px - 3, py - 29);
            selectionGraphics.stroke({ width: 1.5, color: 0xef4444 });
        }

        // Crew Weapons & Abandoned Kits (230-233)
        if (ut >= 230 && ut <= 233) {
            const wx = Transform.x[i]; const wy = Transform.y[i];
            if (ut === 233) {
                const pulse = Math.sin(nowMs * 0.006 + i) * 2;
                selectionGraphics.rect(wx - 8, wy - 6, 16, 12).fill({ color: 0x475569 }).stroke({ width: 1.5, color: 0xfbbf24, alpha: 0.9 });
                selectionGraphics.circle(wx, wy, 14 + pulse).stroke({ width: 1, color: 0xfbbf24, alpha: 0.7 });
            } else if (ut === 230) {
                selectionGraphics.circle(wx, wy, 14).fill({ color: 0x334155 });
                selectionGraphics.rect(wx - 3, wy - 14, 6, 14).fill({ color: 0x64748b });
                selectionGraphics.circle(wx + 8, wy + 4, 5).fill({ color: 0x94a3b8 });
                selectionGraphics.circle(wx - 8, wy + 4, 5).fill({ color: 0x94a3b8 });
            } else if (ut === 231) {
                selectionGraphics.circle(wx, wy, 14).fill({ color: 0x451a03 });
                selectionGraphics.rect(wx - 2, wy - 16, 4, 16).fill({ color: 0xd97706 });
                selectionGraphics.circle(wx + 7, wy + 6, 5).fill({ color: 0xb45309 });
                selectionGraphics.circle(wx - 7, wy + 6, 5).fill({ color: 0xb45309 });
            } else if (ut === 232) {
                selectionGraphics.circle(wx, wy, 16).fill({ color: 0x1e293b });
                selectionGraphics.rect(wx - 2.5, wy - 22, 5, 22).fill({ color: 0x94a3b8 });
                selectionGraphics.circle(wx - 10, wy - 2, 4).fill({ color: 0x475569 });
                selectionGraphics.circle(wx + 10, wy - 2, 4).fill({ color: 0x475569 });
            }
        }

        // High-Altitude Dynamic Ground Shadow & Thruster Glow
        if (Flying[i] === 1) {
            const alt = AerialState.altitude[i] || 35;
            const sx = Transform.x[i] + alt * 0.4;
            const sy = Transform.y[i] + alt * 0.6;
            const sRad = ut === 139 ? 28 : (ut === 140 ? 18 : 12);
            selectionGraphics.ellipse(sx, sy, sRad * 1.2, sRad * 0.7).fill({ color: 0x000000, alpha: 0.35 });
            if (ut === 139) {
                const cx = Transform.x[i]; const cy = Transform.y[i];
                selectionGraphics.circle(cx - 18, cy + 24, 4).fill({ color: 0x38bdf8, alpha: 0.8 });
                selectionGraphics.circle(cx + 18, cy + 24, 4).fill({ color: 0x38bdf8, alpha: 0.8 });
            }
        }

        // Human Watch Tower Conical Searchlights at Night
        if (!GlobalCelestialState.isDay && (ut === 4 || ut === 45)) {
            const tx = Transform.x[i]; const ty = Transform.y[i];
            const angle = (nowMs * 0.001 + i * 1.5) % (Math.PI * 2);
            const sLen = 140;
            selectionGraphics.poly([
                tx, ty,
                tx + Math.cos(angle - 0.25) * sLen, ty + Math.sin(angle - 0.25) * sLen,
                tx + Math.cos(angle + 0.25) * sLen, ty + Math.sin(angle + 0.25) * sLen,
            ]).fill({ color: 0xfef08a, alpha: 0.18 });
        }
    }
}

function drawPowerGeneratorOverlay(selectionGraphics: PIXI.Graphics, i: number, ut: number, nowMs: number): void {
    const gx = Transform.x[i];
    const gy = Transform.y[i];
    const fac = Faction[i];
    const isDisabled = GeneratorState.disabledTimer[i] > 0;
    const baseCol = fac === 0 ? 0x0284c7 : (fac === 1 ? 0xb91c1c : 0xd97706);

    if (ut === 260) {
        selectionGraphics.circle(gx, gy, 22).fill({ color: 0x334155 }).stroke({ width: 2.5, color: baseCol });
        selectionGraphics.circle(gx, gy, 15).fill({ color: 0x1e293b }).stroke({ width: 1.5, color: 0x64748b });
        const spin = isDisabled ? 0 : nowMs * 0.005;
        for (let b = 0; b < 6; b++) {
            const ang = spin + (b * Math.PI / 3);
            selectionGraphics.moveTo(gx, gy).lineTo(gx + Math.cos(ang) * 14, gy + Math.sin(ang) * 14).stroke({ width: 2.2, color: 0x94a3b8 });
        }
        selectionGraphics.circle(gx, gy, 4).fill({ color: 0xd97706 });
        if (!isDisabled) {
            const puffPhase = (nowMs * 0.003 + i) % 1;
            selectionGraphics.circle(gx + 12, gy - 12, 3 + puffPhase * 5).fill({ color: 0xf8fafc, alpha: (1 - puffPhase) * 0.4 });
        }
    } else if (ut === 261) {
        selectionGraphics.circle(gx, gy, 26).fill({ color: 0x1e1b4b }).stroke({ width: 2.5, color: 0x6366f1 });
        for (let p = 0; p < 4; p++) {
            const pAng = (p * Math.PI / 2) + Math.PI / 4;
            selectionGraphics.circle(gx + Math.cos(pAng) * 20, gy + Math.sin(pAng) * 20, 4).fill({ color: 0x4338ca }).stroke({ width: 1.5, color: 0x818cf8 });
        }
        const dPulse = isDisabled ? 0 : Math.sin(nowMs * 0.008) * 3;
        selectionGraphics.circle(gx, gy, 12 + dPulse).fill({ color: isDisabled ? 0x374151 : 0x818cf8, alpha: 0.85 });
        selectionGraphics.circle(gx, gy, 18 + dPulse).stroke({ width: 1.5, color: isDisabled ? 0x4b5563 : 0xc7d2fe, alpha: 0.6 });
        if (!isDisabled && cosmeticRandom() < 0.3) {
            const rAng = cosmeticRandom() * Math.PI * 2;
            selectionGraphics.moveTo(gx, gy).lineTo(gx + Math.cos(rAng) * 24, gy + Math.sin(rAng) * 24).stroke({ width: 1.5, color: 0xa5b4fc, alpha: 0.8 });
        }
    } else if (ut === 262) {
        selectionGraphics.circle(gx, gy, 32).fill({ color: 0x0f172a }).stroke({ width: 3, color: 0x06b6d4 });
        const r1 = isDisabled ? 0 : nowMs * 0.003;
        const r2 = isDisabled ? 0 : -nowMs * 0.004;
        selectionGraphics.circle(gx, gy, 26).stroke({ width: 2, color: 0x0891b2, alpha: 0.7 });
        for (let a = 0; a < 3; a++) {
            const ang = r1 + (a * Math.PI * 2 / 3);
            selectionGraphics.circle(gx + Math.cos(ang) * 26, gy + Math.sin(ang) * 26, 3).fill({ color: 0x22d3ee });
        }
        selectionGraphics.circle(gx, gy, 19).stroke({ width: 2, color: 0x06b6d4, alpha: 0.8 });
        for (let a = 0; a < 3; a++) {
            const ang = r2 + (a * Math.PI * 2 / 3);
            selectionGraphics.circle(gx + Math.cos(ang) * 19, gy + Math.sin(ang) * 19, 3).fill({ color: 0x67e8f9 });
        }
        const starPulse = isDisabled ? 0 : Math.sin(nowMs * 0.01) * 2.5;
        selectionGraphics.circle(gx, gy, 10 + starPulse).fill({ color: isDisabled ? 0x475569 : 0xecfeff, alpha: 0.95 });
        selectionGraphics.circle(gx, gy, 14 + starPulse).stroke({ width: 2, color: 0x22d3ee, alpha: 0.8 });
    } else if (ut === 263) {
        selectionGraphics.rect(gx - 20, gy - 16, 40, 32).fill({ color: 0x18181b }).stroke({ width: 2, color: 0x10b981 });
        const capRatio = Math.max(0, Math.min(1, (PowerGridState.batteryCharge[fac] || 0) / (PowerGridState.maxBatteryCapacity[fac] || 1)));
        const cellColor = capRatio > 0.4 ? 0x10b981 : (capRatio > 0.15 ? 0xf59e0b : 0xef4444);
        for (let c = 0; c < 4; c++) {
            const cx = gx - 14 + c * 9;
            selectionGraphics.rect(cx - 2, gy - 10, 6, 20).fill({ color: 0x27272a }).stroke({ width: 1, color: 0x52525b });
            const fillH = 18 * capRatio;
            if (fillH > 1) {
                selectionGraphics.rect(cx - 1, gy + 9 - fillH, 4, fillH).fill({ color: cellColor });
            }
        }
    }

    if (isDisabled) {
        const sparkX = gx + (cosmeticRandom() - 0.5) * 28;
        const sparkY = gy + (cosmeticRandom() - 0.5) * 28;
        selectionGraphics.circle(sparkX, sparkY, 2).fill({ color: 0xef4444, alpha: 0.9 });
        selectionGraphics.moveTo(gx, gy).lineTo(sparkX, sparkY).stroke({ width: 1.5, color: 0xf43f5e, alpha: 0.85 });
        selectionGraphics.circle(gx, gy - 30, 7).fill({ color: 0xef4444 }).stroke({ width: 1.5, color: 0xffffff });
        selectionGraphics.moveTo(gx, gy - 33).lineTo(gx, gy - 29).stroke({ width: 1.5, color: 0xffffff });
        selectionGraphics.circle(gx, gy - 26, 1).fill({ color: 0xffffff });
    }
}

/**
 * Draws transient battlefield decals: flak clouds, seismic fissures, satchel charges,
 * poisoned building vapors, and Commander power fields / targeting reticles.
 */
export function drawBattlefieldHazardDecals(
    selectionGraphics: PIXI.Graphics,
    gameCtx: GameContext,
    nowMs: number = Date.now(),
): void {
    for (const cloud of ActiveFlakClouds) {
        const alpha = Math.min(0.7, (cloud.life / cloud.maxLife) * 0.7);
        selectionGraphics.circle(cloud.x, cloud.y, cloud.radius).fill({ color: 0x1e293b, alpha: alpha * 0.7 });
        selectionGraphics.circle(cloud.x + 8, cloud.y - 6, cloud.radius * 0.65).fill({ color: 0x0f172a, alpha: alpha * 0.85 });
        selectionGraphics.circle(cloud.x - 10, cloud.y + 8, cloud.radius * 0.5).fill({ color: 0x334155, alpha: alpha * 0.6 });
    }

    for (const fissure of ActiveSeismicFissures) {
        const fAlpha = (fissure.life / fissure.maxLife) * 0.8;
        const rad = fissure.radius;
        selectionGraphics.circle(fissure.x, fissure.y, 16).fill({ color: 0xd97706, alpha: fAlpha });
        selectionGraphics.circle(fissure.x, fissure.y, 8).fill({ color: 0xef4444, alpha: fAlpha * 0.9 });
        for (let a = 0; a < 6; a++) {
            const angle = fissure.angle + (a / 6) * Math.PI * 2;
            const p1x = fissure.x + Math.cos(angle) * rad * 0.45 + Math.sin(a * 3) * 15;
            const p1y = fissure.y + Math.sin(angle) * rad * 0.45 + Math.cos(a * 3) * 15;
            const p2x = fissure.x + Math.cos(angle) * rad * 0.85;
            const p2y = fissure.y + Math.sin(angle) * rad * 0.85;
            selectionGraphics.moveTo(fissure.x, fissure.y).lineTo(p1x, p1y).lineTo(p2x, p2y).stroke({ width: 3.5, color: 0xd97706, alpha: fAlpha });
            selectionGraphics.moveTo(fissure.x, fissure.y).lineTo(p1x, p1y).stroke({ width: 1.5, color: 0xfef08a, alpha: fAlpha * 0.85 });
        }
    }

    for (const charge of ActiveSatchelCharges) {
        const cx = charge.x; const cy = charge.y;
        const pulse = (Math.sin(nowMs * 0.015) + 1) * 0.5;
        selectionGraphics.circle(cx, cy - 25, 7 + pulse * 2).fill({ color: 0xef4444, alpha: 0.9 });
        selectionGraphics.circle(cx, cy - 25, 4).fill({ color: 0xfef08a, alpha: 0.95 });
        const progress = Math.max(0, charge.timer / charge.maxTimer);
        selectionGraphics.arc(cx, cy - 25, 12, -Math.PI / 2, -Math.PI / 2 + progress * Math.PI * 2).stroke({ width: 3, color: charge.isBeingDefused ? 0x38bdf8 : 0xf97316 });
        if (charge.isBeingDefused) {
            selectionGraphics.circle(cx, cy - 25, 16).stroke({ width: 2, color: 0x38bdf8, alpha: 0.85 });
        }
    }

    for (const pb of PoisonedBuildings) {
        if (pb.entityId !== -1 && Masks[pb.entityId] !== 0) {
            const bx = Transform.x[pb.entityId]; const by = Transform.y[pb.entityId];
            const pTime = nowMs * 0.003;
            for (let v = 0; v < 3; v++) {
                const vx = bx + Math.sin(pTime + v * 2) * 16;
                const vy = by - 15 - (v * 10) + Math.cos(pTime * 0.8 + v) * 5;
                selectionGraphics.circle(vx, vy, 10 + v * 3).fill({ color: 0x22c55e, alpha: 0.25 });
            }
        }
    }

    if (gameCtx.commanderManager) {
        const cm = gameCtx.commanderManager;
        for (const gs of cm.activeGuardianShields) {
            const pulse = Math.sin(nowMs * 0.006) * 4;
            selectionGraphics.circle(gs.x, gs.y, gs.radius + pulse).fill({ color: 0x60a5fa, alpha: 0.15 }).stroke({ width: 2, color: 0x93c5fd, alpha: 0.8 });
        }
        for (const tw of cm.activeTimeWarps) {
            const rot = nowMs * 0.002;
            selectionGraphics.circle(tw.x, tw.y, tw.radius).fill({ color: 0xa855f7, alpha: 0.15 }).stroke({ width: 2.5, color: 0xc084fc, alpha: 0.85 });
            for (let s = 0; s < 4; s++) {
                const sa = rot + (s * Math.PI) / 2;
                selectionGraphics.circle(tw.x + Math.cos(sa) * tw.radius * 0.7, tw.y + Math.sin(sa) * tw.radius * 0.7, 3).fill({ color: 0xffffff, alpha: 0.9 });
            }
        }
        for (const tc of cm.activeToxicClouds) {
            selectionGraphics.circle(tc.x, tc.y, tc.radius).fill({ color: 0x22c55e, alpha: 0.2 }).stroke({ width: 1.5, color: 0x4ade80, alpha: 0.6 });
        }
        for (const nuke of cm.activeNukes) {
            const pulse = (Math.sin(nowMs * 0.02) + 1) * 0.5;
            selectionGraphics.circle(nuke.targetX, nuke.targetY, 260).stroke({ width: 2.5, color: 0xef4444, alpha: 0.8 + pulse * 0.2 });
            selectionGraphics.circle(nuke.targetX, nuke.targetY, 15 + pulse * 8).fill({ color: 0xef4444, alpha: 0.9 });
            selectionGraphics.circle(nuke.targetX, nuke.targetY, 260).fill({ color: 0xef4444, alpha: 0.1 });
        }
        if (cm.activeTargetingSlot && cm.activeTargetingSlot.faction === 0 && typeof window !== 'undefined' && (window as any).__lastWorldMouse) {
            const m = (window as any).__lastWorldMouse;
            const prof = cm.getProfile(0);
            const pDef = prof.powers[cm.activeTargetingSlot.slot - 1];
            const rad = pDef.radius || 100;
            const pulse = Math.sin(nowMs * 0.008) * 3;
            selectionGraphics.circle(m.x, m.y, rad + pulse).stroke({ width: 2, color: pDef.color, alpha: 0.85 }).fill({ color: pDef.color, alpha: 0.12 });
            selectionGraphics.circle(m.x, m.y, 6).fill({ color: pDef.color, alpha: 0.9 });
            selectionGraphics.moveTo(m.x - 15, m.y).lineTo(m.x + 15, m.y).stroke({ width: 1.5, color: pDef.color });
            selectionGraphics.moveTo(m.x, m.y - 15).lineTo(m.x, m.y + 15).stroke({ width: 1.5, color: pDef.color });
        }
    }
}

/**
 * Draws radar sensor networks, EW jammers, FOW sonar blips, omni-satellite beams,
 * Stronghold castle fortifications/economy buildings, and raging pitch infernos.
 */
export function drawRadarAndFortificationOverlays(
    selectionGraphics: PIXI.Graphics,
    activeCount: number,
    dense: Int32Array,
    nowMs: number = Date.now(),
): void {
    // 1. Radar Sensor Networks & EW Jamming
    for (let k = 0; k < activeCount; k++) {
        const i = dense[k];
        if ((Masks[i] & ComponentMask.Transform) === 0 || Combat.hp[i] <= 0) continue;

        const rad = RadarState.radarRadius[i];
        if (rad > 0) {
            const rx = Transform.x[i];
            const ry = Transform.y[i];
            const angle = RadarState.sweepAngle[i];
            const isJammer = RadarState.isJammer[i] === 1;
            const ringColor = isJammer ? 0xa855f7 : 0x06b6d4;
            selectionGraphics.circle(rx, ry, rad).stroke({ width: 1.5, color: ringColor, alpha: 0.3 });
            const bx = rx + Math.cos(angle) * rad;
            const by = ry + Math.sin(angle) * rad;
            selectionGraphics.moveTo(rx, ry).lineTo(bx, by).stroke({ width: 2, color: ringColor, alpha: 0.75 });
            const wedge = 0.45;
            selectionGraphics.poly([rx, ry, rx + Math.cos(angle - wedge) * rad, ry + Math.sin(angle - wedge) * rad, bx, by]).fill({ color: ringColor, alpha: 0.12 });
            if (isJammer) {
                const jPulse = (Math.sin(nowMs * 0.008 + i) + 1) * 0.5;
                selectionGraphics.circle(rx, ry, 250).stroke({ width: 2, color: 0x8b5cf6, alpha: 0.4 + jPulse * 0.4 });
            }
        }

        const ut = UnitType[i];
        if (ut === 240) {
            const rx = Transform.x[i]; const ry = Transform.y[i];
            const sAngle = RadarState.sweepAngle[i];
            selectionGraphics.circle(rx, ry, 20).fill({ color: 0x0f172a }).stroke({ width: 2, color: 0x06b6d4 });
            selectionGraphics.rect(rx - 5, ry - 5, 10, 10).fill({ color: 0x0284c7 });
            selectionGraphics.arc(rx + Math.cos(sAngle) * 12, ry + Math.sin(sAngle) * 12, 10, sAngle - Math.PI / 2, sAngle + Math.PI / 2).stroke({ width: 3, color: 0x38bdf8 });
        } else if (ut === 241) {
            const jx = Transform.x[i]; const jy = Transform.y[i];
            selectionGraphics.rect(jx - 12, jy - 8, 24, 16).fill({ color: 0x3b0764 }).stroke({ width: 2, color: 0xa855f7 });
            const emitPulse = Math.sin(nowMs * 0.01) * 3;
            selectionGraphics.circle(jx - 6, jy, 4 + emitPulse).stroke({ width: 1.5, color: 0xd8b4fe, alpha: 0.8 });
            selectionGraphics.circle(jx + 6, jy, 4 + emitPulse).stroke({ width: 1.5, color: 0xd8b4fe, alpha: 0.8 });
        }

        // Stronghold Castle Fortifications & Traps
        const tx = Transform.x[i];
        const ty = Transform.y[i];
        if (ut === 255) {
            const wave = Math.sin(nowMs * 0.003 + i) * 2;
            selectionGraphics.rect(tx - 10, ty - 10, 20, 20).fill({ color: 0x0284c7, alpha: 0.85 }).stroke({ width: 1.5, color: 0x0369a1, alpha: 0.7 });
            selectionGraphics.moveTo(tx - 6, ty + wave).lineTo(tx + 6, ty - wave).stroke({ width: 1.2, color: 0xbae6fd, alpha: 0.6 });
        } else if (ut === 253) {
            if (FortificationTrapState.isDrawbridgeRaised[i] === 1) {
                selectionGraphics.rect(tx - 16, ty - 8, 32, 16).fill({ color: 0x451a03 }).stroke({ width: 2, color: 0x78350f });
                selectionGraphics.moveTo(tx - 14, ty - 8).lineTo(tx - 14, ty - 18);
                selectionGraphics.moveTo(tx + 14, ty - 8).lineTo(tx + 14, ty - 18);
                selectionGraphics.stroke({ width: 2, color: 0x94a3b8 });
            } else {
                selectionGraphics.rect(tx - 18, ty - 12, 36, 24).fill({ color: 0x92400e }).stroke({ width: 1.5, color: 0xb45309 });
                for (let p = -12; p <= 12; p += 6) {
                    selectionGraphics.moveTo(tx + p, ty - 12).lineTo(tx + p, ty + 12).stroke({ width: 1, color: 0x78350f, alpha: 0.7 });
                }
            }
        } else if (ut === 254) {
            const pPulse = (Math.sin(nowMs * 0.002 + i) + 1) * 0.5;
            selectionGraphics.ellipse(tx, ty, 14, 9).fill({ color: 0x09090b, alpha: 0.75 + pPulse * 0.2 });
            selectionGraphics.ellipse(tx + 2, ty - 1, 6, 3).fill({ color: 0x27272a, alpha: 0.6 });
        } else if (ut === 252) {
            selectionGraphics.circle(tx, ty, 14).fill({ color: 0x292524 }).stroke({ width: 2, color: 0xf97316 });
            const bPhase = (nowMs * 0.005 + i) % (Math.PI * 2);
            selectionGraphics.circle(tx + Math.cos(bPhase) * 4, ty + Math.sin(bPhase) * 4, 3).fill({ color: 0xf97316, alpha: 0.8 });
        } else if (ut === 245) {
            selectionGraphics.rect(tx - 24, ty - 18, 48, 36).fill({ color: 0x78350f }).stroke({ width: 2, color: 0xd97706 });
            selectionGraphics.poly([tx - 24, ty - 18, tx, ty - 30, tx + 24, ty - 18]).fill({ color: 0xb45309 });
            selectionGraphics.circle(tx - 10, ty + 4, 5).fill({ color: 0xfde047 });
            selectionGraphics.circle(tx + 10, ty + 4, 5).fill({ color: 0xfde047 });
        } else if (ut === 247) {
            selectionGraphics.rect(tx - 18, ty - 16, 36, 32).fill({ color: 0x854d0e }).stroke({ width: 2, color: 0xf59e0b });
            selectionGraphics.rect(tx + 8, ty - 22, 6, 10).fill({ color: 0x475569 });
            selectionGraphics.circle(tx, ty + 2, 7).fill({ color: 0xef4444, alpha: 0.8 });
        } else if (ut === 248) {
            selectionGraphics.circle(tx - 10, ty - 6, 12).fill({ color: 0x15803d });
            selectionGraphics.circle(tx + 10, ty + 6, 12).fill({ color: 0x16a34a });
            selectionGraphics.circle(tx - 8, ty - 8, 2.5).fill({ color: 0xef4444 });
            selectionGraphics.circle(tx - 12, ty - 2, 2.5).fill({ color: 0xef4444 });
            selectionGraphics.circle(tx + 8, ty + 4, 2.5).fill({ color: 0xef4444 });
            selectionGraphics.circle(tx + 12, ty + 8, 2.5).fill({ color: 0xef4444 });
        } else if (ut === 250) {
            selectionGraphics.rect(tx - 20, ty - 16, 40, 32).fill({ color: 0x713f12 }).stroke({ width: 2, color: 0xca8a04 });
            selectionGraphics.circle(tx - 8, ty + 2, 6).fill({ color: 0xca8a04 });
            selectionGraphics.circle(tx + 8, ty + 2, 6).fill({ color: 0xca8a04 });
        } else if (ut === 251) {
            selectionGraphics.rect(tx - 16, ty - 14, 32, 28).fill({ color: 0x0f172a }).stroke({ width: 2, color: 0x475569 });
            const pAngle = Math.sin(nowMs * 0.004 + i) * 0.4;
            selectionGraphics.moveTo(tx - 12, ty + 6).lineTo(tx + Math.cos(pAngle) * 16, ty - 12 + Math.sin(pAngle) * 16).stroke({ width: 3, color: 0x38bdf8 });
        }
    }

    // 2. Fog-of-War Radar Blips (Sonar Echoes)
    for (const blip of ActiveRadarBlips.blips) {
        const pct = blip.life / blip.maxLife;
        const bRad = (1 - pct) * 45;
        const bColor = blip.faction === 1 ? 0xef4444 : 0xa855f7;
        selectionGraphics.poly([blip.x, blip.y - 5, blip.x + 5, blip.y, blip.x, blip.y + 5, blip.x - 5, blip.y]).fill({ color: bColor, alpha: pct });
        selectionGraphics.circle(blip.x, blip.y, bRad).stroke({ width: 2, color: bColor, alpha: pct * 0.85 });
    }

    // 3. Omni-Satellite Sensor Beams
    for (const scan of ActiveSatelliteScans.scans) {
        const sPct = ((nowMs * 0.002) % 1);
        selectionGraphics.circle(scan.x, scan.y, scan.radius).fill({ color: 0x38bdf8, alpha: 0.12 }).stroke({ width: 2.5, color: 0x38bdf8, alpha: 0.85 });
        selectionGraphics.circle(scan.x, scan.y, scan.radius * sPct).stroke({ width: 1.5, color: 0x0284c7, alpha: 1 - sPct });
        selectionGraphics.moveTo(scan.x - 25, scan.y).lineTo(scan.x + 25, scan.y);
        selectionGraphics.moveTo(scan.x, scan.y - 25).lineTo(scan.x, scan.y + 25);
        selectionGraphics.stroke({ width: 2, color: 0x38bdf8, alpha: 0.9 });
    }

    // 4. Raging Pitch Inferno Trap Plumes
    for (const inferno of ActivePitchInfernos.infernos) {
        const infPct = inferno.duration / inferno.maxDuration;
        const iRad = inferno.radius;
        selectionGraphics.circle(inferno.x, inferno.y, iRad).fill({ color: 0xf97316, alpha: 0.35 * infPct });
        selectionGraphics.circle(inferno.x, inferno.y, iRad * 0.7).fill({ color: 0xef4444, alpha: 0.55 * infPct });
        selectionGraphics.circle(inferno.x, inferno.y, iRad * 0.4).fill({ color: 0xfde047, alpha: 0.75 * infPct });
        for (let s = 0; s < 6; s++) {
            const smkAngle = (nowMs * 0.002 + s * 1.2) % (Math.PI * 2);
            const smkDist = (nowMs * 0.02 + s * 18) % iRad;
            selectionGraphics.circle(inferno.x + Math.cos(smkAngle) * smkDist, inferno.y + Math.sin(smkAngle) * smkDist - 12, 8 + (s % 4)).fill({ color: 0x1e293b, alpha: 0.45 * infPct });
        }
    }
}
