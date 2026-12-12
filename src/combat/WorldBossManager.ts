import { simulationRandom } from '../core/DeterministicRandom';
import type { Game } from '../Game';
import type { CombatManager } from '../managers/CombatManager';
import {
    ComponentMask, Transform, Velocity, Render, Combat, Faction,
    UnitType, Selected, Squad, UnitLayer, CreepState,
    WorldBossState, WorldBossSlayerBuff
} from '../ecs/Components';

export class WorldBossManager {
    private game: Game;
    private combatManager: CombatManager;

    constructor(game: Game, combatManager: CombatManager) {
        this.game = game;
        this.combatManager = combatManager;
    }

    public spawnMountainTitan(faction: number, x: number, y: number): number {
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render |
            ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType |
            ComponentMask.Squad | ComponentMask.Selected
        );
        Transform.x[id] = x; Transform.y[id] = y;
        Transform.prevX[id] = x; Transform.prevY[id] = y;
        Velocity.x[id] = 0; Velocity.y[id] = 0;
        Render.radius[id] = 22;
        Render.color[id] = 0xd97706; // Amber Titan
        Faction[id] = faction;
        UnitType[id] = 92; // Mountain Titan
        this.combatManager.initCombatTypes(id, UnitType[id]);
        Squad[id] = -1; Selected[id] = 0;
        Combat.hp[id] = 4000; Combat.maxHp[id] = 4000; Combat.damage[id] = 90; Combat.attackRange[id] = 40; Combat.attackCooldown[id] = 0;
        CreepState.spawnX[id] = x; CreepState.spawnY[id] = y; CreepState.leashDist[id] = 500; CreepState.campTier[id] = 3; CreepState.bossAbilityTimer[id] = 8.0;
        return id;
    }

    public spawnDragonBroodmother(faction: number, x: number, y: number): number {
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render |
            ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType |
            ComponentMask.Squad | ComponentMask.Selected
        );
        Transform.x[id] = x; Transform.y[id] = y;
        Transform.z[id] = 30; // Elevated Flight
        Transform.prevX[id] = x; Transform.prevY[id] = y;
        Velocity.x[id] = 0; Velocity.y[id] = 0;
        Render.radius[id] = 20;
        Render.color[id] = 0xb91c1c; // Deep Dragon Crimson
        Faction[id] = faction;
        UnitType[id] = 93; // Dragon Broodmother
        this.combatManager.initCombatTypes(id, UnitType[id]);
        Squad[id] = -1; Selected[id] = 0;
        Combat.hp[id] = 3500; Combat.maxHp[id] = 3500; Combat.damage[id] = 95; Combat.attackRange[id] = 200; Combat.attackCooldown[id] = 0;
        CreepState.spawnX[id] = x; CreepState.spawnY[id] = y; CreepState.leashDist[id] = 500; CreepState.campTier[id] = 3; CreepState.bossAbilityTimer[id] = 6.0;
        return id;
    }

    public spawnSeaLeviathan(faction: number, x: number, y: number): number {
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render |
            ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType |
            ComponentMask.Squad | ComponentMask.Selected
        );
        Transform.x[id] = x; Transform.y[id] = y;
        Transform.prevX[id] = x; Transform.prevY[id] = y;
        Velocity.x[id] = 0; Velocity.y[id] = 0;
        Render.radius[id] = 24;
        Render.color[id] = 0x0f766e; // Teal Kraken
        Faction[id] = faction;
        UnitType[id] = 94; // Sea Leviathan (Kraken)
        this.combatManager.initCombatTypes(id, UnitType[id]);
        Squad[id] = -1; Selected[id] = 0;
        Combat.hp[id] = 4500; Combat.maxHp[id] = 4500; Combat.damage[id] = 110; Combat.attackRange[id] = 140; Combat.attackCooldown[id] = 0;
        CreepState.spawnX[id] = x; CreepState.spawnY[id] = y; CreepState.leashDist[id] = 500; CreepState.campTier[id] = 3; CreepState.bossAbilityTimer[id] = 7.0;
        return id;
    }

    public spawnPyreLordIgnis(x: number, y: number): number {
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render |
            ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected
        );
        Transform.x[id] = x;
        Transform.y[id] = y;
        Transform.prevX[id] = x;
        Transform.prevY[id] = y;
        Render.radius[id] = 36;
        Faction[id] = 2; // Neutral Hostile to all
        UnitType[id] = 155; // Pyre-Lord Ignis
        Selected[id] = 0;
        Combat.hp[id] = 3500;
        Combat.maxHp[id] = 3500;
        Combat.damage[id] = 65;
        Combat.attackRange[id] = 90;
        Combat.attackCooldown[id] = 0;
        this.combatManager.initCombatTypes(id, UnitType[id]);

        WorldBossState.isWorldBoss[id] = 1;
        WorldBossState.phase[id] = 1;
        WorldBossState.transitionTimer[id] = 0;
        WorldBossState.abilityCooldown[id] = 8;
        WorldBossState.telegraphType[id] = 0;
        WorldBossState.telegraphTimer[id] = 0;
        WorldBossState.isEnraged[id] = 0;

        this.game.renderManager.spawnDamageText(x, y - 50, '🔥 PYRE-LORD IGNIS AWAKENS!', true, 0xef4444);
        return id;
    }

    public spawnAbyssalKraken(x: number, y: number): number {
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render |
            ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected
        );
        Transform.x[id] = x;
        Transform.y[id] = y;
        Transform.prevX[id] = x;
        Transform.prevY[id] = y;
        Render.radius[id] = 38;
        Faction[id] = 2;
        UnitType[id] = 156; // Abyssal Kraken
        Selected[id] = 0;
        Combat.hp[id] = 4200;
        Combat.maxHp[id] = 4200;
        Combat.damage[id] = 55;
        Combat.attackRange[id] = 100;
        Combat.attackCooldown[id] = 0;
        this.combatManager.initCombatTypes(id, UnitType[id]);

        WorldBossState.isWorldBoss[id] = 1;
        WorldBossState.phase[id] = 1;
        WorldBossState.transitionTimer[id] = 0;
        WorldBossState.abilityCooldown[id] = 8;
        WorldBossState.telegraphType[id] = 0;
        WorldBossState.telegraphTimer[id] = 0;
        WorldBossState.isEnraged[id] = 0;

        this.game.renderManager.spawnDamageText(x, y - 50, '🌊 ABYSSAL KRAKEN EMERGES!', true, 0x06b6d4);
        return id;
    }

    public spawnVoidSovereign(x: number, y: number): number {
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render |
            ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected
        );
        Transform.x[id] = x;
        Transform.y[id] = y;
        Transform.prevX[id] = x;
        Transform.prevY[id] = y;
        Render.radius[id] = 40;
        Faction[id] = 2;
        UnitType[id] = 157; // Xal'Keth Void Sovereign
        Selected[id] = 0;
        Combat.hp[id] = 4800;
        Combat.maxHp[id] = 4800;
        Combat.damage[id] = 70;
        Combat.attackRange[id] = 120;
        Combat.attackCooldown[id] = 0;
        this.combatManager.initCombatTypes(id, UnitType[id]);

        UnitLayer[id] = 1; // Underdark Caverns
        WorldBossState.isWorldBoss[id] = 1;
        WorldBossState.phase[id] = 1;
        WorldBossState.transitionTimer[id] = 0;
        WorldBossState.abilityCooldown[id] = 8;
        WorldBossState.telegraphType[id] = 0;
        WorldBossState.telegraphTimer[id] = 0;
        WorldBossState.isEnraged[id] = 0;

        this.game.renderManager.spawnDamageText(x, y - 50, '👁️ XAL\'KETH THE VOID SOVEREIGN MANIFESTS!', true, 0xa855f7);
        return id;
    }

    public spawnCrushingTentacle(x: number, y: number, _bossId: number): number {
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render |
            ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected
        );
        Transform.x[id] = x;
        Transform.y[id] = y;
        Transform.prevX[id] = x;
        Transform.prevY[id] = y;
        Render.radius[id] = 18;
        Faction[id] = 2;
        UnitType[id] = 158; // Crushing Tentacle
        Selected[id] = 0;
        Combat.hp[id] = 650;
        Combat.maxHp[id] = 650;
        Combat.damage[id] = 35;
        Combat.attackRange[id] = 60;
        Combat.attackCooldown[id] = 0;
        this.combatManager.initCombatTypes(id, UnitType[id]);

        this.game.effectManager.addShockwave(x, y, 60, 0x06b6d4, 0.5, 4, 0.2);
        return id;
    }

    public spawnVoidling(x: number, y: number, _bossId: number): number {
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render |
            ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected
        );
        Transform.x[id] = x;
        Transform.y[id] = y;
        Transform.prevX[id] = x;
        Transform.prevY[id] = y;
        Render.radius[id] = 14;
        Faction[id] = 2;
        UnitType[id] = 159; // Voidling
        Selected[id] = 0;
        Combat.hp[id] = 420;
        Combat.maxHp[id] = 420;
        Combat.damage[id] = 28;
        Combat.attackRange[id] = 40;
        Combat.attackCooldown[id] = 0;
        this.combatManager.initCombatTypes(id, UnitType[id]);
        UnitLayer[id] = 1; // Underdark

        this.game.effectManager.addShockwave(x, y, 45, 0xa855f7, 0.4, 3, 0.2);
        return id;
    }

    public spawnFireWhelp(x: number, y: number, _bossId: number): number {
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render |
            ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected
        );
        Transform.x[id] = x;
        Transform.y[id] = y;
        Transform.prevX[id] = x;
        Transform.prevY[id] = y;
        Render.radius[id] = 16;
        Faction[id] = 2;
        UnitType[id] = 89; // Dragon Whelp
        Selected[id] = 0;
        Combat.hp[id] = 380;
        Combat.maxHp[id] = 380;
        Combat.damage[id] = 30;
        Combat.attackRange[id] = 90;
        Combat.attackCooldown[id] = 0;
        this.combatManager.initCombatTypes(id, UnitType[id]);

        this.game.effectManager.addShockwave(x, y, 50, 0xf97316, 0.4, 3, 0.2);
        return id;
    }

    public onWorldBossDefeated(bossId: number, slayerFaction: number): void {
        const bx = Transform.x[bossId];
        const by = Transform.y[bossId];
        const ut = UnitType[bossId];

        // 1. Award Wealth Hoard
        if (slayerFaction === 0) {
            this.game.resources += 600;
            this.game.wood += 400;
            this.game.stone += 200;
            this.game.favor = Math.min(500, this.game.favor + 100);
            WorldBossSlayerBuff.playerSlayerTimer = 180;
            this.game.renderManager.spawnDamageText(bx, by - 60, '👑 WORLD BOSS SLAIN! (+600g, +400w, +200s, +100 Favor, Slayer Buff 180s)', true, 0xfbbf24);
        } else {
            this.game.aiResources += 600;
            this.game.aiWood += 400;
            this.game.aiStone += 200;
            this.game.aiFavor = Math.min(500, this.game.aiFavor + 100);
            WorldBossSlayerBuff.aiSlayerTimer = 180;
        }

        // 2. Drop Mythic Relic Ground Item
        let relicId = 'relic_heart_firelord';
        if (ut === 156) relicId = 'relic_eye_leviathan';
        else if (ut === 157) relicId = 'relic_tome_void';

        this.game.heroManager.spawnGroundItem(relicId, bx, by);
        // Guaranteed Artifact Forging Materials: Arcane Core & Elemental Gem
        this.game.heroManager.spawnGroundItem('item_arcane_core', bx - 30, by + 20);
        const bossGems = ['gem_ruby', 'gem_sapphire', 'gem_topaz', 'gem_emerald', 'gem_amethyst'];
        const bossGem = bossGems[Math.floor(simulationRandom() * bossGems.length)];
        this.game.heroManager.spawnGroundItem(bossGem, bx + 30, by - 20);

        // 3. Cinematic FX & Audio
        this.game.effectManager.addShockwave(bx, by, 300, 0xfbbf24, 1.2, 12, 0.5);
        this.game.effectManager.addBeam(bx, by - 400, bx, by, 0xfbbf24, 0xffffff, 1.5, 45);
        this.game.audio.playSpatial('alert', bx, by, 0, 0);
    }
}
