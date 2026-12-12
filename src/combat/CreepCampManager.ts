import { simulationRandom } from '../core/DeterministicRandom';
import type { Game } from '../Game';
import type { CombatManager } from '../managers/CombatManager';
import {
    ComponentMask, Transform, Velocity, Render, Combat, Faction,
    UnitType, Selected, Squad, CreepState
} from '../ecs/Components';

export class CreepCampManager {
    private game: Game;
    private combatManager: CombatManager;

    constructor(game: Game, combatManager: CombatManager) {
        this.game = game;
        this.combatManager = combatManager;
    }

    public spawnDefaultNeutralCampsAndLandmarks() {
        const px = this.game.mapManager.playerBase.x;
        const py = this.game.mapManager.playerBase.y;
        const ex = this.game.mapManager.enemyBase.x;
        const ey = this.game.mapManager.enemyBase.y;
        const midX = (this.game.cols * 10);
        const midY = (this.game.rows * 10);

        // 1. Green Camps (Easy early game creeping near bases)
        this.spawnCreepCamp('green', px + 360, py + 120);
        this.spawnCreepCamp('green', px + 120, py + 360);
        if (ex > 0 && ey > 0) {
            this.spawnCreepCamp('green', ex - 360, ey - 120);
            this.spawnCreepCamp('green', ex - 120, ey - 360);
        }

        // 2. Orange Camps (Medium camps guarding natural expansions & middle lanes)
        this.spawnCreepCamp('orange', midX - 300, midY + 150);
        this.spawnCreepCamp('orange', midX + 300, midY - 150);

        // 3. Red Camps (Hard camps guarding corner expanses)
        this.spawnCreepCamp('red', midX - 450, midY - 350);
        this.spawnCreepCamp('red', midX + 450, midY + 350);

        // 4. Landmarks
        this.spawnFountainOfHealth(midX - 180, midY);
        this.spawnFountainOfMana(midX + 180, midY);
        this.spawnGoblinMerchant(midX, midY + 180);

        // 5. World Boss Raids
        this.spawnCreepCamp('boss_titan', midX, 450);
        this.spawnCreepCamp('boss_dragon', midX, (this.game.rows * 20) - 450);
        
        const scId = this.game.currentScenario?.id;
        if (scId === 'highseas_ch1' || scId === 'highseas_ch4') {
            this.spawnCreepCamp('boss_kraken', midX, midY);
        }

        // 6. Ancient Obelisks (Solar, Lunar, Storm, Aegis)
        this.combatManager.runeforgeManager.spawnAncientObelisk(1, midX - 600, midY - 200); // Solar Obelisk
        this.combatManager.runeforgeManager.spawnAncientObelisk(2, midX + 600, midY + 200); // Lunar Obelisk
        this.combatManager.runeforgeManager.spawnAncientObelisk(3, midX - 600, midY + 200); // Storm Obelisk
        this.combatManager.runeforgeManager.spawnAncientObelisk(4, midX + 600, midY - 200); // Aegis Obelisk
    }

    public spawnGnollWarden(faction: number, x: number, y: number, tier: number = 0): number {
        const id = this.game.ecs.createEntity(ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Squad | ComponentMask.Selected);
        Transform.x[id] = x + (simulationRandom() - 0.5) * 30;
        Transform.y[id] = y + (simulationRandom() - 0.5) * 30;
        Transform.prevX[id] = Transform.x[id];
        Transform.prevY[id] = Transform.y[id];
        Velocity.x[id] = 0; Velocity.y[id] = 0;
        Render.radius[id] = 7;
        Render.color[id] = 0xa16207; // Gnoll Brown
        Faction[id] = faction;
        UnitType[id] = 83; // Gnoll Warden
        this.combatManager.initCombatTypes(id, UnitType[id]);
        Squad[id] = -1; Selected[id] = 0;
        Combat.hp[id] = 220; Combat.maxHp[id] = 220; Combat.damage[id] = 14; Combat.attackRange[id] = 20; Combat.attackCooldown[id] = 0;
        CreepState.spawnX[id] = x; CreepState.spawnY[id] = y; CreepState.leashDist[id] = 350; CreepState.campTier[id] = tier; CreepState.isSleeping[id] = 0;
        return id;
    }

