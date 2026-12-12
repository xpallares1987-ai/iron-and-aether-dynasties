import { simulationRandom } from '../core/DeterministicRandom';
import type { Game } from '../Game';
import type { CombatManager } from '../managers/CombatManager';
import {
    Masks, ComponentMask, Transform, Velocity, Render, Combat, Faction,
    UnitType, Selected, TradeCaravanState
} from '../ecs/Components';

export class TradeCaravanManager {
    private game: Game;
    private combatManager: CombatManager;

    constructor(game: Game, combatManager: CombatManager) {
        this.game = game;
        this.combatManager = combatManager;
    }

    public spawnMarketplace(faction: number, x: number, y: number): number {
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Render | ComponentMask.Combat |
            ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected
        );
        Transform.x[id] = x;
        Transform.y[id] = y;
        Transform.prevX[id] = x;
        Transform.prevY[id] = y;
        Render.radius[id] = 24;
        Render.color[id] = faction === 0 ? 0xf59e0b : 0xd97706;
        Faction[id] = faction;
        UnitType[id] = 107; // Marketplace
        this.combatManager.initCombatTypes(id, UnitType[id]);
        Selected[id] = 0;
        Combat.hp[id] = 1200;
        Combat.maxHp[id] = 1200;
        Combat.damage[id] = 0;
        Combat.attackRange[id] = 0;
        return id;
    }

    public spawnTradeCaravan(faction: number, x: number, y: number): number {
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
        Render.radius[id] = 10;
        Render.color[id] = 0xf59e0b;
        Faction[id] = faction;
        UnitType[id] = 108; // Trade Caravan / Pack Mule
        this.combatManager.initCombatTypes(id, UnitType[id]);
        Selected[id] = 0;
        Combat.hp[id] = 280;
        Combat.maxHp[id] = 280;
        Combat.damage[id] = 0;
        Combat.attackRange[id] = 0;

        TradeCaravanState.homeX[id] = x;
        TradeCaravanState.homeY[id] = y;
        TradeCaravanState.targetX[id] = x;
        TradeCaravanState.targetY[id] = y;
        TradeCaravanState.headingToTarget[id] = 1;
        TradeCaravanState.hasRoute[id] = 0;
        TradeCaravanState.cargoValue[id] = 150;
        TradeCaravanState.tripDistance[id] = 300;
        return id;
    }

    public assignTradeRoute(caravanId: number, destX: number, destY: number): boolean {
        if (Masks[caravanId] === 0 || UnitType[caravanId] !== 108) return false;
        TradeCaravanState.homeX[caravanId] = Transform.x[caravanId];
        TradeCaravanState.homeY[caravanId] = Transform.y[caravanId];
        TradeCaravanState.targetX[caravanId] = destX;
        TradeCaravanState.targetY[caravanId] = destY;
        TradeCaravanState.headingToTarget[caravanId] = 1;
        TradeCaravanState.hasRoute[caravanId] = 1;

        const dx = destX - Transform.x[caravanId];
        const dy = destY - Transform.y[caravanId];
        const dist = Math.hypot(dx, dy);
        TradeCaravanState.tripDistance[caravanId] = Math.max(150, dist);
        TradeCaravanState.cargoValue[caravanId] = Math.max(50, Math.floor((dist / 40) * 15));

        this.game.renderManager.spawnDamageText(Transform.x[caravanId], Transform.y[caravanId] - 20, `Trade Route Established! (${Math.round(TradeCaravanState.cargoValue[caravanId])}g/trip)`, false, 0xfbbf24);
        this.game.audio.playSpatial('build', Transform.x[caravanId], Transform.y[caravanId], 0, 0);
        return true;
    }
}
