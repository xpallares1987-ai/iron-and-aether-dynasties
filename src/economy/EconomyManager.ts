import type { Game } from '../Game';
import { 
    Masks, ComponentMask, Transform, Velocity, Render, Combat, Faction, UnitType, 
    TradeCaravanState, CityStates, DynasticAgeState
} from '../ecs/Components';
import {
    acquireEntityBuffer, releaseEntityBuffer, snapshotActiveEntitiesInto,
    acquireQueryBuffer, releaseQueryBuffer, queryGridInto
} from '../ecs/EntityPool';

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

    /** True when the faction built the Humans Chamber of Commerce landmark (170). */
    public hasChamberOfCommerce(faction: number): boolean {
        return DynasticAgeState.landmarkChoice1[faction] === 170;
    }

    /** True when the faction is Suzerain of the Gearling Free-City of Brassport. */
    public hasTradeMonopolySuzerain(faction: number): boolean {
        return CityStates.some(cs => !cs.isRazed && cs.type === 'goblin' && cs.suzerain === faction);
    }

    /** Summarizes active trade economy multipliers for HUD display and calculations. */
    public getTradeBonuses(faction: number): {
        profitBonusPct: number;
        marketDiscountPct: number;
        tariffSurchargePct: number;
    } {
        const profitBonusPct = this.hasChamberOfCommerce(faction) ? 0.15 : 0;
        const marketDiscountPct = this.hasTradeMonopolySuzerain(faction) ? 0.20 : 0;
        const tariffSurchargePct = this.activeTariff && this.activeTariff.onFaction === faction
            ? this.activeTariff.rate
            : 0;
        return { profitBonusPct, marketDiscountPct, tariffSurchargePct };
    }

    private pushEconomyAlert(
        faction: number,
        priority: 'critical' | 'high' | 'normal',
        title: string,
        detail: string,
        x: number,
        y: number,
        pingColor?: number,
    ): void {
        if (faction !== (this.game.localPlayerIndex ?? 0)) return;
        const alerts = (this.game as any).alerts;
        if (alerts?.push) {
            alerts.push({
                category: 'economy',
                priority,
                title,
                detail,
                x,
                y,
                gameTimeSec: this.game.gameTime || 0,
            });
        }
        if (pingColor !== undefined) {
            this.game.renderManager?.addMinimapPing?.(x, y, pingColor, priority === 'critical' ? 2.8 : 2.0);
        }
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

        const bonuses = this.getTradeBonuses(faction);
        if (bonuses.marketDiscountPct > 0) {
            const mult = 1 - bonuses.marketDiscountPct;
            goldCost = Math.max(1, Math.round(goldCost * mult));
            woodCost = Math.max(0, Math.round(woodCost * mult));
            stoneCost = Math.max(0, Math.round(stoneCost * mult));
        }

        if (!this.game.spendFor(faction, { gold: goldCost, wood: woodCost, stone: stoneCost })) {
            if (faction === this.game.localPlayerIndex) this.game.renderManager.spawnDamageText(hx, hy, `Need ${goldCost}g ${woodCost}w ${stoneCost}s`, false, 0xef4444);
            return -1;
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

        // Calculate distance profit multiplier (live Chamber of Commerce +15% applied on delivery)
        const profitMult = Math.pow(1.0 + dist / 350, 1.25);
        const baseTripProfit = Math.round(baseCargo * profitMult);
        const displayedTripProfit = Math.round(baseTripProfit * (1 + bonuses.profitBonusPct));

        TradeCaravanState.homeX[id] = hx;
        TradeCaravanState.homeY[id] = hy;
        TradeCaravanState.targetX[id] = tx;
        TradeCaravanState.targetY[id] = ty;
        TradeCaravanState.headingToTarget[id] = 1;
        TradeCaravanState.cargoValue[id] = baseTripProfit;
        TradeCaravanState.tripDistance[id] = dist;
        TradeCaravanState.hasRoute[id] = 1;
        TradeCaravanState.caravanTier[id] = tier;
        TradeCaravanState.homeMarketId[id] = homeMarketId;
        TradeCaravanState.targetMarketId[id] = targetMarketId;
        TradeCaravanState.turretCooldown[id] = 0;

        const tierNames = ['Pack Mule', 'Armored Carriage', 'Heavy Steam Wagon'];
        const rName = `${tierNames[tier - 1]} (${displayedTripProfit}g / trip)`;
        this.game.renderManager.spawnDamageText(hx, hy - 25, `Dispatch: ${rName}`, false, 0xfbbf24);
        this.game.audio.playSpatial('deposit', hx, hy, 0, 0);

        this.tradeRoutes.push({
            id: `route_${this.game.nextSimId()}_${id}`,
            caravanId: id,
            faction,
            tier,
            homeX: hx,
            homeY: hy,
            targetX: tx,
            targetY: ty,
            distance: Math.round(dist),
            cargoValue: baseCargo,
            profitPerTrip: displayedTripProfit,
            status: 'Outbound'
        });

        return id;
    }

    // --- CARAVAN MOVEMENT & TRADE COMPLETION ---

    public updateCaravans(dt: number) {
        const snap = acquireEntityBuffer();
        try {
            const count = snapshotActiveEntitiesInto(snap);
            for (let idx = 0; idx < count; idx++) {
                const i = snap[idx];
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
                    const routeRec = this.tradeRoutes.find(r => r.caravanId === i);
                    if (isOutbound) {
                        // Turn around and head home
                        TradeCaravanState.headingToTarget[i] = 0;
                        if (routeRec) routeRec.status = 'Returning';
                        this.game.renderManager.spawnDamageText(cx, cy - 20, '📦 Goods Traded!', false, 0x38bdf8);
                    } else {
                        // Completed full round trip: Deposit profits!
                        TradeCaravanState.headingToTarget[i] = 1;
                        if (routeRec) routeRec.status = 'Outbound';
                        const baseProfit = TradeCaravanState.cargoValue[i];
                        const fac = Faction[i];
                        const chamberBonus = this.hasChamberOfCommerce(fac) ? 1.15 : 1.0;
                        const profit = Math.round(baseProfit * chamberBonus);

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
                        const qBuf = acquireQueryBuffer();
                        try {
                            const qCount = queryGridInto(this.game.grid, cx, cy, 130, qBuf);
                            for (let q = 0; q < qCount; q++) {
                                const e = qBuf[q];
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
                        } finally {
                            releaseQueryBuffer();
                        }
                    }
                }
            }
        } finally {
            releaseEntityBuffer();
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
            this.pushEconomyAlert(
                fac,
                'critical',
                'Supply Line Collapse!',
                `Multiple caravans lost — -20% production speed for 30s (${plunderGold}g chest dropped)`,
                cx,
                cy,
                0xef4444,
            );
        } else {
            this.game.renderManager.spawnDamageText(cx, cy - 20, `🏴‍☠️ Caravan Sacked! (${plunderGold}g Dropped)`, false, 0xef4444);
            this.pushEconomyAlert(
                fac,
                'critical',
                'Trade Caravan Sacked!',
                `Escort lost — recover the ${plunderGold}g Plunder Chest before raiders seize it`,
                cx,
                cy,
                0xef4444,
            );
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
            this.pushEconomyAlert(
                0,
                'normal',
                `Plunder Seized (+${gold}g)`,
                'Trade convoy gold recovered on the battlefield',
                Transform.x[collectorId],
                Transform.y[collectorId],
                0xfbbf24,
            );
        } else {
            if (this.game.aiDirector) this.game.aiDirector.gold += gold;
        }

        this.game.ecs.destroyEntity(chestId);
    }

    // --- COMMODITY STOCK MARKET & FUTURES CONTRACTS ---

    /** Amount of a traded commodity a faction holds (mithril trades against divine favor). */
    private stockOf(faction: number, resource: CommodityType): number {
        const g = this.game;
        if (resource === 'mithril') return g.favorOf(faction);
        if (faction === 0) return resource === 'wood' ? g.wood : resource === 'stone' ? g.stone : g.food;
        return resource === 'wood' ? g.aiWood : resource === 'stone' ? g.aiStone : g.aiFood;
    }

    /** Adds (or removes, when negative) a traded commodity to a faction's pool. */
    private addStock(faction: number, resource: CommodityType, amount: number): void {
        if (resource === 'mithril') {
            if (faction === 0) this.game.addFavor(amount); else this.game.addFavorAI(amount);
            return;
        }
        const n = Math.abs(amount);
        const cost = resource === 'wood' ? { wood: n } : resource === 'stone' ? { stone: n } : { food: n };
        if (amount >= 0) this.game.refundFor(faction, cost);
        else this.game.spendFor(faction, cost);
    }

    /** Floating text and sound, only for the local player's own trades. */
    private notifyLocal(faction: number, text: string, color: number, dy: number = 0, sound: boolean = false): void {
        if (faction !== this.game.localPlayerIndex) return;
        if (text) this.game.renderManager.spawnDamageText(this.game.camera.x, this.game.camera.y + dy, text, false, color);
        if (sound) this.game.audio.playSpatial('deposit', 1000, 1000, 0, 0);
    }

    /**
     * Buys a commodity for gold from the faction's own pool. Runs for any
     * faction (local player, remote player or AI) with the same rules, so it
     * gives the same result on every lockstep peer.
     */
    public buyCommodity(faction: number, resource: CommodityType, amount: number = 100): boolean {
        const p = this.prices[resource];
        let costGold = Math.round((p.buy / 100) * amount);

        // Gearling Free-City Suzerainty: 20% market buy discount
        if (this.hasTradeMonopolySuzerain(faction)) {
            costGold = Math.max(1, Math.round(costGold * 0.80));
        }

        // Apply active tariff surcharge if applicable
        let surcharge = 0;
        if (this.activeTariff && this.activeTariff.onFaction === faction) {
            surcharge = Math.round(costGold * this.activeTariff.rate);
            costGold += surcharge;
        }

        if (!this.game.spendFor(faction, { gold: costGold })) {
            this.notifyLocal(faction, `Need ${costGold} Gold`, 0xef4444);
            return false;
        }
        if (surcharge > 0 && this.activeTariff) {
            this.game.refundFor(this.activeTariff.fromFaction, { gold: surcharge });
            this.notifyLocal(this.activeTariff.fromFaction, `+${surcharge} Tariff Income`, 0x4ade80);
        }
        this.addStock(faction, resource, resource === 'mithril' ? Math.round(amount * 0.5) : amount);
        this.notifyLocal(faction, '', 0, 0, true);

        // Buying increases demand (+4% price hike)
        p.buy = Math.min(380, Math.round(p.buy * 1.04));
        p.sell = Math.min(260, Math.round(p.sell * 1.035));
        return true;
    }

    /** Sells a commodity from the faction's own pool for gold. */
    public sellCommodity(faction: number, resource: CommodityType, amount: number = 100): boolean {
        const p = this.prices[resource];
        let earnGold = Math.round((p.sell / 100) * amount);

        // Chamber of Commerce landmark: +15% market trade margin
        if (this.hasChamberOfCommerce(faction)) {
            earnGold = Math.round(earnGold * 1.15);
        }

        if (this.stockOf(faction, resource) < amount) {
            this.notifyLocal(faction, `Need ${amount} ${resource}`, 0xef4444);
            return false;
        }
        this.addStock(faction, resource, -amount);
        this.game.refundFor(faction, { gold: earnGold });
        this.notifyLocal(faction, '', 0, 0, true);

        // Selling floods supply (-3.5% price drop)
        p.sell = Math.max(25, Math.round(p.sell * 0.965));
        p.buy = Math.max(50, Math.round(p.buy * 0.965));
        return true;
    }

    /** Signs a 45-second futures contract paid from the faction's gold. */
    public buyFuturesContract(faction: number, type: 'long' | 'short', commodity: CommodityType, amountGold: number = 100): boolean {
        if (!this.game.spendFor(faction, { gold: amountGold })) {
            this.notifyLocal(faction, `Need ${amountGold} Gold for Contract`, 0xef4444);
            return false;
        }

        const contract: FuturesContract = {
            id: `contract_${this.game.nextSimId()}`,
            faction,
            type,
            commodity,
            strikePrice: this.prices[commodity].buy,
            cost: amountGold,
            timeRemaining: 45.0, // 45s contract
            duration: 45.0
        };

        this.activeFutures.push(contract);
        this.notifyLocal(faction, `📜 Signed ${type.toUpperCase()} Contract on ${commodity.toUpperCase()} (Strike: ${contract.strikePrice}g)`, 0x38bdf8, -20, true);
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

                const basePos = f.faction === 0
                    ? this.game.mapManager?.playerBase ?? { x: 240, y: 240 }
                    : this.game.mapManager?.enemyBase ?? { x: 1800, y: 1200 };
                if (payout > 0) {
                    this.game.refundFor(f.faction, { gold: payout });
                    this.notifyLocal(f.faction, `📈 ${f.commodity.toUpperCase()} ${f.type.toUpperCase()} MATURED: +${payout} Gold!`, 0x4ade80, -30, true);
                    this.pushEconomyAlert(
                        f.faction,
                        'high',
                        `${f.commodity.toUpperCase()} Futures Paid +${payout}g`,
                        `${f.type.toUpperCase()} contract matured at ${curPrice}g (strike ${f.strikePrice}g)`,
                        basePos.x,
                        basePos.y,
                    );
                } else {
                    this.notifyLocal(f.faction, `📉 ${f.commodity.toUpperCase()} ${f.type.toUpperCase()} Expired Out-of-the-Money (0g)`, 0xef4444, -30);
                    this.pushEconomyAlert(
                        f.faction,
                        'normal',
                        `${f.commodity.toUpperCase()} Futures Expired`,
                        `${f.type.toUpperCase()} closed out-of-the-money (${curPrice}g vs ${f.strikePrice}g)`,
                        basePos.x,
                        basePos.y,
                    );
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
        // The sender pays a 10% tax on top of what the receiver gets.
        const total = amount + Math.round(amount * 0.1);
        if (!this.game.spendFor(fromFaction, { [resource]: total })) return false;
        if (toFaction === 0 || toFaction === 1) this.game.refundFor(toFaction, { [resource]: amount });
        if (fromFaction === this.game.localPlayerIndex) this.game.audio.playSpatial('deposit', 1000, 1000, 0, 0);
        return true;
    }
}
