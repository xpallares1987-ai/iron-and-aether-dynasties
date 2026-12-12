import { simulationRandom } from '../core/DeterministicRandom';
import type { Game } from '../Game';
import type { CombatManager } from '../managers/CombatManager';
import {
    ComponentMask, Transform, Velocity, Render, Combat, Faction,
    UnitType, Selected, Squad, StatusEffects
} from '../ecs/Components';

export class FactionRecruitManager {
    private game: Game;
    private combatManager: CombatManager;

    constructor(game: Game, combatManager: CombatManager) {
        this.game = game;
        this.combatManager = combatManager;
    }

    // --- FACTION NAVAL RECRUITS ---
    public spawnBoneGalleon(faction: number, x: number, y: number): number {
        const id = this.game.ecs.createEntity(ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Squad | ComponentMask.Selected);
        Transform.x[id] = x + (simulationRandom() - 0.5) * 40;
        Transform.y[id] = y + (simulationRandom() - 0.5) * 40;
        Transform.prevX[id] = Transform.x[id];
        Transform.prevY[id] = Transform.y[id];
        Velocity.x[id] = 0; Velocity.y[id] = 0;
        Render.radius[id] = 14;
        Render.color[id] = 0x581c87; // Dark purple bone ship
        Faction[id] = faction;
        UnitType[id] = 56; // Bone Galleon
        this.combatManager.initCombatTypes(id, UnitType[id]);
        Squad[id] = -1; Selected[id] = 0;
        const hpBonus = (faction === 0 && this.game.upgradeNavalArmor) ? 180 : 0;
        Combat.hp[id] = 550 + hpBonus;
        Combat.maxHp[id] = 550 + hpBonus;
        Combat.damage[id] = 80;
        Combat.attackRange[id] = 300;
        Combat.attackCooldown[id] = 0;
        return id;
    }

    public spawnWraithRaider(faction: number, x: number, y: number): number {
        const id = this.game.ecs.createEntity(ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Squad | ComponentMask.Selected);
        Transform.x[id] = x + (simulationRandom() - 0.5) * 40;
        Transform.y[id] = y + (simulationRandom() - 0.5) * 40;
        Transform.prevX[id] = Transform.x[id];
        Transform.prevY[id] = Transform.y[id];
        Velocity.x[id] = 0; Velocity.y[id] = 0;
        Render.radius[id] = 10;
        Render.color[id] = 0x7e22ce;
        Faction[id] = faction;
        UnitType[id] = 57; // Wraith Raider
        this.combatManager.initCombatTypes(id, UnitType[id]);
        Squad[id] = -1; Selected[id] = 0;
        Combat.hp[id] = 280;
        Combat.maxHp[id] = 280;
        Combat.damage[id] = 32;
        Combat.attackRange[id] = 180;
        Combat.attackCooldown[id] = 0;
        return id;
    }

    public spawnOrcJuggernaut(faction: number, x: number, y: number): number {
        const id = this.game.ecs.createEntity(ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Squad | ComponentMask.Selected);
        Transform.x[id] = x + (simulationRandom() - 0.5) * 40;
        Transform.y[id] = y + (simulationRandom() - 0.5) * 40;
        Transform.prevX[id] = Transform.x[id];
        Transform.prevY[id] = Transform.y[id];
        Velocity.x[id] = 0; Velocity.y[id] = 0;
        Render.radius[id] = 15;
        Render.color[id] = 0xb91c1c; // Ironclad Red Juggernaut
        Faction[id] = faction;
        UnitType[id] = 58; // Orc Juggernaut
        this.combatManager.initCombatTypes(id, UnitType[id]);
        Squad[id] = -1; Selected[id] = 0;
        const hpBonus = (faction === 0 && this.game.upgradeNavalArmor) ? 220 : 0;
        Combat.hp[id] = 700 + hpBonus;
        Combat.maxHp[id] = 700 + hpBonus;
        Combat.damage[id] = 95;
        Combat.attackRange[id] = 250;
        Combat.attackCooldown[id] = 0;
        return id;
    }

