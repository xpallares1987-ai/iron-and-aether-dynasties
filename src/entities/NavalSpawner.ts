import { simulationRandom } from '../core/DeterministicRandom';
import type { Game } from '../Game';
import {
    ComponentMask, Transform, Velocity, Render, Faction,
    UnitType, Selected, Combat, Squad
} from '../ecs/Components';
import { initCombatTypes } from '../ecs/UnitStats';

export class NavalSpawner {
    private game: Game;

    constructor(game: Game) {
        this.game = game;
    }

    public spawnShipyard(faction: number, x: number, y: number): number {
        this.game.audio.playSpatial('build', x, y, -this.game.camera.x + window.innerWidth / 2, -this.game.camera.y + window.innerHeight / 2);
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Render | ComponentMask.Combat |
            ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected
        );
        Transform.x[id] = x;
        Transform.y[id] = y;
        Transform.prevX[id] = x;
        Transform.prevY[id] = y;
        Render.radius[id] = 24;
        Faction[id] = faction;
        UnitType[id] = 46;
        initCombatTypes(id, UnitType[id]);
        Selected[id] = 0;
        Combat.hp[id] = 1600;
        Combat.maxHp[id] = 1600;
        Combat.damage[id] = 0;
        Combat.attackRange[id] = 0;
        return id;
    }

    public spawnBattleship(faction: number, x: number, y: number): number {
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render |
            ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType |
            ComponentMask.Squad | ComponentMask.Selected
        );
        Transform.x[id] = x + (simulationRandom() - 0.5) * 40;
        Transform.y[id] = y + (simulationRandom() - 0.5) * 40;
        Transform.prevX[id] = Transform.x[id];
        Transform.prevY[id] = Transform.y[id];
        Velocity.x[id] = 0;
        Velocity.y[id] = 0;
        Render.radius[id] = 14;
        Faction[id] = faction;
        UnitType[id] = 47;
        initCombatTypes(id, UnitType[id]);
        Squad[id] = -1;
        Selected[id] = 0;
        const hpBonus = (faction === 0 && this.game.upgradeNavalArmor) ? 200 : 0;
        Combat.hp[id] = 600 + hpBonus;
        Combat.maxHp[id] = 600 + hpBonus;
        Combat.damage[id] = 85;
        Combat.attackRange[id] = 320;
        Combat.attackCooldown[id] = 0;
        return id;
    }

    public spawnFrigate(faction: number, x: number, y: number): number {
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render |
            ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType |
            ComponentMask.Squad | ComponentMask.Selected
        );
        Transform.x[id] = x + (simulationRandom() - 0.5) * 40;
        Transform.y[id] = y + (simulationRandom() - 0.5) * 40;
        Transform.prevX[id] = Transform.x[id];
        Transform.prevY[id] = Transform.y[id];
        Velocity.x[id] = 0;
        Velocity.y[id] = 0;
        Render.radius[id] = 10;
        Faction[id] = faction;
        UnitType[id] = 48;
        initCombatTypes(id, UnitType[id]);
        Squad[id] = -1;
        Selected[id] = 0;
        const hpBonus = (faction === 0 && this.game.upgradeNavalArmor) ? 150 : 0;
        Combat.hp[id] = 250 + hpBonus;
        Combat.maxHp[id] = 250 + hpBonus;
        Combat.damage[id] = 22;
        Combat.attackRange[id] = 180;
        Combat.attackCooldown[id] = 0;
        return id;
    }

    public spawnTransportShip(faction: number, x: number, y: number): number {
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render |
            ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType |
            ComponentMask.Squad | ComponentMask.Selected
        );
        Transform.x[id] = x + (simulationRandom() - 0.5) * 40;
        Transform.y[id] = y + (simulationRandom() - 0.5) * 40;
        Transform.prevX[id] = Transform.x[id];
        Transform.prevY[id] = Transform.y[id];
        Velocity.x[id] = 0;
        Velocity.y[id] = 0;
        Render.radius[id] = 12;
        Faction[id] = faction;
        UnitType[id] = 49;
        initCombatTypes(id, UnitType[id]);
        Squad[id] = -1;
        Selected[id] = 0;
        Combat.hp[id] = 350;
        Combat.maxHp[id] = 350;
        Combat.damage[id] = 0;
        Combat.attackRange[id] = 0;
        return id;
    }

    public spawnBoneGalleon(faction: number, x: number, y: number): number {
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render |
            ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType |
            ComponentMask.Squad | ComponentMask.Selected
        );
        Transform.x[id] = x + (simulationRandom() - 0.5) * 40;
        Transform.y[id] = y + (simulationRandom() - 0.5) * 40;
        Transform.prevX[id] = Transform.x[id];
        Transform.prevY[id] = Transform.y[id];
        Velocity.x[id] = 0;
        Velocity.y[id] = 0;
        Render.radius[id] = 14;
        Faction[id] = faction;
        UnitType[id] = 56;
        initCombatTypes(id, UnitType[id]);
        Squad[id] = -1;
        Selected[id] = 0;
        Combat.hp[id] = 650;
        Combat.maxHp[id] = 650;
        Combat.damage[id] = 75;
        Combat.attackRange[id] = 300;
        Combat.attackCooldown[id] = 0;
        return id;
    }

    public spawnOrcJuggernaut(faction: number, x: number, y: number): number {
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render |
            ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType |
            ComponentMask.Squad | ComponentMask.Selected
        );
        Transform.x[id] = x + (simulationRandom() - 0.5) * 40;
        Transform.y[id] = y + (simulationRandom() - 0.5) * 40;
        Transform.prevX[id] = Transform.x[id];
        Transform.prevY[id] = Transform.y[id];
        Velocity.x[id] = 0;
        Velocity.y[id] = 0;
        Render.radius[id] = 15;
        Faction[id] = faction;
        UnitType[id] = 58;
        initCombatTypes(id, UnitType[id]);
        Squad[id] = -1;
        Selected[id] = 0;
        Combat.hp[id] = 750;
        Combat.maxHp[id] = 750;
        Combat.damage[id] = 95;
        Combat.attackRange[id] = 300;
        Combat.attackCooldown[id] = 0;
        return id;
    }

    public spawnDragonTurtle(faction: number, x: number, y: number): number {
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render |
            ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType |
            ComponentMask.Squad | ComponentMask.Selected
        );
        Transform.x[id] = x + (simulationRandom() - 0.5) * 40;
        Transform.y[id] = y + (simulationRandom() - 0.5) * 40;
        Transform.prevX[id] = Transform.x[id];
        Transform.prevY[id] = Transform.y[id];
        Velocity.x[id] = 0;
        Velocity.y[id] = 0;
        Render.radius[id] = 13;
        Faction[id] = faction;
        UnitType[id] = 60;
        initCombatTypes(id, UnitType[id]);
        Squad[id] = -1;
        Selected[id] = 0;
        Combat.hp[id] = 550;
        Combat.maxHp[id] = 550;
        Combat.damage[id] = 45;
        Combat.attackRange[id] = 140;
        Combat.attackCooldown[id] = 0;
        return id;
    }

    public spawnGlaiveClipper(faction: number, x: number, y: number): number {
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render |
            ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType |
            ComponentMask.Squad | ComponentMask.Selected
        );
        Transform.x[id] = x + (simulationRandom() - 0.5) * 40;
        Transform.y[id] = y + (simulationRandom() - 0.5) * 40;
        Transform.prevX[id] = Transform.x[id];
        Transform.prevY[id] = Transform.y[id];
        Velocity.x[id] = 0;
        Velocity.y[id] = 0;
        Render.radius[id] = 10;
        Faction[id] = faction;
        UnitType[id] = 61;
        initCombatTypes(id, UnitType[id]);
        Squad[id] = -1;
        Selected[id] = 0;
        Combat.hp[id] = 280;
        Combat.maxHp[id] = 280;
        Combat.damage[id] = 28;
        Combat.attackRange[id] = 220;
        Combat.attackCooldown[id] = 0;
        return id;
    }

    public spawnNavalMine(faction: number, x: number, y: number): number {
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Render | ComponentMask.Combat |
            ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected
        );
        Transform.x[id] = x;
        Transform.y[id] = y;
        Transform.prevX[id] = x;
        Transform.prevY[id] = y;
        Render.radius[id] = 6;
        Faction[id] = faction;
        UnitType[id] = 98;
        initCombatTypes(id, UnitType[id]);
        Selected[id] = 0;
        Combat.hp[id] = 50;
        Combat.maxHp[id] = 50;
        Combat.damage[id] = 250;
        Combat.attackRange[id] = 25;
        return id;
    }

    public spawnSunkenShipwreck(x: number, y: number): number {
        const id = this.game.ecs.createEntity(ComponentMask.Transform | ComponentMask.Render | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected);
        Transform.x[id] = x;
        Transform.y[id] = y;
        Transform.prevX[id] = x;
        Transform.prevY[id] = y;
        Render.radius[id] = 22;
        Faction[id] = 3; // Neutral
        UnitType[id] = 169; // SunkenShipwreck
        initCombatTypes(id, UnitType[id]);
        Selected[id] = 0;
        Combat.hp[id] = 500;
        Combat.maxHp[id] = 500;
        Combat.damage[id] = 0;
        Combat.attackRange[id] = 0;
        return id;
    }

    public spawnAirTransport(faction: number, x: number, y: number): number {
        const id = this.game.ecs.createEntity(ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Squad | ComponentMask.Selected);
        Transform.x[id] = x + (simulationRandom() - 0.5) * 40;
        Transform.y[id] = y + (simulationRandom() - 0.5) * 40;
        Transform.z[id] = 30; // Elevated altitude!
        Transform.prevX[id] = Transform.x[id];
        Transform.prevY[id] = Transform.y[id];
        Velocity.x[id] = 0;
        Velocity.y[id] = 0;
        Render.radius[id] = 14;
        Faction[id] = faction;
        UnitType[id] = 50; // Air Transport (Zeppelin)
        initCombatTypes(id, UnitType[id]);
        Squad[id] = -1;
        Selected[id] = 0;
        Combat.hp[id] = 320;
        Combat.maxHp[id] = 320;
        Combat.damage[id] = 0;
        Combat.attackRange[id] = 0;
        return id;
    }
}