    public spawnForestKobold(faction: number, x: number, y: number, tier: number = 0): number {
        const id = this.game.ecs.createEntity(ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Squad | ComponentMask.Selected);
        Transform.x[id] = x + (simulationRandom() - 0.5) * 30;
        Transform.y[id] = y + (simulationRandom() - 0.5) * 30;
        Transform.prevX[id] = Transform.x[id];
        Transform.prevY[id] = Transform.y[id];
        Velocity.x[id] = 0; Velocity.y[id] = 0;
        Render.radius[id] = 6;
        Render.color[id] = 0xd97706; // Kobold Orange
        Faction[id] = faction;
        UnitType[id] = 84; // Forest Kobold (Ranged)
        this.combatManager.initCombatTypes(id, UnitType[id]);
        Squad[id] = -1; Selected[id] = 0;
        Combat.hp[id] = 160; Combat.maxHp[id] = 160; Combat.damage[id] = 12; Combat.attackRange[id] = 140; Combat.attackCooldown[id] = 0;
        CreepState.spawnX[id] = x; CreepState.spawnY[id] = y; CreepState.leashDist[id] = 350; CreepState.campTier[id] = tier; CreepState.isSleeping[id] = 0;
        return id;
    }

    public spawnWildBoar(faction: number, x: number, y: number, tier: number = 0): number {
        const id = this.game.ecs.createEntity(ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Squad | ComponentMask.Selected);
        Transform.x[id] = x + (simulationRandom() - 0.5) * 30;
        Transform.y[id] = y + (simulationRandom() - 0.5) * 30;
        Transform.prevX[id] = Transform.x[id];
        Transform.prevY[id] = Transform.y[id];
        Velocity.x[id] = 0; Velocity.y[id] = 0;
        Render.radius[id] = 7;
        Render.color[id] = 0x78350f; // Boar Dark Umber
        Faction[id] = faction;
        UnitType[id] = 85; // Wild Boar
        this.combatManager.initCombatTypes(id, UnitType[id]);
        Squad[id] = -1; Selected[id] = 0;
        Combat.hp[id] = 200; Combat.maxHp[id] = 200; Combat.damage[id] = 15; Combat.attackRange[id] = 20; Combat.attackCooldown[id] = 0;
        CreepState.spawnX[id] = x; CreepState.spawnY[id] = y; CreepState.leashDist[id] = 350; CreepState.campTier[id] = tier; CreepState.isSleeping[id] = 0;
        return id;
    }

    public spawnOgreMageCreep(faction: number, x: number, y: number, tier: number = 1): number {
        const id = this.game.ecs.createEntity(ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Squad | ComponentMask.Selected);
        Transform.x[id] = x + (simulationRandom() - 0.5) * 30;
        Transform.y[id] = y + (simulationRandom() - 0.5) * 30;
        Transform.prevX[id] = Transform.x[id];
        Transform.prevY[id] = Transform.y[id];
        Velocity.x[id] = 0; Velocity.y[id] = 0;
        Render.radius[id] = 9;
        Render.color[id] = 0x3b82f6; // Ogre Blue
        Faction[id] = faction;
        UnitType[id] = 86; // Ogre Mage
        this.combatManager.initCombatTypes(id, UnitType[id]);
        Squad[id] = -1; Selected[id] = 0;
        Combat.hp[id] = 450; Combat.maxHp[id] = 450; Combat.damage[id] = 26; Combat.attackRange[id] = 130; Combat.attackCooldown[id] = 0;
        CreepState.spawnX[id] = x; CreepState.spawnY[id] = y; CreepState.leashDist[id] = 380; CreepState.campTier[id] = tier; CreepState.isSleeping[id] = 0;
        return id;
    }

