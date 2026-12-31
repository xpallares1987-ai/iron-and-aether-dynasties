import { materialize } from '../economy/Materialize';
import { simulationRandom } from '../core/DeterministicRandom';
import type { Game } from '../Game';
import {
    CastleLifeState, FortificationTrapState, FortificationState, ActivePitchInfernos,
    Masks, ComponentMask, Transform, Combat, Faction, UnitType, StatusEffects,
    ActiveEntities, ConstructionProgress, Garrison, UnitStance,
} from '../ecs/Components';
import { acquireQueryBuffer, releaseQueryBuffer, queryGridInto } from '../ecs/EntityPool';

export type StrongholdTier = 'Thriving' | 'Stable' | 'Restless' | 'Revolting';

export interface StrongholdSummary {
    popularity: number;
    tier: StrongholdTier;
    economySpeedMultiplier: number;
    moraleBonusPct: number;
    breakdown: {
        base: number;
        rations: number;
        diversity: number;
        ale: number;
        taxes: number;
        feast: number;
        total: number;
    };
    rationLevel: number;
    taxRate: number;
    aleConsumption: number;
    stock: {
        bread: number;
        apples: number;
        meat: number;
        ale: number;
        pitch: number;
        totalFood: number;
        foodVarietyCount: number;
    };
    feastRemaining: number;
    feastCooldown: number;
    wallCount: number;
    damagedWalls: number;
    gateCount: number;
    barredGates: number;
    drawbridgeCount: number;
    raisedDrawbridges: number;
    mountedArchers: number;
    oilPotCount: number;
    readyOilPots: number;
    pitchTrapCount: number;
    activeInfernos: number;
    isLockdownActive: boolean;
    siegeAlertActive: boolean;
    firstDamagedFortPos: { x: number; y: number } | null;
}

export class CastleManager {
    public game: Game;
    private tickTimer: number = 0;

    public readonly FEAST_COST_GOLD = 60;
    public readonly FEAST_DURATION_SEC = 20.0;
    public readonly FEAST_COOLDOWN_SEC = 50.0;
    public readonly FEAST_POP_BONUS = 20;

    public feastTimer: Float32Array = new Float32Array(4);
    public feastCooldown: Float32Array = new Float32Array(4);
    private starvationAlertCooldown: Float32Array = new Float32Array(4);

    constructor(game: Game) {
        this.game = game;
    }

    public resetFeast(): void {
        this.feastTimer.fill(0);
        this.feastCooldown.fill(0);
        this.starvationAlertCooldown.fill(0);
    }

    public isFeastActive(faction: number): boolean {
        return (this.feastTimer[faction] || 0) > 0;
    }

    private getBasePosition(faction: number): { x: number; y: number } {
        if (faction === 0) return this.game.mapManager?.playerBase ?? { x: 240, y: 240 };
        return this.game.mapManager?.enemyBase ?? { x: 1800, y: 1200 };
    }

    public calculatePopularity(faction: number): number {
        const rationBonus = [-16, -8, 0, 8, 16][CastleLifeState.rationLevel[faction]] ?? 0;
        const stock = CastleLifeState.foodStock[faction] ?? CastleLifeState.foodStock[0];

        let foodTypes = 0;
        if (stock.meat > 2) foodTypes++;
        if (stock.bread > 2) foodTypes++;
        if (stock.apples > 2) foodTypes++;
        if (stock.ale > 2) foodTypes++;

        const diversityBonus = foodTypes === 4 ? 14 : (foodTypes === 3 ? 8 : (foodTypes === 2 ? 4 : (foodTypes === 1 ? 1 : -10)));
        const aleBonus = [0, 4, 8, 16][CastleLifeState.aleConsumption[faction]] ?? 0;
        const taxPenalty = CastleLifeState.taxRate[faction] * -3; // +4 tax = -12 pop, -4 tax = +12 pop
        const feastBonus = this.isFeastActive(faction) ? this.FEAST_POP_BONUS : 0;

        const total = Math.max(0, Math.min(100, 50 + rationBonus + diversityBonus + aleBonus + taxPenalty + feastBonus));
        CastleLifeState.popularity[faction] = total;
        return total;
    }

