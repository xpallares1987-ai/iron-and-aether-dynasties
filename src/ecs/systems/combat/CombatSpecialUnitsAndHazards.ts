import { simulationRandom } from '../../../core/DeterministicRandom';
import type { GameContext } from '../../Systems';
import {
    ActiveFlakClouds,
    ActiveSatchelCharges,
    ActiveSeismicFissures,
    AerialState,
    Combat,
    ComponentMask,
    EarthShakerState,
    EspionageState,
    Faction,
    Flying,
    GlobalEspionageTech,
    HeroProgression,
    HitFlashTimer,
    Masks,
    PoisonedBuildings,
    Render,
    StatusEffects,
    StealthState,
    Transform,
    TransitTubeGarrison,
    TunnelBorerState,
    UnitType,
} from '../../Components';
import { isSiegeStructTargetType } from '../../structureTypes';
import { acquireQueryBuffer, queryGridCircleInto, releaseQueryBuffer } from '../../EntityPool';
import { SPATIAL_FLAG_COMBAT, SPATIAL_FLAG_FLYING, SPATIAL_FLAG_STRUCTURE } from '../../SpatialHashGrid';
import {
    getEnemyFactionMask,
    queryCombatAlliesInRadius,
    queryCombatEnemiesInRadius,
} from '../passes/CombatSpatialQueries';
import type { CombatRuntime } from './CombatContextRuntime';

/** Hero Talent Progression Auras & Cleansing Barrier Systems. */
export function updateHeroTalentAurasAndBarriers(ctx: GameContext, rt: CombatRuntime, i: number): void {
    const hBitmask = HeroProgression.talentBitmask[i];
    if (hBitmask === 0 && HeroProgression.activeSetBonus[i] === 0) return;

    // Bit 6: Cleansing Barrier / Earthen Shield (generates 350 HP barrier every 15s)
    if ((hBitmask & (1 << 6)) !== 0) {
        if (HeroProgression.barrierTimer[i] > 0) {
            HeroProgression.barrierTimer[i] -= ctx.dt;
        } else if (HeroProgression.barrierHp[i] < 350) {
            HeroProgression.barrierHp[i] = 350;
            HeroProgression.barrierTimer[i] = 15.0;
            ctx.spawnDamageText(Transform.x[i], Transform.y[i] - 25, '🛡️ Cleansing Barrier (350 HP)', false, 0x38bdf8);
            for (let p = 0; p < 8; p++) ctx.spawnParticle(Transform.x[i], Transform.y[i], 0x38bdf8, 2, 0.4, (simulationRandom() - 0.5) * 40, -20);
        }
    }

    // Periodic Aura Tick (every 1 second)
    HeroProgression.talentAuraTimer[i] -= ctx.dt;
    if (HeroProgression.talentAuraTimer[i] > 0) return;

    HeroProgression.talentAuraTimer[i] = 1.0;
    const hx = Transform.x[i];
    const hy = Transform.y[i];

    // Bit 5: Aegis Protector Aura
    if ((hBitmask & (1 << 5)) !== 0) {
        const qBuf = acquireQueryBuffer();
        try {
            const qCount = queryCombatAlliesInRadius(ctx.grid, hx, hy, 180, Faction[i], qBuf);
            for (let qi = 0; qi < qCount; qi++) {
                const a = qBuf[qi];
                if (Faction[a] === Faction[i] && (Masks[a] & ComponentMask.Combat) !== 0) {
                    StatusEffects.speedTimer[a] = Math.max(StatusEffects.speedTimer[a], 1.2);
                    if (simulationRandom() < 0.1) ctx.spawnParticle(Transform.x[a], Transform.y[a], 0x38bdf8, 1, 0.3, 0, -10);
                }
            }
        } finally {
            releaseQueryBuffer();
        }
    }

    // Bit 11: Demigod Transcendence / Elemental Ascendant / Soul Reaper Aura (30 DPS in 180px)
    if ((hBitmask & (1 << 11)) !== 0) {
        const qBuf = acquireQueryBuffer();
        try {
            const qCount = queryCombatEnemiesInRadius(ctx.grid, hx, hy, 180, Faction[i], qBuf);
            for (let qi = 0; qi < qCount; qi++) {
                const f = qBuf[qi];
                if (Faction[f] !== Faction[i] && (Masks[f] & ComponentMask.Combat) !== 0 && Combat.hp[f] > 0) {
                    Combat.hp[f] -= 30;
                    HitFlashTimer[f] = 0.1;
                    ctx.spawnDamageText(Transform.x[f], Transform.y[f], '30 ⚡', Faction[f] === 0, 0xf59e0b);
                    if (Combat.hp[f] <= 0) rt.handleEntityDeath(f, Faction[i]);
                }
            }
        } finally {
            releaseQueryBuffer();
        }
        if (simulationRandom() < 0.3) {
            for (let p = 0; p < 6; p++) ctx.spawnParticle(hx, hy, 0xf59e0b, 2, 0.4, (simulationRandom() - 0.5) * 60, (simulationRandom() - 0.5) * 60);
        }
    }

    // Life 3-piece Set Bonus (setBonus === 8): Pulses 75 HP healing to self and allies within 160px
    if (HeroProgression.activeSetBonus[i] === 8) {
        const qBuf = acquireQueryBuffer();
        try {
            const qCount = queryCombatAlliesInRadius(ctx.grid, hx, hy, 160, Faction[i], qBuf);
            for (let qi = 0; qi < qCount; qi++) {
                const la = qBuf[qi];
                if (Faction[la] === Faction[i] && (Masks[la] & ComponentMask.Combat) !== 0 && Combat.hp[la] > 0) {
                    Combat.hp[la] = Math.min(Combat.maxHp[la], Combat.hp[la] + 75);
                    ctx.spawnDamageText(Transform.x[la], Transform.y[la] - 15, '+75 🌿', false, 0x22c55e);
                    ctx.spawnParticle(Transform.x[la], Transform.y[la], 0x22c55e, 2, 0.4, 0, -20);
                }
            }
        } finally {
            releaseQueryBuffer();
        }
    }
}

