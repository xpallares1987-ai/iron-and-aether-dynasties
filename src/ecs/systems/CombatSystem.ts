import { simulationRandom } from '../../core/DeterministicRandom';
import { techFor } from '../../combat/TechState';
import { updateDiplomacyAndAurasPass } from './passes/DiplomacyAurasPass';
import type { GameContext } from '../Systems';
import {
    Masks,
    ComponentMask,
    Transform,
    Velocity,
    Combat,
    Faction,
    UnitType,
    HitFlashTimer,
    BuffTimer,
    BuffType,
    AbilityCooldown,
    HealAuraCooldown,
    UnitStance,
    StatusEffects,
    ConstructionProgress,
    MaterializeTimer,
    Garrison,
    GarrisonedIn,
    CreepState,
    HeroRunes,
    PetCompanionState,
    StealthState,
    HeroProgression,
    RelicVaultState,
    UnitLayer,
    WorkerState,
    AerialState,
    Flying,
    MajorDiplomacy,
    TacticalMicroState,
    MoraleState,
} from '../Components';
import { getVeterancyCooldownScale, recordCombatSurvivalXp } from '../../combat/Veterancy';
import { getCoreAbilityAttackCooldownScale } from '../../combat/UnitAbilities';
import { computeDefensiveKiteVector, type Vec2 } from './SteeringHelpers';
import { computePassiveRegenPerSec, decayWarbandMomentum } from '../../combat/FactionAsymmetry';
import { getPhalanxAntiCavalryMultiplier } from '../../morale/Formations';
import { isStaticStructure, isBuildingType, isFlyingType, isRangedOrTowerType } from '../structureTypes';
import {
    acquireEntityBuffer,
    releaseEntityBuffer,
    snapshotActiveEntitiesInto,
    acquireQueryBuffer,
    releaseQueryBuffer,
    queryGridCircleInto,
} from '../EntityPool';
import { SPATIAL_FLAG_COMBAT, SPATIAL_FLAG_FLYING } from '../SpatialHashGrid';
import {
    PLAYER_OR_AI_FACTION_MASK,
    findBestCombatTarget,
    findProjectileImpactTarget,
    getAllyFactionMask,
    queryCombatAlliesInRadius,
    queryCombatEnemiesInRadius,
    queryCombatUnitsInRadius,
    queryCorpsesInRadius,
    type CombatTargetQueryResult,
} from './passes/CombatSpatialQueries';
import { computeRelicVaultMasks, createCombatRuntime } from './combat/CombatContextRuntime';
import {
    processNonProjectileDeath,
    updateDivineAvatarManifestation,
    updateHeroAscendancyPassives,
    updateNavalAndOutpostSystems,
    updateObeliskAndMiracle,
    updateSiegeTowerAndSmartGate,
    updateStealthAndDetection,
    updateUnderdarkPortalTransit,
} from './combat/CombatWorldSystems';
import {
    updateHeroCooldownsAndKingAura,
    updateNeutralLandmark,
    updateWorldBossStateMachine,
} from './combat/CombatBossAndLandmarks';
import {
    updateGlobalBattlefieldHazards,
    updateHeroTalentAurasAndBarriers,
    updateSpecialUnitMechanics,
} from './combat/CombatSpecialUnitsAndHazards';

const KITE_SCRATCH: Vec2 = { x: 0, y: 0 };
const TARGET_QUERY_SCRATCH: CombatTargetQueryResult = {
    targetEnemy: -1,
    targetScore: -Infinity,
    closestThreatId: -1,
    closestThreatDistSq: 0,
};

