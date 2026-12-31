import { materialize } from '../economy/Materialize';
import type { Game } from '../Game';
import { ActiveEntities, AutoCastAbility, ComponentMask, Faction, Masks, MAX_ENTITIES, Transform, UnitType } from '../ecs/Components';
import type { CommodityType } from '../economy/EconomyManager';
import { ITEM_DATABASE } from '../items/ItemDatabase';
import { LANDMARK_DATABASE } from '../dynastic/DynasticManager';

/**
 * Closed registry of the command-card actions that are not plain unit orders
 * (abilities, toggles, neutral shops, markets, relics, city-states...).
 *
 * The UI never calls these managers itself: it sends a UI_ACTION command
 * through the lockstep controller, which looks the action up here, checks
 * the actor, target and arguments against the entry, and only then runs it
 * for the issuing player on every peer at the same turn. A name that is not
 * in this table is ignored, so a peer can only trigger what the command card
 * offers.
 */

/** Resource cost paid from the issuer's pool. */
export interface UiActionCost {
    gold?: number;
    wood?: number;
    stone?: number;
    food?: number;
}

/** Everything an action runs with, already validated. */
export interface UiActionContext {
    game: Game;
    /** Index of the issuing player (0 or 1): the faction the action acts for. */
    player: number;
    /** Acting entity, or -1 when the action has none. */
    actor: number;
    /** Target entity, or -1 when the action has none. */
    target: number;
    x: number;
    y: number;
    value: number;
    param: string;
    /** True when the issuer can pay the cost now. */
    canAfford(cost: UiActionCost): boolean;
    /** Pays the cost from the issuer's pool; false (nothing paid) when unaffordable. */
    spend(cost: UiActionCost): boolean;
}

/**
 * - `owned`: an entity of the issuer, alive if it has combat stats.
 * - `usable`: an existing entity that is the issuer's or neutral (not the
 *   opponent's), such as a tavern, market, vault or city-state.
 * - `none`: no acting entity.
 */
export type UiActorRule = 'owned' | 'usable' | 'none';

/**
 * - `enemy` / `ally`: a living entity of another faction / of the issuer.
 * - `alive`: any living entity.
 * - `exists`: any existing entity.
 */
export type UiTargetRule = 'enemy' | 'ally' | 'alive' | 'exists';

export interface UiActionSpec {
    actor: UiActorRule;
    /** When set, the actor's UnitType must be one of these. */
    actorTypes?: readonly number[];
    target?: UiTargetRule;
    /** When set, the target's UnitType must be one of these. */
    targetTypes?: readonly number[];
    /** The action needs a finite targetX / targetY. */
    point?: boolean;
    /** When set, `value` must be one of these. */
    values?: readonly number[];
    /** When set, `param` must be one of these. */
    params?: readonly string[];
    /** Extra check that needs game state; runs after the generic checks. */
    check?: (c: UiActionContext) => boolean;
    run: (c: UiActionContext) => void;
}

const AUTO_CAST_FLAGS: readonly number[] = Object.values(AutoCastAbility);
const INVENTORY_SLOTS = [0, 1, 2, 3, 4, 5] as const;
const ESPIONAGE_TECHS = ['deepCover', 'shrapnelSatchels', 'nightshadeToxins', 'spyNetwork'] as const;
const TRADE_HUB_TYPES = [5, 10, 106, 107] as const;
const CITY_STATE_TYPES = [149, 150, 151] as const;
const COMMODITIES: readonly CommodityType[] = ['wood', 'stone', 'food', 'mithril'];
/** The side the AI director's extortion demands target (AIDirector). */
const EXTORTED_FACTION = 0;

/**
 * Trade hubs a player may route a caravan between, lowest id first: markets,
 * town halls and outposts that are the player's own or neutral.
 */
function tradeHubsOf(player: number): number[] {
    const hubs: number[] = [];
    const dense = ActiveEntities.dense;
    const count = ActiveEntities.count;
    for (let idx = 0; idx < count; idx++) {
        const i = dense[idx];
        if (Masks[i] === 0 || !(TRADE_HUB_TYPES as readonly number[]).includes(UnitType[i])) continue;
        if ((Masks[i] & ComponentMask.Faction) !== 0) {
            const f = Faction[i];
            if (f !== player && (f === 0 || f === 1)) continue;
        }
        hubs.push(i);
    }
    hubs.sort((a, b) => a - b);
    return hubs;
}