/** Special Unit Mechanics: Carpet Bomber (140), Flak Cannon (141), Tunnel-Borer (143), Earth Shaker (144), Transit Tube (145), Espionage & Infiltrator (146). */
export function updateSpecialUnitMechanics(ctx: GameContext, i: number): void {
    // Gearling Carpet Bomber (140)
    if (UnitType[i] === 140 && AerialState.isBombingRun[i] === 1) {
        const tx = AerialState.bombRunTargetX[i];
        const ty = AerialState.bombRunTargetY[i];
        const dx = tx - Transform.x[i];
        const dy = ty - Transform.y[i];
        const dist = Math.hypot(dx, dy);

        if (dist > 10) {
            const speed = 140;
            Transform.x[i] += (dx / dist) * speed * ctx.dt;
            Transform.y[i] += (dy / dist) * speed * ctx.dt;

            AerialState.bombDropTimer[i] -= ctx.dt;
            if (AerialState.bombDropTimer[i] <= 0 && AerialState.bombsRemaining[i] > 0) {
                AerialState.bombDropTimer[i] = 0.28;
                AerialState.bombsRemaining[i]--;

                const bx = Transform.x[i];
                const by = Transform.y[i];
                const fac = Faction[i];

                const qBuf = acquireQueryBuffer();
                try {
                    const qCount = queryCombatEnemiesInRadius(ctx.grid, bx, by, 65, fac, qBuf);
                    for (let qi = 0; qi < qCount; qi++) {
                        const v = qBuf[qi];
                        if (Faction[v] !== fac && (Masks[v] & ComponentMask.Combat) !== 0 && Combat.hp[v] > 0) {
                            Combat.hp[v] -= 120;
                            HitFlashTimer[v] = 0.2;
                            ctx.spawnParticle(Transform.x[v], Transform.y[v], 0xf59e0b, 3, 0.5, (simulationRandom() - 0.5) * 40, -40);
                        }
                    }
                } finally {
                    releaseQueryBuffer();
                }
                if (ctx.effectManager) ctx.effectManager.addShockwave(bx, by, 65, 0xf59e0b, 0.4, 4, 0.2);
                ctx.audio.playSpatial('hit', bx, by, 0, 0);
                ctx.spawnParticle(bx, by, 0xef4444, 4, 0.6, (simulationRandom() - 0.5) * 50, -30);
            }
        } else {
            AerialState.isBombingRun[i] = 0;
        }
    }

    // Flak Cannon (141)
    if (UnitType[i] === 141 && Combat.attackCooldown[i] <= 0) {
        const qBuf = acquireQueryBuffer();
        try {
            const qCount = queryCombatEnemiesInRadius(ctx.grid, Transform.x[i], Transform.y[i], 220, Faction[i], qBuf);
            for (let qi = 0; qi < qCount; qi++) {
                const e = qBuf[qi];
                if (Faction[e] !== Faction[i] && (Masks[e] & ComponentMask.Combat) !== 0 && Combat.hp[e] > 0) {
                    Combat.attackCooldown[i] = 1.6;
                    ActiveFlakClouds.push({
                        x: Transform.x[e] + (simulationRandom() - 0.5) * 20,
                        y: Transform.y[e] + (simulationRandom() - 0.5) * 20,
                        life: 3.0,
                        maxLife: 3.0,
                        radius: 70,
                        faction: Faction[i],
                    });
                    const isAir = Flying[e] === 1;
                    const dmg = isAir ? 170 : 85;
                    Combat.hp[e] -= dmg;
                    HitFlashTimer[e] = 0.2;
                    if (ctx.effectManager) ctx.effectManager.addShockwave(Transform.x[e], Transform.y[e], 50, 0x64748b, 0.3, 3, 0.1);
                    ctx.audio.playSpatial('hit', Transform.x[e], Transform.y[e], 0, 0);
                    break;
                }
            }
        } finally {
            releaseQueryBuffer();
        }
    }

    // Dwarven Tunnel-Borer (143)
    if (UnitType[i] === 143) {
        if (TunnelBorerState.tubeCooldown[i] > 0) TunnelBorerState.tubeCooldown[i] -= ctx.dt;
        if (TunnelBorerState.isBurrowed[i] === 1) {
            StealthState.isStealthed[i] = 1;
            if (simulationRandom() < 0.15) {
                ctx.spawnParticle(Transform.x[i], Transform.y[i], 0x78350f, 2, 0.3, (simulationRandom() - 0.5) * 20, -10);
            }
        }
        const qBuf = acquireQueryBuffer();
        try {
            const qCount = queryGridCircleInto(ctx.grid, Transform.x[i], Transform.y[i], 50, qBuf, SPATIAL_FLAG_COMBAT | SPATIAL_FLAG_STRUCTURE, getEnemyFactionMask(Faction[i]));
            for (let qi = 0; qi < qCount; qi++) {
                const n = qBuf[qi];
                if (Faction[n] !== Faction[i] && (Masks[n] & ComponentMask.Combat) !== 0 && Combat.hp[n] > 0) {
                    if (isSiegeStructTargetType(UnitType[n])) {
                        Combat.hp[n] -= 180 * ctx.dt;
                        if (simulationRandom() < 0.25) {
                            ctx.spawnParticle(Transform.x[n], Transform.y[n], 0x78716c, 2, 0.3, (simulationRandom() - 0.5) * 30, -15);
                        }
                    }
                }
            }
        } finally {
            releaseQueryBuffer();
        }
    }

    // Earth Shaker Elemental (144)
    if (UnitType[i] === 144) {
        if (EarthShakerState.fissureCooldown[i] > 0) EarthShakerState.fissureCooldown[i] -= ctx.dt;
        const qBuf = acquireQueryBuffer();
        try {
            const qCount = queryGridCircleInto(ctx.grid, Transform.x[i], Transform.y[i], 100, qBuf, SPATIAL_FLAG_COMBAT | SPATIAL_FLAG_STRUCTURE, getEnemyFactionMask(Faction[i]));
            for (let qi = 0; qi < qCount; qi++) {
                const n = qBuf[qi];
                if (Faction[n] !== Faction[i] && (Masks[n] & ComponentMask.Combat) !== 0 && Combat.hp[n] > 0) {
                    if (isSiegeStructTargetType(UnitType[n])) {
                        Combat.hp[n] -= 25 * ctx.dt;
                        if (simulationRandom() < 0.1) {
                            ctx.spawnParticle(Transform.x[n], Transform.y[n], 0xd97706, 2, 0.3, (simulationRandom() - 0.5) * 20, -10);
                        }
                    }
                }
            }
        } finally {
            releaseQueryBuffer();
        }
    }

    // Subterranean Transit Tube (145) - Passenger Eject on Destruction
    if (UnitType[i] === 145 && Combat.hp[i] <= 0) {
        const passengers = TransitTubeGarrison[i];
        if (passengers && passengers.length > 0) {
            const tx = Transform.x[i];
            const ty = Transform.y[i];
            for (let p = 0; p < passengers.length; p++) {
                const uid = passengers[p];
                if (Masks[uid] !== 0) {
                    const angle = (p / passengers.length) * Math.PI * 2;
                    Transform.x[uid] = tx + Math.cos(angle) * 30;
                    Transform.y[uid] = ty + Math.sin(angle) * 30;
                    Transform.prevX[uid] = Transform.x[uid];
                    Transform.prevY[uid] = Transform.y[uid];
                    Render.radius[uid] = 12;
                    Masks[uid] |= ComponentMask.Combat;
                    Combat.hp[uid] = Math.max(1, Combat.hp[uid] - 50);
                    StatusEffects.stunTimer[uid] = 1.5;
                }
            }
            passengers.length = 0;
            ctx.spawnDamageText(tx, ty - 25, '⚠️ TUBE COLLAPSED! Units Ejected!', true, 0xef4444);
        }
    }

    // Espionage Cooldowns
    if (EspionageState.goldSiphonCooldown[i] > 0) EspionageState.goldSiphonCooldown[i] -= ctx.dt;
    if (EspionageState.poisonWellCooldown[i] > 0) EspionageState.poisonWellCooldown[i] -= ctx.dt;
    if (EspionageState.satchelCooldown[i] > 0) EspionageState.satchelCooldown[i] -= ctx.dt;
    if (EspionageState.sabotageQueueCooldown[i] > 0) EspionageState.sabotageQueueCooldown[i] -= ctx.dt;
    if (EspionageState.briberyCooldown[i] > 0) EspionageState.briberyCooldown[i] -= ctx.dt;

    // Shadow Infiltrator (146) - Disguise & True Sight Detection
    if (UnitType[i] === 146) {
        if (EspionageState.isDisguised[i] === 1) {
            const ix = Transform.x[i];
            const iy = Transform.y[i];
            const fac = Faction[i];
            const oppTech = fac === 0 ? GlobalEspionageTech.ai : GlobalEspionageTech.player;
            let detected = false;

            const qBuf = acquireQueryBuffer();
            try {
                const qCount = queryCombatEnemiesInRadius(ctx.grid, ix, iy, 160, fac, qBuf);
                for (let qi = 0; qi < qCount; qi++) {
                    const c = qBuf[qi];
                    if (Faction[c] !== fac && (Masks[c] & ComponentMask.Combat) !== 0 && Combat.hp[c] > 0) {
                        const cut = UnitType[c];
                        if (cut === 115 || cut === 65 || cut === 45 || cut === 141 || cut === 131) {
                            detected = true;
                            break;
                        }
                    }
                }

                if (!detected && oppTech.spyNetwork) {
                    const bCount = queryGridCircleInto(ctx.grid, ix, iy, 300, qBuf, SPATIAL_FLAG_COMBAT | SPATIAL_FLAG_STRUCTURE, getEnemyFactionMask(fac));
                    for (let qi = 0; qi < bCount; qi++) {
                        const b = qBuf[qi];
                        if (Faction[b] !== fac && (Masks[b] & ComponentMask.Combat) !== 0 && Combat.hp[b] > 0) {
                            const but = UnitType[b];
                            if (but === 4 || but === 5 || but === 7 || but === 10 || but === 45 || but === 75 || but === 76 || but === 77 || but === 78 || but === 79 || but === 80 || but === 81) {
                                detected = true;
                                break;
                            }
                        }
                    }
                }
            } finally {
                releaseQueryBuffer();
            }

            EspionageState.isUnmasked[i] = detected ? 1 : 0;
        } else {
            EspionageState.isUnmasked[i] = 0;
        }
    }
}

