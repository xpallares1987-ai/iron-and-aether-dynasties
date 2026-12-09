import type { Game } from '../Game';
import type { CombatManager } from '../managers/CombatManager';
import {
    ComponentMask, Transform, Render, Combat, Faction,
    UnitType, Selected, UnitLayer, RadarState, FortificationTrapState,
    GeneratorState
} from '../ecs/Components';

export class CastleLifeManager {
    private game: Game;
    private combatManager: CombatManager;

    constructor(game: Game, combatManager: CombatManager) {
        this.game = game;
        this.combatManager = combatManager;
    }

    public spawnRadarTower(faction: number, x: number, y: number): number {
        this.game.audio.playSpatial('build', x, y, -this.game.camera.x + window.innerWidth / 2, -this.game.camera.y + window.innerHeight / 2);
        const id = this.game.ecs.createEntity(ComponentMask.Transform | ComponentMask.Render | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected);
        Transform.x[id] = x; Transform.y[id] = y; Transform.prevX[id] = x; Transform.prevY[id] = y;
        Render.radius[id] = 22; Render.color[id] = 0x06b6d4;
        Faction[id] = faction; UnitType[id] = 240; UnitLayer[id] = 0;
        this.combatManager.initCombatTypes(id, UnitType[id]); Selected[id] = 0;
        Combat.hp[id] = 800; Combat.maxHp[id] = 800; Combat.damage[id] = 0; Combat.attackRange[id] = 0; Combat.attackCooldown[id] = 0;
        RadarState.radarRadius[id] = 650;
        RadarState.isJammer[id] = 0;
        RadarState.sweepAngle[id] = 0;
        this.game.renderManager.spawnDamageText(x, y - 30, '📡 RADAR SENSOR TOWER ONLINE', false, 0x06b6d4);
        return id;
    }

    public spawnMobileRadarJammer(faction: number, x: number, y: number): number {
        this.game.audio.playSpatial('build', x, y, -this.game.camera.x + window.innerWidth / 2, -this.game.camera.y + window.innerHeight / 2);
        const id = this.game.ecs.createEntity(ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected);
        Transform.x[id] = x; Transform.y[id] = y; Transform.prevX[id] = x; Transform.prevY[id] = y;
        Render.radius[id] = 15; Render.color[id] = 0x8b5cf6;
        Faction[id] = faction; UnitType[id] = 241; UnitLayer[id] = 0;
        this.combatManager.initCombatTypes(id, UnitType[id]); Selected[id] = 0;
        Combat.hp[id] = 500; Combat.maxHp[id] = 500; Combat.damage[id] = 0; Combat.attackRange[id] = 0; Combat.attackCooldown[id] = 0;
        RadarState.radarRadius[id] = 350;
        RadarState.isJammer[id] = 1;
        RadarState.sweepAngle[id] = 0;
        RadarState.satelliteSweepTimer[id] = 0;
        this.game.renderManager.spawnDamageText(x, y - 25, '📻 MOBILE RADAR JAMMER DEPLOYED', false, 0x8b5cf6);
        return id;
    }

    public spawnGranary(faction: number, x: number, y: number): number {
        this.game.audio.playSpatial('build', x, y, 0, 0);
        const id = this.game.ecs.createEntity(ComponentMask.Transform | ComponentMask.Render | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected);
        Transform.x[id] = x; Transform.y[id] = y; Transform.prevX[id] = x; Transform.prevY[id] = y;
        Render.radius[id] = 26; Render.color[id] = 0xd97706;
        Faction[id] = faction; UnitType[id] = 245; UnitLayer[id] = 0;
        this.combatManager.initCombatTypes(id, UnitType[id]); Selected[id] = 0;
        Combat.hp[id] = 1200; Combat.maxHp[id] = 1200;
        this.game.renderManager.spawnDamageText(x, y - 25, '🍞 GRANARY CONSTRUCTED', false, 0xd97706);
        return id;
    }

    public spawnBakery(faction: number, x: number, y: number): number {
        this.game.audio.playSpatial('build', x, y, 0, 0);
        const id = this.game.ecs.createEntity(ComponentMask.Transform | ComponentMask.Render | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected);
        Transform.x[id] = x; Transform.y[id] = y; Transform.prevX[id] = x; Transform.prevY[id] = y;
        Render.radius[id] = 20; Render.color[id] = 0xf59e0b;
        Faction[id] = faction; UnitType[id] = 247; UnitLayer[id] = 0;
        this.combatManager.initCombatTypes(id, UnitType[id]); Selected[id] = 0;
        Combat.hp[id] = 800; Combat.maxHp[id] = 800;
        this.game.renderManager.spawnDamageText(x, y - 25, '🥐 BAKERY ESTABLISHED', false, 0xf59e0b);
        return id;
    }

