import { materialize } from '../economy/Materialize';
import { simulationRandom } from '../core/DeterministicRandom';
import type { Game } from '../Game';
import type { CombatManager } from '../managers/CombatManager';
import {
    ActiveEntities, Masks, ComponentMask, Transform, Render, Combat, Faction,
    UnitType, Selected, UnitLayer, Flying, AerialState, HitFlashTimer
} from '../ecs/Components';

export interface AerialFleetSummary {
    skyCitadelCount: number;
    readyBroadsideCitadels: number;
    readyParatrooperCitadels: number;
    primaryCitadelId: number;
    primaryCitadelPos: { x: number; y: number } | null;
    carpetBomberCount: number;
    activeBombingRuns: number;
    primaryBomberId: number;
    primaryBomberPos: { x: number; y: number } | null;
    flakCannonCount: number;
}

export class AerialFleetManager {
    private game: Game;
    private combatManager: CombatManager;

    constructor(game: Game, combatManager: CombatManager) {
        this.game = game;
        this.combatManager = combatManager;
    }

    public spawnSkyCitadel(faction: number, x: number, y: number): number {
        const id = this.game.ecs.createEntity(ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected);
        Transform.x[id] = x; Transform.y[id] = y; Transform.prevX[id] = x; Transform.prevY[id] = y;
        Render.radius[id] = 32; Render.color[id] = faction === 0 ? 0x38bdf8 : 0xef4444;
        Faction[id] = faction; UnitType[id] = 139; UnitLayer[id] = 0;
        this.combatManager.initCombatTypes(id, UnitType[id]); Selected[id] = 0;
        Combat.hp[id] = 2500; Combat.maxHp[id] = 2500; Combat.damage[id] = 45; Combat.attackRange[id] = 180; Combat.attackCooldown[id] = 0;
        Flying[id] = 1;
        AerialState.altitude[id] = 70;
        AerialState.paratrooperCooldown[id] = 0;
        AerialState.broadsideCooldown[id] = 0;
        this.game.renderManager.spawnDamageText(x, y - 40, '🛸 SKY CITADEL COMMISSIONED', false, 0x38bdf8);
        return id;
    }

    public spawnCarpetBomber(faction: number, x: number, y: number): number {
        const id = this.game.ecs.createEntity(ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected);
        Transform.x[id] = x; Transform.y[id] = y; Transform.prevX[id] = x; Transform.prevY[id] = y;
        Render.radius[id] = 20; Render.color[id] = 0xf59e0b;
        Faction[id] = faction; UnitType[id] = 140; UnitLayer[id] = 0;
        this.combatManager.initCombatTypes(id, UnitType[id]); Selected[id] = 0;
        Combat.hp[id] = 750; Combat.maxHp[id] = 750; Combat.damage[id] = 25; Combat.attackRange[id] = 120; Combat.attackCooldown[id] = 0;
        Flying[id] = 1;
        AerialState.altitude[id] = 60;
        AerialState.isBombingRun[id] = 0;
        return id;
    }

    public spawnFlakCannon(faction: number, x: number, y: number): number {
        const id = this.combatManager.spawnTower(faction, x, y);
        UnitType[id] = 141;
        Combat.hp[id] = 850; Combat.maxHp[id] = 850;
        Combat.damage[id] = 85; Combat.attackRange[id] = 220;
        Combat.damageType[id] = 2; // Siege / Shrapnel
        Render.color[id] = 0x64748b;
        return id;
    }

    public spawnParatrooper(faction: number, x: number, y: number): number {
        const id = this.game.ecs.createEntity(ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected);
        Transform.x[id] = x; Transform.y[id] = y; Transform.prevX[id] = x; Transform.prevY[id] = y;
        Render.radius[id] = 12; Render.color[id] = faction === 0 ? 0x60a5fa : 0xf87171;
        Faction[id] = faction; UnitType[id] = 142; UnitLayer[id] = 0;
        this.combatManager.initCombatTypes(id, UnitType[id]); Selected[id] = 0;
        Combat.hp[id] = 420; Combat.maxHp[id] = 420; Combat.damage[id] = 24; Combat.attackRange[id] = 130; Combat.attackCooldown[id] = 0;
        this.game.renderManager.spawnDamageText(x, y - 20, '🪂 PARATROOPER DEPLOYED', false, 0x10b981);
        return id;
    }

