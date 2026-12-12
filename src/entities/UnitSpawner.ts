import { simulationRandom } from '../core/DeterministicRandom';
import type { Game } from '../Game';
import {
    ComponentMask, Transform, Velocity, Render, Faction,
    UnitType, Selected, Combat, Squad, EspionageState, UnitLayer,
    BuffTimer, BuffType
} from '../ecs/Components';
import { initCombatTypes } from '../ecs/UnitStats';

export class UnitSpawner {
    private game: Game;

    constructor(game: Game) {
        this.game = game;
    }

    public spawnWorker(x: number, y: number, faction: number = 0): number {
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render |
            ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Combat |
            ComponentMask.Squad | ComponentMask.Selected | ComponentMask.WorkerState |
            ComponentMask.CarryAmount | ComponentMask.MineCooldown
        );
        Transform.x[id] = x + (simulationRandom() - 0.5) * 50;
        Transform.y[id] = y + (simulationRandom() - 0.5) * 50;
        Transform.prevX[id] = Transform.x[id];
        Transform.prevY[id] = Transform.y[id];
        Velocity.x[id] = 0;
        Velocity.y[id] = 0;
        Render.radius[id] = 3;
        Faction[id] = faction;
        UnitType[id] = 1;
        initCombatTypes(id, UnitType[id]);
        Squad[id] = -1;
        Selected[id] = 0;
        Combat.hp[id] = 20;
        Combat.maxHp[id] = 20;
        Combat.damage[id] = 2;
        Combat.attackRange[id] = 10;
        return id;
    }

    public spawnFighter(faction: number, x: number, y: number): number {
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render |
            ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType |
            ComponentMask.Squad | ComponentMask.Selected
        );
        Transform.x[id] = x + (simulationRandom() - 0.5) * 50;
        Transform.y[id] = y + (simulationRandom() - 0.5) * 50;
        Transform.prevX[id] = Transform.x[id];
        Transform.prevY[id] = Transform.y[id];
        Velocity.x[id] = 0;
        Velocity.y[id] = 0;
        Render.radius[id] = 4;
        Faction[id] = faction;
        UnitType[id] = 0;
        initCombatTypes(id, UnitType[id]);
        Squad[id] = -1;
        Selected[id] = 0;
        const isOrc = (faction === 0 && this.game.playerFaction === 'Orcs') || (faction === 1 && this.game.playerFaction !== 'Orcs');
        Combat.hp[id] = isOrc ? 60 : 40;
        Combat.maxHp[id] = isOrc ? 60 : 40;
        Combat.damage[id] = isOrc ? 8 : 5;
        Combat.attackRange[id] = 15;
        return id;
    }

    public spawnPikeman(faction: number, x: number, y: number): number {
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render |
            ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType |
            ComponentMask.Squad | ComponentMask.Selected
        );
        Transform.x[id] = x + (simulationRandom() - 0.5) * 50;
        Transform.y[id] = y + (simulationRandom() - 0.5) * 50;
        Transform.prevX[id] = Transform.x[id];
        Transform.prevY[id] = Transform.y[id];
        Velocity.x[id] = 0;
        Velocity.y[id] = 0;
        Render.radius[id] = 4;
        Faction[id] = faction;
        UnitType[id] = 12;
        initCombatTypes(id, UnitType[id]);
        Squad[id] = -1;
        Selected[id] = 0;
        const isOrc = (faction === 0 && this.game.playerFaction === 'Orcs') || (faction === 1 && this.game.playerFaction !== 'Orcs');
        Combat.hp[id] = isOrc ? 150 : 50;
        Combat.maxHp[id] = isOrc ? 150 : 50;
        Combat.damage[id] = isOrc ? 25 : 6;
        if (isOrc) Combat.damageType[id] = 0;
        Combat.attackRange[id] = 25;
        return id;
    }

    public spawnArcher(faction: number, x: number, y: number): number {
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render |
            ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType |
            ComponentMask.Squad | ComponentMask.Selected
        );
        Transform.x[id] = x + (simulationRandom() - 0.5) * 50;
        Transform.y[id] = y + (simulationRandom() - 0.5) * 50;
        Transform.prevX[id] = Transform.x[id];
        Transform.prevY[id] = Transform.y[id];
        Velocity.x[id] = 0;
        Velocity.y[id] = 0;
        Render.radius[id] = 4;
        Faction[id] = faction;
        UnitType[id] = 2;
        initCombatTypes(id, UnitType[id]);
        Squad[id] = -1;
        Selected[id] = 0;
        const isOrc = (faction === 0 && this.game.playerFaction === 'Orcs') || (faction === 1 && this.game.playerFaction !== 'Orcs');
        Combat.hp[id] = isOrc ? 35 : 25;
        Combat.maxHp[id] = isOrc ? 35 : 25;
        Combat.damage[id] = isOrc ? 10 : 8;
        Combat.attackRange[id] = isOrc ? 130 : (this.game.upgradeHumanLongbows && faction === 0 ? 180 : 150);
        return id;
    }

    public spawnHealer(faction: number, x: number, y: number): number {
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render |
            ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType |
            ComponentMask.Squad | ComponentMask.Selected | ComponentMask.HealAura
        );
        Transform.x[id] = x + (simulationRandom() - 0.5) * 50;
        Transform.y[id] = y + (simulationRandom() - 0.5) * 50;
        Transform.prevX[id] = Transform.x[id];
        Transform.prevY[id] = Transform.y[id];
        Velocity.x[id] = 0;
        Velocity.y[id] = 0;
        Render.radius[id] = 4;
        Faction[id] = faction;
        UnitType[id] = 6;
        initCombatTypes(id, UnitType[id]);
        Squad[id] = -1;
        Selected[id] = 0;
        const isOrc = (faction === 0 && this.game.playerFaction === 'Orcs') || (faction === 1 && this.game.playerFaction !== 'Orcs');
        Combat.hp[id] = isOrc ? 50 : 30;
        Combat.maxHp[id] = isOrc ? 50 : 30;
        Combat.damage[id] = isOrc ? 8 : 4;
        Combat.attackRange[id] = 80;
        return id;
    }

    public spawnCavalry(faction: number, x: number, y: number): number {
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render |
            ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType |
            ComponentMask.Squad | ComponentMask.Selected
        );
        Transform.x[id] = x + (simulationRandom() - 0.5) * 50;
        Transform.y[id] = y + (simulationRandom() - 0.5) * 50;
        Transform.prevX[id] = Transform.x[id];
        Transform.prevY[id] = Transform.y[id];
        Velocity.x[id] = 0;
        Velocity.y[id] = 0;
        Render.radius[id] = 6;
        Faction[id] = faction;
        UnitType[id] = 8;
        initCombatTypes(id, UnitType[id]);
        Squad[id] = -1;
        Selected[id] = 0;
        const isOrc = (faction === 0 && this.game.playerFaction === 'Orcs') || (faction === 1 && this.game.playerFaction !== 'Orcs');
        Combat.hp[id] = isOrc ? 90 : 70;
        Combat.maxHp[id] = isOrc ? 90 : 70;
        Combat.damage[id] = isOrc ? 16 : 12;
        Combat.attackRange[id] = 20;
        return id;
    }

    public spawnCatapult(faction: number, x: number, y: number): number {
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render |
            ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType |
            ComponentMask.Squad | ComponentMask.Selected
        );
        Transform.x[id] = x + (simulationRandom() - 0.5) * 50;
        Transform.y[id] = y + (simulationRandom() - 0.5) * 50;
        Transform.prevX[id] = Transform.x[id];
        Transform.prevY[id] = Transform.y[id];
        Velocity.x[id] = 0;
        Velocity.y[id] = 0;
        Render.radius[id] = 8;
        Faction[id] = faction;
        UnitType[id] = 13;
        initCombatTypes(id, UnitType[id]);
        Squad[id] = -1;
        Selected[id] = 0;
        const isOrc = (faction === 0 && this.game.playerFaction === 'Orcs') || (faction === 1 && this.game.playerFaction !== 'Orcs');
        Combat.hp[id] = isOrc ? 150 : 100;
        Combat.maxHp[id] = isOrc ? 150 : 100;
        Combat.damage[id] = isOrc ? 75 : 50;
        Combat.attackRange[id] = isOrc ? 200 : 220;
        return id;
    }

    public spawnStormwing(faction: number, x: number, y: number): number {
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render |
            ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType |
            ComponentMask.Squad | ComponentMask.Selected
        );
        Transform.x[id] = x + (simulationRandom() - 0.5) * 50;
        Transform.y[id] = y + (simulationRandom() - 0.5) * 50;
        Transform.prevX[id] = Transform.x[id];
        Transform.prevY[id] = Transform.y[id];
        Velocity.x[id] = 0;
        Velocity.y[id] = 0;
        Render.radius[id] = 6;
        Faction[id] = faction;
        UnitType[id] = 24;
        initCombatTypes(id, UnitType[id]);
        Combat.hp[id] = 120;
        Combat.maxHp[id] = 120;
        Combat.damage[id] = 18;
        Combat.attackRange[id] = 20;
        Squad[id] = -1;
        return id;
    }

    public spawnBoneDragon(faction: number, x: number, y: number): number {
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render |
            ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType |
            ComponentMask.Squad | ComponentMask.Selected
        );
        Transform.x[id] = x + (simulationRandom() - 0.5) * 50;
        Transform.y[id] = y + (simulationRandom() - 0.5) * 50;
        Transform.prevX[id] = Transform.x[id];
        Transform.prevY[id] = Transform.y[id];
        Velocity.x[id] = 0;
        Velocity.y[id] = 0;
        Render.radius[id] = 8;
        Faction[id] = faction;
        UnitType[id] = 25;
        initCombatTypes(id, UnitType[id]);
        Combat.hp[id] = 250;
        Combat.maxHp[id] = 250;
        Combat.damage[id] = 30;
        Combat.attackRange[id] = 35;
        Squad[id] = -1;
        return id;
    }

    public spawnBatteringRam(faction: number, x: number, y: number): number {
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render |
            ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType |
            ComponentMask.Squad | ComponentMask.Selected
        );
        Transform.x[id] = x + (simulationRandom() - 0.5) * 50;
        Transform.y[id] = y + (simulationRandom() - 0.5) * 50;
        Transform.prevX[id] = Transform.x[id];
        Transform.prevY[id] = Transform.y[id];
        Velocity.x[id] = 0;
        Velocity.y[id] = 0;
        Render.radius[id] = 8;
        Faction[id] = faction;
        UnitType[id] = 26;
        initCombatTypes(id, UnitType[id]);
        Combat.hp[id] = 400;
        Combat.maxHp[id] = 400;
        Combat.damage[id] = 80;
        Combat.attackRange[id] = 30;
        Combat.attackCooldown[id] = 0;
        Squad[id] = -1;
        return id;
    }

    public spawnCarrionCart(faction: number, x: number, y: number): number {
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render |
            ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType |
            ComponentMask.Squad | ComponentMask.Selected
        );
        Transform.x[id] = x + (simulationRandom() - 0.5) * 50;
        Transform.y[id] = y + (simulationRandom() - 0.5) * 50;
        Transform.prevX[id] = Transform.x[id];
        Transform.prevY[id] = Transform.y[id];
        Velocity.x[id] = 0;
        Velocity.y[id] = 0;
        Render.radius[id] = 8;
        Faction[id] = faction;
        UnitType[id] = 27;
        initCombatTypes(id, UnitType[id]);
        Combat.hp[id] = 450;
        Combat.maxHp[id] = 450;
        Combat.damage[id] = 90;
        Combat.attackRange[id] = 30;
        Combat.attackCooldown[id] = 0;
        Squad[id] = -1;
        return id;
    }

    public spawnMage(faction: number, x: number, y: number): number {
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render |
            ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType |
            ComponentMask.Squad | ComponentMask.Selected
        );
        Transform.x[id] = x + (simulationRandom() - 0.5) * 50;
        Transform.y[id] = y + (simulationRandom() - 0.5) * 50;
        Transform.prevX[id] = Transform.x[id];
        Transform.prevY[id] = Transform.y[id];
        Velocity.x[id] = 0;
        Velocity.y[id] = 0;
        Render.radius[id] = 5;
        Faction[id] = faction;
        UnitType[id] = 28;
        initCombatTypes(id, UnitType[id]);
        Squad[id] = -1;
        Selected[id] = 0;
        Combat.hp[id] = 45;
        Combat.maxHp[id] = 45;
        Combat.damage[id] = 16;
        Combat.attackRange[id] = 140;
        return id;
    }

    public spawnRimecaller(faction: number, x: number, y: number): number {
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render |
            ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType |
            ComponentMask.Squad | ComponentMask.Selected
        );
        Transform.x[id] = x + (simulationRandom() - 0.5) * 50;
        Transform.y[id] = y + (simulationRandom() - 0.5) * 50;
        Transform.prevX[id] = Transform.x[id];
        Transform.prevY[id] = Transform.y[id];
        Velocity.x[id] = 0;
        Velocity.y[id] = 0;
        Render.radius[id] = 6;
        Faction[id] = faction;
        UnitType[id] = 37;
        initCombatTypes(id, UnitType[id]);
        Squad[id] = -1;
        Selected[id] = 0;
        Combat.hp[id] = 80;
        Combat.maxHp[id] = 80;
        Combat.damage[id] = 22;
        Combat.attackRange[id] = 150;
        return id;
    }

    public spawnMoonstalker(faction: number, x: number, y: number): number {
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render |
            ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType |
            ComponentMask.Squad | ComponentMask.Selected
        );
        Transform.x[id] = x + (simulationRandom() - 0.5) * 50;
        Transform.y[id] = y + (simulationRandom() - 0.5) * 50;
        Transform.prevX[id] = Transform.x[id];
        Transform.prevY[id] = Transform.y[id];
        Velocity.x[id] = 0;
        Velocity.y[id] = 0;
        Render.radius[id] = 5;
        Faction[id] = faction;
        UnitType[id] = 41;
        initCombatTypes(id, UnitType[id]);
        Squad[id] = -1;
        Selected[id] = 0;
        Combat.hp[id] = 75;
        Combat.maxHp[id] = 75;
        Combat.damage[id] = 14;
        Combat.attackRange[id] = 90;
        return id;
    }

    public spawnSylvanArcher(faction: number, x: number, y: number): number {
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render |
            ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType |
            ComponentMask.Squad | ComponentMask.Selected
        );
        Transform.x[id] = x + (simulationRandom() - 0.5) * 50;
        Transform.y[id] = y + (simulationRandom() - 0.5) * 50;
        Transform.prevX[id] = Transform.x[id];
        Transform.prevY[id] = Transform.y[id];
        Velocity.x[id] = 0;
        Velocity.y[id] = 0;
        Render.radius[id] = 4;
        Faction[id] = faction;
        UnitType[id] = 42;
        initCombatTypes(id, UnitType[id]);
        Squad[id] = -1;
        Selected[id] = 0;
        Combat.hp[id] = 30;
        Combat.maxHp[id] = 30;
        Combat.damage[id] = 9;
        Combat.attackRange[id] = 160;
        return id;
    }

    public spawnBriarkin(faction: number, x: number, y: number): number {
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render |
            ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType |
            ComponentMask.Squad | ComponentMask.Selected
        );
        Transform.x[id] = x + (simulationRandom() - 0.5) * 50;
        Transform.y[id] = y + (simulationRandom() - 0.5) * 50;
        Transform.prevX[id] = Transform.x[id];
        Transform.prevY[id] = Transform.y[id];
        Velocity.x[id] = 0;
        Velocity.y[id] = 0;
        Render.radius[id] = 4;
        Faction[id] = faction;
        UnitType[id] = 43;
        initCombatTypes(id, UnitType[id]);
        Squad[id] = -1;
        Selected[id] = 0;
        Combat.hp[id] = 40;
        Combat.maxHp[id] = 40;
        Combat.damage[id] = 11;
        Combat.attackRange[id] = 120;
        return id;
    }

    public spawnBoughBallista(faction: number, x: number, y: number): number {
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render |
            ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType |
            ComponentMask.Squad | ComponentMask.Selected
        );
        Transform.x[id] = x + (simulationRandom() - 0.5) * 50;
        Transform.y[id] = y + (simulationRandom() - 0.5) * 50;
        Transform.prevX[id] = Transform.x[id];
        Transform.prevY[id] = Transform.y[id];
        Velocity.x[id] = 0;
        Velocity.y[id] = 0;
        Render.radius[id] = 7;
        Faction[id] = faction;
        UnitType[id] = 44;
        initCombatTypes(id, UnitType[id]);
        Squad[id] = -1;
        Selected[id] = 0;
        Combat.hp[id] = 110;
        Combat.maxHp[id] = 110;
        Combat.damage[id] = 55;
        Combat.attackRange[id] = 210;
        return id;
    }

    public spawnMilitia(faction: number, x: number, y: number): number {
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render |
            ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType |
            ComponentMask.Squad | ComponentMask.Selected
        );
        Transform.x[id] = x + (simulationRandom() - 0.5) * 30;
        Transform.y[id] = y + (simulationRandom() - 0.5) * 30;
        Transform.prevX[id] = Transform.x[id];
        Transform.prevY[id] = Transform.y[id];
        Velocity.x[id] = 0;
        Velocity.y[id] = 0;
        Render.radius[id] = 4;
        Faction[id] = faction;
        UnitType[id] = 82;
        initCombatTypes(id, UnitType[id]);
        Squad[id] = -1;
        Selected[id] = 0;
        Combat.hp[id] = 35;
        Combat.maxHp[id] = 35;
        Combat.damage[id] = 6;
        Combat.attackRange[id] = 15;
        return id;
    }

    public spawnClockworkGearling(faction: number, x: number, y: number): number {
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render |
            ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType |
            ComponentMask.Squad | ComponentMask.Selected
        );
        Transform.x[id] = x;
        Transform.y[id] = y;
        Transform.prevX[id] = x;
        Transform.prevY[id] = y;
        Velocity.x[id] = 0;
        Velocity.y[id] = 0;
        Render.radius[id] = 4;
        Faction[id] = faction;
        UnitType[id] = 105;
        initCombatTypes(id, UnitType[id]);
        Squad[id] = -1;
        Selected[id] = 0;
        Combat.hp[id] = 50;
        Combat.maxHp[id] = 50;
        Combat.damage[id] = 12;
        Combat.attackRange[id] = 15;
        return id;
    }

    public spawnShadowInfiltrator(faction: number, x: number, y: number): number {
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render |
            ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected
        );
        Transform.x[id] = x; Transform.y[id] = y; Transform.prevX[id] = x; Transform.prevY[id] = y;
        Render.radius[id] = 13; Render.color[id] = 0x475569;
        Faction[id] = faction; UnitType[id] = 146; UnitLayer[id] = 0;
        initCombatTypes(id, UnitType[id]); Selected[id] = 0;
        Combat.hp[id] = 420; Combat.maxHp[id] = 420; Combat.damage[id] = 20; Combat.attackRange[id] = 24; Combat.attackCooldown[id] = 0;
        EspionageState.isDisguised[id] = 0;
        EspionageState.disguiseFaction[id] = faction === 0 ? 1 : 0;
        EspionageState.isUnmasked[id] = 0;
        EspionageState.goldSiphonCooldown[id] = 0;
        EspionageState.poisonWellCooldown[id] = 0;
        this.game.renderManager.spawnDamageText(x, y - 25, '🕵️ SHADOW INFILTRATOR DEPLOYED', false, 0x94a3b8);
        return id;
    }

    public spawnMasterSaboteur(faction: number, x: number, y: number): number {
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render |
            ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected
        );
        Transform.x[id] = x; Transform.y[id] = y; Transform.prevX[id] = x; Transform.prevY[id] = y;
        Render.radius[id] = 14; Render.color[id] = 0xd97706;
        Faction[id] = faction; UnitType[id] = 147; UnitLayer[id] = 0;
        initCombatTypes(id, UnitType[id]); Selected[id] = 0;
        Combat.hp[id] = 520; Combat.maxHp[id] = 520; Combat.damage[id] = 25; Combat.attackRange[id] = 28; Combat.attackCooldown[id] = 0;
        EspionageState.satchelCooldown[id] = 0;
        EspionageState.sabotageQueueCooldown[id] = 0;
        EspionageState.briberyCooldown[id] = 0;
        this.game.renderManager.spawnDamageText(x, y - 25, '💣 MASTER SABOTEUR CONTRACTED', false, 0xf59e0b);
        return id;
    }

    public spawnCorpse(x: number, y: number): number {
        const id = this.game.ecs.createEntity(ComponentMask.Transform | ComponentMask.Render | ComponentMask.UnitType);
        Transform.x[id] = x;
        Transform.y[id] = y;
        Render.radius[id] = 4;
        UnitType[id] = 38; // Corpse
        BuffTimer[id] = 15.0; // Decay timer
        BuffType[id] = 99; // Flag for expiration
        return id;
    }

    public spawnSkeleton(faction: number, x: number, y: number): number {
        const id = this.game.ecs.createEntity(ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Squad | ComponentMask.Selected);
        Transform.x[id] = x + (simulationRandom() - 0.5) * 50;
        Transform.y[id] = y + (simulationRandom() - 0.5) * 50;
        Transform.prevX[id] = Transform.x[id];
        Transform.prevY[id] = Transform.y[id];
        Velocity.x[id] = 0;
        Velocity.y[id] = 0;
        Render.radius[id] = 4;
        Faction[id] = faction;
        UnitType[id] = 16;
        initCombatTypes(id, UnitType[id]);
        Squad[id] = -1;
        Selected[id] = 0;
        Combat.hp[id] = 30;
        Combat.maxHp[id] = 30;
        Combat.damage[id] = 4;
        Combat.attackRange[id] = 20;
        return id;
    }

    public spawnSkeletonArcher(faction: number, x: number, y: number): number {
        const id = this.game.ecs.createEntity(ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Squad | ComponentMask.Selected);
        Transform.x[id] = x + (simulationRandom() - 0.5) * 50;
        Transform.y[id] = y + (simulationRandom() - 0.5) * 50;
        Transform.prevX[id] = Transform.x[id];
        Transform.prevY[id] = Transform.y[id];
        Velocity.x[id] = 0;
        Velocity.y[id] = 0;
        Render.radius[id] = 4;
        Faction[id] = faction;
        UnitType[id] = 17;
        initCombatTypes(id, UnitType[id]);
        Squad[id] = -1;
        Selected[id] = 0;
        Combat.hp[id] = 20;
        Combat.maxHp[id] = 20;
        Combat.damage[id] = 5;
        Combat.attackRange[id] = 150;
        return id;
    }

    public spawnZombie(faction: number, x: number, y: number): number {
        const id = this.game.ecs.createEntity(ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Squad | ComponentMask.Selected);
        Transform.x[id] = x + (simulationRandom() - 0.5) * 50;
        Transform.y[id] = y + (simulationRandom() - 0.5) * 50;
        Transform.prevX[id] = Transform.x[id];
        Transform.prevY[id] = Transform.y[id];
        Velocity.x[id] = 0;
        Velocity.y[id] = 0;
        Render.radius[id] = 6;
        Faction[id] = faction;
        UnitType[id] = 18;
        initCombatTypes(id, UnitType[id]);
        Squad[id] = -1;
        Selected[id] = 0;
        Combat.hp[id] = 50;
        Combat.maxHp[id] = 50;
        Combat.damage[id] = 6;
        Combat.attackRange[id] = 15;
        return id;
    }

    public spawnGiantZombie(faction: number, x: number, y: number): number {
        const id = this.game.ecs.createEntity(ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Squad | ComponentMask.Selected);
        Transform.x[id] = x + (simulationRandom() - 0.5) * 50;
        Transform.y[id] = y + (simulationRandom() - 0.5) * 50;
        Transform.prevX[id] = Transform.x[id];
        Transform.prevY[id] = Transform.y[id];
        Velocity.x[id] = 0;
        Velocity.y[id] = 0;
        Render.radius[id] = 10;
        Faction[id] = faction;
        UnitType[id] = 20;
        initCombatTypes(id, UnitType[id]);
        Squad[id] = -1;
        Selected[id] = 0;
        Combat.hp[id] = 200;
        Combat.maxHp[id] = 200;
        Combat.damage[id] = 18;
        Combat.attackRange[id] = 20;
        return id;
    }

    public spawnTotemWolf(faction: number, x: number, y: number): number {
        const id = this.game.ecs.createEntity(ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Squad | ComponentMask.Selected);
        Transform.x[id] = x + (simulationRandom() - 0.5) * 50;
        Transform.y[id] = y + (simulationRandom() - 0.5) * 50;
        Transform.prevX[id] = Transform.x[id];
        Transform.prevY[id] = Transform.y[id];
        Velocity.x[id] = 0;
        Velocity.y[id] = 0;
        Render.color[id] = 0x88ccff; // Ghostly blue
        Render.radius[id] = 5;
        Faction[id] = faction;
        UnitType[id] = 35; // Totem Wolf
        initCombatTypes(id, UnitType[id]);
        Squad[id] = -1;
        Selected[id] = 0;
        Combat.hp[id] = 100;
        Combat.maxHp[id] = 100;
        Combat.attackRange[id] = 15;
        Combat.damage[id] = 15;
        Combat.attackCooldown[id] = 0.8;
        BuffTimer[id] = 30;
        BuffType[id] = 99; // Using 99 as "summoned duration"
        return id;
    }

    public spawnHeavyMortarTeam(faction: number, x: number, y: number): number {
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected
        );
        if (id === -1) return -1;
        Transform.x[id] = x; Transform.y[id] = y; Transform.prevX[id] = x; Transform.prevY[id] = y;
        Render.radius[id] = 14; Render.color[id] = 0x64748b;
        Faction[id] = faction; UnitType[id] = 230;
        initCombatTypes(id, 230);
        Combat.hp[id] = 320; Combat.maxHp[id] = 320;
        Combat.damage[id] = 85; Combat.attackRange[id] = 320; Combat.attackCooldown[id] = 2.5;
        return id;
    }

    public spawnGatlingHMGTeam(faction: number, x: number, y: number): number {
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected
        );
        if (id === -1) return -1;
        Transform.x[id] = x; Transform.y[id] = y; Transform.prevX[id] = x; Transform.prevY[id] = y;
        Render.radius[id] = 14; Render.color[id] = 0xd97706;
        Faction[id] = faction; UnitType[id] = 231;
        initCombatTypes(id, 231);
        Combat.hp[id] = 350; Combat.maxHp[id] = 350;
        Combat.damage[id] = 18; Combat.attackRange[id] = 220; Combat.attackCooldown[id] = 0.15;
        return id;
    }

    public spawnAntiArmorCannonTeam(faction: number, x: number, y: number): number {
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected
        );
        if (id === -1) return -1;
        Transform.x[id] = x; Transform.y[id] = y; Transform.prevX[id] = x; Transform.prevY[id] = y;
        Render.radius[id] = 16; Render.color[id] = 0x475569;
        Faction[id] = faction; UnitType[id] = 232;
        initCombatTypes(id, 232);
        Combat.hp[id] = 400; Combat.maxHp[id] = 400;
        Combat.damage[id] = 140; Combat.attackRange[id] = 260; Combat.attackCooldown[id] = 2.0;
        return id;
    }
}
