import { materialize } from '../economy/Materialize';
import { simulationRandom } from '../core/DeterministicRandom';
import type { Game } from '../Game';
import { 
    CastleLifeState, FortificationTrapState, ActivePitchInfernos, Masks, ComponentMask, 
    Transform, Combat, Faction, UnitType, StatusEffects, ActiveEntities, ConstructionProgress 
} from '../ecs/Components';
import { acquireQueryBuffer, releaseQueryBuffer, queryGridInto } from '../ecs/EntityPool';

export class CastleManager {
    public game: Game;
    private tickTimer: number = 0;

    constructor(game: Game) {
        this.game = game;
    }

    public calculatePopularity(faction: number): number {
        const rationBonus = [-16, -8, 0, 8, 16][CastleLifeState.rationLevel[faction]] ?? 0;
        const stock = CastleLifeState.foodStock[faction];
        
        let foodTypes = 0;
        if (stock.meat > 2) foodTypes++;
        if (stock.bread > 2) foodTypes++;
        if (stock.apples > 2) foodTypes++;
        if (stock.ale > 2) foodTypes++;

        const diversityBonus = foodTypes === 4 ? 14 : (foodTypes === 3 ? 8 : (foodTypes === 2 ? 4 : (foodTypes === 1 ? 1 : -10)));
        const aleBonus = [0, 4, 8, 16][CastleLifeState.aleConsumption[faction]] ?? 0;
        const taxPenalty = CastleLifeState.taxRate[faction] * -3; // +4 tax = -12 pop, -4 tax = +12 pop

        const total = Math.max(0, Math.min(100, 50 + rationBonus + diversityBonus + aleBonus + taxPenalty));
        CastleLifeState.popularity[faction] = total;
        return total;
    }

