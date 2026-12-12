import { simulationRandom } from '../core/DeterministicRandom';
import type { Game } from '../Game';
import type { CombatManager } from '../managers/CombatManager';
import { GameConfig } from '../config/GameConfig';
import {
    Masks, ComponentMask, Transform, Combat, Faction, UnitType, Render, Selected,
    HitFlashTimer, StatusEffects, EspionageState, ActiveSatchelCharges,
    PoisonedBuildings, GlobalEspionageTech, UnitLayer
} from '../ecs/Components';

export class EspionageManager {
    private game: Game;
    private combatManager?: CombatManager;

    constructor(game: Game, combatManager?: CombatManager) {
        this.game = game;
        this.combatManager = combatManager;
    }

    public spawnShadowInfiltrator(faction: number, x: number, y: number): number {
        const id = this.game.ecs.createEntity(ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected);
        Transform.x[id] = x; Transform.y[id] = y; Transform.prevX[id] = x; Transform.prevY[id] = y;
        Render.radius[id] = 13; Render.color[id] = 0x475569;
        Faction[id] = faction; UnitType[id] = 146; UnitLayer[id] = 0;
        this.combatManager?.initCombatTypes(id, UnitType[id]); Selected[id] = 0;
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
        const id = this.game.ecs.createEntity(ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected);
        Transform.x[id] = x; Transform.y[id] = y; Transform.prevX[id] = x; Transform.prevY[id] = y;
        Render.radius[id] = 14; Render.color[id] = 0xd97706;
        Faction[id] = faction; UnitType[id] = 147; UnitLayer[id] = 0;
        this.combatManager?.initCombatTypes(id, UnitType[id]); Selected[id] = 0;
        Combat.hp[id] = 520; Combat.maxHp[id] = 520; Combat.damage[id] = 25; Combat.attackRange[id] = 28; Combat.attackCooldown[id] = 0;
        EspionageState.satchelCooldown[id] = 0;
        EspionageState.sabotageQueueCooldown[id] = 0;
        EspionageState.briberyCooldown[id] = 0;
        this.game.renderManager.spawnDamageText(x, y - 25, '💣 MASTER SABOTEUR CONTRACTED', false, 0xf59e0b);
        return id;
    }

    public spawnShadowGuild(faction: number, x: number, y: number): number {
        this.game.audio.playSpatial('build', x, y, -this.game.camera.x + window.innerWidth / 2, -this.game.camera.y + window.innerHeight / 2);
        const id = this.game.ecs.createEntity(ComponentMask.Transform | ComponentMask.Render | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected);
        Transform.x[id] = x; Transform.y[id] = y; Transform.prevX[id] = x; Transform.prevY[id] = y;
        Render.radius[id] = 24; Render.color[id] = 0x334155;
        Faction[id] = faction; UnitType[id] = 148; UnitLayer[id] = 0;
        this.combatManager?.initCombatTypes(id, UnitType[id]); Selected[id] = 0;
        Combat.hp[id] = 1400; Combat.maxHp[id] = 1400; Combat.damage[id] = 0; Combat.attackRange[id] = 0; Combat.attackCooldown[id] = 0;
        this.game.renderManager.spawnDamageText(x, y - 30, '🗡️ SHADOW GUILD ESTABLISHED', false, 0xa855f7);
        return id;
    }

    public toggleWorkerDisguise(unitId: number): void {
        if (UnitType[unitId] !== 146 || Combat.hp[unitId] <= 0) return;
        const wasDisguised = EspionageState.isDisguised[unitId] === 1;
        if (wasDisguised) {
            EspionageState.isDisguised[unitId] = 0;
            EspionageState.isUnmasked[unitId] = 0;
            this.game.renderManager.spawnDamageText(Transform.x[unitId], Transform.y[unitId] - 20, '🎭 Disguise Dropped', false, 0x94a3b8);
        } else {
            EspionageState.isDisguised[unitId] = 1;
            EspionageState.disguiseFaction[unitId] = Faction[unitId] === 0 ? 1 : 0;
            EspionageState.isUnmasked[unitId] = 0;
            this.game.audio.playSpatial('build', Transform.x[unitId], Transform.y[unitId], 0, 0);
            this.game.renderManager.spawnDamageText(Transform.x[unitId], Transform.y[unitId] - 20, '🎭 Disguised as Worker', false, 0x38bdf8);
        }
    }

