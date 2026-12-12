import { simulationRandom } from '../core/DeterministicRandom';
import { Game } from '../Game';
import { 
    Masks, ComponentMask, Transform, Velocity, Render, Combat, Faction, UnitType, 
    TradeCaravanState, MAX_ENTITIES 
} from '../ecs/Components';

export type CommodityType = 'wood' | 'stone' | 'food' | 'mithril';

export interface CommodityPrice {
    buy: number;
    sell: number;
    baseBuy: number;
    baseSell: number;
    history: number[]; // Past 15 price points
}

export interface FuturesContract {
    id: string;
    faction: number;
    type: 'long' | 'short';
    commodity: CommodityType;
    strikePrice: number;
    cost: number;
    timeRemaining: number;
    duration: number;
}

export interface TradeRouteRecord {
    id: string;
    caravanId: number;
    faction: number;
    tier: 1 | 2 | 3;
    homeX: number;
    homeY: number;
    targetX: number;
    targetY: number;
    distance: number;
    cargoValue: number;
    profitPerTrip: number;
    status: 'Outbound' | 'Returning';
}

export class EconomyManager {
    public game: Game;

    public prices: Record<CommodityType, CommodityPrice> = {
        wood: { buy: 120, sell: 70, baseBuy: 120, baseSell: 70, history: [120, 122, 118, 120, 125, 120] },
        stone: { buy: 150, sell: 90, baseBuy: 150, baseSell: 90, history: [150, 148, 152, 150, 155, 150] },
        food: { buy: 110, sell: 60, baseBuy: 110, baseSell: 60, history: [110, 112, 108, 110, 114, 110] },
        mithril: { buy: 280, sell: 180, baseBuy: 280, baseSell: 180, history: [280, 275, 285, 290, 280, 280] }
    };

    public activeFutures: FuturesContract[] = [];
    public tradeRoutes: TradeRouteRecord[] = [];

    public supplyLineCollapseTimer: Float32Array = new Float32Array(4); // Faction -> remaining collapse debuff time (seconds)
    public recentCaravanLosses: number[] = [0, 0, 0, 0]; // Faction -> losses in last 60s
    private lossTrackingTimer: number = 0;

    public activeTariff: { fromFaction: number; onFaction: number; rate: number } | null = null;
    private driftTimer: number = 0;
    private historyTickTimer: number = 0;

    constructor(game: Game) {
        this.game = game;
    }

    // --- CARAVAN SPAWNING & ROUTE DISPATCH ---

    public spawnCaravan(faction: number, homeMarketId: number, targetMarketId: number, tier: 1 | 2 | 3 = 1): number {
        if (Masks[homeMarketId] === 0 || Masks[targetMarketId] === 0) return -1;

        const hx = Transform.x[homeMarketId];
        const hy = Transform.y[homeMarketId];
        const tx = Transform.x[targetMarketId];
        const ty = Transform.y[targetMarketId];
        const dist = Math.hypot(tx - hx, ty - hy);

        // Deduct caravan recruitment cost
        let goldCost = 60;
        let woodCost = 40;
        let stoneCost = 0;
        let hp = 220;
        let armor = 1;
        let baseCargo = 80;
        let radius = 12;
        let color = faction === 0 ? 0xf59e0b : 0xef4444;

        if (tier === 2) {
            goldCost = 120;
            woodCost = 80;
            stoneCost = 30;
            hp = 550;
            armor = 4;
            baseCargo = 220;
            radius = 16;
        } else if (tier === 3) {
            goldCost = 200;
            woodCost = 140;
            stoneCost = 80;
            hp = 1100;
            armor = 8;
            baseCargo = 500;
            radius = 20;
            color = faction === 0 ? 0xd97706 : 0xb91c1c;
        }

        if (faction === 0) {
            if (this.game.resources < goldCost || this.game.wood < woodCost || this.game.stone < stoneCost) {
                this.game.renderManager.spawnDamageText(hx, hy, `Need ${goldCost}g ${woodCost}w ${stoneCost}s`, false, 0xef4444);
                return -1;
            }
            this.game.resources -= goldCost;
            this.game.wood -= woodCost;
            this.game.stone -= stoneCost;
        }

        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render | 
            ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected
        );
        if (id === -1) return -1;

        Transform.x[id] = hx + 20;
        Transform.y[id] = hy + 20;
        Transform.prevX[id] = Transform.x[id];
        Transform.prevY[id] = Transform.y[id];
        Transform.rotation[id] = Math.atan2(ty - hy, tx - hx);

        Velocity.x[id] = 0;
        Velocity.y[id] = 0;