    public spawnRaiderSkiff(faction: number, x: number, y: number): number {
        const id = this.game.ecs.createEntity(ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Squad | ComponentMask.Selected);
        Transform.x[id] = x + (simulationRandom() - 0.5) * 40;
        Transform.y[id] = y + (simulationRandom() - 0.5) * 40;
        Transform.prevX[id] = Transform.x[id];
        Transform.prevY[id] = Transform.y[id];
        Velocity.x[id] = 0; Velocity.y[id] = 0;
        Render.radius[id] = 9;
        Render.color[id] = 0xd97706;
        Faction[id] = faction;
        UnitType[id] = 59; // Raider Skiff
        this.combatManager.initCombatTypes(id, UnitType[id]);
        Squad[id] = -1; Selected[id] = 0;
        Combat.hp[id] = 240;
        Combat.maxHp[id] = 240;
        Combat.damage[id] = 28;
        Combat.attackRange[id] = 160;
        Combat.attackCooldown[id] = 0;
        return id;
    }

    public spawnDragonTurtle(faction: number, x: number, y: number): number {
        const id = this.game.ecs.createEntity(ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Squad | ComponentMask.Selected);
        Transform.x[id] = x + (simulationRandom() - 0.5) * 40;
        Transform.y[id] = y + (simulationRandom() - 0.5) * 40;
        Transform.prevX[id] = Transform.x[id];
        Transform.prevY[id] = Transform.y[id];
        Velocity.x[id] = 0; Velocity.y[id] = 0;
        Render.radius[id] = 14;
        Render.color[id] = 0x059669; // Emerald Turtle Shell
        Faction[id] = faction;
        UnitType[id] = 60; // Dragon Turtle
        this.combatManager.initCombatTypes(id, UnitType[id]);
        Squad[id] = -1; Selected[id] = 0;
        const hpBonus = (faction === 0 && this.game.upgradeNavalArmor) ? 200 : 0;
        Combat.hp[id] = 650 + hpBonus;
        Combat.maxHp[id] = 650 + hpBonus;
        Combat.damage[id] = 70;
        Combat.attackRange[id] = 80;
        Combat.attackCooldown[id] = 0;
        return id;
    }

    public spawnGlaiveClipper(faction: number, x: number, y: number): number {
        const id = this.game.ecs.createEntity(ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Squad | ComponentMask.Selected);
        Transform.x[id] = x + (simulationRandom() - 0.5) * 40;
        Transform.y[id] = y + (simulationRandom() - 0.5) * 40;
        Transform.prevX[id] = Transform.x[id];
        Transform.prevY[id] = Transform.y[id];
        Velocity.x[id] = 0; Velocity.y[id] = 0;
        Render.radius[id] = 11;
        Render.color[id] = 0x0d9488; // Teal Elven Ship
        Faction[id] = faction;
        UnitType[id] = 61; // Glaive Clipper
        this.combatManager.initCombatTypes(id, UnitType[id]);
        Squad[id] = -1; Selected[id] = 0;
        Combat.hp[id] = 360;
        Combat.maxHp[id] = 360;
        Combat.damage[id] = 40;
        Combat.attackRange[id] = 220;
        Combat.attackCooldown[id] = 0;
        return id;
    }

    // --- FACTION AERIAL RECRUITS ---
    public spawnStoneshrike(faction: number, x: number, y: number): number {
        const id = this.game.ecs.createEntity(ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Squad | ComponentMask.Selected);
        Transform.x[id] = x + (simulationRandom() - 0.5) * 40;
        Transform.y[id] = y + (simulationRandom() - 0.5) * 40;
        Transform.z[id] = 25; // Flight
        Transform.prevX[id] = Transform.x[id];
        Transform.prevY[id] = Transform.y[id];
        Velocity.x[id] = 0; Velocity.y[id] = 0;
        Render.radius[id] = 6;
        Render.color[id] = 0x64748b; // Slate Stoneshrike
        Faction[id] = faction;
        UnitType[id] = 62; // Stoneshrike
        this.combatManager.initCombatTypes(id, UnitType[id]);
        Squad[id] = -1; Selected[id] = 0;
        Combat.hp[id] = 300;
        Combat.maxHp[id] = 300;
        Combat.damage[id] = 24;
        Combat.attackRange[id] = 120;
        Combat.attackCooldown[id] = 0;
        return id;
    }