    public siphonGoldVault(infiltratorId: number, targetBuildingId: number): void {
        if (UnitType[infiltratorId] !== 146 || Combat.hp[infiltratorId] <= 0) return;
        if (EspionageState.goldSiphonCooldown[infiltratorId] > 0) return;
        if (Masks[targetBuildingId] === 0 || Combat.hp[targetBuildingId] <= 0) return;

        const ix = Transform.x[infiltratorId]; const iy = Transform.y[infiltratorId];
        const tx = Transform.x[targetBuildingId]; const ty = Transform.y[targetBuildingId];
        const distSq = (ix - tx) ** 2 + (iy - ty) ** 2;
        if (distSq > 90 * 90) {
            this.game.renderManager.spawnDamageText(ix, iy - 20, 'Too far from building!', false, 0xef4444);
            return;
        }

        EspionageState.goldSiphonCooldown[infiltratorId] = 15.0;
        const fac = Faction[infiltratorId];
        const amount = 120;
        if (fac === 0) {
            this.game.resources += amount;
            this.game.aiResources = Math.max(0, this.game.aiResources - amount);
            this.game.renderManager.spawnDamageText(tx, ty - 30, `💰 SIPHONED +${amount} GOLD!`, true, 0xfacc15);
        } else {
            this.game.aiResources += amount;
            this.game.resources = Math.max(0, this.game.resources - amount);
            this.game.renderManager.spawnDamageText(tx, ty - 30, `⚠️ ENEMY SPY STOLE -${amount} GOLD!`, true, 0xef4444);
        }
        this.game.audio.playSpatial('build', tx, ty, 0, 0);
        this.game.effectManager.addShockwave(tx, ty, 60, 0xfacc15, 0.4, 3, 0.2);
    }

    public poisonWell(infiltratorId: number, targetBuildingId: number): void {
        if (UnitType[infiltratorId] !== 146 || Combat.hp[infiltratorId] <= 0) return;
        if (EspionageState.poisonWellCooldown[infiltratorId] > 0) return;
        if (Masks[targetBuildingId] === 0 || Combat.hp[targetBuildingId] <= 0) return;

        const ix = Transform.x[infiltratorId]; const iy = Transform.y[infiltratorId];
        const tx = Transform.x[targetBuildingId]; const ty = Transform.y[targetBuildingId];
        const distSq = (ix - tx) ** 2 + (iy - ty) ** 2;
        if (distSq > 90 * 90) {
            this.game.renderManager.spawnDamageText(ix, iy - 20, 'Too far from target!', false, 0xef4444);
            return;
        }

        EspionageState.poisonWellCooldown[infiltratorId] = 25.0;
        const fac = Faction[infiltratorId];
        const tech = fac === 0 ? GlobalEspionageTech.player : GlobalEspionageTech.ai;
        const dps = tech.nightshadeToxins ? 24 : 12;

        PoisonedBuildings.push({
            entityId: targetBuildingId,
            timer: 25.0,
            faction: fac,
            dps
        });

        this.game.effectManager.addShockwave(tx, ty, 80, 0x22c55e, 0.5, 4, 0.2);
        this.game.renderManager.spawnDamageText(tx, ty - 30, '☣️ WELL POISONED (25s)!', true, 0x84cc16);
    }

