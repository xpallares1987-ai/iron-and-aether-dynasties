import { isBuildingType } from '../ecs/structureTypes';
import type { Game } from '../Game';
import type { CombatManager } from '../managers/CombatManager';
import { GameConfig } from '../config/GameConfig';
import {
    ActiveEntities, Masks, ComponentMask, Transform, Combat, Faction, UnitType, Render, Selected,
    HitFlashTimer, StatusEffects, EspionageState, ActiveSatchelCharges,
    PoisonedBuildings, GlobalEspionageTech, UnitLayer
} from '../ecs/Components';

export type EspionageTechId = 'deepCover' | 'shrapnelSatchels' | 'nightshadeToxins' | 'spyNetwork';

export interface EspionageTechMeta {
    id: EspionageTechId;
    label: string;
    shortDesc: string;
}

export const ESPIONAGE_TECH_META: readonly EspionageTechMeta[] = [
    { id: 'deepCover', label: 'Deep Cover', shortDesc: '+15 disguised speed & stealth' },
    { id: 'shrapnelSatchels', label: 'Shrapnel', shortDesc: '800 satchel dmg & 130px blast' },
    { id: 'nightshadeToxins', label: 'Nightshade', shortDesc: '24 DPS poisoned wells' },
    { id: 'spyNetwork', label: 'Spy Network', shortDesc: 'Expanded covert intel & detection' },
] as const;