    public getPopularityImpact(faction: number) {
        const rationBonus = [-16, -8, 0, 8, 16][CastleLifeState.rationLevel[faction]] ?? 0;
        const stock = CastleLifeState.foodStock[faction] ?? CastleLifeState.foodStock[0];
        let foodTypes = 0;
        if (stock.meat > 2) foodTypes++;
        if (stock.bread > 2) foodTypes++;
        if (stock.apples > 2) foodTypes++;
        if (stock.ale > 2) foodTypes++;
        const diversityBonus = foodTypes === 4 ? 14 : (foodTypes === 3 ? 8 : (foodTypes === 2 ? 4 : (foodTypes === 1 ? 1 : -10)));
        const aleBonus = [0, 4, 8, 16][CastleLifeState.aleConsumption[faction]] ?? 0;
        const taxImpact = CastleLifeState.taxRate[faction] * -3;
        const feastBonus = this.isFeastActive(faction) ? this.FEAST_POP_BONUS : 0;
        const total = this.calculatePopularity(faction);

        return {
            base: 50,
            rations: rationBonus,
            diversity: diversityBonus,
            ale: aleBonus,
            taxes: taxImpact,
            feast: feastBonus,
            total,
        };
    }

    public getStrongholdTier(popularity: number): StrongholdTier {
        if (popularity >= 80) return 'Thriving';
        if (popularity >= 50) return 'Stable';
        if (popularity >= 35) return 'Restless';
        return 'Revolting';
    }

    public getEconomySpeedMultiplier(faction: number): number {
        const pop = CastleLifeState.popularity[faction] ?? 75;
        if (pop >= 80) return 1.25;
        if (pop >= 50) return 1.0;
        if (pop >= 35) return 0.85;
        return 0.70;
    }

    public getMoraleBonusPct(faction: number): number {
        const pop = CastleLifeState.popularity[faction] ?? 75;
        const base = pop >= 80 ? 10 : pop >= 50 ? 0 : pop >= 35 ? -5 : -15;
        return base + (this.isFeastActive(faction) ? 15 : 0);
    }

    public setTaxRate(faction: number, rate: number) {
        CastleLifeState.taxRate[faction] = Math.max(-4, Math.min(8, rate));
        this.calculatePopularity(faction);
    }

    public setRationLevel(faction: number, level: number) {
        CastleLifeState.rationLevel[faction] = Math.max(0, Math.min(4, level));
        this.calculatePopularity(faction);
    }

    public setAleConsumption(faction: number, level: number) {
        CastleLifeState.aleConsumption[faction] = Math.max(0, Math.min(3, level));
        this.calculatePopularity(faction);
    }

    /**
     * Lockstep-safe Royal Garrison Feast: spends 60 Gold to surge Popularity by +20
     * and inspire defenders (+15% Morale & Thriving economy pace) for 20 seconds.
     */
    public hostRoyalFeast(faction: number): boolean {
        if (faction < 0 || faction >= 4) return false;
        if (this.feastTimer[faction] > 0 || this.feastCooldown[faction] > 0) return false;
        if (!this.game.spendFor(faction, { gold: this.FEAST_COST_GOLD })) return false;

        this.feastTimer[faction] = this.FEAST_DURATION_SEC;
        this.feastCooldown[faction] = this.FEAST_COOLDOWN_SEC;
        this.calculatePopularity(faction);

        const basePos = this.getBasePosition(faction);
        this.game.renderManager?.spawnDamageText?.(
            basePos.x,
            basePos.y - 42,
            `🍖 ROYAL FEAST! (+${this.FEAST_POP_BONUS} POP, +15% MORALE, 20s)`,
            false,
            0xfbbf24,
        );
        this.game.audio?.playSpatial?.('heal', basePos.x, basePos.y, 0, 0);

        if (faction === (this.game.localPlayerIndex ?? 0)) {
            (this.game as any).alerts?.push?.({
                category: 'economy',
                priority: 'high',
                title: 'Royal Garrison Feast Declared',
                detail: `+${this.FEAST_POP_BONUS} Popularity & +15% garrison morale for 20s`,
                x: basePos.x,
                y: basePos.y,
                gameTimeSec: this.game.gameTime || 0,
            });
            this.game.renderManager?.addMinimapPing?.(basePos.x, basePos.y, 0xfbbf24, 2.0);
        }
        return true;
    }

