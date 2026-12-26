import { afterEach, describe, expect, it, vi } from 'vitest';
import { LockstepController } from '../LockstepController';
import {
    MAX_ENTITIES, Masks, ComponentMask, Transform, Combat, Faction, UnitType, ConstructionProgress,
    AbilityCooldown, HealAuraCooldown, MineCooldown, FlareCooldowns, HeroCooldowns, HeroInventory,
    OfficerCooldowns, CommanderState, SuperweaponState, WorldBossSlayerBuff,
    PetCompanionState, TradeCaravanState, UnderdarkPortalState, TunnelBorerState, EarthShakerState,
    WorldBossState, RadarState, FortificationTrapState, CreepState, ObeliskState, AerialState,
    RelicVaultState, NavalCombatState, EspionageState,
    MajorDiplomacy, CityStates, type CityStateData,
} from '../../ecs/Components';
import { resetMatchGlobals } from '../../ecs/matchGlobals';
import { EconomyManager, type FuturesContract, type TradeRouteRecord } from '../../economy/EconomyManager';
import type { ProductionQueueItem } from '../../economy/productionQueues';
import { seedSimulationRandom } from '../../core/DeterministicRandom';
import type { Game } from '../../Game';
import type { ReplayManager } from '../../replay/ReplayManager';

const UNIT = 30;
const HERO = 31;
const BARRACKS = 32;
const FACTORY = 33;

function makeGame() {
    const game = {
        resources: 1000, wood: 500, stone: 300, food: 400, favor: 50,
        aiResources: 1000, aiWood: 500, aiStone: 300, aiFood: 400, aiFavor: 50,
        gameTime: 0,
        productionQueues: new Map<number, ProductionQueueItem[]>(),
        economyManager: null as unknown as EconomyManager,
    };
    game.economyManager = new EconomyManager(game as unknown as Game);
    return game;
}

function makeController() {
    const game = makeGame();
    const replay = { isRecording: false, recordTurn: vi.fn() };
    const controller = new LockstepController(
        game as unknown as Game,
        replay as unknown as ReplayManager,
    );
    seedSimulationRandom(1337);
    return { game, controller };
}

function placeRendered(id: number, extraMask = 0) {
    Masks[id] = ComponentMask.Render | ComponentMask.Transform | ComponentMask.Faction | ComponentMask.Combat | extraMask;
    Faction[id] = 0;
    UnitType[id] = extraMask & ComponentMask.Hero ? 15 : 0;
    Transform.x[id] = 200;
    Transform.y[id] = 250;
    Combat.hp[id] = 100;
    ConstructionProgress[id] = 0;
}

function clearEntity(id: number) {
    Masks[id] = 0;
    Faction[id] = 0;
    UnitType[id] = 0;
    Transform.x[id] = 0;
    Transform.y[id] = 0;
    Combat.hp[id] = 0;
    Combat.attackCooldown[id] = 0;
    ConstructionProgress[id] = 0;
    AbilityCooldown[id] = 0;
    HealAuraCooldown[id] = 0;
    MineCooldown[id] = 0;
    FlareCooldowns[id] = 0;
    PetCompanionState.abilityCooldown[id] = 0;
    TradeCaravanState.turretCooldown[id] = 0;
    UnderdarkPortalState.transitCooldown[id] = 0;
    TunnelBorerState.tubeCooldown[id] = 0;
    EarthShakerState.fissureCooldown[id] = 0;
    WorldBossState.abilityCooldown[id] = 0;
    RadarState.satelliteSweepTimer[id] = 0;
    FortificationTrapState.boilingOilCd[id] = 0;
    CreepState.bossAbilityTimer[id] = 0;
    ObeliskState.chargeTimer[id] = 0;
    AerialState.paratrooperCooldown[id] = 0;
    AerialState.broadsideCooldown[id] = 0;
    RelicVaultState.activeCd1[id] = 0;
    RelicVaultState.activeCd2[id] = 0;
    RelicVaultState.activeCd3[id] = 0;
    NavalCombatState.broadsidePortCd[id] = 0;
    NavalCombatState.broadsideStarboardCd[id] = 0;
    NavalCombatState.chainShotCd[id] = 0;
    NavalCombatState.broadsideCooldown[id] = 0;
    NavalCombatState.shoreBombardCooldown[id] = 0;
    NavalCombatState.mineCooldown[id] = 0;
    NavalCombatState.flagshipAbilityCd[id] = 0;
    EspionageState.goldSiphonCooldown[id] = 0;
    EspionageState.poisonWellCooldown[id] = 0;
    EspionageState.satchelCooldown[id] = 0;
    EspionageState.sabotageQueueCooldown[id] = 0;
    EspionageState.briberyCooldown[id] = 0;
    for (const col of Object.values(HeroCooldowns)) col[id] = 0;
}

