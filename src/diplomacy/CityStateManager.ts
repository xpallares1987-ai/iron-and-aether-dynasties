import { simulationRandom } from '../core/DeterministicRandom';
import { MAX_ENTITIES } from '../core/Constants';
import type { Game } from '../Game';
import type { CombatManager } from '../managers/CombatManager';
import {
    Masks, ComponentMask, Transform, Render, Combat, Faction,
    UnitType, Selected, Squad, CityStates, type CityStateData,
    MajorDiplomacy, ActiveCallToArmsSquads
} from '../ecs/Components';

/** A city-state can only be forced once combat has weakened it to this HP share. */
export const CITY_STATE_FORCE_HP_FRACTION = 0.25;
/** The conqueror must have a living combat unit this close to force it. */
export const CITY_STATE_FORCE_RANGE = 300;

export class CityStateManager {
    private game: Game;
    private combatManager: CombatManager;

    constructor(game: Game, combatManager: CombatManager) {
        this.game = game;
        this.combatManager = combatManager;
    }

    public spawnCityStateStronghold(type: 'centaur' | 'goblin' | 'troll', x: number, y: number): number {
        const id = this.game.ecs.createEntity(ComponentMask.Transform | ComponentMask.Render | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected);
        Transform.x[id] = x;
        Transform.y[id] = y;
        Transform.prevX[id] = x;
        Transform.prevY[id] = y;
        Render.radius[id] = 26;
        Faction[id] = 2; // Neutral Minor Faction
        UnitType[id] = type === 'centaur' ? 149 : (type === 'goblin' ? 150 : 151);
        Selected[id] = 0;
        Combat.hp[id] = 1600;
        Combat.maxHp[id] = 1600;
        Combat.damage[id] = 18;
        Combat.attackRange[id] = 120;
        Combat.attackCooldown[id] = 0;
        this.combatManager.initCombatTypes(id, UnitType[id]);

        const cNames: Record<string, string> = {
            'centaur': 'Centaur Clan of the Steppes',
            'goblin': 'Gearling Free-City of Brassport',
            'troll': 'Dun Algaz Frost Troll Enclave'
        };

        const csData: CityStateData = {
            id,
            type,
            name: cNames[type] || 'Neutral City-State',
            playerInfluence: 15,
            aiInfluence: 15,
            suzerain: -1,
            isPuppet: false,
            isRazed: false,
            callToArmsCooldown: 0,
            tradeTributeTimer: 45,
            questTargetCampId: -1,
            questRewardClaimed: false,
            x,
            y
        };
        CityStates.push(csData);
        return id;
    }

    public spawnCentaurOutrider(faction: number, x: number, y: number): number {
        const id = this.game.ecs.createEntity(ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected | ComponentMask.Squad);
        Transform.x[id] = x;
        Transform.y[id] = y;
        Transform.prevX[id] = x;
        Transform.prevY[id] = y;
        Render.radius[id] = 13;
        Faction[id] = faction;
        UnitType[id] = 152; // Centaur Outrider
        Selected[id] = 0;
        Combat.hp[id] = 580;
        Combat.maxHp[id] = 580;
        Combat.damage[id] = 26;
        Combat.attackRange[id] = 24;
        Combat.attackCooldown[id] = 0;
        this.combatManager.initCombatTypes(id, UnitType[id]);
        return id;
    }

    public spawnGearlingRocketeer(faction: number, x: number, y: number): number {
        const id = this.game.ecs.createEntity(ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected | ComponentMask.Squad);
        Transform.x[id] = x;
        Transform.y[id] = y;
        Transform.prevX[id] = x;
        Transform.prevY[id] = y;
        Render.radius[id] = 10;
        Faction[id] = faction;
        UnitType[id] = 153; // Gearling Rocketeer
        Selected[id] = 0;
        Combat.hp[id] = 380;
        Combat.maxHp[id] = 380;
        Combat.damage[id] = 32;
        Combat.attackRange[id] = 180;
        Combat.attackCooldown[id] = 0;
        this.combatManager.initCombatTypes(id, UnitType[id]);
        return id;
    }

    public spawnTrollIceBerserker(faction: number, x: number, y: number): number {
        const id = this.game.ecs.createEntity(ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected | ComponentMask.Squad);
        Transform.x[id] = x;
        Transform.y[id] = y;
        Transform.prevX[id] = x;
        Transform.prevY[id] = y;
        Render.radius[id] = 12;
        Faction[id] = faction;
        UnitType[id] = 154; // Troll Ice-Berserker
        Selected[id] = 0;
        Combat.hp[id] = 620;
        Combat.maxHp[id] = 620;
        Combat.damage[id] = 30;
        Combat.attackRange[id] = 20;
        Combat.attackCooldown[id] = 0;
        this.combatManager.initCombatTypes(id, UnitType[id]);
        return id;
    }

