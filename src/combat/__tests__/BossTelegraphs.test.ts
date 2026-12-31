import { describe, it, expect, beforeEach } from 'vitest';
import {
    ActiveEntities,
    ActiveHazardAuras,
    Combat,
    ComponentMask,
    Faction,
    Masks,
    Transform,
    UnitLayer,
    UnitType,
    WorldBossSlayerBuff,
    WorldBossState,
} from '../../ecs/Components';
import {
    WORLD_BOSS_PROFILES,
    collectActiveBossEncounters,
    getTelegraphCooldownForBoss,
    getTelegraphDamageForBoss,
    getTelegraphDurationForBoss,
    getTelegraphRadiusForBoss,
} from '../BossTelegraphs';
import { updateWorldBossStateMachine } from '../../ecs/systems/combat/CombatBossAndLandmarks';
import { createSpatialHashGridForWorld, SPATIAL_FLAG_COMBAT } from '../../ecs/SpatialHashGrid';

function clearEntities(): void {
    while (ActiveEntities.count > 0) {
        const id = ActiveEntities.dense[ActiveEntities.count - 1];
        Masks[id] = 0;
        WorldBossState.isWorldBoss[id] = 0;
        WorldBossState.phase[id] = 1;
        WorldBossState.isEnraged[id] = 0;
        WorldBossState.transitionTimer[id] = 0;
        WorldBossState.telegraphTimer[id] = 0;
        WorldBossState.abilityCooldown[id] = 0;
        WorldBossState.telegraphX[id] = 0;
        WorldBossState.telegraphY[id] = 0;
        WorldBossState.telegraphRadius[id] = 0;
        WorldBossState.telegraphType[id] = 0;
        Combat.hp[id] = 0;
        Combat.maxHp[id] = 0;
        ActiveEntities.remove(id);
    }
    ActiveHazardAuras.length = 0;
    WorldBossSlayerBuff.playerSlayerTimer = 0;
    WorldBossSlayerBuff.aiSlayerTimer = 0;
}