    public initiateBombingRun(bomberId: number, targetX: number, targetY: number): void {
        if (UnitType[bomberId] !== 140 || Combat.hp[bomberId] <= 0) return;
        AerialState.isBombingRun[bomberId] = 1;
        AerialState.bombRunStartX[bomberId] = Transform.x[bomberId];
        AerialState.bombRunStartY[bomberId] = Transform.y[bomberId];
        AerialState.bombRunTargetX[bomberId] = targetX;
        AerialState.bombRunTargetY[bomberId] = targetY;
        AerialState.bombsRemaining[bomberId] = 5;
        AerialState.bombDropTimer[bomberId] = 0;
        this.game.renderManager.spawnDamageText(Transform.x[bomberId], Transform.y[bomberId] - 30, '💣 BOMBING RUN COMMENCED', false, 0xf59e0b);
    }

    public launchParatrooperDrop(citadelId: number, targetX: number, targetY: number): void {
        if (UnitType[citadelId] !== 139 || Combat.hp[citadelId] <= 0) return;
        if (AerialState.paratrooperCooldown[citadelId] > 0) return;
        AerialState.paratrooperCooldown[citadelId] = 60.0;
        const fac = Faction[citadelId];
        for (let i = 0; i < 4; i++) {
            const ox = (simulationRandom() - 0.5) * 60;
            const oy = (simulationRandom() - 0.5) * 60;
            materialize(this.spawnParatrooper(fac, targetX + ox, targetY + oy), 'reinforcement');
        }
        this.game.effectManager.addShockwave(targetX, targetY, 80, 0x38bdf8, 0.5, 4, 0.2);
    }

    public fireBroadsideVolley(citadelId: number): void {
        if (UnitType[citadelId] !== 139 || Combat.hp[citadelId] <= 0) return;
        if (AerialState.broadsideCooldown[citadelId] > 0) return;
        AerialState.broadsideCooldown[citadelId] = 20.0;
        const cx = Transform.x[citadelId]; const cy = Transform.y[citadelId]; const cFac = Faction[citadelId];
        const enemies = this.game.grid.query(cx, cy, 180);
        for (const e of enemies) {
            if (Faction[e] !== cFac && (Masks[e] & ComponentMask.Combat) !== 0 && Combat.hp[e] > 0) {
                Combat.hp[e] -= 220;
                HitFlashTimer[e] = 0.3;
                this.game.renderManager.spawnDamageText(Transform.x[e], Transform.y[e] - 15, '💥 BROADSIDE CANNON (-220)', false, 0xef4444);
            }
        }
        this.game.cameraShake = 12;
        this.game.effectManager.addShockwave(cx, cy, 180, 0xf59e0b, 0.6, 6, 0.3);
    }

    public upgradeTowerToFlak(towerId: number): void {
        if (UnitType[towerId] !== 4 && UnitType[towerId] !== 45) return;
        const fac = Faction[towerId];
        if (fac === 0) {
            if (this.game.resources < 120 || this.game.wood < 80 || this.game.stone < 40) return;
            this.game.resources -= 120;
            this.game.wood -= 80;
            this.game.stone -= 40;
        }
        this.applyFlakUpgrade(towerId);
    }

    /** Turns a tower into a flak cannon; the caller has already paid. */
    public applyFlakUpgrade(towerId: number): void {
        UnitType[towerId] = 141;
        Combat.hp[towerId] = 850; Combat.maxHp[towerId] = 850;
        Combat.damage[towerId] = 85; Combat.attackRange[towerId] = 220;
        Combat.damageType[towerId] = 2; // Shrapnel
        Render.color[towerId] = 0x64748b;
        this.game.renderManager.spawnDamageText(Transform.x[towerId], Transform.y[towerId] - 25, '🛡️ FLAK CANNON UPGRADED', false, 0x38bdf8);
    }