    /**
     * Lockstep-safe Siege Lockdown toggle: bars all friendly Gates (+50% armor) and
     * raises all friendly Drawbridges when `lock === true`, or re-opens them to Auto when false.
     */
    public toggleStrongholdLockdown(faction: number, lock: boolean): number {
        const count = ActiveEntities.count;
        const dense = ActiveEntities.dense;
        let affected = 0;

        for (let k = 0; k < count; k++) {
            const i = dense[k];
            if ((Masks[i] & ComponentMask.Transform) === 0 || Faction[i] !== faction || Combat.hp[i] <= 0) continue;
            const ut = UnitType[i];
            if (ut === 32) {
                const desired: 0 | 2 = lock ? 2 : 0;
                if (FortificationState.gateState[i] !== desired) {
                    FortificationState.gateState[i] = desired;
                    UnitStance[i] = 0;
                    const col = Math.floor(Transform.x[i] / 20);
                    const row = Math.floor(Transform.y[i] / 20);
                    this.game.pathfindingManager?.toggleObstacle?.(col, row, true);
                    affected++;
                }
            } else if (ut === 253) {
                const desired = lock ? 1 : 0;
                if (FortificationTrapState.isDrawbridgeRaised[i] !== desired) {
                    FortificationTrapState.isDrawbridgeRaised[i] = desired;
                    const col = Math.floor(Transform.x[i] / 20);
                    const row = Math.floor(Transform.y[i] / 20);
                    this.game.pathfindingManager?.toggleObstacle?.(col, row, lock);
                    affected++;
                }
            }
        }

        if (affected > 0) {
            const basePos = this.getBasePosition(faction);
            this.game.renderManager?.spawnDamageText?.(
                basePos.x,
                basePos.y - 36,
                lock ? `🛡️ STRONGHOLD LOCKDOWN (${affected} SEALED)` : `🌉 STRONGHOLD GATES OPENED (${affected})`,
                false,
                lock ? 0xef4444 : 0x10b981,
            );
            this.game.audio?.playSpatial?.('build', basePos.x, basePos.y, 0, 0);
            if (faction === (this.game.localPlayerIndex ?? 0)) {
                (this.game as any).alerts?.push?.({
                    category: 'objective',
                    priority: lock ? 'high' : 'normal',
                    title: lock ? 'Stronghold Siege Lockdown' : 'Stronghold Gates Opened',
                    detail: lock
                        ? `${affected} gate/drawbridge defenses barred (+50% gate armor)`
                        : `${affected} gate/drawbridge passages restored to automatic`,
                    x: basePos.x,
                    y: basePos.y,
                    gameTimeSec: this.game.gameTime || 0,
                });
            }
        }

        return affected;
    }

