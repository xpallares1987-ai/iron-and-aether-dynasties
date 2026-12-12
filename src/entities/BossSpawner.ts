import type { Game } from '../Game';
import {
    ComponentMask, Transform, Velocity, Render, Faction,
    UnitType, Selected, Combat, WorldBossState, UnitLayer, Squad
} from '../ecs/Components';
import { initCombatTypes } from '../ecs/UnitStats';

export class BossSpawner {
    private game: Game;

    constructor(game: Game) {
        this.game = game;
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
        Faction[id] = 2; // Neutral Hostile
        UnitType[id] = 155; // Pyre-Lord Ignis
        Selected[id] = 0;
        Combat.hp[id] = 3500;
        Combat.maxHp[id] = 3500;
        Combat.damage[id] = 65;
        Combat.attackRange[id] = 90;
        Combat.attackCooldown[id] = 0;
        initCombatTypes(id, UnitType[id]);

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
        initCombatTypes(id, UnitType[id]);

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
        initCombatTypes(id, UnitType[id]);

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
        UnitType[id] = 158;
        Selected[id] = 0;
        Combat.hp[id] = 650;
        Combat.maxHp[id] = 650;
        Combat.damage[id] = 35;
        Combat.attackRange[id] = 60;
        Combat.attackCooldown[id] = 0;
        initCombatTypes(id, UnitType[id]);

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
        UnitType[id] = 159;
        Selected[id] = 0;
        Combat.hp[id] = 420;
        Combat.maxHp[id] = 420;
        Combat.damage[id] = 28;
        Combat.attackRange[id] = 40;
        Combat.attackCooldown[id] = 0;
        initCombatTypes(id, UnitType[id]);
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
        UnitType[id] = 89;
        Selected[id] = 0;
        Combat.hp[id] = 380;
        Combat.maxHp[id] = 380;
        Combat.damage[id] = 30;
        Combat.attackRange[id] = 50;
        Combat.attackCooldown[id] = 0;
        initCombatTypes(id, UnitType[id]);
        return id;
    }

    public spawnHighRimecallerBoss(faction: number, x: number, y: number): number {
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render |
            ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType |
            ComponentMask.Squad | ComponentMask.Selected | ComponentMask.Hero
        );
        Transform.x[id] = x;
        Transform.y[id] = y;
        Transform.prevX[id] = x;
        Transform.prevY[id] = y;
        Velocity.x[id] = 0;
        Velocity.y[id] = 0;
        Render.radius[id] = 10;
        Faction[id] = faction;
        UnitType[id] = 37;
        initCombatTypes(id, UnitType[id]);
        Squad[id] = -1;
        Selected[id] = 0;
        Combat.hp[id] = 2000;
        Combat.maxHp[id] = 2000;
        Combat.damage[id] = 45;
        Combat.attackRange[id] = 180;
        this.game.heroManager.initHero(id);
        return id;
    }

    public spawnMountainTitan(faction: number, x: number, y: number): number {
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render |
            ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType |
            ComponentMask.Squad | ComponentMask.Selected
        );
        Transform.x[id] = x; Transform.y[id] = y; Transform.prevX[id] = x; Transform.prevY[id] = y;
        Velocity.x[id] = 0; Velocity.y[id] = 0; Render.radius[id] = 22; Faction[id] = faction; UnitType[id] = 92;
        initCombatTypes(id, UnitType[id]);
        Selected[id] = 0; Squad[id] = -1;
        Combat.hp[id] = 2500; Combat.maxHp[id] = 2500; Combat.damage[id] = 70; Combat.attackRange[id] = 35; Combat.attackCooldown[id] = 1.6;
        return id;
    }

    public spawnDragonBroodmother(faction: number, x: number, y: number): number {
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render |
            ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType |
            ComponentMask.Squad | ComponentMask.Selected
        );
        Transform.x[id] = x; Transform.y[id] = y; Transform.prevX[id] = x; Transform.prevY[id] = y;
        Velocity.x[id] = 0; Velocity.y[id] = 0; Render.radius[id] = 20; Faction[id] = faction; UnitType[id] = 93;
        initCombatTypes(id, UnitType[id]);
        Selected[id] = 0; Squad[id] = -1;
        Combat.hp[id] = 2200; Combat.maxHp[id] = 2200; Combat.damage[id] = 60; Combat.attackRange[id] = 140; Combat.attackCooldown[id] = 1.3;
        return id;
    }

    public spawnSeaLeviathan(faction: number, x: number, y: number): number {
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render |
            ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType |
            ComponentMask.Squad | ComponentMask.Selected
        );
        Transform.x[id] = x; Transform.y[id] = y; Transform.prevX[id] = x; Transform.prevY[id] = y;
        Velocity.x[id] = 0; Velocity.y[id] = 0; Render.radius[id] = 24; Faction[id] = faction; UnitType[id] = 94;
        initCombatTypes(id, UnitType[id]);
        Selected[id] = 0; Squad[id] = -1;
        Combat.hp[id] = 3000; Combat.maxHp[id] = 3000; Combat.damage[id] = 85; Combat.attackRange[id] = 180; Combat.attackCooldown[id] = 1.8;
        return id;
    }
}