export interface CovertOpsSummary {
    shadowGuildCount: number;
    primaryGuildPos: { x: number; y: number } | null;
    infiltratorCount: number;
    disguisedCount: number;
    unmaskedCount: number;
    firstUnmaskedId: number;
    firstUnmaskedPos: { x: number; y: number } | null;
    primaryInfiltratorId: number;
    primaryInfiltratorPos: { x: number; y: number } | null;
    saboteurCount: number;
    primarySaboteurId: number;
    primarySaboteurPos: { x: number; y: number } | null;
    readySiphonCount: number;
    readyPoisonCount: number;
    readySatchelCount: number;
    readySabotageCount: number;
    readyBribeCount: number;
    activeFriendlySatchels: number;
    nextFriendlySatchelTimer: number;
    incomingEnemySatchels: number;
    nearestEnemySatchelTimer: number;
    nearestEnemySatchelPos: { x: number; y: number } | null;
    activePoisonedBuildings: number;
    researchedTechs: {
        deepCover: boolean;
        shrapnelSatchels: boolean;
        nightshadeToxins: boolean;
        spyNetwork: boolean;
    };
    researchedCount: number;
}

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
            id: this.game.nextSimId(),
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
        const isBuilding = isBuildingType(uType) || uType === 130 || uType === 139 || uType === 141 || uType === 145;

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

    public researchEspionageTech(techId: EspionageTechId, faction: number): boolean {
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
        const winW = typeof window !== 'undefined' ? window.innerWidth : 1280;
        const winH = typeof window !== 'undefined' ? window.innerHeight : 720;
        const scale = Math.max(0.1, this.game.camera?.scale || 1);
        const camX = this.game.camera?.x || 0;
        const camY = this.game.camera?.y || 0;
        this.game.renderManager.spawnDamageText((-camX + winW / 2) / scale, (-camY + winH / 2) / scale - 80, `🔬 Espionage Researched: ${techId.toUpperCase()}`, false, 0xa855f7);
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

    /** Collects live espionage, sabotage, counter-intel, and doctrine telemetry for a faction. */
    public getCovertOpsSummary(faction: number): CovertOpsSummary {
        let shadowGuildCount = 0;
        let primaryGuildPos: { x: number; y: number } | null = null;
        let infiltratorCount = 0;
        let disguisedCount = 0;
        let unmaskedCount = 0;
        let firstUnmaskedId = -1;
        let firstUnmaskedPos: { x: number; y: number } | null = null;
        let primaryInfiltratorId = -1;
        let primaryInfiltratorPos: { x: number; y: number } | null = null;
        let saboteurCount = 0;
        let primarySaboteurId = -1;
        let primarySaboteurPos: { x: number; y: number } | null = null;
        let readySiphonCount = 0;
        let readyPoisonCount = 0;
        let readySatchelCount = 0;
        let readySabotageCount = 0;
        let readyBribeCount = 0;

        const dense = ActiveEntities.dense;
        const count = ActiveEntities.count;
        for (let idx = 0; idx < count; idx++) {
            const i = dense[idx];
            if (Masks[i] === 0 || Faction[i] !== faction || Combat.hp[i] <= 0) continue;
            const uType = UnitType[i];
            if (uType === 148) {
                shadowGuildCount++;
                if (!primaryGuildPos) {
                    primaryGuildPos = { x: Transform.x[i], y: Transform.y[i] };
                }
            } else if (uType === 146) {
                infiltratorCount++;
                if (EspionageState.isDisguised[i] === 1) disguisedCount++;
                if (EspionageState.isUnmasked[i] === 1) {
                    unmaskedCount++;
                    if (firstUnmaskedId === -1) {
                        firstUnmaskedId = i;
                        firstUnmaskedPos = { x: Transform.x[i], y: Transform.y[i] };
                    }
                }
                if ((EspionageState.goldSiphonCooldown[i] || 0) <= 0) readySiphonCount++;
                if ((EspionageState.poisonWellCooldown[i] || 0) <= 0) readyPoisonCount++;
                if (primaryInfiltratorId === -1) {
                    primaryInfiltratorId = i;
                    primaryInfiltratorPos = { x: Transform.x[i], y: Transform.y[i] };
                }
            } else if (uType === 147) {
                saboteurCount++;
                if ((EspionageState.satchelCooldown[i] || 0) <= 0) readySatchelCount++;
                if ((EspionageState.sabotageQueueCooldown[i] || 0) <= 0) readySabotageCount++;
                if ((EspionageState.briberyCooldown[i] || 0) <= 0) readyBribeCount++;
                if (primarySaboteurId === -1) {
                    primarySaboteurId = i;
                    primarySaboteurPos = { x: Transform.x[i], y: Transform.y[i] };
                }
            }
        }

        let activeFriendlySatchels = 0;
        let nextFriendlySatchelTimer = 0;
        let incomingEnemySatchels = 0;
        let nearestEnemySatchelTimer = 0;
        let nearestEnemySatchelPos: { x: number; y: number } | null = null;

        for (const charge of ActiveSatchelCharges) {
            if (charge.faction === faction) {
                activeFriendlySatchels++;
                if (nextFriendlySatchelTimer === 0 || charge.timer < nextFriendlySatchelTimer) {
                    nextFriendlySatchelTimer = charge.timer;
                }
            } else {
                incomingEnemySatchels++;
                if (nearestEnemySatchelTimer === 0 || charge.timer < nearestEnemySatchelTimer) {
                    nearestEnemySatchelTimer = charge.timer;
                    nearestEnemySatchelPos = { x: charge.x, y: charge.y };
                }
            }
        }

        let activePoisonedBuildings = 0;
        for (const pb of PoisonedBuildings) {
            if (pb.faction === faction && pb.timer > 0) {
                activePoisonedBuildings++;
            }
        }

        const techState = faction === 0 ? GlobalEspionageTech.player : GlobalEspionageTech.ai;
        const researchedTechs = {
            deepCover: Boolean(techState.deepCover),
            shrapnelSatchels: Boolean(techState.shrapnelSatchels),
            nightshadeToxins: Boolean(techState.nightshadeToxins),
            spyNetwork: Boolean(techState.spyNetwork),
        };
        const researchedCount =
            (researchedTechs.deepCover ? 1 : 0) +
            (researchedTechs.shrapnelSatchels ? 1 : 0) +
            (researchedTechs.nightshadeToxins ? 1 : 0) +
            (researchedTechs.spyNetwork ? 1 : 0);

        return {
            shadowGuildCount,
            primaryGuildPos,
            infiltratorCount,
            disguisedCount,
            unmaskedCount,
            firstUnmaskedId,
            firstUnmaskedPos,
            primaryInfiltratorId,
            primaryInfiltratorPos,
            saboteurCount,
            primarySaboteurId,
            primarySaboteurPos,
            readySiphonCount,
            readyPoisonCount,
            readySatchelCount,
            readySabotageCount,
            readyBribeCount,
            activeFriendlySatchels,
            nextFriendlySatchelTimer,
            incomingEnemySatchels,
            nearestEnemySatchelTimer,
            nearestEnemySatchelPos,
            activePoisonedBuildings,
            researchedTechs,
            researchedCount,
        };
    }

    /** Masks or drops worker disguise on all living Shadow Infiltrators of `faction`. */
    public setAllDisguised(faction: number, disguised: boolean): number {
        let changed = 0;
        const targetFlag = disguised ? 1 : 0;
        const dense = ActiveEntities.dense;
        const count = ActiveEntities.count;
        for (let idx = 0; idx < count; idx++) {
            const i = dense[idx];
            if (Masks[i] === 0 || Faction[i] !== faction || UnitType[i] !== 146 || Combat.hp[i] <= 0) continue;
            if (EspionageState.isDisguised[i] !== targetFlag) {
                this.toggleWorkerDisguise(i);
                changed++;
            }
        }
        return changed;
    }

    /**
     * Orders in-range Shadow Infiltrators and Master Saboteurs of `faction` to immediately
     * execute their highest-priority ready covert action on nearby enemy structures.
     */
    public executeOpportunisticOps(faction: number): number {
        let executed = 0;
        const enemyBuildings: number[] = [];
        const infiltrators: number[] = [];
        const saboteurs: number[] = [];

        const dense = ActiveEntities.dense;
        const count = ActiveEntities.count;
        for (let idx = 0; idx < count; idx++) {
            const i = dense[idx];
            if (Masks[i] === 0 || Combat.hp[i] <= 0) continue;
            const fac = Faction[i];
            const uType = UnitType[i];
            if (fac === faction) {
                if (uType === 146) infiltrators.push(i);
                else if (uType === 147) saboteurs.push(i);
            } else if (fac === 0 || fac === 1) {
                if (isBuildingType(uType) || uType === 141 || uType === 145 || uType === 148) {
                    enemyBuildings.push(i);
                }
            }
        }

        const findNearestEnemyBuilding = (ax: number, ay: number, maxRange: number): number => {
            let bestId = -1;
            let bestDistSq = maxRange * maxRange;
            for (const bId of enemyBuildings) {
                if (Masks[bId] === 0 || Combat.hp[bId] <= 0) continue;
                const dSq = (Transform.x[bId] - ax) ** 2 + (Transform.y[bId] - ay) ** 2;
                if (dSq <= bestDistSq) {
                    bestDistSq = dSq;
                    bestId = bId;
                }
            }
            return bestId;
        };

        for (const infId of infiltrators) {
            const targetId = findNearestEnemyBuilding(Transform.x[infId], Transform.y[infId], 90);
            if (targetId === -1) continue;
            if ((EspionageState.goldSiphonCooldown[infId] || 0) <= 0) {
                this.siphonGoldVault(infId, targetId);
                executed++;
            } else if ((EspionageState.poisonWellCooldown[infId] || 0) <= 0) {
                this.poisonWell(infId, targetId);
                executed++;
            }
        }

        for (const sabId of saboteurs) {
            const targetId = findNearestEnemyBuilding(Transform.x[sabId], Transform.y[sabId], 85);
            if (targetId === -1) continue;
            if ((EspionageState.satchelCooldown[sabId] || 0) <= 0) {
                this.plantSatchelCharge(sabId, targetId);
                executed++;
            } else if ((EspionageState.sabotageQueueCooldown[sabId] || 0) <= 0) {
                this.sabotageProductionQueue(sabId, targetId);
                executed++;
            }
        }

        return executed;
    }
}