    public spawnRimeDrake(faction: number, x: number, y: number): number {
        const id = this.game.ecs.createEntity(ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Squad | ComponentMask.Selected);
        Transform.x[id] = x + (simulationRandom() - 0.5) * 40;
        Transform.y[id] = y + (simulationRandom() - 0.5) * 40;
        Transform.z[id] = 30; // Elevated Flight
        Transform.prevX[id] = Transform.x[id];
        Transform.prevY[id] = Transform.y[id];
        Velocity.x[id] = 0; Velocity.y[id] = 0;
        Render.radius[id] = 12;
        Render.color[id] = 0x38bdf8; // Frost blue wyrm
        Faction[id] = faction;
        UnitType[id] = 63; // Rime Drake
        this.combatManager.initCombatTypes(id, UnitType[id]);
        Squad[id] = -1; Selected[id] = 0;
        Combat.hp[id] = 850;
        Combat.maxHp[id] = 850;
        Combat.damage[id] = 75;
        Combat.attackRange[id] = 200;
        Combat.attackCooldown[id] = 0;
        return id;
    }

    public spawnAshwingRider(faction: number, x: number, y: number): number {
        const id = this.game.ecs.createEntity(ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Squad | ComponentMask.Selected);
        Transform.x[id] = x + (simulationRandom() - 0.5) * 40;
        Transform.y[id] = y + (simulationRandom() - 0.5) * 40;
        Transform.z[id] = 25; // Flight
        Transform.prevX[id] = Transform.x[id];
        Transform.prevY[id] = Transform.y[id];
        Velocity.x[id] = 0; Velocity.y[id] = 0;
        Render.radius[id] = 7;
        Render.color[id] = 0xeab308; // Ochre Ashwing
        Faction[id] = faction;
        UnitType[id] = 64; // Ashwing Rider
        this.combatManager.initCombatTypes(id, UnitType[id]);
        Squad[id] = -1; Selected[id] = 0;
        Combat.hp[id] = 480;
        Combat.maxHp[id] = 480;
        Combat.damage[id] = 42;
        Combat.attackRange[id] = 170;
        Combat.attackCooldown[id] = 0;
        return id;
    }

    public spawnAetherSkiff(faction: number, x: number, y: number): number {
        const id = this.game.ecs.createEntity(ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Squad | ComponentMask.Selected);
        Transform.x[id] = x + (simulationRandom() - 0.5) * 40;
        Transform.y[id] = y + (simulationRandom() - 0.5) * 40;
        Transform.z[id] = 25; // Flight
        Transform.prevX[id] = Transform.x[id];
        Transform.prevY[id] = Transform.y[id];
        Velocity.x[id] = 0; Velocity.y[id] = 0;
        Render.radius[id] = 6;
        Render.color[id] = 0x3b82f6; // Iron Concord Blue Gyrocopter
        Faction[id] = faction;
        UnitType[id] = 65; // Aether Skiff (Gyrocopter)
        this.combatManager.initCombatTypes(id, UnitType[id]);
        Squad[id] = -1; Selected[id] = 0;
        Combat.hp[id] = 260;
        Combat.maxHp[id] = 260;
        Combat.damage[id] = 20;
        Combat.attackRange[id] = 140;
        Combat.attackCooldown[id] = 0;
        return id;
    }

    public spawnThornwingRider(faction: number, x: number, y: number): number {
        const id = this.game.ecs.createEntity(ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Squad | ComponentMask.Selected);
        Transform.x[id] = x + (simulationRandom() - 0.5) * 40;
        Transform.y[id] = y + (simulationRandom() - 0.5) * 40;
        Transform.z[id] = 25; // Flight
        Transform.prevX[id] = Transform.x[id];
        Transform.prevY[id] = Transform.y[id];
        Velocity.x[id] = 0; Velocity.y[id] = 0;
        Render.radius[id] = 7;
        Render.color[id] = 0x8b5cf6; // Sentinel Purple Thornwing
        Faction[id] = faction;
        UnitType[id] = 66; // Thornwing Rider
        this.combatManager.initCombatTypes(id, UnitType[id]);
        Squad[id] = -1; Selected[id] = 0;
        Combat.hp[id] = 440;
        Combat.maxHp[id] = 440;
        Combat.damage[id] = 36;
        Combat.attackRange[id] = 180;
        Combat.attackCooldown[id] = 0;
        return id;
    }

