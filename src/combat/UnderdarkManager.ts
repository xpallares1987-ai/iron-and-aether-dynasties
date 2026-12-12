import { simulationRandom } from '../core/DeterministicRandom';
import type { Game } from '../Game';
import type { CombatManager } from '../managers/CombatManager';
import {
    Masks, ComponentMask, Transform, Render, Combat, Faction,
    UnitType, Selected, HitFlashTimer, StatusEffects, CreepState,
    UnderdarkPortalState, SiegeTowerState, DestructibleTerrainState,
    GarrisonedIn, BuffType, BuffTimer, UnitLayer
} from '../ecs/Components';

export class UnderdarkManager {
    private game: Game;
    private combatManager: CombatManager;

    constructor(game: Game, combatManager: CombatManager) {
        this.game = game;
        this.combatManager = combatManager;
    }

    public spawnCaveEntrance(x: number, y: number, targetX: number, targetY: number, targetLayer: number, isUnderdarkSelf: boolean = false): number {
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Render | ComponentMask.Combat |
            ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected
        );
        Transform.x[id] = x;
        Transform.y[id] = y;
        Transform.prevX[id] = x;
        Transform.prevY[id] = y;
        Render.radius[id] = 26;
        Render.color[id] = 0x8b5cf6; // Deep violet void portal
        Faction[id] = 2; // Neutral
        UnitType[id] = 118; // Cave Entrance / Portal
        UnitLayer[id] = isUnderdarkSelf ? 1 : 0;
        this.combatManager.initCombatTypes(id, UnitType[id]);
        Selected[id] = 0;
        Combat.hp[id] = 3000;
        Combat.maxHp[id] = 3000;
        Combat.damage[id] = 0;
        Combat.attackRange[id] = 0;

        UnderdarkPortalState.targetX[id] = targetX;
        UnderdarkPortalState.targetY[id] = targetY;
        UnderdarkPortalState.targetLayer[id] = targetLayer;
        UnderdarkPortalState.transitCooldown[id] = 0;

