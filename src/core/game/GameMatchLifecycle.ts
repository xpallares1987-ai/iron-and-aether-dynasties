import type { Game, StartGameOptions } from '../../Game';
import { createTechState } from '../../combat/TechState';
import { simulationRandom, seedSimulationRandom, createSimulationSeed } from '../DeterministicRandom';
import { aiDirectorRuns } from '../FactionSeats';
import {
    ActiveEntities,
    ComponentMask,
    Transform,
    Combat,
    Faction,
    UnitType,
    Masks,
    MAX_ENTITIES,
    HeroProgression,
    TowerDefenseState,
    SacredSiteState,
    GlobalCelestialState,
} from '../../ecs/Components';
import { getFactionObjectiveBonuses } from '../../world/SkirmishObjectives';
import { DEFAULT_SPATIAL_CELL_SIZE, createSpatialHashGridForWorld } from '../../ecs/SpatialHashGrid';
import { HeroManager } from '../../managers/HeroManager';
import { CreepManager } from '../../world/CreepManager';
import { CommanderManager } from '../../commander/CommanderManager';
import { DynasticManager } from '../../dynastic/DynasticManager';
import { MoraleManager } from '../../morale/MoraleManager';
import { TowerDefenseManager } from '../../td/TowerDefenseManager';
import { SuperweaponManager } from '../../superweapons/SuperweaponManager';
import { TacticalCoverManager } from '../../tactical/TacticalCoverManager';
import { RadarManager } from '../../radar/RadarManager';
import { CastleManager } from '../../castle/CastleManager';
import { PowerManager } from '../../power/PowerManager';
import { AIDirector } from '../../ai/AIDirector';
import { getAIDifficultyProfile } from '../../ai/AIDifficulty';
import { getAIPersonalityProfile } from '../../ai/AIPersonality';
import { getBattlefieldSectorLabel } from '../BattlefieldAlerts';
import { unitTypeNames } from '../../ui/UIConstants';
import { Scenarios, type ScenarioConfig } from '../../config/Scenarios';
import { getVeteranStatBonuses } from '../../campaign/RetinueAndCouncil';
import { MapManager } from '../../managers/MapManager';
import type { CustomMapData } from '../../config/CustomScenarioTypes';
import { CustomMapStorage } from '../../editor/CustomMapStorage';
import type { ReplayData } from '../../replay/ReplayTypes';
import { WeatherManager } from '../../weather/WeatherManager';
import { EconomyManager } from '../../economy/EconomyManager';
import { CelestialManager } from '../../celestial/CelestialManager';
import { computeDayNightLighting } from '../../render/DayNightLighting';
import { resetMatchGlobals } from '../../ecs/matchGlobals';
import { restoreFreshState } from '../freshState';
import { isTownHall, isBuildingType, isPopulationUnit } from '../../ecs/structureTypes';
import { computeVictoryStars, type MatchEndResult } from '../matchResult';
import {
    formatSkirmishHudObjective,
    shouldEntityDeathTriggerImmediateLoss,
} from '../SkirmishRules';
import type { FactionLiveState } from '../MatchAnalytics';
import { sampleGameReplayTelemetry } from './GameSimulationTick';

export interface FactionVitalCounts {
    playerTownHalls: number;
    enemyTownHalls: number;
    playerBuildings: number;
    enemyBuildings: number;
    playerHeroesAlive: number;
    enemyHeroesAlive: number;
}

const DOCTRINE_DISPLAY_NAMES: Record<string, string> = {
    ScarletCrusade: '🔥 Dawnfire Crusade (Righteous Zeal)',
    KirinTor: '⚡ Aetherium Magisters (Arcane Attunement)',
    IronHorde: '⚙️ Ironclad Foundry (Heavy Plating & Steam-Tech)',
    Shadowmoon: '🌑 Eclipse Pact (Soul Harvest & Necromancy)',
    CultOfTheDamned: '☣️ Plaguebinders Guild (Virulent Pestilence)',
    DreadlordCovenant: '🦇 Dreadwraith Covenant (Vampiric Dominance)',
    DruidicConclave: "🌿 Druidic Conclave (Nature's Harmony)",
    ShadowWardens: '🗡️ Warden Shadow-Stalkers (Veil of Shadows)',
};