    public spawnTwinmaw(faction: number, x: number, y: number): number {
        const id = this.game.ecs.createEntity(ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Squad | ComponentMask.Selected);
        Transform.x[id] = x + (simulationRandom() - 0.5) * 40;
        Transform.y[id] = y + (simulationRandom() - 0.5) * 40;
        Transform.z[id] = 30; // High Flight
        Transform.prevX[id] = Transform.x[id];
        Transform.prevY[id] = Transform.y[id];
        Velocity.x[id] = 0; Velocity.y[id] = 0;
        Render.radius[id] = 11;
        Render.color[id] = 0x10b981; // Acid green chimera
        Faction[id] = faction;
        UnitType[id] = 67; // Twinmaw
        this.combatManager.initCombatTypes(id, UnitType[id]);
        Squad[id] = -1; Selected[id] = 0;
        Combat.hp[id] = 750;
        Combat.maxHp[id] = 750;
        Combat.damage[id] = 85;
        Combat.attackRange[id] = 220;
        Combat.attackCooldown[id] = 0;
        return id;
    }

    // --- FACTION DOCKS & RECRUITMENT STRUCTURES ---
    public spawnAviary(faction: number, x: number, y: number): number {
        this.game.audio.playSpatial('build', x, y, -this.game.camera.x + window.innerWidth / 2, -this.game.camera.y + window.innerHeight / 2);
        const id = this.game.ecs.createEntity(ComponentMask.Transform | ComponentMask.Render | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected);
        Transform.x[id] = x; Transform.y[id] = y; Transform.prevX[id] = x; Transform.prevY[id] = y;
        Render.radius[id] = 24; Faction[id] = faction; UnitType[id] = 68;
        this.combatManager.initCombatTypes(id, UnitType[id]); Selected[id] = 0;
        Combat.hp[id] = 1400; Combat.maxHp[id] = 1400; Combat.damage[id] = 0; Combat.attackRange[id] = 0;
        return id;
    }

    public spawnBestiary(faction: number, x: number, y: number): number {
        this.game.audio.playSpatial('build', x, y, -this.game.camera.x + window.innerWidth / 2, -this.game.camera.y + window.innerHeight / 2);
        const id = this.game.ecs.createEntity(ComponentMask.Transform | ComponentMask.Render | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected);
        Transform.x[id] = x; Transform.y[id] = y; Transform.prevX[id] = x; Transform.prevY[id] = y;
        Render.radius[id] = 24; Faction[id] = faction; UnitType[id] = 69;
        this.combatManager.initCombatTypes(id, UnitType[id]); Selected[id] = 0;
        Combat.hp[id] = 1400; Combat.maxHp[id] = 1400; Combat.damage[id] = 0; Combat.attackRange[id] = 0;
        return id;
    }

    public spawnBoneyard(faction: number, x: number, y: number): number {
        this.game.audio.playSpatial('build', x, y, -this.game.camera.x + window.innerWidth / 2, -this.game.camera.y + window.innerHeight / 2);
        const id = this.game.ecs.createEntity(ComponentMask.Transform | ComponentMask.Render | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected);
        Transform.x[id] = x; Transform.y[id] = y; Transform.prevX[id] = x; Transform.prevY[id] = y;
        Render.radius[id] = 25; Faction[id] = faction; UnitType[id] = 70;
        this.combatManager.initCombatTypes(id, UnitType[id]); Selected[id] = 0;
        Combat.hp[id] = 1500; Combat.maxHp[id] = 1500; Combat.damage[id] = 0; Combat.attackRange[id] = 0;
        return id;
    }

    public spawnAncientOfWind(faction: number, x: number, y: number): number {
        this.game.audio.playSpatial('build', x, y, -this.game.camera.x + window.innerWidth / 2, -this.game.camera.y + window.innerHeight / 2);
        const id = this.game.ecs.createEntity(ComponentMask.Transform | ComponentMask.Render | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected);
        Transform.x[id] = x; Transform.y[id] = y; Transform.prevX[id] = x; Transform.prevY[id] = y;
        Render.radius[id] = 24; Faction[id] = faction; UnitType[id] = 71;
        this.combatManager.initCombatTypes(id, UnitType[id]); Selected[id] = 0;
        Combat.hp[id] = 1400; Combat.maxHp[id] = 1400; Combat.damage[id] = 0; Combat.attackRange[id] = 0;
        return id;
    }