function expectDivergence(controller: LockstepController, base: number, mutate: () => void, restore: () => void) {
    mutate();
    expect(controller.calculateStateChecksum()).not.toBe(base);
    restore();
    expect(controller.calculateStateChecksum()).toBe(base);
}

afterEach(() => {
    for (const id of [UNIT, HERO, BARRACKS, FACTORY]) clearEntity(id);
    resetMatchGlobals();
    vi.restoreAllMocks();
});

describe('calculateStateChecksum phase 1: cooldowns', () => {
    it('changes with each per-entity and per-faction cooldown', () => {
        const { controller } = makeController();
        placeRendered(UNIT);
        placeRendered(HERO, ComponentMask.Hero);
        const base = controller.calculateStateChecksum();

        const cases: [() => void, () => void][] = [
            [() => { Combat.attackCooldown[UNIT] = 1.5; }, () => { Combat.attackCooldown[UNIT] = 0; }],
            [() => { AbilityCooldown[UNIT] = 4; }, () => { AbilityCooldown[UNIT] = 0; }],
            [() => { HealAuraCooldown[UNIT] = 2; }, () => { HealAuraCooldown[UNIT] = 0; }],
            [() => { MineCooldown[UNIT] = 3; }, () => { MineCooldown[UNIT] = 0; }],
            [() => { FlareCooldowns[UNIT] = 12; }, () => { FlareCooldowns[UNIT] = 0; }],
            [() => { PetCompanionState.abilityCooldown[UNIT] = 5; }, () => { PetCompanionState.abilityCooldown[UNIT] = 0; }],
            [() => { TradeCaravanState.turretCooldown[UNIT] = 1; }, () => { TradeCaravanState.turretCooldown[UNIT] = 0; }],
            [() => { UnderdarkPortalState.transitCooldown[UNIT] = 2; }, () => { UnderdarkPortalState.transitCooldown[UNIT] = 0; }],
            [() => { TunnelBorerState.tubeCooldown[UNIT] = 8; }, () => { TunnelBorerState.tubeCooldown[UNIT] = 0; }],
            [() => { EarthShakerState.fissureCooldown[UNIT] = 7; }, () => { EarthShakerState.fissureCooldown[UNIT] = 0; }],
            [() => { WorldBossState.abilityCooldown[UNIT] = 9; }, () => { WorldBossState.abilityCooldown[UNIT] = 0; }],
            [() => { RadarState.satelliteSweepTimer[UNIT] = 15; }, () => { RadarState.satelliteSweepTimer[UNIT] = 0; }],
            [() => { FortificationTrapState.boilingOilCd[UNIT] = 6; }, () => { FortificationTrapState.boilingOilCd[UNIT] = 0; }],
            [() => { CreepState.bossAbilityTimer[UNIT] = 4; }, () => { CreepState.bossAbilityTimer[UNIT] = 0; }],
            [() => { ObeliskState.chargeTimer[UNIT] = 20; }, () => { ObeliskState.chargeTimer[UNIT] = 0; }],
            [() => { AerialState.paratrooperCooldown[UNIT] = 10; }, () => { AerialState.paratrooperCooldown[UNIT] = 0; }],
            [() => { AerialState.broadsideCooldown[UNIT] = 3; }, () => { AerialState.broadsideCooldown[UNIT] = 0; }],
            [() => { RelicVaultState.activeCd1[UNIT] = 5; }, () => { RelicVaultState.activeCd1[UNIT] = 0; }],
            [() => { RelicVaultState.activeCd2[UNIT] = 5; }, () => { RelicVaultState.activeCd2[UNIT] = 0; }],
            [() => { RelicVaultState.activeCd3[UNIT] = 5; }, () => { RelicVaultState.activeCd3[UNIT] = 0; }],
            [() => { NavalCombatState.broadsidePortCd[UNIT] = 3; }, () => { NavalCombatState.broadsidePortCd[UNIT] = 0; }],
            [() => { NavalCombatState.broadsideStarboardCd[UNIT] = 3; }, () => { NavalCombatState.broadsideStarboardCd[UNIT] = 0; }],
            [() => { NavalCombatState.chainShotCd[UNIT] = 4; }, () => { NavalCombatState.chainShotCd[UNIT] = 0; }],
            [() => { NavalCombatState.broadsideCooldown[UNIT] = 4; }, () => { NavalCombatState.broadsideCooldown[UNIT] = 0; }],
            [() => { NavalCombatState.shoreBombardCooldown[UNIT] = 6; }, () => { NavalCombatState.shoreBombardCooldown[UNIT] = 0; }],
            [() => { NavalCombatState.mineCooldown[UNIT] = 8; }, () => { NavalCombatState.mineCooldown[UNIT] = 0; }],
            [() => { NavalCombatState.flagshipAbilityCd[UNIT] = 12; }, () => { NavalCombatState.flagshipAbilityCd[UNIT] = 0; }],
            [() => { EspionageState.goldSiphonCooldown[UNIT] = 5; }, () => { EspionageState.goldSiphonCooldown[UNIT] = 0; }],
            [() => { EspionageState.poisonWellCooldown[UNIT] = 5; }, () => { EspionageState.poisonWellCooldown[UNIT] = 0; }],
            [() => { EspionageState.satchelCooldown[UNIT] = 5; }, () => { EspionageState.satchelCooldown[UNIT] = 0; }],
            [() => { EspionageState.sabotageQueueCooldown[UNIT] = 5; }, () => { EspionageState.sabotageQueueCooldown[UNIT] = 0; }],
            [() => { EspionageState.briberyCooldown[UNIT] = 5; }, () => { EspionageState.briberyCooldown[UNIT] = 0; }],
            // Per-hero cooldowns
            ...Object.values(HeroCooldowns).map((col): [() => void, () => void] => [
                () => { col[HERO] = 10; },
                () => { col[HERO] = 0; },
            ]),
            // Hero inventory item cooldown
            [
                () => { HeroInventory.set(HERO, [{ itemId: 'potion_hp', charges: 2, cooldownTimer: 5 }]); },
                () => { HeroInventory.delete(HERO); },
            ],
            // Per-faction cooldowns
            [() => { OfficerCooldowns.rallyHornCd[0] = 12; }, () => { OfficerCooldowns.rallyHornCd[0] = 0; }],
            [() => { OfficerCooldowns.fearRoarCd[1] = 18; }, () => { OfficerCooldowns.fearRoarCd[1] = 0; }],
            [() => { OfficerCooldowns.holdLineCd[0] = 20; }, () => { OfficerCooldowns.holdLineCd[0] = 0; }],
            [() => { CommanderState.cd1[0] = 10; }, () => { CommanderState.cd1[0] = 0; }],
            [() => { CommanderState.cd2[1] = 15; }, () => { CommanderState.cd2[1] = 0; }],
            [() => { CommanderState.cd3[0] = 25; }, () => { CommanderState.cd3[0] = 0; }],
            [() => { CommanderState.cd4[1] = 40; }, () => { CommanderState.cd4[1] = 0; }],
            [() => { SuperweaponState.chargeTimer[0] = 120; }, () => { SuperweaponState.chargeTimer[0] = 0; }],
            [() => { SuperweaponState.isReady[1] = 1; }, () => { SuperweaponState.isReady[1] = 0; }],
            [() => { WorldBossSlayerBuff.playerSlayerTimer = 60; }, () => { WorldBossSlayerBuff.playerSlayerTimer = 0; }],
            [() => { WorldBossSlayerBuff.aiSlayerTimer = 60; }, () => { WorldBossSlayerBuff.aiSlayerTimer = 0; }],
        ];

        for (const [mutate, restore] of cases) {
            expectDivergence(controller, base, mutate, restore);
        }
    });

    it('quantises cooldowns to simulation ticks', () => {
        const { controller } = makeController();
        placeRendered(UNIT);
        Combat.attackCooldown[UNIT] = 1;
        const base = controller.calculateStateChecksum();

        // Sub-tick float drift stays within the same 60 Hz tick bucket.
        Combat.attackCooldown[UNIT] = 1 + 0.001;
        expect(controller.calculateStateChecksum()).toBe(base);

        // One full 60 Hz simulation tick diverges cleanly.
        Combat.attackCooldown[UNIT] = 1 + 1 / 60;
        expect(controller.calculateStateChecksum()).not.toBe(base);
    });
});