        return id;
    }

    public spawnTunnelShaft(faction: number, x: number, y: number, targetX: number, targetY: number, targetLayer: number, isUnderdarkSelf: boolean = false): number {
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Render | ComponentMask.Combat |
            ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected
        );
        Transform.x[id] = x;
        Transform.y[id] = y;
        Transform.prevX[id] = x;
        Transform.prevY[id] = y;
        Render.radius[id] = 22;
        Render.color[id] = 0xd97706; // Gearling brass driller
        Faction[id] = faction;
        UnitType[id] = 119; // Tunnel Shaft
        UnitLayer[id] = isUnderdarkSelf ? 1 : 0;
        this.combatManager.initCombatTypes(id, UnitType[id]);
        Selected[id] = 0;
        Combat.hp[id] = 1500;
        Combat.maxHp[id] = 1500;
        Combat.damage[id] = 0;
        Combat.attackRange[id] = 0;

        UnderdarkPortalState.targetX[id] = targetX;
        UnderdarkPortalState.targetY[id] = targetY;
        UnderdarkPortalState.targetLayer[id] = targetLayer;
        UnderdarkPortalState.transitCooldown[id] = 0;

        this.game.renderManager.spawnDamageText(x, y - 30, '⛏️ Tunnel Shaft Constructed', false, 0xd97706);
        this.game.audio.playSpatial('build', x, y, 0, 0);
        return id;
    }

    public spawnGlowCrystalNode(x: number, y: number): number {
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Render | ComponentMask.Combat |
            ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected
        );
        Transform.x[id] = x;
        Transform.y[id] = y;
        Transform.prevX[id] = x;
        Transform.prevY[id] = y;
        Render.radius[id] = 20;
        Render.color[id] = 0x22d3ee; // Brilliant cyan glow crystal
        Faction[id] = 2; // Neutral
        UnitType[id] = 120; // Glow-Crystal Mineral Node
        UnitLayer[id] = 1; // Underdark Layer
        this.combatManager.initCombatTypes(id, UnitType[id]);
        Selected[id] = 0;
        Combat.hp[id] = 2500; // Acts as harvestable supply
        Combat.maxHp[id] = 2500;
        Combat.damage[id] = 0;
        Combat.attackRange[id] = 0;

        return id;
    }

    public spawnCaveCrawler(faction: number, x: number, y: number): number {
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Render | ComponentMask.Combat |
            ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected
        );
        Transform.x[id] = x;
        Transform.y[id] = y;
        Transform.prevX[id] = x;
        Transform.prevY[id] = y;
        Render.radius[id] = 10;
        Render.color[id] = 0xa855f7; // Purple chitin
        Faction[id] = faction;
        UnitType[id] = 121; // Cave Crawler
        UnitLayer[id] = 1; // Underdark
        this.combatManager.initCombatTypes(id, UnitType[id]);
        Selected[id] = 0;
        Combat.hp[id] = 380;
        Combat.maxHp[id] = 380;
        Combat.damage[id] = 18;
        Combat.attackRange[id] = 24;
        Combat.attackCooldown[id] = 0;
        CreepState.spawnX[id] = x;
        CreepState.spawnY[id] = y;
        CreepState.leashDist[id] = 250;
        CreepState.campTier[id] = 1;
        return id;
    }

    public spawnShadowBeholder(faction: number, x: number, y: number): number {
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Render | ComponentMask.Combat |
            ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected
        );
        Transform.x[id] = x;
        Transform.y[id] = y;
        Transform.prevX[id] = x;
        Transform.prevY[id] = y;
        Render.radius[id] = 14;
        Render.color[id] = 0x6366f1; // Shadow void orb
        Faction[id] = faction;
        UnitType[id] = 122; // Shadow Beholder
        UnitLayer[id] = 1; // Underdark
        this.combatManager.initCombatTypes(id, UnitType[id]);
        Selected[id] = 0;
        Combat.hp[id] = 560;
        Combat.maxHp[id] = 560;
        Combat.damage[id] = 28;
        Combat.attackRange[id] = 160;
        Combat.attackCooldown[id] = 0;
        CreepState.spawnX[id] = x;
        CreepState.spawnY[id] = y;
        CreepState.leashDist[id] = 250;
        CreepState.campTier[id] = 2;
        return id;
    }

    public spawnMagmaWurm(faction: number, x: number, y: number): number {
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Render | ComponentMask.Combat |
            ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected
        );
        Transform.x[id] = x;
        Transform.y[id] = y;
        Transform.prevX[id] = x;
        Transform.prevY[id] = y;
        Render.radius[id] = 32;
        Render.color[id] = 0xef4444; // Fiery volcanic red
        Faction[id] = faction;
        UnitType[id] = 123; // Magma Wurm Underdark Boss
        UnitLayer[id] = 1; // Underdark
        this.combatManager.initCombatTypes(id, UnitType[id]);
        Selected[id] = 0;
        Combat.hp[id] = 2400;
        Combat.maxHp[id] = 2400;
        Combat.damage[id] = 55;
        Combat.attackRange[id] = 90;
        Combat.attackCooldown[id] = 0;
        CreepState.spawnX[id] = x;
        CreepState.spawnY[id] = y;
        CreepState.leashDist[id] = 350;
        CreepState.campTier[id] = 3;
        return id;
    }

    public usePortal(unitId: number, portalId: number): boolean {
        if (Masks[unitId] === 0 || Masks[portalId] === 0) return false;
        const tx = UnderdarkPortalState.targetX[portalId];
        const ty = UnderdarkPortalState.targetY[portalId];
        const tLayer = UnderdarkPortalState.targetLayer[portalId];

        Transform.prevX[unitId] = tx;
        Transform.prevY[unitId] = ty;
        Transform.x[unitId] = tx;
        Transform.y[unitId] = ty;
        UnitLayer[unitId] = tLayer;

        const pColor = tLayer === 1 ? 0xa855f7 : 0x38bdf8;
        this.game.effectManager.addBeam(tx, ty - 200, tx, ty, pColor, 0xffffff, 0.8, 25);
        this.game.effectManager.addShockwave(tx, ty, 60, pColor, 0.4, 4, 0.2);
        this.game.audio.playSpatial('heal', tx, ty, 0, 0);
        return true;
    }

    public spawnSiegeTower(faction: number, x: number, y: number): number {
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render |
            ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected
        );
        Transform.x[id] = x;
        Transform.y[id] = y;
        Transform.prevX[id] = x;
        Transform.prevY[id] = y;
        Render.radius[id] = 22;
        Render.color[id] = 0x78716c; // Heavy iron/stone gray
        Faction[id] = faction;
        UnitType[id] = 128; // Siege Tower
        UnitLayer[id] = this.game.currentViewLayer || 0;
        this.combatManager.initCombatTypes(id, UnitType[id]);
        Selected[id] = 0;
        Combat.hp[id] = 1200;
        Combat.maxHp[id] = 1200;
        Combat.damage[id] = 0;
        Combat.attackRange[id] = 0;
        Combat.attackCooldown[id] = 0;
        SiegeTowerState.isDocked[id] = 0;
        SiegeTowerState.dockedWallId[id] = -1;
        SiegeTowerState.passengers[id] = [];
        return id;
    }

    public dockSiegeTower(towerId: number, wallId: number): void {
        if (Masks[towerId] === 0 || Masks[wallId] === 0) return;
        SiegeTowerState.isDocked[towerId] = 1;
        SiegeTowerState.dockedWallId[towerId] = wallId;
        const wx = Transform.x[wallId];
        const wy = Transform.y[wallId];

        // Eject passengers onto wall rampart with elevation buff
        const passengers = SiegeTowerState.passengers[towerId];
        for (const p of passengers) {
            if (Masks[p] !== 0) {
                Transform.x[p] = wx + (simulationRandom() - 0.5) * 15;
                Transform.y[p] = wy + (simulationRandom() - 0.5) * 15;
                GarrisonedIn[p] = -1;
                BuffType[p] = 1; // Elevation / Fortified Cover (+50% range & armor)
                BuffTimer[p] = 60.0;
                this.game.renderManager.spawnDamageText(Transform.x[p], Transform.y[p] - 15, '🏰 STORMED RAMPARTS (+50% Rng & Cov)', false, 0x38bdf8);
            }
        }
        SiegeTowerState.passengers[towerId] = [];

        this.game.effectManager.addShockwave(wx, wy, 50, 0x78716c, 0.4, 4, 0.2);
        this.game.cameraShake = 8;
        this.game.audio.playSpatial('build', wx, wy, 0, 0);
        this.game.renderManager.spawnDamageText(wx, wy - 30, '🪜 ASSAULT RAMP DOCKED ONTO WALL!', false, 0xfbbf24);
    }

    public undockSiegeTower(towerId: number): void {
        if (Masks[towerId] === 0) return;
        SiegeTowerState.isDocked[towerId] = 0;
        SiegeTowerState.dockedWallId[towerId] = -1;
        this.game.renderManager.spawnDamageText(Transform.x[towerId], Transform.y[towerId] - 20, 'Ramp Retracted', false, 0x94a3b8);
    }

    public spawnRiverBridge(x: number, y: number): number {
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Render | ComponentMask.Combat |
            ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected
        );
        Transform.x[id] = x;
        Transform.y[id] = y;
        Transform.prevX[id] = x;
        Transform.prevY[id] = y;
        Render.radius[id] = 26;
        Render.color[id] = 0xb45309; // Amber wood/stone bridge
        Faction[id] = 2; // Neutral
        UnitType[id] = 129; // River Bridge
        UnitLayer[id] = 0;
        this.combatManager.initCombatTypes(id, UnitType[id]);
        Selected[id] = 0;
        Combat.hp[id] = 800;
        Combat.maxHp[id] = 800;
        Combat.damage[id] = 0;
        Combat.attackRange[id] = 0;
        DestructibleTerrainState.isCollapsed[id] = 0;
        DestructibleTerrainState.repairProgress[id] = 0;
        DestructibleTerrainState.originalX[id] = x;
        DestructibleTerrainState.originalY[id] = y;
        return id;
    }

    public collapseBridge(bridgeId: number): void {
        if (Masks[bridgeId] === 0) return;
        DestructibleTerrainState.isCollapsed[bridgeId] = 1;
        Combat.hp[bridgeId] = 0;
        const bx = Transform.x[bridgeId];
        const by = Transform.y[bridgeId];

        // Plunge crossing units into water
        const victims = this.game.grid.query(bx, by, 50);
        for (const v of victims) {
            if (v !== bridgeId && (Masks[v] & ComponentMask.Combat) !== 0 && Combat.hp[v] > 0) {
                StatusEffects.slowTimer[v] = 4.0;
                Combat.hp[v] -= 120;
                this.game.renderManager.spawnDamageText(Transform.x[v], Transform.y[v] - 15, '🌊 PLUNGED INTO WATER (-120 HP, Slowed)', false, 0x38bdf8);
            }
        }

        this.game.effectManager.addShockwave(bx, by, 80, 0x38bdf8, 0.6, 5, 0.3);
        this.game.cameraShake = 12;
        this.game.audio.playSpatial('hit', bx, by, 0, 0);
        this.game.renderManager.spawnDamageText(bx, by - 30, '💥 RIVER BRIDGE COLLAPSED!', false, 0xef4444);
    }

    public repairBridge(bridgeId: number): void {
        if (Masks[bridgeId] === 0) return;
        DestructibleTerrainState.isCollapsed[bridgeId] = 0;
        Combat.hp[bridgeId] = Combat.maxHp[bridgeId];
        DestructibleTerrainState.repairProgress[bridgeId] = 0;
        const bx = Transform.x[bridgeId];
        const by = Transform.y[bridgeId];
        this.game.effectManager.addShockwave(bx, by, 60, 0xb45309, 0.4, 4, 0.2);
        this.game.audio.playSpatial('build', bx, by, 0, 0);
        this.game.renderManager.spawnDamageText(bx, by - 30, '🔨 BRIDGE RESTORED!', false, 0x22c55e);
    }

    public spawnCliffCrag(x: number, y: number): number {
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Render | ComponentMask.Combat |
            ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected
        );
        Transform.x[id] = x;
        Transform.y[id] = y;
        Transform.prevX[id] = x;
        Transform.prevY[id] = y;
        Render.radius[id] = 24;
        Render.color[id] = 0x57534e; // Dark cliff basalt
        Faction[id] = 2; // Neutral
        UnitType[id] = 130; // Cliff Crag
        UnitLayer[id] = 0;
        this.combatManager.initCombatTypes(id, UnitType[id]);
        Selected[id] = 0;
        Combat.hp[id] = 600;
        Combat.maxHp[id] = 600;
        Combat.damage[id] = 0;
        Combat.attackRange[id] = 0;
        DestructibleTerrainState.isCollapsed[id] = 0;
        DestructibleTerrainState.originalX[id] = x;
        DestructibleTerrainState.originalY[id] = y;

        // Set obstacle
        const col = Math.floor(x / 20);
        const row = Math.floor(y / 20);
        this.game.pathfindingManager.toggleObstacle(col, row, true);
        return id;
    }

    public demolishCliff(cliffId: number): void {
        if (Masks[cliffId] === 0) return;
        DestructibleTerrainState.isCollapsed[cliffId] = 1;
        Combat.hp[cliffId] = 0;
        const cx = Transform.x[cliffId];
        const cy = Transform.y[cliffId];

        // 300 AoE Crushing Rockfall
        const victims = this.game.grid.query(cx, cy, 80);
        for (const v of victims) {
            if (v !== cliffId && (Masks[v] & ComponentMask.Combat) !== 0 && Combat.hp[v] > 0) {
                Combat.hp[v] -= 300;
                HitFlashTimer[v] = 0.2;
                StatusEffects.stunTimer[v] = 1.5;
                this.game.renderManager.spawnDamageText(Transform.x[v], Transform.y[v] - 15, '🪨 CRUSHING ROCKFALL (-300 HP, Stunned)', false, 0xef4444);
            }
        }

        // Clear obstacle from pathfinding
        const col = Math.floor(cx / 20);
        const row = Math.floor(cy / 20);
        this.game.pathfindingManager.toggleObstacle(col, row, false);

        this.game.effectManager.addShockwave(cx, cy, 100, 0x78716c, 0.6, 5, 0.3);
        this.game.cameraShake = 15;
        this.game.audio.playSpatial('hit', cx, cy, 0, 0);
        this.game.renderManager.spawnDamageText(cx, cy - 30, '💥 CLIFF SHATTERED! CHOKE OPENED', false, 0xfbbf24);
        this.game.destroyEntity(cliffId);
    }

    public igniteTree(x: number, y: number): void {
        const existing = this.game.mapManager.burningTrees.find(b => Math.hypot(b.x - x, b.y - y) < 20);
        if (existing) return;

        this.game.mapManager.burningTrees.push({ x, y, burnTimer: 6.0, spreadTimer: 2.0 });
        this.game.renderManager.spawnDamageText(x, y - 20, '🔥 WILDFIRE IGNITED!', false, 0xf97316);
    }

    public extinguishWildfires(): void {
        if (this.game.mapManager.burningTrees.length === 0) return;
        this.game.mapManager.burningTrees = [];
        this.game.renderManager.spawnDamageText((-this.game.camera.x + window.innerWidth / 2) / this.game.camera.scale, (-this.game.camera.y + window.innerHeight / 2) / this.game.camera.scale - 80, '🌧️ WILDFIRES EXTINGUISHED BY WEATHER', false, 0x38bdf8);
    }
}
