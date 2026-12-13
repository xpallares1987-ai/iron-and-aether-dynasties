import { simulationRandom } from '../core/DeterministicRandom';
import type { UpgradeTechName } from '../config/CommandAllowlists';
import type { Game } from '../Game';
import type { CombatManager } from '../managers/CombatManager';
import { GameConfig } from '../config/GameConfig';
import {
    UnitType, Transform, Combat, Masks, ComponentMask, Faction, MAX_ENTITIES
} from '../ecs/Components';

/** Technology names (the runtime list lives in CommandAllowlists). */
export type UpgradeTechType = UpgradeTechName;

export class TechManager {
    private game: Game;
    private combatManager: CombatManager;

    constructor(game: Game, combatManager: CombatManager) {
        this.game = game;
        this.combatManager = combatManager;
    }

    public upgradeTower(id: number, toType: 'CannonTower' | 'MagicTower' | 'GuardTower'): void {
        const cost = toType === 'CannonTower'
            ? GameConfig.costs.upgrades.cannonTower
            : (toType === 'MagicTower' ? GameConfig.costs.upgrades.magicTower : GameConfig.costs.upgrades.guardTower);
        if (this.game.resources >= cost.gold && this.game.wood >= cost.wood && this.game.stone >= cost.stone) {
            this.game.resources -= cost.gold;
            this.game.wood -= cost.wood;
            this.game.stone -= cost.stone;
            this.applyTowerUpgrade(id, toType);
        }
    }

    /** Turns a tower into one of its upgrades; the caller has already paid. */
    public applyTowerUpgrade(id: number, toType: 'CannonTower' | 'MagicTower' | 'GuardTower'): void {
        UnitType[id] = toType === 'CannonTower' ? 22 : (toType === 'MagicTower' ? 23 : 45);
        this.combatManager.initCombatTypes(id, UnitType[id]);
        Combat.maxHp[id] += 600;
        Combat.hp[id] += 600;
        Combat.damage[id] = toType === 'CannonTower' ? 40 : (toType === 'MagicTower' ? 15 : 28);
        Combat.attackRange[id] = toType === 'CannonTower' ? 120 : (toType === 'MagicTower' ? 150 : 210);

        this.combatManager.spawnParticle(Transform.x[id], Transform.y[id], 0xffff00, 4, 1.0, 0, -50);
        this.game.audio.playSpatial('hit', 0, 0, 0, 0);
    }