    public getPopularityImpact(faction: number) {
        const rationBonus = [-16, -8, 0, 8, 16][CastleLifeState.rationLevel[faction]] ?? 0;
        const stock = CastleLifeState.foodStock[faction];
        let foodTypes = 0;
        if (stock.meat > 2) foodTypes++;
        if (stock.bread > 2) foodTypes++;
        if (stock.apples > 2) foodTypes++;
        if (stock.ale > 2) foodTypes++;
        const diversityBonus = foodTypes === 4 ? 14 : (foodTypes === 3 ? 8 : (foodTypes === 2 ? 4 : (foodTypes === 1 ? 1 : -10)));
        const aleBonus = [0, 4, 8, 16][CastleLifeState.aleConsumption[faction]] ?? 0;
        const taxImpact = CastleLifeState.taxRate[faction] * -3;

        return {
            base: 50,
            rations: rationBonus,
            diversity: diversityBonus,
            ale: aleBonus,
            taxes: taxImpact,
            total: CastleLifeState.popularity[faction]
        };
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

    public toggleDrawbridge(bridgeId: number): void {
        if (UnitType[bridgeId] !== 253 || Combat.hp[bridgeId] <= 0) return;
        const wasRaised = FortificationTrapState.isDrawbridgeRaised[bridgeId] === 1;
        FortificationTrapState.isDrawbridgeRaised[bridgeId] = wasRaised ? 0 : 1;

        const col = Math.floor(Transform.x[bridgeId] / 20);
        const row = Math.floor(Transform.y[bridgeId] / 20);

        // When raised, impassable; when lowered, passable
        this.game.pathfindingManager.toggleObstacle(col, row, !wasRaised);

        const msg = wasRaised ? '🌉 Drawbridge Lowered (Open)' : '🛡️ Drawbridge Raised (Closed)';
        this.game.renderManager.spawnDamageText(Transform.x[bridgeId], Transform.y[bridgeId] - 25, msg, false, 0xf59e0b);
        this.game.audio.playSpatial('build', Transform.x[bridgeId], Transform.y[bridgeId], 0, 0);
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
        const qBuf = acquireQueryBuffer();
        try {
            const qCount = queryGridInto(this.game.grid, targetX, targetY, 100, qBuf);
            for (let qi = 0; qi < qCount; qi++) {
                const n = qBuf[qi];
                if (Faction[n] !== fac && Combat.hp[n] > 0) {
                    Combat.hp[n] -= 350;
                    StatusEffects.burnTimer[n] = 6.0;
                    this.game.renderManager.spawnDamageText(Transform.x[n], Transform.y[n], '-350 🔥 BOILING OIL!', false, 0xef4444);
                }
            }
        } finally {
            releaseQueryBuffer();
        }

        this.game.renderManager.spawnDamageText(targetX, targetY - 30, '🛢️ BOILING PITCH POURED!', false, 0xf97316);
        this.game.audio.playSpatial('spire_inferno', targetX, targetY, 0, 0);
        return true;
    }

    public ignitePitchTrap(trapId: number): void {
        if (FortificationTrapState.isPitchTrap[trapId] === 0) return;
        if (ConstructionProgress[trapId] > 0) return; // Trap still being laid
        const tx = Transform.x[trapId];
        const ty = Transform.y[trapId];

        // Destroy trap entity
        this.game.ecs.destroyEntity(trapId);

        // Spawn blazing inferno
        ActivePitchInfernos.infernos.push({
            x: tx,
            y: ty,
            radius: 110,
            duration: 18.0,
            maxDuration: 18.0,
            damagePerSec: 45.0
        });

        this.game.renderManager.spawnDamageText(tx, ty - 30, '🔥 PITCH INFERNO IGNITED!', false, 0xf97316);
        this.game.audio.playSpatial('spire_inferno', tx, ty, 0, 0);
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
        // 1. Update Active Pitch Infernos
        if (ActivePitchInfernos.infernos.length > 0) {
            const qBuf = acquireQueryBuffer();
            try {
                for (let i = ActivePitchInfernos.infernos.length - 1; i >= 0; i--) {
                    const inferno = ActivePitchInfernos.infernos[i];
                    inferno.duration -= dt;

                    // Damage enemy ground units inside inferno
                    const qCount = queryGridInto(this.game.grid, inferno.x, inferno.y, inferno.radius, qBuf);
                    for (let qi = 0; qi < qCount; qi++) {
                        const n = qBuf[qi];
                        if ((Masks[n] & ComponentMask.Transform) !== 0 && Combat.hp[n] > 0) {
                            Combat.hp[n] -= inferno.damagePerSec * dt;
                            StatusEffects.burnTimer[n] = 2.0;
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

        for (let fac = 0; fac < 2; fac++) {
            const stock = CastleLifeState.foodStock[fac];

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
                    if (fac === 0) {
                        this.game.renderManager.spawnDamageText(this.game.mapManager.playerBase.x, this.game.mapManager.playerBase.y - 30, '⚠️ GRANARY EMPTY! PEASANTS STARVING!', false, 0xef4444);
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
                        this.game.renderManager.spawnDamageText(this.game.mapManager.playerBase.x, this.game.mapManager.playerBase.y - 20, `+${goldDelta}g Taxes Collected`, false, 0xfacc15);
                    } else if (goldDelta < 0) {
                        this.game.resources = Math.max(0, this.game.resources + goldDelta);
                        this.game.renderManager.spawnDamageText(this.game.mapManager.playerBase.x, this.game.mapManager.playerBase.y - 20, `${goldDelta}g Bribes Distributed`, false, 0x38bdf8);
                    }
                }
            }

            // F. Peasant Migration / Desertion (Every 15s)
            CastleLifeState.migrationTimer[fac] += 1.0;
            if (CastleLifeState.migrationTimer[fac] >= 15.0) {
                CastleLifeState.migrationTimer[fac] = 0;
                if (pop >= 75 && fac === 0) {
                    // Free peasant immigrant
                    const bx = this.game.mapManager.playerBase.x + (simulationRandom() - 0.5) * 40;
                    const by = this.game.mapManager.playerBase.y + 40;
                    materialize(this.game.combatManager.spawnWorker(0, bx, by), 'worker');
                    this.game.renderManager.spawnDamageText(bx, by - 25, '🎉 PEASANT IMMIGRANT ARRIVED!', false, 0x4ade80);
                } else if (pop < 30 && fac === 0 && population > 3) {
                    // Peasant desertion
                    for (let k = 0; k < count; k++) {
                        const wId = dense[k];
                        if (Faction[wId] === 0 && UnitType[wId] === 1 && Combat.hp[wId] > 0) {
                            this.game.renderManager.spawnDamageText(Transform.x[wId], Transform.y[wId] - 25, '🏃 DESERTED DUE TO UNPOPULARITY!', false, 0xef4444);
                            this.game.ecs.destroyEntity(wId);
                            break;
                        }
                    }
                }
            }

            // G. Ambient Stronghold Peasant Quotes (Every 12s)
            if (fac === 0) {
                CastleLifeState.speechTimer[0] += 1.0;
                if (CastleLifeState.speechTimer[0] >= 12.0) {
                    CastleLifeState.speechTimer[0] = 0;
                    this.triggerAmbientPeasantQuote(pop);
                }
            }
        }
    }

    private triggerAmbientPeasantQuote(pop: number) {
        const count = ActiveEntities.count;
        const dense = ActiveEntities.dense;

        for (let k = 0; k < count; k++) {
            const i = dense[k];
            if (Faction[i] === 0 && UnitType[i] === 1 && Combat.hp[i] > 0) {
                let quote = '';
                if (pop >= 85) quote = simulationRandom() < 0.5 ? 'The people love you, sire!' : 'A glorious feast m’lord!';
                else if (pop >= 65) quote = 'Granary is looking good!';
                else if (pop >= 45) quote = 'Taxes are rather burdensome, sire...';
                else quote = 'My belly is empty, m’lord!';

                this.game.renderManager.spawnSpeechBubble(Transform.x[i], Transform.y[i], quote, 0xfbbf24, i);
                break;
            }
        }
    }
}