/** Global per-tick battlefield hazard passes: Flak Smoke Clouds, Seismic Fissures, Satchel Charges, Poisoned Buildings. */
export function updateGlobalBattlefieldHazards(ctx: GameContext): void {
    // 1. Active Flak Smoke Clouds
    if (ActiveFlakClouds.length > 0) {
        const qBuf = acquireQueryBuffer();
        try {
            for (let idx = ActiveFlakClouds.length - 1; idx >= 0; idx--) {
                const cloud = ActiveFlakClouds[idx];
                cloud.life -= ctx.dt;
                if (cloud.life <= 0) {
                    ActiveFlakClouds.splice(idx, 1);
                    continue;
                }

                const qCount = queryGridCircleInto(ctx.grid, cloud.x, cloud.y, cloud.radius, qBuf, SPATIAL_FLAG_COMBAT | SPATIAL_FLAG_FLYING, getEnemyFactionMask(cloud.faction));
                for (let qi = 0; qi < qCount; qi++) {
                    const a = qBuf[qi];
                    if (Faction[a] !== cloud.faction && Flying[a] === 1 && (Masks[a] & ComponentMask.Combat) !== 0 && Combat.hp[a] > 0) {
                        Combat.hp[a] -= 25 * ctx.dt;
                        StatusEffects.slowTimer[a] = 1.0;
                        if (simulationRandom() < 0.1) {
                            ctx.spawnParticle(Transform.x[a], Transform.y[a], 0x475569, 1, 0.4, (simulationRandom() - 0.5) * 20, -10);
                        }
                    }
                }
            }
        } finally {
            releaseQueryBuffer();
        }
    }

    // 2. Active Seismic Fissures
    for (let idx = ActiveSeismicFissures.length - 1; idx >= 0; idx--) {
        const fissure = ActiveSeismicFissures[idx];
        fissure.life -= ctx.dt;
        if (fissure.life <= 0) {
            ActiveSeismicFissures.splice(idx, 1);
        }
    }

    // 3. Active Satchel Charges (Detonation & Worker Defusal)
    if (ActiveSatchelCharges.length > 0) {
        const qBuf = acquireQueryBuffer();
        try {
            for (let idx = ActiveSatchelCharges.length - 1; idx >= 0; idx--) {
                const charge = ActiveSatchelCharges[idx];
                charge.isBeingDefused = false;
                if (charge.targetEntity !== -1 && Masks[charge.targetEntity] !== 0) {
                    const qCount = queryCombatEnemiesInRadius(ctx.grid, charge.x, charge.y, 45, charge.faction, qBuf);
                    for (let qi = 0; qi < qCount; qi++) {
                        const w = qBuf[qi];
                        if (Faction[w] !== charge.faction && UnitType[w] === 1 && (Masks[w] & ComponentMask.Combat) !== 0 && Combat.hp[w] > 0) {
                            charge.isBeingDefused = true;
                            charge.defuseProgress += ctx.dt;
                            if (simulationRandom() < 0.2) {
                                ctx.spawnParticle(charge.x, charge.y, 0x38bdf8, 2, 0.4, (simulationRandom() - 0.5) * 30, -20);
                            }
                            if (charge.defuseProgress >= 2.5) {
                                ActiveSatchelCharges.splice(idx, 1);
                                ctx.audio.playSpatial('build', charge.x, charge.y, 0, 0);
                                ctx.spawnDamageText(charge.x, charge.y - 30, '🛡️ SATCHEL CHARGE DEFUSED!', true, 0x10b981);
                                break;
                            }
                        }
                    }
                }

                if (!charge.isBeingDefused) {
                    charge.timer -= ctx.dt;
                    if (charge.timer <= 0) {
                        ActiveSatchelCharges.splice(idx, 1);
                        const vCount = queryCombatEnemiesInRadius(ctx.grid, charge.x, charge.y, charge.radius, charge.faction, qBuf);
                        for (let qi = 0; qi < vCount; qi++) {
                            const v = qBuf[qi];
                            if (Faction[v] !== charge.faction && (Masks[v] & ComponentMask.Combat) !== 0 && Combat.hp[v] > 0) {
                                Combat.hp[v] -= charge.damage;
                                HitFlashTimer[v] = 0.4;
                                ctx.spawnParticle(Transform.x[v], Transform.y[v], 0xef4444, 4, 0.6, (simulationRandom() - 0.5) * 60, -40);
                            }
                        }
                        if (ctx.effectManager) ctx.effectManager.addShockwave(charge.x, charge.y, charge.radius, 0xf97316, 0.7, 7, 0.3);
                        ctx.audio.playSpatial('hit', charge.x, charge.y, 0, 0);
                        if (ctx.cameraShake) ctx.cameraShake(18);
                        ctx.spawnDamageText(charge.x, charge.y - 35, `💥 SATCHEL EXPLOSION (-${charge.damage})!`, true, 0xef4444);
                    }
                }
            }
        } finally {
            releaseQueryBuffer();
        }
    }

    // 4. Poisoned Buildings
    if (PoisonedBuildings.length > 0) {
        const qBuf = acquireQueryBuffer();
        try {
            for (let idx = PoisonedBuildings.length - 1; idx >= 0; idx--) {
                const pb = PoisonedBuildings[idx];
                pb.timer -= ctx.dt;
                if (pb.timer <= 0 || Masks[pb.entityId] === 0 || Combat.hp[pb.entityId] <= 0) {
                    PoisonedBuildings.splice(idx, 1);
                    continue;
                }

                const bx = Transform.x[pb.entityId];
                const by = Transform.y[pb.entityId];
                if (simulationRandom() < 0.2) {
                    ctx.spawnParticle(bx, by, 0x22c55e, 3, 0.6, (simulationRandom() - 0.5) * 30, -30);
                }

                const qCount = queryCombatEnemiesInRadius(ctx.grid, bx, by, 80, pb.faction, qBuf);
                for (let qi = 0; qi < qCount; qi++) {
                    const w = qBuf[qi];
                    if (Faction[w] !== pb.faction && UnitType[w] === 1 && (Masks[w] & ComponentMask.Combat) !== 0 && Combat.hp[w] > 0) {
                        Combat.hp[w] -= pb.dps * ctx.dt;
                        StatusEffects.poisonTimer[w] = 3.0;
                        StatusEffects.slowTimer[w] = 2.0;
                    }
                }
            }
        } finally {
            releaseQueryBuffer();
        }
    }
}