export function startGameMatch(
    game: Game,
    scenarioIdOrConfig: string | ScenarioConfig | CustomMapData,
    options: StartGameOptions = {},
): void {
    let scenario: any = null;
    let customMap: CustomMapData | null = null;
    if (typeof scenarioIdOrConfig === 'string') {
        if (Scenarios[scenarioIdOrConfig]) {
            // Clone: objectives are marked complete on currentScenario during
            // play, and the static table must stay pristine for restarts and replays.
            scenario = structuredClone(Scenarios[scenarioIdOrConfig]);
        } else {
            customMap = CustomMapStorage.getMap(scenarioIdOrConfig);
            scenario = customMap;
        }
    } else {
        // Same reason as above: a replay passes the same object on every seek.
        scenario = structuredClone(scenarioIdOrConfig);
        if ('tileGrid' in scenario) {
            customMap = scenario as CustomMapData;
        }
    }
    if (!scenario) return;

    if (!game.isMultiplayer) {
        // A former lockstep guest plays its next solo match as faction 0.
        game.localPlayerIndex = 0;
        game.lockstepController.stopMultiplayer();
        game.inGameComms.setLagModalVisible(false);
    }
    game.fowVisionFaction = game.isMultiplayer ? game.localPlayerIndex : 0;
    // Squad ids are assigned when a move order executes; every peer (and
    // a replay) must start the rotation from the same value.
    game.inputManager.orderCommandHandler.nextSquadId = 0;
    game.inputManager.orderCommandHandler.possessMarkers.clear();

    // Seed before anything below draws from the generator (AI setup, map
    // generation, spawns), and record that exact seed: a replay re-seeds
    // with it, and both lockstep peers start from the shared lobby seed.
    const seed = options.seed
        ?? (game.lockstepController.isMultiplayerActive
            ? game.lockstepController.matchSeed
            : (scenario.modifiers?.customSeed || createSimulationSeed()));
    seedSimulationRandom(seed);
    game.currentSeed = seed;
    game.simTick = 0;
    game.accumulator = 0;
    game.nextQueueItemId = 1;
    game.activeSubgroupType = null;
    game.sacredHoldTimers = [0, 0];
    game.lastMatchEndReason = null;
    game.waypoints.reset();
    game.groundOrderPings.reset();
    game.matchAnalytics.reset();
    resetGameMatchGlobals(game);
    game.ecs.reset();
    game.effectManager.reset();
    resetGameMatchState(game);

    if (!options.worldConquest) {
        game.isWorldConquestBattle = false;
        game.worldConquestProvince = null;
        game.isWorldConquestDefending = false;
    }

    game.currentScenario = scenario;
    game.currentCustomMap = customMap;
    game.cols = scenario.mapSize ? scenario.mapSize.cols : (scenario.cols || 100);
    game.rows = scenario.mapSize ? scenario.mapSize.rows : (scenario.rows || 100);
    game.matchAnalytics.setWorldBounds(game.cols * 20, game.rows * 20);
    game.grid = createSpatialHashGridForWorld(game.cols * 20, game.rows * 20, DEFAULT_SPATIAL_CELL_SIZE, MAX_ENTITIES);

    // In a lockstep match the lobby seats decide the races; a scenario
    // only sets them for solo play.
    if (!game.isMultiplayer) {
        if (scenario.playerFaction) game.playerFaction = scenario.playerFaction;
        if (scenario.aiFaction) game.aiFaction = scenario.aiFaction;
    }
    if (scenario.aiDifficulty) game.aiDifficulty = scenario.aiDifficulty;
    if (scenario.aiPersonality) game.aiPersonality = scenario.aiPersonality;
    if (scenario.playerStart) {
        game.resources = scenario.playerStart.gold ?? 200;
        game.wood = scenario.playerStart.wood ?? 200;
        game.stone = scenario.playerStart.stone ?? 50;
        game.food = scenario.playerStart.food ?? 200;
    }
    if (!game.isMultiplayer) {
        const aiMult = getAIDifficultyProfile(game.aiDifficulty).incomeMultiplier;
        game.aiResources = Math.round(game.aiResources * aiMult);
        game.aiWood = Math.round(game.aiWood * aiMult);
        game.aiStone = Math.round(game.aiStone * aiMult);
    }
    if (scenario.fowEnabled !== undefined) game.fowEnabled = scenario.fowEnabled;
    if (scenario.startDarkness || scenario.modifiers?.startAtNight) {
        GlobalCelestialState.timeOfDay = 155;
        game.lightingState = computeDayNightLighting(
            GlobalCelestialState.timeOfDay,
            GlobalCelestialState.currentEvent,
            game.weatherManager.currentWeather,
            0.6,
        );
    }
    game.killsBlue = 0;
    game.lossesBlue = 0;
    game.killsRed = 0;
    game.lossesRed = 0;
    game.aiDirector.resetForScenario();

    if (scenario.aiVsAI && aiDirectorRuns(game.isMultiplayer)) {
        game.isAIVsAI = true;
        game.pathfindingManager.initPlayerAIFlowFields();
        game.playerAIDirector = new AIDirector(game, true);
        game.playerAIDirector.resetForScenario();
    } else {
        game.isAIVsAI = false;
        game.playerAIDirector = undefined;
    }

    game.celestialManager.init();
    game.mapManager.setupMap(customMap);
    game.renderManager.resizeMap(game.cols, game.rows);
    game.renderManager.fowUpdateTimer = 1;
    game.renderManager.minimapUpdateTimer = 1;
    game.mapNeedsRedraw = true;
    game.simIdCounter = 0;
    game.combatManager.spawnInitialEntities(customMap?.placedUnits, customMap?.placedBuildings);
    game.creepManager.initCamps(customMap?.camps, customMap?.shops);
    game.isPlaying = true;
    game.gameTime = 0;
    game.isGameOver = false;

    if (options.record === false) {
        // Watching a replay: never record the playback as a new match.
        game.replayManager.cancelRecording();
    } else {
        // A real match: make sure a replay left open (e.g. one that ended
        // without pressing Exit) no longer injects its recorded turns.
        if (game.replayViewer?.isActive) game.replayViewer.stopPlayback();
        game.lastFinishedReplay = null;
        game.nextReplayMoveSampleSec = 0;
        game.nextReplayStatsSampleSec = 0;
        const scenarioId = typeof scenarioIdOrConfig === 'string' && Scenarios[scenarioIdOrConfig]
            ? scenarioIdOrConfig
            : undefined;
        game.replayManager.startRecording({
            title: scenario.name || 'Match',
            mapName: scenario.name || (customMap?.name || 'Custom Map'),
            mapSize: { cols: game.cols, rows: game.rows },
            isCustomMap: !!customMap,
            customMapData: customMap || undefined,
            scenarioId,
            scenarioConfig: !customMap && !scenarioId ? (scenario as ScenarioConfig) : undefined,
            aiDifficulty: game.aiDifficulty,
            randomSeed: seed,
            players: [
                { name: 'Player 1', faction: game.playerFaction as any, heroType: 21, heroName: 'Commander', color: '#3b82f6', isHost: true },
                { name: game.isMultiplayer ? 'Player 2' : 'AI Opponent', faction: game.aiFaction as any, heroType: 34, heroName: 'Opponent', color: '#ef4444', isHost: false },
            ],
        });
        sampleGameReplayTelemetry(game, true);
    }

    if (game.currentScenario?.id === 'td_arena') {
        game.tdManager.startTDGame(150, 150, 850, 850);
    } else {
        TowerDefenseState.isTDMode = false;
    }

    if (typeof window !== 'undefined' && (window as any).zzfxX && (window as any).zzfxX.state === 'suspended') {
        (window as any).zzfxX.resume();
    }
}

