import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
    ActiveCallToArmsSquads,
    ActiveEntities,
    CityStates,
    Combat,
    ComponentMask,
    DynasticAgeState,
    Faction,
    MajorDiplomacy,
    Masks,
    TradeCaravanState,
    Transform,
    UnitType,
} from '../../ecs/Components';
import { ECS } from '../../ecs/ECS';
import { DynasticManager } from '../DynasticManager';
import { EconomyManager } from '../../economy/EconomyManager';
import { CityStateManager, getFactionSuzeraintySummary } from '../../diplomacy/CityStateManager';
import { updateDiplomacyAndAurasPass } from '../../ecs/systems/passes/DiplomacyAurasPass';
import { BattlefieldAlertFeed } from '../../core/BattlefieldAlerts';

function makeMockGame() {
    const ecs = new ECS();
    const alerts = new BattlefieldAlertFeed();
    const pings: Array<{ x: number; y: number; color: number }> = [];
    const replayEvents: Array<any> = [];
    let simId = 1;

    const game: any = {
        ecs,
        alerts,
        localPlayerIndex: 0,
        isMultiplayer: false,
        gameTime: 100,
        resources: 5000,
        wood: 5000,
        stone: 5000,
        food: 5000,
        favor: 50,
        aiResources: 5000,
        aiWood: 5000,
        aiStone: 5000,
        aiFood: 5000,
        aiFavor: 50,
        camera: { x: 0, y: 0, scale: 1 },
        mapManager: {
            playerBase: { x: 240, y: 240 },
            enemyBase: { x: 1800, y: 1200 },
        },
        aiDirector: { gold: 0 },
        nextSimId: () => simId++,
        canAffordFor(faction: number, cost: { gold?: number; wood?: number; stone?: number; food?: number }) {
            const g = faction === 0 ? game.resources : game.aiResources;
            const w = faction === 0 ? game.wood : game.aiWood;
            const s = faction === 0 ? game.stone : game.aiStone;
            const f = faction === 0 ? game.food : game.aiFood;
            return g >= (cost.gold ?? 0) && w >= (cost.wood ?? 0) && s >= (cost.stone ?? 0) && f >= (cost.food ?? 0);
        },
        spendFor(faction: number, cost: { gold?: number; wood?: number; stone?: number; food?: number }) {
            if (!game.canAffordFor(faction, cost)) return false;
            if (faction === 0) {
                game.resources -= cost.gold ?? 0;
                game.wood -= cost.wood ?? 0;
                game.stone -= cost.stone ?? 0;
                game.food -= cost.food ?? 0;
            } else {
                game.aiResources -= cost.gold ?? 0;
                game.aiWood -= cost.wood ?? 0;
                game.aiStone -= cost.stone ?? 0;
                game.aiFood -= cost.food ?? 0;
            }
            return true;
        },
        refundFor(faction: number, cost: { gold?: number; wood?: number; stone?: number; food?: number }) {
            if (faction === 0) {
                game.resources += cost.gold ?? 0;
                game.wood += cost.wood ?? 0;
                game.stone += cost.stone ?? 0;
                game.food += cost.food ?? 0;
            } else {
                game.aiResources += cost.gold ?? 0;
                game.aiWood += cost.wood ?? 0;
                game.aiStone += cost.stone ?? 0;
                game.aiFood += cost.food ?? 0;
            }
        },
        favorOf(faction: number) {
            return faction === 0 ? game.favor : game.aiFavor;
        },
        addFavor(amount: number) {
            game.favor += amount;
        },
        addFavorAI(amount: number) {
            game.aiFavor += amount;
        },
        renderManager: {
            spawnDamageText: () => {},
            addMinimapPing: (x: number, y: number, color: number) => {
                pings.push({ x, y, color });
            },
        },
        effectManager: {
            addShockwave: () => {},
        },
        audio: {
            playSpatial: () => {},
            playAgeUpFanfare: () => {},
        },
        replayManager: {
            recordCombatEvent: (ev: any) => replayEvents.push(ev),
        },
        lockstepController: { currentTurn: 42 },
        onGameOver: () => {},
        destroyEntity: (id: number) => ecs.destroyEntity(id),
    };

    return { game, ecs, alerts, pings, replayEvents };
}

