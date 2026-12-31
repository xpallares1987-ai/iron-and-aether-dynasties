import { simulationRandom } from '../../../core/DeterministicRandom';
import { techFor } from '../../../combat/TechState';
import type { GameContext } from '../../Systems';
import {
    BuffTimer,
    BuffType,
    Combat,
    ComponentMask,
    Faction,
    Garrison,
    GarrisonedIn,
    HeroProgression,
    HitFlashTimer,
    Masks,
    ProjectileOwner,
    RelicVaultState,
    StatusEffects,
    Transform,
    UnitType,
    Velocity,
    WorldBossState,
} from '../../Components';
import { calculateDamage as calcDamageModular, isBiologicalUnit, type DamageContext } from '../../../combat/DamageCalculator';
import { getVeterancyDamageTakenScale, recordCombatSurvivalXp, recordUnitKill, type PromotionResult } from '../../../combat/Veterancy';
import {
    computeAsymmetricAttackMultiplier,
    computeAsymmetricDefenseMultiplier,
    computePillageGold,
    recordOrcCombatMomentum,
    type AsymmetricCombatContext,
} from '../../../combat/FactionAsymmetry';
import { isBuildingType, isStaticStructure } from '../../structureTypes';
import { acquireQueryBuffer, releaseQueryBuffer } from '../../EntityPool';
import { queryCombatAlliesInRadius } from '../passes/CombatSpatialQueries';
import { TileType } from '../../../map/MapGenerator';
import { WEATHER_BASE_MODIFIERS } from '../../../weather/WeatherModifiers';

export const GREEN_CREEP_DROPS = ['potion_health', 'potion_speed', 'claws_attack_6', 'ring_protection'] as const;
export const ORANGE_CREEP_DROPS = ['potion_invuln', 'boots_speed', 'mask_vampirism', 'cloak_shadows', 'circlet_nobility', 'orb_frost', 'orb_fire', 'scroll_healing'] as const;
export const RED_CREEP_DROPS = ['claws_attack_12', 'crown_kings', 'pendant_vitality', 'scroll_summon_golem', 'tome_exp'] as const;
export const BOSS_CREEP_DROPS = ['orb_fire', 'orb_frost', 'crown_kings', 'mask_vampirism', 'aegis_immortal'] as const;

let activeCombatCtx: GameContext | null = null;

const ASYM_ATK_CTX: AsymmetricCombatContext = {
    factionName: undefined,
    factionIndex: 0,
    nearFriendlyBuilding: false,
    onBlight: false,
    inBrush: false,
    isNight: false,
};

const ASYM_DEF_CTX: AsymmetricCombatContext = {
    factionName: undefined,
    factionIndex: 0,
    nearFriendlyBuilding: false,
    onBlight: false,
    inBrush: false,
    isNight: false,
};

const pooledDamageCtx: DamageContext = {
    playerFaction: undefined,
    aiFaction: undefined,
    onHeatedShot: (_tId, tx, ty) => {
        activeCombatCtx?.spawnDamageText(tx, ty - 15, '🔥 HEATED SHOT!', false, 0xf97316);
    },
};

export interface CombatRuntime {
    isNightNow: boolean;
    isOnBlight: (x: number, y: number) => boolean;
    spawnExplosion: (x: number, y: number, color: number, count: number, size: number) => void;
    spawnImpactSparks: (
        hitX: number,
        hitY: number,
        dirX: number,
        dirY: number,
        damageType: number,
        isExplosive?: boolean,
    ) => void;
    calculateDamage: (
        dmg: number,
        dType: number,
        aType: number,
        targetId?: number,
        attackerId?: number,
        isAoE?: boolean,
    ) => number;
    tryResurrect: (deadId: number) => void;
    celebratePromotion: (entityId: number, promo: PromotionResult | null) => void;
    handleEntityDeath: (deadId: number, killerFaction?: number, killerEntityId?: number) => void;
    applyProjectileDamage: (projId: number, idToDamage: number, baseDamage: number, isExplosive: boolean) => void;
}

export interface RelicVaultMasks {
    titanHeartMask: number;
    phoenixCoreMask: number;
}

/**
 * Precomputes Relic Vault faction bitmasks once per tick (0 allocations).
 * Bit (1 << faction): titanHeartMask (pedestal === 1), phoenixCoreMask (pedestal === 4).
 */
export function computeRelicVaultMasks(dense: Int32Array, activeCount: number): RelicVaultMasks {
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
    return { titanHeartMask, phoenixCoreMask };
}

/**
 * Configures pooled per-tick combat helpers: damage resolution, death handling,
 * promotion celebrations, VFX sparks, and projectile impact resolution.
 */