export function combatSystem(ctx: GameContext) {
    decayWarbandMomentum(ctx.dt);
    const rt = createCombatRuntime(ctx);
    const {
        isNightNow,
        isOnBlight,
        spawnImpactSparks,
        calculateDamage,
        celebratePromotion,
        handleEntityDeath,
        applyProjectileDamage,
    } = rt;

    const activeMask = ComponentMask.Transform;

    // Iterate over a pooled Int32Array snapshot: deaths during the loop swap-and-pop ActiveEntities.dense,
    // which would otherwise skip the entity moved into the freed slot this tick.
    const dense = acquireEntityBuffer();
    try {
    const activeCount = snapshotActiveEntitiesInto(dense);
    const { titanHeartMask, phoenixCoreMask } = computeRelicVaultMasks(dense, activeCount);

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
                    const qCount = queryCorpsesInRadius(ctx.grid, hx, hy, 300, qBuf);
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

            updateObeliskAndMiracle(ctx, i);
            updateStealthAndDetection(ctx, i, hasCombat);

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

            updateHeroAscendancyPassives(ctx, i);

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

            updateUnderdarkPortalTransit(ctx, i);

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

            if (updateDivineAvatarManifestation(ctx, i)) continue;
            updateSiegeTowerAndSmartGate(ctx, i);
            if (updateNavalAndOutpostSystems(ctx, rt, i)) continue;

            if (Combat.hp[i] <= 0 && hasCombat && !isProjectile && !isExplosiveProjectile) {
                if (processNonProjectileDeath(ctx, rt, i, phoenixCoreMask)) continue;
            }

            updateWorldBossStateMachine(ctx, rt, i);
            
            const isStunned = (BuffType[i] === 4 && BuffTimer[i] > 0) || StatusEffects.stunTimer[i] > 0;
            const isOrc = (Faction[i] === 0 && ctx.playerFaction === 'Orcs') || (Faction[i] === 1 && ctx.playerFaction === 'Humans');
            
            if (isStunned) {
                // If stunned, decrement cooldowns but skip attacking
                if (Combat.attackCooldown[i] > 0) Combat.attackCooldown[i] -= ctx.dt;
                continue;
            }

            updateHeroCooldownsAndKingAura(ctx, i, isKing);

            if (Faction[i] === 3) {
                updateNeutralLandmark(ctx, i);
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
                                const qCount = queryCombatUnitsInRadius(ctx.grid, bx, by, 250, qBuf, PLAYER_OR_AI_FACTION_MASK);
                                for (let qi = 0; qi < qCount; qi++) {
                                    const p = qBuf[qi];
                                    if ((Masks[p] & ComponentMask.Combat) !== 0 && Faction[p] !== 2 && Faction[p] !== 3 && Combat.hp[p] > 0) {
                                        Combat.hp[p] -= 85;
                                        StatusEffects.stunTimer[p] = 2.5;
                                        ctx.spawnDamageText(Transform.x[p], Transform.y[p], '85 (Stun)', Faction[p] === 0, 0xd97706);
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
                                const qCount = queryCombatUnitsInRadius(ctx.grid, bx, by, 280, qBuf, PLAYER_OR_AI_FACTION_MASK);
                                for (let qi = 0; qi < qCount; qi++) {
                                    const p = qBuf[qi];
                                    if ((Masks[p] & ComponentMask.Combat) !== 0 && Faction[p] !== 2 && Faction[p] !== 3 && Combat.hp[p] > 0) {
                                        Combat.hp[p] -= 75;
                                        StatusEffects.burnTimer[p] = 4.0;
                                        ctx.spawnDamageText(Transform.x[p], Transform.y[p], '75 Burn', Faction[p] === 0, 0xb91c1c);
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
                                const qCount = queryCombatUnitsInRadius(ctx.grid, bx, by, 300, qBuf, PLAYER_OR_AI_FACTION_MASK);
                                for (let qi = 0; qi < qCount; qi++) {
                                    const p = qBuf[qi];
                                    if ((Masks[p] & ComponentMask.Combat) !== 0 && Faction[p] !== 2 && Faction[p] !== 3 && Combat.hp[p] > 0) {
                                        Combat.hp[p] -= 100;
                                        StatusEffects.slowTimer[p] = 4.5;
                                        ctx.spawnDamageText(Transform.x[p], Transform.y[p], '100 Slow', Faction[p] === 0, 0x0f766e);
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

                    const projX = Transform.x[i];
                    const projY = Transform.y[i];
                    const projFac = Faction[i];
                    const neighborId = findProjectileImpactTarget(ctx.grid, i, projX, projY, projFac, 6);

                    if (neighborId !== -1) {
                        const dmg = Combat.damage[i];
                        const isExplosive = UnitType[i] === 14;

                        if (isExplosive) {
                            const qBuf = acquireQueryBuffer();
                            try {
                                const qCount = queryCombatEnemiesInRadius(ctx.grid, projX, projY, 100, projFac, qBuf);
                                for (let qi = 0; qi < qCount; qi++) {
                                    const j = qBuf[qi];
                                    if (j !== i && (Masks[j] & ComponentMask.Combat) !== 0 && Faction[j] !== projFac && UnitType[j] !== 3 && UnitType[j] !== 14) {
                                        applyProjectileDamage(i, j, dmg, true);
                                    }
                                }
                            } finally {
                                releaseQueryBuffer();
                            }
                        } else {
                            applyProjectileDamage(i, neighborId, dmg, false);

                            // Roguelike Boon: Siege Fortification (Explosive Tower/Ranged Projectiles)
                            if (projFac === 0 && (ctx as any).boonManager?.hasBoon('siege_fortification')) {
                                const sStacks = (ctx as any).boonManager.getStack('siege_fortification');
                                const splashDmg = 30 + 15 * (sStacks - 1);
                                const qBuf = acquireQueryBuffer();
                                try {
                                    const qCount = queryCombatEnemiesInRadius(ctx.grid, projX, projY, 60, projFac, qBuf);
                                    for (let qi = 0; qi < qCount; qi++) {
                                        const j = qBuf[qi];
                                        if (j !== i && j !== neighborId && (Masks[j] & ComponentMask.Combat) !== 0 && Faction[j] !== projFac && UnitType[j] !== 3 && UnitType[j] !== 14) {
                                            applyProjectileDamage(i, j, splashDmg, false);
                                        }
                                    }
                                } finally {
                                    releaseQueryBuffer();
                                }
                                for (let p = 0; p < 12; p++) {
                                    ctx.spawnParticle(projX, projY, 0xff7700, 3, 0.4, (simulationRandom() - 0.5) * 120, (simulationRandom() - 0.5) * 120);
                                }
                            }

                            // Roguelike Boon: Chain Lightning (Ranged proc)
                            if (projFac === 0 && (ctx as any).boonManager?.hasBoon('chain_lightning')) {
                                const cStacks = (ctx as any).boonManager.getStack('chain_lightning');
                                const cChance = 0.25 + 0.15 * (cStacks - 1);
                                if (simulationRandom() < cChance) {
                                    const tx = Transform.x[neighborId];
                                    const ty = Transform.y[neighborId];
                                    ctx.spawnDamageText(tx, ty - 20, '⚡ CHAIN LIGHTNING!', false, 0x38bdf8);
                                    const qBuf = acquireQueryBuffer();
                                    try {
                                        const qCount = queryCombatEnemiesInRadius(ctx.grid, tx, ty, 150, projFac, qBuf);
                                        let zaps = 0;
                                        for (let qi = 0; qi < qCount; qi++) {
                                            const cn = qBuf[qi];
                                            if (cn !== neighborId && cn !== i && (Masks[cn] & ComponentMask.Combat) !== 0 && Faction[cn] !== projFac && Combat.hp[cn] > 0) {
                                                Combat.hp[cn] -= 35;
                                                HitFlashTimer[cn] = 0.1;
                                                ctx.spawnDamageText(Transform.x[cn], Transform.y[cn], '35', Faction[cn] === 0, 0x38bdf8);
                                                for (let p = 0; p < 6; p++) ctx.spawnParticle(Transform.x[cn], Transform.y[cn], 0x38bdf8, 3, 0.4, (simulationRandom() - 0.5) * 50, (simulationRandom() - 0.5) * 50);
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

                        ctx.audio.playSpatial('hit', projX, projY, (-ctx.camera.x + window.innerWidth / 2) / ctx.camera.scale, (-ctx.camera.y + window.innerHeight / 2) / ctx.camera.scale);

                        const pCount = isExplosive ? 40 : 5;
                        const pColor = isExplosive ? 0xffaa00 : 0xffff00;
                        for (let p = 0; p < pCount; p++) {
                            ctx.spawnParticle(projX, projY, pColor, isExplosive ? 4 : 2, isExplosive ? 0.6 : 0.3, (simulationRandom() - 0.5) * (isExplosive ? 200 : 100), (simulationRandom() - 0.5) * (isExplosive ? 200 : 100));
                        }
                        hit = true;
                    }

                    // Projectile missed everything but hit the ground, so it should be destroyed
                    if (!hit && isExplosiveProjectile) {
                        // Explode anyway!
                        const dmg = Combat.damage[i];
                        const qBuf = acquireQueryBuffer();
                        try {
                            const qCount = queryCombatEnemiesInRadius(ctx.grid, projX, projY, 100, projFac, qBuf);
                            for (let qi = 0; qi < qCount; qi++) {
                                const j = qBuf[qi];
                                if (j !== i && (Masks[j] & ComponentMask.Combat) !== 0 && Faction[j] !== projFac && UnitType[j] !== 3 && UnitType[j] !== 14) {
                                    const damageAmount = calculateDamage(dmg, Combat.damageType[i], Combat.armorType[j], j, i, true);
                                    Combat.hp[j] -= damageAmount;
                                    ctx.spawnDamageText(Transform.x[j], Transform.y[j], damageAmount, Faction[j] === 0);
                                    // Full death path: game over, corpses, XP and bounty.
                                    if (Combat.hp[j] <= 0) handleEntityDeath(j, projFac);
                                }
                            }
                        } finally {
                            releaseQueryBuffer();
                        }
                        const pCount = 40;
                        const pColor = 0xffaa00;
                        for (let p = 0; p < pCount; p++) {
                            ctx.spawnParticle(projX, projY, pColor, 4, 0.6, (simulationRandom() - 0.5) * 200, (simulationRandom() - 0.5) * 200);
                        }
                        ctx.audio.playSpatial('hit', projX, projY, (-ctx.camera.x + window.innerWidth / 2) / ctx.camera.scale, (-ctx.camera.y + window.innerHeight / 2) / ctx.camera.scale);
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
            
            const myType = UnitType[i];
            const myFaction = Faction[i];
            const myLayer = UnitLayer[i];
            const myX = Transform.x[i];
            const myY = Transform.y[i];
            const amIFlyer = isFlyingType(myType);
            const baseRange = Combat.attackRange[i];
            const amIRanged = baseRange > 30 || isRangedOrTowerType(myType);
            const isSiegeWeapon = myType === 26 || myType === 27;
            const napActive = MajorDiplomacy.napTimer > 0;
            const canAttackNow = Combat.attackCooldown[i] <= 0;
            const wantsKiteCheck = !canAttackNow && baseRange > 65 && Combat.attackCooldown[i] > 0.15 && TacticalMicroState.kiteTimer[i] <= 0;

            let effectiveRange = baseRange;
            if (canAttackNow) {
                if ((myType === 4 || myType === 45 || myType === 10) && techFor(ctx.tech, myFaction).ArrowSlits) {
                    effectiveRange += 30;
                } else if ((myType === 47 || myType === 48 || myType === 56 || myType === 58) && techFor(ctx.tech, myFaction).HeavyBroadsides) {
                    effectiveRange += 40;
                }
            }

            let targetEnemy = -1;

            if (canAttackNow || wantsKiteCheck) {
                const kiteThreshold = UnitStance[i] === 1 ? baseRange * 0.72 : baseRange * 0.56;
                const searchRadius = canAttackNow ? effectiveRange : kiteThreshold;

                findBestCombatTarget(
                    ctx.grid,
                    i,
                    myX,
                    myY,
                    searchRadius,
                    myType,
                    myFaction,
                    myLayer,
                    amIFlyer,
                    amIRanged,
                    isSiegeWeapon,
                    napActive,
                    wantsKiteCheck,
                    TARGET_QUERY_SCRATCH
                );
                targetEnemy = TARGET_QUERY_SCRATCH.targetEnemy;
                const closestThreatId = TARGET_QUERY_SCRATCH.closestThreatId;

                // Ranged units stutter-step / defensive kiting once per entity against the closest closing threat
                if (wantsKiteCheck && closestThreatId !== -1) {
                    const kite = computeDefensiveKiteVector(
                        myX,
                        myY,
                        Transform.x[closestThreatId],
                        Transform.y[closestThreatId],
                        baseRange,
                        Combat.attackCooldown[i],
                        UnitStance[i],
                        i,
                        KITE_SCRATCH
                    );
                    if (kite) {
                        TacticalMicroState.kiteTimer[i] = 0.48;
                        TacticalMicroState.kiteDirX[i] = kite.x;
                        TacticalMicroState.kiteDirY[i] = kite.y;
                    }
                }
            }

            if (targetEnemy !== -1) {
                const dx = Transform.x[targetEnemy] - Transform.x[i];
                const dy = Transform.y[targetEnemy] - Transform.y[i];
                const distSq = dx * dx + dy * dy;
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
                                continue;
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
                                    const qCount = queryCombatAlliesInRadius(ctx.grid, Transform.x[targetEnemy], Transform.y[targetEnemy], 90, Faction[targetEnemy], qBuf);
                                    for (let qi = 0; qi < qCount; qi++) {
                                        const ct = qBuf[qi];
                                        if (ct !== targetEnemy && ct !== i && (Masks[ct] & ComponentMask.Combat) !== 0 && Faction[ct] === Faction[targetEnemy] && Combat.hp[ct] > 0) {
                                            Combat.hp[ct] -= cleaveDmg;
                                            ctx.onUnitDamage?.(i, UnitType[i], Faction[i], cleaveDmg);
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
                                const beforeSelfHp = Combat.hp[i];
                                Combat.hp[i] = Math.min(Combat.maxHp[i], beforeSelfHp + lifestealAmt);
                                const actualLs = Combat.hp[i] - beforeSelfHp;
                                if (actualLs > 0) ctx.onUnitHeal?.(i, UnitType[i], Faction[i], actualLs);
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
                                            const qCount = queryCombatAlliesInRadius(ctx.grid, Transform.x[targetEnemy], Transform.y[targetEnemy], 80, Faction[targetEnemy], qBuf);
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
                                        const qCount = queryCombatAlliesInRadius(ctx.grid, Transform.x[targetEnemy], Transform.y[targetEnemy], 120, Faction[targetEnemy], qBuf);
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
                                    const beforeLifeHp = Combat.hp[i];
                                    Combat.hp[i] = Math.min(Combat.maxHp[i], beforeLifeHp + lifeHeal);
                                    const actualLifeHeal = Combat.hp[i] - beforeLifeHp;
                                    if (actualLifeHeal > 0) ctx.onUnitHeal?.(i, UnitType[i], Faction[i], actualLifeHeal);
                                } else if (heroSetBonus === 9 || heroSetBonus === 10) { // Void
                                    Combat.hp[targetEnemy] -= 25;
                                    ctx.onUnitDamage?.(i, UnitType[i], Faction[i], 25);
                                    ctx.spawnDamageText(Transform.x[targetEnemy], Transform.y[targetEnemy] - 15, '25 🌌', false, 0xa855f7);
                                    if (heroSetBonus === 10 && simulationRandom() < 0.20) {
                                        ctx.spawnDamageText(Transform.x[targetEnemy], Transform.y[targetEnemy] - 30, '🕳️ VOID SINGULARITY! -80', false, 0x7c3aed);
                                        const qBuf = acquireQueryBuffer();
                                        try {
                                            const qCount = queryCombatAlliesInRadius(ctx.grid, Transform.x[targetEnemy], Transform.y[targetEnemy], 100, Faction[targetEnemy], qBuf);
                                            for (let qi = 0; qi < qCount; qi++) {
                                                const st = qBuf[qi];
                                                if (st !== i && (Masks[st] & ComponentMask.Combat) !== 0 && Faction[st] === Faction[targetEnemy] && Combat.hp[st] > 0) {
                                                    Combat.hp[st] -= 80;
                                                    ctx.onUnitDamage?.(i, UnitType[i], Faction[i], 80);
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
                            if (dmg > 0) {
                                ctx.onUnitDamage?.(i, UnitType[i], Faction[i], dmg);
                            }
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
                                        const qCount = queryCombatAlliesInRadius(ctx.grid, tx, ty, 60, Faction[targetEnemy], qBuf);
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
                                            const qCount = queryCombatAlliesInRadius(ctx.grid, tx, ty, 120, Faction[targetEnemy], qBuf);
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
                                    const beforeVoidHp = Combat.hp[i];
                                    Combat.hp[i] = Math.min(Combat.maxHp[i], beforeVoidHp + healAmt);
                                    const actualVoidHeal = Combat.hp[i] - beforeVoidHp;
                                    if (actualVoidHeal > 0) ctx.onUnitHeal?.(i, UnitType[i], Faction[i], actualVoidHeal);
                                    Combat.hp[targetEnemy] -= 20; // Extra Void Armor-Piercing damage
                                    ctx.onUnitDamage?.(i, UnitType[i], Faction[i], 20);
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
                                        const qCount = queryCombatAlliesInRadius(ctx.grid, tx, ty, 150, Faction[targetEnemy], qBuf);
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
                                    const qCount = queryCombatAlliesInRadius(ctx.grid, Transform.x[targetEnemy], Transform.y[targetEnemy], splashRadius, Faction[targetEnemy], qBuf);
                                    for (let qi = 0; qi < qCount; qi++) {
                                        const n = qBuf[qi];
                                        if (n !== targetEnemy && n !== i && (Masks[n] & ComponentMask.Combat) !== 0 && Faction[n] === Faction[targetEnemy]) {
                                            Combat.hp[n] -= dmg * splashMult;
                                            HitFlashTimer[n] = 0.1;
                                            ctx.spawnDamageText(Transform.x[n], Transform.y[n], dmg * splashMult, Faction[n] === 0);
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
                            } else {
                                // Both combatants survived the melee clash — award combat survival XP
                                celebratePromotion(targetEnemy, recordCombatSurvivalXp(targetEnemy, dmg, true));
                                if (Combat.hp[i] > 0) {
                                    celebratePromotion(i, recordCombatSurvivalXp(i, dmg, false));
                                }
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
                                    const qCount = queryGridCircleInto(ctx.grid, Transform.x[targetEnemy], Transform.y[targetEnemy], 60, qBuf, SPATIAL_FLAG_COMBAT | SPATIAL_FLAG_FLYING, getAllyFactionMask(Faction[targetEnemy]));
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
                                    const qCount = queryCombatAlliesInRadius(ctx.grid, Transform.x[targetEnemy], Transform.y[targetEnemy], 100, Faction[targetEnemy], qBuf);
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
                        Combat.attackCooldown[i] = baseCooldown * getVeterancyCooldownScale(i) * getCoreAbilityAttackCooldownScale(i); 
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
            if (hasCombat && Combat.hp[i] > 0 && Combat.hp[i] < Combat.maxHp[i]) {
                const fac = Faction[i];
                const facName = fac === 0 ? ctx.playerFaction : (fac === 1 ? ctx.aiFaction : '');
                if (facName) {
                    const regen = computePassiveRegenPerSec(
                        facName,
                        isBuildingType(UnitType[i]),
                        isOnBlight(Transform.x[i], Transform.y[i]),
                        isNightNow
                    );
                    if (regen > 0) {
                        Combat.hp[i] = Math.min(Combat.maxHp[i], Combat.hp[i] + regen * ctx.dt);
                    }
                }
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
                        const hasHolyRadiance = Faction[i] === 0 && (ctx as any).boonManager?.hasBoon('holy_radiance');
                        const qCount = hasHolyRadiance
                            ? queryCombatUnitsInRadius(ctx.grid, hx, hy, auraRange, qBuf)
                            : queryCombatAlliesInRadius(ctx.grid, hx, hy, auraRange, Faction[i], qBuf);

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
                        const qCount = queryCombatAlliesInRadius(ctx.grid, hx, hy, 150, Faction[i], qBuf);
                        for (let qi = 0; qi < qCount; qi++) {
                            const n = qBuf[qi];
                            if (Faction[n] === Faction[i] && (Masks[n] & ComponentMask.Combat) !== 0) {
                                StatusEffects.speedTimer[n] = 1.2;
                                StatusEffects.regenTimer[n] = 1.2;
                                if (simulationRandom() < 0.3) {
                                    ctx.spawnParticle(Transform.x[n], Transform.y[n], 0x7e22ce, 1, 0.5, 0, -30);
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
                    const qCount = queryCombatAlliesInRadius(ctx.grid, Transform.x[i], Transform.y[i], 160, Faction[i], qBuf);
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
                    const qCount = queryCombatAlliesInRadius(ctx.grid, Transform.x[i], Transform.y[i], 220, Faction[i], qBuf);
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
                    const qCount = queryCombatAlliesInRadius(ctx.grid, Transform.x[i], Transform.y[i], 220, Faction[i], qBuf);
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
                    const qCount = queryGridCircleInto(ctx.grid, Transform.x[i], Transform.y[i], 200, qBuf, SPATIAL_FLAG_COMBAT | SPATIAL_FLAG_FLYING, getAllyFactionMask(Faction[i]));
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

            updateHeroTalentAurasAndBarriers(ctx, rt, i);
            updateSpecialUnitMechanics(ctx, i);
        }
    }
    } finally {
        releaseEntityBuffer();
    }

    // Global (non-per-entity) battlefield hazards: flak clouds, fissures, satchels, poisoned buildings.
    updateGlobalBattlefieldHazards(ctx);

    // 5. Global Diplomacy, Treaties & Environmental Auras Pass
    updateDiplomacyAndAurasPass(ctx);
}