/**
 * Returns every per-match manager & ECS global to its initial value, so a restart,
 * the next chapter or a replay never inherits state from the previous match.
 */
export function resetGameMatchGlobals(game: Game): void {
    // Components.ts match state first: the manager constructors below re-run
    // their init*() methods (commanders, dynasties, morale, superweapons),
    // which write into those globals.
    resetMatchGlobals();
    restoreFreshState(game.weatherManager, new WeatherManager(game));
    restoreFreshState(game.economyManager, new EconomyManager(game));
    restoreFreshState(game.celestialManager, new CelestialManager(game));
    restoreFreshState(game.commanderManager, new CommanderManager(game));
    restoreFreshState(game.dynasticManager, new DynasticManager(game));
    restoreFreshState(game.moraleManager, new MoraleManager(game));
    restoreFreshState(game.tdManager, new TowerDefenseManager(game));
    restoreFreshState(game.superweaponManager, new SuperweaponManager(game));
    restoreFreshState(game.tacticalCoverManager, new TacticalCoverManager(game));
    restoreFreshState(game.radarManager, new RadarManager(game));
    restoreFreshState(game.castleManager, new CastleManager(game));
    restoreFreshState(game.powerManager, new PowerManager(game));
    restoreFreshState(game.heroManager, new HeroManager(game));
    restoreFreshState(game.creepManager, new CreepManager(game));
    // setupMap() destroys the previous terrain sprite itself, so keep the handle.
    restoreFreshState(game.mapManager, new MapManager(game), ['terrainSprite']);
    restoreFreshState(game.aiDirector, new AIDirector(game));
    game.playerAIDirector = undefined;
    game.combatManager.navalManager.maelstroms = [];
    game.boonManager.reset();
}