        Render.radius[id] = radius;
        Render.color[id] = color;

        Faction[id] = faction;
        UnitType[id] = 108; // TradeCaravan

        Combat.hp[id] = hp;
        Combat.maxHp[id] = hp;
        Combat.damage[id] = tier === 3 ? 25 : 0;
        Combat.attackRange[id] = tier === 3 ? 120 : 0;
        Combat.attackCooldown[id] = 0;
        Combat.damageType[id] = 1;
        Combat.armorType[id] = armor;

        // Calculate distance profit multiplier
        const profitMult = Math.pow(1.0 + dist / 350, 1.25);
        const tripProfit = Math.round(baseCargo * profitMult);

        TradeCaravanState.homeX[id] = hx;
        TradeCaravanState.homeY[id] = hy;
        TradeCaravanState.targetX[id] = tx;
        TradeCaravanState.targetY[id] = ty;
        TradeCaravanState.headingToTarget[id] = 1;
        TradeCaravanState.cargoValue[id] = tripProfit;
        TradeCaravanState.tripDistance[id] = dist;
        TradeCaravanState.hasRoute[id] = 1;
        TradeCaravanState.caravanTier[id] = tier;
        TradeCaravanState.homeMarketId[id] = homeMarketId;
        TradeCaravanState.targetMarketId[id] = targetMarketId;
        TradeCaravanState.turretCooldown[id] = 0;

        const tierNames = ['Pack Mule', 'Armored Carriage', 'Heavy Steam Wagon'];
        const rName = `${tierNames[tier - 1]} (${tripProfit}g / trip)`;
        this.game.renderManager.spawnDamageText(hx, hy - 25, `Dispatch: ${rName}`, false, 0xfbbf24);
        this.game.audio.playSpatial('deposit', hx, hy, 0, 0);

        this.tradeRoutes.push({
            id: `route_${Date.now()}_${id}`,
            caravanId: id,
            faction,
            tier,
            homeX: hx,
            homeY: hy,
            targetX: tx,
            targetY: ty,
            distance: Math.round(dist),
            cargoValue: baseCargo,
            profitPerTrip: tripProfit,
            status: 'Outbound'
        });

