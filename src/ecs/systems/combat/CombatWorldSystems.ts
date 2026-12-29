import { simulationRandom } from '../../../core/DeterministicRandom';
import type { GameContext } from '../../Systems';
import {
    AvatarState,
    BuffTimer,
    BuffType,
    Combat,
    ComponentMask,
    DestructibleTerrainState,
    Faction,
    FortificationState,
    Garrison,
    GarrisonedIn,
    GroundItems,
    HeroProgression,
    HitFlashTimer,
    Masks,
    MAX_ENTITIES,
    NavalCombatState,
    ObeliskState,
    OutpostState,
    SiegeTowerState,
    StatusEffects,
    StealthState,
    Transform,
    UnderdarkPortalState,
    UnitLayer,
    UnitStance,
    UnitType,
    Velocity,
} from '../../Components';
import { acquireQueryBuffer, queryGridCircleInto, releaseQueryBuffer } from '../../EntityPool';
import { SPATIAL_FLAG_COMBAT, SPATIAL_FLAG_STRUCTURE } from '../../SpatialHashGrid';
import {
    PLAYER_OR_AI_FACTION_MASK,
    findProjectileImpactTarget,
    getEnemyFactionMask,
    queryCombatAlliesInRadius,
    queryCombatEnemiesInRadius,
    queryCombatUnitsInRadius,
} from '../passes/CombatSpatialQueries';
import type { CombatRuntime } from './CombatContextRuntime';

/** Ancient Obelisks (UnitType 116) capture channeling, miracle charge, and active miracle ticking. */
export function updateObeliskAndMiracle(ctx: GameContext, i: number): void {
    if (UnitType[i] !== 116 || Combat.hp[i] <= 0) return;

    const ox = Transform.x[i];
    const oy = Transform.y[i];
    let pUnits = 0;
    let aiUnits = 0;

    const qBuf = acquireQueryBuffer();
    try {
        const qCount = queryCombatUnitsInRadius(ctx.grid, ox, oy, 120, qBuf, PLAYER_OR_AI_FACTION_MASK);
        for (let qi = 0; qi < qCount; qi++) {
            const n = qBuf[qi];
            if ((Masks[n] & ComponentMask.Combat) !== 0 && Combat.hp[n] > 0 && UnitType[n] !== 116 && UnitType[n] !== 115) {
                if (Faction[n] === 0) pUnits++;
                else if (Faction[n] === 1) aiUnits++;
            }
        }
    } finally {
        releaseQueryBuffer();
    }

    const curCtrl = ObeliskState.controllingFaction[i];

    if (pUnits > 0 && aiUnits === 0) {
        if (curCtrl !== 0) {
            ObeliskState.channelingFaction[i] = 0;
            ObeliskState.channelProgress[i] += ctx.dt;
            if (simulationRandom() < 0.15) ctx.spawnParticle(ox, oy, 0x22c55e, 3, 0.6, (simulationRandom() - 0.5) * 30, -35);
            if (ObeliskState.channelProgress[i] >= 10.0) {
                ObeliskState.controllingFaction[i] = 0;
                Faction[i] = 0;
                ObeliskState.channelProgress[i] = 0;
                ctx.spawnDamageText(ox, oy - 35, '☀️ OBELISK ALIGNED TO PLAYER!', false, 0x22c55e);
                ctx.audio.playSpatial('heal', ox, oy, 0, 0);
            }
        }
    } else if (aiUnits > 0 && pUnits === 0) {
        if (curCtrl !== 1) {
            ObeliskState.channelingFaction[i] = 1;
            ObeliskState.channelProgress[i] += ctx.dt;
            if (simulationRandom() < 0.15) ctx.spawnParticle(ox, oy, 0xef4444, 3, 0.6, (simulationRandom() - 0.5) * 30, -35);
            if (ObeliskState.channelProgress[i] >= 10.0) {
                ObeliskState.controllingFaction[i] = 1;
                Faction[i] = 1;
                ObeliskState.channelProgress[i] = 0;
                ctx.spawnDamageText(ox, oy - 35, '⚠️ OBELISK ALIGNED TO ENEMY!', false, 0xef4444);
                ctx.audio.playSpatial('alert', ox, oy, 0, 0);
            }
        }
    } else if (pUnits > 0 && aiUnits > 0) {
        ObeliskState.channelingFaction[i] = 255; // Contested
    } else {
        ObeliskState.channelingFaction[i] = 2;
        ObeliskState.channelProgress[i] = Math.max(0, ObeliskState.channelProgress[i] - ctx.dt * 0.5);
    }

    // Charge Timer (90s to fill)
    if (curCtrl !== 2) {
        if (ObeliskState.chargeTimer[i] < 90.0) {
            ObeliskState.chargeTimer[i] += ctx.dt;
            if (ObeliskState.chargeTimer[i] >= 90.0) {
                ObeliskState.chargeTimer[i] = 90.0;
                ObeliskState.isReady[i] = 1;
                ctx.spawnDamageText(ox, oy - 30, '✨ DIVINE MIRACLE READY!', false, 0xfbbf24);
            }
        }
    }

    // Active Miracle Ticking
    if (ObeliskState.activeMiracleTimer[i] > 0) {
        ObeliskState.activeMiracleTimer[i] -= ctx.dt;
        const oType = ObeliskState.obeliskType[i];
        const tx = ObeliskState.miracleTargetX[i];
        const ty = ObeliskState.miracleTargetY[i];
        const fac = ObeliskState.controllingFaction[i];

        if (oType === 1) { // Solar Meteor Shower
            if (simulationRandom() < 0.3) {
                const mx = tx + (simulationRandom() - 0.5) * 220;
                const my = ty + (simulationRandom() - 0.5) * 220;
                ctx.spawnParticle(mx, my, 0xf59e0b, 8, 0.8, (simulationRandom() - 0.5) * 60, -80);
                const qBuf2 = acquireQueryBuffer();
                try {
                    const qCount = queryCombatEnemiesInRadius(ctx.grid, mx, my, 80, fac, qBuf2);
                    for (let qi = 0; qi < qCount; qi++) {
                        const e = qBuf2[qi];
                        if (Faction[e] !== fac && (Masks[e] & ComponentMask.Combat) !== 0 && Combat.hp[e] > 0) {
                            Combat.hp[e] -= 65 * ctx.dt * 3;
                            HitFlashTimer[e] = 0.1;
                            StatusEffects.burnTimer[e] = 3.0;
                        }
                    }
                } finally {
                    releaseQueryBuffer();
                }
            }
        } else if (oType === 2) { // Total Eclipse
            ctx.darkness = 0.65;
        } else if (oType === 3) { // Thunder Tempest
            if (simulationRandom() < 0.25) {
                const qBuf2 = acquireQueryBuffer();
                try {
                    const qCount = queryCombatEnemiesInRadius(ctx.grid, tx, ty, 250, fac, qBuf2);
                    for (let qi = 0; qi < qCount; qi++) {
                        const e = qBuf2[qi];
                        if (Faction[e] !== fac && (Masks[e] & ComponentMask.Combat) !== 0 && Combat.hp[e] > 0) {
                            Combat.hp[e] -= 40 * ctx.dt * 2;
                            HitFlashTimer[e] = 0.1;
                            StatusEffects.silenceTimer[e] = 1.0;
                            if (simulationRandom() < 0.1) ctx.spawnParticle(Transform.x[e], Transform.y[e], 0x06b6d4, 4, 0.3, 0, -20);
                        }
                    }
                } finally {
                    releaseQueryBuffer();
                }
            }
        }
    }
}

