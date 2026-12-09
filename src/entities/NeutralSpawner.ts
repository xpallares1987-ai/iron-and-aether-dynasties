import type { Game } from '../Game';
import {
    ComponentMask, Transform, Velocity, Render, Faction,
    UnitType, Selected, Combat, CreepState
} from '../ecs/Components';
import { initCombatTypes } from '../ecs/UnitStats';

export class NeutralSpawner {
    private game: Game;

    constructor(game: Game) {
        this.game = game;
    }

    public spawnFountainOfHealth(x: number, y: number): number {
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Render | ComponentMask.Combat |
            ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected
        );
        Transform.x[id] = x; Transform.y[id] = y; Transform.prevX[id] = x; Transform.prevY[id] = y;
        Render.radius[id] = 20; Faction[id] = 3; UnitType[id] = 95;
        initCombatTypes(id, UnitType[id]); Selected[id] = 0;
        Combat.hp[id] = 10000; Combat.maxHp[id] = 10000; Combat.damage[id] = 0; Combat.attackRange[id] = 0;
        return id;
    }

    public spawnFountainOfMana(x: number, y: number): number {
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Render | ComponentMask.Combat |
            ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected
        );
        Transform.x[id] = x; Transform.y[id] = y; Transform.prevX[id] = x; Transform.prevY[id] = y;
        Render.radius[id] = 20; Faction[id] = 3; UnitType[id] = 96;
        initCombatTypes(id, UnitType[id]); Selected[id] = 0;
        Combat.hp[id] = 10000; Combat.maxHp[id] = 10000; Combat.damage[id] = 0; Combat.attackRange[id] = 0;
        return id;
    }

    public spawnGoblinMerchant(x: number, y: number): number {
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Render | ComponentMask.Combat |
            ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected
        );
        Transform.x[id] = x; Transform.y[id] = y; Transform.prevX[id] = x; Transform.prevY[id] = y;
        Render.radius[id] = 18; Faction[id] = 3; UnitType[id] = 97;
        initCombatTypes(id, UnitType[id]); Selected[id] = 0;
        Combat.hp[id] = 10000; Combat.maxHp[id] = 10000; Combat.damage[id] = 0; Combat.attackRange[id] = 0;
        return id;
    }

    public spawnMercenaryCamp(x: number, y: number): number {
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Render | ComponentMask.Combat |
            ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected
        );
        Transform.x[id] = x; Transform.y[id] = y; Transform.prevX[id] = x; Transform.prevY[id] = y;
        Render.radius[id] = 22; Faction[id] = 3; UnitType[id] = 103;
        initCombatTypes(id, UnitType[id]); Selected[id] = 0;
        Combat.hp[id] = 10000; Combat.maxHp[id] = 10000; Combat.damage[id] = 0; Combat.attackRange[id] = 0;
        return id;
    }

    public spawnGnollWarden(faction: number, x: number, y: number, tier: number = 0): number {
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render |
            ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType |
            ComponentMask.Squad | ComponentMask.Selected
        );
        Transform.x[id] = x; Transform.y[id] = y; Transform.prevX[id] = x; Transform.prevY[id] = y;
        Velocity.x[id] = 0; Velocity.y[id] = 0; Render.radius[id] = 5; Faction[id] = faction; UnitType[id] = 83;
        initCombatTypes(id, UnitType[id]); Selected[id] = 0;
        Combat.hp[id] = 80; Combat.maxHp[id] = 80; Combat.damage[id] = 8; Combat.attackRange[id] = 15;
        CreepState.spawnX[id] = x; CreepState.spawnY[id] = y; CreepState.leashDist[id] = 350; CreepState.campTier[id] = tier; CreepState.isSleeping[id] = 0;
        return id;
    }

    public spawnForestKobold(faction: number, x: number, y: number, tier: number = 0): number {
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render |
            ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType |
            ComponentMask.Squad | ComponentMask.Selected
        );
        Transform.x[id] = x; Transform.y[id] = y; Transform.prevX[id] = x; Transform.prevY[id] = y;
        Velocity.x[id] = 0; Velocity.y[id] = 0; Render.radius[id] = 4; Faction[id] = faction; UnitType[id] = 84;
        initCombatTypes(id, UnitType[id]); Selected[id] = 0;
        Combat.hp[id] = 50; Combat.maxHp[id] = 50; Combat.damage[id] = 6; Combat.attackRange[id] = 120;
        CreepState.spawnX[id] = x; CreepState.spawnY[id] = y; CreepState.leashDist[id] = 350; CreepState.campTier[id] = tier; CreepState.isSleeping[id] = 0;
        return id;
    }

    public spawnWildBoar(faction: number, x: number, y: number, tier: number = 0): number {
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render |
            ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType |
            ComponentMask.Squad | ComponentMask.Selected
        );
        Transform.x[id] = x; Transform.y[id] = y; Transform.prevX[id] = x; Transform.prevY[id] = y;
        Velocity.x[id] = 0; Velocity.y[id] = 0; Render.radius[id] = 6; Faction[id] = faction; UnitType[id] = 85;
        initCombatTypes(id, UnitType[id]); Selected[id] = 0;
        Combat.hp[id] = 110; Combat.maxHp[id] = 110; Combat.damage[id] = 10; Combat.attackRange[id] = 15;
        CreepState.spawnX[id] = x; CreepState.spawnY[id] = y; CreepState.leashDist[id] = 350; CreepState.campTier[id] = tier; CreepState.isSleeping[id] = 0;
        return id;
    }

    public spawnOgreMageCreep(faction: number, x: number, y: number, tier: number = 1): number {
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render |
            ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType |
            ComponentMask.Squad | ComponentMask.Selected
        );
        Transform.x[id] = x; Transform.y[id] = y; Transform.prevX[id] = x; Transform.prevY[id] = y;
        Velocity.x[id] = 0; Velocity.y[id] = 0; Render.radius[id] = 7; Faction[id] = faction; UnitType[id] = 86;
        initCombatTypes(id, UnitType[id]); Selected[id] = 0;
        Combat.hp[id] = 200; Combat.maxHp[id] = 200; Combat.damage[id] = 16; Combat.attackRange[id] = 110;
        CreepState.spawnX[id] = x; CreepState.spawnY[id] = y; CreepState.leashDist[id] = 350; CreepState.campTier[id] = tier; CreepState.isSleeping[id] = 0;
        return id;
    }

    public spawnRockGolem(faction: number, x: number, y: number, tier: number = 1): number {
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render |
            ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType |
            ComponentMask.Squad | ComponentMask.Selected
        );
        Transform.x[id] = x; Transform.y[id] = y; Transform.prevX[id] = x; Transform.prevY[id] = y;
        Velocity.x[id] = 0; Velocity.y[id] = 0; Render.radius[id] = 8; Faction[id] = faction; UnitType[id] = 87;
        initCombatTypes(id, UnitType[id]); Selected[id] = 0;
        Combat.hp[id] = 300; Combat.maxHp[id] = 300; Combat.damage[id] = 20; Combat.attackRange[id] = 18;
        CreepState.spawnX[id] = x; CreepState.spawnY[id] = y; CreepState.leashDist[id] = 350; CreepState.campTier[id] = tier; CreepState.isSleeping[id] = 0;
        return id;
    }

    public spawnFrostWolf(faction: number, x: number, y: number, tier: number = 1): number {
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render |
            ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType |
            ComponentMask.Squad | ComponentMask.Selected
        );
        Transform.x[id] = x; Transform.y[id] = y; Transform.prevX[id] = x; Transform.prevY[id] = y;
        Velocity.x[id] = 0; Velocity.y[id] = 0; Render.radius[id] = 6; Faction[id] = faction; UnitType[id] = 88;
        initCombatTypes(id, UnitType[id]); Selected[id] = 0;
        Combat.hp[id] = 150; Combat.maxHp[id] = 150; Combat.damage[id] = 14; Combat.attackRange[id] = 20;
        CreepState.spawnX[id] = x; CreepState.spawnY[id] = y; CreepState.leashDist[id] = 350; CreepState.campTier[id] = tier; CreepState.isSleeping[id] = 0;
        return id;
    }

    public spawnDragonWhelp(faction: number, x: number, y: number, tier: number = 2): number {
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render |
            ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType |
            ComponentMask.Squad | ComponentMask.Selected
        );
        Transform.x[id] = x; Transform.y[id] = y; Transform.prevX[id] = x; Transform.prevY[id] = y;
        Velocity.x[id] = 0; Velocity.y[id] = 0; Render.radius[id] = 7; Faction[id] = faction; UnitType[id] = 89;
        initCombatTypes(id, UnitType[id]); Selected[id] = 0;
        Combat.hp[id] = 350; Combat.maxHp[id] = 350; Combat.damage[id] = 24; Combat.attackRange[id] = 100;
        CreepState.spawnX[id] = x; CreepState.spawnY[id] = y; CreepState.leashDist[id] = 350; CreepState.campTier[id] = tier; CreepState.isSleeping[id] = 0;
        return id;
    }

    public spawnAbominationMarauder(faction: number, x: number, y: number, tier: number = 2): number {
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render |
            ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType |
            ComponentMask.Squad | ComponentMask.Selected
        );
        Transform.x[id] = x; Transform.y[id] = y; Transform.prevX[id] = x; Transform.prevY[id] = y;
        Velocity.x[id] = 0; Velocity.y[id] = 0; Render.radius[id] = 9; Faction[id] = faction; UnitType[id] = 90;
        initCombatTypes(id, UnitType[id]); Selected[id] = 0;
        Combat.hp[id] = 500; Combat.maxHp[id] = 500; Combat.damage[id] = 30; Combat.attackRange[id] = 22;
        CreepState.spawnX[id] = x; CreepState.spawnY[id] = y; CreepState.leashDist[id] = 350; CreepState.campTier[id] = tier; CreepState.isSleeping[id] = 0;
        return id;
    }

    public spawnSeaGiant(faction: number, x: number, y: number, tier: number = 2): number {
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render |
            ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType |
            ComponentMask.Squad | ComponentMask.Selected
        );
        Transform.x[id] = x; Transform.y[id] = y; Transform.prevX[id] = x; Transform.prevY[id] = y;
        Velocity.x[id] = 0; Velocity.y[id] = 0; Render.radius[id] = 10; Faction[id] = faction; UnitType[id] = 91;
        initCombatTypes(id, UnitType[id]); Selected[id] = 0;
        Combat.hp[id] = 650; Combat.maxHp[id] = 650; Combat.damage[id] = 38; Combat.attackRange[id] = 25;
        CreepState.spawnX[id] = x; CreepState.spawnY[id] = y; CreepState.leashDist[id] = 350; CreepState.campTier[id] = tier; CreepState.isSleeping[id] = 0;
        return id;
    }

    public spawnCreepCamp(tier: 'green' | 'orange' | 'red' | 'boss_titan' | 'boss_dragon' | 'boss_kraken', x: number, y: number) {
        const f = 2; // Neutral Hostile
        if (tier === 'green') {
            this.spawnGnollWarden(f, x - 25, y - 10, 0);
            this.spawnForestKobold(f, x + 25, y - 10, 0);
            this.spawnWildBoar(f, x, y + 20, 0);
        } else if (tier === 'orange') {
            this.spawnOgreMageCreep(f, x - 30, y - 15, 1);
            this.spawnRockGolem(f, x + 30, y - 15, 1);
            this.spawnFrostWolf(f, x, y + 25, 1);
        } else if (tier === 'red') {
            this.spawnDragonWhelp(f, x - 35, y - 20, 2);
            this.spawnAbominationMarauder(f, x + 35, y - 20, 2);
            this.spawnSeaGiant(f, x, y + 30, 2);
        }
    }
}