    /** Lockstep-safe ignition of all armed, completed Pitch Traps owned by `faction`. */
    public igniteAllPitchTraps(faction: number): number {
        const trapsToIgnite: number[] = [];
        const count = ActiveEntities.count;
        const dense = ActiveEntities.dense;

        for (let k = 0; k < count; k++) {
            const i = dense[k];
            if ((Masks[i] & ComponentMask.Transform) === 0 || Faction[i] !== faction) continue;
            if (FortificationTrapState.isPitchTrap[i] === 1 && (ConstructionProgress[i] || 0) <= 0) {
                trapsToIgnite.push(i);
            }
        }

        let lastX = 0;
        let lastY = 0;
        for (const trapId of trapsToIgnite) {
            lastX = Transform.x[trapId];
            lastY = Transform.y[trapId];
            this.ignitePitchTrap(trapId);
        }

        if (trapsToIgnite.length > 0 && faction === (this.game.localPlayerIndex ?? 0)) {
            (this.game as any).alerts?.push?.({
                category: 'attack',
                priority: 'high',
                title: `Pitch Inferno Unleashed (x${trapsToIgnite.length})`,
                detail: 'Blazing pitch ditches burning besieging forces for 18s',
                x: lastX,
                y: lastY,
                gameTimeSec: this.game.gameTime || 0,
            });
            this.game.renderManager?.addMinimapPing?.(lastX, lastY, 0xf97316, 2.2);
        }

        return trapsToIgnite.length;
    }

    public getStrongholdSummary(faction: number): StrongholdSummary {
        const impact = this.getPopularityImpact(faction);
        const stock = CastleLifeState.foodStock[faction] ?? CastleLifeState.foodStock[0];
        let foodVarietyCount = 0;
        if (stock.meat > 2) foodVarietyCount++;
        if (stock.bread > 2) foodVarietyCount++;
        if (stock.apples > 2) foodVarietyCount++;
        if (stock.ale > 2) foodVarietyCount++;

        let wallCount = 0;
        let damagedWalls = 0;
        let gateCount = 0;
        let barredGates = 0;
        let drawbridgeCount = 0;
        let raisedDrawbridges = 0;
        let mountedArchers = 0;
        let oilPotCount = 0;
        let readyOilPots = 0;
        let pitchTrapCount = 0;
        let firstDamagedFortPos: { x: number; y: number } | null = null;

        const count = ActiveEntities.count;
        const dense = ActiveEntities.dense;
        for (let k = 0; k < count; k++) {
            const i = dense[k];
            if ((Masks[i] & ComponentMask.Transform) === 0 || Faction[i] !== faction || Combat.hp[i] <= 0) continue;
            const ut = UnitType[i];
            const isDamaged = Combat.maxHp[i] > 0 && Combat.hp[i] < Combat.maxHp[i] * 0.92;

            if (ut === 11) {
                wallCount++;
                if (isDamaged) {
                    damagedWalls++;
                    if (!firstDamagedFortPos) firstDamagedFortPos = { x: Transform.x[i], y: Transform.y[i] };
                }
                const g = Garrison.get(i);
                if (g && g.length > 0) mountedArchers += g.length;
            } else if (ut === 32) {
                gateCount++;
                if (FortificationState.gateState[i] === 2) barredGates++;
                if (isDamaged) {
                    damagedWalls++;
                    if (!firstDamagedFortPos) firstDamagedFortPos = { x: Transform.x[i], y: Transform.y[i] };
                }
            } else if (ut === 253) {
                drawbridgeCount++;
                if (FortificationTrapState.isDrawbridgeRaised[i] === 1) raisedDrawbridges++;
                if (isDamaged) {
                    damagedWalls++;
                    if (!firstDamagedFortPos) firstDamagedFortPos = { x: Transform.x[i], y: Transform.y[i] };
                }
            } else if (ut === 252) {
                oilPotCount++;
                if ((FortificationTrapState.boilingOilCd[i] || 0) <= 0) readyOilPots++;
            } else if (FortificationTrapState.isPitchTrap[i] === 1 && (ConstructionProgress[i] || 0) <= 0) {
                pitchTrapCount++;
            }
        }

        const totalClosures = gateCount + drawbridgeCount;
        const sealedClosures = barredGates + raisedDrawbridges;
        const isLockdownActive = totalClosures > 0 && sealedClosures === totalClosures;
        const activeInfernos = ActivePitchInfernos.infernos.length;

        return {
            popularity: impact.total,
            tier: this.getStrongholdTier(impact.total),
            economySpeedMultiplier: this.getEconomySpeedMultiplier(faction),
            moraleBonusPct: this.getMoraleBonusPct(faction),
            breakdown: impact,
            rationLevel: CastleLifeState.rationLevel[faction] ?? 2,
            taxRate: CastleLifeState.taxRate[faction] ?? 0,
            aleConsumption: CastleLifeState.aleConsumption[faction] ?? 0,
            stock: {
                bread: Math.floor(stock.bread),
                apples: Math.floor(stock.apples),
                meat: Math.floor(stock.meat),
                ale: Math.floor(stock.ale),
                pitch: Math.floor(stock.pitch),
                totalFood: Math.floor(stock.bread + stock.apples + stock.meat),
                foodVarietyCount,
            },
            feastRemaining: this.feastTimer[faction] || 0,
            feastCooldown: this.feastCooldown[faction] || 0,
            wallCount,
            damagedWalls,
            gateCount,
            barredGates,
            drawbridgeCount,
            raisedDrawbridges,
            mountedArchers,
            oilPotCount,
            readyOilPots,
            pitchTrapCount,
            activeInfernos,
            isLockdownActive,
            siegeAlertActive: damagedWalls > 0 || activeInfernos > 0,
            firstDamagedFortPos,
        };
    }