/** Tactical Stealth, Tall Brush Concealment, Nocturnal Camouflage & True Sight Detection. */
export function updateStealthAndDetection(ctx: GameContext, i: number, hasCombat: boolean): void {
    if (!hasCombat || Combat.hp[i] <= 0 || UnitType[i] === 115) return;

    const inBrush = ctx.isInBrush ? ctx.isInBrush(Transform.x[i], Transform.y[i]) : false;
    const isNightElf = (Faction[i] === 0 && ctx.playerFaction === 'NightElves') || (Faction[i] === 1 && (ctx as any).aiFaction === 'NightElves');
    const isNightStealthUnit = isNightElf || UnitType[i] === 114;
    const isNocturnalCamouflage = isNightStealthUnit && ctx.darkness >= 0.35 && Velocity.x[i] === 0 && Velocity.y[i] === 0;

    if (inBrush || isNocturnalCamouflage) {
        StealthState.stealthFadeTimer[i] += ctx.dt;
        if (StealthState.stealthFadeTimer[i] >= 1.0) {
            StealthState.isStealthed[i] = 1;
            StealthState.isAmbushReady[i] = 1;
        }
    } else {
        StealthState.stealthFadeTimer[i] = Math.max(0, StealthState.stealthFadeTimer[i] - ctx.dt * 2);
        if (StealthState.stealthFadeTimer[i] === 0) {
            StealthState.isStealthed[i] = 0;
            StealthState.isAmbushReady[i] = 0;
        }
    }

    let detected = false;
    if (StealthState.isStealthed[i] === 1) {
        const hx = Transform.x[i];
        const hy = Transform.y[i];
        const myFac = Faction[i];
        const qBuf = acquireQueryBuffer();
        try {
            const qCount = queryCombatEnemiesInRadius(ctx.grid, hx, hy, 250, myFac, qBuf);
            for (let qi = 0; qi < qCount; qi++) {
                const n = qBuf[qi];
                if (Faction[n] !== myFac && (Masks[n] & ComponentMask.Combat) !== 0 && Combat.hp[n] > 0) {
                    const nType = UnitType[n];
                    const dSq = (Transform.x[n] - hx) ** 2 + (Transform.y[n] - hy) ** 2;
                    const isTrueSight = nType === 115 || nType === 4 || nType === 30 || nType === 113 || nType === 105;
                    if (isTrueSight && dSq <= 250 * 250) {
                        detected = true;
                        break;
                    }
                    if (dSq <= 35 * 35) {
                        detected = true;
                        break;
                    }
                }
            }
        } finally {
            releaseQueryBuffer();
        }
    }
    StealthState.isDetected[i] = detected ? 1 : 0;
}