    public spawnRockGolem(faction: number, x: number, y: number, tier: number = 1): number {
        const id = this.game.ecs.createEntity(ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Squad | ComponentMask.Selected);
        Transform.x[id] = x + (simulationRandom() - 0.5) * 30;
        Transform.y[id] = y + (simulationRandom() - 0.5) * 30;
        Transform.prevX[id] = Transform.x[id];
        Transform.prevY[id] = Transform.y[id];
        Velocity.x[id] = 0; Velocity.y[id] = 0;
        Render.radius[id] = 10;
        Render.color[id] = 0x64748b; // Slate Golem
        Faction[id] = faction;
        UnitType[id] = 87; // Rock Golem
        this.combatManager.initCombatTypes(id, UnitType[id]);
        Squad[id] = -1; Selected[id] = 0;
        Combat.hp[id] = 600; Combat.maxHp[id] = 600; Combat.damage[id] = 32; Combat.attackRange[id] = 20; Combat.attackCooldown[id] = 0;
        CreepState.spawnX[id] = x; CreepState.spawnY[id] = y; CreepState.leashDist[id] = 380; CreepState.campTier[id] = tier; CreepState.isSleeping[id] = 0;
        return id;
    }

    public spawnFrostWolf(faction: number, x: number, y: number, tier: number = 1): number {
        const id = this.game.ecs.createEntity(ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Squad | ComponentMask.Selected);
        Transform.x[id] = x + (simulationRandom() - 0.5) * 30;
        Transform.y[id] = y + (simulationRandom() - 0.5) * 30;
        Transform.prevX[id] = Transform.x[id];
        Transform.prevY[id] = Transform.y[id];
        Velocity.x[id] = 0; Velocity.y[id] = 0;
        Render.radius[id] = 7;
        Render.color[id] = 0x38bdf8; // Frost Cyan
        Faction[id] = faction;
        UnitType[id] = 88; // Frost Wolf
        this.combatManager.initCombatTypes(id, UnitType[id]);
        Squad[id] = -1; Selected[id] = 0;
        Combat.hp[id] = 340; Combat.maxHp[id] = 340; Combat.damage[id] = 24; Combat.attackRange[id] = 20; Combat.attackCooldown[id] = 0;
        CreepState.spawnX[id] = x; CreepState.spawnY[id] = y; CreepState.leashDist[id] = 380; CreepState.campTier[id] = tier; CreepState.isSleeping[id] = 0;
        return id;
    }

    public spawnDragonWhelp(faction: number, x: number, y: number, tier: number = 2): number {
        const id = this.game.ecs.createEntity(ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Squad | ComponentMask.Selected);
        Transform.x[id] = x + (simulationRandom() - 0.5) * 30;
        Transform.y[id] = y + (simulationRandom() - 0.5) * 30;
        Transform.z[id] = 25; // Flight
        Transform.prevX[id] = Transform.x[id];
        Transform.prevY[id] = Transform.y[id];
        Velocity.x[id] = 0; Velocity.y[id] = 0;
        Render.radius[id] = 9;
        Render.color[id] = 0xdc2626; // Crimson Whelp
        Faction[id] = faction;
        UnitType[id] = 89; // Dragon Whelp
        this.combatManager.initCombatTypes(id, UnitType[id]);
        Squad[id] = -1; Selected[id] = 0;
        Combat.hp[id] = 550; Combat.maxHp[id] = 550; Combat.damage[id] = 45; Combat.attackRange[id] = 160; Combat.attackCooldown[id] = 0;
        CreepState.spawnX[id] = x; CreepState.spawnY[id] = y; CreepState.leashDist[id] = 420; CreepState.campTier[id] = tier; CreepState.isSleeping[id] = 0;
        return id;
    }

    public spawnAbominationMarauder(faction: number, x: number, y: number, tier: number = 2): number {
        const id = this.game.ecs.createEntity(ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Squad | ComponentMask.Selected);
        Transform.x[id] = x + (simulationRandom() - 0.5) * 30;
        Transform.y[id] = y + (simulationRandom() - 0.5) * 30;
        Transform.prevX[id] = Transform.x[id];
        Transform.prevY[id] = Transform.y[id];
        Velocity.x[id] = 0; Velocity.y[id] = 0;
        Render.radius[id] = 12;
        Render.color[id] = 0x15803d; // Toxic Green
        Faction[id] = faction;
        UnitType[id] = 90; // Abomination Marauder
        this.combatManager.initCombatTypes(id, UnitType[id]);
        Squad[id] = -1; Selected[id] = 0;
        Combat.hp[id] = 850; Combat.maxHp[id] = 850; Combat.damage[id] = 50; Combat.attackRange[id] = 25; Combat.attackCooldown[id] = 0;
        CreepState.spawnX[id] = x; CreepState.spawnY[id] = y; CreepState.leashDist[id] = 420; CreepState.campTier[id] = tier; CreepState.isSleeping[id] = 0;
        return id;
    }

