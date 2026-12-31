import type { GameContext } from '../../Systems';
import {
    Masks, ComponentMask, Transform, Combat, Faction, UnitType,
    HitFlashTimer, CityStates, MajorDiplomacy, ActiveCallToArmsSquads,
    ActiveHazardAuras, WorldBossSlayerBuff
} from '../../Components';
import { acquireQueryBuffer, releaseQueryBuffer } from '../../EntityPool';
import { NON_CREEP_FACTION_MASK, queryCombatUnitsInRadius } from './CombatSpatialQueries';

/**
 * Handles global timers, diplomacy treaties, city-state tributes,
 * call-to-arms squads, and hazardous environmental auras.
 */
export function updateDiplomacyAndAurasPass(ctx: GameContext) {
    // 1. City-States periodic trade tribute, cooldowns, and status
    for (const cs of CityStates) {
        if (cs.isRazed) continue;

        if (cs.callToArmsCooldown > 0) cs.callToArmsCooldown -= ctx.dt;

        cs.tradeTributeTimer -= ctx.dt;
        if (cs.tradeTributeTimer <= 0) {
            cs.tradeTributeTimer = 45; // 45s cycle
            if (cs.suzerain === 0) {
                const goldBonus = cs.type === 'goblin' ? 75 : 50;
                ctx.addResource(goldBonus, 30);
                ctx.spawnDamageText(cs.x, cs.y - 25, `📦 ${cs.name.split(' ')[0]} Tribute (+${goldBonus}g, +30w)`, true, 0xfacc15);
                const alerts = (ctx as any).alerts;
                if (alerts?.push) {
                    alerts.push({
                        category: 'economy',
                        priority: 'normal',
                        title: `${cs.name.split(' ')[0]} Tribute Arrived`,
                        detail: `+${goldBonus} Gold, +30 Wood delivered by vassal City-State`,
                        x: cs.x,
                        y: cs.y,
                        gameTimeSec: (ctx as any).gameTime || 0,
                    });
                }
            } else if (cs.suzerain === 1) {
                const goldBonus = cs.type === 'goblin' ? 75 : 50;
                ctx.addResourceAI(goldBonus, 30);
            }
        }

        // Passive Gearling Free-City Suzerainty Gold Trickle (+25g/min = ~0.42g/sec)
        if (cs.type === 'goblin') {
            if (cs.suzerain === 0) ctx.addResource(0.42 * ctx.dt, 0);
            else if (cs.suzerain === 1) ctx.addResourceAI(0.42 * ctx.dt, 0);
        }
    }

    // 2. Major Faction Diplomacy Timers
    if (MajorDiplomacy.napTimer > 0) {
        MajorDiplomacy.napTimer -= ctx.dt;
        if (MajorDiplomacy.napTimer <= 0) {
            MajorDiplomacy.napTimer = 0;
            const winW = typeof window !== 'undefined' ? window.innerWidth : 1280;
            const winH = typeof window !== 'undefined' ? window.innerHeight : 720;
            const cx = (-ctx.camera.x + winW / 2) / (ctx.camera.scale || 1);
            const cy = (-ctx.camera.y + winH / 2) / (ctx.camera.scale || 1);
            ctx.spawnDamageText(cx, cy - 80, '⚔️ NON-AGGRESSION PACT EXPIRED (Hostilities Resumed)', false, 0xef4444);
            (ctx as any).alerts?.push?.({
                category: 'objective',
                priority: 'critical',
                title: 'Non-Aggression Pact Expired',
                detail: 'Hostilities with rival dynasty have resumed',
                x: cx,
                y: cy,
                gameTimeSec: (ctx as any).gameTime || 0,
            });
        }
    }
    if (MajorDiplomacy.napCooldown > 0) MajorDiplomacy.napCooldown -= ctx.dt;

    if (MajorDiplomacy.tributeDemandTimer > 0) {
        MajorDiplomacy.tributeDemandTimer -= ctx.dt;
        if (MajorDiplomacy.tributeDemandTimer <= 0) {
            // Time expired without payment!
            MajorDiplomacy.tributeDemandTimer = 0;
            MajorDiplomacy.tributeDemanded = 0;
            MajorDiplomacy.napTimer = 0;
            MajorDiplomacy.aiRelation = -100;
            const winW = typeof window !== 'undefined' ? window.innerWidth : 1280;
            const winH = typeof window !== 'undefined' ? window.innerHeight : 720;
            const cx = (-ctx.camera.x + winW / 2) / (ctx.camera.scale || 1);
            const cy = (-ctx.camera.y + winH / 2) / (ctx.camera.scale || 1);
            ctx.spawnDamageText(cx, cy - 80, '⚠️ TRIBUTE DEADLINE EXPIRED! ENEMY ATTACK IMMINENT!', false, 0xef4444);
            (ctx as any).alerts?.push?.({
                category: 'attack',
                priority: 'critical',
                title: 'Tribute Deadline Expired!',
                detail: 'Enemy dynasty launching punitive offensive',
                x: cx,
                y: cy,
                gameTimeSec: (ctx as any).gameTime || 0,
            });
        }
    }

    // 3. Active Call-to-Arms Squads marching & targeting
    for (let idx = ActiveCallToArmsSquads.length - 1; idx >= 0; idx--) {
        const squad = ActiveCallToArmsSquads[idx];
        squad.timer -= ctx.dt;

        let aliveCount = 0;
        for (const uId of squad.unitIds) {
            if (Masks[uId] !== 0 && Combat.hp[uId] > 0) {
                aliveCount++;
                // March towards target
                const distToTarget = Math.hypot(Transform.x[uId] - squad.targetX, Transform.y[uId] - squad.targetY);
                if (distToTarget > 60) {
                    const angle = Math.atan2(squad.targetY - Transform.y[uId], squad.targetX - Transform.x[uId]);
                    const spd = (UnitType[uId] === 152 ? 50 : 36) * ctx.dt;
                    Transform.x[uId] += Math.cos(angle) * spd;
                    Transform.y[uId] += Math.sin(angle) * spd;
                }
            }
        }

        if (aliveCount === 0 || squad.timer <= 0) {
            ActiveCallToArmsSquads.splice(idx, 1);
        }
    }

    // 4. Active World Boss Persistent Hazard Auras (Magma, Whirlpools, Void Rifts)
    if (ActiveHazardAuras.length > 0) {
        const victimsBuf = acquireQueryBuffer();
        try {
            for (let h = ActiveHazardAuras.length - 1; h >= 0; h--) {
                const aura = ActiveHazardAuras[h];
                aura.life -= ctx.dt;

                // Deal persistent DPS within exact hazard radius using spatial hash pruning
                const vCount = queryCombatUnitsInRadius(ctx.grid, aura.x, aura.y, aura.radius, victimsBuf, NON_CREEP_FACTION_MASK);
                for (let vi = 0; vi < vCount; vi++) {
                    const v = victimsBuf[vi];
                    if (Faction[v] !== 2 && (Masks[v] & ComponentMask.Combat) !== 0 && Combat.hp[v] > 0) {
                        const dmg = aura.dps * ctx.dt;
                        Combat.hp[v] -= dmg;
                        HitFlashTimer[v] = 0.05;
                    }
                }

                if (aura.life <= 0) {
                    ActiveHazardAuras.splice(h, 1);
                }
            }
        } finally {
            releaseQueryBuffer();
        }
    }

    // 5. World Boss "Slayer of the Ancients" Buff Timers
    if (WorldBossSlayerBuff.playerSlayerTimer > 0) {
        WorldBossSlayerBuff.playerSlayerTimer -= ctx.dt;
    }
    if (WorldBossSlayerBuff.aiSlayerTimer > 0) {
        WorldBossSlayerBuff.aiSlayerTimer -= ctx.dt;
    }
}