/** Hero Ascendancy Passives & Auras (Paladin Crusader, Stormseer Earthwarden, Solar Warden). */
export function updateHeroAscendancyPassives(ctx: GameContext, i: number): void {
    if ((Masks[i] & ComponentMask.Hero) === 0 || Combat.hp[i] <= 0) return;

    const asc = HeroProgression.ascendancyPath[i];
    const uType = UnitType[i];
    const hx = Transform.x[i];
    const hy = Transform.y[i];
    const myFac = Faction[i];

    // 1. Paladin Crusader (21, Path 1): Holy Radiance Aura
    if (uType === 21 && asc === 1) {
        const qBuf = acquireQueryBuffer();
        try {
            const qCount = queryCombatUnitsInRadius(ctx.grid, hx, hy, 160, qBuf);
            for (let qi = 0; qi < qCount; qi++) {
                const n = qBuf[qi];
                if ((Masks[n] & ComponentMask.Combat) !== 0 && Combat.hp[n] > 0) {
                    if (Faction[n] === myFac) {
                        Combat.hp[n] = Math.min(Combat.maxHp[n], Combat.hp[n] + 15 * ctx.dt);
                        if (simulationRandom() < 0.05) ctx.spawnParticle(Transform.x[n], Transform.y[n], 0xfbbf24, 2, 0.4, 0, -15);
                    } else {
                        Combat.hp[n] -= 20 * ctx.dt;
                        HitFlashTimer[n] = 0.05;
                    }
                }
            }
        } finally {
            releaseQueryBuffer();
        }
    }

    // 2. Stormseer Earthwarden (34, Path 2): Stoneform Earth Ward
    if (uType === 34 && asc === 2) {
        if (Combat.hp[i] < Combat.maxHp[i] * 0.4) {
            Combat.hp[i] = Math.min(Combat.maxHp[i], Combat.hp[i] + 25 * ctx.dt);
            if (simulationRandom() < 0.08) ctx.spawnParticle(hx, hy, 0x22c55e, 3, 0.4, 0, -15);
        }
    }

    // 3. Forest Avatar Solar Warden (40, Path 1): Sunfire Radiance
    if (uType === 40 && asc === 1) {
        const qBuf = acquireQueryBuffer();
        try {
            const qCount = queryCombatAlliesInRadius(ctx.grid, hx, hy, 180, myFac, qBuf);
            for (let qi = 0; qi < qCount; qi++) {
                const n = qBuf[qi];
                if (Faction[n] === myFac && (Masks[n] & ComponentMask.Combat) !== 0 && Combat.hp[n] > 0) {
                    Combat.hp[n] = Math.min(Combat.maxHp[n], Combat.hp[n] + 20 * ctx.dt);
                }
            }
        } finally {
            releaseQueryBuffer();
        }
    }
}

/** Underdark Cave Entrance & Tunnel Shaft Portal Transit (UnitType 118/119). */
export function updateUnderdarkPortalTransit(ctx: GameContext, i: number): void {
    if ((UnitType[i] !== 118 && UnitType[i] !== 119) || Combat.hp[i] <= 0) return;

    if (UnderdarkPortalState.transitCooldown[i] > 0) UnderdarkPortalState.transitCooldown[i] -= ctx.dt;

    const px = Transform.x[i];
    const py = Transform.y[i];
    const pLayer = UnitLayer[i];
    const tx = UnderdarkPortalState.targetX[i];
    const ty = UnderdarkPortalState.targetY[i];
    const tLayer = UnderdarkPortalState.targetLayer[i];

    const qBuf = acquireQueryBuffer();
    try {
        const qCount = queryGridCircleInto(ctx.grid, px, py, 24, qBuf);
        for (let qi = 0; qi < qCount; qi++) {
            const u = qBuf[qi];
            if (u !== i && (Masks[u] & ComponentMask.Transform) !== 0 && UnitLayer[u] === pLayer && UnitType[u] !== 118 && UnitType[u] !== 119 && UnitType[u] !== 120 && Combat.hp[u] > 0) {
                Transform.prevX[u] = tx;
                Transform.prevY[u] = ty;
                Transform.x[u] = tx + (simulationRandom() - 0.5) * 20;
                Transform.y[u] = ty + (simulationRandom() - 0.5) * 20;
                UnitLayer[u] = tLayer;

                const warpCol = tLayer === 1 ? 0xa855f7 : 0x38bdf8;
                if (ctx.effectManager) {
                    ctx.effectManager.addBeam(tx, ty - 200, tx, ty, warpCol, 0xffffff, 0.6, 20);
                    ctx.effectManager.addShockwave(tx, ty, 50, warpCol, 0.4, 3, 0.2);
                }
                if (Faction[u] === 0) {
                    ctx.spawnDamageText(tx, ty - 20, tLayer === 1 ? 'Entered Underdark Caverns' : 'Emerged onto Surface', false, warpCol);
                }
                ctx.audio.playSpatial('heal', tx, ty, 0, 0);
            }
        }
    } finally {
        releaseQueryBuffer();
    }
}