describe('calculateStateChecksum phase 2: production queues', () => {
    it('changes with every queue item field and ignores empty queues', () => {
        const { game, controller } = makeController();
        const base = controller.calculateStateChecksum();

        // Empty queues must not perturb the checksum.
        game.productionQueues.set(BARRACKS, []);
        expect(controller.calculateStateChecksum()).toBe(base);

        const item: ProductionQueueItem = {
            id: 'q-1',
            unitName: 'Fighter',
            faction: 0,
            trainTime: 10,
            progress: 2.5,
            costs: { gold: 50, wood: 20, stone: 10, food: 5 },
        };
        game.productionQueues.set(BARRACKS, [item]);
        const queued = controller.calculateStateChecksum();
        expect(queued).not.toBe(base);

        const fields: [() => void, () => void][] = [
            [() => { item.id = 'q-2'; }, () => { item.id = 'q-1'; }],
            [() => { item.unitName = 'Archer'; }, () => { item.unitName = 'Fighter'; }],
            [() => { item.faction = 1; }, () => { item.faction = 0; }],
            [() => { item.trainTime = 12; }, () => { item.trainTime = 10; }],
            [() => { item.progress = 3.5; }, () => { item.progress = 2.5; }],
            [() => { item.costs.gold = 60; }, () => { item.costs.gold = 50; }],
            [() => { item.costs.wood = 30; }, () => { item.costs.wood = 20; }],
            [() => { item.costs.stone = 15; }, () => { item.costs.stone = 10; }],
            [() => { item.costs.food = 8; }, () => { item.costs.food = 5; }],
        ];
        for (const [mutate, restore] of fields) {
            expectDivergence(controller, queued, mutate, restore);
        }

        // Building insertion order in the Map must not change the checksum.
        const second: ProductionQueueItem = {
            id: 'q-9',
            unitName: 'Cavalry',
            faction: 1,
            trainTime: 15,
            progress: 1,
            costs: { gold: 90, wood: 0, stone: 0, food: 25 },
        };
        game.productionQueues.clear();
        game.productionQueues.set(BARRACKS, [item]);
        game.productionQueues.set(FACTORY, [second]);
        const orderA = controller.calculateStateChecksum();

        game.productionQueues.clear();
        game.productionQueues.set(FACTORY, [second]);
        game.productionQueues.set(BARRACKS, [item]);
        const orderB = controller.calculateStateChecksum();
        expect(orderB).toBe(orderA);
    });
});

