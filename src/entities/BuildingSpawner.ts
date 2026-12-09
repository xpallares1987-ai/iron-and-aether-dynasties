import type { Game } from '../Game';
import {
    ComponentMask, Transform, Render, Faction,
    UnitType, Selected, Combat, FortificationState, UnitStance
} from '../ecs/Components';
import { initCombatTypes } from '../ecs/UnitStats';

export class BuildingSpawner {
    private game: Game;

    constructor(game: Game) {
        this.game = game;
    }

    public spawnBase(faction: number, x: number, y: number): number {
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Render | ComponentMask.Combat |
            ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected
        );
        Transform.x[id] = x;
        Transform.y[id] = y;
        Transform.prevX[id] = x;
        Transform.prevY[id] = y;
        Render.radius[id] = 20;
        Faction[id] = faction;
        UnitType[id] = 5;
        initCombatTypes(id, UnitType[id]);
        Selected[id] = 0;
        Combat.hp[id] = 5000;
        Combat.maxHp[id] = 5000;
        Combat.damage[id] = 0;
        Combat.attackRange[id] = 0;
        return id;
    }

    public spawnBarracks(faction: number, x: number, y: number): number {
        this.game.audio.playSpatial('build', x, y, -this.game.camera.x + window.innerWidth / 2, -this.game.camera.y + window.innerHeight / 2);
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Render | ComponentMask.Combat |
            ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected
        );
        Transform.x[id] = x;
        Transform.y[id] = y;
        Transform.prevX[id] = x;
        Transform.prevY[id] = y;
        Render.radius[id] = 20;
        Faction[id] = faction;
        UnitType[id] = 7;
        initCombatTypes(id, UnitType[id]);
        Selected[id] = 0;
        Combat.hp[id] = 1000;
        Combat.maxHp[id] = 1000;
        Combat.damage[id] = 0;
        Combat.attackRange[id] = 0;
        return id;
    }

    public spawnBlacksmith(faction: number, x: number, y: number): number {
        this.game.audio.playSpatial('build', x, y, -this.game.camera.x + window.innerWidth / 2, -this.game.camera.y + window.innerHeight / 2);
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Render | ComponentMask.Combat |
            ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected
        );
        Transform.x[id] = x;
        Transform.y[id] = y;
        Transform.prevX[id] = x;
        Transform.prevY[id] = y;
        Render.radius[id] = 20;
        Faction[id] = faction;
        UnitType[id] = 9;
        initCombatTypes(id, UnitType[id]);
        Selected[id] = 0;
        Combat.hp[id] = 1000;
        Combat.maxHp[id] = 1000;
        Combat.damage[id] = 0;
        Combat.attackRange[id] = 0;
        return id;
    }

    public spawnTower(faction: number, x: number, y: number): number {
        this.game.audio.playSpatial('build', x, y, -this.game.camera.x + window.innerWidth / 2, -this.game.camera.y + window.innerHeight / 2);
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Render | ComponentMask.Combat |
            ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected
        );
        Transform.x[id] = x;
        Transform.y[id] = y;
        Transform.prevX[id] = x;
        Transform.prevY[id] = y;
        Render.radius[id] = 10;
        Faction[id] = faction;
        UnitType[id] = 4;
        initCombatTypes(id, UnitType[id]);
        Selected[id] = 0;
        Combat.hp[id] = 800;
        Combat.maxHp[id] = 800;
        Combat.damage[id] = 15;
        Combat.attackRange[id] = 180;
        return id;
    }

    public spawnCannonTower(faction: number, x: number, y: number): number {
        const id = this.spawnTower(faction, x, y);
        UnitType[id] = 22;
        Combat.damage[id] = 40;
        Combat.attackRange[id] = 120;
        Combat.damageType[id] = 2; // Siege
        return id;
    }

    public spawnMagicTower(faction: number, x: number, y: number): number {
        const id = this.spawnTower(faction, x, y);
        UnitType[id] = 23;
        Combat.damage[id] = 15;
        Combat.attackRange[id] = 150;
        Combat.damageType[id] = 3; // Magic
        return id;
    }

    public spawnGuardTower(faction: number, x: number, y: number): number {
        this.game.audio.playSpatial('build', x, y, -this.game.camera.x + window.innerWidth / 2, -this.game.camera.y + window.innerHeight / 2);
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Render | ComponentMask.Combat |
            ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected
        );
        Transform.x[id] = x;
        Transform.y[id] = y;
        Transform.prevX[id] = x;
        Transform.prevY[id] = y;
        Render.radius[id] = 12;
        Faction[id] = faction;
        UnitType[id] = 45;
        initCombatTypes(id, UnitType[id]);
        Selected[id] = 0;
        Combat.hp[id] = 1200;
        Combat.maxHp[id] = 1200;
        Combat.damage[id] = 22;
        Combat.attackRange[id] = 200;
        return id;
    }

    public spawnCoastalCannon(faction: number, x: number, y: number): number {
        this.game.audio.playSpatial('build', x, y, -this.game.camera.x + window.innerWidth / 2, -this.game.camera.y + window.innerHeight / 2);
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Render | ComponentMask.Combat |
            ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected
        );
        Transform.x[id] = x;
        Transform.y[id] = y;
        Transform.prevX[id] = x;
        Transform.prevY[id] = y;
        Render.radius[id] = 16;
        Faction[id] = faction;
        UnitType[id] = 168;
        initCombatTypes(id, UnitType[id]);
        Selected[id] = 0;
        Combat.hp[id] = 1400;
        Combat.maxHp[id] = 1400;
        Combat.damage[id] = 75;
        Combat.attackRange[id] = 360;
        Combat.attackCooldown[id] = 0;
        return id;
    }

    public spawnCastle(faction: number, x: number, y: number): number {
        this.game.audio.playSpatial('build', x, y, -this.game.camera.x + window.innerWidth / 2, -this.game.camera.y + window.innerHeight / 2);
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Render | ComponentMask.Combat |
            ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected
        );
        Transform.x[id] = x;
        Transform.y[id] = y;
        Transform.prevX[id] = x;
        Transform.prevY[id] = y;
        Render.radius[id] = 40;
        Faction[id] = faction;
        UnitType[id] = 10;
        initCombatTypes(id, UnitType[id]);
        Selected[id] = 0;
        Combat.hp[id] = 3000;
        Combat.maxHp[id] = 3000;
        Combat.damage[id] = 30;
        Combat.attackRange[id] = 300;
        return id;
    }

    public spawnWall(faction: number, x: number, y: number): number {
        this.game.audio.playSpatial('build', x, y, -this.game.camera.x + window.innerWidth / 2, -this.game.camera.y + window.innerHeight / 2);
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Render | ComponentMask.Combat |
            ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected
        );
        Transform.x[id] = x;
        Transform.y[id] = y;
        Transform.prevX[id] = x;
        Transform.prevY[id] = y;
        Render.radius[id] = 10;
        Faction[id] = faction;
        UnitType[id] = 11;
        initCombatTypes(id, UnitType[id]);
        Selected[id] = 0;
        Combat.hp[id] = 1200;
        Combat.maxHp[id] = 1200;
        Combat.damage[id] = 0;
        Combat.attackRange[id] = 0;

        const fac = faction === 0 ? this.game.playerFaction : this.game.aiFaction;
        FortificationState.style[id] = fac === 'Humans' ? 0 : fac === 'Orcs' ? 1 : fac === 'Undead' ? 2 : 3;

        const col = Math.floor(x / 20);
        const row = Math.floor(y / 20);
        this.game.pathfindingManager.toggleObstacle(col, row, true);
        return id;
    }

    public spawnGate(faction: number, x: number, y: number): number {
        this.game.audio.playSpatial('build', x, y, -this.game.camera.x + window.innerWidth / 2, -this.game.camera.y + window.innerHeight / 2);
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Render | ComponentMask.Combat |
            ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected
        );
        Transform.x[id] = x;
        Transform.y[id] = y;
        Transform.prevX[id] = x;
        Transform.prevY[id] = y;
        Render.radius[id] = 14;
        Faction[id] = faction;
        UnitType[id] = 32;
        initCombatTypes(id, UnitType[id]);
        Selected[id] = 0;
        Combat.hp[id] = 1600;
        Combat.maxHp[id] = 1600;
        Combat.damage[id] = 0;
        Combat.attackRange[id] = 0;

        const fac = faction === 0 ? this.game.playerFaction : this.game.aiFaction;
        FortificationState.style[id] = fac === 'Humans' ? 0 : fac === 'Orcs' ? 1 : fac === 'Undead' ? 2 : 3;
        FortificationState.gateState[id] = 0;
        UnitStance[id] = 0;

        const col = Math.floor(x / 20);
        const row = Math.floor(y / 20);
        this.game.pathfindingManager.toggleObstacle(col, row, true);
        return id;
    }

    public spawnSiegeWorkshop(faction: number, x: number, y: number): number {
        this.game.audio.playSpatial('build', x, y, -this.game.camera.x + window.innerWidth / 2, -this.game.camera.y + window.innerHeight / 2);
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Render | ComponentMask.Combat |
            ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected
        );
        Transform.x[id] = x;
        Transform.y[id] = y;
        Transform.prevX[id] = x;
        Transform.prevY[id] = y;
        Render.radius[id] = 25;
        Faction[id] = faction;
        UnitType[id] = 29;
        initCombatTypes(id, UnitType[id]);
        Selected[id] = 0;
        Combat.hp[id] = 1200;
        Combat.maxHp[id] = 1200;
        Combat.damage[id] = 0;
        Combat.attackRange[id] = 0;
        return id;
    }

    public spawnLumberMill(faction: number, x: number, y: number): number {
        this.game.audio.playSpatial('build', x, y, -this.game.camera.x + window.innerWidth / 2, -this.game.camera.y + window.innerHeight / 2);
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Render | ComponentMask.Combat |
            ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected
        );
        Transform.x[id] = x;
        Transform.y[id] = y;
        Transform.prevX[id] = x;
        Transform.prevY[id] = y;
        Render.radius[id] = 20;
        Faction[id] = faction;
        UnitType[id] = 30;
        initCombatTypes(id, UnitType[id]);
        Selected[id] = 0;
        Combat.hp[id] = 800;
        Combat.maxHp[id] = 800;
        Combat.damage[id] = 0;
        Combat.attackRange[id] = 0;
        return id;
    }

    public spawnGoldMine(faction: number, x: number, y: number): number {
        this.game.audio.playSpatial('build', x, y, -this.game.camera.x + window.innerWidth / 2, -this.game.camera.y + window.innerHeight / 2);
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Render | ComponentMask.Combat |
            ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected
        );
        Transform.x[id] = x;
        Transform.y[id] = y;
        const isNE = (faction === 0 && this.game.playerFaction === 'NightElves') || (faction === 1 && this.game.aiFaction === 'NightElves');
        UnitType[id] = isNE ? 39 : 31;
        Faction[id] = faction;
        Transform.prevX[id] = x;
        Transform.prevY[id] = y;
        Render.radius[id] = 20;
        initCombatTypes(id, UnitType[id]);
        Selected[id] = 0;
        Combat.hp[id] = 800;
        Combat.maxHp[id] = 800;
        Combat.damage[id] = 0;
        Combat.attackRange[id] = 0;
        return id;
    }

    public spawnKeep(faction: number, x: number, y: number): number {
        this.game.audio.playSpatial('build', x, y, -this.game.camera.x + window.innerWidth / 2, -this.game.camera.y + window.innerHeight / 2);
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Render | ComponentMask.Combat |
            ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected
        );
        Transform.x[id] = x; Transform.y[id] = y; Transform.prevX[id] = x; Transform.prevY[id] = y;
        Render.radius[id] = 26; Faction[id] = faction; UnitType[id] = 75;
        initCombatTypes(id, UnitType[id]); Selected[id] = 0;
        Combat.hp[id] = 3800; Combat.maxHp[id] = 3800; Combat.damage[id] = 0; Combat.attackRange[id] = 0;
        return id;
    }

    public spawnStronghold(faction: number, x: number, y: number): number {
        this.game.audio.playSpatial('build', x, y, -this.game.camera.x + window.innerWidth / 2, -this.game.camera.y + window.innerHeight / 2);
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Render | ComponentMask.Combat |
            ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected
        );
        Transform.x[id] = x; Transform.y[id] = y; Transform.prevX[id] = x; Transform.prevY[id] = y;
        Render.radius[id] = 26; Faction[id] = faction; UnitType[id] = 76;
        initCombatTypes(id, UnitType[id]); Selected[id] = 0;
        Combat.hp[id] = 3800; Combat.maxHp[id] = 3800; Combat.damage[id] = 0; Combat.attackRange[id] = 0;
        return id;
    }

    public spawnFortress(faction: number, x: number, y: number): number {
        this.game.audio.playSpatial('build', x, y, -this.game.camera.x + window.innerWidth / 2, -this.game.camera.y + window.innerHeight / 2);
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Render | ComponentMask.Combat |
            ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected
        );
        Transform.x[id] = x; Transform.y[id] = y; Transform.prevX[id] = x; Transform.prevY[id] = y;
        Render.radius[id] = 28; Faction[id] = faction; UnitType[id] = 77;
        initCombatTypes(id, UnitType[id]); Selected[id] = 0;
        Combat.hp[id] = 5000; Combat.maxHp[id] = 5000; Combat.damage[id] = 0; Combat.attackRange[id] = 0;
        return id;
    }

    public spawnHallsOfTheDead(faction: number, x: number, y: number): number {
        this.game.audio.playSpatial('build', x, y, -this.game.camera.x + window.innerWidth / 2, -this.game.camera.y + window.innerHeight / 2);
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Render | ComponentMask.Combat |
            ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected
        );
        Transform.x[id] = x; Transform.y[id] = y; Transform.prevX[id] = x; Transform.prevY[id] = y;
        Render.radius[id] = 26; Faction[id] = faction; UnitType[id] = 78;
        initCombatTypes(id, UnitType[id]); Selected[id] = 0;
        Combat.hp[id] = 3800; Combat.maxHp[id] = 3800; Combat.damage[id] = 18; Combat.attackRange[id] = 140; Combat.attackCooldown[id] = 1.2;
        return id;
    }

    public spawnBlackCitadel(faction: number, x: number, y: number): number {
        this.game.audio.playSpatial('build', x, y, -this.game.camera.x + window.innerWidth / 2, -this.game.camera.y + window.innerHeight / 2);
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Render | ComponentMask.Combat |
            ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected
        );
        Transform.x[id] = x; Transform.y[id] = y; Transform.prevX[id] = x; Transform.prevY[id] = y;
        Render.radius[id] = 28; Faction[id] = faction; UnitType[id] = 79;
        initCombatTypes(id, UnitType[id]); Selected[id] = 0;
        Combat.hp[id] = 5000; Combat.maxHp[id] = 5000; Combat.damage[id] = 32; Combat.attackRange[id] = 160; Combat.attackCooldown[id] = 1.0;
        return id;
    }

    public spawnTreeOfAges(faction: number, x: number, y: number): number {
        this.game.audio.playSpatial('build', x, y, -this.game.camera.x + window.innerWidth / 2, -this.game.camera.y + window.innerHeight / 2);
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Render | ComponentMask.Combat |
            ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected
        );
        Transform.x[id] = x; Transform.y[id] = y; Transform.prevX[id] = x; Transform.prevY[id] = y;
        Render.radius[id] = 26; Faction[id] = faction; UnitType[id] = 80;
        initCombatTypes(id, UnitType[id]); Selected[id] = 0;
        Combat.hp[id] = 3800; Combat.maxHp[id] = 3800; Combat.damage[id] = 0; Combat.attackRange[id] = 0;
        return id;
    }

    public spawnTreeOfEternity(faction: number, x: number, y: number): number {
        this.game.audio.playSpatial('build', x, y, -this.game.camera.x + window.innerWidth / 2, -this.game.camera.y + window.innerHeight / 2);
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Render | ComponentMask.Combat |
            ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected
        );
        Transform.x[id] = x; Transform.y[id] = y; Transform.prevX[id] = x; Transform.prevY[id] = y;
        Render.radius[id] = 30; Faction[id] = faction; UnitType[id] = 81;
        initCombatTypes(id, UnitType[id]); Selected[id] = 0;
        Combat.hp[id] = 5200; Combat.maxHp[id] = 5200; Combat.damage[id] = 0; Combat.attackRange[id] = 0;
        return id;
    }

    public spawnAltar(faction: number, x: number, y: number): number {
        this.game.audio.playSpatial('build', x, y, -this.game.camera.x + window.innerWidth / 2, -this.game.camera.y + window.innerHeight / 2);
        const id = this.game.ecs.createEntity(ComponentMask.Transform | ComponentMask.Render | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected);
        Transform.x[id] = x;
        Transform.y[id] = y;
        Transform.prevX[id] = x;
        Transform.prevY[id] = y;
        Render.radius[id] = 22;
        Faction[id] = faction;
        UnitType[id] = 52; // Altar
        initCombatTypes(id, UnitType[id]);
        Selected[id] = 0;
        Combat.hp[id] = 1200;
        Combat.maxHp[id] = 1200;
        Combat.damage[id] = 0;
        Combat.attackRange[id] = 0;
        return id;
    }

    public spawnTavern(x: number, y: number): number {
        this.game.audio.playSpatial('build', x, y, -this.game.camera.x + window.innerWidth / 2, -this.game.camera.y + window.innerHeight / 2);
        const id = this.game.ecs.createEntity(ComponentMask.Transform | ComponentMask.Render | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected);
        Transform.x[id] = x;
        Transform.y[id] = y;
        Transform.prevX[id] = x;
        Transform.prevY[id] = y;
        Render.radius[id] = 22;
        Render.color[id] = 0xf59e0b; // Amber Tavern
        Faction[id] = 3; // Neutral passive
        UnitType[id] = 51; // Tavern
        initCombatTypes(id, UnitType[id]);
        Selected[id] = 0;
        Combat.hp[id] = 2500;
        Combat.maxHp[id] = 2500;
        Combat.damage[id] = 0;
        Combat.attackRange[id] = 0;
        return id;
    }
}