/**
 * Divine Avatar Manifestations & Mythic Auras (UnitType 124..127).
 * Returns true if the avatar's duration expired and it was destroyed (caller should `continue`).
 */
export function updateDivineAvatarManifestation(ctx: GameContext, i: number): boolean {
    if (UnitType[i] < 124 || UnitType[i] > 127 || Combat.hp[i] <= 0) return false;

    AvatarState.durationRemaining[i] -= ctx.dt;
    if (AvatarState.durationRemaining[i] <= 0) {
        if (ctx.effectManager) {
            ctx.effectManager.addBeam(Transform.x[i], Transform.y[i] - 300, Transform.x[i], Transform.y[i], 0xfef08a, 0xffffff, 1.5, 40);
            ctx.effectManager.addShockwave(Transform.x[i], Transform.y[i], 100, 0xfef08a, 0.5, 4, 0.3);
        }
        ctx.spawnDamageText(Transform.x[i], Transform.y[i] - 30, '✨ AVATAR ASCENDED TO CELESTIAL REALM', false, 0xfef08a);
        ctx.destroyEntity(i);
        return true;
    }

    AvatarState.auraTimer[i] -= ctx.dt;
    if (AvatarState.auraTimer[i] <= 0) {
        AvatarState.auraTimer[i] = 1.0;
        const ax = Transform.x[i];
        const ay = Transform.y[i];
        const afac = Faction[i];
        const qBuf = acquireQueryBuffer();
        try {
            const qCount = queryCombatUnitsInRadius(ctx.grid, ax, ay, 220, qBuf);
            for (let qi = 0; qi < qCount; qi++) {
                const n = qBuf[qi];
                if ((Masks[n] & ComponentMask.Combat) !== 0 && Combat.hp[n] > 0 && n !== i) {
                    if (Faction[n] === afac) {
                        if (UnitType[i] === 124) {
                            const beforeHp = Combat.hp[n];
                            Combat.hp[n] = Math.min(Combat.maxHp[n], beforeHp + 25);
                            const healed = Combat.hp[n] - beforeHp;
                            if (healed > 0) ctx.onUnitHeal?.(i, UnitType[i], afac, healed);
                            if (simulationRandom() < 0.2) ctx.spawnParticle(Transform.x[n], Transform.y[n], 0xfef08a, 2, 0.4, 0, -15);
                        } else if (UnitType[i] === 125) {
                            BuffType[n] = 3;
                            BuffTimer[n] = 2.0;
                        } else if (UnitType[i] === 127) {
                            BuffType[n] = 2;
                            BuffTimer[n] = 2.0;
                        }
                    } else if (Faction[n] !== afac) {
                        if (UnitType[i] === 126) {
                            StatusEffects.slowTimer[n] = 2.0;
                        }
                    }
                }
            }
        } finally {
            releaseQueryBuffer();
        }
    }
    return false;
}