    /** Collects live aerial fleet readiness telemetry for a faction. */
    public getAerialSummary(faction: number): AerialFleetSummary {
        let skyCitadelCount = 0;
        let readyBroadsideCitadels = 0;
        let readyParatrooperCitadels = 0;
        let primaryCitadelId = -1;
        let primaryCitadelPos: { x: number; y: number } | null = null;
        let carpetBomberCount = 0;
        let activeBombingRuns = 0;
        let primaryBomberId = -1;
        let primaryBomberPos: { x: number; y: number } | null = null;
        let flakCannonCount = 0;

        const dense = ActiveEntities.dense;
        const count = ActiveEntities.count;
        for (let idx = 0; idx < count; idx++) {
            const i = dense[idx];
            if (Masks[i] === 0 || Faction[i] !== faction || Combat.hp[i] <= 0) continue;
            const uType = UnitType[i];
            if (uType === 139) {
                skyCitadelCount++;
                if ((AerialState.broadsideCooldown[i] || 0) <= 0) readyBroadsideCitadels++;
                if ((AerialState.paratrooperCooldown[i] || 0) <= 0) readyParatrooperCitadels++;
                if (primaryCitadelId === -1) {
                    primaryCitadelId = i;
                    primaryCitadelPos = { x: Transform.x[i], y: Transform.y[i] };
                }
            } else if (uType === 140) {
                carpetBomberCount++;
                if (AerialState.isBombingRun[i] === 1) activeBombingRuns++;
                if (primaryBomberId === -1) {
                    primaryBomberId = i;
                    primaryBomberPos = { x: Transform.x[i], y: Transform.y[i] };
                }
            } else if (uType === 141) {
                flakCannonCount++;
            }
        }

        return {
            skyCitadelCount,
            readyBroadsideCitadels,
            readyParatrooperCitadels,
            primaryCitadelId,
            primaryCitadelPos,
            carpetBomberCount,
            activeBombingRuns,
            primaryBomberId,
            primaryBomberPos,
            flakCannonCount,
        };
    }

    /** Fires Sky Citadel Broadside Volley on every ready citadel of `faction`. */
    public fireAllReadyBroadsides(faction: number): number {
        let fired = 0;
        const dense = ActiveEntities.dense;
        const count = ActiveEntities.count;
        for (let idx = 0; idx < count; idx++) {
            const i = dense[idx];
            if (Masks[i] === 0 || Faction[i] !== faction || UnitType[i] !== 139 || Combat.hp[i] <= 0) continue;
            if ((AerialState.broadsideCooldown[i] || 0) <= 0) {
                this.fireBroadsideVolley(i);
                fired++;
            }
        }
        return fired;
    }

    /** Launches paratrooper drops from every ready Sky Citadel of `faction`. */
    public launchReadyParatrooperDrops(faction: number, targetX?: number, targetY?: number): number {
        let launched = 0;
        const dense = ActiveEntities.dense;
        const count = ActiveEntities.count;
        const readyIds: number[] = [];
        for (let idx = 0; idx < count; idx++) {
            const i = dense[idx];
            if (Masks[i] === 0 || Faction[i] !== faction || UnitType[i] !== 139 || Combat.hp[i] <= 0) continue;
            if ((AerialState.paratrooperCooldown[i] || 0) <= 0) {
                readyIds.push(i);
            }
        }
        for (const cid of readyIds) {
            const tx = typeof targetX === 'number' && Number.isFinite(targetX) ? targetX : Transform.x[cid];
            const ty = typeof targetY === 'number' && Number.isFinite(targetY) ? targetY : Transform.y[cid];
            this.launchParatrooperDrop(cid, tx, ty);
            launched++;
        }
        return launched;
    }
}
