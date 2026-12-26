import { simulationRandom } from '../../core/DeterministicRandom';
import { techFor } from '../../combat/TechState';
import { updateDiplomacyAndAurasPass } from './passes/DiplomacyAurasPass';
import type { GameContext } from '../Systems';
import { Masks, ComponentMask, Transform, Velocity, Render, Combat, Faction, UnitType, HitFlashTimer, ProjectileOwner, BuffTimer, BuffType, AbilityCooldown, HeroCooldowns, HealAuraCooldown, UnitStance, MAX_ENTITIES, StatusEffects, ConstructionProgress, MaterializeTimer, Garrison, GarrisonedIn, CreepState, FortificationState, NavalCombatState, OutpostState, HeroRunes, PetCompanionState, StealthState, HeroProgression, ObeliskState, RelicVaultState, GroundItems, UnitLayer, UnderdarkPortalState, AvatarState, WorkerState, SiegeTowerState, DestructibleTerrainState, AerialState, ActiveFlakClouds, Flying, TunnelBorerState, TransitTubeGarrison, EarthShakerState, ActiveSeismicFissures, EspionageState, ActiveSatchelCharges, PoisonedBuildings, GlobalEspionageTech, MajorDiplomacy, WorldBossState, ActiveHazardAuras, TacticalMicroState, MoraleState } from '../Components';

import { getTargetPriorityScore } from '../../combat/TargetingSystem';
import { calculateDamage as calcDamageModular, isBiologicalUnit, type DamageContext } from '../../combat/DamageCalculator';
import { getVeterancyCooldownScale, getVeterancyDamageTakenScale, recordUnitKill } from '../../combat/Veterancy';
import { getPhalanxAntiCavalryMultiplier } from '../../morale/Formations';
import { isStaticStructure, isBuildingType, isFlyingType, isHeroTargetType, isCasterOrHealerType, isRangedOrTowerType, isSiegeStructTargetType } from '../structureTypes';
import { acquireEntityBuffer, releaseEntityBuffer, snapshotActiveEntitiesInto, acquireQueryBuffer, releaseQueryBuffer, queryGridInto } from '../EntityPool';

const GREEN_CREEP_DROPS = ['potion_health', 'potion_speed', 'claws_attack_6', 'ring_protection'] as const;
const ORANGE_CREEP_DROPS = ['potion_invuln', 'boots_speed', 'mask_vampirism', 'cloak_shadows', 'circlet_nobility', 'orb_frost', 'orb_fire', 'scroll_healing'] as const;
const RED_CREEP_DROPS = ['claws_attack_12', 'crown_kings', 'pendant_vitality', 'scroll_summon_golem', 'tome_exp'] as const;
const BOSS_CREEP_DROPS = ['orb_fire', 'orb_frost', 'crown_kings', 'mask_vampirism', 'aegis_immortal'] as const;

let activeCombatCtx: GameContext | null = null;
const pooledDamageCtx: DamageContext = {
    playerFaction: undefined,
    aiFaction: undefined,
    onHeatedShot: (_tId, tx, ty) => {
        activeCombatCtx?.spawnDamageText(tx, ty - 15, '🔥 HEATED SHOT!', false, 0xf97316);
    }
};