    public spawnCursedDock(faction: number, x: number, y: number): number {
        this.game.audio.playSpatial('build', x, y, -this.game.camera.x + window.innerWidth / 2, -this.game.camera.y + window.innerHeight / 2);
        const id = this.game.ecs.createEntity(ComponentMask.Transform | ComponentMask.Render | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected);
        Transform.x[id] = x; Transform.y[id] = y; Transform.prevX[id] = x; Transform.prevY[id] = y;
        Render.radius[id] = 24; Faction[id] = faction; UnitType[id] = 72;
        this.combatManager.initCombatTypes(id, UnitType[id]); Selected[id] = 0;
        Combat.hp[id] = 1600; Combat.maxHp[id] = 1600; Combat.damage[id] = 0; Combat.attackRange[id] = 0;
        return id;
    }

    public spawnOrcShipyard(faction: number, x: number, y: number): number {
        this.game.audio.playSpatial('build', x, y, -this.game.camera.x + window.innerWidth / 2, -this.game.camera.y + window.innerHeight / 2);
        const id = this.game.ecs.createEntity(ComponentMask.Transform | ComponentMask.Render | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected);
        Transform.x[id] = x; Transform.y[id] = y; Transform.prevX[id] = x; Transform.prevY[id] = y;
        Render.radius[id] = 24; Faction[id] = faction; UnitType[id] = 73;
        this.combatManager.initCombatTypes(id, UnitType[id]); Selected[id] = 0;
        Combat.hp[id] = 1600; Combat.maxHp[id] = 1600; Combat.damage[id] = 0; Combat.attackRange[id] = 0;
        return id;
    }

    public spawnElvenAnchorage(faction: number, x: number, y: number): number {
        this.game.audio.playSpatial('build', x, y, -this.game.camera.x + window.innerWidth / 2, -this.game.camera.y + window.innerHeight / 2);
        const id = this.game.ecs.createEntity(ComponentMask.Transform | ComponentMask.Render | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected);
        Transform.x[id] = x; Transform.y[id] = y; Transform.prevX[id] = x; Transform.prevY[id] = y;
        Render.radius[id] = 24; Faction[id] = faction; UnitType[id] = 74;
        this.combatManager.initCombatTypes(id, UnitType[id]); Selected[id] = 0;
        Combat.hp[id] = 1600; Combat.maxHp[id] = 1600; Combat.damage[id] = 0; Combat.attackRange[id] = 0;
        return id;
    }


    public spawnFactionDock(faction: number, x: number, y: number): number {
        const fac = faction === 0 ? this.game.playerFaction : this.game.aiFaction;
        if (fac === 'Undead') return this.spawnCursedDock(faction, x, y);
        if (fac === 'Orcs') return this.spawnOrcShipyard(faction, x, y);
        if (fac === 'NightElves') return this.spawnElvenAnchorage(faction, x, y);
        return this.combatManager.spawnShipyard(faction, x, y);
    }

    public spawnAirBuilding(faction: number, x: number, y: number): number {
        const fac = faction === 0 ? this.game.playerFaction : this.game.aiFaction;
        if (fac === 'Undead') return this.spawnBoneyard(faction, x, y);
        if (fac === 'Orcs') return this.spawnBestiary(faction, x, y);
        if (fac === 'NightElves') return this.spawnAncientOfWind(faction, x, y);
        return this.spawnAviary(faction, x, y);
    }

    public spawnKeep(faction: number, x: number, y: number): number {
        this.game.audio.playSpatial('build', x, y, -this.game.camera.x + window.innerWidth / 2, -this.game.camera.y + window.innerHeight / 2);
        const id = this.game.ecs.createEntity(ComponentMask.Transform | ComponentMask.Render | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected);
        Transform.x[id] = x; Transform.y[id] = y; Transform.prevX[id] = x; Transform.prevY[id] = y;
        Render.radius[id] = 26; Faction[id] = faction; UnitType[id] = 75;
        this.combatManager.initCombatTypes(id, UnitType[id]); Selected[id] = 0;
        Combat.hp[id] = 3800; Combat.maxHp[id] = 3800; Combat.damage[id] = 0; Combat.attackRange[id] = 0;
        return id;
    }

