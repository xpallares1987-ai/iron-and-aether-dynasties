import { materialize } from '../economy/Materialize';
import { simulationRandom } from '../core/DeterministicRandom';
import type { Game } from '../Game';
import type { CombatManager } from '../managers/CombatManager';
import {
    Masks, ComponentMask, Transform, Velocity, Render, Combat, Faction,
    UnitType, Selected, HitFlashTimer, StatusEffects, PetCompanionState,
    ActiveEntities
} from '../ecs/Components';

export class BeastKennelManager {
    private game: Game;
    private combatManager: CombatManager;

    constructor(game: Game, combatManager: CombatManager) {
        this.game = game;
        this.combatManager = combatManager;
    }

    public spawnBeastKennel(faction: number, x: number, y: number): number {
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Render | ComponentMask.Combat |
            ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected
        );
        Transform.x[id] = x;
        Transform.y[id] = y;
        Transform.prevX[id] = x;
        Transform.prevY[id] = y;
        Render.radius[id] = 25;
        Render.color[id] = 0x15803d;
        Faction[id] = faction;
        UnitType[id] = 110; // Beast Kennel
        this.combatManager.initCombatTypes(id, UnitType[id]);
        Selected[id] = 0;
        Combat.hp[id] = 1200;
        Combat.maxHp[id] = 1200;
        Combat.damage[id] = 0;
        Combat.attackRange[id] = 0;
        return id;
    }

    public spawnDireWolf(faction: number, x: number, y: number, heroId: number = -1): number {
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
        Render.radius[id] = 11;
        Render.color[id] = 0x94a3b8;
        Faction[id] = faction;
        UnitType[id] = 111; // Dire Wolf
        this.combatManager.initCombatTypes(id, UnitType[id]);
        Selected[id] = 0;
        Combat.hp[id] = 380;
        Combat.maxHp[id] = 380;
        Combat.damage[id] = 24;
        Combat.attackRange[id] = 20;

        PetCompanionState.bondedHeroId[id] = heroId;
        PetCompanionState.petType[id] = 1;
        return id;
    }

    public spawnArmoredBear(faction: number, x: number, y: number, heroId: number = -1): number {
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
        Render.radius[id] = 15;
        Render.color[id] = 0x78350f;
        Faction[id] = faction;
        UnitType[id] = 112; // Armored Bear
        this.combatManager.initCombatTypes(id, UnitType[id]);
        Selected[id] = 0;
        Combat.hp[id] = 750;
        Combat.maxHp[id] = 750;
        Combat.damage[id] = 32;
        Combat.attackRange[id] = 20;

        PetCompanionState.bondedHeroId[id] = heroId;
        PetCompanionState.petType[id] = 2;
        return id;
    }

    public spawnFrostHawk(faction: number, x: number, y: number, heroId: number = -1): number {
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
        Render.radius[id] = 9;
        Render.color[id] = 0x38bdf8;
        Faction[id] = faction;
        UnitType[id] = 113; // Frost Hawk
        this.combatManager.initCombatTypes(id, UnitType[id]);
        Selected[id] = 0;
        Combat.hp[id] = 320;
        Combat.maxHp[id] = 320;
        Combat.damage[id] = 18;
        Combat.attackRange[id] = 40;

        PetCompanionState.bondedHeroId[id] = heroId;
        PetCompanionState.petType[id] = 3;
        return id;
    }

    public spawnShadowPanther(faction: number, x: number, y: number, heroId: number = -1): number {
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
        Render.radius[id] = 12;
        Render.color[id] = 0x1e1b4b;
        Faction[id] = faction;
        UnitType[id] = 114; // Shadow Panther
        this.combatManager.initCombatTypes(id, UnitType[id]);
        Selected[id] = 0;
        Combat.hp[id] = 450;
        Combat.maxHp[id] = 450;
        Combat.damage[id] = 36;
        Combat.attackRange[id] = 22;

        PetCompanionState.bondedHeroId[id] = heroId;
        PetCompanionState.petType[id] = 4;
        return id;
    }

    public tamePetForHero(kennelId: number, petType: number): boolean {
        const fac = Faction[kennelId];
        const kx = Transform.x[kennelId];
        const ky = Transform.y[kennelId];

        const costs: Record<number, { gold: number, wood: number }> = {
            1: { gold: 120, wood: 40 },  // Wolf
            2: { gold: 160, wood: 60 },  // Bear
            3: { gold: 100, wood: 30 },  // Hawk
            4: { gold: 150, wood: 50 }   // Panther
        };
        const cost = costs[petType] || { gold: 100, wood: 30 };

        if (fac === 0) {
            if (this.game.resources < cost.gold || this.game.wood < cost.wood) {
                this.game.renderManager.spawnDamageText(kx, ky - 20, `Need ${cost.gold}g, ${cost.wood}w`, false, 0xef4444);
                return false;
            }
        } else {
            if (this.game.aiDirector.gold < cost.gold || this.game.aiDirector.myWood < cost.wood) return false;
        }

        // Find nearest friendly Hero
        let targetHero = -1;
        let minDistSq = Infinity;
        const dense = ActiveEntities.dense;
        const count = ActiveEntities.count;
        for (let idx = 0; idx < count; idx++) {
            const i = dense[idx];
            if ((Masks[i] & ComponentMask.Hero) !== 0 && Faction[i] === fac && Combat.hp[i] > 0) {
                const dSq = (Transform.x[i] - kx) ** 2 + (Transform.y[i] - ky) ** 2;
                if (dSq < minDistSq) {
                    minDistSq = dSq;
                    targetHero = i;
                }
            }
        }

        if (targetHero === -1) {
            if (fac === 0) this.game.renderManager.spawnDamageText(kx, ky - 20, 'No Friendly Hero Nearby to Bond', false, 0xef4444);
            return false;
        }

        if (fac === 0) {
            this.game.resources -= cost.gold;
            this.game.wood -= cost.wood;
        } else {
            this.game.aiDirector.gold -= cost.gold;
            this.game.aiDirector.myWood -= cost.wood;
        }

        let petId = -1;
        if (petType === 1) petId = this.spawnDireWolf(fac, kx, ky + 30, targetHero);
        else if (petType === 2) petId = this.spawnArmoredBear(fac, kx, ky + 30, targetHero);
        else if (petType === 3) petId = this.spawnFrostHawk(fac, kx, ky + 30, targetHero);
        else if (petType === 4) petId = this.spawnShadowPanther(fac, kx, ky + 30, targetHero);

        if (petId !== -1) {
            materialize(petId, 'pet');
            const names = ['', 'Dire Wolf', 'Armored Bear', 'Frost Hawk', 'Shadow Panther'];
            this.game.renderManager.spawnDamageText(Transform.x[targetHero], Transform.y[targetHero] - 25, `🐾 Bonded: ${names[petType]}!`, false, 0x22c55e);
            this.game.audio.playHeroSpellSound('HolyLight', Transform.x[targetHero], Transform.y[targetHero], this.game.camera.x, this.game.camera.y);
            return true;
        }
        return false;
    }

    public toggleMount(heroId: number): boolean {
        if (Masks[heroId] === 0 || (Masks[heroId] & ComponentMask.Hero) === 0) return false;
        const currentMounted = PetCompanionState.isMounted[heroId] === 1;

        if (currentMounted) {
            // Dismount
            PetCompanionState.isMounted[heroId] = 0;
            this.game.renderManager.spawnDamageText(Transform.x[heroId], Transform.y[heroId] - 20, 'Dismounted', false, 0x94a3b8);
            this.game.audio.playSpatial('hit', Transform.x[heroId], Transform.y[heroId], 0, 0);
            return true;
        }

        // Check if hero has a bonded mountable pet (Bear = 2, Panther = 4) nearby
        let petId = -1;
        const dense = ActiveEntities.dense;
        const count = ActiveEntities.count;
        for (let idx = 0; idx < count; idx++) {
            const i = dense[idx];
            if ((Masks[i] & ComponentMask.Combat) !== 0 && PetCompanionState.bondedHeroId[i] === heroId && Combat.hp[i] > 0) {
                if (PetCompanionState.petType[i] === 2 || PetCompanionState.petType[i] === 4) {
                    petId = i;
                    break;
                }
            }
        }

        if (petId === -1) {
            this.game.renderManager.spawnDamageText(Transform.x[heroId], Transform.y[heroId] - 20, 'Requires Bear or Panther Pet', false, 0xef4444);
            return false;
        }

        // Mount up!
        PetCompanionState.isMounted[heroId] = 1;
        PetCompanionState.mountShieldHp[heroId] = Combat.hp[petId];
        this.game.renderManager.spawnDamageText(Transform.x[heroId], Transform.y[heroId] - 25, '🏇 Mounted! (+40% Spd & Shield)', false, 0xfbbf24);
        this.game.audio.playSpatial('deposit', Transform.x[heroId], Transform.y[heroId], 0, 0);
        return true;
    }

    public castWolfPounce(petId: number, targetId: number): boolean {
        if (Masks[petId] === 0 || Masks[targetId] === 0) return false;
        Transform.x[petId] = Transform.x[targetId] + (simulationRandom() - 0.5) * 20;
        Transform.y[petId] = Transform.y[targetId] + (simulationRandom() - 0.5) * 20;
        StatusEffects.rootTimer[targetId] = 2.0;
        Combat.hp[targetId] -= 35;
        HitFlashTimer[targetId] = 0.15;
        this.game.renderManager.spawnDamageText(Transform.x[targetId], Transform.y[targetId] - 15, '🐺 POUNCE & HAMSTRING!', false, 0xef4444);
        this.game.audio.playSpatial('hit', Transform.x[targetId], Transform.y[targetId], 0, 0);
        return true;
    }

    public castBearRoar(petId: number): boolean {
        if (Masks[petId] === 0) return false;
        const px = Transform.x[petId];
        const py = Transform.y[petId];
        const fac = Faction[petId];
        const targets = this.game.grid.query(px, py, 140);
        for (const t of targets) {
            if (t !== petId && (Masks[t] & ComponentMask.Combat) !== 0 && Faction[t] !== fac) {
                StatusEffects.slowTimer[t] = 4.0;
                Combat.damage[t] = Math.max(5, Math.round(Combat.damage[t] * 0.75)); // -25% attack damage
                HitFlashTimer[t] = 0.1;
            }
        }
        this.game.renderManager.spawnDamageText(px, py - 20, '🐻 INTIMIDATING ROAR! (-25% Enemy Dmg)', false, 0xf59e0b);
        this.game.effectManager.addShockwave(px, py, 120, 0xf59e0b, 0.5, 4, 0.25);
        this.game.audio.playHeroSpellSound('BattleCry', px, py, this.game.camera.x, this.game.camera.y);
        return true;
    }

    public castHawkDive(petId: number, targetId: number): boolean {
        if (Masks[petId] === 0 || Masks[targetId] === 0) return false;
        StatusEffects.stunTimer[targetId] = 1.5;
        Combat.hp[targetId] -= 25;
        HitFlashTimer[targetId] = 0.15;
        this.game.renderManager.spawnDamageText(Transform.x[targetId], Transform.y[targetId] - 15, '🦅 DIVE BOMB STUN (1.5s)!', false, 0x38bdf8);
        this.game.audio.playSpatial('hit', Transform.x[targetId], Transform.y[targetId], 0, 0);
        return true;
    }

    public castPantherAmbush(petId: number, targetId: number): boolean {
        if (Masks[petId] === 0 || Masks[targetId] === 0) return false;
        const critDmg = 72; // Double damage
        Combat.hp[targetId] -= critDmg;
        HitFlashTimer[targetId] = 0.2;
        this.game.renderManager.spawnDamageText(Transform.x[targetId], Transform.y[targetId] - 20, `🐆 AMBUSH STRIKE! -${critDmg}`, false, 0xa855f7);
        this.game.audio.playSpatial('hit', Transform.x[targetId], Transform.y[targetId], 0, 0);
        return true;
    }
}