describe('calculateStateChecksum phase 3: diplomacy', () => {
    it('changes with every MajorDiplomacy field', () => {
        const { controller } = makeController();
        const base = controller.calculateStateChecksum();

        const fields: [() => void, () => void][] = [
            [() => { MajorDiplomacy.napTimer = 45; }, () => { MajorDiplomacy.napTimer = 0; }],
            [() => { MajorDiplomacy.napCooldown = 30; }, () => { MajorDiplomacy.napCooldown = 0; }],
            [() => { MajorDiplomacy.tributeDemanded = 250; }, () => { MajorDiplomacy.tributeDemanded = 0; }],
            [() => { MajorDiplomacy.tributeDemandTimer = 15; }, () => { MajorDiplomacy.tributeDemandTimer = 0; }],
            [() => { MajorDiplomacy.aiRelation = 25; }, () => { MajorDiplomacy.aiRelation = -50; }],
            [() => { MajorDiplomacy.isDishonored = true; }, () => { MajorDiplomacy.isDishonored = false; }],
        ];
        for (const [mutate, restore] of fields) {
            expectDivergence(controller, base, mutate, restore);
        }
    });

    it('changes with every city-state field, independent of insertion order', () => {
        const { controller } = makeController();
        const csA: CityStateData = {
            id: 1,
            type: 'centaur',
            name: 'Sunhoof',
            playerInfluence: 40,
            aiInfluence: 20,
            suzerain: 0,
            isPuppet: false,
            isRazed: false,
            callToArmsCooldown: 10,
            tradeTributeTimer: 22,
            questTargetCampId: 3,
            questRewardClaimed: false,
            x: 800,
            y: 600,
        };
        const csB: CityStateData = {
            id: 2,
            type: 'goblin',
            name: 'Gearhaven',
            playerInfluence: 10,
            aiInfluence: 65,
            suzerain: 1,
            isPuppet: true,
            isRazed: false,
            callToArmsCooldown: 0,
            tradeTributeTimer: 5,
            questTargetCampId: 7,
            questRewardClaimed: true,
            x: 1600,
            y: 1200,
        };

        CityStates.push(csA, csB);
        const base = controller.calculateStateChecksum();

        // Reversing insertion order must yield the exact same checksum.
        CityStates.length = 0;
        CityStates.push(csB, csA);
        expect(controller.calculateStateChecksum()).toBe(base);

        const fields: [() => void, () => void][] = [
            [() => { csA.id = 9; }, () => { csA.id = 1; }],
            [() => { csA.type = 'troll'; }, () => { csA.type = 'centaur'; }],
            [() => { csA.name = 'Ironhoof'; }, () => { csA.name = 'Sunhoof'; }],
            [() => { csA.playerInfluence = 55; }, () => { csA.playerInfluence = 40; }],
            [() => { csA.aiInfluence = 35; }, () => { csA.aiInfluence = 20; }],
            [() => { csA.suzerain = -1; }, () => { csA.suzerain = 0; }],
            [() => { csA.isPuppet = true; }, () => { csA.isPuppet = false; }],
            [() => { csA.isRazed = true; }, () => { csA.isRazed = false; }],
            [() => { csA.callToArmsCooldown = 25; }, () => { csA.callToArmsCooldown = 10; }],
            [() => { csA.tradeTributeTimer = 30; }, () => { csA.tradeTributeTimer = 22; }],
            [() => { csA.questTargetCampId = 4; }, () => { csA.questTargetCampId = 3; }],
            [() => { csA.questRewardClaimed = true; }, () => { csA.questRewardClaimed = false; }],
            [() => { csA.x = 850; }, () => { csA.x = 800; }],
            [() => { csA.y = 650; }, () => { csA.y = 600; }],
        ];
        for (const [mutate, restore] of fields) {
            expectDivergence(controller, base, mutate, restore);
        }
    });
});