export function resetGameMatchState(game: Game): void {
    game.productionQueueStore.clear();
    game.lastAttackAlertTime = -10;
    game.activeAlertLocation = null;
    game.alertTimer = 0;
    game.alerts.clear();
    game.minimapPings = [];
    game.timeSinceAiUpdate = 0;
    game.timeSinceBlightUpdate = 0;
    game.interactionMode = 'Select';
    game.salvagedShipwreckCount = 0;
    game.activeMiracleObeliskId = -1;
    game.currentViewLayer = 0;
    game.spawnMode = 'None';
    game.playerDoctrine = null;
    game.aiDoctrine = null;
    game.resources = 250;
    game.wood = 100;
    game.stone = 50;
    game.food = 300;
    game.favor = 50;
    game.aiResources = 200;
    game.aiWood = 200;
    game.aiStone = 200;
    game.aiFood = 0;
    game.aiFavor = 50;
    game.tech = [createTechState(), createTechState()];
    game.currentWave = 0;
    game.waveTimer = 20;
    game.cameraShake = 0;
    game.darkness = 0;
    game.pendingResourceDeltas.length = 0;
    if (!game.lockstepController?.isMultiplayerActive) game.isPaused = false;
}

export function consecrateGameDoctrine(game: Game, faction: number, doctrineId: string): void {
    if (faction === 0) {
        game.playerDoctrine = doctrineId;
        const dTitle = DOCTRINE_DISPLAY_NAMES[doctrineId] || doctrineId;
        const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
        const vh = typeof window !== 'undefined' ? window.innerHeight : 720;
        const scale = game.camera.scale || 1;
        game.renderManager?.spawnDamageText(
            (-game.camera.x + vw / 2) / scale,
            (-game.camera.y + vh / 2) / scale - 80,
            `📜 CONSECRATED: ${dTitle}`,
            false,
            0xfbbf24,
        );
    } else {
        game.aiDoctrine = doctrineId;
    }
    if (game.mapManager?.playerBase) {
        game.audio?.playSpatial('heal', game.mapManager.playerBase.x, game.mapManager.playerBase.y, 0, 0);
    }
}

