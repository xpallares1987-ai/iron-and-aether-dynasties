import { simulationRandom } from '../../../core/DeterministicRandom';
import type { GameContext } from '../../Systems';
import {
    ActiveHazardAuras,
    BuffTimer,
    BuffType,
    Combat,
    ComponentMask,
    Faction,
    HeroCooldowns,
    HitFlashTimer,
    Masks,
    Transform,
    UnitType,
    WorldBossState,
} from '../../Components';
import { acquireQueryBuffer, releaseQueryBuffer } from '../../EntityPool';
import {
    NON_CREEP_FACTION_MASK,
    queryCombatAlliesInRadius,
    queryCombatUnitsInRadius,
} from '../passes/CombatSpatialQueries';
import type { CombatRuntime } from './CombatContextRuntime';
import {
    computeHeroCooldownTickRate,
    tickHeroCooldowns,
} from '../../../heroes/HeroSkillCatalog';
import {
    getTelegraphCooldownForBoss,
    getTelegraphDamageForBoss,
    getTelegraphDurationForBoss,
    getTelegraphRadiusForBoss,
    getWorldBossProfile,
} from '../../../combat/BossTelegraphs';

/** Epic World Boss state machine: Phase 2 adds & surge, Phase 3 soft enrage, telegraphed AoE detonation. */
export function updateWorldBossStateMachine(ctx: GameContext, rt: CombatRuntime, i: number): void {
    if (WorldBossState.isWorldBoss[i] !== 1 || Combat.hp[i] <= 0) return;

    const curHp = Combat.hp[i];
    const maxHp = Combat.maxHp[i];
    const bx = Transform.x[i];
    const by = Transform.y[i];
    const ut = UnitType[i];
    const profile = getWorldBossProfile(ut);

    // 1. Phase 2 Transition (at 66% HP)
    if (curHp <= maxHp * 0.66 && WorldBossState.phase[i] === 1) {
        WorldBossState.phase[i] = 2;
        WorldBossState.transitionTimer[i] = 12.0;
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
        ctx.spawnDamageText(bx, by - 45, `PHASE 2: ${profile.phase2Label.toUpperCase()}!`, true, 0xfbbf24);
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
        ctx.spawnDamageText(bx, by - 45, `PHASE 3: ${profile.phase3Label.toUpperCase()} (+25 Dmg)!`, true, 0xef4444);
    }

    // 3. Phase 2 Untargetable Countdown
    if (WorldBossState.transitionTimer[i] > 0) {
        WorldBossState.transitionTimer[i] -= ctx.dt;
    }

    const isEnraged = WorldBossState.isEnraged[i] === 1;

    // 4. Ability Cooldown & Telegraph Initiation
    if (WorldBossState.abilityCooldown[i] > 0) {
        WorldBossState.abilityCooldown[i] -= ctx.dt;
    } else if (WorldBossState.telegraphTimer[i] <= 0) {
        let targetX = bx;
        let targetY = by;
        const qBuf = acquireQueryBuffer();
        try {
            const searchRadius = isEnraged ? 270 : 220;
            const qCount = queryCombatUnitsInRadius(ctx.grid, bx, by, searchRadius, qBuf, NON_CREEP_FACTION_MASK);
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

        const windup = getTelegraphDurationForBoss(ut, isEnraged);
        const blastRadius = getTelegraphRadiusForBoss(ut, isEnraged);
        const nextCd = getTelegraphCooldownForBoss(ut, isEnraged);

        WorldBossState.telegraphType[i] = profile.telegraph.telegraphType;
        WorldBossState.telegraphTimer[i] = windup;
        WorldBossState.telegraphX[i] = targetX;
        WorldBossState.telegraphY[i] = targetY;
        WorldBossState.telegraphRadius[i] = blastRadius;
        WorldBossState.abilityCooldown[i] = nextCd;

        const abilityLabel = isEnraged
            ? profile.telegraph.enragedAbilityName
            : profile.telegraph.abilityName;
        ctx.spawnDamageText(targetX, targetY - 24, `${abilityLabel}!`, true, profile.telegraph.primaryColor);
    }

    // 5. Telegraph Detonation
    if (WorldBossState.telegraphTimer[i] > 0) {
        WorldBossState.telegraphTimer[i] -= ctx.dt;
        if (WorldBossState.telegraphTimer[i] <= 0) {
            const tx = WorldBossState.telegraphX[i];
            const ty = WorldBossState.telegraphY[i];
            const trad = WorldBossState.telegraphRadius[i];
            const tType = WorldBossState.telegraphType[i];
            const blastDmg = getTelegraphDamageForBoss(ut, isEnraged);

            const qBuf = acquireQueryBuffer();
            try {
                const qCount = queryCombatUnitsInRadius(ctx.grid, tx, ty, trad, qBuf, NON_CREEP_FACTION_MASK);
                for (let qi = 0; qi < qCount; qi++) {
                    const c = qBuf[qi];
                    if (Faction[c] !== 2 && (Masks[c] & ComponentMask.Combat) !== 0 && Combat.hp[c] > 0) {
                        Combat.hp[c] -= blastDmg;
                        HitFlashTimer[c] = 0.2;
                        ctx.spawnDamageText(Transform.x[c], Transform.y[c], `-${blastDmg} Boss Blast!`, Faction[c] === 0, profile.telegraph.primaryColor);
                        if (Combat.hp[c] <= 0) rt.handleEntityDeath(c, 2);
                    }
                }
            } finally {
                releaseQueryBuffer();
            }

            const hType = tType === 1 ? 'magma' : (tType === 2 ? 'whirlpool' : 'void_rift');
            ActiveHazardAuras.push({
                x: tx,
                y: ty,
                radius: trad * 0.9,
                dps: isEnraged ? 40 : 30,
                life: 10.0,
                maxLife: 10.0,
                type: hType,
            });

            if (ctx.effectManager) {
                const blastCol = tType === 1 ? 0xef4444 : (tType === 2 ? 0x06b6d4 : 0xa855f7);
                ctx.effectManager.addShockwave(tx, ty, trad, blastCol, 0.7, 6, 0.3);
            }
            if (ctx.cameraShake) ctx.cameraShake(isEnraged ? 14 : 10);
            WorldBossState.telegraphTimer[i] = 0;
        }
    }
}

/** Ticks Hero ability cooldowns (all 9 heroes + ultimates + Arcane Wellspring CDR), King healing aura, and Avatar of Wrath boon. */
export function updateHeroCooldownsAndKingAura(ctx: GameContext, i: number, isKing: boolean): void {
    const hasHeroicMastery = Faction[i] === 0 && (ctx as any).boonManager?.hasBoon('heroic_mastery');
    const hmStacks = hasHeroicMastery ? ((ctx as any).boonManager.getStack('heroic_mastery') || 0) : 0;
    const heroCdMult = computeHeroCooldownTickRate(i, hmStacks);

    tickHeroCooldowns(i, ctx.dt, heroCdMult);

    if (isKing) {
        const kingAuraRadius = hasHeroicMastery ? 400 : 250;
        const kingHealRate = hasHeroicMastery ? 12 : 5;
        const qBuf = acquireQueryBuffer();
        try {
            const qCount = queryCombatAlliesInRadius(ctx.grid, Transform.x[i], Transform.y[i], kingAuraRadius, Faction[i], qBuf);
            for (let qi = 0; qi < qCount; qi++) {
                const n = qBuf[qi];
                if (Faction[n] === Faction[i] && n !== i && (Masks[n] & ComponentMask.Combat) !== 0) {
                    if (Combat.hp[n] < Combat.maxHp[n]) {
                        const beforeHp = Combat.hp[n];
                        Combat.hp[n] = Math.min(Combat.maxHp[n], beforeHp + kingHealRate * ctx.dt);
                        const healed = Combat.hp[n] - beforeHp;
                        if (healed > 0) ctx.onUnitHeal?.(i, UnitType[i], Faction[i], healed);
                    }
                }
            }
        } finally {
            releaseQueryBuffer();
        }
    }

    // Roguelike Boon: Avatar of Wrath
    if ((isKing || UnitType[i] === 21) && Faction[i] === 0 && (ctx as any).boonManager?.hasBoon('avatar_of_wrath')) {
        if (Combat.hp[i] > 0 && Combat.hp[i] <= Combat.maxHp[i] * 0.35 && BuffTimer[i] <= 0) {
            BuffType[i] = 1;
            BuffTimer[i] = 6.0;
            ctx.spawnDamageText(Transform.x[i], Transform.y[i] - 30, '⚡ AVATAR OF WRATH!', false, 0xfacc15);
            if (ctx.cameraShake) ctx.cameraShake(8);
        }
    }
}

/** Neutral Landmarks (Faction 3): Wellspring of Vigor, Wellspring of Aether, Gearling Merchant. */
export function updateNeutralLandmark(ctx: GameContext, i: number): void {
    if (UnitType[i] === 95) {
        const qBuf = acquireQueryBuffer();
        try {
            const qCount = queryCombatUnitsInRadius(ctx.grid, Transform.x[i], Transform.y[i], 200, qBuf);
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
    } else if (UnitType[i] === 96) {
        const qBuf = acquireQueryBuffer();
        try {
            const qCount = queryCombatUnitsInRadius(ctx.grid, Transform.x[i], Transform.y[i], 200, qBuf);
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
    } else if (UnitType[i] === 97) {
        if (simulationRandom() < 0.04) ctx.spawnParticle(Transform.x[i], Transform.y[i] - 10, 0xfbbf24, 2, 0.5, (simulationRandom() - 0.5) * 15, -15);
    }
}