describe('calculateStateChecksum phase 4: economy', () => {
    it('changes with favor, prices, futures, routes, counters and tariff', () => {
        const { game, controller } = makeController();
        const econ = game.economyManager;

        const future: FuturesContract = {
            id: 'fut-1',
            faction: 0,
            type: 'long',
            commodity: 'wood',
            strikePrice: 120,
            cost: 80,
            timeRemaining: 45,
            duration: 60,
        };
        const route: TradeRouteRecord = {
            id: 'route-1',
            caravanId: 42,
            faction: 0,
            tier: 2,
            homeX: 100,
            homeY: 200,
            targetX: 900,
            targetY: 800,
            distance: 1000,
            cargoValue: 220,
            profitPerTrip: 180,
            status: 'Outbound',
        };
        econ.activeFutures.push(future);
        econ.tradeRoutes.push(route);

        const base = controller.calculateStateChecksum();

        const cases: [() => void, () => void][] = [
            // Favor
            [() => { game.favor = 75; }, () => { game.favor = 50; }],
            [() => { game.aiFavor = 90; }, () => { game.aiFavor = 50; }],
            // Prices
            [() => { econ.prices.wood.buy = 140; }, () => { econ.prices.wood.buy = 120; }],
            [() => { econ.prices.stone.sell = 105; }, () => { econ.prices.stone.sell = 90; }],
            [() => { econ.prices.food.baseBuy = 130; }, () => { econ.prices.food.baseBuy = 110; }],
            [() => { econ.prices.mithril.baseSell = 200; }, () => { econ.prices.mithril.baseSell = 180; }],
            [() => { econ.prices.wood.history.push(133); }, () => { econ.prices.wood.history.pop(); }],
            // Futures
            [() => { future.id = 'fut-2'; }, () => { future.id = 'fut-1'; }],
            [() => { future.faction = 1; }, () => { future.faction = 0; }],
            [() => { future.type = 'short'; }, () => { future.type = 'long'; }],
            [() => { future.commodity = 'mithril'; }, () => { future.commodity = 'wood'; }],
            [() => { future.strikePrice = 150; }, () => { future.strikePrice = 120; }],
            [() => { future.cost = 100; }, () => { future.cost = 80; }],
            [() => { future.timeRemaining = 30; }, () => { future.timeRemaining = 45; }],
            [() => { future.duration = 90; }, () => { future.duration = 60; }],
            // Routes
            [() => { route.id = 'route-2'; }, () => { route.id = 'route-1'; }],
            [() => { route.caravanId = 43; }, () => { route.caravanId = 42; }],
            [() => { route.faction = 1; }, () => { route.faction = 0; }],
            [() => { route.tier = 3; }, () => { route.tier = 2; }],
            [() => { route.homeX = 150; }, () => { route.homeX = 100; }],
            [() => { route.homeY = 250; }, () => { route.homeY = 200; }],
            [() => { route.targetX = 950; }, () => { route.targetX = 900; }],
            [() => { route.targetY = 850; }, () => { route.targetY = 800; }],
            [() => { route.distance = 1100; }, () => { route.distance = 1000; }],
            [() => { route.cargoValue = 260; }, () => { route.cargoValue = 220; }],
            [() => { route.profitPerTrip = 210; }, () => { route.profitPerTrip = 180; }],
            [() => { route.status = 'Returning'; }, () => { route.status = 'Outbound'; }],
            // Counters
            [() => { econ.supplyLineCollapseTimer[0] = 30; }, () => { econ.supplyLineCollapseTimer[0] = 0; }],
            [() => { econ.recentCaravanLosses[1] = 2; }, () => { econ.recentCaravanLosses[1] = 0; }],
            // Tariff
            [
                () => { econ.activeTariff = { fromFaction: 0, onFaction: 1, rate: 0.2 }; },
                () => { econ.activeTariff = null; },
            ],
        ];
        for (const [mutate, restore] of cases) {
            expectDivergence(controller, base, mutate, restore);
        }

        // Tariff field-level changes
        econ.activeTariff = { fromFaction: 0, onFaction: 1, rate: 0.2 };
        const tariffBase = controller.calculateStateChecksum();
        expectDivergence(
            controller,
            tariffBase,
            () => { econ.activeTariff = { fromFaction: 1, onFaction: 1, rate: 0.2 }; },
            () => { econ.activeTariff = { fromFaction: 0, onFaction: 1, rate: 0.2 }; },
        );
        expectDivergence(
            controller,
            tariffBase,
            () => { econ.activeTariff = { fromFaction: 0, onFaction: 0, rate: 0.2 }; },
            () => { econ.activeTariff = { fromFaction: 0, onFaction: 1, rate: 0.2 }; },
        );
        expectDivergence(
            controller,
            tariffBase,
            () => { econ.activeTariff = { fromFaction: 0, onFaction: 1, rate: 0.25 }; },
            () => { econ.activeTariff = { fromFaction: 0, onFaction: 1, rate: 0.2 }; },
        );
    });
});