export function startGameWorldConquestBattle(
    game: Game,
    campaignManager: any,
    province: any,
    isDefending: boolean,
): void {
    game.isWorldConquestBattle = true;
    game.worldCampaignManager = campaignManager;
    game.worldConquestProvince = province;
    game.isWorldConquestDefending = isDefending;

    const docFort = campaignManager.unlockedDoctrines.has('fort_forward_outpost');
    const startGoldBonus = docFort ? 150 : 0;
    const startWoodBonus = docFort ? 150 : 0;

    const battleMods = campaignManager.getBattleModifiers
        ? campaignManager.getBattleModifiers(province.id, isDefending)
        : {
            bonusGold: 0, bonusWood: 0, bonusStone: 0,
            extraTowers: 0, extraGuardTowers: 0, extraUnits: [], townHallHpBonus: 0,
        };

    const conquestScenario: ScenarioConfig = {
        id: `conquest_${province.id}`,
        campaign: 'Skirmish',
        chapterNumber: campaignManager.turnNumber,
        name: `${isDefending ? 'Defense of ' : 'Invasion of '}${province.name}`,
        subtitle: `${province.biome} Biome | ${province.landmark?.name || 'Strategic Province'}`,
        description: `Territory battle for ${province.name}.`,
        storyBriefing: isDefending
            ? `Enemy legions have marched across the frontier into ${province.name}! Slay their commander and hold the province!`
            : `Our armies have entered ${province.name}. Slay the defending hostile forces and conquer this territory for the ${campaignManager.playerFaction} Empire!`,
        heroName: campaignManager.heroState.heroName,
        heroType: campaignManager.heroState.heroType,
        playerFaction: campaignManager.playerFaction,
        aiFaction: campaignManager.aiFaction,
        aiDifficulty: 'Medium',
        mapSize: { cols: 120, rows: 120 },
        playerStart: {
            gold: 250 + startGoldBonus + battleMods.bonusGold,
            wood: 200 + startWoodBonus + battleMods.bonusWood,
            stone: 100 + battleMods.bonusStone,
            food: 300,
        },
        objectives: [{
            type: 'DestroyEnemy',
            description: isDefending
                ? `Defend ${province.name} & Destroy Invaders`
                : `Conquer ${province.name} & Destroy Enemy Citadel`,
        }],
    };

    game.fowEnabled = true;
    game.startGame(conquestScenario, { worldConquest: true });

    const px = game.mapManager.playerBase.x;
    const py = game.mapManager.playerBase.y;
    const hState = campaignManager.heroState;
    let heroId = -1;
    if (hState.heroType === 15) heroId = game.combatManager.spawnKing(0, px + 40, py + 40);
    else if (hState.heroType === 21) heroId = game.combatManager.spawnPaladin(0, px + 40, py + 40);
    else if (hState.heroType === 28) heroId = game.combatManager.spawnMage(0, px + 40, py + 40);
    else if (hState.heroType === 34) heroId = game.combatManager.spawnStormseer(0, px + 40, py + 40);
    else if (hState.heroType === 36) heroId = game.combatManager.spawnGraveKnight(0, px + 40, py + 40);
    else if (hState.heroType === 37) heroId = game.combatManager.spawnRimecaller(0, px + 40, py + 40);
    else if (hState.heroType === 40) heroId = game.combatManager.spawnForestAvatar(0, px + 40, py + 40);
    else heroId = game.combatManager.spawnPaladin(0, px + 40, py + 40);

    if (heroId !== -1) {
        const targetLevel = hState.level + (battleMods.heroBonusLevels || 0);
        for (let lvl = 1; lvl < targetLevel; lvl++) game.heroManager.levelUp(heroId);
        for (const itm of hState.inventory) if (itm) game.heroManager.addItem(heroId, itm);
        if (campaignManager.unlockedDoctrines.has('arc_alchemical_supply')) {
            game.heroManager.addItem(heroId, 'potion_mana');
            game.heroManager.addItem(heroId, 'potion_health');
        }
    }

    const hasDoctrineDrill = campaignManager.unlockedDoctrines.has('log_veteran_drill');
    const councilHpBonus = battleMods.retinueHpBonusPct || 0;
    const councilDmgBonus = battleMods.retinueDmgBonusPct || 0;
    const deployedVeterans = typeof campaignManager.getDeployedVeterans === 'function'
        ? campaignManager.getDeployedVeterans()
        : (campaignManager.veterans || []);

    const spawnRetinueUnit = (unitType: number, x: number, y: number): number => {
        if (unitType === 2 || unitType === 84) return game.combatManager.spawnArcher(0, x, y);
        if (unitType === 6 || unitType === 86) return game.combatManager.spawnHealer(0, x, y);
        if (unitType === 8 || unitType === 88) return game.combatManager.spawnCavalry(0, x, y);
        if (unitType === 13 || unitType === 90) return game.combatManager.spawnCatapult(0, x, y);
        return game.combatManager.spawnFighter(0, x, y);
    };

    for (let i = 0; i < deployedVeterans.length; i++) {
        const vet = deployedVeterans[i];
        const vx = px + (simulationRandom() - 0.5) * 80;
        const vy = py + 60 + i * 20;
        const vId = spawnRetinueUnit(vet.unitType, vx, vy);
        if (vId !== -1) {
            const { hpPct, dmgPct } = getVeteranStatBonuses(
                vet.rank,
                vet.traitId,
                councilHpBonus,
                councilDmgBonus,
                hasDoctrineDrill,
            );
            Combat.maxHp[vId] = Math.round(Combat.maxHp[vId] * (1 + hpPct));
            Combat.hp[vId] = Combat.maxHp[vId];
            Combat.damage[vId] = Math.round(Combat.damage[vId] * (1 + dmgPct));
        }
    }

    // Spawn extra provincial units from military infrastructure and Territory Charters
    if (battleMods.extraUnits && battleMods.extraUnits.length > 0) {
        for (let idx = 0; idx < battleMods.extraUnits.length; idx++) {
            const uInfo = battleMods.extraUnits[idx];
            for (let count = 0; count < uInfo.count; count++) {
                const ux = px + (simulationRandom() - 0.5) * 100;
                const uy = py + 80 + idx * 24;
                const uId = spawnRetinueUnit(uInfo.unitType, ux, uy);

                if (uId !== -1 && uInfo.rank > 1) {
                    const rankPct = (uInfo.rank - 1) * 0.20;
                    Combat.maxHp[uId] = Math.round(Combat.maxHp[uId] * (1 + rankPct));
                    Combat.hp[uId] = Combat.maxHp[uId];
                    Combat.damage[uId] = Math.round(Combat.damage[uId] * (1 + rankPct));
                }
            }
        }
    }

    // Spawn defensive towers from fortress walls & ballistas
    if (docFort || battleMods.extraGuardTowers > 0) {
        game.combatManager.spawnGuardTower(0, px + 80, py + 20);
    }
    if (battleMods.extraTowers > 0) {
        game.combatManager.spawnGuardTower(0, px - 80, py + 20);
        if (battleMods.extraTowers > 1) {
            game.combatManager.spawnGuardTower(0, px + 20, py - 80);
        }
    }
}