export function combatSystem(ctx: GameContext) {
    activeCombatCtx = ctx;
    pooledDamageCtx.playerFaction = ctx.playerFaction;
    pooledDamageCtx.aiFaction = (ctx as any).aiFaction;

    const spawnExplosion = (x: number, y: number, color: number, count: number, size: number) => {
        for (let i = 0; i < count; i++) {
            const angle = simulationRandom() * Math.PI * 2;
            const speed = simulationRandom() * 200 + 50;
            ctx.spawnParticle(x, y, color, size + simulationRandom() * 4, 0.5 + simulationRandom() * 0.5, Math.cos(angle) * speed, Math.sin(angle) * speed);
        }
        if (ctx.castleManager) {
            ctx.castleManager.checkFireIgnition(x, y, 60);
        }
    };

    const spawnImpactSparks = (
        hitX: number,
        hitY: number,
        dirX: number,
        dirY: number,
        damageType: number,
        isExplosive: boolean = false
    ) => {
        const baseAngle = Math.atan2(dirY, dirX);
        const count = isExplosive ? 10 : 5;
        const primaryColor = isExplosive || damageType === 3
            ? 0xf97316
            : damageType === 2
                ? 0x38bdf8
                : damageType === 1
                    ? 0xfde68a
                    : 0xfef08a;
        const secondaryColor = isExplosive || damageType === 3
            ? 0xfacc15
            : damageType === 2
                ? 0xc084fc
                : 0xf8fafc;
        for (let p = 0; p < count; p++) {
            const spread = isExplosive ? (simulationRandom() - 0.5) * Math.PI * 2 : (simulationRandom() - 0.5) * 1.35;
            const angle = baseAngle + spread;
            const speed = (isExplosive ? 110 : 85) + simulationRandom() * (isExplosive ? 130 : 95);
            const size = isExplosive ? 2.8 + simulationRandom() * 2.5 : 1.8 + simulationRandom() * 1.8;
            const life = isExplosive ? 0.28 + simulationRandom() * 0.22 : 0.16 + simulationRandom() * 0.14;
            const col = (p & 1) === 0 ? primaryColor : secondaryColor;
            ctx.spawnParticle(hitX, hitY - 4, col, size, life, Math.cos(angle) * speed, Math.sin(angle) * speed - 18);
        }
    };

    const activeMask = ComponentMask.Transform;
    
    const calculateDamage = (dmg: number, dType: number, aType: number, targetId?: number, attackerId?: number, isAoE: boolean = false) => {
        pooledDamageCtx.isAoE = isAoE;
        let out = calcDamageModular(dmg, dType, aType, targetId, attackerId, pooledDamageCtx);
        if (targetId !== undefined) {
            out *= getVeterancyDamageTakenScale(targetId);
        }
        return out;
    };

    const tryResurrect = (deadId: number) => {
        if (isBiologicalUnit(UnitType[deadId])) {
            ctx.spawnCorpse(Transform.x[deadId], Transform.y[deadId]);
        }
    };


    const handleEntityDeath = (deadId: number, killerFaction: number = -1, killerEntityId: number = -1) => {
        const uType = UnitType[deadId];
        const fac = Faction[deadId];
        const dx = Transform.x[deadId];
        const dy = Transform.y[deadId];

        ctx.onVeteranFallen?.(deadId);

        // Award unit veterancy kill & celebrate rank promotions
        if (killerEntityId >= 0 && killerEntityId !== deadId && Faction[killerEntityId] !== fac) {
            const promo = recordUnitKill(killerEntityId);
            if (promo) {
                ctx.onVeteranKill?.(
                    killerEntityId,
                    UnitType[killerEntityId],
                    Faction[killerEntityId],
                    promo.kills,
                    promo.newRank,
                    promo.promoted,
                );
            }
            if (promo && promo.promoted) {
                const kx = Transform.x[killerEntityId];
                const ky = Transform.y[killerEntityId];
                ctx.spawnDamageText(kx, ky - 26, `${promo.shortTag} ${promo.title.toUpperCase()}!`, false, promo.color);
                for (let p = 0; p < 12; p++) {
                    const ang = (p / 12) * Math.PI * 2;
                    ctx.spawnParticle(kx, ky - 6, promo.color, 3.2, 0.55, Math.cos(ang) * 75, Math.sin(ang) * 75 - 24);
                }
                if (Faction[killerEntityId] === 0 && ctx.audio) {
                    const camX = (-ctx.camera.x + window.innerWidth / 2) / ctx.camera.scale;
                    const camY = (-ctx.camera.y + window.innerHeight / 2) / ctx.camera.scale;
                    ctx.audio.playSpatial(promo.newRank >= 3 ? 'morale_rally_horn' : 'deposit', kx, ky, camX, camY);
                }
            }
        }

        // Wall & Gate breach resolution
        if (uType === 11 || uType === 32) {
            const col = Math.floor(dx / 20);
            const row = Math.floor(dy / 20);
            if (ctx.toggleObstacle) {
                ctx.toggleObstacle(col, row, false);
            }
            spawnExplosion(dx, dy, 0x94a3b8, 25, 6);
            if (ctx.audio) ctx.audio.playSpatial('hit', dx, dy, 0, 0);
            if (ctx.cameraShake) ctx.cameraShake(12);
            ctx.spawnDamageText(dx, dy, 'BREACH!', true, 0xef4444);
        }

        // Drop Abandoned Crew Weapon Kit if crew weapon destroyed
        if (ctx.tacticalCoverManager && uType >= 230 && uType <= 232) {
            ctx.tacticalCoverManager.dropWeaponKit(uType, dx, dy);
        }

        // Eject Passengers / Parapet Archers
        const passengers = Garrison.get(deadId);
        if (passengers && passengers.length > 0) {
            for (const p of passengers) {
                GarrisonedIn[p] = -1;
                Transform.z[p] = 0; // Drop to ground level
                Transform.x[p] = dx + (simulationRandom() - 0.5) * 40;
                Transform.y[p] = dy + (simulationRandom() - 0.5) * 40;
                if (uType === 11) {
                    // Fall damage from collapsed wall
                    Combat.hp[p] = Math.max(1, Combat.hp[p] - 50);
                    ctx.spawnDamageText(Transform.x[p], Transform.y[p], '-50 Fall Damage!', false, 0xef4444);
                } else {
                    Combat.hp[p] = Math.max(1, Combat.hp[p] - Combat.maxHp[p] * 0.3);
                    ctx.spawnDamageText(Transform.x[p], Transform.y[p], 'Ejected!', false, 0xffaa00);
                }
            }
            Garrison.delete(deadId);
        }

        // Creep & Boss Drop Table
        if (fac === 2 && (ctx as any).heroManager) {
            const hm = (ctx as any).heroManager;
            if (uType === 83 || uType === 84 || uType === 85) { // Green Camp
                if (simulationRandom() < 0.55) {
                    const itm = GREEN_CREEP_DROPS[Math.floor(simulationRandom() * GREEN_CREEP_DROPS.length)];
                    hm.spawnGroundItem(itm, dx, dy);
                }
            } else if (uType === 86 || uType === 87 || uType === 88) { // Orange Camp
                if (simulationRandom() < 0.80) {
                    const itm = ORANGE_CREEP_DROPS[Math.floor(simulationRandom() * ORANGE_CREEP_DROPS.length)];
                    hm.spawnGroundItem(itm, dx, dy);
                }
            } else if (uType === 89 || uType === 90 || uType === 91) { // Red Camp
                const itm = RED_CREEP_DROPS[Math.floor(simulationRandom() * RED_CREEP_DROPS.length)];
                hm.spawnGroundItem(itm, dx, dy);
            } else if (uType === 92 || uType === 93 || uType === 94) { // Epic World Bosses
                hm.spawnGroundItem('relic_shard', dx, dy);
                const itm = BOSS_CREEP_DROPS[Math.floor(simulationRandom() * BOSS_CREEP_DROPS.length)];
                hm.spawnGroundItem(itm, dx + 20, dy + 10);
                
                // Global team resource bounty
                if ((ctx as any).resources !== undefined) (ctx as any).resources += 300;
                if ((ctx as any).wood !== undefined) (ctx as any).wood += 200;
                ctx.spawnDamageText(dx, dy - 35, '+300 Gold / +200 Wood Team Bounty!', false, 0xfbbf24);
                if (ctx.cameraShake) ctx.cameraShake(18);
            } else if (uType === 155 || uType === 156 || uType === 157 || WorldBossState.isWorldBoss[deadId] === 1) {
                if ((ctx as any).combatManager) {
                    (ctx as any).combatManager.onWorldBossDefeated(deadId, killerFaction !== -1 ? killerFaction : 0);
                }
                WorldBossState.isWorldBoss[deadId] = 0;
            }
        }

        // Hero Distribute Kill XP
        if (killerFaction !== -1 && (ctx as any).heroManager) {
            (ctx as any).heroManager.distributeKillXp(killerFaction, deadId);
        }

        // Audio & Visual Death Effects
        ctx.audio.playSpatial('die', dx, dy, (-ctx.camera.x + window.innerWidth / 2) / ctx.camera.scale, (-ctx.camera.y + window.innerHeight / 2) / ctx.camera.scale);
        
        const isBld = isBuildingType(uType);
        if (isBld) {
            ctx.toggleObstacle(dx, dy, false);
            if (ctx.cameraShake) ctx.cameraShake(10);
            spawnExplosion(dx, dy, 0x888888, 50, 4);
            if (ctx.powerManager && (uType === 260 || uType === 261 || uType === 262 || uType === 263)) {
                ctx.powerManager.onGeneratorDestroyed(deadId);
            }
        } else if (uType === 20 || uType === 13 || uType === 47 || uType === 50 || uType === 56 || uType === 58) {
            if (ctx.cameraShake) ctx.cameraShake(5);
            spawnExplosion(dx, dy, 0x885522, 40, 4);
        } else {
            spawnExplosion(dx, dy, 0xaa0000, 15, 2); // Blood
        }

        if (uType === 5 || uType === 15 || uType === 19 || uType === 75 || uType === 76 || uType === 77 || uType === 78 || uType === 79 || uType === 80 || uType === 81) {
            ctx.onGameOver(fac, deadId);
            if (ctx.cameraShake) ctx.cameraShake(20);
        }

        // Roguelike Boon: Corpse Combustion (Fiery explosion on enemy death)
        if (fac === 1 && (ctx as any).boonManager?.hasBoon('corpse_combustion')) {
            const stacks = (ctx as any).boonManager.getStack('corpse_combustion');
            const blastDmg = 45 + 25 * (stacks - 1);
            spawnExplosion(dx, dy, 0xff4500, 25, 4);
            ctx.spawnDamageText(dx, dy - 20, '💥 COMBUSTION!', false, 0xff5500);
            const blastBuf = acquireQueryBuffer();
            try {
                const bCount = queryGridInto(ctx.grid, dx, dy, 80, blastBuf);
                for (let bi = 0; bi < bCount; bi++) {
                    const j = blastBuf[bi];
                    if (j !== deadId && (Masks[j] & ComponentMask.Combat) !== 0 && Faction[j] === 1 && Combat.hp[j] > 0) {
                        const distSq = (Transform.x[j] - dx) * (Transform.x[j] - dx) + (Transform.y[j] - dy) * (Transform.y[j] - dy);
                        if (distSq <= 6400) { // 80px radius
                            Combat.hp[j] -= blastDmg;
                            ctx.spawnDamageText(Transform.x[j], Transform.y[j], blastDmg, false, 0xff7700);
                            if (Combat.hp[j] <= 0) handleEntityDeath(j, 0);
                        }
                    }
                }
            } finally {
                releaseQueryBuffer();
            }
        }

        // Roguelike Boon: Midas Extraction (Gold bounty on enemy death)
        if (fac === 1 && (ctx as any).boonManager?.hasBoon('midas_extraction')) {
            const stacks = (ctx as any).boonManager.getStack('midas_extraction');
            const bonusGold = 8 + 6 * (stacks - 1);
            ctx.addResource(bonusGold, 0);
            ctx.spawnDamageText(dx, dy - 15, `+${bonusGold} Gold`, false, 0xfbbf24);
        }

        tryResurrect(deadId);
        ctx.destroyEntity(deadId);
    };

    // Iterate over a pooled Int32Array snapshot: deaths during the loop swap-and-pop ActiveEntities.dense,
    // which would otherwise skip the entity moved into the freed slot this tick.
    const dense = acquireEntityBuffer();
    try {
    const activeCount = snapshotActiveEntitiesInto(dense);

    // Precompute Relic Vault faction bitmasks once per tick (0 allocations).
    // Bit (1 << faction): titanHeartMask (pedestal === 1), phoenixCoreMask (pedestal === 4).
    let titanHeartMask = 0;
    let phoenixCoreMask = 0;
    for (let k = 0; k < activeCount; k++) {
        const v = dense[k];
        if (UnitType[v] === 117 && Combat.hp[v] > 0) {
            const p1 = RelicVaultState.pedestal1[v];
            const p2 = RelicVaultState.pedestal2[v];
            const p3 = RelicVaultState.pedestal3[v];
            const fBit = 1 << Faction[v];
            if (p1 === 1 || p2 === 1 || p3 === 1) titanHeartMask |= fBit;
            if (p1 === 4 || p2 === 4 || p3 === 4) phoenixCoreMask |= fBit;
        }
    }

    for (let k = 0; k < activeCount; k++) {
        const i = dense[k];
        if ((Masks[i] & activeMask) === activeMask) {
            const hasCombat = (Masks[i] & ComponentMask.Combat) !== 0;
            const isProjectile = UnitType[i] === 3;
            const isExplosiveProjectile = UnitType[i] === 14;
            const isKing = UnitType[i] === 15;
            
            if (BuffTimer[i] > 0) {
                BuffTimer[i] -= ctx.dt;
                if (BuffTimer[i] <= 0 && BuffType[i] === 99) {
                    Combat.hp[i] = 0; // Summon duration expired
                }
            }
            if (AbilityCooldown[i] > 0) AbilityCooldown[i] -= ctx.dt * 1.5;

            // Blight Regeneration for Undead Units
            if (hasCombat && Combat.hp[i] > 0 && Combat.hp[i] < Combat.maxHp[i]) {
                const isUndeadUnit = (Faction[i] === 0 && ctx.playerFaction === 'Undead') || (Faction[i] === 1 && (ctx as any).aiFaction === 'Undead');
                if (isUndeadUnit && ctx.blightMap) {
                    const col = Math.floor(Transform.x[i] / 20);
                    const row = Math.floor(Transform.y[i] / 20);
                    if (col >= 0 && col < ctx.enemyFlowField.cols && row >= 0 && row < ctx.enemyFlowField.rows) {
                        const idx = row * ctx.enemyFlowField.cols + col;
                        if (ctx.blightMap[idx] === 1) {
                            Combat.hp[i] = Math.min(Combat.maxHp[i], Combat.hp[i] + 15 * ctx.dt);
                            if (simulationRandom() < 0.05) {
                                ctx.spawnParticle(Transform.x[i], Transform.y[i], 0x3d0c5f, 2, 0.5, (simulationRandom()-0.5)*10, -10 - simulationRandom()*10);
                            }
                        }
                    }
                }
            }

            // Necromancer Corpse Raising
            if (UnitType[i] === 19 && AbilityCooldown[i] <= 0 && Faction[i] === 0) { // Assuming player faction for now, or just any Necromancer
                const hx = Transform.x[i];
                const hy = Transform.y[i];
                const qBuf = acquireQueryBuffer();
                try {
                    const qCount = queryGridInto(ctx.grid, hx, hy, 300, qBuf);
                    for (let qi = 0; qi < qCount; qi++) {
                        const n = qBuf[qi];
                        if (UnitType[n] === 38) { // Is Corpse
                            ctx.spawnSkeleton(Faction[i], Transform.x[n], Transform.y[n]);
                            ctx.destroyEntity(n);
                            AbilityCooldown[i] = 12.0; // 12 seconds cooldown
                            for(let p=0; p<15; p++) {
                                ctx.spawnParticle(Transform.x[n], Transform.y[n], 0x8a2be2, 3, 1.0, (simulationRandom()-0.5)*100, (simulationRandom()-0.5)*100 - 50);
                            }
                            break;
                        }
                    }
                } finally {
                    releaseQueryBuffer();
                }
            }
            
            // Sentry Ward (115) Lifespan Countdown
            if (UnitType[i] === 115) {
                StealthState.wardTimer[i] -= ctx.dt;
                if (StealthState.wardTimer[i] <= 0) {
                    Combat.hp[i] = 0;
                    ctx.destroyEntity(i);
                }
            }

            // --- ANCIENT OBELISKS & GLOBAL MIRACLES (UnitType 116) ---
            if (UnitType[i] === 116 && Combat.hp[i] > 0) {
                const ox = Transform.x[i];
                const oy = Transform.y[i];
                let pUnits = 0;
                let aiUnits = 0;

                const qBuf = acquireQueryBuffer();
                try {
                    const qCount = queryGridInto(ctx.grid, ox, oy, 120, qBuf);
                    for (let qi = 0; qi < qCount; qi++) {
                        const n = qBuf[qi];
                        if ((Masks[n] & ComponentMask.Combat) !== 0 && Combat.hp[n] > 0 && UnitType[n] !== 116 && UnitType[n] !== 115) {
                            const dSq = (Transform.x[n] - ox) ** 2 + (Transform.y[n] - oy) ** 2;
                            if (dSq <= 120 * 120) {
                                if (Faction[n] === 0) pUnits++;
                                else if (Faction[n] === 1) aiUnits++;
                            }
                        }
                    }
                } finally {
                    releaseQueryBuffer();
                }

                const curCtrl = ObeliskState.controllingFaction[i];

                if (pUnits > 0 && aiUnits === 0) { // Player is capturing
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
                } else if (aiUnits > 0 && pUnits === 0) { // AI is capturing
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
                            const qBuf = acquireQueryBuffer();
                            try {
                                const qCount = queryGridInto(ctx.grid, mx, my, 80, qBuf);
                                for (let qi = 0; qi < qCount; qi++) {
                                    const e = qBuf[qi];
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
                            const qBuf = acquireQueryBuffer();
                            try {
                                const qCount = queryGridInto(ctx.grid, tx, ty, 250, qBuf);
                                for (let qi = 0; qi < qCount; qi++) {
                                    const e = qBuf[qi];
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

            // Tactical Stealth, Tall Brush Concealment & True Sight Detection
            if (hasCombat && Combat.hp[i] > 0 && UnitType[i] !== 115) {
                const inBrush = ctx.isInBrush ? ctx.isInBrush(Transform.x[i], Transform.y[i]) : false;
                const isNightElf = (Faction[i] === 0 && ctx.playerFaction === 'NightElves') || (Faction[i] === 1 && (ctx as any).aiFaction === 'NightElves');
                const isNightStealthUnit = isNightElf || UnitType[i] === 114; // Shadow Panther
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

                // True Sight Detection Check
                let detected = false;
                if (StealthState.isStealthed[i] === 1) {
                    const hx = Transform.x[i];
                    const hy = Transform.y[i];
                    const myFac = Faction[i];
                    const qBuf = acquireQueryBuffer();
                    try {
                        const qCount = queryGridInto(ctx.grid, hx, hy, 250, qBuf);
                        for (let qi = 0; qi < qCount; qi++) {
                            const n = qBuf[qi];
                            if (Faction[n] !== myFac && (Masks[n] & ComponentMask.Combat) !== 0 && Combat.hp[n] > 0) {
                                const nType = UnitType[n];
                                const dSq = (Transform.x[n] - hx) ** 2 + (Transform.y[n] - hy) ** 2;
                                // Sentry Ward (115), Guard Tower (4), Magic Tower (30), Frost Hawk (113), Clockwork Drone (105)
                                const isTrueSight = nType === 115 || nType === 4 || nType === 30 || nType === 113 || nType === 105;
                                if (isTrueSight && dSq <= 250 * 250) {
                                    detected = true;
                                    break;
                                }
                                // Proximity reveal within 35px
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

            if (StatusEffects.poisonTimer[i] > 0) {
                StatusEffects.poisonTimer[i] -= ctx.dt;
                Combat.hp[i] -= 5 * ctx.dt; 
                if (simulationRandom() < 0.05) ctx.spawnParticle(Transform.x[i], Transform.y[i], 0x00ff00, 3, 0.5, 0, -20);
            }
            if (StatusEffects.burnTimer[i] > 0) {
                StatusEffects.burnTimer[i] -= ctx.dt;
                Combat.hp[i] -= 20 * ctx.dt; 
                if (simulationRandom() < 0.1) ctx.spawnParticle(Transform.x[i], Transform.y[i], 0xff3300, 4, 0.5, 0, -30);
            }
            if (StatusEffects.slowTimer[i] > 0) {
                StatusEffects.slowTimer[i] -= ctx.dt;
            }
            if (StatusEffects.rootTimer[i] > 0) {
                StatusEffects.rootTimer[i] -= ctx.dt;
            }
            if (StatusEffects.regenTimer[i] > 0) {
                StatusEffects.regenTimer[i] -= ctx.dt;
                Combat.hp[i] += 15 * ctx.dt; 
                if (Combat.hp[i] > Combat.maxHp[i]) Combat.hp[i] = Combat.maxHp[i];
                if (simulationRandom() < 0.05) ctx.spawnParticle(Transform.x[i], Transform.y[i], 0x00ff00, 4, 0.5, 0, -30);
            }
            
            // Troll Headhunter passive regen (out of combat)
            const isOrcUnit = (Faction[i] === 0 && ctx.playerFaction === 'Orcs') || (Faction[i] === 1 && ctx.playerFaction === 'Humans');
            if (isOrcUnit && UnitType[i] === 2 && Combat.hp[i] < Combat.maxHp[i]) {
                Combat.hp[i] += 2 * ctx.dt;
                if (Combat.hp[i] > Combat.maxHp[i]) Combat.hp[i] = Combat.maxHp[i];
            }
            if (StatusEffects.stunTimer[i] > 0) {
                StatusEffects.stunTimer[i] -= ctx.dt;
            }
            if (StatusEffects.freezeTimer[i] > 0) {
                StatusEffects.freezeTimer[i] -= ctx.dt;
                if (simulationRandom() < 0.1) ctx.spawnParticle(Transform.x[i], Transform.y[i], 0x38bdf8, 2, 0.3, 0, -20);
                Combat.attackCooldown[i] = 1.0;
            }
            
            // Stoneshrike Stone Form regeneration
            if (UnitType[i] === 62 && StatusEffects.stoneForm[i] === 1) {
                Combat.hp[i] = Math.min(Combat.maxHp[i], Combat.hp[i] + 35 * ctx.dt);
                if (simulationRandom() < 0.1) ctx.spawnParticle(Transform.x[i], Transform.y[i], 0x94a3b8, 3, 0.4, 0, -20);
                Combat.attackCooldown[i] = 1.0;
            }

            // Militia timer countdown (auto revert to Worker after 45s)
            if (UnitType[i] === 82 && StatusEffects.militiaTimer[i] > 0) {
                StatusEffects.militiaTimer[i] -= ctx.dt;
                if (StatusEffects.militiaTimer[i] <= 0) {
                    UnitType[i] = 1; // Revert to Worker
                    Combat.damage[i] = 5;
                    Combat.maxHp[i] = 100;
                    Combat.hp[i] = Math.min(100, Combat.hp[i]);
                    Combat.damageType[i] = 0;
                    Combat.armorType[i] = 0;
                    ctx.spawnParticle(Transform.x[i], Transform.y[i], 0xeab308, 4, 0.8, 0, -20);
                }
            }

            // --- HERO ASCENDANCY PASSIVES & AURAS ---
            if ((Masks[i] & ComponentMask.Hero) !== 0 && Combat.hp[i] > 0) {
                const asc = HeroProgression.ascendancyPath[i];
                const uType = UnitType[i];
                const hx = Transform.x[i];
                const hy = Transform.y[i];
                const myFac = Faction[i];

                // 1. Paladin Crusader (21, Path 1): Holy Radiance Aura
                if (uType === 21 && asc === 1) {
                    const qBuf = acquireQueryBuffer();
                    try {
                        const qCount = queryGridInto(ctx.grid, hx, hy, 160, qBuf);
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
                        const qCount = queryGridInto(ctx.grid, hx, hy, 180, qBuf);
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

            // --- FACTION RELIC VAULT (UnitType 117) & MYTHIC PASSIVES ---
            if (UnitType[i] === 117 && Combat.hp[i] > 0) {
                if (RelicVaultState.activeCd1[i] > 0) RelicVaultState.activeCd1[i] -= ctx.dt;
                if (RelicVaultState.activeCd2[i] > 0) RelicVaultState.activeCd2[i] -= ctx.dt;
                if (RelicVaultState.activeCd3[i] > 0) RelicVaultState.activeCd3[i] -= ctx.dt;
                if (RelicVaultState.activeBuffTimer1[i] > 0) RelicVaultState.activeBuffTimer1[i] -= ctx.dt;
                if (RelicVaultState.activeBuffTimer2[i] > 0) RelicVaultState.activeBuffTimer2[i] -= ctx.dt;
                if (RelicVaultState.activeBuffTimer3[i] > 0) RelicVaultState.activeBuffTimer3[i] -= ctx.dt;
            }

            // Titan's Heart Passive Regeneration (+3 HP/s)
            if (hasCombat && Combat.hp[i] > 0 && (titanHeartMask & (1 << Faction[i])) !== 0) {
                Combat.hp[i] = Math.min(Combat.maxHp[i], Combat.hp[i] + 3.0 * ctx.dt);
            }

            // --- UNDERDARK CAVE ENTRANCE & TUNNEL SHAFT PORTAL TRANSIT ---
            if ((UnitType[i] === 118 || UnitType[i] === 119) && Combat.hp[i] > 0) {
                if (UnderdarkPortalState.transitCooldown[i] > 0) UnderdarkPortalState.transitCooldown[i] -= ctx.dt;

                const px = Transform.x[i];
                const py = Transform.y[i];
                const pLayer = UnitLayer[i];
                const tx = UnderdarkPortalState.targetX[i];
                const ty = UnderdarkPortalState.targetY[i];
                const tLayer = UnderdarkPortalState.targetLayer[i];

                const qBuf = acquireQueryBuffer();
                try {
                    const qCount = queryGridInto(ctx.grid, px, py, 35, qBuf);
                    for (let qi = 0; qi < qCount; qi++) {
                        const u = qBuf[qi];
                        if (u !== i && (Masks[u] & ComponentMask.Transform) !== 0 && UnitLayer[u] === pLayer && UnitType[u] !== 118 && UnitType[u] !== 119 && UnitType[u] !== 120 && Combat.hp[u] > 0) {
                            const distSq = (Transform.x[u] - px) ** 2 + (Transform.y[u] - py) ** 2;
                            if (distSq <= 24 * 24) {
                                // Warp unit to destination layer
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
                    }
                } finally {
                    releaseQueryBuffer();
                }
            }

            // --- WORKER PRAYING STATE (WorkerState === 10) ---
            if (UnitType[i] === 1 && WorkerState[i] === 10 && Combat.hp[i] > 0) {
                const fac = Faction[i];
                const fGain = 2 * ctx.dt;
                if (fac === 0 && ctx.addFavor) ctx.addFavor(fGain);
                else if (fac === 1 && ctx.addFavorAI) ctx.addFavorAI(fGain);

                if (simulationRandom() < 0.08) {
                    ctx.spawnParticle(Transform.x[i], Transform.y[i] - 10, 0xfbbf24, 2, 0.5, (simulationRandom() - 0.5) * 10, -20);
                }
            }

            // --- DIVINE AVATAR MANIFESTATIONS & MYTHIC AURAS (UnitType 124..127) ---
            if (UnitType[i] >= 124 && UnitType[i] <= 127 && Combat.hp[i] > 0) {
                AvatarState.durationRemaining[i] -= ctx.dt;
                if (AvatarState.durationRemaining[i] <= 0) {
                    if (ctx.effectManager) {
                        ctx.effectManager.addBeam(Transform.x[i], Transform.y[i] - 300, Transform.x[i], Transform.y[i], 0xfef08a, 0xffffff, 1.5, 40);
                        ctx.effectManager.addShockwave(Transform.x[i], Transform.y[i], 100, 0xfef08a, 0.5, 4, 0.3);
                    }
                    ctx.spawnDamageText(Transform.x[i], Transform.y[i] - 30, '✨ AVATAR ASCENDED TO CELESTIAL REALM', false, 0xfef08a);
                    ctx.destroyEntity(i);
                    continue;
                }

                AvatarState.auraTimer[i] -= ctx.dt;
                if (AvatarState.auraTimer[i] <= 0) {
                    AvatarState.auraTimer[i] = 1.0;
                    const ax = Transform.x[i];
                    const ay = Transform.y[i];
                    const afac = Faction[i];
                    const qBuf = acquireQueryBuffer();
                    try {
                        const qCount = queryGridInto(ctx.grid, ax, ay, 220, qBuf);
                        for (let qi = 0; qi < qCount; qi++) {
                            const n = qBuf[qi];
                            if ((Masks[n] & ComponentMask.Combat) !== 0 && Combat.hp[n] > 0 && n !== i) {
                                if (Faction[n] === afac) {
                                    if (UnitType[i] === 124) { // Archangel: Holy Radiance heal +25 HP/s
                                        Combat.hp[n] = Math.min(Combat.maxHp[n], Combat.hp[n] + 25);
                                        if (simulationRandom() < 0.2) ctx.spawnParticle(Transform.x[n], Transform.y[n], 0xfef08a, 2, 0.4, 0, -15);
                                    } else if (UnitType[i] === 125) { // Blood God: Bloodfury (+50% atk speed & 25% lifesteal)
                                        BuffType[n] = 3;
                                        BuffTimer[n] = 2.0;
                                    } else if (UnitType[i] === 127) { // Avatar of Elune: Moonlight Grace (+30% move speed)
                                        BuffType[n] = 2;
                                        BuffTimer[n] = 2.0;
                                    }
                                } else if (Faction[n] !== afac) {
                                    if (UnitType[i] === 126) { // Frost Harbinger: Frozen Tomb aura -40% speed
                                        StatusEffects.slowTimer[n] = 2.0;
                                    }
                                }
                            }
                        }
                    } finally {
                        releaseQueryBuffer();
                    }
                }
            }

            // --- SIEGE TOWER ASSAULT RAMP DOCKING (UnitType 128) ---
            if (UnitType[i] === 128 && Combat.hp[i] > 0) {
                const sx = Transform.x[i];
                const sy = Transform.y[i];
                const sFac = Faction[i];

                if (SiegeTowerState.isDocked[i] === 0) {
                    // Check if near enemy Stone Wall (11)
                    const qBuf = acquireQueryBuffer();
                    try {
                        const qCount = queryGridInto(ctx.grid, sx, sy, 55, qBuf);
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
                                        BuffType[p] = 1; // Elevated rampart cover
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
            }
            
            // --- SMART INTERACTIVE GATE SYSTEM ---
            if (UnitType[i] === 32 && Combat.hp[i] > 0) {
                const gState = FortificationState.gateState[i];
                if (gState === 0) { // Auto-Open mode (Smart)
                    const gx = Transform.x[i];
                    const gy = Transform.y[i];
                    const gFac = Faction[i];
                    let allyNearby = false;

                    const qBuf = acquireQueryBuffer();
                    try {
                        const qCount = queryGridInto(ctx.grid, gx, gy, 50, qBuf);
                        for (let qi = 0; qi < qCount; qi++) {
                            const n = qBuf[qi];
                            if (n !== i && (Masks[n] & ComponentMask.Combat) !== 0 && Faction[n] === gFac && Combat.hp[n] > 0 && UnitType[n] !== 32 && UnitType[n] !== 11) {
                                const dSq = (Transform.x[n] - gx) ** 2 + (Transform.y[n] - gy) ** 2;
                                if (dSq <= 45 * 45) {
                                    allyNearby = true;
                                    break;
                                }
                            }
                        }
                    } finally {
                        releaseQueryBuffer();
                    }

                    const col = Math.floor(gx / 20);
                    const row = Math.floor(gy / 20);
                    if (allyNearby && UnitStance[i] === 0) {
                        UnitStance[i] = 1; // Auto open for ally
                        if (ctx.toggleObstacle) ctx.toggleObstacle(col, row, false);
                    } else if (!allyNearby && UnitStance[i] === 1) {
                        UnitStance[i] = 0; // Auto close when clear
                        if (ctx.toggleObstacle) ctx.toggleObstacle(col, row, true);
                    }
                }
            }

            // --- NAVAL WARFARE OVERHAUL & AMPHIBIOUS LOGIC ---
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
                let shouldDetonate = false;
                const qBuf = acquireQueryBuffer();
                try {
                    const qCount = queryGridInto(ctx.grid, mx, my, 35, qBuf);
                    for (let qi = 0; qi < qCount; qi++) {
                        const n = qBuf[qi];
                        if (n !== i && (Masks[n] & ComponentMask.Combat) !== 0 && Faction[n] !== mFac && Combat.hp[n] > 0) {
                            const dSq = (Transform.x[n] - mx) ** 2 + (Transform.y[n] - my) ** 2;
                            if (dSq <= 28 * 28) {
                                shouldDetonate = true;
                                break;
                            }
                        }
                    }

                    if (shouldDetonate) {
                        // Massive underwater geyser blast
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
                                    if (Combat.hp[n] <= 0) handleEntityDeath(n, mFac);
                                }
                            }
                        }
                        spawnExplosion(mx, my, 0x38bdf8, 30, 6);
                        spawnExplosion(mx, my, 0xffffff, 20, 4);
                        if (ctx.audio) ctx.audio.playSpatial('hit', mx, my, 0, 0);
                        if (ctx.cameraShake) ctx.cameraShake(14);
                        ctx.destroyEntity(i);
                    }
                } finally {
                    releaseQueryBuffer();
                }
                if (shouldDetonate) continue;
            }

            // 2. Grapple Boarding Deck Combat & Capture
            const gTarget = NavalCombatState.grappleTarget[i];
            if (gTarget !== -1 && gTarget < MAX_ENTITIES && Masks[gTarget] !== 0 && Combat.hp[gTarget] > 0) {
                NavalCombatState.grappleTimer[i] -= ctx.dt;
                if (NavalCombatState.grappleTimer[i] <= 0) {
                    NavalCombatState.grappleTarget[i] = -1;
                } else {
                    // Lock position
                    Transform.x[gTarget] = Transform.x[i] + (Transform.x[gTarget] > Transform.x[i] ? 35 : -35);
                    Transform.y[gTarget] = Transform.y[i] + (Transform.y[gTarget] > Transform.y[i] ? 15 : -15);
                    
                    // Boarding crew assault (deal 25 deck damage / sec)
                    if (simulationRandom() < 0.25) {
                        const boardDmg = 12;
                        Combat.hp[gTarget] -= boardDmg;
                        HitFlashTimer[gTarget] = 0.1;
                        ctx.spawnParticle(Transform.x[gTarget], Transform.y[gTarget], 0xef4444, 3, 0.4, (simulationRandom() - 0.5) * 40, -20);
                        
                        if (Combat.hp[gTarget] <= 0) {
                            // Captured Ship!
                            Faction[gTarget] = Faction[i];
                            Combat.hp[gTarget] = Math.round(Combat.maxHp[gTarget] * 0.45); // Restored to 45% hull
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

                                // Beachhead Momentum Buff (+30% move speed and +4 armor cover for 6s)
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

            // --- CAPTURABLE OUTPOSTS (UnitType 106) ---
            if (UnitType[i] === 106 && Combat.hp[i] > 0) {
                const ox = Transform.x[i];
                const oy = Transform.y[i];
                let playerCount = 0;
                let aiCount = 0;

                const qBuf = acquireQueryBuffer();
                try {
                    const qCount = queryGridInto(ctx.grid, ox, oy, 95, qBuf);
                    for (let qi = 0; qi < qCount; qi++) {
                        const n = qBuf[qi];
                        if (n !== i && (Masks[n] & ComponentMask.Combat) !== 0 && Combat.hp[n] > 0 && UnitType[n] !== 3 && UnitType[n] !== 14) {
                            const dSq = (Transform.x[n] - ox) ** 2 + (Transform.y[n] - oy) ** 2;
                            if (dSq <= 90 * 90) {
                                if (Faction[n] === 0) playerCount++;
                                else if (Faction[n] === 1) aiCount++;
                            }
                        }
                    }
                } finally {
                    releaseQueryBuffer();
                }

                // If only one faction is present in the capture zone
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
                    // Decay capture progress if abandoned
                    if (OutpostState.captureProgress[i] > 0) {
                        OutpostState.captureProgress[i] = Math.max(0, OutpostState.captureProgress[i] - ctx.dt * 0.5);
                    }
                }

                // Territorial Resource Income
                const ctrl = OutpostState.controllingFaction[i];
                if (ctrl === 0 || ctrl === 1) {
                    OutpostState.incomeTimer[i] -= ctx.dt;
                    if (OutpostState.incomeTimer[i] <= 0) {
                        OutpostState.incomeTimer[i] = 1.0;
                        if (ctrl === 0) {
                            ctx.addResource(3, 0); // +3 Gold
                            ctx.addResource(2, 2); // +2 Stone
                            ctx.spawnParticle(ox, oy - 15, 0xfbbf24, 2, 0.4, 0, -15);
                        } else if (ctrl === 1) {
                            ctx.addResourceAI(3, 0);
                            ctx.addResourceAI(2, 2);
                        }
                    }
                }
            }
            
            if (Combat.hp[i] <= 0 && hasCombat && !isProjectile && !isExplosiveProjectile) {
                const uT = UnitType[i];
                const uX = Transform.x[i];
                const uY = Transform.y[i];
                const fac = Faction[i];

                // Mythic World Boss Relic Drops
                if (uT === 92) { // Mountain Titan
                    GroundItems.push({ id: Math.floor(simulationRandom() * 1000000), itemId: 'relic_titan_heart', x: uX, y: uY, life: 300, maxLife: 300, bounceOffset: 0 });
                    ctx.spawnDamageText(uX, uY - 35, "❤️ TITAN'S HEART DROPPED!", false, 0xef4444);
                    if (ctx.effectManager) ctx.effectManager.addBeam(uX, uY - 300, uX, uY, 0xef4444, 0xffffff, 2.0, 45);
                    ctx.audio.playSpatial('alert', uX, uY, 0, 0);
                } else if (uT === 93) { // Dragon Broodmother
                    GroundItems.push({ id: Math.floor(simulationRandom() * 1000000), itemId: 'relic_broodmother_eye', x: uX, y: uY, life: 300, maxLife: 300, bounceOffset: 0 });
                    ctx.spawnDamageText(uX, uY - 35, "👁️ BROODMOTHER'S EYE DROPPED!", false, 0xf97316);
                    if (ctx.effectManager) ctx.effectManager.addBeam(uX, uY - 300, uX, uY, 0xf97316, 0xffffff, 2.0, 45);
                    ctx.audio.playSpatial('alert', uX, uY, 0, 0);
                } else if (uT === 94) { // Sea Leviathan
                    GroundItems.push({ id: Math.floor(simulationRandom() * 1000000), itemId: 'relic_leviathan_trident', x: uX, y: uY, life: 300, maxLife: 300, bounceOffset: 0 });
                    ctx.spawnDamageText(uX, uY - 35, "🔱 LEVIATHAN'S TRIDENT DROPPED!", false, 0x06b6d4);
                    if (ctx.effectManager) ctx.effectManager.addBeam(uX, uY - 300, uX, uY, 0x06b6d4, 0xffffff, 2.0, 45);
                    ctx.audio.playSpatial('alert', uX, uY, 0, 0);
                } else if (uT === 89) { // Dragon Whelp / Phoenix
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
                    continue;
                }

                // Caravan ambush: the loot is paid once, as the plunder chest that
                // EconomyManager.onCaravanDestroyed drops from Game.destroyEntity.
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
                        const qCount = queryGridInto(ctx.grid, cx, cy, 80, qBuf);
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
                        const qCount = queryGridInto(ctx.grid, bx, by, 50, qBuf);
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
                    continue;
                }

                // Combat Glory Favor Bounty (Kill Rewards)
                const killerFaction = fac === 0 ? 1 : 0;
                let favorGain = 5;
                if ((Masks[i] & ComponentMask.Hero) !== 0) favorGain = 40;
                else if (Combat.maxHp[i] >= 800 || uT >= 90) favorGain = 20;

                if (killerFaction === 0 && ctx.addFavor) ctx.addFavor(favorGain);
                else if (killerFaction === 1 && ctx.addFavorAI) ctx.addFavorAI(favorGain);

                tryResurrect(i); ctx.destroyEntity(i); continue;
            }

            // --- EPIC WORLD BOSS STATE MACHINE & TELEGRAPHED ABILITIES ---
            if (WorldBossState.isWorldBoss[i] === 1 && Combat.hp[i] > 0) {
                const curHp = Combat.hp[i];
                const maxHp = Combat.maxHp[i];
                const bx = Transform.x[i];
                const by = Transform.y[i];
                const ut = UnitType[i];

                // 1. Phase 2 Transition (at 66% HP)
                if (curHp <= maxHp * 0.66 && WorldBossState.phase[i] === 1) {
                    WorldBossState.phase[i] = 2;
                    WorldBossState.transitionTimer[i] = 12.0; // 12s untargetable phase
                    if ((ctx as any).combatManager) {
                        for (let s = 0; s < 4; s++) {
                            const ox = (simulationRandom() - 0.5) * 80;
                            const oy = (simulationRandom() - 0.5) * 80;
                            if (ut === 155) (ctx as any).combatManager.spawnFireWhelp(bx + ox, by + oy, i);
                            else if (ut === 156) (ctx as any).combatManager.spawnCrushingTentacle(bx + ox, by + oy, i);
                            else (ctx as any).combatManager.spawnVoidling(bx + ox, by + oy, i);
                        }
                    }
                    if (ctx.effectManager) {
                        ctx.effectManager.addShockwave(bx, by, 150, 0xfbbf24, 0.8, 8, 0.4);
                        ctx.effectManager.addBeam(bx, by - 250, bx, by, 0xfbbf24, 0xffffff, 1.0, 30);
                    }
                    if (ctx.cameraShake) ctx.cameraShake(14);
                    ctx.spawnDamageText(bx, by - 45, '⚠️ PHASE 2: ADDS SPAWNED & UNTARGETABLE SURGE!', true, 0xfbbf24);
                }

                // 2. Phase 3 Transition / Soft Enrage (at 33% HP)
                if (curHp <= maxHp * 0.33 && WorldBossState.phase[i] === 2 && WorldBossState.transitionTimer[i] <= 0 && WorldBossState.isEnraged[i] === 0) {
                    WorldBossState.phase[i] = 3;
                    WorldBossState.isEnraged[i] = 1;
                    Combat.damage[i] += 25;
                    if (ctx.effectManager) {
                        ctx.effectManager.addShockwave(bx, by, 200, 0xef4444, 1.0, 10, 0.5);
                        ctx.effectManager.addMagicRune(bx, by, 80, 0xef4444, 'circle', 4.0);
                    }
                    if (ctx.cameraShake) ctx.cameraShake(20);
                    ctx.spawnDamageText(bx, by - 45, '💀 PHASE 3: SOFT ENRAGE & BLOODLUST (+25 Dmg)!', true, 0xef4444);
                }

                // 3. Phase 2 Untargetable Countdown
                if (WorldBossState.transitionTimer[i] > 0) {
                    WorldBossState.transitionTimer[i] -= ctx.dt;
                }

                // 4. Ability Cooldown & Telegraph Initiation
                if (WorldBossState.abilityCooldown[i] > 0) {
                    WorldBossState.abilityCooldown[i] -= ctx.dt;
                } else if (WorldBossState.telegraphTimer[i] <= 0) {
                    // Choose random nearby target for telegraph attack
                    let targetX = bx;
                    let targetY = by;
                    const qBuf = acquireQueryBuffer();
                    try {
                        const qCount = queryGridInto(ctx.grid, bx, by, 220, qBuf);
                        for (let qi = 0; qi < qCount; qi++) {
                            const f = qBuf[qi];
                            if (Faction[f] !== 2 && (Masks[f] & ComponentMask.Combat) !== 0 && Combat.hp[f] > 0) {
                                targetX = Transform.x[f];
                                targetY = Transform.y[f];
                                break;
                            }
                        }
                    } finally {
                        releaseQueryBuffer();
                    }

                    WorldBossState.telegraphType[i] = ut === 155 ? 1 : (ut === 156 ? 2 : 3);
                    WorldBossState.telegraphTimer[i] = 2.0; // 2s telegraph window
                    WorldBossState.telegraphX[i] = targetX;
                    WorldBossState.telegraphY[i] = targetY;
                    WorldBossState.telegraphRadius[i] = 110;
                    WorldBossState.abilityCooldown[i] = 8.0;
                }

                // 5. Telegraph Detonation
                if (WorldBossState.telegraphTimer[i] > 0) {
                    WorldBossState.telegraphTimer[i] -= ctx.dt;
                    if (WorldBossState.telegraphTimer[i] <= 0) {
                        const tx = WorldBossState.telegraphX[i];
                        const ty = WorldBossState.telegraphY[i];
                        const trad = WorldBossState.telegraphRadius[i];
                        const tType = WorldBossState.telegraphType[i];

                        // Deal AoE Damage to units caught in telegraph
                        const qBuf = acquireQueryBuffer();
                        try {
                            const qCount = queryGridInto(ctx.grid, tx, ty, trad, qBuf);
                            for (let qi = 0; qi < qCount; qi++) {
                                const c = qBuf[qi];
                                if (Faction[c] !== 2 && (Masks[c] & ComponentMask.Combat) !== 0 && Combat.hp[c] > 0) {
                                    Combat.hp[c] -= 140;
                                    HitFlashTimer[c] = 0.2;
                                    ctx.spawnDamageText(Transform.x[c], Transform.y[c], '-140 Boss Blast!', Faction[c] === 0, 0xef4444);
                                    if (Combat.hp[c] <= 0) handleEntityDeath(c, 2);
                                }
                            }
                        } finally {
                            releaseQueryBuffer();
                        }

                        // Spawn persistent Hazard Aura
                        const hType = tType === 1 ? 'magma' : (tType === 2 ? 'whirlpool' : 'void_rift');
                        ActiveHazardAuras.push({
                            x: tx,
                            y: ty,
                            radius: trad * 0.9,
                            dps: 30,
                            life: 10.0,
                            maxLife: 10.0,
                            type: hType
                        });

                        if (ctx.effectManager) {
                            const blastCol = tType === 1 ? 0xef4444 : (tType === 2 ? 0x06b6d4 : 0xa855f7);
                            ctx.effectManager.addShockwave(tx, ty, trad, blastCol, 0.7, 6, 0.3);
                        }
                        if (ctx.cameraShake) ctx.cameraShake(10);
                        WorldBossState.telegraphTimer[i] = 0;
                    }
                }
            }
            
            const isStunned = (BuffType[i] === 4 && BuffTimer[i] > 0) || StatusEffects.stunTimer[i] > 0;
            const isOrc = (Faction[i] === 0 && ctx.playerFaction === 'Orcs') || (Faction[i] === 1 && ctx.playerFaction === 'Humans');
            
            if (isStunned) {
                // If stunned, decrement cooldowns but skip attacking
                if (Combat.attackCooldown[i] > 0) Combat.attackCooldown[i] -= ctx.dt;
                continue;
            }

            let heroCdMult = 1.5;
            const hasHeroicMastery = Faction[i] === 0 && (ctx as any).boonManager?.hasBoon('heroic_mastery');
            if (hasHeroicMastery) {
                const hmStacks = (ctx as any).boonManager.getStack('heroic_mastery');
                heroCdMult *= (1 + 0.35 * hmStacks);
            }

            if (isKing) {
                if (HeroCooldowns.battleCry[i] > 0) HeroCooldowns.battleCry[i] -= ctx.dt * heroCdMult;
                if (HeroCooldowns.meteor[i] > 0) HeroCooldowns.meteor[i] -= ctx.dt * heroCdMult;
                if (HeroCooldowns.reinforce[i] > 0) HeroCooldowns.reinforce[i] -= ctx.dt * heroCdMult;
                
                const kingAuraRadius = hasHeroicMastery ? 400 : 250;
                const kingHealRate = hasHeroicMastery ? 12 : 5;
                const qBuf = acquireQueryBuffer();
                try {
                    const qCount = queryGridInto(ctx.grid, Transform.x[i], Transform.y[i], kingAuraRadius, qBuf);
                    for (let qi = 0; qi < qCount; qi++) {
                        const n = qBuf[qi];
                        if (Faction[n] === Faction[i] && n !== i && (Masks[n] & ComponentMask.Combat) !== 0) {
                            if (Combat.hp[n] < Combat.maxHp[n]) {
                                Combat.hp[n] += kingHealRate * ctx.dt;
                                if (Combat.hp[n] > Combat.maxHp[n]) Combat.hp[n] = Combat.maxHp[n];
                            }
                        }
                    }
                } finally {
                    releaseQueryBuffer();
                }
            } else if (UnitType[i] === 21) {
                if (HeroCooldowns.heal[i] > 0) HeroCooldowns.heal[i] -= ctx.dt * heroCdMult;
                if (HeroCooldowns.smite[i] > 0) HeroCooldowns.smite[i] -= ctx.dt * heroCdMult;
            }

            // Roguelike Boon: Avatar of Wrath
            if ((isKing || UnitType[i] === 21) && Faction[i] === 0 && (ctx as any).boonManager?.hasBoon('avatar_of_wrath')) {
                if (Combat.hp[i] > 0 && Combat.hp[i] <= Combat.maxHp[i] * 0.35 && BuffTimer[i] <= 0) {
                    BuffType[i] = 1; // Invulnerable
                    BuffTimer[i] = 6.0;
                    ctx.spawnDamageText(Transform.x[i], Transform.y[i] - 30, '⚡ AVATAR OF WRATH!', false, 0xfacc15);
                    if (ctx.cameraShake) ctx.cameraShake(8);
                }
            } else if (UnitType[i] === 28) {
                if (HeroCooldowns.fireball[i] > 0) HeroCooldowns.fireball[i] -= ctx.dt * 1.5;
                if (HeroCooldowns.blizzard[i] > 0) HeroCooldowns.blizzard[i] -= ctx.dt * 1.5;
            } else if (UnitType[i] === 34) { // Stormseer
                if (HeroCooldowns.chainLightning[i] > 0) HeroCooldowns.chainLightning[i] -= ctx.dt * 1.5;
                if (HeroCooldowns.feralSpirit[i] > 0) HeroCooldowns.feralSpirit[i] -= ctx.dt * 1.5;
            } else if (UnitType[i] === 36) { // Grave Knight
                if (HeroCooldowns.deathCoil[i] > 0) HeroCooldowns.deathCoil[i] -= ctx.dt * 1.5;
                if (HeroCooldowns.animateDead[i] > 0) HeroCooldowns.animateDead[i] -= ctx.dt * 1.5;
                if (HeroCooldowns.deathPact[i] > 0) HeroCooldowns.deathPact[i] -= ctx.dt * 1.5;
            } else if (UnitType[i] === 37) { // Rimecaller
                if (HeroCooldowns.frostNova[i] > 0) HeroCooldowns.frostNova[i] -= ctx.dt * 1.5;
                if (HeroCooldowns.frostArmor[i] > 0) HeroCooldowns.frostArmor[i] -= ctx.dt * 1.5;
                if (HeroCooldowns.deathAndDecay[i] > 0) HeroCooldowns.deathAndDecay[i] -= ctx.dt * 1.5;
                if (HeroCooldowns.darkRitual[i] > 0) HeroCooldowns.darkRitual[i] -= ctx.dt * 1.5;
            }

            // --- NEUTRAL LANDMARKS (Faction 3) ---
            if (Faction[i] === 3) {
                if (UnitType[i] === 95) { // Wellspring of Vigor (+25 HP/s aura)
                    const qBuf = acquireQueryBuffer();
                    try {
                        const qCount = queryGridInto(ctx.grid, Transform.x[i], Transform.y[i], 200, qBuf);
                        for (let qi = 0; qi < qCount; qi++) {
                            const fn = qBuf[qi];
                            if ((Masks[fn] & ComponentMask.Combat) !== 0 && Combat.hp[fn] > 0 && Combat.hp[fn] < Combat.maxHp[fn]) {
                                Combat.hp[fn] = Math.min(Combat.maxHp[fn], Combat.hp[fn] + 25 * ctx.dt);
                                if (simulationRandom() < 0.05) ctx.spawnParticle(Transform.x[fn], Transform.y[fn], 0x22c55e, 2, 0.4, 0, -20);
                            }
                        }
                    } finally {
                        releaseQueryBuffer();
                    }
                } else if (UnitType[i] === 96) { // Wellspring of Aether (cooldown acceleration aura)
                    const qBuf = acquireQueryBuffer();
                    try {
                        const qCount = queryGridInto(ctx.grid, Transform.x[i], Transform.y[i], 200, qBuf);
                        for (let qi = 0; qi < qCount; qi++) {
                            const mn = qBuf[qi];
                            if ((Masks[mn] & ComponentMask.Combat) !== 0) {
                                if (HeroCooldowns.battleCry[mn] > 0) HeroCooldowns.battleCry[mn] -= 2.0 * ctx.dt;
                                if (HeroCooldowns.meteor[mn] > 0) HeroCooldowns.meteor[mn] -= 2.0 * ctx.dt;
                                if (HeroCooldowns.reinforce[mn] > 0) HeroCooldowns.reinforce[mn] -= 2.0 * ctx.dt;
                                if (HeroCooldowns.deathCoil[mn] > 0) HeroCooldowns.deathCoil[mn] -= 2.0 * ctx.dt;
                                if (HeroCooldowns.animateDead[mn] > 0) HeroCooldowns.animateDead[mn] -= 2.0 * ctx.dt;
                                if (HeroCooldowns.chainLightning[mn] > 0) HeroCooldowns.chainLightning[mn] -= 2.0 * ctx.dt;
                                if (HeroCooldowns.feralSpirit[mn] > 0) HeroCooldowns.feralSpirit[mn] -= 2.0 * ctx.dt;
                                if (HeroCooldowns.frostNova[mn] > 0) HeroCooldowns.frostNova[mn] -= 2.0 * ctx.dt;
                                if (simulationRandom() < 0.05) ctx.spawnParticle(Transform.x[mn], Transform.y[mn], 0x38bdf8, 2, 0.4, 0, -20);
                            }
                        }
                    } finally {
                        releaseQueryBuffer();
                    }
                } else if (UnitType[i] === 97) { // Gearling Merchant (ambient shop sparkles)
                    if (simulationRandom() < 0.04) ctx.spawnParticle(Transform.x[i], Transform.y[i] - 10, 0xfbbf24, 2, 0.5, (simulationRandom()-0.5)*15, -15);
                }
                continue; // Landmarks never fight or take normal combat actions
            }

            // --- NEUTRAL CREEP CAMPS & WORLD BOSSES (Faction 2) ---
            if (Faction[i] === 2) {
                const isNight = ctx.darkness > 0.4;
                const isWorldBoss = UnitType[i] === 92 || UnitType[i] === 93 || UnitType[i] === 94;

                // Nighttime sleep for standard creeps
                if (isNight && !isWorldBoss && Combat.hp[i] >= Combat.maxHp[i]) {
                    CreepState.isSleeping[i] = 1;
                } else if (!isNight) {
                    CreepState.isSleeping[i] = 0;
                }

                // Leash back check
                const spawnX = CreepState.spawnX[i] || Transform.x[i];
                const spawnY = CreepState.spawnY[i] || Transform.y[i];
                const maxLeash = CreepState.leashDist[i] || 380;
                const curDistSq = (Transform.x[i] - spawnX) ** 2 + (Transform.y[i] - spawnY) ** 2;

                if (curDistSq > maxLeash * maxLeash) {
                    CreepState.isLeashing[i] = 1;
                }

                if (CreepState.isLeashing[i] === 1) {
                    const ldx = spawnX - Transform.x[i];
                    const ldy = spawnY - Transform.y[i];
                    const ldist = Math.sqrt(ldx * ldx + ldy * ldy);
                    if (ldist < 25) {
                        CreepState.isLeashing[i] = 0;
                        Transform.x[i] = spawnX;
                        Transform.y[i] = spawnY;
                    } else {
                        Transform.x[i] += (ldx / ldist) * 90 * ctx.dt;
                        Transform.y[i] += (ldy / ldist) * 90 * ctx.dt;
                        Combat.hp[i] = Math.min(Combat.maxHp[i], Combat.hp[i] + 60 * ctx.dt);
                        if (simulationRandom() < 0.1) ctx.spawnParticle(Transform.x[i], Transform.y[i], 0x22c55e, 2, 0.4, 0, -20);
                        continue; // Do not acquire targets while leashing back
                    }
                }

                if (CreepState.isSleeping[i] === 1 && Combat.hp[i] >= Combat.maxHp[i]) {
                    if (simulationRandom() < 0.02) ctx.spawnParticle(Transform.x[i], Transform.y[i] - 15, 0x93c5fd, 2, 0.6, 5, -15);
                    continue; // Sleeping creeps don't aggro
                }

                // World Boss Active Abilities
                if (isWorldBoss && Combat.hp[i] < Combat.maxHp[i]) {
                    CreepState.bossAbilityTimer[i] -= ctx.dt;
                    if (CreepState.bossAbilityTimer[i] <= 0) {
                        const bx = Transform.x[i];
                        const by = Transform.y[i];
                        if (UnitType[i] === 92) { // Mountain Titan Ground Slam
                            CreepState.bossAbilityTimer[i] = 9.0;
                            ctx.audio.playSpatial('hit', bx, by, 0, 0);
                            ctx.spawnDamageText(bx, by - 30, 'EARTHQUAKE SLAM!', false, 0xd97706);
                            if (ctx.cameraShake) ctx.cameraShake(14);
                            const qBuf = acquireQueryBuffer();
                            try {
                                const qCount = queryGridInto(ctx.grid, bx, by, 250, qBuf);
                                for (let qi = 0; qi < qCount; qi++) {
                                    const p = qBuf[qi];
                                    if ((Masks[p] & ComponentMask.Combat) !== 0 && Faction[p] !== 2 && Faction[p] !== 3 && Combat.hp[p] > 0) {
                                        const d2 = (Transform.x[p] - bx) ** 2 + (Transform.y[p] - by) ** 2;
                                        if (d2 < 250 * 250) {
                                            Combat.hp[p] -= 85;
                                            StatusEffects.stunTimer[p] = 2.5;
                                            ctx.spawnDamageText(Transform.x[p], Transform.y[p], '85 (Stun)', Faction[p] === 0, 0xd97706);
                                        }
                                    }
                                }
                            } finally {
                                releaseQueryBuffer();
                            }
                        } else if (UnitType[i] === 93) { // Dragon Broodmother Fire Breath & Swarm
                            CreepState.bossAbilityTimer[i] = 8.0;
                            ctx.audio.playSpatial('hit', bx, by, 0, 0);
                            ctx.spawnDamageText(bx, by - 30, 'BROOD INFERNO!', false, 0xb91c1c);
                            const qBuf = acquireQueryBuffer();
                            try {
                                const qCount = queryGridInto(ctx.grid, bx, by, 280, qBuf);
                                for (let qi = 0; qi < qCount; qi++) {
                                    const p = qBuf[qi];
                                    if ((Masks[p] & ComponentMask.Combat) !== 0 && Faction[p] !== 2 && Faction[p] !== 3 && Combat.hp[p] > 0) {
                                        const d2 = (Transform.x[p] - bx) ** 2 + (Transform.y[p] - by) ** 2;
                                        if (d2 < 280 * 280) {
                                            Combat.hp[p] -= 75;
                                            StatusEffects.burnTimer[p] = 4.0;
                                            ctx.spawnDamageText(Transform.x[p], Transform.y[p], '75 Burn', Faction[p] === 0, 0xb91c1c);
                                        }
                                    }
                                }
                            } finally {
                                releaseQueryBuffer();
                            }
                            if ((ctx as any).combatManager?.spawnDragonWhelp) {
                                (ctx as any).combatManager.spawnDragonWhelp(2, bx + 30, by + 30, 2);
                                (ctx as any).combatManager.spawnDragonWhelp(2, bx - 30, by + 30, 2);
                            }
                        } else if (UnitType[i] === 94) { // Sea Leviathan Tidal Surge & Whirlpool
                            CreepState.bossAbilityTimer[i] = 8.5;
                            ctx.audio.playSpatial('hit', bx, by, 0, 0);
                            ctx.spawnDamageText(bx, by - 30, 'TIDAL SURGE!', false, 0x0f766e);
                            if (ctx.cameraShake) ctx.cameraShake(10);
                            const qBuf = acquireQueryBuffer();
                            try {
                                const qCount = queryGridInto(ctx.grid, bx, by, 300, qBuf);
                                for (let qi = 0; qi < qCount; qi++) {
                                    const p = qBuf[qi];
                                    if ((Masks[p] & ComponentMask.Combat) !== 0 && Faction[p] !== 2 && Faction[p] !== 3 && Combat.hp[p] > 0) {
                                        const d2 = (Transform.x[p] - bx) ** 2 + (Transform.y[p] - by) ** 2;
                                        if (d2 < 300 * 300) {
                                            Combat.hp[p] -= 100;
                                            StatusEffects.slowTimer[p] = 4.5;
                                            ctx.spawnDamageText(Transform.x[p], Transform.y[p], '100 Slow', Faction[p] === 0, 0x0f766e);
                                        }
                                    }
                                }
                            } finally {
                                releaseQueryBuffer();
                            }
                        }
                    }
                }
            }
            
            if (isProjectile || isExplosiveProjectile) {
                Transform.x[i] += Velocity.x[i] * ctx.dt;
                Transform.y[i] += Velocity.y[i] * ctx.dt;
                Transform.z[i] += Velocity.z[i] * ctx.dt;
                Velocity.z[i] -= 400 * ctx.dt; // Apply gravity

                // Basic particle trail
                if (simulationRandom() < 0.3) {
                    ctx.spawnParticle(Transform.x[i], Transform.y[i] - Transform.z[i], isExplosiveProjectile ? 0xffaa00 : 0xaaaaaa, 2, 0.5, 0, 0);
                }

                let hit = false;
                if (Transform.z[i] <= 0) {
                    Transform.z[i] = 0;
                    
                    const col = Math.floor(Transform.x[i] / ctx.grid.cellSize);
                    const row = Math.floor(Transform.y[i] / ctx.grid.cellSize);
                    
                    for (let r = row - 1; r <= row + 1; r++) {
                        for (let c = col - 1; c <= col + 1; c++) {
                            if (c >= 0 && c < ctx.grid.cols && r >= 0 && r < ctx.grid.rows) {
                                const cellIdx = r * ctx.grid.cols + c;
                                let neighborId = ctx.grid.head[cellIdx];
                                
                                while (neighborId !== -1) {
                                if (neighborId !== i && (Masks[neighborId] & ComponentMask.Combat) !== 0 && Faction[neighborId] !== Faction[i] && UnitType[neighborId] !== 3 && UnitType[neighborId] !== 14) {
                                    const dx = Transform.x[i] - Transform.x[neighborId];
                                    const dy = Transform.y[i] - Transform.y[neighborId];
                                    const distSq = dx * dx + dy * dy;
                                    
                                    if (distSq < 36) { 
                                        const dmg = Combat.damage[i];
                                        const isExplosive = UnitType[i] === 14;
                                        
                                        const damageUnit = (idToDamage: number, damageAmount: number) => {
                                            damageAmount = calculateDamage(damageAmount, Combat.damageType[i], Combat.armorType[idToDamage], idToDamage, i, isExplosive);
                                            if (BuffType[idToDamage] === 1 && BuffTimer[idToDamage] > 0) damageAmount *= 0.5;
                                            if (BuffType[idToDamage] === 2 && BuffTimer[idToDamage] > 0) damageAmount *= 1.2;
                                            const targetIsOrc = (Faction[idToDamage] === 0 && ctx.playerFaction === 'Orcs') || (Faction[idToDamage] === 1 && ctx.playerFaction === 'Humans');
                                            if (!targetIsOrc && UnitType[idToDamage] === 0 && techFor(ctx.tech, Faction[idToDamage]).HumanDefend && Combat.damageType[i] === 1) damageAmount *= 0.5;

                                            // Company of Heroes-Style Directional Micro-Cover Damage Reduction & Suppression
                                            if (ctx.tacticalCoverManager) {
                                                const coverMult = ctx.tacticalCoverManager.getCoverDamageMultiplier(idToDamage, i);
                                                damageAmount *= coverMult;
                                                const suppAmount = isExplosive ? 30 : (UnitType[i] === 231 ? 35 : 12);
                                                ctx.tacticalCoverManager.applySuppression(idToDamage, suppAmount);
                                            }

                                            // Tactical Weather Combat Modifiers
                                            if (ctx.currentWeather === 'Sandstorm' && simulationRandom() < 0.15) {
                                                ctx.spawnDamageText(Transform.x[idToDamage], Transform.y[idToDamage] - 15, 'Miss! (Sandstorm)', false, 0xd97706);
                                                return;
                                            }
                                            if (ctx.currentWeather === 'Rain') {
                                                damageAmount *= 0.75; // -25% projectile impact in heavy downpour
                                            }

                                            damageAmount *= 0.66; // Global pacing adjustment (slower kills)
                                            if (HeroProgression.barrierHp[idToDamage] > 0) {
                                                if (HeroProgression.barrierHp[idToDamage] >= damageAmount) {
                                                    HeroProgression.barrierHp[idToDamage] -= damageAmount;
                                                    ctx.spawnDamageText(Transform.x[idToDamage], Transform.y[idToDamage] - 15, `🛡️ Barrier -${Math.round(damageAmount)}`, false, 0x38bdf8);
                                                    damageAmount = 0;
                                                } else {
                                                    damageAmount -= HeroProgression.barrierHp[idToDamage];
                                                    HeroProgression.barrierHp[idToDamage] = 0;
                                                    ctx.spawnDamageText(Transform.x[idToDamage], Transform.y[idToDamage] - 25, '🛡️ BARRIER BROKEN!', false, 0x38bdf8);
                                                }
                                            }
                                            Combat.hp[idToDamage] -= damageAmount;
                                            
                                            // Status effects
                                            if (UnitType[i] === 14) StatusEffects.burnTimer[idToDamage] = 3.0; // Explosive -> Burn
                                            if (Combat.damageType[i] === 2) {
                                                if (Faction[i] === 1) StatusEffects.poisonTimer[idToDamage] = 5.0; // Undead Magic -> Poison
                                                else StatusEffects.burnTimer[idToDamage] = 4.0; // Human Magic -> Burn
                                            }
                                            if (ctx.currentWeather === 'Rain') {
                                                StatusEffects.burnTimer[idToDamage] = 0; // Torrential rain extinguishes burning
                                            }
                                            if (ctx.currentWeather === 'Blizzard' && StatusEffects.stunTimer[idToDamage] > 0) {
                                                StatusEffects.stunTimer[idToDamage] *= 1.35; // Sub-zero chill extends freezes
                                            }
                                            
                                            HitFlashTimer[idToDamage] = isExplosive ? 0.18 : 0.13;
                                            if (ctx.moraleManager) {
                                                ctx.moraleManager.applyCombatHitMoraleShock(i, idToDamage, damageAmount);
                                            }
                                            
                                            const tDx = Transform.x[idToDamage] - Transform.x[i];
                                            const tDy = Transform.y[idToDamage] - Transform.y[i];
                                            const tDist = Math.sqrt(tDx * tDx + tDy * tDy);
                                            const impactDirX = tDist > 0.1 ? tDx / tDist : (Velocity.x[i] || 1);
                                            const impactDirY = tDist > 0.1 ? tDy / tDist : (Velocity.y[i] || 0);
                                            spawnImpactSparks(Transform.x[idToDamage], Transform.y[idToDamage], impactDirX, impactDirY, Combat.damageType[i], isExplosive);
                                            if (tDist > 0.1 && !isStaticStructure(UnitType[idToDamage])) {
                                                Transform.x[idToDamage] += (tDx / tDist) * 5;
                                                Transform.y[idToDamage] += (tDy / tDist) * 5;
                                            }

                                            ctx.spawnDamageText(Transform.x[idToDamage], Transform.y[idToDamage], damageAmount, Faction[idToDamage] === 0);
                                            if (Faction[idToDamage] === 0) {
                                                ctx.onAttackAlert?.(Transform.x[idToDamage], Transform.y[idToDamage]);
                                            }
                                            
                                            if (Combat.hp[idToDamage] <= 0) {
                                                handleEntityDeath(idToDamage, Faction[i], ProjectileOwner[i]);
                                            }
                                        };
                                        
                                        if (isExplosive) {
                                            const qBuf = acquireQueryBuffer();
                                            try {
                                                const qCount = queryGridInto(ctx.grid, Transform.x[i], Transform.y[i], 100, qBuf);
                                                for (let qi = 0; qi < qCount; qi++) {
                                                    const j = qBuf[qi];
                                                    if (j !== i && (Masks[j] & ComponentMask.Combat) !== 0 && Faction[j] !== Faction[i] && UnitType[j] !== 3 && UnitType[j] !== 14) {
                                                        const ddx = Transform.x[i] - Transform.x[j];
                                                        const ddy = Transform.y[i] - Transform.y[j];
                                                        if (ddx * ddx + ddy * ddy < 10000) { 
                                                            damageUnit(j, dmg);
                                                        }
                                                    }
                                                }
                                            } finally {
                                                releaseQueryBuffer();
                                            }
                                        } else {
                                            damageUnit(neighborId, dmg);

                                            // Roguelike Boon: Siege Fortification (Explosive Tower/Ranged Projectiles)
                                            if (Faction[i] === 0 && (ctx as any).boonManager?.hasBoon('siege_fortification')) {
                                                const sStacks = (ctx as any).boonManager.getStack('siege_fortification');
                                                const splashDmg = 30 + 15 * (sStacks - 1);
                                                const tx = Transform.x[i];
                                                const ty = Transform.y[i];
                                                const qBuf = acquireQueryBuffer();
                                                try {
                                                    const qCount = queryGridInto(ctx.grid, tx, ty, 60, qBuf);
                                                    for (let qi = 0; qi < qCount; qi++) {
                                                        const j = qBuf[qi];
                                                        if (j !== i && j !== neighborId && (Masks[j] & ComponentMask.Combat) !== 0 && Faction[j] !== Faction[i] && UnitType[j] !== 3 && UnitType[j] !== 14) {
                                                            const ddx = tx - Transform.x[j];
                                                            const ddy = ty - Transform.y[j];
                                                            if (ddx * ddx + ddy * ddy <= 3600) { // 60px radius
                                                                damageUnit(j, splashDmg);
                                                            }
                                                        }
                                                    }
                                                } finally {
                                                    releaseQueryBuffer();
                                                }
                                                for (let p = 0; p < 12; p++) {
                                                    ctx.spawnParticle(tx, ty, 0xff7700, 3, 0.4, (simulationRandom()-0.5)*120, (simulationRandom()-0.5)*120);
                                                }
                                            }

                                            // Roguelike Boon: Chain Lightning (Ranged proc)
                                            if (Faction[i] === 0 && (ctx as any).boonManager?.hasBoon('chain_lightning')) {
                                                const cStacks = (ctx as any).boonManager.getStack('chain_lightning');
                                                const cChance = 0.25 + 0.15 * (cStacks - 1);
                                                if (simulationRandom() < cChance) {
                                                    const tx = Transform.x[neighborId];
                                                    const ty = Transform.y[neighborId];
                                                    ctx.spawnDamageText(tx, ty - 20, '⚡ CHAIN LIGHTNING!', false, 0x38bdf8);
                                                    const qBuf = acquireQueryBuffer();
                                                    try {
                                                        const qCount = queryGridInto(ctx.grid, tx, ty, 150, qBuf);
                                                        let zaps = 0;
                                                        for (let qi = 0; qi < qCount; qi++) {
                                                            const cn = qBuf[qi];
                                                            if (cn !== neighborId && cn !== i && (Masks[cn] & ComponentMask.Combat) !== 0 && Faction[cn] !== Faction[i] && Combat.hp[cn] > 0) {
                                                                Combat.hp[cn] -= 35;
                                                                HitFlashTimer[cn] = 0.1;
                                                                ctx.spawnDamageText(Transform.x[cn], Transform.y[cn], '35', Faction[cn] === 0, 0x38bdf8);
                                                                for (let p = 0; p < 6; p++) ctx.spawnParticle(Transform.x[cn], Transform.y[cn], 0x38bdf8, 3, 0.4, (simulationRandom()-0.5)*50, (simulationRandom()-0.5)*50);
                                                                if (Combat.hp[cn] <= 0) handleEntityDeath(cn, 0);
                                                                zaps++;
                                                                if (zaps >= 3) break;
                                                            }
                                                        }
                                                    } finally {
                                                        releaseQueryBuffer();
                                                    }
                                                }
                                            }
                                        }

                                        ctx.audio.playSpatial('hit', Transform.x[i], Transform.y[i], (-ctx.camera.x + window.innerWidth / 2) / ctx.camera.scale, (-ctx.camera.y + window.innerHeight / 2) / ctx.camera.scale);
                                        
                                        const pCount = isExplosive ? 40 : 5;
                                        const pColor = isExplosive ? 0xffaa00 : 0xffff00;
                                        for(let p = 0; p < pCount; p++) {
                                            ctx.spawnParticle(Transform.x[i], Transform.y[i], pColor, isExplosive ? 4 : 2, isExplosive ? 0.6 : 0.3, (simulationRandom()-0.5)*(isExplosive ? 200 : 100), (simulationRandom()-0.5)*(isExplosive ? 200 : 100));
                                        }
                                        hit = true;
                                        break;
                                    }
                                }
                                neighborId = ctx.grid.next[neighborId];
                            }
                        }
                        if (hit) break;
                    }
                    if (hit) break;
                }
                
                    // Projectile missed everything but hit the ground, so it should be destroyed
                    if (!hit && isExplosiveProjectile) {
                        // Explode anyway!
                        const dmg = Combat.damage[i];
                        const qBuf = acquireQueryBuffer();
                        try {
                            const qCount = queryGridInto(ctx.grid, Transform.x[i], Transform.y[i], 100, qBuf);
                            for (let qi = 0; qi < qCount; qi++) {
                                const j = qBuf[qi];
                                if (j !== i && (Masks[j] & ComponentMask.Combat) !== 0 && Faction[j] !== Faction[i] && UnitType[j] !== 3 && UnitType[j] !== 14) {
                                    const ddx = Transform.x[i] - Transform.x[j];
                                    const ddy = Transform.y[i] - Transform.y[j];
                                    if (ddx * ddx + ddy * ddy < 10000) { 
                                        let damageAmount = calculateDamage(dmg, Combat.damageType[i], Combat.armorType[j], j, i, true);
                                        Combat.hp[j] -= damageAmount;
                                        ctx.spawnDamageText(Transform.x[j], Transform.y[j], damageAmount, Faction[j] === 0);
                                        // Full death path: game over, corpses, XP and bounty.
                                        if (Combat.hp[j] <= 0) handleEntityDeath(j, Faction[i]);
                                    }
                                }
                            }
                        } finally {
                            releaseQueryBuffer();
                        }
                        const pCount = 40;
                        const pColor = 0xffaa00;
                        for(let p = 0; p < pCount; p++) {
                            ctx.spawnParticle(Transform.x[i], Transform.y[i], pColor, 4, 0.6, (simulationRandom()-0.5)*200, (simulationRandom()-0.5)*200);
                        }
                        ctx.audio.playSpatial('hit', Transform.x[i], Transform.y[i], (-ctx.camera.x + window.innerWidth / 2) / ctx.camera.scale, (-ctx.camera.y + window.innerHeight / 2) / ctx.camera.scale);
                    }
                } // End of Transform.z <= 0

                if (hit || Transform.z[i] <= 0 || Transform.x[i] < -100 || Transform.x[i] > 3000 || Transform.y[i] < -100 || Transform.y[i] > 3000) {
                    ctx.destroyEntity(i); 
                }
                continue; 
            }

            if (GarrisonedIn[i] !== -1) continue; // Garrisoned inside a building or transport
            if (!hasCombat) continue;
            // Passive units and buildings under construction skip the rest of the loop,
            // so the death sweep further down never sees them: resolve their death here.
            if (Combat.hp[i] <= 0 && (UnitStance[i] === 2 || ConstructionProgress[i] > 0)) {
                handleEntityDeath(i, -1);
                continue;
            }
            if (UnitStance[i] === 2) continue; // Passive units do not attack
            if (ConstructionProgress[i] > 0) continue; // Building under construction
            if (MaterializeTimer[i] > 0) continue; // Summoned / hired unit still forming
            
            let targetEnemy = -1;
            let targetScore = -Infinity;

            const searchRadius = Math.max(150, Combat.attackRange[i]);
            const myType = UnitType[i];
            const myFaction = Faction[i];
            const myLayer = UnitLayer[i];
            const myX = Transform.x[i];
            const myY = Transform.y[i];
            const amIFlyer = isFlyingType(myType);
            const amIRanged = Combat.attackRange[i] > 30 || isRangedOrTowerType(myType);
            const isSiegeWeapon = myType === 26 || myType === 27;
            const napActive = MajorDiplomacy.napTimer > 0;
            const kiteThreshSq = (Combat.attackRange[i] * 0.65) * (Combat.attackRange[i] * 0.65);

            const targetBuf = acquireQueryBuffer();
            try {
                const nCount = queryGridInto(ctx.grid, myX, myY, searchRadius, targetBuf);
                for (let ni = 0; ni < nCount; ni++) {
                    const neighborId = targetBuf[ni];
                    const nType = UnitType[neighborId];
                    const nFac = Faction[neighborId];
                    if (neighborId !== i && UnitLayer[neighborId] === myLayer && nType !== 3 && nType !== 14 && nType !== 55 && nFac !== myFaction && nFac !== 3 && Combat.hp[neighborId] > 0 && (Masks[neighborId] & ComponentMask.Combat) !== 0) {
                        if (napActive && ((myFaction === 0 && nFac === 1) || (myFaction === 1 && nFac === 0))) continue; // Non-Aggression Pact active!
                        if (GarrisonedIn[neighborId] !== -1) continue; // Cannot directly hit garrisoned passenger

                        const dx = myX - Transform.x[neighborId];
                        const dy = myY - Transform.y[neighborId];
                        const distSq = dx * dx + dy * dy;

                        // Creeps only aggro if enemy enters their 250px camp zone
                        if (myFaction === 2 && distSq > 250 * 250) continue;

                        if (isFlyingType(nType) && !amIFlyer && !amIRanged) continue; // Melee cannot attack flyers
                        if (isSiegeWeapon && !isBuildingType(nType)) continue; // Siege weapons ONLY attack buildings
                        
                        let score = -distSq * 0.1;
                        score += getTargetPriorityScore(myType, nType) * 10000;

                        // Focus-fire low HP units
                        const tHpRatio = Combat.hp[neighborId] / (Combat.maxHp[neighborId] || 1);
                        if (tHpRatio < 0.25) score += 35000;
                        else if (tHpRatio < 0.50) score += 18000;

                        // High-threat priority (O(1) typed-array bitmask lookup, zero allocations)
                        if (isHeroTargetType(nType)) score += 25000;
                        if (isCasterOrHealerType(nType)) score += 20000;

                        // Ranged units kiting trigger when enemy melee is too close during attack cooldown
                        if (amIRanged && Combat.attackCooldown[i] > 0.2 && distSq < kiteThreshSq) {
                            TacticalMicroState.kiteTimer[i] = 0.5;
                            const kDist = Math.hypot(dx, dy) || 1;
                            TacticalMicroState.kiteDirX[i] = dx / kDist;
                            TacticalMicroState.kiteDirY[i] = dy / kDist;
                        }

                        if (score > targetScore) {
                            targetScore = score;
                            targetEnemy = neighborId;
                        }
                    }
                }
            } finally {
                releaseQueryBuffer();
            }

            if (targetEnemy !== -1) {
                const dx = Transform.x[targetEnemy] - Transform.x[i];
                const dy = Transform.y[targetEnemy] - Transform.y[i];
                const distSq = dx * dx + dy * dy;

                let effectiveRange = Combat.attackRange[i];
                if ((UnitType[i] === 4 || UnitType[i] === 45 || UnitType[i] === 10) && techFor(ctx.tech, Faction[i]).ArrowSlits) {
                    effectiveRange += 30;
                }
                if ((UnitType[i] === 47 || UnitType[i] === 48 || UnitType[i] === 56 || UnitType[i] === 58) && techFor(ctx.tech, Faction[i]).HeavyBroadsides) {
                    effectiveRange += 40;
                }

                const rangeSq = effectiveRange * effectiveRange;

                if (distSq <= rangeSq) {
                    const isDefStructure = UnitType[i] === 152 || (UnitType[i] >= 205 && UnitType[i] <= 208) || (UnitType[i] >= 215 && UnitType[i] <= 221);
                    if (isDefStructure && ctx.powerManager && ctx.powerManager.isDefenseOffline(Faction[i])) {
                        continue;
                    }
                    if (Combat.attackCooldown[i] <= 0) {
                        if (Combat.attackRange[i] <= 25) {
                            const baseDmg = Combat.damage[i];
                            const upgradeBonus = ((Faction[i] === 0 ? 0 : ctx.aiUpgradeMelee) + techFor(ctx.tech, Faction[i]).Melee);
                            let dmg = baseDmg + ((UnitType[i] === 0 || UnitType[i] === 8 || UnitType[i] === 12 || UnitType[i] === 15) ? upgradeBonus : 0);
                            
                            const isUndead = (Faction[i] === 0 && ctx.playerFaction === 'Undead');
                            if (isUndead && ctx.darkness > 0) {
                                dmg *= 1 + (ctx.darkness / 0.6) * 0.2; // Up to 20% boost
                            }
                            
                            if (UnitType[i] === 12 && UnitType[targetEnemy] === 8) {
                                dmg *= 3; 
                            }
                            if (UnitType[i] === 20) { // Giant Zombie
                                dmg *= 3; 
                            }
                            // Buff logic
                            if (BuffType[i] === 2 && BuffTimer[i] > 0) dmg *= 1.5; // Frenzy

                            // Totem Wolf Critical Strike
                            if (UnitType[i] === 35 && simulationRandom() < 0.20) {
                                dmg *= 2.0;
                                ctx.spawnDamageText(Transform.x[targetEnemy], Transform.y[targetEnemy], 'Critical!', false, 0xff0000);
                            }

                            // Submerged Turtle Defense
                            if (StatusEffects.submerged[targetEnemy] === 1) {
                                dmg *= 0.6;
                            }

                            // Dynamic Weather Elemental Modifiers
                            if (ctx.currentWeather === 'Rain' && (UnitType[i] === 2 || UnitType[i] === 17 || UnitType[i] === 42)) {
                                dmg *= 0.75; // -25% arrow damage in heavy downpour
                            }
                            if (ctx.currentWeather === 'Sandstorm' && (UnitType[targetEnemy] === 1 || UnitType[targetEnemy] === 2 || UnitType[targetEnemy] === 41 || UnitType[targetEnemy] === 43)) {
                                if (simulationRandom() < 0.15) {
                                    ctx.spawnDamageText(Transform.x[targetEnemy], Transform.y[targetEnemy], 'Miss (Sandstorm)', false, 0xd97706);
                                    dmg = 0;
                                }
                            }

                            // Ashen Clans Spiked Barricades (Stronghold 76 & Fortress 77 reflect 20% melee damage)
                            if (UnitType[targetEnemy] === 76 || UnitType[targetEnemy] === 77) {
                                const reflectDmg = dmg * 0.20;
                                Combat.hp[i] -= reflectDmg;
                                ctx.spawnDamageText(Transform.x[i], Transform.y[i], `Spiked! -${Math.round(reflectDmg)}`, false, 0xea580c);
                            }

                            // Mountain Titan Spiked Stone Armor (Reflects 25% damage)
                            if (UnitType[targetEnemy] === 92) {
                                const reflectDmg = dmg * 0.25;
                                Combat.hp[i] -= reflectDmg;
                                ctx.spawnDamageText(Transform.x[i], Transform.y[i], `Titan Reflect -${Math.round(reflectDmg)}`, Faction[i] === 0, 0xd97706);
                                if (Combat.hp[i] <= 0) handleEntityDeath(i, Faction[targetEnemy]);
                            }

                            // Hero Lifesteal (Mask of Vampirism / Mask of Death)
                            if ((ctx as any).heroManager && (ctx as any).heroManager.isHero(i)) {
                                const inv = (ctx as any).heroManager.getInventory(i);
                                let lifestealPct = 0;
                                for (const slot of inv) {
                                    if (slot?.itemId === 'mask_vampirism') lifestealPct += 0.15;
                                    if (slot?.itemId === 'mask_of_death') lifestealPct += 0.25;
                                }
                                if (lifestealPct > 0) {
                                    const healAmt = dmg * lifestealPct;
                                    Combat.hp[i] = Math.min(Combat.maxHp[i], Combat.hp[i] + healAmt);
                                    if (simulationRandom() < 0.3) ctx.spawnParticle(Transform.x[i], Transform.y[i], 0x991b1b, 2, 0.4, 0, -15);
                                }
                            }

                            // Abilities
                            if (UnitType[i] === 0 && AbilityCooldown[i] <= 0 && simulationRandom() < 0.2) {
                                if (isOrc) {
                                    BuffType[i] = 2; BuffTimer[i] = 3.0; AbilityCooldown[i] = 10.0;
                                    ctx.spawnDamageText(Transform.x[i], Transform.y[i], 'Frenzy!', false, 0xff0000);
                                } else {
                                    BuffType[i] = 1; BuffTimer[i] = 3.0; AbilityCooldown[i] = 10.0;
                                    ctx.spawnDamageText(Transform.x[i], Transform.y[i], 'Shield Wall!', false, 0xaaaaaa);
                                }
                            }
                            if (UnitType[i] === 8 && AbilityCooldown[i] <= 0 && !isOrc) {
                                dmg *= 3.0; // Charge
                                AbilityCooldown[i] = 5.0;
                                ctx.spawnDamageText(Transform.x[i], Transform.y[i], 'Charge!', false, 0xffff00);
                            }
                            if (UnitType[i] === 12 && isOrc && simulationRandom() < 0.25 && AbilityCooldown[i] <= 0) {
                                BuffType[targetEnemy] = 4; BuffTimer[targetEnemy] = 2.0; AbilityCooldown[i] = 5.0;
                                ctx.spawnDamageText(Transform.x[targetEnemy], Transform.y[targetEnemy], 'Stunned!', false, 0x888888);
                            }

                            // Critical Ambush Strike from Stealth (+100% Critical Damage)
                            if (StealthState.isAmbushReady[i] === 1) {
                                dmg *= 2.0; // 2x Critical damage
                                StealthState.isAmbushReady[i] = 0;
                                StealthState.isStealthed[i] = 0;
                                StealthState.stealthFadeTimer[i] = -2.0; // Break stealth with 2s cooldown
                                ctx.spawnDamageText(Transform.x[targetEnemy], Transform.y[targetEnemy] - 25, '⚡ CRITICAL AMBUSH! (2x)', false, 0xfacc15);
                            }

                            // Paladin Inquisitor (21, Path 2): Holy Smite Damage Amplification (+40%)
                            if (UnitType[i] === 21 && HeroProgression.ascendancyPath[i] === 2) {
                                dmg *= 1.4;
                            }
                            // Grave Knight Blood Reaver (15, Path 1): 30% Vampiric Lifesteal
                            if (UnitType[i] === 15 && HeroProgression.ascendancyPath[i] === 1) {
                                Combat.hp[i] = Math.min(Combat.maxHp[i], Combat.hp[i] + dmg * 0.3);
                                if (simulationRandom() < 0.15) ctx.spawnParticle(Transform.x[i], Transform.y[i], 0xef4444, 3, 0.4, 0, -20);
                            }

                            // Faction Doctrine Combat Passives
                            const myDoctrine = Faction[i] === 0 ? ctx.playerDoctrine : ctx.aiDoctrine;
                            if (myDoctrine === 'ScarletCrusade' && (Faction[targetEnemy] === 1 || ctx.playerFaction === 'Undead' || ctx.playerFaction === 'Orcs')) {
                                dmg *= 1.15; // Righteous Zeal +15% Holy damage
                            } else if (myDoctrine === 'IronHorde' && (UnitType[targetEnemy] === 5 || UnitType[targetEnemy] === 10 || UnitType[targetEnemy] === 11 || UnitType[targetEnemy] === 32)) {
                                dmg *= 1.25; // Heavy Plating +25% siege damage
                            } else if (myDoctrine === 'Shadowmoon') {
                                Combat.hp[i] = Math.min(Combat.maxHp[i], Combat.hp[i] + dmg * 0.1); // +10% lifesteal
                            } else if (myDoctrine === 'DreadlordCovenant') {
                                Combat.hp[i] = Math.min(Combat.maxHp[i], Combat.hp[i] + dmg * 0.25); // +25% vampiric lifesteal
                            } else if (myDoctrine === 'CultOfTheDamned') {
                                StatusEffects.poisonTimer[targetEnemy] = 6.0;
                            } else if (myDoctrine === 'DruidicConclave' && simulationRandom() < 0.15) {
                                StatusEffects.slowTimer[targetEnemy] = 3.0; // Entangling Roots
                                ctx.spawnDamageText(Transform.x[targetEnemy], Transform.y[targetEnemy] - 15, '🌿 Entangled!', false, 0x16a34a);
                            }
                            // Forest Avatar Void Stalker (40, Path 2): Void Chaos Splash
                            if (UnitType[i] === 40 && HeroProgression.ascendancyPath[i] === 2) {
                                dmg *= 1.35;
                            }

                            // --- HERO TALENT PROGRESSION PASSIVES (Attacker) ---
                            const heroTalents = HeroProgression.talentBitmask[i];
                            // Branch 1 Node 2 (Bit 1): Critical Strike (25% chance for 2.2x damage)
                            if ((heroTalents & (1 << 1)) !== 0 && simulationRandom() < 0.25) {
                                dmg *= 2.2;
                                ctx.spawnDamageText(Transform.x[targetEnemy], Transform.y[targetEnemy] - 25, '💥 CRITICAL STRIKE! (2.2x)', false, 0xf59e0b);
                                for (let p = 0; p < 8; p++) ctx.spawnParticle(Transform.x[targetEnemy], Transform.y[targetEnemy], 0xf59e0b, 3, 0.4, (simulationRandom() - 0.5) * 80, -40);
                            }

                            // Tactical Weather Sandstorm Evasion (15% chance to miss)
                            if (ctx.currentWeather === 'Sandstorm' && simulationRandom() < 0.15) {
                                ctx.spawnDamageText(Transform.x[targetEnemy], Transform.y[targetEnemy] - 15, 'Miss! (Sandstorm)', false, 0xd97706);
                                return;
                            }

                            if (BuffType[targetEnemy] === 1 && BuffTimer[targetEnemy] > 0) dmg *= 0.5; // Shield Wall reduction
                            if (BuffType[targetEnemy] === 2 && BuffTimer[targetEnemy] > 0) dmg *= 1.2; // Frenzy penalty
                            
                            dmg = calculateDamage(dmg, Combat.damageType[i], Combat.armorType[targetEnemy], targetEnemy, i, false);
                            const targetIsOrc2 = (Faction[targetEnemy] === 0 && ctx.playerFaction === 'Orcs') || (Faction[targetEnemy] === 1 && ctx.playerFaction === 'Humans');
                            if (!targetIsOrc2 && UnitType[targetEnemy] === 0 && techFor(ctx.tech, Faction[targetEnemy]).HumanDefend && Combat.damageType[i] === 1) dmg *= 0.5;
                            // Night defensive reduction for Undead targets (up to 20% less damage)
                            if (Faction[targetEnemy] === 0 && ctx.playerFaction === 'Undead' && ctx.darkness > 0) {
                                dmg *= 1 - (ctx.darkness / 0.6) * 0.2;
                            }
                            if (UnitType[i] === 16 || UnitType[i] === 18 || UnitType[i] === 20) {
                                StatusEffects.poisonTimer[targetEnemy] = 5.0; // Zombies / Skeletons -> Poison
                            }
                            if (ctx.currentWeather === 'Rain') {
                                StatusEffects.burnTimer[targetEnemy] = 0; // Torrential rain extinguishes burning
                            }
                            if (ctx.currentWeather === 'Blizzard' && StatusEffects.stunTimer[targetEnemy] > 0) {
                                StatusEffects.stunTimer[targetEnemy] *= 1.35; // Sub-zero chill extends freezes
                            }
                            dmg *= 0.66; // Global pacing adjustment (slower kills)

                            // Mounted Mount Shield Absorption
                            if (PetCompanionState.isMounted[targetEnemy] === 1) {
                                if (PetCompanionState.mountShieldHp[targetEnemy] > dmg) {
                                    PetCompanionState.mountShieldHp[targetEnemy] -= dmg;
                                    ctx.spawnDamageText(Transform.x[targetEnemy], Transform.y[targetEnemy] - 15, `🛡️ Mount Shield -${Math.round(dmg)}`, false, 0xfbbf24);
                                    dmg = 0;
                                } else {
                                    dmg -= PetCompanionState.mountShieldHp[targetEnemy];
                                    PetCompanionState.mountShieldHp[targetEnemy] = 0;
                                    PetCompanionState.isMounted[targetEnemy] = 0;
                                    ctx.spawnDamageText(Transform.x[targetEnemy], Transform.y[targetEnemy] - 25, '⚠️ MOUNT BROKEN!', false, 0xef4444);
                                }
                            }

                            // Hero Talent Cleansing Barrier Shield Absorption
                            if (HeroProgression.barrierHp[targetEnemy] > 0 && dmg > 0) {
                                if (HeroProgression.barrierHp[targetEnemy] >= dmg) {
                                    HeroProgression.barrierHp[targetEnemy] -= dmg;
                                    ctx.spawnDamageText(Transform.x[targetEnemy], Transform.y[targetEnemy] - 15, `🛡️ Barrier -${Math.round(dmg)}`, false, 0x38bdf8);
                                    dmg = 0;
                                } else {
                                    dmg -= HeroProgression.barrierHp[targetEnemy];
                                    HeroProgression.barrierHp[targetEnemy] = 0;
                                    ctx.spawnDamageText(Transform.x[targetEnemy], Transform.y[targetEnemy] - 25, '🛡️ BARRIER BROKEN!', false, 0x38bdf8);
                                }
                            }

                            // Branch 1 Node 3 (Bit 2): Cleaving Momentum (40% splash in 90px)
                            if ((heroTalents & (1 << 2)) !== 0 && dmg > 0) {
                                const cleaveDmg = Math.round(dmg * 0.4);
                                const qBuf = acquireQueryBuffer();
                                try {
                                    const qCount = queryGridInto(ctx.grid, Transform.x[targetEnemy], Transform.y[targetEnemy], 90, qBuf);
                                    for (let qi = 0; qi < qCount; qi++) {
                                        const ct = qBuf[qi];
                                        if (ct !== targetEnemy && ct !== i && (Masks[ct] & ComponentMask.Combat) !== 0 && Faction[ct] === Faction[targetEnemy] && Combat.hp[ct] > 0) {
                                            Combat.hp[ct] -= cleaveDmg;
                                            HitFlashTimer[ct] = 0.1;
                                            ctx.spawnDamageText(Transform.x[ct], Transform.y[ct], `${cleaveDmg}`, Faction[ct] === 0, 0xf97316);
                                            if (Combat.hp[ct] <= 0) handleEntityDeath(ct, Faction[i]);
                                        }
                                    }
                                } finally {
                                    releaseQueryBuffer();
                                }
                            }

                            // Branch 1 Node 4 (Bit 3): Apex Slayer / Vampiric Lifesteal (25% lifesteal heal)
                            if ((heroTalents & (1 << 3)) !== 0 && dmg > 0) {
                                const lifestealAmt = Math.round(dmg * 0.25);
                                Combat.hp[i] = Math.min(Combat.maxHp[i], Combat.hp[i] + lifestealAmt);
                                if (simulationRandom() < 0.3) ctx.spawnParticle(Transform.x[i], Transform.y[i], 0xef4444, 3, 0.4, 0, -20);
                            }

                            // --- HERO 3-SOCKET ELEMENTAL GEM SET BONUSES ---
                            const heroSetBonus = HeroProgression.activeSetBonus[i];
                            if (heroSetBonus > 0 && dmg > 0) {
                                if (heroSetBonus === 1 || heroSetBonus === 2) { // Fire
                                    StatusEffects.burnTimer[targetEnemy] = 4.0;
                                    if (heroSetBonus === 2) {
                                        const qBuf = acquireQueryBuffer();
                                        try {
                                            const qCount = queryGridInto(ctx.grid, Transform.x[targetEnemy], Transform.y[targetEnemy], 80, qBuf);
                                            for (let qi = 0; qi < qCount; qi++) {
                                                const sp = qBuf[qi];
                                                if (sp !== i && (Masks[sp] & ComponentMask.Combat) !== 0 && Faction[sp] === Faction[targetEnemy] && Combat.hp[sp] > 0) {
                                                    Combat.hp[sp] -= 50;
                                                    HitFlashTimer[sp] = 0.1;
                                                    StatusEffects.burnTimer[sp] = 3.0;
                                                    ctx.spawnDamageText(Transform.x[sp], Transform.y[sp], '50 🔥', Faction[sp] === 0, 0xef4444);
                                                    if (Combat.hp[sp] <= 0) handleEntityDeath(sp, Faction[i]);
                                                }
                                            }
                                        } finally {
                                            releaseQueryBuffer();
                                        }
                                        for (let p = 0; p < 10; p++) ctx.spawnParticle(Transform.x[targetEnemy], Transform.y[targetEnemy], 0xef4444, 4, 0.5, (simulationRandom() - 0.5) * 80, (simulationRandom() - 0.5) * 80);
                                    }
                                } else if (heroSetBonus === 3 || heroSetBonus === 4) { // Ice
                                    StatusEffects.slowTimer[targetEnemy] = 3.0;
                                    if (heroSetBonus === 4 && simulationRandom() < 0.25) {
                                        StatusEffects.stunTimer[targetEnemy] = 2.0;
                                        ctx.spawnDamageText(Transform.x[targetEnemy], Transform.y[targetEnemy] - 20, '❄️ FROZEN SOLID!', false, 0x38bdf8);
                                    }
                                } else if (heroSetBonus === 5 || heroSetBonus === 6) { // Storm
                                    const qBuf = acquireQueryBuffer();
                                    try {
                                        const qCount = queryGridInto(ctx.grid, Transform.x[targetEnemy], Transform.y[targetEnemy], 120, qBuf);
                                        let zaps = 0;
                                        const maxZaps = heroSetBonus === 6 ? 3 : 1;
                                        const zapDmg = heroSetBonus === 6 ? 60 : 35;
                                        for (let qi = 0; qi < qCount; qi++) {
                                            const ct = qBuf[qi];
                                            if (ct !== targetEnemy && ct !== i && (Masks[ct] & ComponentMask.Combat) !== 0 && Faction[ct] === Faction[targetEnemy] && Combat.hp[ct] > 0) {
                                                Combat.hp[ct] -= zapDmg;
                                                HitFlashTimer[ct] = 0.1;
                                                ctx.spawnDamageText(Transform.x[ct], Transform.y[ct], `${zapDmg} ⚡`, Faction[ct] === 0, 0xfacc15);
                                                if (Combat.hp[ct] <= 0) handleEntityDeath(ct, Faction[i]);
                                                zaps++;
                                                if (zaps >= maxZaps) break;
                                            }
                                        }
                                    } finally {
                                        releaseQueryBuffer();
                                    }
                                } else if (heroSetBonus === 7 || heroSetBonus === 8) { // Life
                                    const lifeHeal = Math.round(dmg * 0.15);
                                    Combat.hp[i] = Math.min(Combat.maxHp[i], Combat.hp[i] + lifeHeal);
                                } else if (heroSetBonus === 9 || heroSetBonus === 10) { // Void
                                    Combat.hp[targetEnemy] -= 25;
                                    ctx.spawnDamageText(Transform.x[targetEnemy], Transform.y[targetEnemy] - 15, '25 🌌', false, 0xa855f7);
                                    if (heroSetBonus === 10 && simulationRandom() < 0.20) {
                                        ctx.spawnDamageText(Transform.x[targetEnemy], Transform.y[targetEnemy] - 30, '🕳️ VOID SINGULARITY! -80', false, 0x7c3aed);
                                        const qBuf = acquireQueryBuffer();
                                        try {
                                            const qCount = queryGridInto(ctx.grid, Transform.x[targetEnemy], Transform.y[targetEnemy], 100, qBuf);
                                            for (let qi = 0; qi < qCount; qi++) {
                                                const st = qBuf[qi];
                                                if (st !== i && (Masks[st] & ComponentMask.Combat) !== 0 && Faction[st] === Faction[targetEnemy] && Combat.hp[st] > 0) {
                                                    Combat.hp[st] -= 80;
                                                    HitFlashTimer[st] = 0.1;
                                                    if (Combat.hp[st] <= 0) handleEntityDeath(st, Faction[i]);
                                                }
                                            }
                                        } finally {
                                            releaseQueryBuffer();
                                        }
                                    }
                                }
                            }

                            Combat.hp[targetEnemy] -= dmg;
                            if (ctx.moraleManager && dmg > 0) {
                                ctx.moraleManager.applyCombatHitMoraleShock(i, targetEnemy, dmg);
                            }
                            if (!isStaticStructure(UnitType[targetEnemy])) {
                                const atkForm = MoraleState.formationType[i];
                                let kb = atkForm === 1 ? 7 : 0;
                                if (atkForm === 3) {
                                    kb += getPhalanxAntiCavalryMultiplier(atkForm, UnitType[targetEnemy], PetCompanionState.isMounted[targetEnemy] === 1).knockbackBonus;
                                }
                                if (kb > 0) {
                                    const kdx = Transform.x[targetEnemy] - Transform.x[i];
                                    const kdy = Transform.y[targetEnemy] - Transform.y[i];
                                    const kDist = Math.hypot(kdx, kdy) || 1;
                                    Transform.x[targetEnemy] += (kdx / kDist) * kb;
                                    Transform.y[targetEnemy] += (kdy / kDist) * kb;
                                }
                            }
                            if (Faction[targetEnemy] === 0) {
                                ctx.onAttackAlert?.(Transform.x[targetEnemy], Transform.y[targetEnemy]);
                            }

                            // --- HERO ELEMENTAL WEAPON RUNES ---
                            const wRune = HeroRunes.weaponRune[i];
                            if (wRune > 0) {
                                const tx = Transform.x[targetEnemy];
                                const ty = Transform.y[targetEnemy];
                                if (wRune === 1) { // Fire Rune: Splash & Burn
                                    StatusEffects.burnTimer[targetEnemy] = 3.0;
                                    ctx.spawnDamageText(tx, ty - 15, '🔥 FIRE CLEAVE! +15', false, 0xef4444);
                                    for (let p = 0; p < 8; p++) ctx.spawnParticle(tx, ty, 0xef4444, 3, 0.5, (simulationRandom()-0.5)*60, -30);
                                    const qBuf = acquireQueryBuffer();
                                    try {
                                        const qCount = queryGridInto(ctx.grid, tx, ty, 60, qBuf);
                                        for (let qi = 0; qi < qCount; qi++) {
                                            const sn = qBuf[qi];
                                            if (sn !== targetEnemy && sn !== i && (Masks[sn] & ComponentMask.Combat) !== 0 && Faction[sn] === Faction[targetEnemy]) {
                                                Combat.hp[sn] -= 15;
                                                HitFlashTimer[sn] = 0.1;
                                                ctx.spawnDamageText(Transform.x[sn], Transform.y[sn], 15, Faction[sn] === 0, 0xef4444);
                                            }
                                        }
                                    } finally {
                                        releaseQueryBuffer();
                                    }
                                } else if (wRune === 2) { // Frost Rune: Slow & Frost Nova
                                    StatusEffects.slowTimer[targetEnemy] = 3.0;
                                    if (simulationRandom() < 0.2) {
                                        StatusEffects.rootTimer[targetEnemy] = 1.5;
                                        ctx.spawnDamageText(tx, ty - 15, '❄️ FROST NOVA!', false, 0x38bdf8);
                                        for (let p = 0; p < 10; p++) ctx.spawnParticle(tx, ty, 0x38bdf8, 3, 0.6, (simulationRandom()-0.5)*80, -40);
                                    }
                                } else if (wRune === 3) { // Storm Rune: Chain Lightning
                                    if (simulationRandom() < 0.25) {
                                        ctx.spawnDamageText(tx, ty - 15, '⚡ CHAIN LIGHTNING! -45', false, 0xfacc15);
                                        for (let p = 0; p < 12; p++) ctx.spawnParticle(tx, ty, 0xfacc15, 3, 0.5, (simulationRandom()-0.5)*100, -50);
                                        const qBuf = acquireQueryBuffer();
                                        try {
                                            const qCount = queryGridInto(ctx.grid, tx, ty, 120, qBuf);
                                            let arcs = 0;
                                            for (let qi = 0; qi < qCount; qi++) {
                                                const at = qBuf[qi];
                                                if (at !== targetEnemy && at !== i && (Masks[at] & ComponentMask.Combat) !== 0 && Faction[at] === Faction[targetEnemy] && arcs < 3) {
                                                    Combat.hp[at] -= 45;
                                                    HitFlashTimer[at] = 0.1;
                                                    ctx.spawnDamageText(Transform.x[at], Transform.y[at], 45, Faction[at] === 0, 0xfacc15);
                                                    arcs++;
                                                }
                                            }
                                        } finally {
                                            releaseQueryBuffer();
                                        }
                                    }
                                } else if (wRune === 4) { // Void Rune: Lifesteal & Void Strike
                                    const healAmt = Math.round(dmg * 0.35);
                                    Combat.hp[i] = Math.min(Combat.maxHp[i], Combat.hp[i] + healAmt);
                                    Combat.hp[targetEnemy] -= 20; // Extra Void Armor-Piercing damage
                                    ctx.spawnDamageText(tx, ty - 15, `🩸 VOID DRAIN! +${healAmt} HP (-20 Void)`, false, 0xa855f7);
                                    for (let p = 0; p < 8; p++) ctx.spawnParticle(Transform.x[i], Transform.y[i], 0xa855f7, 3, 0.5, (simulationRandom()-0.5)*50, -30);
                                }
                            }

                            // --- HERO ELEMENTAL ARMOR RUNES (Defender Retaliation) ---
                            const aRune = HeroRunes.armorRune[targetEnemy];
                            if (aRune === 5 && simulationRandom() < 0.20) { // Earth Rune: Granite Shockwave
                                StatusEffects.stunTimer[i] = 1.0;
                                BuffType[i] = 4;
                                BuffTimer[i] = 1.0;
                                ctx.spawnDamageText(Transform.x[targetEnemy], Transform.y[targetEnemy] - 20, '🛡️ GRANITE SHOCKWAVE!', false, 0x22c55e);
                                for (let p = 0; p < 12; p++) ctx.spawnParticle(Transform.x[targetEnemy], Transform.y[targetEnemy], 0x22c55e, 4, 0.6, (simulationRandom()-0.5)*90, -40);
                            }

                            // Roguelike Boon: Holy Radiance (Melee Lifesteal & Paladin Pulse)
                            if (Faction[i] === 0 && (ctx as any).boonManager?.hasBoon('holy_radiance')) {
                                const stacks = (ctx as any).boonManager.getStack('holy_radiance');
                                const healPercent = 0.20 + 0.10 * (stacks - 1);
                                const healAmt = Math.round(dmg * healPercent);
                                if (healAmt > 0 && Combat.hp[i] < Combat.maxHp[i]) {
                                    Combat.hp[i] = Math.min(Combat.maxHp[i], Combat.hp[i] + healAmt);
                                    ctx.spawnDamageText(Transform.x[i], Transform.y[i] - 15, `+${healAmt}`, false, 0x22c55e);
                                    for (let p = 0; p < 4; p++) ctx.spawnParticle(Transform.x[i], Transform.y[i], 0x22c55e, 3, 0.4, (simulationRandom()-0.5)*30, -25);
                                }
                            }

                            // Roguelike Boon: Chain Lightning
                            if (Faction[i] === 0 && (ctx as any).boonManager?.hasBoon('chain_lightning')) {
                                const stacks = (ctx as any).boonManager.getStack('chain_lightning');
                                const chance = 0.25 + 0.15 * (stacks - 1);
                                if (simulationRandom() < chance) {
                                    const tx = Transform.x[targetEnemy];
                                    const ty = Transform.y[targetEnemy];
                                    ctx.spawnDamageText(tx, ty - 20, '⚡ CHAIN LIGHTNING!', false, 0x38bdf8);
                                    const qBuf = acquireQueryBuffer();
                                    try {
                                        const qCount = queryGridInto(ctx.grid, tx, ty, 150, qBuf);
                                        let zaps = 0;
                                        for (let qi = 0; qi < qCount; qi++) {
                                            const cn = qBuf[qi];
                                            if (cn !== targetEnemy && cn !== i && (Masks[cn] & ComponentMask.Combat) !== 0 && Faction[cn] === Faction[targetEnemy] && Combat.hp[cn] > 0) {
                                                Combat.hp[cn] -= 35;
                                                HitFlashTimer[cn] = 0.1;
                                                ctx.spawnDamageText(Transform.x[cn], Transform.y[cn], '35', Faction[cn] === 0, 0x38bdf8);
                                                for (let p = 0; p < 6; p++) ctx.spawnParticle(Transform.x[cn], Transform.y[cn], 0x38bdf8, 3, 0.4, (simulationRandom()-0.5)*50, (simulationRandom()-0.5)*50);
                                                if (Combat.hp[cn] <= 0) handleEntityDeath(cn, 0);
                                                zaps++;
                                                if (zaps >= 3) break;
                                            }
                                        }
                                    } finally {
                                        releaseQueryBuffer();
                                    }
                                }
                            }

                            // Orc Cleave
                            if (UnitType[i] === 0 && isOrc && techFor(ctx.tech, Faction[i]).OrcCleave) {
                                const splashRadius = 40;
                                const splashMult = 0.4;
                                const qBuf = acquireQueryBuffer();
                                try {
                                    const qCount = queryGridInto(ctx.grid, Transform.x[targetEnemy], Transform.y[targetEnemy], splashRadius, qBuf);
                                    for (let qi = 0; qi < qCount; qi++) {
                                        const n = qBuf[qi];
                                        if (n !== targetEnemy && n !== i && (Masks[n] & ComponentMask.Combat) !== 0 && Faction[n] === Faction[targetEnemy]) {
                                            const ndx = Transform.x[n] - Transform.x[targetEnemy];
                                            const ndy = Transform.y[n] - Transform.y[targetEnemy];
                                            if (ndx * ndx + ndy * ndy <= splashRadius * splashRadius) {
                                                Combat.hp[n] -= dmg * splashMult;
                                                HitFlashTimer[n] = 0.1;
                                                ctx.spawnDamageText(Transform.x[n], Transform.y[n], dmg * splashMult, Faction[n] === 0);
                                            }
                                        }
                                    }
                                } finally {
                                    releaseQueryBuffer();
                                }
                            }

                            // Spiked Barricades reflection
                            if ((UnitType[targetEnemy] === 11 || UnitType[targetEnemy] === 32) && techFor(ctx.tech, Faction[targetEnemy]).SpikedBarricades) {
                                const reflectDmg = dmg * 0.35;
                                Combat.hp[i] -= reflectDmg;
                                HitFlashTimer[i] = 0.1;
                                ctx.spawnDamageText(Transform.x[i], Transform.y[i], reflectDmg, Faction[i] === 0, 0xef4444);
                                if (Combat.hp[i] <= 0) {
                                    handleEntityDeath(i, Faction[targetEnemy]);
                                }
                            }

                            // Ensnare (Wolf Rider)
                            if (UnitType[i] === 8 && isOrc && techFor(ctx.tech, Faction[i]).OrcEnsnare && simulationRandom() < 0.15) {
                                StatusEffects.rootTimer[targetEnemy] = 2.0;
                                ctx.spawnDamageText(Transform.x[targetEnemy], Transform.y[targetEnemy], 'Ensnared!', false, 0xaaaaaa);
                            }
                            
                            HitFlashTimer[targetEnemy] = 0.14;
                            // Pikeman Reflect
                            if (UnitType[targetEnemy] === 12 && Combat.hp[targetEnemy] > 0) {
                                const reflectDmg = dmg * 0.3;
                                Combat.hp[i] -= reflectDmg;
                                HitFlashTimer[i] = 0.12;
                                ctx.spawnDamageText(Transform.x[i], Transform.y[i], reflectDmg, Faction[i] === 0);
                                if (Combat.hp[i] <= 0) {
                                    handleEntityDeath(i, Faction[targetEnemy], targetEnemy);
                                }
                            }
                            
                            const dist = Math.sqrt(distSq);
                            const sparkDirX = dist > 0.1 ? -dx / dist : 1;
                            const sparkDirY = dist > 0.1 ? -dy / dist : 0;
                            spawnImpactSparks(Transform.x[targetEnemy], Transform.y[targetEnemy], sparkDirX, sparkDirY, Combat.damageType[i], false);
                            if (dist > 0.1 && !isStaticStructure(UnitType[targetEnemy])) {
                                if (UnitType[i] === 24 || UnitType[i] === 25 || UnitType[i] === 63) { // Flyer Knockback
                                    Transform.x[targetEnemy] += (dx / dist) * 40;
                                    Transform.y[targetEnemy] += (dy / dist) * 40;
                                    for(let p = 0; p < 10; p++) {
                                        ctx.spawnParticle(Transform.x[targetEnemy], Transform.y[targetEnemy], 0xffffff, 4, 0.5, (dx/dist)*100 + (simulationRandom()-0.5)*50, (dy/dist)*100 + (simulationRandom()-0.5)*50);
                                    }
                                } else {
                                    Transform.x[targetEnemy] -= (dx / dist) * 10;
                                    Transform.y[targetEnemy] -= (dy / dist) * 10;
                                }
                            }
                            
                            if (dmg >= 15 && ctx.cameraShake) {
                                ctx.cameraShake(3);
                            }

                            ctx.spawnDamageText(Transform.x[targetEnemy], Transform.y[targetEnemy], dmg, Faction[targetEnemy] === 0);
                            const camX = (-ctx.camera.x + window.innerWidth / 2) / ctx.camera.scale;
                            const camY = (-ctx.camera.y + window.innerHeight / 2) / ctx.camera.scale;
                            if (ctx.audio.playUnitAttack) {
                                ctx.audio.playUnitAttack(UnitType[i], true, false, Transform.x[i], Transform.y[i], camX, camY);
                            } else {
                                ctx.audio.playSpatial('hit', Transform.x[i], Transform.y[i], camX, camY);
                            }
                            if (Combat.hp[targetEnemy] <= 0) {
                                handleEntityDeath(targetEnemy, Faction[i], i);
                            }
                        } else {
                            // Ranged & Artillery attacks
                            const dx = Transform.x[targetEnemy] - Transform.x[i];
                            const dy = Transform.y[targetEnemy] - Transform.y[i];
                            const dist = Math.sqrt(dx * dx + dy * dy);
                            const projSpeed = (UnitType[i] === 13 || UnitType[i] === 47 || UnitType[i] === 56 || UnitType[i] === 58 || UnitType[i] === 63 || UnitType[i] === 67) ? 140 : 220;
                            const vx = (dx / dist) * projSpeed; 
                            const vy = (dy / dist) * projSpeed;
                            const upgradeBonus = ((Faction[i] === 0 ? 0 : ctx.aiUpgradeRanged) + techFor(ctx.tech, Faction[i]).Ranged);
                            let rangedDmg = Combat.damage[i] + ((UnitType[i] === 2 || UnitType[i] === 4 || UnitType[i] === 22 || UnitType[i] === 23 || UnitType[i] === 45 || UnitType[i] === 10 || UnitType[i] === 13 || UnitType[i] === 48 || UnitType[i] === 57 || UnitType[i] === 59 || UnitType[i] === 61 || UnitType[i] === 64 || UnitType[i] === 65 || UnitType[i] === 66) ? upgradeBonus : 0);
                            
                            // Gunpowder upgrade (+35% siege damage)
                            if ((UnitType[i] === 13 || UnitType[i] === 22 || UnitType[i] === 47 || UnitType[i] === 58) && techFor(ctx.tech, Faction[i]).Gunpowder) {
                                rangedDmg *= 1.35;
                            }
                            // Heavy broadsides upgrade
                            if ((UnitType[i] === 47 || UnitType[i] === 48 || UnitType[i] === 56 || UnitType[i] === 58) && techFor(ctx.tech, Faction[i]).HeavyBroadsides) {
                                rangedDmg *= 1.30;
                            }

                            // Submerged Turtle Defense
                            if (StatusEffects.submerged[targetEnemy] === 1) {
                                rangedDmg *= 0.6;
                            }

                            // Garrison Bonus Firepower
                            if (Garrison.has(i)) {
                                const gCount = Garrison.get(i)!.length;
                                rangedDmg += gCount * 12; // +12 damage per garrisoned archer
                            }

                            const isUndead = (Faction[i] === 0 && ctx.playerFaction === 'Undead');
                            if (isUndead && ctx.darkness > 0) {
                                rangedDmg *= 1 + (ctx.darkness / 0.6) * 0.2; // Up to 20% boost
                            }
                            if (BuffTimer[i] > 0) rangedDmg *= 1.5;
                            
                            // Burning Arrows DOT
                            if ((UnitType[i] === 2 || UnitType[i] === 17 || UnitType[i] === 42) && techFor(ctx.tech, Faction[i]).BurningArrows) {
                                StatusEffects.burnTimer[targetEnemy] = 3.5;
                            }

                            // Ashwing Poison
                            if (UnitType[i] === 64) {
                                StatusEffects.poisonTimer[targetEnemy] = 5.0;
                                StatusEffects.slowTimer[targetEnemy] = 3.0;
                            }

                            // Raider Skiff Burning Tar
                            if (UnitType[i] === 59) {
                                StatusEffects.burnTimer[targetEnemy] = 4.0;
                            }

                            // Rime Drake Freezing Breath
                            if (UnitType[i] === 63) {
                                const targetIsBld = isBuildingType(UnitType[targetEnemy]);
                                if (targetIsBld) {
                                    StatusEffects.freezeTimer[targetEnemy] = 5.0;
                                    ctx.spawnDamageText(Transform.x[targetEnemy], Transform.y[targetEnemy], 'Frozen!', false, 0x38bdf8);
                                } else {
                                    StatusEffects.slowTimer[targetEnemy] = 5.0;
                                }
                            }

                            // Pale Dominion Ossuary Halls & Ebon Sepulchre Frost Attacks
                            if (UnitType[i] === 78) {
                                StatusEffects.slowTimer[targetEnemy] = 3.0;
                                ctx.spawnParticle(Transform.x[targetEnemy], Transform.y[targetEnemy], 0x38bdf8, 3, 0.4, 0, -20);
                            } else if (UnitType[i] === 79) {
                                StatusEffects.freezeTimer[targetEnemy] = 2.5;
                                StatusEffects.slowTimer[targetEnemy] = 4.0;
                                ctx.spawnParticle(Transform.x[targetEnemy], Transform.y[targetEnemy], 0x0284c7, 4, 0.5, 0, -25);
                            }

                            // Aether Skiff Flak Splash vs Flyers
                            if (UnitType[i] === 65 && isFlyingType(UnitType[targetEnemy])) {
                                const qBuf = acquireQueryBuffer();
                                try {
                                    const qCount = queryGridInto(ctx.grid, Transform.x[targetEnemy], Transform.y[targetEnemy], 60, qBuf);
                                    for (let qi = 0; qi < qCount; qi++) {
                                        const n = qBuf[qi];
                                        if (n !== targetEnemy && n !== i && (Masks[n] & ComponentMask.Combat) !== 0 && Faction[n] === Faction[targetEnemy]) {
                                            if (isFlyingType(UnitType[n])) {
                                                Combat.hp[n] -= rangedDmg * 0.5;
                                                HitFlashTimer[n] = 0.1;
                                                ctx.spawnDamageText(Transform.x[n], Transform.y[n], rangedDmg * 0.5, false, 0x60a5fa);
                                            }
                                        }
                                    }
                                } finally {
                                    releaseQueryBuffer();
                                }
                            }

                            // Twinmaw Acid Siege vs Buildings
                            if (UnitType[i] === 67) {
                                const targetIsBld = isBuildingType(UnitType[targetEnemy]);
                                if (targetIsBld) rangedDmg *= 2.0;
                            }

                            // Glaive Clipper Bouncing Glaives
                            if (UnitType[i] === 61) {
                                const qBuf = acquireQueryBuffer();
                                try {
                                    const qCount = queryGridInto(ctx.grid, Transform.x[targetEnemy], Transform.y[targetEnemy], 100, qBuf);
                                    let bounces = 0;
                                    for (let qi = 0; qi < qCount; qi++) {
                                        const n = qBuf[qi];
                                        if (n !== targetEnemy && n !== i && (Masks[n] & ComponentMask.Combat) !== 0 && Faction[n] === Faction[targetEnemy]) {
                                            Combat.hp[n] -= rangedDmg * 0.5;
                                            HitFlashTimer[n] = 0.1;
                                            ctx.spawnDamageText(Transform.x[n], Transform.y[n], rangedDmg * 0.5, false, 0x14b8a6);
                                            bounces++;
                                            if (bounces >= 2) break;
                                        }
                                    }
                                } finally {
                                    releaseQueryBuffer();
                                }
                            }

                            // Necromancer Life Drain
                            if (UnitType[i] === 19) {
                                Combat.hp[i] = Math.min(Combat.maxHp[i], Combat.hp[i] + 5);
                                ctx.spawnParticle(Transform.x[i], Transform.y[i], 0x4ade80, 5, 0.5, 0, -20);
                                ctx.spawnDamageText(Transform.x[i], Transform.y[i], 5, true, 0x4ade80);
                            }

                            const isExplosive = UnitType[i] === 13 || UnitType[i] === 22 || UnitType[i] === 47 || UnitType[i] === 56 || UnitType[i] === 58 || UnitType[i] === 63 || UnitType[i] === 67 || (UnitType[i] === 28 && AbilityCooldown[i] <= 0);
                            ctx.spawnProjectile(Transform.x[i], Transform.y[i], vx, vy, rangedDmg, Faction[i], isExplosive, Combat.damageType[i], dist, i);
                            
                            // Garrison / Guard Tower double arrow volley
                            if ((UnitType[i] === 45 || (Garrison.has(i) && Garrison.get(i)!.length > 1)) && simulationRandom() < 0.7) {
                                const spreadAngle = (simulationRandom() - 0.5) * 0.15;
                                const svx = vx * Math.cos(spreadAngle) - vy * Math.sin(spreadAngle);
                                const svy = vx * Math.sin(spreadAngle) + vy * Math.cos(spreadAngle);
                                ctx.spawnProjectile(Transform.x[i], Transform.y[i], svx, svy, rangedDmg * 0.8, Faction[i], false, Combat.damageType[i], dist, i);
                            }

                            if (UnitType[i] === 28 && AbilityCooldown[i] <= 0) {
                                AbilityCooldown[i] = 5.0; // Fireball cooldown
                            }

                            const rangedCamX = (-ctx.camera.x + window.innerWidth / 2) / ctx.camera.scale;
                            const rangedCamY = (-ctx.camera.y + window.innerHeight / 2) / ctx.camera.scale;
                            if (UnitType[i] >= 200 && UnitType[i] <= 210) {
                                ctx.audio.playSpireSound(UnitType[i], Transform.x[i], Transform.y[i], rangedCamX, rangedCamY);
                            } else {
                                if (ctx.audio.playUnitAttack) {
                                    ctx.audio.playUnitAttack(UnitType[i], false, isExplosive, Transform.x[i], Transform.y[i], rangedCamX, rangedCamY);
                                } else {
                                    ctx.audio.playSpatial(isExplosive ? 'build' : 'shoot', Transform.x[i], Transform.y[i], rangedCamX, rangedCamY);
                                }
                                if (isExplosive && (UnitType[i] === 47 || UnitType[i] === 58) && ctx.cameraShake) ctx.cameraShake(4);
                            }
                        }
                        
                        let baseCooldown = (UnitType[i] === 23) ? 0.3 : (UnitType[i] === 45 ? 0.7 : (UnitType[i] === 47 ? 2.2 : 1.0));
                        if ((UnitType[i] === 4 || UnitType[i] === 45 || UnitType[i] === 10) && techFor(ctx.tech, Faction[i]).ArrowSlits) {
                            baseCooldown *= 0.7; // +30% attack speed with arrow slits
                        }
                        const isDefStructure = UnitType[i] === 152 || (UnitType[i] >= 205 && UnitType[i] <= 208) || (UnitType[i] >= 215 && UnitType[i] <= 221);
                        if (isDefStructure && ctx.powerManager && ctx.powerManager.getGridStatus(Faction[i]) === 'Brownout') {
                            baseCooldown *= 1.6; // Brownout slows defensive spires firing rate
                        }
                        Combat.attackCooldown[i] = baseCooldown * getVeterancyCooldownScale(i); 
                        if (BuffType[i] === 3 && BuffTimer[i] > 0) Combat.attackCooldown[i] *= 0.5; // Bloodlust double attack speed
                    }
                }
            }
            let dtCooldown = ctx.dt;
            if (Faction[i] === 0 && (ctx as any).boonManager?.hasBoon('blood_frenzy')) {
                const bfStacks = (ctx as any).boonManager.getStack('blood_frenzy');
                dtCooldown *= (1 + 0.20 * bfStacks);
            }
            if (StatusEffects.slowTimer[i] > 0) {
                Combat.attackCooldown[i] -= dtCooldown * 0.5;
            } else {
                Combat.attackCooldown[i] -= dtCooldown;
            }
            if (hasCombat && Combat.hp[i] <= 0) {
                handleEntityDeath(i, -1);
                continue;
            }

            if ((Masks[i] & ComponentMask.HealAura) !== 0) {
                let auraDt = ctx.dt;
                const hasHeroicMastery = Faction[i] === 0 && (ctx as any).boonManager?.hasBoon('heroic_mastery');
                if (hasHeroicMastery) {
                    const hmStacks = (ctx as any).boonManager.getStack('heroic_mastery');
                    auraDt *= (1 + 0.35 * hmStacks);
                }
                HealAuraCooldown[i] -= auraDt;
                if (HealAuraCooldown[i] <= 0) {
                    HealAuraCooldown[i] = 2.0;
                    const hx = Transform.x[i];
                    const hy = Transform.y[i];
                    let healedAnyone = false;
                    const auraRange = hasHeroicMastery ? 220 : 150;
                    const auraRangeSq = auraRange * auraRange;

                    const qBuf = acquireQueryBuffer();
                    try {
                        const qCount = queryGridInto(ctx.grid, hx, hy, auraRange, qBuf);
                        const hasHolyRadiance = Faction[i] === 0 && (ctx as any).boonManager?.hasBoon('holy_radiance');

                        for (let qi = 0; qi < qCount; qi++) {
                            const n = qBuf[qi];
                            if (Faction[n] === Faction[i] && (Masks[n] & ComponentMask.Combat) !== 0) {
                                if (Combat.hp[n] < Combat.maxHp[n]) {
                                    const dx = Transform.x[n] - hx;
                                    const dy = Transform.y[n] - hy;
                                    if (dx * dx + dy * dy <= auraRangeSq) {
                                        const healAmt = hasHeroicMastery ? 20 : 10;
                                        Combat.hp[n] = Math.min(Combat.maxHp[n], Combat.hp[n] + healAmt);
                                        healedAnyone = true;
                                        ctx.spawnParticle(Transform.x[n], Transform.y[n], 0x4ade80, 2, 0.3, 0, -50);
                                    }
                                }
                            } else if (hasHolyRadiance && Faction[n] !== Faction[i] && (Masks[n] & ComponentMask.Combat) !== 0 && Combat.hp[n] > 0) {
                                // Holy Radiance Paladin pulse damage to enemies
                                const dx = Transform.x[n] - hx;
                                const dy = Transform.y[n] - hy;
                                if (dx * dx + dy * dy <= auraRangeSq) {
                                    Combat.hp[n] -= 25;
                                    HitFlashTimer[n] = 0.1;
                                    ctx.spawnDamageText(Transform.x[n], Transform.y[n], '25 ☀️', false, 0xfacc15);
                                    if (Combat.hp[n] <= 0) handleEntityDeath(n, 0);
                                }
                            }
                        }

                        if (healedAnyone) {
                            ctx.audio.playSpatial('heal', hx, hy, (-ctx.camera.x + window.innerWidth / 2) / ctx.camera.scale, (-ctx.camera.y + window.innerHeight / 2) / ctx.camera.scale);
                            for (let p = 0; p < 16; p++) {
                                const angle = (p / 16) * Math.PI * 2;
                                ctx.spawnParticle(hx, hy, 0x4ade80, 4, 0.5, Math.cos(angle) * 100, Math.sin(angle) * 100);
                            }
                        }

                        if (isOrc && AbilityCooldown[i] <= 0) {
                            let bloodlustAnyone = false;
                            for (let qi = 0; qi < qCount; qi++) {
                                const n = qBuf[qi];
                                if (Faction[n] === Faction[i] && (Masks[n] & ComponentMask.Combat) !== 0) {
                                    const dx = Transform.x[n] - hx;
                                    const dy = Transform.y[n] - hy;
                                    if (dx * dx + dy * dy <= 22500) {
                                        BuffType[n] = 3;
                                        BuffTimer[n] = 5.0; // 5 seconds of Bloodlust
                                        bloodlustAnyone = true;
                                        ctx.spawnParticle(Transform.x[n], Transform.y[n], 0xff0000, 3, 0.5, 0, -30);
                                    }
                                }
                            }
                            if (bloodlustAnyone) {
                                AbilityCooldown[i] = 8.0; // 8 seconds cooldown
                                ctx.audio.playSpatial('heal', hx, hy, (-ctx.camera.x + window.innerWidth / 2) / ctx.camera.scale, (-ctx.camera.y + window.innerHeight / 2) / ctx.camera.scale);
                                ctx.spawnDamageText(hx, hy, 'Bloodlust!', false, 0xff0000);
                            }
                        }
                    } finally {
                        releaseQueryBuffer();
                    }
                }
            }

            if ((Masks[i] & ComponentMask.UnholyAura) !== 0) {
                HealAuraCooldown[i] -= ctx.dt; // We can reuse this cooldown timer
                if (HealAuraCooldown[i] <= 0) {
                    HealAuraCooldown[i] = 1.0;
                    const hx = Transform.x[i];
                    const hy = Transform.y[i];

                    const qBuf = acquireQueryBuffer();
                    try {
                        const qCount = queryGridInto(ctx.grid, hx, hy, 150, qBuf);
                        for (let qi = 0; qi < qCount; qi++) {
                            const n = qBuf[qi];
                            if (Faction[n] === Faction[i] && (Masks[n] & ComponentMask.Combat) !== 0) {
                                const dx = Transform.x[n] - hx;
                                const dy = Transform.y[n] - hy;
                                if (dx * dx + dy * dy <= 22500) {
                                    StatusEffects.speedTimer[n] = 1.2;
                                    StatusEffects.regenTimer[n] = 1.2;
                                    if (simulationRandom() < 0.3) {
                                        ctx.spawnParticle(Transform.x[n], Transform.y[n], 0x7e22ce, 1, 0.5, 0, -30);
                                    }
                                }
                            }
                        }
                    } finally {
                        releaseQueryBuffer();
                    }
                }
            }

            // Town Hall Tier 3 Faction Auras
            if (UnitType[i] === 77) { // Ashen Clans Fortress - War Drums Aura (+15% attack speed)
                const qBuf = acquireQueryBuffer();
                try {
                    const qCount = queryGridInto(ctx.grid, Transform.x[i], Transform.y[i], 160, qBuf);
                    for (let qi = 0; qi < qCount; qi++) {
                        const n = qBuf[qi];
                        if (Faction[n] === Faction[i] && (Masks[n] & ComponentMask.Combat) !== 0) {
                            if (Combat.attackCooldown[n] > 0) Combat.attackCooldown[n] -= ctx.dt * 0.15;
                            if (simulationRandom() < 0.05) ctx.spawnParticle(Transform.x[n], Transform.y[n], 0xea580c, 1, 0.3, 0, -15);
                        }
                    }
                } finally {
                    releaseQueryBuffer();
                }
            } else if (UnitType[i] === 79) { // Pale Dominion Ebon Sepulchre - Blight Surge (+15 HP/s)
                const qBuf = acquireQueryBuffer();
                try {
                    const qCount = queryGridInto(ctx.grid, Transform.x[i], Transform.y[i], 220, qBuf);
                    for (let qi = 0; qi < qCount; qi++) {
                        const n = qBuf[qi];
                        if (Faction[n] === Faction[i] && (Masks[n] & ComponentMask.Combat) !== 0) {
                            Combat.hp[n] = Math.min(Combat.maxHp[n], Combat.hp[n] + 15 * ctx.dt);
                            if (simulationRandom() < 0.05) ctx.spawnParticle(Transform.x[n], Transform.y[n], 0x7c3aed, 1, 0.3, 0, -15);
                        }
                    }
                } finally {
                    releaseQueryBuffer();
                }
            } else if (UnitType[i] === 81) { // Verdant Wardens Evergrove Crown - Wellspring Aura (+12 HP/s)
                const qBuf = acquireQueryBuffer();
                try {
                    const qCount = queryGridInto(ctx.grid, Transform.x[i], Transform.y[i], 220, qBuf);
                    for (let qi = 0; qi < qCount; qi++) {
                        const n = qBuf[qi];
                        if (Faction[n] === Faction[i] && (Masks[n] & ComponentMask.Combat) !== 0) {
                            Combat.hp[n] = Math.min(Combat.maxHp[n], Combat.hp[n] + 12 * ctx.dt);
                            if (simulationRandom() < 0.05) ctx.spawnParticle(Transform.x[n], Transform.y[n], 0x10b981, 1, 0.3, 0, -15);
                        }
                    }
                } finally {
                    releaseQueryBuffer();
                }
            }

            // Floating Sky Citadel (139) - Onboard Aero-Dock Passive Repair Aura (+30 HP/s to flyers in 200px) & Cooldowns
            if (UnitType[i] === 139) {
                if (AerialState.paratrooperCooldown[i] > 0) AerialState.paratrooperCooldown[i] -= ctx.dt;
                if (AerialState.broadsideCooldown[i] > 0) AerialState.broadsideCooldown[i] -= ctx.dt;

                const qBuf = acquireQueryBuffer();
                try {
                    const qCount = queryGridInto(ctx.grid, Transform.x[i], Transform.y[i], 200, qBuf);
                    for (let qi = 0; qi < qCount; qi++) {
                        const n = qBuf[qi];
                        if (Faction[n] === Faction[i] && Flying[n] === 1 && (Masks[n] & ComponentMask.Combat) !== 0) {
                            Combat.hp[n] = Math.min(Combat.maxHp[n], Combat.hp[n] + 30 * ctx.dt);
                            if (simulationRandom() < 0.08) ctx.spawnParticle(Transform.x[n], Transform.y[n], 0x38bdf8, 1, 0.4, 0, -20);
                        }
                    }
                } finally {
                    releaseQueryBuffer();
                }
            }

            // --- HERO TALENT PROGRESSION AURAS & BARRIER SYSTEMS ---
            const hBitmask = HeroProgression.talentBitmask[i];
            if (hBitmask !== 0 || HeroProgression.activeSetBonus[i] !== 0) {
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
                if (HeroProgression.talentAuraTimer[i] <= 0) {
                    HeroProgression.talentAuraTimer[i] = 1.0;
                    const hx = Transform.x[i];
                    const hy = Transform.y[i];

                    // Bit 5: Aegis Protector Aura (+4 armor / damage reduction buff to allies in 180px)
                    if ((hBitmask & (1 << 5)) !== 0) {
                        const qBuf = acquireQueryBuffer();
                        try {
                            const qCount = queryGridInto(ctx.grid, hx, hy, 180, qBuf);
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
                            const qCount = queryGridInto(ctx.grid, hx, hy, 180, qBuf);
                            for (let qi = 0; qi < qCount; qi++) {
                                const f = qBuf[qi];
                                if (Faction[f] !== Faction[i] && (Masks[f] & ComponentMask.Combat) !== 0 && Combat.hp[f] > 0) {
                                    Combat.hp[f] -= 30;
                                    HitFlashTimer[f] = 0.1;
                                    ctx.spawnDamageText(Transform.x[f], Transform.y[f], '30 ⚡', Faction[f] === 0, 0xf59e0b);
                                    if (Combat.hp[f] <= 0) handleEntityDeath(f, Faction[i]);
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
                            const qCount = queryGridInto(ctx.grid, hx, hy, 160, qBuf);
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
            }

            // Gearling Carpet Bomber (140) - Linear High-Speed Bombing Run Execution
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

                        // Bomb explosion dealing 120 AoE damage
                        const qBuf = acquireQueryBuffer();
                        try {
                            const qCount = queryGridInto(ctx.grid, bx, by, 65, qBuf);
                            for (let qi = 0; qi < qCount; qi++) {
                                const v = qBuf[qi];
                                if (Faction[v] !== fac && (Masks[v] & ComponentMask.Combat) !== 0 && Combat.hp[v] > 0) {
                                    Combat.hp[v] -= 120;
                                    HitFlashTimer[v] = 0.2;
                                    ctx.spawnParticle(Transform.x[v], Transform.y[v], 0xf59e0b, 3, 0.5, (simulationRandom()-0.5)*40, -40);
                                }
                            }
                        } finally {
                            releaseQueryBuffer();
                        }
                        if (ctx.effectManager) ctx.effectManager.addShockwave(bx, by, 65, 0xf59e0b, 0.4, 4, 0.2);
                        ctx.audio.playSpatial('hit', bx, by, 0, 0);
                        ctx.spawnParticle(bx, by, 0xef4444, 4, 0.6, (simulationRandom()-0.5)*50, -30);
                    }
                } else {
                    AerialState.isBombingRun[i] = 0;
                }
            }

            // Flak Cannon (141) - Spawn lingering Shrapnel Smoke Clouds on attack
            if (UnitType[i] === 141 && Combat.attackCooldown[i] <= 0) {
                const qBuf = acquireQueryBuffer();
                try {
                    const qCount = queryGridInto(ctx.grid, Transform.x[i], Transform.y[i], 220, qBuf);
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
                                faction: Faction[i]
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

            // Dwarven Tunnel-Borer (143) - Subterranean Burrow speed & Rock-Grinder siege melee
            if (UnitType[i] === 143) {
                if (TunnelBorerState.tubeCooldown[i] > 0) TunnelBorerState.tubeCooldown[i] -= ctx.dt;
                if (TunnelBorerState.isBurrowed[i] === 1) {
                    StealthState.isStealthed[i] = 1;
                    if (simulationRandom() < 0.15) {
                        ctx.spawnParticle(Transform.x[i], Transform.y[i], 0x78350f, 2, 0.3, (simulationRandom()-0.5)*20, -10);
                    }
                }
                // Continuous Rock-Grinder vs nearby walls/structures
                const qBuf = acquireQueryBuffer();
                try {
                    const qCount = queryGridInto(ctx.grid, Transform.x[i], Transform.y[i], 50, qBuf);
                    for (let qi = 0; qi < qCount; qi++) {
                        const n = qBuf[qi];
                        if (Faction[n] !== Faction[i] && (Masks[n] & ComponentMask.Combat) !== 0 && Combat.hp[n] > 0) {
                            if (isSiegeStructTargetType(UnitType[n])) {
                                Combat.hp[n] -= 180 * ctx.dt;
                                if (simulationRandom() < 0.25) {
                                    ctx.spawnParticle(Transform.x[n], Transform.y[n], 0x78716c, 2, 0.3, (simulationRandom()-0.5)*30, -15);
                                }
                            }
                        }
                    }
                } finally {
                    releaseQueryBuffer();
                }
            }

            // Earth Shaker Elemental (144) - Fissure Cooldown & Tectonic Aftershock Aura
            if (UnitType[i] === 144) {
                if (EarthShakerState.fissureCooldown[i] > 0) EarthShakerState.fissureCooldown[i] -= ctx.dt;
                // Passive Tectonic Aftershock Aura on nearby structures
                const qBuf = acquireQueryBuffer();
                try {
                    const qCount = queryGridInto(ctx.grid, Transform.x[i], Transform.y[i], 100, qBuf);
                    for (let qi = 0; qi < qCount; qi++) {
                        const n = qBuf[qi];
                        if (Faction[n] !== Faction[i] && (Masks[n] & ComponentMask.Combat) !== 0 && Combat.hp[n] > 0) {
                            if (isSiegeStructTargetType(UnitType[n])) {
                                Combat.hp[n] -= 25 * ctx.dt;
                                if (simulationRandom() < 0.1) {
                                    ctx.spawnParticle(Transform.x[n], Transform.y[n], 0xd97706, 2, 0.3, (simulationRandom()-0.5)*20, -10);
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
                    const tx = Transform.x[i]; const ty = Transform.y[i];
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

            // Espionage Cooldowns & Abilities
            if (EspionageState.goldSiphonCooldown[i] > 0) EspionageState.goldSiphonCooldown[i] -= ctx.dt;
            if (EspionageState.poisonWellCooldown[i] > 0) EspionageState.poisonWellCooldown[i] -= ctx.dt;
            if (EspionageState.satchelCooldown[i] > 0) EspionageState.satchelCooldown[i] -= ctx.dt;
            if (EspionageState.sabotageQueueCooldown[i] > 0) EspionageState.sabotageQueueCooldown[i] -= ctx.dt;
            if (EspionageState.briberyCooldown[i] > 0) EspionageState.briberyCooldown[i] -= ctx.dt;

            // Shadow Infiltrator (146) - Disguise & True Sight Detection
            if (UnitType[i] === 146) {
                if (EspionageState.isDisguised[i] === 1) {
                    const ix = Transform.x[i]; const iy = Transform.y[i]; const fac = Faction[i];
                    const oppTech = fac === 0 ? GlobalEspionageTech.ai : GlobalEspionageTech.player;
                    let detected = false;

                    // True Sight sources: Sentry Ward (115), Aether Skiff (65), Towers (45, 141), Inquisitor (131)
                    const qBuf = acquireQueryBuffer();
                    try {
                        const qCount = queryGridInto(ctx.grid, ix, iy, 160, qBuf);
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

                        // Spy Network radar detection near buildings
                        if (!detected && oppTech.spyNetwork) {
                            const bCount = queryGridInto(ctx.grid, ix, iy, 300, qBuf);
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
    }
    } finally {
        releaseEntityBuffer();
    }

    // Global (non-per-entity) passes: run once per tick, not once per live entity.
    // Active Flak Smoke Clouds Update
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

                const qCount = queryGridInto(ctx.grid, cloud.x, cloud.y, cloud.radius, qBuf);
                for (let qi = 0; qi < qCount; qi++) {
                    const a = qBuf[qi];
                    if (Faction[a] !== cloud.faction && Flying[a] === 1 && (Masks[a] & ComponentMask.Combat) !== 0 && Combat.hp[a] > 0) {
                        Combat.hp[a] -= 25 * ctx.dt;
                        StatusEffects.slowTimer[a] = 1.0;
                        if (simulationRandom() < 0.1) {
                            ctx.spawnParticle(Transform.x[a], Transform.y[a], 0x475569, 1, 0.4, (simulationRandom()-0.5)*20, -10);
                        }
                    }
                }
            }
        } finally {
            releaseQueryBuffer();
        }
    }

    // Active Seismic Fissures Update
    for (let idx = ActiveSeismicFissures.length - 1; idx >= 0; idx--) {
        const fissure = ActiveSeismicFissures[idx];
        fissure.life -= ctx.dt;
        if (fissure.life <= 0) {
            ActiveSeismicFissures.splice(idx, 1);
        }
    }

    // Active Satchel Charges Update & Detonation / Defusal
    if (ActiveSatchelCharges.length > 0) {
        const qBuf = acquireQueryBuffer();
        try {
            for (let idx = ActiveSatchelCharges.length - 1; idx >= 0; idx--) {
                const charge = ActiveSatchelCharges[idx];
                charge.isBeingDefused = false;
                if (charge.targetEntity !== -1 && Masks[charge.targetEntity] !== 0) {
                    const qCount = queryGridInto(ctx.grid, charge.x, charge.y, 45, qBuf);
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
                        // Detonate!
                        ActiveSatchelCharges.splice(idx, 1);
                        const vCount = queryGridInto(ctx.grid, charge.x, charge.y, charge.radius, qBuf);
                        for (let qi = 0; qi < vCount; qi++) {
                            const v = qBuf[qi];
                            if (Faction[v] !== charge.faction && (Masks[v] & ComponentMask.Combat) !== 0 && Combat.hp[v] > 0) {
                                Combat.hp[v] -= charge.damage;
                                HitFlashTimer[v] = 0.4;
                                ctx.spawnParticle(Transform.x[v], Transform.y[v], 0xef4444, 4, 0.6, (simulationRandom()-0.5)*60, -40);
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

    // Poisoned Buildings Update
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

                const bx = Transform.x[pb.entityId]; const by = Transform.y[pb.entityId];
                if (simulationRandom() < 0.2) {
                    ctx.spawnParticle(bx, by, 0x22c55e, 3, 0.6, (simulationRandom() - 0.5) * 30, -30);
                }

                // Poison any enemy workers delivering resources in 80px
                const qCount = queryGridInto(ctx.grid, bx, by, 80, qBuf);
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

    // 5. Global Diplomacy, Treaties & Environmental Auras Pass
    updateDiplomacyAndAurasPass(ctx);
}