    public toggleDrawbridge(bridgeId: number): void {
        if (UnitType[bridgeId] !== 253 || Combat.hp[bridgeId] <= 0) return;
        const wasRaised = FortificationTrapState.isDrawbridgeRaised[bridgeId] === 1;
        FortificationTrapState.isDrawbridgeRaised[bridgeId] = wasRaised ? 0 : 1;

        const col = Math.floor(Transform.x[bridgeId] / 20);
        const row = Math.floor(Transform.y[bridgeId] / 20);

        // When raised, impassable; when lowered, passable
        this.game.pathfindingManager?.toggleObstacle?.(col, row, !wasRaised);

        const msg = wasRaised ? '🌉 Drawbridge Lowered (Open)' : '🛡️ Drawbridge Raised (Closed)';
        this.game.renderManager?.spawnDamageText?.(Transform.x[bridgeId], Transform.y[bridgeId] - 25, msg, false, 0xf59e0b);
        this.game.audio?.playSpatial?.('build', Transform.x[bridgeId], Transform.y[bridgeId], 0, 0);
    }

    public pourBoilingOil(potId: number, targetX: number, targetY: number): boolean {
        if (FortificationTrapState.boilingOilCd[potId] > 0) return false;
        FortificationTrapState.boilingOilCd[potId] = 18.0; // 18s cooldown

        const fac = Faction[potId];

        // Pitch cost (uses 5 pitch if available)
        if (CastleLifeState.foodStock[fac].pitch >= 5) {
            CastleLifeState.foodStock[fac].pitch -= 5;
        }

        // Damage enemies in 100px area
        if (this.game.grid) {
            const qBuf = acquireQueryBuffer();
            try {
                const qCount = queryGridInto(this.game.grid, targetX, targetY, 100, qBuf);
                for (let qi = 0; qi < qCount; qi++) {
                    const n = qBuf[qi];
                    if (Faction[n] !== fac && Combat.hp[n] > 0) {
                        Combat.hp[n] -= 350;
                        StatusEffects.burnTimer[n] = 6.0;
                        this.game.renderManager?.spawnDamageText?.(Transform.x[n], Transform.y[n], '-350 🔥 BOILING OIL!', false, 0xef4444);
                    }
                }
            } finally {
                releaseQueryBuffer();
            }
        }

        this.game.renderManager?.spawnDamageText?.(targetX, targetY - 30, '🛢️ BOILING PITCH POURED!', false, 0xf97316);
        this.game.audio?.playSpatial?.('spire_inferno', targetX, targetY, 0, 0);
        return true;
    }