/** Counts live structures, Town Halls, and heroes for skirmish win/loss checks. */
export function collectGameFactionVitalCounts(game: Game, excludeEntityId: number = -1): FactionVitalCounts {
    let playerTownHalls = 0;
    let enemyTownHalls = 0;
    let playerBuildings = 0;
    let enemyBuildings = 0;
    let playerHeroesAlive = 0;
    let enemyHeroesAlive = 0;
    const count = ActiveEntities.count;
    const dense = ActiveEntities.dense;
    for (let k = 0; k < count; k++) {
        const i = dense[k];
        if (i === excludeEntityId) continue;
        if ((Masks[i] & ComponentMask.Faction) === 0 || Combat.hp[i] <= 0) continue;
        const fac = Faction[i];
        if (fac !== 0 && fac !== 1) continue;
        const u = UnitType[i];
        if (isTownHall(u)) {
            if (fac === 0) playerTownHalls++;
            else enemyTownHalls++;
        }
        if (isBuildingType(u)) {
            if (fac === 0) playerBuildings++;
            else enemyBuildings++;
        }
        if (game.heroManager.isHero(i) || u === 15) {
            if (fac === 0) playerHeroesAlive++;
            else enemyHeroesAlive++;
        }
    }
    return {
        playerTownHalls,
        enemyTownHalls,
        playerBuildings,
        enemyBuildings,
        playerHeroesAlive,
        enemyHeroesAlive,
    };
}

/** Evaluates live Custom Skirmish HUD status text for the top objective readout. */
export function computeSkirmishHudObjective(game: Game): string | null {
    if (!game.currentScenario?.modifiers?.victoryMode) return null;
    const counts = collectGameFactionVitalCounts(game);
    const pSacred = getFactionObjectiveBonuses(SacredSiteState.controllingFaction, 0).heldCount;
    const eSacred = getFactionObjectiveBonuses(SacredSiteState.controllingFaction, 1).heldCount;
    const pScore = game.killsBlue * 25 + Math.floor((game.resources + game.wood + game.stone) * 0.15) + counts.playerBuildings * 40;
    const eScore = game.killsRed * 25 + Math.floor((game.aiResources + game.aiWood + game.aiStone) * 0.15) + counts.enemyBuildings * 40;
    return formatSkirmishHudObjective(game.currentScenario, {
        gameTime: game.gameTime,
        playerGold: game.resources,
        enemyGold: game.aiResources,
        playerScore: pScore,
        enemyScore: eScore,
        playerSacredCount: pSacred,
        enemySacredCount: eSacred,
        playerSacredHoldSec: game.sacredHoldTimers[0],
        enemySacredHoldSec: game.sacredHoldTimers[1],
        enemyBuildings: counts.enemyBuildings,
    });
}