describe('World Boss Telegraphs, Phases & Encounter HUD State', () => {
    beforeEach(() => {
        clearEntities();
    });

    it('scales telegraph windup, radius, cooldown, and damage when World Bosses enter Phase 3 enrage', () => {
        for (const bossType of [155, 156, 157]) {
            const profile = WORLD_BOSS_PROFILES[bossType];
            expect(profile).toBeDefined();
            expect(getTelegraphDurationForBoss(bossType, true)).toBeLessThan(getTelegraphDurationForBoss(bossType, false));
            expect(getTelegraphRadiusForBoss(bossType, true)).toBeGreaterThan(getTelegraphRadiusForBoss(bossType, false));
            expect(getTelegraphCooldownForBoss(bossType, true)).toBeLessThan(getTelegraphCooldownForBoss(bossType, false));
            expect(getTelegraphDamageForBoss(bossType, true)).toBeGreaterThan(getTelegraphDamageForBoss(bossType, false));
        }
    });

    it('runs Ignis through Phase 2 transition, Phase 3 enrage, telegraph windup, and detonation hazard creation', () => {
        const bossId = 10;
        const heroId = 11;
        ActiveEntities.add(bossId);
        ActiveEntities.add(heroId);

        Masks[bossId] = ComponentMask.Transform | ComponentMask.Combat | ComponentMask.Faction;
        UnitType[bossId] = 155; // Pyre-Lord Ignis
        Faction[bossId] = 2;
        UnitLayer[bossId] = 0;
        Transform.x[bossId] = 500;
        Transform.y[bossId] = 500;
        Combat.maxHp[bossId] = 3000;
        Combat.hp[bossId] = 1900; // 63.3% -> triggers Phase 2
        Combat.damage[bossId] = 80;
        Combat.attackCooldown[bossId] = 2.0;
        WorldBossState.isWorldBoss[bossId] = 1;
        WorldBossState.phase[bossId] = 1;
        WorldBossState.abilityCooldown[bossId] = 0;

        Masks[heroId] = ComponentMask.Transform | ComponentMask.Combat | ComponentMask.Faction;
        UnitType[heroId] = 15;
        Faction[heroId] = 0;
        UnitLayer[heroId] = 0;
        Transform.x[heroId] = 620;
        Transform.y[heroId] = 500;
        Combat.maxHp[heroId] = 1000;
        Combat.hp[heroId] = 1000;

        const grid = createSpatialHashGridForWorld(1200, 1200, 80, 1000);
        grid.insert(bossId, Transform.x[bossId], Transform.y[bossId], SPATIAL_FLAG_COMBAT, 2);
        grid.insert(heroId, Transform.x[heroId], Transform.y[heroId], SPATIAL_FLAG_COMBAT, 0);

        const callouts: string[] = [];
        const ctx: any = {
            dt: 0.1,
            grid,
            spawnDamageText: (_x: number, _y: number, txt: string) => callouts.push(txt),
            cameraShake: () => {},
            combatManager: {
                spawnFireWhelp: () => 20,
                spawnCrushingTentacle: () => 21,
                spawnVoidling: () => 22,
            },
        };
        const rt: any = {
            handleEntityDeath: () => {},
        };

        // 1. Triggers Phase 2 untargetable surge (and arms normal telegraph on initial cooldown=0)
        WorldBossState.abilityCooldown[bossId] = 10.0;
        updateWorldBossStateMachine(ctx, rt, bossId);
        expect(WorldBossState.phase[bossId]).toBe(2);
        expect(WorldBossState.transitionTimer[bossId]).toBeCloseTo(11.9, 2);

        // Expire transition timer & ability cooldown, drop below 33% HP -> Phase 3 Enraged Bloodlust
        WorldBossState.transitionTimer[bossId] = 0;
        WorldBossState.abilityCooldown[bossId] = 0;
        Combat.hp[bossId] = 900;
        updateWorldBossStateMachine(ctx, rt, bossId);
        expect(WorldBossState.phase[bossId]).toBe(3);
        expect(WorldBossState.isEnraged[bossId]).toBe(1);
        expect(Combat.damage[bossId]).toBeCloseTo(105, 1);

        // 2. Arms an enraged telegraph aimed at the nearby player hero (minus one dt tick in same step)
        expect(WorldBossState.telegraphTimer[bossId]).toBeCloseTo(getTelegraphDurationForBoss(155, true) - 0.1, 2);
        expect(WorldBossState.telegraphRadius[bossId]).toBe(getTelegraphRadiusForBoss(155, true));
        expect(WorldBossState.telegraphX[bossId]).toBe(620);
        expect(callouts.some((c) => c.includes('Cataclysm Breath'))).toBe(true);

        // 3. Detonates telegraph after windup expires -> deals enraged damage and leaves Magma hazard
        const hpBeforeBlast = Combat.hp[heroId];
        ctx.dt = 2.0;
        updateWorldBossStateMachine(ctx, rt, bossId);
        expect(WorldBossState.telegraphTimer[bossId]).toBe(0);
        expect(Combat.hp[heroId]).toBe(hpBeforeBlast - getTelegraphDamageForBoss(155, true));
        expect(ActiveHazardAuras).toHaveLength(1);
        expect(ActiveHazardAuras[0].type).toBe('magma');
    });

    it('collectActiveBossEncounters sorts telegraphing and active-layer bosses first and tracks Slayer Buff', () => {
        const ignis = 30;
        const xalketh = 31;
        ActiveEntities.add(ignis);
        ActiveEntities.add(xalketh);

        for (const [id, ut, layer, hp] of [
            [ignis, 155, 0, 2500],
            [xalketh, 157, 1, 1800],
        ] as const) {
            Masks[id] = ComponentMask.Transform | ComponentMask.Combat;
            UnitType[id] = ut;
            UnitLayer[id] = layer;
            Transform.x[id] = 400;
            Transform.y[id] = 400;
            Combat.maxHp[id] = 3000;
            Combat.hp[id] = hp;
            WorldBossState.isWorldBoss[id] = 1;
            WorldBossState.phase[id] = 1;
        }

        WorldBossSlayerBuff.playerSlayerTimer = 95;

        // Without telegraphs, Surface boss (layer 0) ranks first when viewing Surface
        let state = collectActiveBossEncounters(0, 0);
        expect(state.slayerBuffRemaining).toBe(95);
        expect(state.encounters.map((e) => e.entityId)).toEqual([ignis, xalketh]);

        // Once Xal'Keth begins telegraphing, it jumps to top priority with live progress
        WorldBossState.telegraphTimer[xalketh] = 1.0;
        WorldBossState.telegraphX[xalketh] = 440;
        WorldBossState.telegraphY[xalketh] = 410;
        WorldBossState.telegraphRadius[xalketh] = 115;
        state = collectActiveBossEncounters(0, 0);
        expect(state.encounters[0].entityId).toBe(xalketh);
        expect(state.encounters[0].activeTelegraph).not.toBeNull();
        expect(state.encounters[0].activeTelegraph!.abilityName).toBe('Void Rift');
        expect(state.encounters[0].activeTelegraph!.progress).toBeCloseTo(0.5, 2);
    });
});
