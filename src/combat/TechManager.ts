import { simulationRandom } from '../core/DeterministicRandom';
import type { UpgradeTechName } from '../config/CommandAllowlists';
import type { Game } from '../Game';
import type { CombatManager } from '../managers/CombatManager';
import { GameConfig } from '../config/GameConfig';
import { researchCost, recordResearch } from './TechState';
import {
    ActiveEntities, UnitType, Transform, Combat, Masks, ComponentMask, Faction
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
        if (this.game.spendFor(Faction[id], { gold: cost.gold, wood: cost.wood, stone: cost.stone })) {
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

    /**
     * Researches a technology for a faction (0 = host/player, 1 = guest or AI):
     * charges that faction's pools and applies the effect to its units only.
     * Returns whether the research happened.
     */
    public researchUpgrade(type: UpgradeTechType, sourceId?: number, faction: number = 0): boolean {
        if (faction !== 0 && faction !== 1) return false;
        const state = this.game.tech[faction];
        // One-off technologies are researched once.
        if (type !== 'Melee' && type !== 'Ranged' && type !== 'Armor' && state[type]) return false;
        const cost = researchCost(state, type);
        if (!this.game.spendFor(faction, cost)) return false;

        recordResearch(state, type);
        const race = faction === 0 ? this.game.playerFaction : this.game.aiFaction;
        const dense = ActiveEntities.dense;
        const activeCount = ActiveEntities.count;
        for (let k = 0; k < activeCount; k++) {
            const i = dense[k];
            if ((Masks[i] & ComponentMask.Combat) === 0 || Faction[i] !== faction) continue;
            const u = UnitType[i];
            if (type === 'ReinforcedMasonry') {
                // +400 max HP and heal on the faction's structures.
                if (u === 4 || u === 5 || u === 7 || u === 9 || u === 10 || u === 11 || u === 22 || u === 23 || u === 29 || u === 30 || u === 31 || u === 32 || u === 45 || u === 46 || u === 51 || u === 52) {
                    Combat.maxHp[i] += 400;
                    Combat.hp[i] += 400;
                }
            } else if (type === 'NavalArmor') {
                if (u === 47 || u === 48 || u === 49) {
                    Combat.maxHp[i] += 200;
                    Combat.hp[i] += 200;
                }
            } else if (type === 'HumanLongbows') {
                // Longer range for the faction's existing Human Archers.
                if (u === 2 && race === 'Humans') Combat.attackRange[i] = 180;
            } else if (type === 'Armor') {
                if (u !== 4 && u !== 5 && u !== 7 && u !== 9 && u !== 10 && u !== 11 && u !== 45 && u !== 46) {
                    Combat.maxHp[i] += 10;
                    Combat.hp[i] += 10;
                }
            } else {
                break; // the other technologies change no existing unit
            }
        }

        if (faction === this.game.localPlayerIndex) this.game.audio.playSpatial('hit', 0, 0, 0, 0);
        if (sourceId !== undefined && (Masks[sourceId] & ComponentMask.Transform) !== 0) {
            const sx = Transform.x[sourceId];
            const sy = Transform.y[sourceId];
            // Particles use simulationRandom, so every peer spawns them.
            for (let p = 0; p < 20; p++) {
                this.combatManager.spawnParticle(sx, sy, 0xffff00, 4, 1.0, (simulationRandom() - 0.5) * 100, -50 - simulationRandom() * 100);
            }
            if (faction === this.game.localPlayerIndex) {
                this.game.renderManager.spawnDamageText(sx, sy, 'Upgrade Complete!', false, 0xffd700);
            }
        }
        return true;
    }
}
