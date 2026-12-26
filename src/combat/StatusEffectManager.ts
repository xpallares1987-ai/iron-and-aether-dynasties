import type { Game } from '../Game';
import type { CombatManager } from '../managers/CombatManager';
import {
    ActiveEntities, Masks, ComponentMask, Transform, Combat, Faction, UnitType,
    StatusEffects
} from '../ecs/Components';

export class StatusEffectManager {
    private game: Game;
    private combatManager: CombatManager;

    constructor(game: Game, combatManager: CombatManager) {
        this.game = game;
        this.combatManager = combatManager;
    }

    public toggleStoneshrikeStoneForm(id: number): void {
        if (UnitType[id] === 62) {
            if (StatusEffects.stoneForm[id] === 0) {
                StatusEffects.stoneForm[id] = 1;
                Transform.z[id] = 0;
                Combat.damage[id] = 0;
                this.game.effectManager.spawnParticle(Transform.x[id], Transform.y[id], 0x94a3b8, 6, 0.8, 0, -20);
                this.game.renderManager.spawnDamageText(Transform.x[id], Transform.y[id], 'Stone Form!', false, 0x94a3b8);
            } else {
                StatusEffects.stoneForm[id] = 0;
                Transform.z[id] = 25;
                Combat.damage[id] = 24;
                this.game.effectManager.spawnParticle(Transform.x[id], Transform.y[id], 0xa855f7, 5, 0.6, 0, -20);
                this.game.renderManager.spawnDamageText(Transform.x[id], Transform.y[id], 'Take Flight!', false, 0x38bdf8);
            }
        }
    }

    public toggleTurtleSubmerge(id: number): void {
        if (UnitType[id] === 60) {
            if (StatusEffects.submerged[id] === 0) {
                StatusEffects.submerged[id] = 1;
                this.game.effectManager.spawnParticle(Transform.x[id], Transform.y[id], 0x0284c7, 6, 0.8, 0, -10);
                this.game.renderManager.spawnDamageText(Transform.x[id], Transform.y[id], 'Submerged!', false, 0x0284c7);
            } else {
                StatusEffects.submerged[id] = 0;
                this.game.effectManager.spawnParticle(Transform.x[id], Transform.y[id], 0x22c55e, 5, 0.6, 0, -10);
                this.game.renderManager.spawnDamageText(Transform.x[id], Transform.y[id], 'Surfaced!', false, 0x22c55e);
            }
        }
    }

    public toggleTreeRoot(treeId: number): void {
        const u = UnitType[treeId];
        if (u === 5 || u === 80 || u === 81) {
            if (StatusEffects.uprooted[treeId] === 0) {
                StatusEffects.uprooted[treeId] = 1;
                Combat.damage[treeId] = u === 81 ? 55 : (u === 80 ? 45 : 35);
                Combat.attackRange[treeId] = 25;
                Combat.attackCooldown[treeId] = 1.6;
                this.game.effectManager.spawnParticle(Transform.x[treeId], Transform.y[treeId], 0x22c55e, 6, 1.0, 0, -30);
                this.game.renderManager.spawnDamageText(Transform.x[treeId], Transform.y[treeId], 'Uprooted!', false, 0x22c55e);
            } else {
                StatusEffects.uprooted[treeId] = 0;
                Combat.damage[treeId] = 0;
                Combat.attackRange[treeId] = 0;
                this.game.effectManager.spawnParticle(Transform.x[treeId], Transform.y[treeId], 0x15803d, 6, 1.0, 0, -30);
                this.game.renderManager.spawnDamageText(Transform.x[treeId], Transform.y[treeId], 'Rooted!', false, 0x15803d);
            }
        }
    }