    public plantSatchelCharge(saboteurId: number, targetBuildingId: number): void {
        if (UnitType[saboteurId] !== 147 || Combat.hp[saboteurId] <= 0) return;
        if (EspionageState.satchelCooldown[saboteurId] > 0) return;
        if (Masks[targetBuildingId] === 0 || Combat.hp[targetBuildingId] <= 0) return;

        const sx = Transform.x[saboteurId]; const sy = Transform.y[saboteurId];
        const tx = Transform.x[targetBuildingId]; const ty = Transform.y[targetBuildingId];
        const distSq = (sx - tx) ** 2 + (sy - ty) ** 2;
        if (distSq > 85 * 85) {
            this.game.renderManager.spawnDamageText(sx, sy - 20, 'Too far from structure!', false, 0xef4444);
            return;
        }

        EspionageState.satchelCooldown[saboteurId] = 20.0;
        const fac = Faction[saboteurId];
        const tech = fac === 0 ? GlobalEspionageTech.player : GlobalEspionageTech.ai;
        const dmg = tech.shrapnelSatchels ? 800 : 550;
        const rad = tech.shrapnelSatchels ? 130 : 80;

        ActiveSatchelCharges.push({
            id: Date.now() + simulationRandom(),
            targetEntity: targetBuildingId,
            x: tx,
            y: ty,
            timer: 6.0,
            maxTimer: 6.0,
            faction: fac,
            damage: dmg,
            radius: rad,
            isBeingDefused: false,
            defuseProgress: 0
        });

        this.game.audio.playSpatial('hit', tx, ty, 0, 0);
        this.game.renderManager.spawnDamageText(tx, ty - 35, '💣 SATCHEL CHARGE ATTACHED (6s)!', true, 0xf97316);
    }

    public sabotageProductionQueue(saboteurId: number, targetBuildingId: number): void {
        if (UnitType[saboteurId] !== 147 || Combat.hp[saboteurId] <= 0) return;
        if (EspionageState.sabotageQueueCooldown[saboteurId] > 0) return;
        if (Masks[targetBuildingId] === 0 || Combat.hp[targetBuildingId] <= 0) return;

        const sx = Transform.x[saboteurId]; const sy = Transform.y[saboteurId];
        const tx = Transform.x[targetBuildingId]; const ty = Transform.y[targetBuildingId];
        const distSq = (sx - tx) ** 2 + (sy - ty) ** 2;
        if (distSq > 85 * 85) {
            this.game.renderManager.spawnDamageText(sx, sy - 20, 'Too far from building!', false, 0xef4444);
            return;
        }

        EspionageState.sabotageQueueCooldown[saboteurId] = 30.0;
        Combat.hp[targetBuildingId] = Math.max(1, Combat.hp[targetBuildingId] - 150);
        HitFlashTimer[targetBuildingId] = 0.4;
        StatusEffects.stunTimer[targetBuildingId] = 20.0; // Jams production queue for 20s

        this.game.effectManager.addShockwave(tx, ty, 70, 0xef4444, 0.5, 4, 0.3);
        this.game.cameraShake = 8;
        this.game.renderManager.spawnDamageText(tx, ty - 30, '⚙️ PRODUCTION JAMMED (20s)!', true, 0xef4444);
    }