    public getCityStateByEntityId(entityId: number): CityStateData | undefined {
        return CityStates.find(cs => cs.id === entityId && !cs.isRazed);
    }

    public sendCityStateGoldTribute(entityId: number, faction: number): boolean {
        const cs = this.getCityStateByEntityId(entityId);
        if (!cs) return false;

        const cost = 100;
        if (faction === 0) {
            if (this.game.resources < cost) return false;
            this.game.resources -= cost;
            cs.playerInfluence = Math.min(100, cs.playerInfluence + 25);
            this.game.renderManager.spawnDamageText(cs.x, cs.y - 30, `💰 TRIBUTE SENT! (+25 Influence: ${cs.playerInfluence}/100)`, true, 0xfacc15);
        } else {
            if (this.game.aiResources < cost) return false;
            this.game.aiResources -= cost;
            cs.aiInfluence = Math.min(100, cs.aiInfluence + 25);
        }

        this.updateCityStateSuzerain(cs);
        this.game.audio.playSpatial('build', cs.x, cs.y, 0, 0);
        return true;
    }

    public sendCityStateMaterialTribute(entityId: number, faction: number): boolean {
        const cs = this.getCityStateByEntityId(entityId);
        if (!cs) return false;

        const woodCost = 100;
        const stoneCost = 50;
        if (faction === 0) {
            if (this.game.wood < woodCost || this.game.stone < stoneCost) return false;
            this.game.wood -= woodCost;
            this.game.stone -= stoneCost;
            cs.playerInfluence = Math.min(100, cs.playerInfluence + 25);
            this.game.renderManager.spawnDamageText(cs.x, cs.y - 30, `🪵 MATERIALS DELIVERED! (+25 Influence: ${cs.playerInfluence}/100)`, true, 0x10b981);
        } else {
            if (this.game.aiWood < woodCost || this.game.aiStone < stoneCost) return false;
            this.game.aiWood -= woodCost;
            this.game.aiStone -= stoneCost;
            cs.aiInfluence = Math.min(100, cs.aiInfluence + 25);
        }

        this.updateCityStateSuzerain(cs);
        this.game.audio.playSpatial('build', cs.x, cs.y, 0, 0);
        return true;
    }

    public updateCityStateSuzerain(cs: CityStateData): void {
        if (cs.isPuppet || cs.isRazed) return;
        const prevSuzerain = cs.suzerain;

        if (cs.playerInfluence >= 70 && cs.playerInfluence > cs.aiInfluence + 10) {
            cs.suzerain = 0; // Player Suzerain
        } else if (cs.aiInfluence >= 70 && cs.aiInfluence > cs.playerInfluence + 10) {
            cs.suzerain = 1; // AI Suzerain
        } else {
            cs.suzerain = -1; // Contested / Autonomous
        }

        if (cs.suzerain !== prevSuzerain) {
            const title = cs.suzerain === 0 ? '👑 YOU ARE NOW SUZERAIN OF ' : (cs.suzerain === 1 ? '⚠️ ENEMY AI BECAME SUZERAIN OF ' : '🕊️ LOST SUZERAINTY OVER ');
            const col = cs.suzerain === 0 ? 0x10b981 : (cs.suzerain === 1 ? 0xef4444 : 0x94a3b8);
            this.game.renderManager.spawnDamageText((-this.game.camera.x + window.innerWidth / 2) / this.game.camera.scale, (-this.game.camera.y + window.innerHeight / 2) / this.game.camera.scale - 90, `${title}${cs.name.toUpperCase()}`, false, col);
            this.game.audio.playSpatial('alert', cs.x, cs.y, 0, 0);
        }
    }