/** Siege Tower Assault Ramp Docking (128) & Smart Interactive Gate System (32). */
export function updateSiegeTowerAndSmartGate(ctx: GameContext, i: number): void {
    if (UnitType[i] === 128 && Combat.hp[i] > 0 && SiegeTowerState.isDocked[i] === 0) {
        const sx = Transform.x[i];
        const sy = Transform.y[i];
        const sFac = Faction[i];
        const qBuf = acquireQueryBuffer();
        try {
            const qCount = queryGridCircleInto(ctx.grid, sx, sy, 55, qBuf, SPATIAL_FLAG_COMBAT | SPATIAL_FLAG_STRUCTURE, getEnemyFactionMask(sFac));
            for (let qi = 0; qi < qCount; qi++) {
                const w = qBuf[qi];
                if (UnitType[w] === 11 && Faction[w] !== sFac && Combat.hp[w] > 0) {
                    SiegeTowerState.isDocked[i] = 1;
                    SiegeTowerState.dockedWallId[i] = w;
                    const wx = Transform.x[w];
                    const wy = Transform.y[w];
                    const passengers = SiegeTowerState.passengers[i];
                    for (const p of passengers) {
                        if (Masks[p] !== 0) {
                            Transform.x[p] = wx + (simulationRandom() - 0.5) * 15;
                            Transform.y[p] = wy + (simulationRandom() - 0.5) * 15;
                            GarrisonedIn[p] = -1;
                            BuffType[p] = 1;
                            BuffTimer[p] = 60.0;
                            ctx.spawnDamageText(Transform.x[p], Transform.y[p] - 15, '🏰 STORMED RAMPARTS (+50% Rng & Cov)', false, 0x38bdf8);
                        }
                    }
                    passengers.length = 0;
                    if (ctx.effectManager) ctx.effectManager.addShockwave(wx, wy, 50, 0x78716c, 0.4, 4, 0.2);
                    if (ctx.cameraShake) ctx.cameraShake(8);
                    ctx.audio.playSpatial('build', wx, wy, 0, 0);
                    ctx.spawnDamageText(wx, wy - 30, '🪜 ASSAULT RAMP DOCKED ONTO WALL!', false, 0xfbbf24);
                    break;
                }
            }
        } finally {
            releaseQueryBuffer();
        }
    }

    if (UnitType[i] === 32 && Combat.hp[i] > 0 && FortificationState.gateState[i] === 0) {
        const gx = Transform.x[i];
        const gy = Transform.y[i];
        const gFac = Faction[i];
        let allyNearby = false;

        const qBuf = acquireQueryBuffer();
        try {
            const qCount = queryCombatAlliesInRadius(ctx.grid, gx, gy, 45, gFac, qBuf);
            for (let qi = 0; qi < qCount; qi++) {
                const n = qBuf[qi];
                if (n !== i && (Masks[n] & ComponentMask.Combat) !== 0 && Faction[n] === gFac && Combat.hp[n] > 0 && UnitType[n] !== 32 && UnitType[n] !== 11) {
                    allyNearby = true;
                    break;
                }
            }
        } finally {
            releaseQueryBuffer();
        }

        const col = Math.floor(gx / 20);
        const row = Math.floor(gy / 20);
        if (allyNearby && UnitStance[i] === 0) {
            UnitStance[i] = 1;
            if (ctx.toggleObstacle) ctx.toggleObstacle(col, row, false);
        } else if (!allyNearby && UnitStance[i] === 1) {
            UnitStance[i] = 0;
            if (ctx.toggleObstacle) ctx.toggleObstacle(col, row, true);
        }
    }
}

/**
 * Naval Warfare (Sea Mines, Grapple Boarding, Amphibious Beach Landing) & Capturable Outposts (UnitType 106).
 * Returns true if the entity (a Sea Mine) detonated and was destroyed (caller should `continue`).
 */