        return id;
    }

    // --- CARAVAN MOVEMENT & TRADE COMPLETION ---

    public updateCaravans(dt: number) {
        for (let i = 0; i < MAX_ENTITIES; i++) {
            if (Masks[i] === 0 || UnitType[i] !== 108 || TradeCaravanState.hasRoute[i] === 0) continue;

            const cx = Transform.x[i];
            const cy = Transform.y[i];
            const isOutbound = TradeCaravanState.headingToTarget[i] === 1;
            const destX = isOutbound ? TradeCaravanState.targetX[i] : TradeCaravanState.homeX[i];
            const destY = isOutbound ? TradeCaravanState.targetY[i] : TradeCaravanState.homeY[i];

            const dx = destX - cx;
            const dy = destY - cy;
            const dist = Math.hypot(dx, dy);

            const tier = TradeCaravanState.caravanTier[i] || 1;
            const speed = tier === 1 ? 85 : (tier === 2 ? 65 : 50);

            if (dist > 15) {
                Velocity.x[i] = (dx / dist) * speed;
                Velocity.y[i] = (dy / dist) * speed;
                Transform.rotation[i] = Math.atan2(dy, dx);
            } else {
                // Arrived at destination hub!
                if (isOutbound) {
                    // Turn around and head home
                    TradeCaravanState.headingToTarget[i] = 0;
                    this.game.renderManager.spawnDamageText(cx, cy - 20, '📦 Goods Traded!', false, 0x38bdf8);
                } else {
                    // Completed full round trip: Deposit profits!
                    TradeCaravanState.headingToTarget[i] = 1;
                    const profit = TradeCaravanState.cargoValue[i];
                    const fac = Faction[i];

                    if (fac === 0) {
                        this.game.resources += profit;
                        this.game.favor += 5; // Bonus trading favor
                        this.game.renderManager.spawnDamageText(cx, cy - 25, `+${profit} Gold (Trade Profit)`, false, 0x4ade80);
                        this.game.audio.playSpatial('deposit', cx, cy, 0, 0);
                    } else {
                        if (this.game.aiDirector) this.game.aiDirector.gold += profit;
                    }
                }
            }

            // Tier 3 Caravan Mounted Auto-Defend Repeating Gun
            if (tier === 3) {
                if (TradeCaravanState.turretCooldown[i] > 0) {
                    TradeCaravanState.turretCooldown[i] -= dt;
                } else {
                    for (let e = 0; e < MAX_ENTITIES; e++) {
                        if (Masks[e] !== 0 && Faction[e] !== Faction[i] && (Masks[e] & ComponentMask.Combat) !== 0 && Combat.hp[e] > 0) {
                            const edx = Transform.x[e] - cx;
                            const edy = Transform.y[e] - cy;
                            if (edx * edx + edy * edy <= 130 * 130) {
                                TradeCaravanState.turretCooldown[i] = 0.8; // 0.8s attack rate
                                Combat.hp[e] -= 22;
                                this.game.renderManager.spawnDamageText(Transform.x[e], Transform.y[e], '-22 Swivel Gun', false, 0xf97316);
                                if (Combat.hp[e] <= 0) {
                                    Combat.hp[e] = 0;
                                    this.game.ecs.destroyEntity(e);
                                }
                                break;
                            }
                        }
                    }
                }
            }
        }
    }

    // --- CONVOY RAIDING, PLUNDER CHESTS & SUPPLY COLLAPSE ---

    public onCaravanDestroyed(caravanId: number, _killerFaction: number) {
        const cx = Transform.x[caravanId];
        const cy = Transform.y[caravanId];
        const fac = Faction[caravanId];
        const cargo = TradeCaravanState.cargoValue[caravanId] || 100;
        const plunderGold = Math.round(cargo * 0.75);

        // Spawn physical Plunder Chest entity on the battlefield
        this.spawnPlunderChest(cx, cy, plunderGold);

        this.recentCaravanLosses[fac]++;
        if (this.recentCaravanLosses[fac] >= 2) {
            this.supplyLineCollapseTimer[fac] = 30.0; // 30s collapse penalty
            this.game.renderManager.spawnDamageText(cx, cy - 35, '⚠️ SUPPLY LINE COLLAPSE (-20% Prod Speed)', false, 0xef4444);
            if (this.game.renderManager) (this.game.renderManager as any).cameraShake = 10;
        } else {
            this.game.renderManager.spawnDamageText(cx, cy - 20, `🏴‍☠️ Caravan Sacked! (${plunderGold}g Dropped)`, false, 0xef4444);
        }

        // Clean up trade route record
        this.tradeRoutes = this.tradeRoutes.filter(r => r.caravanId !== caravanId);
    }

    public spawnPlunderChest(x: number, y: number, goldAmount: number): number {
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Render | ComponentMask.Combat | ComponentMask.UnitType
        );
        if (id === -1) return -1;

        Transform.x[id] = x;
        Transform.y[id] = y;
        Transform.prevX[id] = x;
        Transform.prevY[id] = y;
        Render.radius[id] = 14;
        Render.color[id] = 0xfbbf24;

        UnitType[id] = 161; // PlunderChest
        Combat.hp[id] = 50;
        Combat.maxHp[id] = 50;
        TradeCaravanState.plunderValue[id] = goldAmount;

        this.game.renderManager.spawnDamageText(x, y - 15, `💰 Plunder Chest (${goldAmount}g)`, false, 0xfbbf24);
        return id;
    }

    public collectPlunderChest(collectorId: number, chestId: number) {
        if (Masks[chestId] === 0 || UnitType[chestId] !== 161) return;
        const gold = TradeCaravanState.plunderValue[chestId] || 75;
        const fac = Faction[collectorId];

        if (fac === 0) {
            this.game.resources += gold;
            this.game.renderManager.spawnDamageText(Transform.x[collectorId], Transform.y[collectorId], `+${gold} Gold (Plunder Seized!)`, false, 0xfbbf24);
            this.game.audio.playSpatial('deposit', Transform.x[collectorId], Transform.y[collectorId], 0, 0);
        } else {
            if (this.game.aiDirector) this.game.aiDirector.gold += gold;
        }

        this.game.ecs.destroyEntity(chestId);
    }

    // --- COMMODITY STOCK MARKET & FUTURES CONTRACTS ---

    public buyCommodity(faction: number, resource: CommodityType, amount: number = 100): boolean {
        const isPlayer = faction === 0;
        const p = this.prices[resource];
        let costGold = Math.round((p.buy / 100) * amount);

        // Apply active tariff surcharge if applicable
        if (this.activeTariff && this.activeTariff.onFaction === faction) {
            const surcharge = Math.round(costGold * this.activeTariff.rate);
            costGold += surcharge;
            if (this.activeTariff.fromFaction === 0) {
                this.game.resources += surcharge;
                this.game.renderManager.spawnDamageText(this.game.camera.x, this.game.camera.y, `+${surcharge} Tariff Income`, false, 0x4ade80);
            }
        }

        if (isPlayer) {
            if (this.game.resources < costGold) {
                this.game.renderManager.spawnDamageText(this.game.camera.x, this.game.camera.y, `Need ${costGold} Gold`, false, 0xef4444);
                return false;
            }
            this.game.resources -= costGold;
            if (resource === 'wood') this.game.wood += amount;
            else if (resource === 'stone') this.game.stone += amount;
            else if (resource === 'food') this.game.food += amount;
            else if (resource === 'mithril') this.game.favor += Math.round(amount * 0.5);
            this.game.audio.playSpatial('deposit', 1000, 1000, 0, 0);
        } else {
            if (this.game.aiDirector && this.game.aiDirector.gold < costGold) return false;
            if (this.game.aiDirector) {
                this.game.aiDirector.gold -= costGold;
                if (resource === 'wood') this.game.aiDirector.myWood += amount;
                else if (resource === 'stone') this.game.aiDirector.myStone += amount;
            }
        }

        // Buying increases demand (+4% price hike)
        p.buy = Math.min(380, Math.round(p.buy * 1.04));
        p.sell = Math.min(260, Math.round(p.sell * 1.035));
        return true;
    }

    public sellCommodity(faction: number, resource: CommodityType, amount: number = 100): boolean {
        const isPlayer = faction === 0;
        const p = this.prices[resource];
        const earnGold = Math.round((p.sell / 100) * amount);

        if (isPlayer) {
            let hasEnough = false;
            if (resource === 'wood' && this.game.wood >= amount) { this.game.wood -= amount; hasEnough = true; }
            else if (resource === 'stone' && this.game.stone >= amount) { this.game.stone -= amount; hasEnough = true; }
            else if (resource === 'food' && this.game.food >= amount) { this.game.food -= amount; hasEnough = true; }
            else if (resource === 'mithril' && this.game.favor >= amount) { this.game.favor -= amount; hasEnough = true; }

            if (!hasEnough) {
                this.game.renderManager.spawnDamageText(this.game.camera.x, this.game.camera.y, `Need ${amount} ${resource}`, false, 0xef4444);
                return false;
            }
            this.game.resources += earnGold;
            this.game.audio.playSpatial('deposit', 1000, 1000, 0, 0);
        } else {
            if (this.game.aiDirector) {
                if (resource === 'wood') {
                    if (this.game.aiDirector.myWood < amount) return false;
                    this.game.aiDirector.myWood -= amount;
                } else if (resource === 'stone') {
                    if (this.game.aiDirector.myStone < amount) return false;
                    this.game.aiDirector.myStone -= amount;
                }
                this.game.aiDirector.gold += earnGold;
            }
        }

        // Selling floods supply (-3.5% price drop)
        p.sell = Math.max(25, Math.round(p.sell * 0.965));
        p.buy = Math.max(50, Math.round(p.buy * 0.965));
        return true;
    }

    public buyFuturesContract(faction: number, type: 'long' | 'short', commodity: CommodityType, amountGold: number = 100): boolean {
        if (faction === 0) {
            if (this.game.resources < amountGold) {
                this.game.renderManager.spawnDamageText(this.game.camera.x, this.game.camera.y, `Need ${amountGold} Gold for Contract`, false, 0xef4444);
                return false;
            }
            this.game.resources -= amountGold;
            this.game.audio.playSpatial('deposit', 1000, 1000, 0, 0);
        }

        const contract: FuturesContract = {
            id: `contract_${Date.now()}_${simulationRandom().toString(36).substr(2, 4)}`,
            faction,
            type,
            commodity,
            strikePrice: this.prices[commodity].buy,
            cost: amountGold,
            timeRemaining: 45.0, // 45s contract
            duration: 45.0
        };

        this.activeFutures.push(contract);
        this.game.renderManager.spawnDamageText(
            this.game.camera.x, this.game.camera.y - 20, 
            `📜 Signed ${type.toUpperCase()} Contract on ${commodity.toUpperCase()} (Strike: ${contract.strikePrice}g)`, 
            false, 0x38bdf8
        );
        return true;
    }

    public imposeTariff(fromFaction: number, onFaction: number, rate: number = 0.15): boolean {
        this.activeTariff = { fromFaction, onFaction, rate };
        this.game.renderManager.spawnDamageText(this.game.camera.x, this.game.camera.y - 25, '🏛️ 15% TRADE TARIFF IMPOSED!', false, 0xfbbf24);
        return true;
    }

    // --- MAIN PERIODIC UPDATE LOOP ---

    public update(dt: number) {
        this.updateCaravans(dt);

        // Update Supply Line Collapse debuff timers
        for (let f = 0; f < 4; f++) {
            if (this.supplyLineCollapseTimer[f] > 0) {
                this.supplyLineCollapseTimer[f] = Math.max(0, this.supplyLineCollapseTimer[f] - dt);
            }
        }

        // Reset recent loss counter every 60s
        this.lossTrackingTimer += dt;
        if (this.lossTrackingTimer >= 60) {
            this.lossTrackingTimer = 0;
            this.recentCaravanLosses = [0, 0, 0, 0];
        }

        // Update Futures Contracts
        for (let i = this.activeFutures.length - 1; i >= 0; i--) {
            const f = this.activeFutures[i];
            f.timeRemaining -= dt;
            if (f.timeRemaining <= 0) {
                // Contract Expiry & Payout calculation!
                const curPrice = this.prices[f.commodity].buy;
                const priceDeltaPct = (curPrice - f.strikePrice) / f.strikePrice;
                let payout = 0;

                if (f.type === 'long') {
                    if (priceDeltaPct > 0) {
                        payout = Math.round(f.cost * (1.0 + priceDeltaPct * 2.5));
                    }
                } else {
                    if (priceDeltaPct < 0) {
                        payout = Math.round(f.cost * (1.0 + Math.abs(priceDeltaPct) * 2.5));
                    }
                }

                if (f.faction === 0) {
                    if (payout > 0) {
                        this.game.resources += payout;
                        this.game.renderManager.spawnDamageText(
                            this.game.camera.x, this.game.camera.y - 30, 
                            `📈 ${f.commodity.toUpperCase()} ${f.type.toUpperCase()} MATURED: +${payout} Gold!`, 
                            false, 0x4ade80
                        );
                        this.game.audio.playSpatial('deposit', 1000, 1000, 0, 0);
                    } else {
                        this.game.renderManager.spawnDamageText(
                            this.game.camera.x, this.game.camera.y - 30, 
                            `📉 ${f.commodity.toUpperCase()} ${f.type.toUpperCase()} Expired Out-of-the-Money (0g)`, 
                            false, 0xef4444
                        );
                    }
                }
                this.activeFutures.splice(i, 1);
            }
        }

        // Record history tick for price charts every 6 seconds
        this.historyTickTimer += dt;
        if (this.historyTickTimer >= 6.0) {
            this.historyTickTimer = 0;
            for (const key of ['wood', 'stone', 'food', 'mithril'] as const) {
                const p = this.prices[key];
                p.history.push(p.buy);
                if (p.history.length > 15) p.history.shift();
            }
        }

        // Slowly drift prices back to baseline
        this.driftTimer += dt;
        if (this.driftTimer >= 15) {
            this.driftTimer = 0;
            for (const key of ['wood', 'stone', 'food', 'mithril'] as const) {
                const p = this.prices[key];
                if (p.buy > p.baseBuy) p.buy = Math.max(p.baseBuy, p.buy - 2);
                else if (p.buy < p.baseBuy) p.buy = Math.min(p.baseBuy, p.buy + 2);

                if (p.sell > p.baseSell) p.sell = Math.max(p.baseSell, p.sell - 2);
                else if (p.sell < p.baseSell) p.sell = Math.min(p.baseSell, p.sell + 2);
            }
        }
    }

    public sendTribute(fromFaction: number, toFaction: number, resource: 'gold' | 'wood' | 'stone' | 'food', amount: number): boolean {
        if (fromFaction === 0) {
            const tax = Math.round(amount * 0.1);
            const total = amount + tax;

            if (resource === 'gold' && this.game.resources < total) return false;
            if (resource === 'wood' && this.game.wood < total) return false;
            if (resource === 'stone' && this.game.stone < total) return false;
            if (resource === 'food' && this.game.food < total) return false;

            if (resource === 'gold') this.game.resources -= total;
            else if (resource === 'wood') this.game.wood -= total;
            else if (resource === 'stone') this.game.stone -= total;
            else if (resource === 'food') this.game.food -= total;

            if (toFaction === 1 && this.game.aiDirector) {
                if (resource === 'gold') this.game.aiDirector.gold += amount;
                else if (resource === 'wood') this.game.aiDirector.myWood += amount;
                else if (resource === 'stone') this.game.aiDirector.myStone += amount;
            }
            this.game.audio.playSpatial('deposit', 1000, 1000, 0, 0);
            return true;
        }
        return false;
    }
}
