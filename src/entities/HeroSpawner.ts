import { simulationRandom } from '../core/DeterministicRandom';
import type { Game } from '../Game';
import {
    ComponentMask, Transform, Velocity, Render, Faction,
    UnitType, Selected, Combat, Squad
} from '../ecs/Components';
import { initCombatTypes } from '../ecs/UnitStats';

export class HeroSpawner {
    private game: Game;

    constructor(game: Game) {
        this.game = game;
    }

    public spawnKing(faction: number, x: number, y: number): number {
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
        Render.radius[id] = 6;
        Faction[id] = faction;
        UnitType[id] = 15;
        initCombatTypes(id, UnitType[id]);
        Squad[id] = -1;
        Selected[id] = 0;
        Combat.hp[id] = 800;
        Combat.maxHp[id] = 800;
        Combat.damage[id] = 25;
        Combat.attackRange[id] = 20;
        return id;
    }

    public spawnNecromancer(faction: number, x: number, y: number): number {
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
        Render.radius[id] = 6;
        Faction[id] = faction;
        UnitType[id] = 19;
        initCombatTypes(id, UnitType[id]);
        Squad[id] = -1;
        Selected[id] = 0;
        Combat.hp[id] = 600;
        Combat.maxHp[id] = 600;
        Combat.damage[id] = 20;
        Combat.attackRange[id] = 180;
        return id;
    }

    public spawnPaladin(faction: number, x: number, y: number): number {
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render |
            ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType |
            ComponentMask.Squad | ComponentMask.Selected | ComponentMask.Hero | ComponentMask.HealAura
        );
        Transform.x[id] = x + (simulationRandom() - 0.5) * 50;
        Transform.y[id] = y + (simulationRandom() - 0.5) * 50;
        Transform.prevX[id] = Transform.x[id];
        Transform.prevY[id] = Transform.y[id];
        Velocity.x[id] = 0;
        Velocity.y[id] = 0;
        Render.radius[id] = 7;
        Faction[id] = faction;
        UnitType[id] = 21;
        initCombatTypes(id, UnitType[id]);
        Squad[id] = -1;
        Selected[id] = 0;
        Combat.hp[id] = 550;
        Combat.maxHp[id] = 550;
        Combat.damage[id] = 30;
        Combat.attackRange[id] = 25;
        this.game.heroManager.initHero(id);
        return id;
    }

    public spawnStormseer(faction: number, x: number, y: number): number {
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render |
            ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType |
            ComponentMask.Squad | ComponentMask.Selected | ComponentMask.Hero
        );
        Transform.x[id] = x + (simulationRandom() - 0.5) * 50;
        Transform.y[id] = y + (simulationRandom() - 0.5) * 50;
        Velocity.x[id] = 0;
        Velocity.y[id] = 0;
        Render.color[id] = faction === 0 ? 0x00ff00 : 0xff0000;
        Render.radius[id] = 7;
        Faction[id] = faction;
        UnitType[id] = 34;
        initCombatTypes(id, UnitType[id]);
        Squad[id] = -1;
        Selected[id] = 0;
        Combat.hp[id] = 450;
        Combat.maxHp[id] = 450;
        Combat.attackRange[id] = 160;
        Combat.damage[id] = 32;
        Combat.attackCooldown[id] = 1.0;
        this.game.heroManager.initHero(id);
        return id;
    }

    public spawnForestAvatar(faction: number, x: number, y: number): number {
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render |
            ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType |
            ComponentMask.Squad | ComponentMask.Selected | ComponentMask.Hero
        );
        Transform.x[id] = x + (simulationRandom() - 0.5) * 50;
        Transform.y[id] = y + (simulationRandom() - 0.5) * 50;
        Velocity.x[id] = 0;
        Velocity.y[id] = 0;
        Render.radius[id] = 12;
        Faction[id] = faction;
        UnitType[id] = 40;
        initCombatTypes(id, UnitType[id]);
        Squad[id] = -1;
        Selected[id] = 0;
        Combat.hp[id] = 650;
        Combat.maxHp[id] = 650;
        Combat.damage[id] = 40;
        Combat.attackRange[id] = 100;
        Combat.attackCooldown[id] = 1.5;
        this.game.heroManager.initHero(id);
        return id;
    }

    public spawnGraveKnight(faction: number, x: number, y: number): number {
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render |
            ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType |
            ComponentMask.Squad | ComponentMask.Selected | ComponentMask.Hero | ComponentMask.UnholyAura
        );
        Transform.x[id] = x + (simulationRandom() - 0.5) * 50;
        Transform.y[id] = y + (simulationRandom() - 0.5) * 50;
        Velocity.x[id] = 0;
        Velocity.y[id] = 0;
        Render.color[id] = faction === 0 ? 0x7e22ce : 0xff0000;
        Render.radius[id] = 7;
        Faction[id] = faction;
        UnitType[id] = 36;
        initCombatTypes(id, UnitType[id]);
        Squad[id] = -1;
        Selected[id] = 0;
        Combat.hp[id] = 550;
        Combat.maxHp[id] = 550;
        Combat.attackRange[id] = 25;
        Combat.damage[id] = 34;
        Combat.attackCooldown[id] = 1.2;
        this.game.heroManager.initHero(id);
        return id;
    }

    public spawnCaskwarden(faction: number, x: number, y: number): number {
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
        Render.radius[id] = 8;
        Render.color[id] = 0xd97706;
        Faction[id] = faction;
        UnitType[id] = 53;
        initCombatTypes(id, UnitType[id]);
        Squad[id] = -1;
        Selected[id] = 0;
        Combat.hp[id] = 750;
        Combat.maxHp[id] = 750;
        Combat.damage[id] = 28;
        Combat.attackRange[id] = 22;
        this.game.heroManager.initHero(id);
        return id;
    }

    public spawnDarkRanger(faction: number, x: number, y: number): number {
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
        Render.radius[id] = 7;
        Render.color[id] = 0x6b21a8;
        Faction[id] = faction;
        UnitType[id] = 54;
        initCombatTypes(id, UnitType[id]);
        Squad[id] = -1;
        Selected[id] = 0;
        Combat.hp[id] = 620;
        Combat.maxHp[id] = 620;
        Combat.damage[id] = 34;
        Combat.attackRange[id] = 160;
        this.game.heroManager.initHero(id);
        return id;
    }
}