export function updateNavalAndOutpostSystems(ctx: GameContext, rt: CombatRuntime, i: number): boolean {
    if (NavalCombatState.shoreBombardCooldown[i] > 0) NavalCombatState.shoreBombardCooldown[i] -= ctx.dt;
    if (NavalCombatState.mineCooldown[i] > 0) NavalCombatState.mineCooldown[i] -= ctx.dt;
    if (NavalCombatState.sonarTimer[i] > 0) {
        NavalCombatState.sonarTimer[i] -= ctx.dt;
        if (NavalCombatState.sonarTimer[i] <= 0) NavalCombatState.sonarActive[i] = 0;
    }

    // 1. Sea Mine Proximity Trigger (UnitType 98)
    if (UnitType[i] === 98 && Combat.hp[i] > 0) {
        const mx = Transform.x[i];
        const my = Transform.y[i];
        const mFac = Faction[i];
        const shouldDetonate = findProjectileImpactTarget(ctx.grid, i, mx, my, mFac, 28) !== -1;
        if (shouldDetonate) {
            const qBuf = acquireQueryBuffer();
            try {
                const qCount = queryCombatEnemiesInRadius(ctx.grid, mx, my, 65, mFac, qBuf);
                for (let p = 0; p < qCount; p++) {
                    const n = qBuf[p];
                    if (Faction[n] !== mFac && (Masks[n] & ComponentMask.Combat) !== 0) {
                        const ndx = Transform.x[n] - mx;
                        const ndy = Transform.y[n] - my;
                        const dist = Math.sqrt(ndx * ndx + ndy * ndy);
                        if (dist <= 65) {
                            const dmg = Math.round(300 * (1 - dist / 65));
                            Combat.hp[n] -= dmg;
                            HitFlashTimer[n] = 0.2;
                            ctx.spawnDamageText(Transform.x[n], Transform.y[n], `Mine! -${dmg}`, Faction[n] === 0, 0xef4444);
                            if (Combat.hp[n] <= 0) rt.handleEntityDeath(n, mFac);
                        }
                    }
                }
            } finally {
                releaseQueryBuffer();
            }
            rt.spawnExplosion(mx, my, 0x38bdf8, 30, 6);
            rt.spawnExplosion(mx, my, 0xffffff, 20, 4);
            if (ctx.audio) ctx.audio.playSpatial('hit', mx, my, 0, 0);
            if (ctx.cameraShake) ctx.cameraShake(14);
            ctx.destroyEntity(i);
            return true;
        }
    }

    // 2. Grapple Boarding Deck Combat & Capture
    const gTarget = NavalCombatState.grappleTarget[i];
    if (gTarget !== -1 && gTarget < MAX_ENTITIES && Masks[gTarget] !== 0 && Combat.hp[gTarget] > 0) {
        NavalCombatState.grappleTimer[i] -= ctx.dt;
        if (NavalCombatState.grappleTimer[i] <= 0) {
            NavalCombatState.grappleTarget[i] = -1;
        } else {
            Transform.x[gTarget] = Transform.x[i] + (Transform.x[gTarget] > Transform.x[i] ? 35 : -35);
            Transform.y[gTarget] = Transform.y[i] + (Transform.y[gTarget] > Transform.y[i] ? 15 : -15);

            if (simulationRandom() < 0.25) {
                Combat.hp[gTarget] -= 12;
                HitFlashTimer[gTarget] = 0.1;
                ctx.spawnParticle(Transform.x[gTarget], Transform.y[gTarget], 0xef4444, 3, 0.4, (simulationRandom() - 0.5) * 40, -20);

                if (Combat.hp[gTarget] <= 0) {
                    Faction[gTarget] = Faction[i];
                    Combat.hp[gTarget] = Math.round(Combat.maxHp[gTarget] * 0.45);
                    NavalCombatState.grappleTarget[i] = -1;
                    NavalCombatState.grappleTarget[gTarget] = -1;
                    ctx.spawnDamageText(Transform.x[gTarget], Transform.y[gTarget], 'VESSEL CAPTURED!', false, 0x22c55e);
                    if (ctx.audio) ctx.audio.playSpatial('build', Transform.x[gTarget], Transform.y[gTarget], 0, 0);
                }
            }
        }
    }

    // 3. Amphibious Beach Landing Touchdown
    if (NavalCombatState.landingPending[i] === 1) {
        const lx = NavalCombatState.landingTargetX[i];
        const ly = NavalCombatState.landingTargetY[i];
        const curX = Transform.x[i];
        const curY = Transform.y[i];
        const distToBeach = Math.sqrt((curX - lx) ** 2 + (curY - ly) ** 2);

        if (distToBeach <= 35) {
            NavalCombatState.landingPending[i] = 0;
            const passengers = Garrison.get(i) || [];
            if (passengers.length > 0) {
                for (let pIdx = 0; pIdx < passengers.length; pIdx++) {
                    const p = passengers[pIdx];
                    if (Masks[p] !== 0) {
                        GarrisonedIn[p] = -1;
                        const angle = (pIdx / passengers.length) * Math.PI * 2;
                        Transform.x[p] = curX + Math.cos(angle) * 35;
                        Transform.y[p] = curY + Math.sin(angle) * 35;
                        Transform.prevX[p] = Transform.x[p];
                        Transform.prevY[p] = Transform.y[p];

                        StatusEffects.speedTimer[p] = 6.0;
                        BuffType[p] = 1;
                        BuffTimer[p] = 6.0;
                        ctx.spawnDamageText(Transform.x[p], Transform.y[p], 'Beachhead Momentum!', false, 0x38bdf8);
                    }
                }
                Garrison.delete(i);
                if (ctx.audio) ctx.audio.playSpatial('deposit', curX, curY, 0, 0);
            }
        }
    }

    // 4. Capturable Outposts (UnitType 106)
    if (UnitType[i] === 106 && Combat.hp[i] > 0) {
        const ox = Transform.x[i];
        const oy = Transform.y[i];
        let playerCount = 0;
        let aiCount = 0;

        const qBuf = acquireQueryBuffer();
        try {
            const qCount = queryCombatUnitsInRadius(ctx.grid, ox, oy, 90, qBuf, PLAYER_OR_AI_FACTION_MASK);
            for (let qi = 0; qi < qCount; qi++) {
                const n = qBuf[qi];
                if (n !== i && (Masks[n] & ComponentMask.Combat) !== 0 && Combat.hp[n] > 0 && UnitType[n] !== 3 && UnitType[n] !== 14) {
                    if (Faction[n] === 0) playerCount++;
                    else if (Faction[n] === 1) aiCount++;
                }
            }
        } finally {
            releaseQueryBuffer();
        }

        if (playerCount > 0 && aiCount === 0) {
            if (OutpostState.controllingFaction[i] !== 0) {
                OutpostState.capturingFaction[i] = 0;
                OutpostState.captureProgress[i] += ctx.dt;
                if (OutpostState.captureProgress[i] >= 8.0) {
                    OutpostState.controllingFaction[i] = 0;
                    Faction[i] = 0;
                    OutpostState.captureProgress[i] = 0;
                    OutpostState.capturingFaction[i] = -1;
                    ctx.spawnDamageText(ox, oy - 25, 'OUTPOST CAPTURED (+3g,+2s/s)', false, 0x22c55e);
                    if (ctx.audio) ctx.audio.playSpatial('build', ox, oy, 0, 0);
                }
            }
        } else if (aiCount > 0 && playerCount === 0) {
            if (OutpostState.controllingFaction[i] !== 1) {
                OutpostState.capturingFaction[i] = 1;
                OutpostState.captureProgress[i] += ctx.dt;
                if (OutpostState.captureProgress[i] >= 8.0) {
                    OutpostState.controllingFaction[i] = 1;
                    Faction[i] = 1;
                    OutpostState.captureProgress[i] = 0;
                    OutpostState.capturingFaction[i] = -1;
                    ctx.spawnDamageText(ox, oy - 25, 'ENEMY CAPTURED OUTPOST!', false, 0xef4444);
                    if (ctx.audio) ctx.audio.playSpatial('hit', ox, oy, 0, 0);
                }
            }
        } else if (playerCount === 0 && aiCount === 0) {
            if (OutpostState.captureProgress[i] > 0) {
                OutpostState.captureProgress[i] = Math.max(0, OutpostState.captureProgress[i] - ctx.dt * 0.5);
            }
        }

        const ctrl = OutpostState.controllingFaction[i];
        if (ctrl === 0 || ctrl === 1) {
            OutpostState.incomeTimer[i] -= ctx.dt;
            if (OutpostState.incomeTimer[i] <= 0) {
                OutpostState.incomeTimer[i] = 1.0;
                if (ctrl === 0) {
                    ctx.addResource(3, 0);
                    ctx.addResource(2, 2);
                    ctx.spawnParticle(ox, oy - 15, 0xfbbf24, 2, 0.4, 0, -15);
                } else if (ctrl === 1) {
                    ctx.addResourceAI(3, 0);
                    ctx.addResourceAI(2, 2);
                }
            }
        }
    }

    return false;
}