/** An action of one of the issuer's units with no other argument. */
function own(run: (c: UiActionContext) => void, actorTypes?: readonly number[]): UiActionSpec {
    return { actor: 'owned', actorTypes, run };
}

/** An action of one of the issuer's units against another entity. */
function ownAt(target: UiTargetRule, run: (c: UiActionContext) => void): UiActionSpec {
    return { actor: 'owned', target, run };
}

/** An action of one of the issuer's units aimed at a point. */
function ownPoint(run: (c: UiActionContext) => void): UiActionSpec {
    return { actor: 'owned', point: true, run };
}

function isFallenHeroOf(c: UiActionContext): boolean {
    return c.game.heroManager.getFallenHeroes(c.player).some(h => h.id === c.param);
}

/** Hires one of the tavern heroes next to the tavern for 500 gold and 100 wood. */
function hireTavernHero(c: UiActionContext, spawn: (faction: number, x: number, y: number) => number) {
    if (!c.spend({ gold: 500, wood: 100 })) return;
    const x = Transform.x[c.actor];
    const y = Transform.y[c.actor];
    materialize(spawn(c.player, x + 40, y + 40), 'hero');
    if (c.player === c.game.localPlayerIndex) c.game.audio.playSpatial('build', x, y, 0, 0);
}

export const UI_ACTIONS = {
    // ── Buildings ──────────────────────────────────────────────────────────
    toggleTreeRoot: own(c => c.game.combatManager.toggleTreeRoot(c.actor)),
    callToArms: own(c => c.game.combatManager.callToArms(c.actor)),
    returnToWork: own(c => c.game.combatManager.returnToWork(c.actor)),
    setGateState: { actor: 'owned', values: [0, 1, 2], run: c => c.game.combatManager.setGateState(c.actor, c.value as 0 | 1 | 2) },
    dismountWall: own(c => c.game.combatManager.dismountWall(c.actor)),
    upgradeTdTower: {
        actor: 'owned',
        check: c => c.game.tdManager.isUpgradeOption(c.actor, c.value),
        run: c => { c.game.tdManager.upgradeTower(c.actor, c.value); },
    },
    toggleDrawbridge: own(c => c.game.castleManager.toggleDrawbridge(c.actor)),
    ignitePitchTrap: own(c => c.game.castleManager.ignitePitchTrap(c.actor)),
    setCastleRations: {
        actor: 'none', values: [0, 1, 2, 3, 4],
        run: c => { c.game.castleManager.setRationLevel(c.player, c.value); },
    },
    setCastleTaxRate: {
        actor: 'none', values: [-4, -2, 0, 2, 4, 6, 8],
        run: c => { c.game.castleManager.setTaxRate(c.player, c.value); },
    },
    setCastleAle: {
        actor: 'none', values: [0, 1, 2, 3],
        run: c => { c.game.castleManager.setAleConsumption(c.player, c.value); },
    },
    hostRoyalFeast: {
        actor: 'none',
        run: c => { c.game.castleManager.hostRoyalFeast(c.player); },
    },
    strongholdLockdown: {
        actor: 'none', values: [0, 1],
        run: c => { c.game.castleManager.toggleStrongholdLockdown(c.player, c.value === 1); },
    },
    igniteStrongholdPitch: {
        actor: 'none',
        run: c => { c.game.castleManager.igniteAllPitchTraps(c.player); },
    },

    // ── Heroes ─────────────────────────────────────────────────────────────
    dropItem: { actor: 'owned', values: INVENTORY_SLOTS, run: c => { c.game.heroManager.dropItem(c.actor, c.value); } },
    toggleAutoCast: { actor: 'owned', values: AUTO_CAST_FLAGS, run: c => c.game.combatManager.toggleAutoCast(c.actor, c.value) },
    learnHeroSkill: {
        actor: 'owned', values: [1, 2, 3, 4],
        check: c => c.game.heroManager.isHero(c.actor),
        run: c => { c.game.heroManager.learnSkill(c.actor, c.value as 1 | 2 | 3 | 4); },
    },
    allocateHeroTalent: {
        actor: 'owned', values: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
        check: c => c.game.heroManager.isHero(c.actor),
        run: c => {
            const branch = (Math.floor(c.value / 4) + 1) as 1 | 2 | 3;
            const nodeIdx = c.value % 4;
            c.game.heroManager.allocateTalentPoint(c.actor, branch, nodeIdx);
        },
    },
    socketHeroGem: {
        actor: 'owned', params: ['weapon', 'armor', 'accessory'], values: [0, 1, 2, 3, 4, 5],
        check: c => c.game.heroManager.isHero(c.actor),
        run: c => { c.game.heroManager.socketGem(c.actor, c.param as 'weapon' | 'armor' | 'accessory', c.value); },
    },
    completeHeroAscension: {
        actor: 'owned',
        check: c => c.game.heroManager.isHero(c.actor),
        run: c => { c.game.heroManager.completeAscensionTrial(c.actor); },
    },
    chooseAscendancy: {
        actor: 'owned', values: [1, 2],
        run: c => { c.game.heroManager.chooseAscendancy(c.actor, c.value as 1 | 2); },
    },
    respecAscendancy: own(c => { c.game.heroManager.respecAscendancy(c.actor); }),
    toggleMount: own(c => { c.game.combatManager.toggleMount(c.actor); }),
    depositHeroRelics: own(c => { c.game.combatManager.depositHeroRelicsIntoNearestVault(c.actor); }),

    // ── Hero altar: revival and divine rites ───────────────────────────────
    startRevive: {
        actor: 'usable', actorTypes: [52], values: [0, 1], check: isFallenHeroOf,
        run: c => { c.game.heroManager.startRevive(c.param, c.actor, c.value === 1); },
    },
    cancelRevive: { actor: 'none', check: isFallenHeroOf, run: c => { c.game.heroManager.cancelRevive(c.param); } },
    invokeDivineBlessing: {
        actor: 'usable', actorTypes: [52],
        run: c => { c.game.combatManager.invokeDivineBlessing(c.player); },
    },
    summonDivineAvatar: {
        actor: 'usable', actorTypes: [52], point: true,
        run: c => { c.game.combatManager.summonDivineAvatar(c.player, c.x, c.y); },
    },

    // ── Neutral buildings ──────────────────────────────────────────────────
    hireCaskwarden: {
        actor: 'usable', actorTypes: [51],
        run: c => hireTavernHero(c, (f, x, y) => c.game.combatManager.spawnCaskwarden(f, x, y)),
    },
    hireDarkRanger: {
        actor: 'usable', actorTypes: [51],
        run: c => hireTavernHero(c, (f, x, y) => c.game.combatManager.spawnDarkRanger(f, x, y)),
    },
    buyShopItem: {
        // The actor is the issuer's hero receiving the item; the target is the shop.
        actor: 'owned', target: 'exists', targetTypes: [97],
        check: c => Object.prototype.hasOwnProperty.call(ITEM_DATABASE, c.param) && c.game.heroManager.isHero(c.actor),
        run: c => {
            const def = ITEM_DATABASE[c.param];
            const cost = { gold: def.cost.gold, wood: def.cost.wood };
            if (!c.canAfford(cost) || !c.game.heroManager.addItem(c.actor, c.param)) return;
            c.spend(cost);
            if (c.player === c.game.localPlayerIndex) {
                c.game.audio.playSpatial('build', Transform.x[c.actor], Transform.y[c.actor], 0, 0);
            }
        },
    },
    hireMercenary: {
        actor: 'usable', actorTypes: [103, 104], values: [99, 100, 101, 102, 105],
        run: c => { c.game.combatManager.hireMercenary(c.actor, c.value, c.player); },
    },
    gearlingMapReveal: {
        actor: 'usable', actorTypes: [104], point: true,
        run: c => { c.game.combatManager.triggerGearlingMapReveal(c.player, c.x, c.y); },
    },
    spawnCaravan: {
        actor: 'usable', actorTypes: [107], target: 'exists', targetTypes: TRADE_HUB_TYPES, values: [1, 2, 3],
        run: c => { c.game.economyManager.spawnCaravan(c.player, c.actor, c.target, c.value as 1 | 2 | 3); },
    },
    buyCommodity: {
        actor: 'usable', actorTypes: [107], params: ['wood', 'stone'],
        run: c => { c.game.economyManager.buyCommodity(c.player, c.param as 'wood' | 'stone', 100); },
    },
    sellCommodity: {
        actor: 'usable', actorTypes: [107], params: ['wood', 'stone'],
        run: c => { c.game.economyManager.sellCommodity(c.player, c.param as 'wood' | 'stone', 100); },
    },
    // Commodity exchange window (not tied to a building).
    exchangeBuy: {
        actor: 'none', params: COMMODITIES,
        run: c => { c.game.economyManager.buyCommodity(c.player, c.param as CommodityType, 100); },
    },
    exchangeSell: {
        actor: 'none', params: COMMODITIES,
        run: c => { c.game.economyManager.sellCommodity(c.player, c.param as CommodityType, 100); },
    },
    signFuturesContract: {
        // value 1 = long, 0 = short.
        actor: 'none', params: COMMODITIES, values: [0, 1],
        run: c => { c.game.economyManager.buyFuturesContract(c.player, c.value === 1 ? 'long' : 'short', c.param as CommodityType, 100); },
    },
    dispatchCaravan: {
        // Between the issuer's first two trade hubs, or a round trip from the only one.
        actor: 'none', values: [1, 2, 3],
        run: c => {
            const hubs = tradeHubsOf(c.player);
            if (hubs.length === 0) return;
            c.game.economyManager.spawnCaravan(c.player, hubs[0], hubs[hubs.length >= 2 ? 1 : 0], c.value as 1 | 2 | 3);
        },
    },
    sendGoldTribute: {
        actor: 'usable', actorTypes: [107],
        run: c => { c.game.economyManager.sendTribute(c.player, 1 - c.player, 'gold', 100); },
    },
    socketRune: {
        // Runes 1-4 go into the weapon socket, rune 5 (Earth) into the armor.
        actor: 'usable', actorTypes: [109], values: [1, 2, 3, 4, 5],
        run: c => { c.game.combatManager.craftAndSocketNearestHero(c.actor, c.value === 5 ? 'armor' : 'weapon', c.value); },
    },
    tamePet: {
        actor: 'usable', actorTypes: [110], values: [1, 2, 3, 4],
        run: c => { c.game.combatManager.tamePetForHero(c.actor, c.value); },
    },
    activateRelicPower: {
        actor: 'usable', actorTypes: [117], values: [1, 2, 3],
        run: c => { c.game.combatManager.activateRelicPower(c.actor, c.value as 1 | 2 | 3); },
    },
    unsocketRelic: {
        actor: 'usable', actorTypes: [117], values: [1, 2, 3],
        run: c => { c.game.combatManager.unsocketRelic(c.actor, c.value as 1 | 2 | 3); },
    },
    undockSiegeTower: own(c => c.game.combatManager.undockSiegeTower(c.actor), [128]),
    dockSiegeTower: {
        actor: 'owned', actorTypes: [128], target: 'alive', targetTypes: [11],
        run: c => c.game.combatManager.dockSiegeTower(c.actor, c.target),
    },
    repairBridge: {
        actor: 'usable', actorTypes: [129],
        run: c => { if (c.spend({ wood: 50, stone: 30 })) c.game.combatManager.repairBridge(c.actor); },
    },

    // ── Targeted interaction modes (flare, oil, miracle, wrath, strike) ──
    fireFlareGun: {
        actor: 'owned', actorTypes: [8, 21, 35, 152], point: true,
        run: c => { c.game.combatManager.fireFlareGun(c.actor, c.x, c.y); },
    },
    pourBoilingOil: {
        actor: 'owned', actorTypes: [252], point: true,
        run: c => { c.game.castleManager.pourBoilingOil(c.actor, c.x, c.y); },
    },
    invokeMiracle: {
        actor: 'usable', actorTypes: [116], point: true,
        run: c => { c.game.combatManager.invokeDivineMiracle(c.actor, c.x, c.y, c.player); },
    },
    invokeCelestialWrath: {
        actor: 'none', point: true,
        run: c => { c.game.combatManager.invokeCelestialWrath(c.player, c.x, c.y); },
    },
    invokeFactionBlessing: {
        actor: 'none',
        run: c => { c.game.combatManager.invokeDivineBlessing(c.player); },
    },
    invokeAstralOmen: {
        actor: 'none',
        run: c => { c.game.celestialManager.invokeAstralOmen(c.player); },
    },
    invokeBoonOffering: {
        actor: 'none',
        run: c => { c.game.celestialManager.invokeRelicBoonOffering(c.player); },
    },
    superweaponStrike: {
        actor: 'none', point: true,
        run: c => { c.game.superweaponManager.executeStrike(c.player, c.x, c.y); },
    },
    activatePowerOverdrive: {
        actor: 'none',
        run: c => { c.game.powerManager.activateOverdrive(c.player); },
    },
    triggerSatelliteScan: {
        actor: 'none', point: true,
        run: c => { c.game.radarManager.triggerFactionSatelliteScan(c.player, c.x, c.y); },
    },
    reCrewWeaponKit: {
        actor: 'owned', actorTypes: [0, 1, 2, 6], target: 'exists', targetTypes: [233],
        run: c => { c.game.tacticalCoverManager.reCrewWeaponKit(c.actor, c.target); },
    },

    // ── City-states ────────────────────────────────────────────────────────
    cityStateCallToArms: {
        actor: 'usable', actorTypes: CITY_STATE_TYPES,
        run: c => { c.game.combatManager.callCityStateToArms(c.actor, c.player); },
    },
    cityStateGoldTribute: {
        actor: 'usable', actorTypes: CITY_STATE_TYPES,
        run: c => { c.game.combatManager.sendCityStateGoldTribute(c.actor, c.player); },
    },
    cityStateMaterialTribute: {
        actor: 'usable', actorTypes: CITY_STATE_TYPES,
        run: c => { c.game.combatManager.sendCityStateMaterialTribute(c.actor, c.player); },
    },
    subjugateCityState: {
        actor: 'usable', actorTypes: CITY_STATE_TYPES,
        run: c => { c.game.combatManager.subjugateCityState(c.actor, c.player); },
    },
    razeCityState: {
        actor: 'usable', actorTypes: CITY_STATE_TYPES,
        run: c => { c.game.combatManager.razeCityState(c.actor, c.player); },
    },

    // ── Espionage ──────────────────────────────────────────────────────────
    researchEspionageTech: {
        actor: 'none', params: ESPIONAGE_TECHS,
        run: c => { c.game.combatManager.researchEspionageTech(c.param as typeof ESPIONAGE_TECHS[number], c.player); },
    },
    toggleWorkerDisguise: own(c => c.game.combatManager.toggleWorkerDisguise(c.actor)),
    siphonGoldVault: ownAt('enemy', c => { c.game.combatManager.siphonGoldVault(c.actor, c.target); }),
    poisonWell: ownAt('enemy', c => { c.game.combatManager.poisonWell(c.actor, c.target); }),
    plantSatchelCharge: ownAt('enemy', c => { c.game.combatManager.plantSatchelCharge(c.actor, c.target); }),
    sabotageProductionQueue: ownAt('enemy', c => { c.game.combatManager.sabotageProductionQueue(c.actor, c.target); }),
    bribeEnemyUnit: ownAt('enemy', c => { c.game.combatManager.bribeEnemyUnit(c.actor, c.target); }),

    // ── Heroes and scouts ──────────────────────────────────────────────────
    respecTalents: {
        actor: 'owned', check: c => c.game.heroManager.isHero(c.actor),
        run: c => { c.game.heroManager.respecTalents(c.actor); },
    },

    // ── Workers ────────────────────────────────────────────────────────────
    assignWorkerToPray: own(c => { c.game.combatManager.assignWorkerToPray(c.actor); }, [1]),

    // ── Special units ──────────────────────────────────────────────────────
    castHolyPyreCleave: own(c => { c.game.combatManager.castHolyPyreCleave(c.actor); }),
    castSpellReflection: own(c => { c.game.combatManager.castSpellReflection(c.actor); }),
    castFlamethrowerBarrage: ownPoint(c => { c.game.combatManager.castFlamethrowerBarrage(c.actor, c.x, c.y); }),
    castSoulDrain: ownAt('enemy', c => { c.game.combatManager.castSoulDrain(c.actor, c.target); }),
    castBileBarrelToss: ownPoint(c => { c.game.combatManager.castBileBarrelToss(c.actor, c.x, c.y); }),
    castDarkSlumber: ownAt('enemy', c => { c.game.combatManager.castDarkSlumber(c.actor, c.target); }),
    toggleDruidBearForm: own(c => { c.game.combatManager.toggleDruidBearForm(c.actor); }),
    castFanOfKnives: own(c => { c.game.combatManager.castFanOfKnives(c.actor); }),
    spawnSmokeScreen: own(c => { c.game.tacticalCoverManager.spawnSmokeScreen(Transform.x[c.actor], Transform.y[c.actor]); }, [230]),
    launchParatrooperDrop: ownPoint(c => { c.game.combatManager.launchParatrooperDrop(c.actor, c.x, c.y); }),
    fireBroadsideVolley: own(c => { c.game.combatManager.fireBroadsideVolley(c.actor); }),
    initiateBombingRun: ownPoint(c => { c.game.combatManager.initiateBombingRun(c.actor, c.x, c.y); }),
    toggleBorerBurrow: own(c => { c.game.combatManager.toggleBorerBurrow(c.actor); }),
    excavateTransitTube: own(c => { c.game.combatManager.excavateTransitTube(c.actor); }),
    triggerSeismicFissure: own(c => { c.game.combatManager.triggerSeismicFissure(c.actor); }),
    emergeFromTube: own(c => { c.game.combatManager.emergeFromTube(c.actor); }),
    assignTradeRoute: ownPoint(c => { c.game.combatManager.assignTradeRoute(c.actor, c.x, c.y); }),
    castNagaEnsnare: ownAt('enemy', c => { c.game.combatManager.castNagaEnsnare(c.actor, c.target); }),
    castOgreBloodlust: ownAt('ally', c => { c.game.combatManager.castOgreBloodlust(c.actor, c.target); }),
    sapperDemolish: ownAt('enemy', c => { c.game.combatManager.sapperDemolish(c.actor, c.target); }),
    toggleStoneshrikeStoneForm: own(c => c.game.combatManager.toggleStoneshrikeStoneForm(c.actor), [62]),
    toggleTurtleSubmerge: own(c => c.game.combatManager.toggleTurtleSubmerge(c.actor), [60]),
    castWolfPounce: ownAt('enemy', c => { c.game.combatManager.castWolfPounce(c.actor, c.target); }),
    castBearRoar: own(c => { c.game.combatManager.castBearRoar(c.actor); }),
    castHawkDive: ownAt('enemy', c => { c.game.combatManager.castHawkDive(c.actor, c.target); }),
    castPantherAmbush: ownAt('enemy', c => { c.game.combatManager.castPantherAmbush(c.actor, c.target); }),
    rushObeliskCharge: own(c => { c.game.combatManager.rushObeliskCharge(c.actor); }),

    // ── Major-faction diplomacy ────────────────────────────────────────────
    // MajorDiplomacy is one shared relation between the two sides.
    proposeNonAggressionPact: {
        actor: 'none',
        run: c => { c.game.combatManager.proposeNonAggressionPact(c.player); },
    },
    breakNonAggressionPact: {
        actor: 'none',
        run: c => { c.game.combatManager.breakNonAggressionPact(c.player); },
    },
    /** 100 gold to the other side. */
    sendDiplomaticGift: {
        actor: 'none',
        run: c => { c.game.combatManager.sendDiplomaticGift(c.player, 1 - c.player, 100); },
    },
    /** The AI director demands tribute from side 0 only, so only side 0 answers it. */
    payExtortionTribute: {
        actor: 'none', check: c => c.player === EXTORTED_FACTION,
        run: c => { c.game.combatManager.payExtortionTribute(c.player); },
    },
    rejectExtortionTribute: {
        actor: 'none', check: c => c.player === EXTORTED_FACTION,
        run: c => { c.game.combatManager.rejectExtortionTribute(c.player); },
    },

    // ── Dynastic Ages & Wonders ────────────────────────────────────────────
    advanceDynasticAge: {
        actor: 'none',
        check: c => Object.prototype.hasOwnProperty.call(LANDMARK_DATABASE, c.value),
        run: c => { c.game.dynasticManager.advanceAgeWithLandmark(c.player, c.value); },
    },
    constructWonder: {
        actor: 'none',
        run: c => { c.game.dynasticManager.constructWonder(c.player); },
    },

    // ── Naval & Multi-Domain Admiralty ─────────────────────────────────────
    fireBroadside: {
        actor: 'owned', params: ['auto', 'port', 'starboard'],
        run: c => { c.game.navalManager.fireBroadside(c.actor, c.param as 'auto' | 'port' | 'starboard'); },
    },
    castFlagshipAbility: own(c => { c.game.navalManager.castFlagshipAbility(c.actor); }),
    grapplingBoarding: ownAt('enemy', c => { c.game.navalManager.executeGrapplingBoarding(c.actor, c.target); }),
    fireChainShot: ownAt('enemy', c => { c.game.navalManager.fireChainShot(c.actor, c.target); }),
    fireShoreBombardment: ownPoint(c => { c.game.combatManager.fireShoreBombardment(c.actor, c.x, c.y); }),
    deploySeaMine: own(c => { c.game.combatManager.deploySeaMine(c.actor); }),
    triggerSonarPing: own(c => { c.game.combatManager.triggerSonarPing(c.actor); }),
    amphibiousLanding: ownPoint(c => { c.game.combatManager.executeAmphibiousLanding(c.actor, c.x, c.y); }),
    fleetBroadsideSalvo: {
        actor: 'none',
        run: c => { c.game.navalManager.executeFleetBroadside(c.player); },
    },
    fleetSonarSweep: {
        actor: 'none',
        run: c => { c.game.navalManager.executeFleetSonarSweep(c.player); },
    },
    aerialBroadsideBarrage: {
        actor: 'none',
        run: c => { c.game.combatManager.fireAllReadyAerialBroadsides(c.player); },
    },
    aerialParatrooperDrop: {
        actor: 'none',
        run: c => {
            const hasPoint = Number.isFinite(c.x) && Number.isFinite(c.y) && (c.x !== 0 || c.y !== 0);
            c.game.combatManager.launchReadyParatrooperDrops(c.player, hasPoint ? c.x : undefined, hasPoint ? c.y : undefined);
        },
    },
    setAllBorersBurrowed: {
        actor: 'none', values: [0, 1],
        run: c => { c.game.combatManager.setAllBorersBurrowed(c.player, c.value === 1); },
    },
    triggerAllSeismicFissures: {
        actor: 'none',
        run: c => { c.game.combatManager.triggerReadyFissures(c.player); },
    },
    emergeAllTransitTubes: {
        actor: 'none',
        run: c => { c.game.combatManager.emergeAllTubes(c.player); },
    },
    setAllInfiltratorsDisguise: {
        actor: 'none', values: [0, 1],
        run: c => { c.game.combatManager.setAllInfiltratorsDisguised(c.player, c.value === 1); },
    },
    executeOpportunisticSpyOps: {
        actor: 'none',
        run: c => { c.game.combatManager.executeOpportunisticSpyOps(c.player); },
    },
} satisfies Record<string, UiActionSpec>;

export type UiActionName = keyof typeof UI_ACTIONS;

/** Arguments of a UI action, as the UI sends them. */
export interface UiActionArgs {
    actor?: number;
    target?: number;
    x?: number;
    y?: number;
    value?: number;
    param?: string;
}

/** The registry entry for a name, or undefined for anything not registered. */
export function getUiAction(name: unknown): UiActionSpec | undefined {
    if (typeof name !== 'string' || !Object.prototype.hasOwnProperty.call(UI_ACTIONS, name)) return undefined;
    return (UI_ACTIONS as Record<string, UiActionSpec>)[name];
}

/** True for an integer entity id inside the ECS arrays. */
export function isEntityIndex(id: unknown): id is number {
    return typeof id === 'number' && Number.isInteger(id) && id >= 0 && id < MAX_ENTITIES;
}