    public bribeEnemyUnit(saboteurId: number, targetUnitId: number): void {
        if (UnitType[saboteurId] !== 147 || Combat.hp[saboteurId] <= 0) return;
        if (EspionageState.briberyCooldown[saboteurId] > 0) return;
        if (Masks[targetUnitId] === 0 || Combat.hp[targetUnitId] <= 0) return;

        const uType = UnitType[targetUnitId];
        const isHero = uType === 15 || uType === 21 || uType === 28 || uType === 34 || uType === 36 || uType === 37 || uType === 40 || uType === 53 || uType === 54;
        const isBuilding = uType === 4 || uType === 5 || uType === 7 || uType === 9 || uType === 10 || uType === 11 || uType === 22 || uType === 23 || uType === 29 || uType === 30 || uType === 31 || uType === 32 || uType === 45 || uType === 46 || uType === 51 || uType === 52 || uType === 68 || uType === 69 || uType === 70 || uType === 71 || uType === 72 || uType === 73 || uType === 74 || uType === 75 || uType === 76 || uType === 77 || uType === 78 || uType === 79 || uType === 80 || uType === 81 || uType === 129 || uType === 130 || uType === 139 || uType === 141 || uType === 145 || uType === 148;

        if (isHero || isBuilding || Combat.maxHp[targetUnitId] > 700) {
            this.game.renderManager.spawnDamageText(Transform.x[saboteurId], Transform.y[saboteurId] - 20, '❌ Unit immune to bribery!', false, 0xef4444);
            return;
        }

        const fac = Faction[saboteurId];
        if (fac === 0) {
            if (this.game.resources < 100) {
                this.game.renderManager.spawnDamageText(Transform.x[saboteurId], Transform.y[saboteurId] - 20, '❌ Need 100 Gold to Bribe', false, 0xef4444);
                return;
            }
            this.game.resources -= 100;
        } else {
            if (this.game.aiResources < 100) return;
            this.game.aiResources -= 100;
        }

        EspionageState.briberyCooldown[saboteurId] = 45.0;
        Faction[targetUnitId] = fac;
        Render.color[targetUnitId] = fac === 0 ? 0x3b82f6 : 0xef4444;
        Selected[targetUnitId] = 0;

        const tx = Transform.x[targetUnitId]; const ty = Transform.y[targetUnitId];
        this.game.effectManager.addShockwave(tx, ty, 60, 0xfacc15, 0.5, 4, 0.2);
        this.game.renderManager.spawnDamageText(tx, ty - 25, '💰 TURNCOAT DEFECTED TO YOUR ARMY!', true, 0x10b981);
    }

    public researchEspionageTech(techId: 'deepCover' | 'shrapnelSatchels' | 'nightshadeToxins' | 'spyNetwork', faction: number): boolean {
        const state = faction === 0 ? GlobalEspionageTech.player : GlobalEspionageTech.ai;
        if (state[techId]) return false;

        const cfg = GameConfig.costs.upgrades[techId] as { gold?: number, wood?: number, stone?: number } | undefined;
        if (!cfg) return false;

        if (faction === 0) {
            if (this.game.resources < (cfg.gold || 0) || this.game.wood < (cfg.wood || 0) || this.game.stone < (cfg.stone || 0)) {
                return false;
            }
            this.game.resources -= cfg.gold || 0;
            this.game.wood -= cfg.wood || 0;
            this.game.stone -= cfg.stone || 0;
        } else {
            if (this.game.aiResources < (cfg.gold || 0) || this.game.aiWood < (cfg.wood || 0) || this.game.aiStone < (cfg.stone || 0)) {
                return false;
            }
            this.game.aiResources -= cfg.gold || 0;
            this.game.aiWood -= cfg.wood || 0;
            this.game.aiStone -= cfg.stone || 0;
        }

        state[techId] = true;
        this.game.audio.playSpatial('build', 0, 0, 0, 0);
        this.game.renderManager.spawnDamageText((-this.game.camera.x + window.innerWidth / 2) / this.game.camera.scale, (-this.game.camera.y + window.innerHeight / 2) / this.game.camera.scale - 80, `🔬 Espionage Researched: ${techId.toUpperCase()}`, false, 0xa855f7);
        return true;
    }

    public isDisguised(id: number): boolean {
        return EspionageState.isDisguised[id] === 1;
    }

    public getInfiltratorSiphonCooldown(id: number): number {
        return EspionageState.goldSiphonCooldown[id] || 0;
    }

    public getInfiltratorPoisonCooldown(id: number): number {
        return EspionageState.poisonWellCooldown[id] || 0;
    }

    public getSaboteurSatchelCooldown(id: number): number {
        return EspionageState.satchelCooldown[id] || 0;
    }

    public getSaboteurSabotageCooldown(id: number): number {
        return EspionageState.sabotageQueueCooldown[id] || 0;
    }

    public getSaboteurBriberyCooldown(id: number): number {
        return EspionageState.briberyCooldown[id] || 0;
    }
}