export function handleGameCriticalEntityDeath(game: Game, deadId: number, fac: number, unitType: number): void {
    if (game.isGameOver || (fac !== 0 && fac !== 1)) return;
    const isHeroEntity = game.heroManager.isHero(deadId) || unitType === 15;
    const isTownHallEntity = isTownHall(unitType);
    const counts = collectGameFactionVitalCounts(game, deadId);
    const remTH = fac === 0 ? counts.playerTownHalls : counts.enemyTownHalls;
    const remBld = fac === 0 ? counts.playerBuildings : counts.enemyBuildings;

    const decision = shouldEntityDeathTriggerImmediateLoss(
        game.currentScenario,
        unitType,
        isHeroEntity,
        isTownHallEntity,
        remTH,
        remBld,
    );
    if (decision.triggersLoss) {
        game.onGameOver(fac, deadId, decision.reason);
    } else if (!game.isAIVsAI && fac === game.localPlayerIndex && (isHeroEntity || isTownHallEntity)) {
        const dx = Transform.x[deadId];
        const dy = Transform.y[deadId];
        const unitLabel = unitTypeNames[unitType] || (isHeroEntity ? 'Hero' : 'Town Hall');
        const sector = getBattlefieldSectorLabel(dx, dy, game.cols * 20, game.rows * 20);
        game.alerts.push({
            category: isHeroEntity ? 'hero' : 'attack',
            priority: 'critical',
            title: isHeroEntity ? `${unitLabel} Fallen!` : `${unitLabel} Destroyed!`,
            detail: `${sector} · Click to inspect`,
            x: dx,
            y: dy,
            gameTimeSec: game.gameTime,
            lifetimeSec: 15,
        });
        game.renderManager?.addMinimapPing(dx, dy, isHeroEntity ? 0xa855f7 : 0xef4444, 2.6);
    }
}