    public ignitePitchTrap(trapId: number): void {
        if (FortificationTrapState.isPitchTrap[trapId] === 0) return;
        if (ConstructionProgress[trapId] > 0) return; // Trap still being laid
        const tx = Transform.x[trapId];
        const ty = Transform.y[trapId];

        // Destroy trap entity
        FortificationTrapState.isPitchTrap[trapId] = 0;
        this.game.ecs?.destroyEntity?.(trapId);

        // Spawn blazing inferno
        ActivePitchInfernos.infernos.push({
            x: tx,
            y: ty,
            radius: 110,
            duration: 18.0,
            maxDuration: 18.0,
            damagePerSec: 45.0,
        });

        this.game.renderManager?.spawnDamageText?.(tx, ty - 30, '🔥 PITCH INFERNO IGNITED!', false, 0xf97316);
        this.game.audio?.playSpatial?.('spire_inferno', tx, ty, 0, 0);
    }

    public checkFireIgnition(x: number, y: number, radius: number): void {
        const count = ActiveEntities.count;
        const dense = ActiveEntities.dense;

        for (let k = 0; k < count; k++) {
            const i = dense[k];
            if (FortificationTrapState.isPitchTrap[i] === 1 && (Masks[i] & ComponentMask.Transform) !== 0) {
                const dist = Math.hypot(Transform.x[i] - x, Transform.y[i] - y);
                if (dist <= radius + 30) {
                    this.ignitePitchTrap(i);
                }
            }
        }
    }

    public update(dt: number) {
        for (let f = 0; f < 4; f++) {
            if (this.feastTimer[f] > 0) {
                this.feastTimer[f] = Math.max(0, this.feastTimer[f] - dt);
                if (this.feastTimer[f] === 0) {
                    this.calculatePopularity(f);
                }
            }
            if (this.feastCooldown[f] > 0) {
                this.feastCooldown[f] = Math.max(0, this.feastCooldown[f] - dt);
            }
            if (this.starvationAlertCooldown[f] > 0) {
                this.starvationAlertCooldown[f] = Math.max(0, this.starvationAlertCooldown[f] - dt);
            }
        }

        // 1. Update Active Pitch Infernos
        if (ActivePitchInfernos.infernos.length > 0) {
            const qBuf = acquireQueryBuffer();
            try {
                for (let i = ActivePitchInfernos.infernos.length - 1; i >= 0; i--) {
                    const inferno = ActivePitchInfernos.infernos[i];
                    inferno.duration -= dt;

                    // Damage ground units inside inferno
                    if (this.game.grid) {
                        const qCount = queryGridInto(this.game.grid, inferno.x, inferno.y, inferno.radius, qBuf);
                        for (let qi = 0; qi < qCount; qi++) {
                            const n = qBuf[qi];
                            if ((Masks[n] & ComponentMask.Transform) !== 0 && Combat.hp[n] > 0) {
                                Combat.hp[n] -= inferno.damagePerSec * dt;
                                StatusEffects.burnTimer[n] = 2.0;
                            }
                        }
                    }

                    if (inferno.duration <= 0) {
                        ActivePitchInfernos.infernos.splice(i, 1);
                    }
                }
            } finally {
                releaseQueryBuffer();
            }
        }

        // 2. Cooldowns for Boiling Oil Cauldrons
        const count = ActiveEntities.count;
        const dense = ActiveEntities.dense;

        for (let k = 0; k < count; k++) {
            const i = dense[k];
            if (FortificationTrapState.boilingOilCd[i] > 0) {
                FortificationTrapState.boilingOilCd[i] = Math.max(0, FortificationTrapState.boilingOilCd[i] - dt);
            }
        }

        // 3. Economy & Castle Life Tick (Every 1.0s)
        this.tickTimer += dt;
        if (this.tickTimer >= 1.0) {
            this.tickTimer = 0;
            this.updateCastleLifePerSecond();
        }
    }