/**
 * Handles fatal HP <= 0 state for non-projectile combat entities:
 * Mythic relic drops, Phoenix Ash Rebirth, destructible cliffs/bridges, favor bounty, and cleanup.
 * Always signals caller to `continue` when returning true.
 */
export function processNonProjectileDeath(
    ctx: GameContext,
    rt: CombatRuntime,
    i: number,
    phoenixCoreMask: number,
): boolean {
    const uT = UnitType[i];
    const uX = Transform.x[i];
    const uY = Transform.y[i];
    const fac = Faction[i];

    // Mythic World Boss Relic Drops
    if (uT === 92) {
        GroundItems.push({ id: Math.floor(simulationRandom() * 1000000), itemId: 'relic_titan_heart', x: uX, y: uY, life: 300, maxLife: 300, bounceOffset: 0 });
        ctx.spawnDamageText(uX, uY - 35, "❤️ TITAN'S HEART DROPPED!", false, 0xef4444);
        if (ctx.effectManager) ctx.effectManager.addBeam(uX, uY - 300, uX, uY, 0xef4444, 0xffffff, 2.0, 45);
        ctx.audio.playSpatial('alert', uX, uY, 0, 0);
    } else if (uT === 93) {
        GroundItems.push({ id: Math.floor(simulationRandom() * 1000000), itemId: 'relic_broodmother_eye', x: uX, y: uY, life: 300, maxLife: 300, bounceOffset: 0 });
        ctx.spawnDamageText(uX, uY - 35, "👁️ BROODMOTHER'S EYE DROPPED!", false, 0xf97316);
        if (ctx.effectManager) ctx.effectManager.addBeam(uX, uY - 300, uX, uY, 0xf97316, 0xffffff, 2.0, 45);
        ctx.audio.playSpatial('alert', uX, uY, 0, 0);
    } else if (uT === 94) {
        GroundItems.push({ id: Math.floor(simulationRandom() * 1000000), itemId: 'relic_leviathan_trident', x: uX, y: uY, life: 300, maxLife: 300, bounceOffset: 0 });
        ctx.spawnDamageText(uX, uY - 35, "🔱 LEVIATHAN'S TRIDENT DROPPED!", false, 0x06b6d4);
        if (ctx.effectManager) ctx.effectManager.addBeam(uX, uY - 300, uX, uY, 0x06b6d4, 0xffffff, 2.0, 45);
        ctx.audio.playSpatial('alert', uX, uY, 0, 0);
    } else if (uT === 89) {
        GroundItems.push({ id: Math.floor(simulationRandom() * 1000000), itemId: 'relic_phoenix_core', x: uX, y: uY, life: 300, maxLife: 300, bounceOffset: 0 });
        ctx.spawnDamageText(uX, uY - 35, "🔥 PHOENIX ASH CORE DROPPED!", false, 0xf59e0b);
        if (ctx.effectManager) ctx.effectManager.addBeam(uX, uY - 300, uX, uY, 0xf59e0b, 0xffffff, 2.0, 45);
        ctx.audio.playSpatial('alert', uX, uY, 0, 0);
    }

    // Phoenix Ash Rebirth (25% chance for non-hero combat units to rise from ashes)
    const hasPhoenixCore = (phoenixCoreMask & (1 << fac)) !== 0;
    if (hasPhoenixCore && (Masks[i] & ComponentMask.Hero) === 0 && uT !== 117 && uT !== 116 && simulationRandom() < 0.25) {
        Combat.hp[i] = Math.round(Combat.maxHp[i] * 0.5);
        ctx.spawnDamageText(uX, uY - 25, '🔥 PHOENIX ASH REBIRTH!', false, 0xf59e0b);
        if (ctx.effectManager) {
            ctx.effectManager.addBeam(uX, uY - 200, uX, uY, 0xf59e0b, 0xffffff, 0.8, 30);
            ctx.effectManager.addShockwave(uX, uY, 80, 0xf59e0b, 0.5, 4, 0.2);
        }
        ctx.audio.playSpatial('heal', uX, uY, 0, 0);
        return true;
    }

    if (UnitType[i] === 108) {
        if (Faction[i] === 0 && ctx.onAttackAlert) {
            ctx.onAttackAlert(Transform.x[i], Transform.y[i]);
        }
    }

    // Destructible Cliff Crag Demolition (130)
    if (uT === 130) {
        const cx = Transform.x[i];
        const cy = Transform.y[i];
        const qBuf = acquireQueryBuffer();
        try {
            const qCount = queryCombatUnitsInRadius(ctx.grid, cx, cy, 80, qBuf);
            for (let qi = 0; qi < qCount; qi++) {
                const v = qBuf[qi];
                if (v !== i && (Masks[v] & ComponentMask.Combat) !== 0 && Combat.hp[v] > 0) {
                    Combat.hp[v] -= 300;
                    HitFlashTimer[v] = 0.2;
                    StatusEffects.stunTimer[v] = 1.5;
                    ctx.spawnDamageText(Transform.x[v], Transform.y[v] - 15, '🪨 CRUSHING ROCKFALL (-300 HP)', false, 0xef4444);
                }
            }
        } finally {
            releaseQueryBuffer();
        }
        const col = Math.floor(cx / 20);
        const row = Math.floor(cy / 20);
        if (ctx.toggleObstacle) ctx.toggleObstacle(col, row, false);
        if (ctx.effectManager) ctx.effectManager.addShockwave(cx, cy, 100, 0x78716c, 0.6, 5, 0.3);
        if (ctx.cameraShake) ctx.cameraShake(15);
        ctx.audio.playSpatial('hit', cx, cy, 0, 0);
        ctx.spawnDamageText(cx, cy - 30, '💥 CLIFF SHATTERED! CHOKE OPENED', false, 0xfbbf24);
    }

    // Destructible River Bridge Collapse (129)
    if (uT === 129) {
        const bx = Transform.x[i];
        const by = Transform.y[i];
        const qBuf = acquireQueryBuffer();
        try {
            const qCount = queryCombatUnitsInRadius(ctx.grid, bx, by, 50, qBuf);
            for (let qi = 0; qi < qCount; qi++) {
                const v = qBuf[qi];
                if (v !== i && (Masks[v] & ComponentMask.Combat) !== 0 && Combat.hp[v] > 0) {
                    StatusEffects.slowTimer[v] = 4.0;
                    Combat.hp[v] -= 120;
                    ctx.spawnDamageText(Transform.x[v], Transform.y[v] - 15, '🌊 PLUNGED INTO WATER (-120 HP, Slowed)', false, 0x38bdf8);
                }
            }
        } finally {
            releaseQueryBuffer();
        }
        DestructibleTerrainState.isCollapsed[i] = 1;
        if (ctx.effectManager) ctx.effectManager.addShockwave(bx, by, 80, 0x38bdf8, 0.6, 5, 0.3);
        if (ctx.cameraShake) ctx.cameraShake(12);
        ctx.audio.playSpatial('hit', bx, by, 0, 0);
        ctx.spawnDamageText(bx, by - 30, '💥 RIVER BRIDGE COLLAPSED!', false, 0xef4444);
        Combat.hp[i] = 0;
        return true;
    }

    // Combat Glory Favor Bounty
    const killerFaction = fac === 0 ? 1 : 0;
    let favorGain = 5;
    if ((Masks[i] & ComponentMask.Hero) !== 0) favorGain = 40;
    else if (Combat.maxHp[i] >= 800 || uT >= 90) favorGain = 20;

    if (killerFaction === 0 && ctx.addFavor) ctx.addFavor(favorGain);
    else if (killerFaction === 1 && ctx.addFavorAI) ctx.addFavorAI(favorGain);

    rt.tryResurrect(i);
    ctx.destroyEntity(i);
    return true;
}