    public spawnAppleOrchard(faction: number, x: number, y: number): number {
        this.game.audio.playSpatial('build', x, y, 0, 0);
        const id = this.game.ecs.createEntity(ComponentMask.Transform | ComponentMask.Render | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected);
        Transform.x[id] = x; Transform.y[id] = y; Transform.prevX[id] = x; Transform.prevY[id] = y;
        Render.radius[id] = 22; Render.color[id] = 0x22c55e;
        Faction[id] = faction; UnitType[id] = 248; UnitLayer[id] = 0;
        this.combatManager.initCombatTypes(id, UnitType[id]); Selected[id] = 0;
        Combat.hp[id] = 600; Combat.maxHp[id] = 600;
        this.game.renderManager.spawnDamageText(x, y - 25, '🍎 APPLE ORCHARD PLANTED', false, 0x22c55e);
        return id;
    }

    public spawnBrewery(faction: number, x: number, y: number): number {
        this.game.audio.playSpatial('build', x, y, 0, 0);
        const id = this.game.ecs.createEntity(ComponentMask.Transform | ComponentMask.Render | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected);
        Transform.x[id] = x; Transform.y[id] = y; Transform.prevX[id] = x; Transform.prevY[id] = y;
        Render.radius[id] = 22; Render.color[id] = 0xca8a04;
        Faction[id] = faction; UnitType[id] = 250; UnitLayer[id] = 0;
        this.combatManager.initCombatTypes(id, UnitType[id]); Selected[id] = 0;
        Combat.hp[id] = 900; Combat.maxHp[id] = 900;
        this.game.renderManager.spawnDamageText(x, y - 25, '🍺 CASTLE BREWERY OPENED', false, 0xca8a04);
        return id;
    }

    public spawnPitchRig(faction: number, x: number, y: number): number {
        this.game.audio.playSpatial('build', x, y, 0, 0);
        const id = this.game.ecs.createEntity(ComponentMask.Transform | ComponentMask.Render | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected);
        Transform.x[id] = x; Transform.y[id] = y; Transform.prevX[id] = x; Transform.prevY[id] = y;
        Render.radius[id] = 20; Render.color[id] = 0x1e293b;
        Faction[id] = faction; UnitType[id] = 251; UnitLayer[id] = 0;
        this.combatManager.initCombatTypes(id, UnitType[id]); Selected[id] = 0;
        Combat.hp[id] = 700; Combat.maxHp[id] = 700;
        this.game.renderManager.spawnDamageText(x, y - 25, '🛢️ PITCH EXTRACTION RIG ONLINE', false, 0x94a3b8);
        return id;
    }

    public spawnBoilingOilPot(faction: number, x: number, y: number): number {
        this.game.audio.playSpatial('build', x, y, 0, 0);
        const id = this.game.ecs.createEntity(ComponentMask.Transform | ComponentMask.Render | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected);
        Transform.x[id] = x; Transform.y[id] = y; Transform.prevX[id] = x; Transform.prevY[id] = y;
        Render.radius[id] = 16; Render.color[id] = 0x7c2d12;
        Faction[id] = faction; UnitType[id] = 252; UnitLayer[id] = 0;
        this.combatManager.initCombatTypes(id, UnitType[id]); Selected[id] = 0;
        Combat.hp[id] = 600; Combat.maxHp[id] = 600;
        FortificationTrapState.boilingOilCd[id] = 0;
        this.game.renderManager.spawnDamageText(x, y - 25, '🫕 BOILING OIL CAULDRON MOUNTED', false, 0xf97316);
        return id;
    }

    public spawnDrawbridge(faction: number, x: number, y: number): number {
        this.game.audio.playSpatial('build', x, y, 0, 0);
        const id = this.game.ecs.createEntity(ComponentMask.Transform | ComponentMask.Render | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected);
        Transform.x[id] = x; Transform.y[id] = y; Transform.prevX[id] = x; Transform.prevY[id] = y;
        Render.radius[id] = 18; Render.color[id] = 0x78350f;
        Faction[id] = faction; UnitType[id] = 253; UnitLayer[id] = 0;
        this.combatManager.initCombatTypes(id, UnitType[id]); Selected[id] = 0;
        Combat.hp[id] = 1600; Combat.maxHp[id] = 1600;
        FortificationTrapState.isDrawbridge[id] = 1;
        FortificationTrapState.isDrawbridgeRaised[id] = 0; // Default Lowered (Open)
        this.game.renderManager.spawnDamageText(x, y - 25, '🌉 DRAWBRIDGE INSTALLED', false, 0xd97706);
        return id;
    }

    public spawnPitchTrap(faction: number, x: number, y: number): number {
        this.game.audio.playSpatial('build', x, y, 0, 0);
        const id = this.game.ecs.createEntity(ComponentMask.Transform | ComponentMask.Render | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected);
        Transform.x[id] = x; Transform.y[id] = y; Transform.prevX[id] = x; Transform.prevY[id] = y;
        Render.radius[id] = 14; Render.color[id] = 0x0f172a;
        Faction[id] = faction; UnitType[id] = 254; UnitLayer[id] = 0;
        this.combatManager.initCombatTypes(id, UnitType[id]); Selected[id] = 0;
        Combat.hp[id] = 100; Combat.maxHp[id] = 100;
        FortificationTrapState.isPitchTrap[id] = 1;
        this.game.renderManager.spawnDamageText(x, y - 25, '🛢️ PITCH TAR TRAP CONCEALED', false, 0xf97316);
        return id;
    }