    public spawnSeaGiant(faction: number, x: number, y: number, tier: number = 2): number {
        const id = this.game.ecs.createEntity(ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Squad | ComponentMask.Selected);
        Transform.x[id] = x + (simulationRandom() - 0.5) * 30;
        Transform.y[id] = y + (simulationRandom() - 0.5) * 30;
        Transform.prevX[id] = Transform.x[id];
        Transform.prevY[id] = Transform.y[id];
        Velocity.x[id] = 0; Velocity.y[id] = 0;
        Render.radius[id] = 13;
        Render.color[id] = 0x0284c7; // Deep Ocean Blue
        Faction[id] = faction;
        UnitType[id] = 91; // Sea Giant
        this.combatManager.initCombatTypes(id, UnitType[id]);
        Squad[id] = -1; Selected[id] = 0;
        Combat.hp[id] = 950; Combat.maxHp[id] = 950; Combat.damage[id] = 60; Combat.attackRange[id] = 30; Combat.attackCooldown[id] = 0;
        CreepState.spawnX[id] = x; CreepState.spawnY[id] = y; CreepState.leashDist[id] = 420; CreepState.campTier[id] = tier; CreepState.isSleeping[id] = 0;
        return id;
    }


    public spawnFountainOfHealth(x: number, y: number): number {
        const id = this.game.ecs.createEntity(ComponentMask.Transform | ComponentMask.Render | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected);
        Transform.x[id] = x; Transform.y[id] = y; Transform.prevX[id] = x; Transform.prevY[id] = y;
        Render.radius[id] = 20; Faction[id] = 3; UnitType[id] = 95;
        this.combatManager.initCombatTypes(id, UnitType[id]); Selected[id] = 0;
        Combat.hp[id] = 10000; Combat.maxHp[id] = 10000; Combat.damage[id] = 0; Combat.attackRange[id] = 0;
        return id;
    }

    public spawnFountainOfMana(x: number, y: number): number {
        const id = this.game.ecs.createEntity(ComponentMask.Transform | ComponentMask.Render | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected);
        Transform.x[id] = x; Transform.y[id] = y; Transform.prevX[id] = x; Transform.prevY[id] = y;
        Render.radius[id] = 20; Faction[id] = 3; UnitType[id] = 96;
        this.combatManager.initCombatTypes(id, UnitType[id]); Selected[id] = 0;
        Combat.hp[id] = 10000; Combat.maxHp[id] = 10000; Combat.damage[id] = 0; Combat.attackRange[id] = 0;
        return id;
    }

    public spawnGoblinMerchant(x: number, y: number): number {
        const id = this.game.ecs.createEntity(ComponentMask.Transform | ComponentMask.Render | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected);
        Transform.x[id] = x; Transform.y[id] = y; Transform.prevX[id] = x; Transform.prevY[id] = y;
        Render.radius[id] = 18; Faction[id] = 3; UnitType[id] = 97;
        this.combatManager.initCombatTypes(id, UnitType[id]); Selected[id] = 0;
        Combat.hp[id] = 10000; Combat.maxHp[id] = 10000; Combat.damage[id] = 0; Combat.attackRange[id] = 0;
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
        } else if (tier === 'boss_titan') {
            this.combatManager.worldBossManager.spawnMountainTitan(f, x, y);
            this.spawnRockGolem(f, x - 50, y + 20, 1);
            this.spawnRockGolem(f, x + 50, y + 20, 1);
        } else if (tier === 'boss_dragon') {
            this.combatManager.worldBossManager.spawnDragonBroodmother(f, x, y);
            this.spawnDragonWhelp(f, x - 40, y + 30, 2);
            this.spawnDragonWhelp(f, x + 40, y + 30, 2);
        } else if (tier === 'boss_kraken') {
            this.combatManager.worldBossManager.spawnSeaLeviathan(f, x, y);
            this.spawnSeaGiant(f, x - 50, y + 30, 2);
            this.spawnSeaGiant(f, x + 50, y + 30, 2);
        }
    }

}
