import { afterEach, describe, expect, it, vi } from 'vitest';
import { LockstepController } from '../LockstepController';
import {
    AbilityCooldown, CityStates, Combat, CommanderState, ComponentMask, ConstructionProgress,
    Faction, HealAuraCooldown, HeroCooldowns, MajorDiplomacy, Masks, MAX_ENTITIES, MineCooldown,
    OfficerCooldowns, Transform, UnitType, type CityStateData,
} from '../../ecs/Components';
import { seedSimulationRandom } from '../../core/DeterministicRandom';
import type { Game } from '../../Game';
import type { ReplayManager } from '../../replay/ReplayManager';
import type { ProductionQueueItem } from '../../economy/productionQueues';

const UNIT = 30;
const HERO = 31;
const BARRACKS = 32;

function makeEconomy() {
    return {
        prices: {
            wood: { buy: 120, sell: 70, baseBuy: 120, baseSell: 70, history: [120] },
            stone: { buy: 150, sell: 90, baseBuy: 150, baseSell: 90, history: [150] },
            food: { buy: 110, sell: 60, baseBuy: 110, baseSell: 60, history: [110] },
            mithril: { buy: 280, sell: 180, baseBuy: 280, baseSell: 180, history: [280] },
        },
        activeFutures: [] as unknown[],
        tradeRoutes: [] as unknown[],
        supplyLineCollapseTimer: new Float32Array(4),
        recentCaravanLosses: [0, 0, 0, 0],
        activeTariff: null as { fromFaction: number; onFaction: number; rate: number } | null,
    };
}

function makeController() {
    const game = {
        resources: 1000, wood: 1000, stone: 1000, food: 1000, favor: 50,
        aiResources: 1000, aiWood: 1000, aiStone: 1000, aiFood: 1000, aiFavor: 50,
        productionQueues: new Map<number, ProductionQueueItem[]>(),
        economyManager: makeEconomy(),
    };
    const controller = new LockstepController(
        game as unknown as Game,
        { isRecording: false, recordTurn: vi.fn() } as unknown as ReplayManager,
    );
    seedSimulationRandom(123);
    return { game, controller };
}

function placeRendered(id: number, hero = false) {
    Masks[id] = ComponentMask.Render | ComponentMask.Transform | ComponentMask.Faction
        | ComponentMask.Combat | (hero ? ComponentMask.Hero : 0);
    Faction[id] = 0;
    UnitType[id] = 7;
    Combat.hp[id] = 100;
    Transform.x[id] = 100;
    Transform.y[id] = 100;
    ConstructionProgress[id] = 0;
}

const MAJOR_DIPLOMACY_DEFAULTS = { ...MajorDiplomacy };

afterEach(() => {
    for (const id of [UNIT, HERO, BARRACKS]) {
        Masks[id] = 0; Faction[id] = 0; UnitType[id] = 0; Combat.hp[id] = 0;
        Combat.attackCooldown[id] = 0; AbilityCooldown[id] = 0;
        HealAuraCooldown[id] = 0; MineCooldown[id] = 0;
        Transform.x[id] = 0; Transform.y[id] = 0; ConstructionProgress[id] = 0;
        for (const column of Object.values(HeroCooldowns)) column[id] = 0;
    }
    for (let f = 0; f < 4; f++) {
        OfficerCooldowns.rallyHornCd[f] = 0; OfficerCooldowns.fearRoarCd[f] = 0;
        OfficerCooldowns.holdLineCd[f] = 0;
        CommanderState.cd1[f] = 0; CommanderState.cd2[f] = 0;
        CommanderState.cd3[f] = 0; CommanderState.cd4[f] = 0;
    }
    Object.assign(MajorDiplomacy, MAJOR_DIPLOMACY_DEFAULTS);
    CityStates.length = 0;
    vi.restoreAllMocks();
});