function resetGlobalState() {
    ActiveEntities.count = 0;
    ActiveEntities.indices.fill(-1);
    Masks.fill(0);
    CityStates.length = 0;
    ActiveCallToArmsSquads.length = 0;
    MajorDiplomacy.napTimer = 0;
    MajorDiplomacy.napCooldown = 0;
    MajorDiplomacy.tributeDemanded = 0;
    MajorDiplomacy.tributeDemandTimer = 0;
    MajorDiplomacy.aiRelation = 0;
    MajorDiplomacy.isDishonored = false;
    for (let f = 0; f < 4; f++) {
        DynasticAgeState.currentAge[f] = 1;
        DynasticAgeState.landmarkChoice1[f] = 0;
        DynasticAgeState.landmarkChoice2[f] = 0;
        DynasticAgeState.landmarkChoice3[f] = 0;
        DynasticAgeState.wonderEntityId[f] = -1;
        DynasticAgeState.wonderVictoryTimer[f] = 0;
        DynasticAgeState.sacredSiteVictoryTimer[f] = 0;
    }
}

describe('Dynastic Ages, Trade Economy, and City-State Suzerainty', () => {
    beforeEach(() => {
        resetGlobalState();
    });

    afterEach(() => {
        resetGlobalState();
    });

    it('advances Ages via lockstep-safe advanceAgeWithLandmark, spawns landmark, and pushes alerts', () => {
        const { game, alerts, pings, replayEvents } = makeMockGame();
        const dm = new DynasticManager(game);

        // Rejects wrong-age landmark (Age III landmark while in Age I)
        expect(dm.advanceAgeWithLandmark(0, 172)).toBe(false);
        expect(DynasticAgeState.currentAge[0]).toBe(1);

        // Advances to Age II with Chamber of Commerce (170)
        const foodBefore = game.food;
        const goldBefore = game.resources;
        expect(dm.advanceAgeWithLandmark(0, 170)).toBe(true);
        expect(DynasticAgeState.currentAge[0]).toBe(2);
        expect(DynasticAgeState.landmarkChoice1[0]).toBe(170);
        expect(game.food).toBe(foodBefore - 400);
        expect(game.resources).toBe(goldBefore - 200);
        expect(dm.getTradeMarginBonus(0)).toBeCloseTo(0.15);
        expect(dm.getActiveLandmarks(0).map((l) => l.unitType)).toEqual([170]);

        // Alert, minimap ping, and replay telemetry recorded
        const active = alerts.getActive(game.gameTime);
        expect(active.length).toBe(1);
        expect(active[0].category).toBe('upgrade');
        expect(active[0].title).toContain('Age II');
        expect(pings.length).toBe(1);
        expect(replayEvents.length).toBe(1);
    });

    it('constructs a Monumental Wonder only in Age IV and emits a critical alert', () => {
        const { game, alerts, pings } = makeMockGame();
        const dm = new DynasticManager(game);

        // Blocked before Age IV
        expect(dm.constructWonder(0)).toBe(false);

        // Advance II -> III -> IV
        expect(dm.advanceAgeWithLandmark(0, 170)).toBe(true);
        expect(dm.advanceAgeWithLandmark(0, 172)).toBe(true);
        expect(dm.advanceAgeWithLandmark(0, 174)).toBe(true);
        expect(DynasticAgeState.currentAge[0]).toBe(4);

        game.resources = 4000;
        game.wood = 4000;
        game.stone = 4000;
        expect(dm.constructWonder(0)).toBe(true);
        const wid = DynasticAgeState.wonderEntityId[0];
        expect(wid).toBeGreaterThanOrEqual(0);
        expect(UnitType[wid]).toBe(194);
        expect(Combat.hp[wid]).toBe(6000);
        expect(game.resources).toBe(1000);
        expect(game.wood).toBe(1000);
        expect(game.stone).toBe(1000);

        // Duplicate Wonder blocked while alive
        expect(dm.constructWonder(0)).toBe(false);

        const active = alerts.getActive(game.gameTime);
        expect(active.some((a) => a.priority === 'critical' && /Wonder/i.test(a.title))).toBe(true);
        expect(pings.length).toBeGreaterThanOrEqual(4);
    });

    it('applies Chamber of Commerce (+15%) to commodity sales & caravan deliveries without double-counting', () => {
        const { game, ecs } = makeMockGame();
        const dm = new DynasticManager(game);
        const em = new EconomyManager(game);

        // Baseline wood sale (base sell = 70g per 100 wood)
        const gold0 = game.resources;
        expect(em.sellCommodity(0, 'wood', 100)).toBe(true);
        expect(game.resources - gold0).toBe(70);

        // Build Chamber of Commerce (170), reset price to 70, sell again -> +15% = 81g
        expect(dm.advanceAgeWithLandmark(0, 170)).toBe(true);
        em.prices.wood.sell = 70;
        const gold1 = game.resources;
        expect(em.sellCommodity(0, 'wood', 100)).toBe(true);
        expect(game.resources - gold1).toBe(Math.round(70 * 1.15));

        // Spawn caravan between two markets and complete one full round-trip
        const homeId = ecs.createEntity(ComponentMask.Transform | ComponentMask.Faction);
        Transform.x[homeId] = 100;
        Transform.y[homeId] = 100;
        const targetId = ecs.createEntity(ComponentMask.Transform | ComponentMask.Faction);
        Transform.x[targetId] = 450;
        Transform.y[targetId] = 100;

        const cid = em.spawnCaravan(0, homeId, targetId, 1);
        expect(cid).toBeGreaterThanOrEqual(0);
        const baseTrip = TradeCaravanState.cargoValue[cid];
        const route = em.tradeRoutes.find((r) => r.caravanId === cid)!;
        expect(route.profitPerTrip).toBe(Math.round(baseTrip * 1.15));
        expect(route.status).toBe('Outbound');

        // Arrive at target -> switches to Returning
        Transform.x[cid] = 450;
        Transform.y[cid] = 100;
        em.updateCaravans(0.1);
        expect(TradeCaravanState.headingToTarget[cid]).toBe(0);
        expect(route.status).toBe('Returning');

        // Arrive back home -> pays baseTrip * 1.15 EXACTLY ONCE
        const goldBeforeDelivery = game.resources;
        Transform.x[cid] = 100;
        Transform.y[cid] = 100;
        em.updateCaravans(0.1);
        expect(game.resources - goldBeforeDelivery).toBe(Math.round(baseTrip * 1.15));
        expect(route.status).toBe('Outbound');
    });

    it('applies Gearling Free-City Suzerainty (-20%) to commodity buys and caravan costs', () => {
        const { game, ecs } = makeMockGame();
        const em = new EconomyManager(game);
        const csm = new CityStateManager(game, { initCombatTypes: () => {} } as any);

        const csId = csm.spawnCityStateStronghold('goblin', 600, 600);
        const cs = csm.getCityStateByEntityId(csId)!;

        // Baseline wood buy = 120g
        const gold0 = game.resources;
        expect(em.buyCommodity(0, 'wood', 100)).toBe(true);
        expect(gold0 - game.resources).toBe(120);

        // Become Suzerain of Gearling Free-City (3x +25 influence from 15 -> 90 >= 70 & +10 over AI 15)
        expect(csm.sendCityStateGoldTribute(csId, 0)).toBe(true);
        expect(csm.sendCityStateGoldTribute(csId, 0)).toBe(true);
        expect(csm.sendCityStateGoldTribute(csId, 0)).toBe(true);
        expect(cs.suzerain).toBe(0);
        expect(em.hasTradeMonopolySuzerain(0)).toBe(true);
        expect(em.getTradeBonuses(0).marketDiscountPct).toBeCloseTo(0.20);

        const summary = getFactionSuzeraintySummary(0);
        expect(summary.suzerainCount).toBe(1);
        expect(summary.hasTradeMonopoly).toBe(true);
        expect(summary.tributeGoldPerCycle).toBe(75);

        // Buy wood at reset price 120g -> 20% off = 96g
        em.prices.wood.buy = 120;
        const gold1 = game.resources;
        expect(em.buyCommodity(0, 'wood', 100)).toBe(true);
        expect(gold1 - game.resources).toBe(96);

        // Caravan Tier 1 normally 60g/40w -> 20% off = 48g/32w
        const homeId = ecs.createEntity(ComponentMask.Transform);
        Transform.x[homeId] = 100;
        Transform.y[homeId] = 100;
        const targetId = ecs.createEntity(ComponentMask.Transform);
        Transform.x[targetId] = 500;
        Transform.y[targetId] = 100;
        const gBefore = game.resources;
        const wBefore = game.wood;
        expect(em.spawnCaravan(0, homeId, targetId, 1)).toBeGreaterThanOrEqual(0);
        expect(gBefore - game.resources).toBe(48);
        expect(wBefore - game.wood).toBe(32);
    });

    it('pushes economy alerts on caravan raids, supply line collapse, futures maturation, and 45s tribute delivery', () => {
        const { game, ecs, alerts } = makeMockGame();
        const em = new EconomyManager(game);
        const csm = new CityStateManager(game, { initCombatTypes: () => {} } as any);

        // 1. Caravan raid & Supply Line Collapse on 2nd loss
        const c1 = ecs.createEntity(ComponentMask.Transform | ComponentMask.Faction | ComponentMask.UnitType);
        Transform.x[c1] = 300;
        Transform.y[c1] = 300;
        Faction[c1] = 0;
        UnitType[c1] = 108;
        TradeCaravanState.cargoValue[c1] = 120;
        em.onCaravanDestroyed(c1, 1);

        const c2 = ecs.createEntity(ComponentMask.Transform | ComponentMask.Faction | ComponentMask.UnitType);
        Transform.x[c2] = 320;
        Transform.y[c2] = 320;
        Faction[c2] = 0;
        UnitType[c2] = 108;
        TradeCaravanState.cargoValue[c2] = 120;
        em.onCaravanDestroyed(c2, 1);

        expect(em.supplyLineCollapseTimer[0]).toBe(30);
        let active = alerts.getActive(game.gameTime);
        expect(active.some((a) => a.category === 'economy' && /Sacked/i.test(a.title))).toBe(true);
        expect(active.some((a) => a.category === 'economy' && /Supply Line Collapse/i.test(a.title))).toBe(true);

        // 2. Futures Contract maturation payout alert
        expect(em.buyFuturesContract(0, 'long', 'wood', 100)).toBe(true);
        em.prices.wood.buy = 160; // profitable long
        em.update(46);
        active = alerts.getActive(game.gameTime);
        expect(active.some((a) => a.category === 'economy' && /Futures Paid/i.test(a.title))).toBe(true);

        // 3. City-State 45s tribute arrival via updateDiplomacyAndAurasPass
        const csId = csm.spawnCityStateStronghold('centaur', 800, 500);
        const cs = csm.getCityStateByEntityId(csId)!;
        cs.suzerain = 0;
        cs.tradeTributeTimer = 0.5;

        let addedGold = 0;
        let addedWood = 0;
        updateDiplomacyAndAurasPass({
            dt: 1.0,
            gameTime: 105,
            alerts,
            camera: { x: 0, y: 0, scale: 1 },
            grid: {} as any,
            addResource: (g: number, w: number) => {
                addedGold += g;
                addedWood += w;
            },
            addResourceAI: () => {},
            spawnDamageText: () => {},
        } as any);

        expect(addedGold).toBe(50);
        expect(addedWood).toBe(30);
        expect(cs.tradeTributeTimer).toBe(45);
        active = alerts.getActive(105);
        expect(active.some((a) => a.category === 'economy' && /Tribute Arrived/i.test(a.title))).toBe(true);
    });
});