describe('calculateStateChecksum cost at MAX_ENTITIES', () => {
    it('hashes 10,000 rendered entities within a generous per-sample budget', () => {
        const { controller } = makeController();
        const baseMask = ComponentMask.Render | ComponentMask.Transform | ComponentMask.Faction | ComponentMask.Combat;
        for (let i = 0; i < MAX_ENTITIES; i++) {
            Masks[i] = baseMask;
            UnitType[i] = i & 7;
            Faction[i] = i & 1;
            Transform.x[i] = (i * 13) & 2047;
            Transform.y[i] = (i * 17) & 2047;
            Combat.hp[i] = 100;
            Combat.attackCooldown[i] = (i & 3) * 0.25;
        }

        const samples = 10;
        controller.calculateStateChecksum(); // warmup
        const t0 = performance.now();
        let checksum = 0;
        for (let s = 0; s < samples; s++) checksum = controller.calculateStateChecksum();
        const perSampleMs = (performance.now() - t0) / samples;
        console.log(`[checksum-bench] ${MAX_ENTITIES} rendered entities: ${perSampleMs.toFixed(3)} ms/sample, checksum=${checksum}`);
        expect(perSampleMs).toBeLessThan(100);

        for (let i = 0; i < MAX_ENTITIES; i++) {
            Masks[i] = baseMask | ComponentMask.Hero;
            HeroCooldowns.battleCry[i] = (i & 1) ? 5 : 0;
        }
        controller.calculateStateChecksum(); // warmup
        const t1 = performance.now();
        let heroChecksum = 0;
        for (let s = 0; s < samples; s++) heroChecksum = controller.calculateStateChecksum();
        const heroPerSampleMs = (performance.now() - t1) / samples;
        console.log(`[checksum-bench] ${MAX_ENTITIES} rendered hero-masked entities: ${heroPerSampleMs.toFixed(3)} ms/sample, checksum=${heroChecksum}`);
        expect(heroPerSampleMs).toBeLessThan(100);

        for (let i = 0; i < MAX_ENTITIES; i++) {
            Masks[i] = 0;
            UnitType[i] = 0;
            Faction[i] = 0;
            Transform.x[i] = 0;
            Transform.y[i] = 0;
            Combat.hp[i] = 0;
            Combat.attackCooldown[i] = 0;
            HeroCooldowns.battleCry[i] = 0;
        }
    });
});