    public callCityStateToArms(entityId: number, faction: number): boolean {
        const cs = this.getCityStateByEntityId(entityId);
        if (!cs || cs.suzerain !== faction || cs.callToArmsCooldown > 0) return false;

        cs.callToArmsCooldown = 60; // 60s cooldown

        const targetBase = faction === 0 ? this.game.mapManager.enemyBase : this.game.mapManager.playerBase;
        const unitIds: number[] = [];

        for (let i = 0; i < 4; i++) {
            const offsetX = (simulationRandom() - 0.5) * 40;
            const offsetY = (simulationRandom() - 0.5) * 40;
            let uId = -1;
            if (cs.type === 'centaur') {
                uId = this.spawnCentaurOutrider(faction, cs.x + offsetX, cs.y + offsetY);
            } else if (cs.type === 'goblin') {
                uId = this.spawnGearlingRocketeer(faction, cs.x + offsetX, cs.y + offsetY);
            } else {
                uId = this.spawnTrollIceBerserker(faction, cs.x + offsetX, cs.y + offsetY);
            }
            if (uId !== -1) {
                unitIds.push(uId);
                Squad[uId] = faction === 0 ? 0 : 10;
            }
        }

        ActiveCallToArmsSquads.push({
            id: cs.id,
            faction,
            unitIds,
            targetX: targetBase.x,
            targetY: targetBase.y,
            timer: 90
        });

        this.game.effectManager.addShockwave(cs.x, cs.y, 100, 0xfacc15, 0.8, 6, 0.4);
        this.game.renderManager.spawnDamageText(cs.x, cs.y - 30, `⚔️ ${cs.name.toUpperCase()} CALLED TO ARMS! (4 Troops Marching)`, true, 0xfacc15);
        this.game.audio.playSpatial('alert', cs.x, cs.y, 0, 0);
        return true;
    }

    /**
     * Shared preconditions for forcing a city-state, checked at lockstep
     * execution (not only in the UI): it must be alive, weakened to
     * CITY_STATE_FORCE_HP_FRACTION of its HP, and the conqueror must have a
     * living combat unit nearby. Without this, raze/subjugate were free
     * instant actions from turn 2.
     */
    private canForceCityState(cs: CityStateData, entityId: number, conquerorFaction: number): boolean {
        if (conquerorFaction !== 0 && conquerorFaction !== 1) return false;
        if (cs.isRazed) return false;
        const hp = Combat.hp[entityId];
        const maxHp = Combat.maxHp[entityId];
        if (!(hp > 0) || !(maxHp > 0) || hp > maxHp * CITY_STATE_FORCE_HP_FRACTION) return false;
        const rangeSq = CITY_STATE_FORCE_RANGE * CITY_STATE_FORCE_RANGE;
        for (let i = 0; i < MAX_ENTITIES; i++) {
            if (i === entityId) continue;
            if ((Masks[i] & ComponentMask.Transform) === 0 || (Masks[i] & ComponentMask.Combat) === 0) continue;
            if (Faction[i] !== conquerorFaction || Combat.hp[i] <= 0 || Combat.damage[i] <= 0) continue;
            if (UnitType[i] === 1) continue; // workers alone cannot force a city-state
            const dx = Transform.x[i] - cs.x;
            const dy = Transform.y[i] - cs.y;
            if (dx * dx + dy * dy <= rangeSq) return true;
        }
        return false;
    }

    public subjugateCityState(entityId: number, conquerorFaction: number): boolean {
        const cs = this.getCityStateByEntityId(entityId);
        if (!cs || cs.isPuppet) return false;
        if (!this.canForceCityState(cs, entityId, conquerorFaction)) return false;

        cs.isPuppet = true;
        cs.suzerain = conquerorFaction;
        if (conquerorFaction === 0) {
            cs.playerInfluence = 50;
            cs.aiInfluence = 0;
        } else {
            cs.aiInfluence = 50;
            cs.playerInfluence = 0;
        }

        Combat.hp[entityId] = 800;
        Combat.maxHp[entityId] = 1600;
        this.game.effectManager.addShockwave(cs.x, cs.y, 120, 0x3b82f6, 0.8, 8, 0.4);
        this.game.renderManager.spawnDamageText(cs.x, cs.y - 35, `⛓️ ${cs.name.toUpperCase()} FORCIBLY SUBJUGATED AS PUPPET!`, true, 0x38bdf8);
        return true;
    }

    public razeCityState(entityId: number, conquerorFaction: number): boolean {
        const cs = this.getCityStateByEntityId(entityId);
        if (!cs) return false;
        if (cs.isPuppet && cs.suzerain === conquerorFaction) return false;
        if (!this.canForceCityState(cs, entityId, conquerorFaction)) return false;

        cs.isRazed = true;
        cs.suzerain = -1;

        if (conquerorFaction === 0) {
            this.game.resources += 500;
            this.game.wood += 400;
            this.game.stone += 200;
            this.game.renderManager.spawnDamageText(cs.x, cs.y - 40, '🔥 RAZED & PLUNDERED! (+500 Gold, +400 Wood, +200 Stone)', true, 0xef4444);
        } else {
            this.game.aiResources += 500;
            this.game.aiWood += 400;
            this.game.aiStone += 200;
        }

        this.game.destroyEntity(entityId);
        return true;
    }