/** Runs `mutate`, asserts the checksum moved, then restores via `restore`. */
function expectDivergence(controller: LockstepController, base: number, mutate: () => void, restore: () => void) {
    mutate();
    expect(controller.calculateStateChecksum()).not.toBe(base);
    restore();
    expect(controller.calculateStateChecksum()).toBe(base);
}

describe('calculateStateChecksum phase 1: cooldowns', () => {
    it('changes with each per-entity and per-faction cooldown', () => {
        const { controller } = makeController();
        placeRendered(UNIT);
        placeRendered(HERO, true);
        const base = controller.calculateStateChecksum();
        expect(controller.calculateStateChecksum()).toBe(base);

        const columns: [Float32Array, number][] = [
            [Combat.attackCooldown, UNIT], [AbilityCooldown, UNIT],
            [HealAuraCooldown, UNIT], [MineCooldown, UNIT],
            ...Object.values(HeroCooldowns).map(c => [c, HERO] as [Float32Array, number]),
            [OfficerCooldowns.rallyHornCd, 1], [OfficerCooldowns.fearRoarCd, 1],
            [OfficerCooldowns.holdLineCd, 1],
            [CommanderState.cd1, 1], [CommanderState.cd2, 1],
            [CommanderState.cd3, 1], [CommanderState.cd4, 1],
        ];
        for (const [column, id] of columns) {
            expectDivergence(controller, base, () => { column[id] = 2.5; }, () => { column[id] = 0; });
        }
    });

    it('quantises cooldowns to simulation ticks', () => {
        const { controller } = makeController();
        placeRendered(UNIT);
        Combat.attackCooldown[UNIT] = 1;
        const base = controller.calculateStateChecksum();
        Combat.attackCooldown[UNIT] = 1 + 0.001; // below one tick (1/60 s)
        expect(controller.calculateStateChecksum()).toBe(base);
        Combat.attackCooldown[UNIT] = 1 + 1 / 60;
        expect(controller.calculateStateChecksum()).not.toBe(base);
    });
});

describe('calculateStateChecksum phase 2: production queues', () => {
    it('changes with every queue item field and ignores empty queues', () => {
        const { game, controller } = makeController();
        placeRendered(BARRACKS);
        const base = controller.calculateStateChecksum();

        // A locally opened building panel creates an empty entry: no desync.
        game.productionQueues.set(BARRACKS, []);
        expect(controller.calculateStateChecksum()).toBe(base);

        const item: ProductionQueueItem = {
            id: 'q1', unitName: 'Fighter', faction: 0, trainTime: 10, progress: 2,
            costs: { gold: 50, wood: 0, stone: 0, food: 1 },
        };
        game.productionQueues.set(BARRACKS, [item]);
        const queued = controller.calculateStateChecksum();
        expect(queued).not.toBe(base);

        const fields: [() => void, () => void][] = [
            [() => { item.id = 'q2'; }, () => { item.id = 'q1'; }],
            [() => { item.unitName = 'Archer'; }, () => { item.unitName = 'Fighter'; }],
            [() => { item.faction = 1; }, () => { item.faction = 0; }],
            [() => { item.trainTime = 11; }, () => { item.trainTime = 10; }],
            [() => { item.progress = 3; }, () => { item.progress = 2; }],
            [() => { item.costs.gold = 51; }, () => { item.costs.gold = 50; }],
            [() => { item.costs.food = 2; }, () => { item.costs.food = 1; }],
            // Queue order matters: a second item changes the hash.
            [() => { game.productionQueues.get(BARRACKS)!.push({ ...item, id: 'q2' }); },
             () => { game.productionQueues.get(BARRACKS)!.pop(); }],
        ];
        for (const [mutate, restore] of fields) expectDivergence(controller, queued, mutate, restore);
    });
});