export function triggerGameOver(game: Game, losingFaction: number, losingEntityId?: number, reason?: string): void {
    if (game.isGameOver) return;
    game.isGameOver = true;
    game.isPlaying = false;
    game.lastMatchEndReason = reason ?? null;
    if (losingEntityId !== undefined && Transform.x[losingEntityId] !== undefined) {
        const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
        const vh = typeof window !== 'undefined' ? window.innerHeight : 720;
        game.camera.x = -Transform.x[losingEntityId] * game.camera.scale + vw / 2;
        game.camera.y = -Transform.y[losingEntityId] * game.camera.scale + vh / 2;
    }

    let finishedReplay: ReplayData | null = null;
    if (game.replayManager?.isRecording) {
        sampleGameReplayTelemetry(game, true);
        const winner = losingFaction === 0 ? game.aiFaction : game.playerFaction;
        finishedReplay = game.replayManager.stopRecording(winner, game.gameTime);
        game.lastFinishedReplay = finishedReplay;
    }

    if (game.isWorldConquestBattle && game.worldCampaignManager && game.worldConquestProvince) {
        const playerWon = losingFaction !== 0;
        let heroUpdate: any = undefined;
        const count = ActiveEntities.count;
        const dense = ActiveEntities.dense;
        for (let k = 0; k < count; k++) {
            const i = dense[k];
            if (Faction[i] === 0 && game.heroManager.isHero(i)) {
                const inv = game.heroManager.getInventory(i);
                heroUpdate = {
                    level: HeroProgression.level[i],
                    xp: HeroProgression.xp[i],
                    maxXp: HeroProgression.maxXp[i],
                    skillPoints: HeroProgression.skillPoints[i],
                    skill1Rank: HeroProgression.skill1Rank[i],
                    skill2Rank: HeroProgression.skill2Rank[i],
                    skill3Rank: HeroProgression.skill3Rank[i],
                    ultimateRank: HeroProgression.ultimateRank[i],
                    inventory: inv.map((s) => (s ? s.itemId : null)),
                };
                break;
            }
        }
        game.worldCampaignManager.onBattleResolved(playerWon, game.worldConquestProvince.id, heroUpdate, game.killsBlue);
    }

    sampleGameMatchAnalytics(game, true);
    const victory = losingFaction !== game.localPlayerIndex;
    const bonusObj = game.currentScenario?.objectives.find((o) => o.isOptional);
    const result: MatchEndResult = {
        outcome: victory ? 'Victory' : 'Defeat',
        losingFaction,
        endReason: game.lastMatchEndReason,
        scenarioId: game.currentScenario?.id ?? null,
        scenarioSubtitle: game.currentScenario?.subtitle ?? null,
        stars: victory ? computeVictoryStars({
            scenarioId: game.currentScenario?.id ?? null,
            gameTime: game.gameTime,
            losses: game.lossesBlue,
            bonusObjectiveType: bonusObj?.type ?? null,
            allCampsCleared: game.creepManager.camps.length > 0 && game.creepManager.camps.every((c) => c.isCleared),
        }) : 0,
        gameTime: game.gameTime,
        kills: game.localPlayerIndex === 1 ? game.killsRed : game.killsBlue,
        losses: game.localPlayerIndex === 1 ? game.lossesRed : game.lossesBlue,
        wave: game.currentWave || 0,
        gold: Math.max(game.localPlayerIndex === 1 ? game.aiResources : game.resources, 0),
        isWorldConquestBattle: game.isWorldConquestBattle,
        analytics: game.matchAnalytics.getSummary(
            game.gameTime,
            `${game.playerFaction} (You)`,
            `${game.aiFaction} (${game.isMultiplayer ? 'Opponent' : `${game.aiDifficulty} ${getAIPersonalityProfile(game.aiPersonality).label} AI`})`,
        ),
        replayId: finishedReplay?.id,
    };
    // Result screen, saved progress and leaderboard belong to the UI layer.
    game.onMatchEnded?.(result);
}

export function sampleGameMatchAnalytics(game: Game, force: boolean): void {
    const live: [FactionLiveState, FactionLiveState] = [
        {
            resourcesBanked: game.resources + game.wood + game.stone + game.food,
            armySize: 0,
            workers: 0,
            structures: 0,
            kills: game.killsBlue,
            losses: game.lossesBlue,
        },
        {
            resourcesBanked: game.aiResources + game.aiWood + game.aiStone + game.aiFood,
            armySize: 0,
            workers: 0,
            structures: 0,
            kills: game.killsRed,
            losses: game.lossesRed,
        },
    ];
    const count = ActiveEntities.count;
    const dense = ActiveEntities.dense;
    for (let k = 0; k < count; k++) {
        const i = dense[k];
        if ((Masks[i] & ComponentMask.Faction) === 0 || (Masks[i] & ComponentMask.UnitType) === 0) continue;
        if (Combat.hp[i] <= 0) continue;
        const fac = Faction[i];
        if (fac !== 0 && fac !== 1) continue;
        const u = UnitType[i];
        if (isBuildingType(u)) {
            live[fac].structures++;
        } else if (u === 1) {
            live[fac].workers++;
            live[fac].armySize++;
        } else if (isPopulationUnit(u)) {
            live[fac].armySize++;
        }
    }
    game.matchAnalytics.sampleIfDue(game.gameTime, live, force);
}

/**
 * Leaves the current match for the main menu without reloading the page.
 * The simulation stops, a multiplayer session is closed, and an unfinished
 * replay recording is dropped. The next startGame resets the world.
 */
export function quitGameToMenu(game: Game): void {
    if (game.replayManager?.isRecording) game.replayManager.cancelRecording();
    if (game.lockstepController?.isMultiplayerActive) {
        game.lockstepController.peerConn?.disconnect();
        game.lockstepController.stopMultiplayer();
        game.inGameComms?.setLagModalVisible(false);
    }
    game.isMultiplayer = false;
    game.isPlaying = false;
    game.isGameOver = false;
    game.isPaused = false;
    game.activeSubgroupType = null;
}
