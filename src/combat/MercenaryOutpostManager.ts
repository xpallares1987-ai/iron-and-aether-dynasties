import { materialize } from '../economy/Materialize';
import { simulationRandom } from '../core/DeterministicRandom';
import type { Game } from '../Game';
import type { CombatManager } from '../managers/CombatManager';
import {
    Masks, ComponentMask, Transform, Velocity, Render, Combat, Faction,
    UnitType, WorkerState, CarryAmount, Selected, HitFlashTimer,
    BuffTimer, BuffType, StatusEffects, OutpostState, MercenaryStock,
    ActiveObserverWards, ActiveFlareReveals, FlareCooldowns, StealthState
} from '../ecs/Components';

export class MercenaryOutpostManager {
    private game: Game;
    private combatManager: CombatManager;

    constructor(game: Game, combatManager: CombatManager) {
        this.game = game;
        this.combatManager = combatManager;
    }

    public spawnNagaMyrmidon(faction: number, x: number, y: number): number {
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render |
            ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType |
            ComponentMask.Squad | ComponentMask.Selected
        );
        Transform.x[id] = x + (simulationRandom() - 0.5) * 30;
        Transform.y[id] = y + (simulationRandom() - 0.5) * 30;
        Transform.prevX[id] = Transform.x[id];
        Transform.prevY[id] = Transform.y[id];
        Velocity.x[id] = 0; Velocity.y[id] = 0;
        Render.radius[id] = 12;
        Render.color[id] = 0x059669;
        Faction[id] = faction;
        UnitType[id] = 99; // Naga Myrmidon
        this.combatManager.initCombatTypes(id, UnitType[id]);
        Selected[id] = 0;
        Combat.hp[id] = 650;
        Combat.maxHp[id] = 650;
        Combat.damage[id] = 35;
        Combat.attackRange[id] = 25;
        Combat.attackCooldown[id] = 0;
        return id;
    }

    public spawnOgreMage(faction: number, x: number, y: number): number {
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render |
            ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType |
            ComponentMask.Squad | ComponentMask.Selected
        );
        Transform.x[id] = x + (simulationRandom() - 0.5) * 30;
        Transform.y[id] = y + (simulationRandom() - 0.5) * 30;
        Transform.prevX[id] = Transform.x[id];
        Transform.prevY[id] = Transform.y[id];
        Velocity.x[id] = 0; Velocity.y[id] = 0;
        Render.radius[id] = 13;
        Render.color[id] = 0x3b82f6;
        Faction[id] = faction;
        UnitType[id] = 100; // Ogre Mage
        this.combatManager.initCombatTypes(id, UnitType[id]);
        Selected[id] = 0;
        Combat.hp[id] = 550;
        Combat.maxHp[id] = 550;
        Combat.damage[id] = 24;
        Combat.attackRange[id] = 130;
        Combat.attackCooldown[id] = 0;
        return id;
    }

    public spawnGearlingSapper(faction: number, x: number, y: number): number {
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render |
            ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType |
            ComponentMask.Squad | ComponentMask.Selected
        );
        Transform.x[id] = x + (simulationRandom() - 0.5) * 20;
        Transform.y[id] = y + (simulationRandom() - 0.5) * 20;
        Transform.prevX[id] = Transform.x[id];
        Transform.prevY[id] = Transform.y[id];
        Velocity.x[id] = 0; Velocity.y[id] = 0;
        Render.radius[id] = 8;
        Render.color[id] = 0xea580c;
        Faction[id] = faction;
        UnitType[id] = 101; // Gearling Sapper
        this.combatManager.initCombatTypes(id, UnitType[id]);
        Selected[id] = 0;
        Combat.hp[id] = 140;
        Combat.maxHp[id] = 140;
        Combat.damage[id] = 600; // Heavy explosive demolition
        Combat.attackRange[id] = 20;
        Combat.damageType[id] = 3; // Siege
        return id;
    }

    public spawnGearlingShredder(faction: number, x: number, y: number): number {
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render |
            ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType |
            ComponentMask.WorkerState | ComponentMask.CarryAmount | ComponentMask.MineCooldown |
            ComponentMask.Squad | ComponentMask.Selected
        );
        Transform.x[id] = x + (simulationRandom() - 0.5) * 20;
        Transform.y[id] = y + (simulationRandom() - 0.5) * 20;
        Transform.prevX[id] = Transform.x[id];
        Transform.prevY[id] = Transform.y[id];
        Velocity.x[id] = 0; Velocity.y[id] = 0;
        Render.radius[id] = 14;
        Render.color[id] = 0xd97706;
        Faction[id] = faction;
        UnitType[id] = 102; // Gearling Shredder
        this.combatManager.initCombatTypes(id, UnitType[id]);
        Selected[id] = 0;
        Combat.hp[id] = 500;
        Combat.maxHp[id] = 500;
        Combat.damage[id] = 28;
        Combat.attackRange[id] = 25;
        WorkerState[id] = 0;
        CarryAmount[id] = 0;
        return id;
    }

    public spawnMercenaryCamp(x: number, y: number): number {
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Render | ComponentMask.Combat |
            ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected
        );
        Transform.x[id] = x;
        Transform.y[id] = y;
        Transform.prevX[id] = x;
        Transform.prevY[id] = y;
        Render.radius[id] = 26;
        Faction[id] = 3; // Neutral passive
        UnitType[id] = 103; // Mercenary Camp
        this.combatManager.initCombatTypes(id, UnitType[id]);
        Selected[id] = 0;
        Combat.hp[id] = 2200;
        Combat.maxHp[id] = 2200;
        Combat.damage[id] = 0;
        Combat.attackRange[id] = 0;

        MercenaryStock.nagaStock[id] = 2;
        MercenaryStock.ogreStock[id] = 2;
        MercenaryStock.sapperStock[id] = 3;
        MercenaryStock.shredderStock[id] = 1;
        return id;
    }

    public spawnGearlingWorkshop(x: number, y: number): number {
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Render | ComponentMask.Combat |
            ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected
        );
        Transform.x[id] = x;
        Transform.y[id] = y;
        Transform.prevX[id] = x;
        Transform.prevY[id] = y;
        Render.radius[id] = 26;
        Faction[id] = 3; // Neutral passive
        UnitType[id] = 104; // Gearling Workshop
        this.combatManager.initCombatTypes(id, UnitType[id]);
        Selected[id] = 0;
        Combat.hp[id] = 2000;
        Combat.maxHp[id] = 2000;
        Combat.damage[id] = 0;
        Combat.attackRange[id] = 0;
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
        Velocity.x[id] = 0; Velocity.y[id] = 0;
        Render.radius[id] = 6;
        Faction[id] = faction;
        UnitType[id] = 105; // Clockwork Recon Drone
        this.combatManager.initCombatTypes(id, UnitType[id]);
        Selected[id] = 0;
        Combat.hp[id] = 80;
        Combat.maxHp[id] = 80;
        Combat.damage[id] = 10;
        Combat.attackRange[id] = 20;
        BuffType[id] = 99; // Flag for expiration
        BuffTimer[id] = 45.0; // 45s battery life
        return id;
    }

    public spawnCapturableOutpost(x: number, y: number): number {
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Render | ComponentMask.Combat |
            ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected
        );
        Transform.x[id] = x;
        Transform.y[id] = y;
        Transform.prevX[id] = x;
        Transform.prevY[id] = y;
        Render.radius[id] = 28;
        Faction[id] = 3; // Neutral passive initially
        UnitType[id] = 106; // Capturable Outpost
        this.combatManager.initCombatTypes(id, UnitType[id]);
        Selected[id] = 0;
        Combat.hp[id] = 2500;
        Combat.maxHp[id] = 2500;
        Combat.damage[id] = 0;
        Combat.attackRange[id] = 0;

        OutpostState.controllingFaction[id] = 3; // Neutral
        OutpostState.captureProgress[id] = 0;
        OutpostState.capturingFaction[id] = -1;
        OutpostState.incomeTimer[id] = 1.0;
        return id;
    }

    public hireMercenary(campId: number, uType: number, faction: number): boolean {
        if (Masks[campId] === 0) return false;

        let costGold = 0;
        let costWood = 0;

        if (uType === 99) { costGold = 250; costWood = 50; } // Naga Myrmidon
        else if (uType === 100) { costGold = 220; costWood = 40; } // Ogre Mage
        else if (uType === 101) { costGold = 180; costWood = 80; } // Gearling Sapper
        else if (uType === 102) { costGold = 250; costWood = 100; } // Gearling Shredder
        else if (uType === 105) { costGold = 75; costWood = 0; } // Clockwork Drone

        if (!this.game.spendFor(faction, { gold: costGold, wood: costWood })) {
            if (faction === this.game.localPlayerIndex) this.game.renderManager.spawnDamageText(Transform.x[campId], Transform.y[campId], `Need ${costGold}g & ${costWood}w`, false, 0xef4444);
            return false;
        }

        const sx = Transform.x[campId] + (simulationRandom() - 0.5) * 40;
        const sy = Transform.y[campId] + 40;

        let hired = -1;
        if (uType === 99) hired = this.spawnNagaMyrmidon(faction, sx, sy);
        else if (uType === 100) hired = this.spawnOgreMage(faction, sx, sy);
        else if (uType === 101) hired = this.spawnGearlingSapper(faction, sx, sy);
        else if (uType === 102) hired = this.spawnGearlingShredder(faction, sx, sy);
        else if (uType === 105) hired = this.spawnClockworkGearling(faction, sx, sy);
        materialize(hired, 'hiredUnit');

        this.game.audio.playSpatial('build', sx, sy, 0, 0);
        this.game.renderManager.spawnDamageText(sx, sy, 'Mercenary Recruited!', false, 0x22c55e);
        return true;
    }

    public castOgreBloodlust(ogreId: number, targetId: number): boolean {
        if (Masks[ogreId] === 0 || Masks[targetId] === 0) return false;
        BuffType[targetId] = 2; // Frenzy / Bloodlust
        BuffTimer[targetId] = 12.0; // +40% attack speed for 12s
        this.game.renderManager.spawnDamageText(Transform.x[targetId], Transform.y[targetId], 'BLOODLUST! (+40% Spd)', false, 0xef4444);
        this.game.audio.playSpatial('heal', Transform.x[targetId], Transform.y[targetId], 0, 0);
        return true;
    }

    public castNagaEnsnare(nagaId: number, targetId: number): boolean {
        if (Masks[nagaId] === 0 || Masks[targetId] === 0) return false;
        StatusEffects.rootTimer[targetId] = 4.0; // Rooted for 4s
        this.game.renderManager.spawnDamageText(Transform.x[targetId], Transform.y[targetId], 'ENSNARED! (4s)', false, 0x059669);
        this.game.audio.playSpatial('hit', Transform.x[targetId], Transform.y[targetId], 0, 0);
        return true;
    }

    public triggerGearlingMapReveal(faction: number, targetX: number, targetY: number): boolean {
        if (!this.game.spendFor(faction, { gold: 50 })) {
            if (faction === this.game.localPlayerIndex) this.game.renderManager.spawnDamageText(targetX, targetY, 'Need 50 Gold for Flare', false, 0xef4444);
            return false;
        }

        // Spawn 15-second recon flare drone with massive sight radius
        const drone = this.spawnClockworkGearling(faction, targetX, targetY);
        BuffTimer[drone] = 15.0;
        this.game.renderManager.spawnDamageText(targetX, targetY, 'SPY SATELLITE SCAN (15s)', false, 0xf59e0b);
        this.game.audio.playSpatial('deposit', targetX, targetY, 0, 0);
        return true;
    }

    public sapperDemolish(sapperId: number, targetId: number): boolean {
        if (Masks[sapperId] === 0 || Masks[targetId] === 0) return false;
        const tx = Transform.x[targetId];
        const ty = Transform.y[targetId];

        const dmg = 600;
        Combat.hp[targetId] -= dmg;
        HitFlashTimer[targetId] = 0.2;

        this.game.renderManager.spawnDamageText(tx, ty, `DEMOLISHED! -${dmg}`, false, 0xef4444);
        this.game.audio.playSpatial('hit', tx, ty, 0, 0);
        if (this.game.renderManager) (this.game.renderManager as any).cameraShake = 18;

        // Destroy sapper in blast
        this.game.ecs.destroyEntity(sapperId);
        return true;
    }

    public spawnSentryWard(faction: number, x: number, y: number): number {
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Render | ComponentMask.Combat |
            ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected
        );
        Transform.x[id] = x;
        Transform.y[id] = y;
        Transform.prevX[id] = x;
        Transform.prevY[id] = y;
        Render.radius[id] = 10;
        Render.color[id] = 0x38bdf8;
        Faction[id] = faction;
        UnitType[id] = 115; // Sentry Ward
        this.combatManager.initCombatTypes(id, UnitType[id]);
        Selected[id] = 0;
        Combat.hp[id] = 100;
        Combat.maxHp[id] = 100;
        Combat.damage[id] = 0;
        Combat.attackRange[id] = 0;
        StealthState.wardTimer[id] = 120.0; // 120 seconds lifetime

        this.game.renderManager.spawnDamageText(x, y - 20, '👁️ Sentry Ward Placed', false, 0x38bdf8);
        this.game.audio.playSpatial('build', x, y, 0, 0);
        return id;
    }

    public spawnObserverWard(faction: number, x: number, y: number): number {
        ActiveObserverWards.wards.push({
            x,
            y,
            faction,
            radius: 300,
            duration: 180,
            maxDuration: 180,
            id: ActiveObserverWards.nextId++
        });
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Render | ComponentMask.Combat |
            ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected
        );
        Transform.x[id] = x;
        Transform.y[id] = y;
        Transform.prevX[id] = x;
        Transform.prevY[id] = y;
        Render.radius[id] = 10;
        Render.color[id] = 0x22c55e;
        Faction[id] = faction;
        UnitType[id] = 116; // Observer Ward
        this.combatManager.initCombatTypes(id, UnitType[id]);
        Selected[id] = 0;
        Combat.hp[id] = 75;
        Combat.maxHp[id] = 75;
        Combat.damage[id] = 0;
        Combat.attackRange[id] = 0;
        StealthState.wardTimer[id] = 180.0; // 180s lifetime

        this.game.renderManager.spawnDamageText(x, y - 20, '🟢 Observer Ward Placed', false, 0x22c55e);
        this.game.effectManager.addShockwave(x, y, 60, 0x22c55e, 0.5, 3, 0.3);
        this.game.effectManager.addMagicRune(x, y, 30, 0x22c55e, 'circle', 1.5);
        this.game.audio.playSpatial('build', x, y, 0, 0);
        return id;
    }

    /**
     * Fires a scout's flare at a point: 25 gold from the owner's pool, 60 s
     * cooldown, and a 10 s reveal that lifts only the owner's fog of war.
     * Feedback is shown only to the owner.
     */
    public fireFlareGun(unitId: number, targetX: number, targetY: number): boolean {
        const faction = Faction[unitId];
        const isLocal = faction === this.game.localPlayerIndex;
        const say = (text: string, color: number, dy: number = 25) => {
            if (isLocal) this.game.renderManager.spawnDamageText(Transform.x[unitId], Transform.y[unitId] - dy, text, false, color);
        };
        const ut = UnitType[unitId];
        if (ut !== 8 && ut !== 21 && ut !== 35 && ut !== 152) {
            say('❌ Only Scouts / Cavalry!', 0xef4444);
            return false;
        }
        if (FlareCooldowns[unitId] > 0) {
            say(`⏱ Flare CD: ${Math.ceil(FlareCooldowns[unitId])}s`, 0xfbbf24);
            return false;
        }
        if (!this.game.spendFor(Faction[unitId], { gold: 25 })) {
            this.game.renderManager.spawnDamageText(Transform.x[unitId], Transform.y[unitId] - 25, '❌ Requires 25 Gold!', false, 0xef4444);
            return false;
        }
        FlareCooldowns[unitId] = 60.0; // 60s cooldown

        ActiveFlareReveals.flares.push({
            faction,
            x: targetX,
            y: targetY,
            radius: 400,
            duration: 10.0
        });

        if (isLocal) {
            const ux = Transform.x[unitId];
            const uy = Transform.y[unitId];
            say('💥 FLARE SHOT! [400px / 10s]', 0xfbbf24, 40);
            this.game.effectManager.addBeam(ux, uy, targetX, targetY, 0xfbbf24, 0xffffff, 0.4, 8);
            this.game.effectManager.addShockwave(targetX, targetY, 120, 0xfbbf24, 0.6, 5, 0.3);
            this.game.audio.playSpatial('alert', targetX, targetY, 0, 0);
        }
        return true;
    }
}