describe('calculateStateChecksum phase 3: diplomacy', () => {
    it('changes with every MajorDiplomacy field', () => {
        const { controller } = makeController();
        const base = controller.calculateStateChecksum();
        const fields: [() => void, () => void][] = [
            [() => { MajorDiplomacy.napTimer = 60; }, () => { MajorDiplomacy.napTimer = 0; }],
            [() => { MajorDiplomacy.napCooldown = 30; }, () => { MajorDiplomacy.napCooldown = 0; }],
            [() => { MajorDiplomacy.tributeDemanded = 200; }, () => { MajorDiplomacy.tributeDemanded = 0; }],
            [() => { MajorDiplomacy.tributeDemandTimer = 15; }, () => { MajorDiplomacy.tributeDemandTimer = 0; }],
            [() => { MajorDiplomacy.aiRelation = -49; }, () => { MajorDiplomacy.aiRelation = MAJOR_DIPLOMACY_DEFAULTS.aiRelation; }],
            [() => { MajorDiplomacy.isDishonored = true; }, () => { MajorDiplomacy.isDishonored = false; }],
        ];
        for (const [mutate, restore] of fields) expectDivergence(controller, base, mutate, restore);
    });

    it('changes with every city-state field, independent of insertion order', () => {
        const { controller } = makeController();
        const make = (id: number): CityStateData => ({
            id, type: 'centaur', name: 'Centaur Clan', playerInfluence: 15, aiInfluence: 15,
            suzerain: -1, isPuppet: false, isRazed: false, callToArmsCooldown: 0,
            tradeTributeTimer: 45, questTargetCampId: -1, questRewardClaimed: false, x: 500, y: 600,
        });
        const a = make(40);
        const b = make(41);
        CityStates.push(a, b);
        const base = controller.calculateStateChecksum();
        CityStates.length = 0;
        CityStates.push(b, a); // same state, other insertion order
        expect(controller.calculateStateChecksum()).toBe(base);

        const fields: [() => void, () => void][] = [
            [() => { a.type = 'goblin'; }, () => { a.type = 'centaur'; }],
            [() => { a.playerInfluence = 40; }, () => { a.playerInfluence = 15; }],
            [() => { a.aiInfluence = 40; }, () => { a.aiInfluence = 15; }],
            [() => { a.suzerain = 0; }, () => { a.suzerain = -1; }],
            [() => { a.isPuppet = true; }, () => { a.isPuppet = false; }],
            [() => { a.isRazed = true; }, () => { a.isRazed = false; }],
            [() => { a.callToArmsCooldown = 60; }, () => { a.callToArmsCooldown = 0; }],
            [() => { a.tradeTributeTimer = 44; }, () => { a.tradeTributeTimer = 45; }],
            [() => { a.questTargetCampId = 99; }, () => { a.questTargetCampId = -1; }],
            [() => { a.questRewardClaimed = true; }, () => { a.questRewardClaimed = false; }],
            [() => { a.x = 501; }, () => { a.x = 500; }],
            [() => { a.y = 601; }, () => { a.y = 600; }],
        ];
        for (const [mutate, restore] of fields) expectDivergence(controller, base, mutate, restore);
    });
});