    public spawnStronghold(faction: number, x: number, y: number): number {
        this.game.audio.playSpatial('build', x, y, -this.game.camera.x + window.innerWidth / 2, -this.game.camera.y + window.innerHeight / 2);
        const id = this.game.ecs.createEntity(ComponentMask.Transform | ComponentMask.Render | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected);
        Transform.x[id] = x; Transform.y[id] = y; Transform.prevX[id] = x; Transform.prevY[id] = y;
        Render.radius[id] = 26; Faction[id] = faction; UnitType[id] = 76;
        this.combatManager.initCombatTypes(id, UnitType[id]); Selected[id] = 0;
        Combat.hp[id] = 3800; Combat.maxHp[id] = 3800; Combat.damage[id] = 0; Combat.attackRange[id] = 0;
        return id;
    }

    public spawnFortress(faction: number, x: number, y: number): number {
        this.game.audio.playSpatial('build', x, y, -this.game.camera.x + window.innerWidth / 2, -this.game.camera.y + window.innerHeight / 2);
        const id = this.game.ecs.createEntity(ComponentMask.Transform | ComponentMask.Render | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected);
        Transform.x[id] = x; Transform.y[id] = y; Transform.prevX[id] = x; Transform.prevY[id] = y;
        Render.radius[id] = 28; Faction[id] = faction; UnitType[id] = 77;
        this.combatManager.initCombatTypes(id, UnitType[id]); Selected[id] = 0;
        Combat.hp[id] = 5000; Combat.maxHp[id] = 5000; Combat.damage[id] = 0; Combat.attackRange[id] = 0;
        return id;
    }

    public spawnHallsOfTheDead(faction: number, x: number, y: number): number {
        this.game.audio.playSpatial('build', x, y, -this.game.camera.x + window.innerWidth / 2, -this.game.camera.y + window.innerHeight / 2);
        const id = this.game.ecs.createEntity(ComponentMask.Transform | ComponentMask.Render | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected);
        Transform.x[id] = x; Transform.y[id] = y; Transform.prevX[id] = x; Transform.prevY[id] = y;
        Render.radius[id] = 26; Faction[id] = faction; UnitType[id] = 78;
        this.combatManager.initCombatTypes(id, UnitType[id]); Selected[id] = 0;
        Combat.hp[id] = 3800; Combat.maxHp[id] = 3800; Combat.damage[id] = 18; Combat.attackRange[id] = 140; Combat.attackCooldown[id] = 1.2;
        return id;
    }

    public spawnBlackCitadel(faction: number, x: number, y: number): number {
        this.game.audio.playSpatial('build', x, y, -this.game.camera.x + window.innerWidth / 2, -this.game.camera.y + window.innerHeight / 2);
        const id = this.game.ecs.createEntity(ComponentMask.Transform | ComponentMask.Render | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected);
        Transform.x[id] = x; Transform.y[id] = y; Transform.prevX[id] = x; Transform.prevY[id] = y;
        Render.radius[id] = 28; Faction[id] = faction; UnitType[id] = 79;
        this.combatManager.initCombatTypes(id, UnitType[id]); Selected[id] = 0;
        Combat.hp[id] = 5000; Combat.maxHp[id] = 5000; Combat.damage[id] = 32; Combat.attackRange[id] = 160; Combat.attackCooldown[id] = 1.0;
        return id;
    }

    public spawnTreeOfAges(faction: number, x: number, y: number): number {
        this.game.audio.playSpatial('build', x, y, -this.game.camera.x + window.innerWidth / 2, -this.game.camera.y + window.innerHeight / 2);
        const id = this.game.ecs.createEntity(ComponentMask.Transform | ComponentMask.Render | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected);
        Transform.x[id] = x; Transform.y[id] = y; Transform.prevX[id] = x; Transform.prevY[id] = y;
        Render.radius[id] = 26; Faction[id] = faction; UnitType[id] = 80;
        this.combatManager.initCombatTypes(id, UnitType[id]); Selected[id] = 0;
        Combat.hp[id] = 3800; Combat.maxHp[id] = 3800; Combat.damage[id] = 0; Combat.attackRange[id] = 0;
        return id;
    }