    public proposeNonAggressionPact(proposingFaction: number): boolean {
        if (MajorDiplomacy.napTimer > 0 || MajorDiplomacy.napCooldown > 0) return false;

        const cost = 100;
        if (proposingFaction === 0) {
            if (this.game.resources < cost) return false;
            this.game.resources -= cost;
            MajorDiplomacy.napTimer = 120; // 120s peace treaty
            MajorDiplomacy.napCooldown = 60;
            MajorDiplomacy.aiRelation = Math.min(100, MajorDiplomacy.aiRelation + 30);
            this.game.renderManager.spawnDamageText((-this.game.camera.x + window.innerWidth / 2) / this.game.camera.scale, (-this.game.camera.y + window.innerHeight / 2) / this.game.camera.scale - 80, '🕊️ NON-AGGRESSION PACT SIGNED (120s Peace)', false, 0x38bdf8);
        }
        this.game.audio.playSpatial('heal', 0, 0, 0, 0);
        return true;
    }

    public breakNonAggressionPact(_faction?: number): boolean {
        if (MajorDiplomacy.napTimer <= 0) return false;
        MajorDiplomacy.napTimer = 0;
        MajorDiplomacy.isDishonored = true;
        MajorDiplomacy.aiRelation = -100;
        this.game.renderManager.spawnDamageText((-this.game.camera.x + window.innerWidth / 2) / this.game.camera.scale, (-this.game.camera.y + window.innerHeight / 2) / this.game.camera.scale - 80, '⚠️ TREATY BROKEN! DISHONORABLE BETRAYAL!', false, 0xef4444);
        this.game.audio.playSpatial('alert', 0, 0, 0, 0);
        return true;
    }

    public payExtortionTribute(faction: number): boolean {
        const demanded = MajorDiplomacy.tributeDemanded;
        if (demanded <= 0) return false;

        if (faction === 0) {
            if (this.game.resources < demanded) return false;
            this.game.resources -= demanded;
            this.game.aiResources += demanded;
            MajorDiplomacy.tributeDemanded = 0;
            MajorDiplomacy.tributeDemandTimer = 0;
            MajorDiplomacy.napTimer = Math.max(MajorDiplomacy.napTimer, 60); // 60s truce
            MajorDiplomacy.aiRelation = Math.min(100, MajorDiplomacy.aiRelation + 25);
            this.game.renderManager.spawnDamageText((-this.game.camera.x + window.innerWidth / 2) / this.game.camera.scale, (-this.game.camera.y + window.innerHeight / 2) / this.game.camera.scale - 80, `💰 EXTORTION TRIBUTE PAID (${demanded}g, 60s Truce)`, false, 0xfacc15);
        }
        return true;
    }

    public rejectExtortionTribute(_faction?: number): boolean {
        MajorDiplomacy.tributeDemanded = 0;
        MajorDiplomacy.tributeDemandTimer = 0;
        MajorDiplomacy.napTimer = 0;
        MajorDiplomacy.aiRelation = -100;
        this.game.renderManager.spawnDamageText((-this.game.camera.x + window.innerWidth / 2) / this.game.camera.scale, (-this.game.camera.y + window.innerHeight / 2) / this.game.camera.scale - 80, '⚔️ TRIBUTE REJECTED! ENEMY COMMENCES OFFENSIVE!', false, 0xef4444);
        return true;
    }

    public sendDiplomaticGift(fromFaction: number, _toFaction: number, amount: number): boolean {
        if (fromFaction === 0) {
            if (this.game.resources < amount) return false;
            this.game.resources -= amount;
            this.game.aiResources += amount;
            MajorDiplomacy.aiRelation = Math.min(100, MajorDiplomacy.aiRelation + Math.round(amount / 5));
            this.game.renderManager.spawnDamageText((-this.game.camera.x + window.innerWidth / 2) / this.game.camera.scale, (-this.game.camera.y + window.innerHeight / 2) / this.game.camera.scale - 80, `🎁 GIFT SENT (${amount}g, Relation: ${MajorDiplomacy.aiRelation})`, false, 0x10b981);
        }
        return true;
    }
}