    public callToArms(baseId: number): void {
        const bx = Transform.x[baseId];
        const by = Transform.y[baseId];
        const fac = Faction[baseId];
        let count = 0;
        const dense = ActiveEntities.dense;
        const activeCount = ActiveEntities.count;
        for (let k = 0; k < activeCount; k++) {
            const i = dense[k];
            if ((Masks[i] & ComponentMask.Faction) !== 0 && Faction[i] === fac && UnitType[i] === 1) {
                const d2 = (Transform.x[i] - bx) ** 2 + (Transform.y[i] - by) ** 2;
                if (d2 < 350 * 350) {
                    UnitType[i] = 82; // Convert to Militia
                    this.combatManager.initCombatTypes(i, 82);
                    Combat.damage[i] = 14;
                    Combat.hp[i] = Math.min(220, Combat.hp[i] + 100);
                    Combat.maxHp[i] = 220;
                    StatusEffects.militiaTimer[i] = 45.0;
                    this.game.effectManager.spawnParticle(Transform.x[i], Transform.y[i], 0x3b82f6, 4, 0.8, 0, -20);
                    count++;
                }
            }
        }
        if (count > 0) {
            this.game.renderManager.spawnDamageText(bx, by, `Call to Arms! (${count} Militia)`, false, 0x60a5fa);
        }
    }

    public returnToWork(baseId: number): void {
        const bx = Transform.x[baseId];
        const by = Transform.y[baseId];
        const fac = Faction[baseId];
        const dense = ActiveEntities.dense;
        const activeCount = ActiveEntities.count;
        for (let k = 0; k < activeCount; k++) {
            const i = dense[k];
            if ((Masks[i] & ComponentMask.Faction) !== 0 && Faction[i] === fac && UnitType[i] === 82) {
                UnitType[i] = 1; // Convert back to Worker
                this.combatManager.initCombatTypes(i, 1);
                Combat.damage[i] = 5;
                Combat.maxHp[i] = 100;
                Combat.hp[i] = Math.min(100, Combat.hp[i]);
                StatusEffects.militiaTimer[i] = 0;
                this.game.effectManager.spawnParticle(Transform.x[i], Transform.y[i], 0xeab308, 4, 0.8, 0, -20);
            }
        }
        this.game.renderManager.spawnDamageText(bx, by, 'Back to Work!', false, 0xeab308);
    }

    public applyBurn(targetId: number, duration: number): void {
        StatusEffects.burnTimer[targetId] = Math.max(StatusEffects.burnTimer[targetId], duration);
    }

    public applyPoison(targetId: number, duration: number): void {
        StatusEffects.poisonTimer[targetId] = Math.max(StatusEffects.poisonTimer[targetId], duration);
    }

    public applySlow(targetId: number, duration: number): void {
        StatusEffects.slowTimer[targetId] = Math.max(StatusEffects.slowTimer[targetId], duration);
    }

    public applyRoot(targetId: number, duration: number): void {
        StatusEffects.rootTimer[targetId] = Math.max(StatusEffects.rootTimer[targetId], duration);
    }

    public applyStun(targetId: number, duration: number): void {
        StatusEffects.stunTimer[targetId] = Math.max(StatusEffects.stunTimer[targetId], duration);
    }

    public applyFreeze(targetId: number, duration: number): void {
        StatusEffects.freezeTimer[targetId] = Math.max(StatusEffects.freezeTimer[targetId], duration);
    }

    public applySilence(targetId: number, duration: number): void {
        StatusEffects.silenceTimer[targetId] = Math.max(StatusEffects.silenceTimer[targetId], duration);
    }

    public clearStatusEffects(targetId: number): void {
        StatusEffects.burnTimer[targetId] = 0;
        StatusEffects.poisonTimer[targetId] = 0;
        StatusEffects.slowTimer[targetId] = 0;
        StatusEffects.rootTimer[targetId] = 0;
        StatusEffects.stunTimer[targetId] = 0;
        StatusEffects.freezeTimer[targetId] = 0;
        StatusEffects.silenceTimer[targetId] = 0;
    }

    public isStoneForm(id: number): boolean {
        return StatusEffects.stoneForm[id] === 1;
    }

    public isSubmerged(id: number): boolean {
        return StatusEffects.submerged[id] === 1;
    }

    public isUprooted(id: number): boolean {
        return StatusEffects.uprooted[id] === 1;
    }
}