    public spawnTreeOfEternity(faction: number, x: number, y: number): number {
        this.game.audio.playSpatial('build', x, y, -this.game.camera.x + window.innerWidth / 2, -this.game.camera.y + window.innerHeight / 2);
        const id = this.game.ecs.createEntity(ComponentMask.Transform | ComponentMask.Render | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected);
        Transform.x[id] = x; Transform.y[id] = y; Transform.prevX[id] = x; Transform.prevY[id] = y;
        Render.radius[id] = 30; Faction[id] = faction; UnitType[id] = 81;
        this.combatManager.initCombatTypes(id, UnitType[id]); Selected[id] = 0;
        Combat.hp[id] = 5200; Combat.maxHp[id] = 5200; Combat.damage[id] = 0; Combat.attackRange[id] = 0;
        return id;
    }

    public spawnMilitia(faction: number, x: number, y: number): number {
        const id = this.game.ecs.createEntity(ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Squad | ComponentMask.Selected);
        Transform.x[id] = x; Transform.y[id] = y; Transform.prevX[id] = x; Transform.prevY[id] = y;
        Render.radius[id] = 10; Faction[id] = faction; UnitType[id] = 82;
        this.combatManager.initCombatTypes(id, UnitType[id]); Selected[id] = 0;
        Combat.hp[id] = 220; Combat.maxHp[id] = 220; Combat.damage[id] = 14; Combat.attackRange[id] = 18; Combat.attackCooldown[id] = 1.0;
        StatusEffects.militiaTimer[id] = 45.0; // 45s Militia duration
        return id;
    }

    public upgradeTownHall(id: number): boolean {
        const u = UnitType[id];
        const fac = Faction[id] === 0 ? this.game.playerFaction : this.game.aiFaction;
        const x = Transform.x[id];
        const y = Transform.y[id];
        let nextType = -1;
        let hpGain = 1300;

        if (u === 5) { // Tier 1 -> Tier 2
            if (fac === 'Humans') nextType = 75; // Keep
            else if (fac === 'Orcs') nextType = 76; // Stronghold
            else if (fac === 'Undead') nextType = 78; // Ossuary Halls
            else if (fac === 'NightElves') nextType = 80; // Elder Bough
        } else if (u === 75 || u === 76 || u === 78 || u === 80) { // Tier 2 -> Tier 3
            hpGain = 1200;
            if (fac === 'Humans') nextType = 10; // Castle
            else if (fac === 'Orcs') nextType = 77; // Fortress
            else if (fac === 'Undead') nextType = 79; // Ebon Sepulchre
            else if (fac === 'NightElves') nextType = 81; // Evergrove Crown
        }

        if (nextType !== -1) {
            UnitType[id] = nextType;
            this.combatManager.initCombatTypes(id, nextType);
            Combat.maxHp[id] += hpGain;
            Combat.hp[id] += hpGain;
            if (nextType === 78) { // Ossuary Halls frost attack
                Combat.damage[id] = 18;
                Combat.attackRange[id] = 140;
                Combat.attackCooldown[id] = 1.2;
            } else if (nextType === 79) { // Ebon Sepulchre heavy frost blast
                Combat.damage[id] = 32;
                Combat.attackRange[id] = 160;
                Combat.attackCooldown[id] = 1.0;
            }
            this.game.audio.playSpatial('build', x, y, -this.game.camera.x + window.innerWidth / 2, -this.game.camera.y + window.innerHeight / 2);
            for (let p = 0; p < 35; p++) {
                this.combatManager.spawnParticle(x, y, 0xfbbf24, 5, 1.2, (simulationRandom() - 0.5) * 140, -simulationRandom() * 200);
            }
            this.game.renderManager.spawnDamageText(x, y, 'Town Hall Upgraded!', false, 0xfbbf24);
            return true;
        }
        return false;
    }

}