describe('calculateStateChecksum phase 4: economy', () => {
    it('changes with favor, prices, futures, routes, counters and tariff', () => {
        const { game, controller } = makeController();
        const economy = game.economyManager;
        const base = controller.calculateStateChecksum();

        const fields: [() => void, () => void][] = [
            [() => { game.favor = 51; }, () => { game.favor = 50; }],
            [() => { game.aiFavor = 51; }, () => { game.aiFavor = 50; }],
            [() => { economy.prices.wood.buy = 121; }, () => { economy.prices.wood.buy = 120; }],
            [() => { economy.prices.mithril.sell = 181; }, () => { economy.prices.mithril.sell = 180; }],
            [() => { economy.supplyLineCollapseTimer[1] = 30; }, () => { economy.supplyLineCollapseTimer[1] = 0; }],
            [() => { economy.recentCaravanLosses[1] = 2; }, () => { economy.recentCaravanLosses[1] = 0; }],
            [() => { economy.activeTariff = { fromFaction: 0, onFaction: 1, rate: 0.15 }; },
             () => { economy.activeTariff = null; }],
        ];
        for (const [mutate, restore] of fields) expectDivergence(controller, base, mutate, restore);

        const contract = {
            id: 'contract_1', faction: 0, type: 'long', commodity: 'wood',
            strikePrice: 120, cost: 100, timeRemaining: 45, duration: 45,
        };
        economy.activeFutures.push(contract);
        const withFuture = controller.calculateStateChecksum();
        expect(withFuture).not.toBe(base);
        const futureFields: [() => void, () => void][] = [
            [() => { contract.type = 'short'; }, () => { contract.type = 'long'; }],
            [() => { contract.commodity = 'stone'; }, () => { contract.commodity = 'wood'; }],
            [() => { contract.strikePrice = 121; }, () => { contract.strikePrice = 120; }],
            [() => { contract.cost = 101; }, () => { contract.cost = 100; }],
            [() => { contract.timeRemaining = 44; }, () => { contract.timeRemaining = 45; }],
            [() => { contract.faction = 1; }, () => { contract.faction = 0; }],
        ];
        for (const [mutate, restore] of futureFields) expectDivergence(controller, withFuture, mutate, restore);
        economy.activeFutures.length = 0;
        expect(controller.calculateStateChecksum()).toBe(base);

        const route = {
            id: 'route_1_9', caravanId: 9, faction: 0, tier: 1, homeX: 100, homeY: 100,
            targetX: 900, targetY: 900, distance: 1131, cargoValue: 60, profitPerTrip: 30,
            status: 'Outbound',
        };
        economy.tradeRoutes.push(route);
        const withRoute = controller.calculateStateChecksum();
        expect(withRoute).not.toBe(base);
        const routeFields: [() => void, () => void][] = [
            [() => { route.status = 'Returning'; }, () => { route.status = 'Outbound'; }],
            [() => { route.cargoValue = 61; }, () => { route.cargoValue = 60; }],
            [() => { route.profitPerTrip = 31; }, () => { route.profitPerTrip = 30; }],
            [() => { route.tier = 2; }, () => { route.tier = 1; }],
            [() => { route.caravanId = 10; }, () => { route.caravanId = 9; }],
        ];
        for (const [mutate, restore] of routeFields) expectDivergence(controller, withRoute, mutate, restore);
    });
});

describe('calculateStateChecksum cost at MAX_ENTITIES', () => {
    it('hashes 10,000 rendered entities within a generous per-sample budget', () => {
        const { controller } = makeController();
        const savedMasks = Masks.slice();
        try {
            for (let i = 0; i < MAX_ENTITIES; i++) {
                Masks[i] = ComponentMask.Render | ComponentMask.Transform
                    | ComponentMask.Faction | ComponentMask.Combat;
                Transform.x[i] = i % 2000;
                Transform.y[i] = i % 1500;
                Combat.hp[i] = 100;
                Combat.attackCooldown[i] = (i % 60) / 60;
            }
            const measure = (label: string): number => {
                controller.calculateStateChecksum(); // warm up JIT
                const iterations = 20;
                const start = performance.now();
                let checksum = 0;
                for (let n = 0; n < iterations; n++) checksum = controller.calculateStateChecksum();
                const perCallMs = (performance.now() - start) / iterations;
                // Measurement, not a tight gate: sampled every 50 turns
                // (2.5 s), so even the generous bound is <0.1% of a turn.
                console.info(`[checksum-bench] ${label}: ${perCallMs.toFixed(3)} ms/sample, checksum=${checksum}`);
                expect(perCallMs).toBeLessThan(100);
                return checksum;
            };
            const plain = measure('10000 rendered entities');
            expect(controller.calculateStateChecksum()).toBe(plain);

            // Upper bound: every entity Hero-masked (32 extra cooldowns each).
            for (let i = 0; i < MAX_ENTITIES; i++) Masks[i] |= ComponentMask.Hero;
            measure('10000 rendered hero-masked entities');
        } finally {
            Masks.set(savedMasks);
            for (let i = 0; i < MAX_ENTITIES; i++) Combat.attackCooldown[i] = 0;
        }
    });
});