    public researchUpgrade(type: UpgradeTechType, sourceId?: number): void {
        let cost: { gold: number; wood: number };
        if (type === 'OrcCleave' || type === 'HumanDefend') { cost = { gold: 150, wood: 100 }; }
        else if (type === 'OrcEnsnare' || type === 'HumanLongbows') { cost = { gold: 200, wood: 150 }; }
        else if (type === 'GuardTower') { cost = { gold: 100, wood: 120 }; }
        else if (type === 'ImprovedHarvesting') { cost = { gold: 150, wood: 80 }; }
        else if (type === 'ReinforcedMasonry') { cost = { gold: 180, wood: 140 }; }
        else if (type === 'SpikedBarricades') { cost = { gold: 120, wood: 100 }; }
        else if (type === 'Gunpowder') { cost = { gold: 200, wood: 150 }; }
        else if (type === 'BurningArrows') { cost = { gold: 175, wood: 125 }; }
        else if (type === 'NavalArmor') { cost = { gold: 160, wood: 130 }; }
        else if (type === 'HeavyBroadsides') { cost = { gold: 220, wood: 160 }; }
        else if (type === 'ArrowSlits') { cost = { gold: 140, wood: 100 }; }
        else { cost = this.game.getUpgradeCost(type as any); }

        if (this.game.resources >= cost.gold && this.game.wood >= cost.wood) {
            this.game.resources -= cost.gold;
            this.game.wood -= cost.wood;

            if (type === 'Melee') this.game.upgradeMelee += 1;
            else if (type === 'Ranged') this.game.upgradeRanged += 1;
            else if (type === 'OrcCleave') this.game.upgradeOrcCleave = true;
            else if (type === 'OrcEnsnare') this.game.upgradeOrcEnsnare = true;
            else if (type === 'HumanDefend') this.game.upgradeHumanDefend = true;
            else if (type === 'GuardTower') this.game.upgradeGuardTower = true;
            else if (type === 'ImprovedHarvesting') this.game.upgradeImprovedHarvesting = true;
            else if (type === 'SpikedBarricades') this.game.upgradeSpikedBarricades = true;
            else if (type === 'Gunpowder') this.game.upgradeGunpowder = true;
            else if (type === 'BurningArrows') this.game.upgradeBurningArrows = true;
            else if (type === 'HeavyBroadsides') this.game.upgradeHeavyBroadsides = true;
            else if (type === 'ArrowSlits') this.game.upgradeArrowSlits = true;
            else if (type === 'ReinforcedMasonry') {
                this.game.upgradeReinforcedMasonry = true;
                // Add +400 max HP and heal friendly structures
                for (let i = 0; i < MAX_ENTITIES; i++) {
                    if ((Masks[i] & ComponentMask.Combat) !== 0 && Faction[i] === 0) {
                        const u = UnitType[i];
                        if (u === 4 || u === 5 || u === 7 || u === 9 || u === 10 || u === 11 || u === 22 || u === 23 || u === 29 || u === 30 || u === 31 || u === 32 || u === 45 || u === 46 || u === 51 || u === 52) {
                            Combat.maxHp[i] += 400;
                            Combat.hp[i] += 400;
                        }
                    }
                }
            }
            else if (type === 'NavalArmor') {
                this.game.upgradeNavalArmor = true;
                for (let i = 0; i < MAX_ENTITIES; i++) {
                    if ((Masks[i] & ComponentMask.Combat) !== 0 && Faction[i] === 0) {
                        const u = UnitType[i];
                        if (u === 47 || u === 48 || u === 49) {
                            Combat.maxHp[i] += 200;
                            Combat.hp[i] += 200;
                        }
                    }
                }
            }
            else if (type === 'HumanLongbows') {
                this.game.upgradeHumanLongbows = true;
                // Increase attack range for existing Human Archers
                for (let i = 0; i < MAX_ENTITIES; i++) {
                    if ((Masks[i] & ComponentMask.Combat) !== 0 && Faction[i] === 0 && UnitType[i] === 2 && this.game.playerFaction === 'Humans') {
                        Combat.attackRange[i] = 180;
                    }
                }
            }
            else if (type === 'Armor') {
                this.game.upgradeArmor += 10;
                for (let i = 0; i < MAX_ENTITIES; i++) {
                    if ((Masks[i] & ComponentMask.Combat) !== 0 && Faction[i] === 0) {
                        if (UnitType[i] !== 4 && UnitType[i] !== 5 && UnitType[i] !== 7 && UnitType[i] !== 9 && UnitType[i] !== 10 && UnitType[i] !== 11 && UnitType[i] !== 45 && UnitType[i] !== 46) {
                            Combat.maxHp[i] += 10;
                            Combat.hp[i] += 10;
                        }
                    }
                }
            }
            this.game.audio.playSpatial('hit', 0, 0, 0, 0); // Temporary global sound
            if (sourceId !== undefined && (Masks[sourceId] & ComponentMask.Transform) !== 0) {
                const sx = Transform.x[sourceId];
                const sy = Transform.y[sourceId];
                for (let p = 0; p < 20; p++) {
                    this.combatManager.spawnParticle(sx, sy, 0xffff00, 4, 1.0, (simulationRandom() - 0.5) * 100, -50 - simulationRandom() * 100);
                }
                this.game.renderManager.spawnDamageText(sx, sy, 'Upgrade Complete!', false, 0xffd700);
            }
        }
    }
}