    private updateCastleLifePerSecond() {
        const count = ActiveEntities.count;
        const dense = ActiveEntities.dense;
        const localPlayer = this.game.localPlayerIndex ?? 0;

        for (let fac = 0; fac < 2; fac++) {
            const stock = CastleLifeState.foodStock[fac];
            const basePos = this.getBasePosition(fac);

            // A. Passive Agricultural & Pitch Production
            for (let k = 0; k < count; k++) {
                const i = dense[k];
                if ((Masks[i] & ComponentMask.Transform) === 0 || Faction[i] !== fac || Combat.hp[i] <= 0) continue;

                const ut = UnitType[i];
                if (ut === 246) stock.bread += 0.25; // Wheat Farm
                else if (ut === 247) stock.bread += 0.35; // Bakery
                else if (ut === 248) stock.apples += 0.30; // Apple Orchard
                else if (ut === 249) stock.ale += 0.20; // Hop Farm
                else if (ut === 250) stock.ale += 0.30; // Brewery
                else if (ut === 251) stock.pitch += 0.25; // Pitch Rig
                else if (ut === 10) stock.meat += 0.15; // Castle Granary reserves
            }

            // B. Citizen Food Consumption
            let population = 0;
            for (let k = 0; k < count; k++) {
                const i = dense[k];
                if ((Masks[i] & ComponentMask.Transform) !== 0 && Faction[i] === fac && Combat.hp[i] > 0) {
                    if (UnitType[i] === 1 || UnitType[i] === 0 || UnitType[i] === 2) population++;
                }
            }

            const rationMultiplier = [0, 0.5, 1.0, 2.0, 3.0][CastleLifeState.rationLevel[fac]] ?? 1.0;
            const foodNeeded = population * 0.05 * rationMultiplier;

            if (foodNeeded > 0) {
                if (stock.bread >= foodNeeded * 0.5) stock.bread -= foodNeeded * 0.5;
                else if (stock.apples >= foodNeeded * 0.5) stock.apples -= foodNeeded * 0.5;
                else if (stock.meat >= foodNeeded * 0.5) stock.meat -= foodNeeded * 0.5;
                else {
                    // Out of food! Force zero rations
                    CastleLifeState.rationLevel[fac] = 0;
                    if (fac === localPlayer) {
                        this.game.renderManager?.spawnDamageText?.(
                            basePos.x,
                            basePos.y - 30,
                            '⚠️ GRANARY EMPTY! PEASANTS STARVING!',
                            false,
                            0xef4444,
                        );
                        if (this.starvationAlertCooldown[fac] <= 0) {
                            this.starvationAlertCooldown[fac] = 20.0;
                            (this.game as any).alerts?.push?.({
                                category: 'economy',
                                priority: 'critical',
                                title: 'Granary Empty — Peasants Starving!',
                                detail: 'Rations dropped to zero — build farms/orchards or lower taxes',
                                x: basePos.x,
                                y: basePos.y,
                                gameTimeSec: this.game.gameTime || 0,
                            });
                            this.game.renderManager?.addMinimapPing?.(basePos.x, basePos.y, 0xef4444, 2.2);
                        }
                    }
                }
            }

            // C. Ale Consumption
            const aleRate = [0, 0.05, 0.15, 0.35][CastleLifeState.aleConsumption[fac]] ?? 0;
            if (stock.ale >= population * aleRate) {
                stock.ale -= population * aleRate;
            } else {
                CastleLifeState.aleConsumption[fac] = 0;
            }

            // D. Calculate Popularity
            const pop = this.calculatePopularity(fac);

            // E. Taxes / Bribes Collection (Every 10s)
            CastleLifeState.taxTimer[fac] += 1.0;
            if (CastleLifeState.taxTimer[fac] >= 10.0) {
                CastleLifeState.taxTimer[fac] = 0;
                const taxRate = CastleLifeState.taxRate[fac];
                const goldDelta = Math.round(taxRate * population * 1.8);
                if (fac === 0) {
                    if (goldDelta > 0) {
                        this.game.resources += goldDelta;
                        this.game.renderManager?.spawnDamageText?.(basePos.x, basePos.y - 20, `+${goldDelta}g Taxes Collected`, false, 0xfacc15);
                    } else if (goldDelta < 0) {
                        this.game.resources = Math.max(0, this.game.resources + goldDelta);
                        this.game.renderManager?.spawnDamageText?.(basePos.x, basePos.y - 20, `${goldDelta}g Bribes Distributed`, false, 0x38bdf8);
                    }
                } else {
                    if (goldDelta > 0) this.game.aiResources += goldDelta;
                    else if (goldDelta < 0) this.game.aiResources = Math.max(0, this.game.aiResources + goldDelta);
                }
            }

            // F. Peasant Migration / Desertion (Every 15s)
            CastleLifeState.migrationTimer[fac] += 1.0;
            if (CastleLifeState.migrationTimer[fac] >= 15.0) {
                CastleLifeState.migrationTimer[fac] = 0;
                if (pop >= 75 && fac === localPlayer) {
                    // Free peasant immigrant (fixed arg order: x, y, faction)
                    const bx = basePos.x + (simulationRandom() - 0.5) * 40;
                    const by = basePos.y + 40;
                    const wId = this.game.combatManager?.spawnWorker?.(bx, by, fac);
                    if (typeof wId === 'number' && wId >= 0) {
                        materialize(wId, 'worker');
                    }
                    this.game.renderManager?.spawnDamageText?.(bx, by - 25, '🎉 PEASANT IMMIGRANT ARRIVED!', false, 0x4ade80);
                    (this.game as any).alerts?.push?.({
                        category: 'unit',
                        priority: 'normal',
                        title: 'Peasant Immigrant Arrived',
                        detail: `High Popularity (${pop}%) drew a free worker to your keep`,
                        x: bx,
                        y: by,
                        gameTimeSec: this.game.gameTime || 0,
                    });
                } else if (pop < 30 && fac === localPlayer && population > 3) {
                    // Peasant desertion
                    for (let k = 0; k < count; k++) {
                        const wId = dense[k];
                        if (Faction[wId] === fac && UnitType[wId] === 1 && Combat.hp[wId] > 0) {
                            const wx = Transform.x[wId];
                            const wy = Transform.y[wId];
                            this.game.renderManager?.spawnDamageText?.(wx, wy - 25, '🏃 DESERTED DUE TO UNPOPULARITY!', false, 0xef4444);
                            this.game.ecs?.destroyEntity?.(wId);
                            (this.game as any).alerts?.push?.({
                                category: 'economy',
                                priority: 'critical',
                                title: 'Peasant Desertion!',
                                detail: `Popularity fell to ${pop}% — raise rations or cut taxes`,
                                x: wx,
                                y: wy,
                                gameTimeSec: this.game.gameTime || 0,
                            });
                            break;
                        }
                    }
                }
            }

            // G. Ambient Stronghold Peasant Quotes (Every 12s)
            if (fac === localPlayer) {
                CastleLifeState.speechTimer[fac] += 1.0;
                if (CastleLifeState.speechTimer[fac] >= 12.0) {
                    CastleLifeState.speechTimer[fac] = 0;
                    this.triggerAmbientPeasantQuote(pop, fac);
                }
            }
        }
    }

    private triggerAmbientPeasantQuote(pop: number, faction: number) {
        const count = ActiveEntities.count;
        const dense = ActiveEntities.dense;

        for (let k = 0; k < count; k++) {
            const i = dense[k];
            if (Faction[i] === faction && UnitType[i] === 1 && Combat.hp[i] > 0) {
                let quote = '';
                if (pop >= 85) quote = simulationRandom() < 0.5 ? 'The people love you, sire!' : 'A glorious feast m’lord!';
                else if (pop >= 65) quote = 'Granary is looking good!';
                else if (pop >= 45) quote = 'Taxes are rather burdensome, sire...';
                else quote = 'My belly is empty, m’lord!';

                this.game.renderManager?.spawnSpeechBubble?.(Transform.x[i], Transform.y[i], quote, 0xfbbf24, i);
                break;
            }
        }
    }
}