    public spawnMoatSection(faction: number, x: number, y: number): number {
        this.game.audio.playSpatial('build', x, y, 0, 0);
        const id = this.game.ecs.createEntity(ComponentMask.Transform | ComponentMask.Render | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType);
        Transform.x[id] = x; Transform.y[id] = y; Transform.prevX[id] = x; Transform.prevY[id] = y;
        Render.radius[id] = 10; Render.color[id] = 0x0284c7;
        Faction[id] = faction; UnitType[id] = 255; UnitLayer[id] = 0;
        this.combatManager.initCombatTypes(id, UnitType[id]); Selected[id] = 0;
        Combat.hp[id] = 9999; Combat.maxHp[id] = 9999;
        FortificationTrapState.isMoat[id] = 1;

        const col = Math.floor(x / 20);
        const row = Math.floor(y / 20);
        this.game.pathfindingManager.toggleObstacle(col, row, true);
        return id;
    }

    public spawnTier1Generator(faction: number, x: number, y: number): number {
        this.game.audio.playSpatial('build', x, y, 0, 0);
        const id = this.game.ecs.createEntity(ComponentMask.Transform | ComponentMask.Render | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected);
        Transform.x[id] = x; Transform.y[id] = y; Transform.prevX[id] = x; Transform.prevY[id] = y;
        Render.radius[id] = 22; Render.color[id] = 0x0284c7;
        Faction[id] = faction; UnitType[id] = 260; UnitLayer[id] = 0;
        this.combatManager.initCombatTypes(id, UnitType[id]); Selected[id] = 0;
        Combat.hp[id] = 750; Combat.maxHp[id] = 750;
        GeneratorState.generatorTier[id] = 1;
        GeneratorState.powerOutput[id] = 35;
        GeneratorState.disabledTimer[id] = 0;
        this.game.renderManager.spawnDamageText(x, y - 25, '⚡ STEAM TURBINE (+35 MW)', false, 0x38bdf8);
        return id;
    }

    public spawnTier2Generator(faction: number, x: number, y: number): number {
        this.game.audio.playSpatial('build', x, y, 0, 0);
        const id = this.game.ecs.createEntity(ComponentMask.Transform | ComponentMask.Render | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected);
        Transform.x[id] = x; Transform.y[id] = y; Transform.prevX[id] = x; Transform.prevY[id] = y;
        Render.radius[id] = 26; Render.color[id] = 0x8b5cf6;
        Faction[id] = faction; UnitType[id] = 261; UnitLayer[id] = 0;
        this.combatManager.initCombatTypes(id, UnitType[id]); Selected[id] = 0;
        Combat.hp[id] = 1400; Combat.maxHp[id] = 1400;
        GeneratorState.generatorTier[id] = 2;
        GeneratorState.powerOutput[id] = 85;
        GeneratorState.disabledTimer[id] = 0;
        this.game.renderManager.spawnDamageText(x, y - 25, '⚡ ARCANE DYNAMO (+85 MW)', false, 0xa855f7);
        return id;
    }

    public spawnTier3Generator(faction: number, x: number, y: number): number {
        this.game.audio.playSpatial('build', x, y, 0, 0);
        const id = this.game.ecs.createEntity(ComponentMask.Transform | ComponentMask.Render | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected);
        Transform.x[id] = x; Transform.y[id] = y; Transform.prevX[id] = x; Transform.prevY[id] = y;
        Render.radius[id] = 32; Render.color[id] = 0xec4899;
        Faction[id] = faction; UnitType[id] = 262; UnitLayer[id] = 0;
        this.combatManager.initCombatTypes(id, UnitType[id]); Selected[id] = 0;
        Combat.hp[id] = 2200; Combat.maxHp[id] = 2200;
        GeneratorState.generatorTier[id] = 3;
        GeneratorState.powerOutput[id] = 220;
        GeneratorState.disabledTimer[id] = 0;
        this.game.renderManager.spawnDamageText(x, y - 25, '☢️ AETHERIUM FUSION CORE (+220 MW)', false, 0xec4899);
        return id;
    }

    public spawnBatteryBank(faction: number, x: number, y: number): number {
        this.game.audio.playSpatial('build', x, y, 0, 0);
        const id = this.game.ecs.createEntity(ComponentMask.Transform | ComponentMask.Render | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected);
        Transform.x[id] = x; Transform.y[id] = y; Transform.prevX[id] = x; Transform.prevY[id] = y;
        Render.radius[id] = 20; Render.color[id] = 0x22c55e;
        Faction[id] = faction; UnitType[id] = 263; UnitLayer[id] = 0;
        this.combatManager.initCombatTypes(id, UnitType[id]); Selected[id] = 0;
        Combat.hp[id] = 900; Combat.maxHp[id] = 900;
        GeneratorState.generatorTier[id] = 4;
        GeneratorState.powerOutput[id] = 0;
        GeneratorState.disabledTimer[id] = 0;
        this.game.renderManager.spawnDamageText(x, y - 25, '🔋 CAPACITOR BATTERY BANK (+60 MW Buffer)', false, 0x22c55e);
        return id;
    }
}