export function createCombatRuntime(ctx: GameContext): CombatRuntime {
    activeCombatCtx = ctx;
    pooledDamageCtx.playerFaction = ctx.playerFaction;
    pooledDamageCtx.aiFaction = (ctx as any).aiFaction;
    pooledDamageCtx.getElevation = ctx.getElevationAt;
    pooledDamageCtx.globalDamageMult = ctx.globalDamageMult ?? 1.0;
    pooledDamageCtx.currentWeather = ctx.currentWeather;
    pooledDamageCtx.isWaterFrozen = ctx.isWaterFrozen;

    const isNightNow = ctx.darkness > 0.25;
    const mapCols = ctx.tileGrid ? ctx.tileGrid.length : 0;

    const isOnBlight = (x: number, y: number): boolean => {
        if (!ctx.blightMap || mapCols <= 0) return false;
        const c = Math.floor(x / 20);
        const r = Math.floor(y / 20);
        const idx = r * mapCols + c;
        return idx >= 0 && idx < ctx.blightMap.length && ctx.blightMap[idx] === 1;
    };

    pooledDamageCtx.getAsymmetricAttackMult = (atkId: number, tgtId: number) => {
        const fac = Faction[atkId];
        const facName = fac === 0 ? ctx.playerFaction : (fac === 1 ? ctx.aiFaction : undefined);
        if (facName === 'Orcs') {
            recordOrcCombatMomentum(fac, 0.06);
            const pillage = computePillageGold(facName, isBuildingType(UnitType[tgtId]), 1);
            if (pillage > 0) {
                if (fac === 0) ctx.addResource(pillage, 0);
                else if (fac === 1) ctx.addResourceAI(pillage, 0);
            }
        }
        ASYM_ATK_CTX.factionName = facName;
        ASYM_ATK_CTX.factionIndex = fac;
        ASYM_ATK_CTX.nearFriendlyBuilding = false;
        ASYM_ATK_CTX.onBlight = isOnBlight(Transform.x[atkId], Transform.y[atkId]);
        ASYM_ATK_CTX.inBrush = false;
        ASYM_ATK_CTX.isNight = isNightNow;
        return computeAsymmetricAttackMultiplier(ASYM_ATK_CTX);
    };

    pooledDamageCtx.getAsymmetricDefenseMult = (tgtId: number) => {
        const fac = Faction[tgtId];
        const facName = fac === 0 ? ctx.playerFaction : (fac === 1 ? ctx.aiFaction : undefined);
        let nearHome = false;
        if (facName === 'Humans') {
            const base = fac === 0 ? ctx.playerBase : ctx.enemyBase;
            const hdx = Transform.x[tgtId] - base.x;
            const hdy = Transform.y[tgtId] - base.y;
            nearHome = (hdx * hdx + hdy * hdy) <= 48400; // 220^2
        }
        ASYM_DEF_CTX.factionName = facName;
        ASYM_DEF_CTX.factionIndex = fac;
        ASYM_DEF_CTX.nearFriendlyBuilding = nearHome;
        ASYM_DEF_CTX.onBlight = isOnBlight(Transform.x[tgtId], Transform.y[tgtId]);
        ASYM_DEF_CTX.inBrush = false;
        ASYM_DEF_CTX.isNight = isNightNow;
        return computeAsymmetricDefenseMultiplier(ASYM_DEF_CTX);
    };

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
        isExplosive: boolean = false,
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

    const calculateDamage = (
        dmg: number,
        dType: number,
        aType: number,
        targetId?: number,
        attackerId?: number,
        isAoE: boolean = false,
    ) => {
        pooledDamageCtx.isAoE = isAoE;
        if (targetId !== undefined && ctx.tileGrid && mapCols > 0) {
            const tx = Transform.x[targetId];
            const ty = Transform.y[targetId];
            const tc = Math.max(0, Math.min(mapCols - 1, Math.floor(tx / 20)));
            const tr = Math.max(0, Math.min((ctx.tileGrid[0]?.length ?? 1) - 1, Math.floor(ty / 20)));
            pooledDamageCtx.targetTile = (ctx.tileGrid[tc]?.[tr] ?? TileType.Grass) as TileType;
            pooledDamageCtx.targetElevation = ctx.getElevationAt ? ctx.getElevationAt(tx, ty) : 1;
        } else {
            pooledDamageCtx.targetTile = undefined;
            pooledDamageCtx.targetElevation = undefined;
        }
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

    const celebratePromotion = (entityId: number, promo: PromotionResult | null) => {
        if (!promo) return;
        ctx.onVeteranKill?.(
            entityId,
            UnitType[entityId],
            Faction[entityId],
            promo.kills,
            promo.newRank,
            promo.promoted,
        );
        if (promo.promoted) {
            const kx = Transform.x[entityId];
            const ky = Transform.y[entityId];
            ctx.spawnDamageText(kx, ky - 26, `${promo.shortTag} ${promo.title.toUpperCase()}!`, false, promo.color);
            for (let p = 0; p < 12; p++) {
                const ang = (p / 12) * Math.PI * 2;
                ctx.spawnParticle(kx, ky - 6, promo.color, 3.2, 0.55, Math.cos(ang) * 75, Math.sin(ang) * 75 - 24);
            }
            if (Faction[entityId] === 0 && ctx.audio) {
                const camX = (-ctx.camera.x + window.innerWidth / 2) / ctx.camera.scale;
                const camY = (-ctx.camera.y + window.innerHeight / 2) / ctx.camera.scale;
                ctx.audio.playSpatial(promo.newRank >= 3 ? 'morale_rally_horn' : 'deposit', kx, ky, camX, camY);
            }
        }
    };

    const handleEntityDeath = (deadId: number, killerFaction: number = -1, killerEntityId: number = -1) => {
        ctx.grid.markCombatInactive?.(deadId);
        const uType = UnitType[deadId];
        const fac = Faction[deadId];
        const dx = Transform.x[deadId];
        const dy = Transform.y[deadId];

        ctx.onVeteranFallen?.(deadId);

        // Award unit veterancy kill & celebrate rank promotions
        if (killerEntityId >= 0 && killerEntityId !== deadId && Faction[killerEntityId] !== fac) {
            celebratePromotion(killerEntityId, recordUnitKill(killerEntityId));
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
            if (uType === 83 || uType === 84 || uType === 85) {
                if (simulationRandom() < 0.55) {
                    const itm = GREEN_CREEP_DROPS[Math.floor(simulationRandom() * GREEN_CREEP_DROPS.length)];
                    hm.spawnGroundItem(itm, dx, dy);
                }
            } else if (uType === 86 || uType === 87 || uType === 88) {
                if (simulationRandom() < 0.80) {
                    const itm = ORANGE_CREEP_DROPS[Math.floor(simulationRandom() * ORANGE_CREEP_DROPS.length)];
                    hm.spawnGroundItem(itm, dx, dy);
                }
            } else if (uType === 89 || uType === 90 || uType === 91) {
                const itm = RED_CREEP_DROPS[Math.floor(simulationRandom() * RED_CREEP_DROPS.length)];
                hm.spawnGroundItem(itm, dx, dy);
            } else if (uType === 92 || uType === 93 || uType === 94) {
                hm.spawnGroundItem('relic_shard', dx, dy);
                const itm = BOSS_CREEP_DROPS[Math.floor(simulationRandom() * BOSS_CREEP_DROPS.length)];
                hm.spawnGroundItem(itm, dx + 20, dy + 10);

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
            spawnExplosion(dx, dy, 0xaa0000, 15, 2);
        }

        const isHeroUnit = (Masks[deadId] & ComponentMask.Hero) !== 0 || uType === 15;
        const isTownHallUnit = uType === 5 || uType === 75 || uType === 76 || uType === 77 || uType === 78 || uType === 79 || uType === 80 || uType === 81;
        if (ctx.onCriticalEntityDeath) {
            if (isHeroUnit || isTownHallUnit || isBld) {
                ctx.onCriticalEntityDeath(deadId, fac, uType);
                if (isTownHallUnit || isHeroUnit) {
                    if (ctx.cameraShake) ctx.cameraShake(20);
                }
            }
        } else if (uType === 5 || uType === 15 || uType === 19 || uType === 75 || uType === 76 || uType === 77 || uType === 78 || uType === 79 || uType === 80 || uType === 81) {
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
                const bCount = queryCombatAlliesInRadius(ctx.grid, dx, dy, 80, 1, blastBuf);
                for (let bi = 0; bi < bCount; bi++) {
                    const j = blastBuf[bi];
                    if (j !== deadId && (Masks[j] & ComponentMask.Combat) !== 0 && Faction[j] === 1 && Combat.hp[j] > 0) {
                        Combat.hp[j] -= blastDmg;
                        ctx.spawnDamageText(Transform.x[j], Transform.y[j], blastDmg, false, 0xff7700);
                        if (Combat.hp[j] <= 0) handleEntityDeath(j, 0);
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

    const applyProjectileDamage = (projId: number, idToDamage: number, baseDamage: number, isExplosive: boolean) => {
        let damageAmount = calculateDamage(baseDamage, Combat.damageType[projId], Combat.armorType[idToDamage], idToDamage, projId, isExplosive);
        if (BuffType[idToDamage] === 1 && BuffTimer[idToDamage] > 0) damageAmount *= 0.5;
        if (BuffType[idToDamage] === 2 && BuffTimer[idToDamage] > 0) damageAmount *= 1.2;
        const targetIsOrc = (Faction[idToDamage] === 0 && ctx.playerFaction === 'Orcs') || (Faction[idToDamage] === 1 && ctx.playerFaction === 'Humans');
        if (!targetIsOrc && UnitType[idToDamage] === 0 && techFor(ctx.tech, Faction[idToDamage]).HumanDefend && Combat.damageType[projId] === 1) damageAmount *= 0.5;

        // Directional Micro-Cover Damage Reduction & Suppression
        if (ctx.tacticalCoverManager) {
            const coverMult = ctx.tacticalCoverManager.getCoverDamageMultiplier(idToDamage, projId);
            damageAmount *= coverMult;
            const suppAmount = isExplosive ? 30 : (UnitType[projId] === 231 ? 35 : 12);
            ctx.tacticalCoverManager.applySuppression(idToDamage, suppAmount);
        }

        // Tactical Weather Evasion (Sandstorm 15% projectile miss; ranged/magic damage multipliers live in DamageCalculator)
        const weatherMod = ctx.currentWeather ? WEATHER_BASE_MODIFIERS[ctx.currentWeather] : null;
        if (weatherMod && weatherMod.evasionChance > 0 && simulationRandom() < weatherMod.evasionChance) {
            ctx.spawnDamageText(Transform.x[idToDamage], Transform.y[idToDamage] - 15, 'Miss! (Sandstorm)', false, 0xd97706);
            return;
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
        if (damageAmount > 0) {
            const dmgOwner = ProjectileOwner[projId];
            if (dmgOwner >= 0) {
                ctx.onUnitDamage?.(dmgOwner, UnitType[dmgOwner], Faction[dmgOwner], damageAmount);
            } else {
                ctx.onUnitDamage?.(-1, UnitType[projId], Faction[projId], damageAmount);
            }
        }

        // Status effects
        if (UnitType[projId] === 14) StatusEffects.burnTimer[idToDamage] = 3.0;
        if (Combat.damageType[projId] === 2) {
            if (Faction[projId] === 1) StatusEffects.poisonTimer[idToDamage] = 5.0;
            else StatusEffects.burnTimer[idToDamage] = 4.0;
        }
        if (ctx.currentWeather === 'Rain') {
            StatusEffects.burnTimer[idToDamage] = 0;
        }
        if (ctx.currentWeather === 'Blizzard' && StatusEffects.stunTimer[idToDamage] > 0) {
            StatusEffects.stunTimer[idToDamage] *= 1.35;
        }

        HitFlashTimer[idToDamage] = isExplosive ? 0.18 : 0.13;
        if (ctx.moraleManager) {
            ctx.moraleManager.applyCombatHitMoraleShock(projId, idToDamage, damageAmount);
        }

        const tDx = Transform.x[idToDamage] - Transform.x[projId];
        const tDy = Transform.y[idToDamage] - Transform.y[projId];
        const tDist = Math.sqrt(tDx * tDx + tDy * tDy);
        const impactDirX = tDist > 0.1 ? tDx / tDist : (Velocity.x[projId] || 1);
        const impactDirY = tDist > 0.1 ? tDy / tDist : (Velocity.y[projId] || 0);
        spawnImpactSparks(Transform.x[idToDamage], Transform.y[idToDamage], impactDirX, impactDirY, Combat.damageType[projId], isExplosive);
        if (tDist > 0.1 && !isStaticStructure(UnitType[idToDamage])) {
            Transform.x[idToDamage] += (tDx / tDist) * 5;
            Transform.y[idToDamage] += (tDy / tDist) * 5;
        }

        ctx.spawnDamageText(Transform.x[idToDamage], Transform.y[idToDamage], damageAmount, Faction[idToDamage] === 0);
        if (Faction[idToDamage] === 0) {
            ctx.onAttackAlert?.(Transform.x[idToDamage], Transform.y[idToDamage]);
        }

        if (Combat.hp[idToDamage] <= 0) {
            handleEntityDeath(idToDamage, Faction[projId], ProjectileOwner[projId]);
        } else {
            celebratePromotion(idToDamage, recordCombatSurvivalXp(idToDamage, damageAmount, true));
            const ownerId = ProjectileOwner[projId];
            if (ownerId >= 0 && ownerId !== idToDamage && Faction[ownerId] !== Faction[idToDamage]) {
                celebratePromotion(ownerId, recordCombatSurvivalXp(ownerId, damageAmount, false));
            }
        }
    };

    return {
        isNightNow,
        isOnBlight,
        spawnExplosion,
        spawnImpactSparks,
        calculateDamage,
        tryResurrect,
        celebratePromotion,
        handleEntityDeath,
        applyProjectileDamage,
    };
}
