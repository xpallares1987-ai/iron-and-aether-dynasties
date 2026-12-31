import type { Game } from '../../Game';
import { simulationRandom } from '../DeterministicRandom';
import { aiDirectorRuns } from '../FactionSeats';
import { spatialGridSystem } from '../../ecs/systems/SpatialGridSystem';
import { workerSystem } from '../../ecs/systems/WorkerSystem';
import { combatSystem } from '../../ecs/systems/CombatSystem';
import { movementSystem } from '../../ecs/systems/MovementSystem';
import type { GameContext } from '../../ecs/Systems';
import {
    ActiveEntities,
    ComponentMask,
    Transform,
    Combat,
    Faction,
    UnitType,
    Masks,
    ConstructionProgress,
    MoraleState,
    SacredSiteState,
} from '../../ecs/Components';
import { getFactionObjectiveBonuses } from '../../world/SkirmishObjectives';
import { getAIDifficultyProfile } from '../../ai/AIDifficulty';
import { unitTypeNames } from '../../ui/UIConstants';
import type { ReplayUnitSample } from '../../replay/ReplayTypes';
import { LOCKSTEP_TICKS_PER_TURN } from '../../network/LockstepController';
import { getTownHallTier, isTownHall, isBuildingType } from '../../ecs/structureTypes';
import {
    evaluateSkirmishMatchOutcome,
    getSkirmishDamageMultiplier,
    getSkirmishGatherMultiplier,
} from '../SkirmishRules';
import { materialize, tickMaterializing } from '../../economy/Materialize';
import {
    collectGameFactionVitalCounts,
    handleGameCriticalEntityDeath,
    sampleGameMatchAnalytics,
} from './GameMatchLifecycle';

/** Advances building production queues with Power Grid and Castle Popularity multipliers. */
export function stepProductionQueues(game: Game, dt: number): void {
    for (const [buildingId, queue] of game.productionQueues.entries()) {
        if (game.productionQueueStore.releaseIfStale(buildingId)) continue;
        if (ConstructionProgress[buildingId] > 0) continue;
        if (queue.length === 0) continue;
        const current = queue[0];
        const powerMult = game.powerManager?.getProductionSpeedMultiplier?.(current.faction) ?? 1.0;
        const castleMult = game.castleManager?.getEconomySpeedMultiplier?.(current.faction) ?? 1.0;
        current.progress += dt * powerMult * castleMult;
        if (current.progress >= current.trainTime) {
            const bx = Transform.x[buildingId];
            const by = Transform.y[buildingId] + 40;
            const isLocalEvent = !game.isAIVsAI && current.faction === game.localPlayerIndex;
            if (current.unitName === 'TownHallTier2' || current.unitName === 'TownHallTier3') {
                game.combatManager.upgradeTownHall(buildingId);
                if (isLocalEvent) {
                    game.alerts.push({
                        category: 'upgrade',
                        title: current.unitName === 'TownHallTier3' ? 'Citadel Tier 3 Ready' : 'Keep Tier 2 Ready',
                        detail: 'Town Hall upgrade complete',
                        x: bx,
                        y: Transform.y[buildingId],
                        gameTimeSec: game.gameTime,
                    });
                }
            } else {
                const preCount = ActiveEntities.count;
                game.combatManager.spawnUnitByName(
                    current.unitName,
                    current.faction,
                    bx + (simulationRandom() - 0.5) * 30,
                    by,
                );
                game.matchAnalytics.recordUnitTrained(current.faction);
                if (isLocalEvent) {
                    const cleanName = current.unitName.replace(/([a-z])([A-Z])/g, '$1 $2');
                    const isHeroUnit = /^(Paladin|Stormseer|GraveKnight|Rimecaller|ForestAvatar|Caskwarden|DarkRanger|Mage)$/i.test(current.unitName);
                    game.alerts.push({
                        category: isHeroUnit ? 'hero' : 'unit',
                        title: `${cleanName} Ready`,
                        detail: isHeroUnit ? 'Hero summoned to the field' : 'Training complete',
                        x: bx,
                        y: by,
                        gameTimeSec: game.gameTime,
                        unitKey: current.unitName,
                    });
                }
                const rally = game.waypoints.getRallyPoint(buildingId);
                if (rally && ActiveEntities.count > preCount) {
                    const spawnedIds: number[] = [];
                    for (let s = preCount; s < ActiveEntities.count; s++) {
                        const sid = ActiveEntities.dense[s];
                        if ((Masks[sid] & ComponentMask.Faction) !== 0 && Faction[sid] === current.faction) {
                            spawnedIds.push(sid);
                        }
                    }
                    if (spawnedIds.length > 0) {
                        game.inputManager.orderCommandHandler.executeMoveOrder(
                            spawnedIds,
                            rally.x,
                            rally.y,
                            current.faction,
                            false,
                            'move',
                        );
                    }
                }
                game.combatManager.spawnParticle(bx, by, 0x00ff00, 3, 0.6, (simulationRandom() - 0.5) * 40, -50);
                const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
                const vh = typeof window !== 'undefined' ? window.innerHeight : 720;
                const scale = game.camera.scale || 1;
                game.audio?.playSpatial(
                    'build',
                    bx,
                    by,
                    (-game.camera.x + vw / 2) / scale,
                    (-game.camera.y + vh / 2) / scale,
                );
            }
            queue.shift();
        }
    }
}

/** Recomputes Undead Blight & Night Elf Sylvan ground coverage once per second. */
export function stepBlightTerritoryMap(game: Game, dt: number): void {
    game.timeSinceBlightUpdate += dt;
    if (game.timeSinceBlightUpdate < 1.0) return;

    game.timeSinceBlightUpdate = 0;
    const bMap = game.mapManager.blightMap;
    let blightChanged = false;
    if (!game.blightPrevBuffer || game.blightPrevBuffer.length !== bMap.length) {
        game.blightPrevBuffer = new Uint8Array(bMap.length);
    }
    const prevSnapshot = game.blightPrevBuffer;
    prevSnapshot.set(bMap);
    bMap.fill(0);

    const activeCount = ActiveEntities.count;
    const activeDense = ActiveEntities.dense;
    const isPlayerUndead = game.playerFaction === 'Undead';
    const isAIUndead = game.aiFaction === 'Undead';
    const isPlayerNE = game.playerFaction === 'NightElves';
    const isAINE = game.aiFaction === 'NightElves';

    for (let k = 0; k < activeCount; k++) {
        const i = activeDense[k];
        if ((Masks[i] & ComponentMask.Transform) !== 0 && (Masks[i] & ComponentMask.Combat) !== 0) {
            if (isBuildingType(UnitType[i])) {
                const isUndead = (Faction[i] === 0 && isPlayerUndead) || (Faction[i] === 1 && isAIUndead);
                const isNE = (Faction[i] === 0 && isPlayerNE) || (Faction[i] === 1 && isAINE);
                if (isUndead || isNE) {
                    const col = Math.floor(Transform.x[i] / 20);
                    const row = Math.floor(Transform.y[i] / 20);
                    for (let r = -12; r <= 12; r++) {
                        for (let c = -12; c <= 12; c++) {
                            if (c * c + r * r <= 144) {
                                const nc = col + c;
                                const nr = row + r;
                                if (nc >= 0 && nc < game.cols && nr >= 0 && nr < game.rows) {
                                    bMap[nr * game.cols + nc] = isUndead ? 1 : 2;
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    for (let k = 0; k < bMap.length; k++) {
        if (bMap[k] !== prevSnapshot[k]) {
            blightChanged = true;
            break;
        }
    }
    if (blightChanged) {
        game.mapNeedsRedraw = true;
    }
}

/** Reuses and synchronizes the pooled ECS GameContext for the current fixed tick. */
export function syncSimulationContext(game: Game, dt: number): GameContext {
    if (!game.simCtx) {
        game.simCtx = {
            dt,
            playerFaction: game.playerFaction,
            aiFaction: game.aiFaction,
            fowEnabled: game.fowEnabled,
            darkness: game.darkness,
            playerSquadFlowFields: game.pathfindingManager.playerSquadFlowFields,
            enemyFlowField: game.pathfindingManager.enemyFlowField,
            enemyFlankFlowField: game.pathfindingManager.enemyFlankFlowField,
            playerAIFlowField: game.pathfindingManager.playerAIFlowField,
            playerAIFlankFlowField: game.pathfindingManager.playerAIFlankFlowField,
            resourceFlowField: game.pathfindingManager.resourceFlowField,
            treeFlowField: game.pathfindingManager.treeFlowField,
            stoneFlowField: game.pathfindingManager.stoneFlowField,
            baseFlowField: game.pathfindingManager.baseFlowField,
            enemyBaseFlowField: game.pathfindingManager.enemyBaseFlowField,
            grid: game.grid,
            playerBase: game.mapManager.playerBase,
            enemyBase: game.mapManager.enemyBase,
            resourceNodes: game.mapManager.resourceNodes,
            treeNodes: game.mapManager.treeNodes,
            stoneNodes: game.mapManager.stoneNodes,
            addResource: (amount: number, type: number) => {
                const gatherMult = getSkirmishGatherMultiplier(game.currentScenario?.modifiers);
                const boosted = amount * gatherMult;
                const effective = type === 0
                    ? Math.max(1, Math.round(boosted * game.getUpkeepStatus(0).incomeMultiplier))
                    : Math.round(boosted);
                if (type === 0) { game.resources += effective; game.emitResourceDelta(0, 'gold', effective); }
                else if (type === 1) { game.wood += effective; game.emitResourceDelta(0, 'wood', effective); }
                else if (type === 2) { game.stone += effective; game.emitResourceDelta(0, 'stone', effective); }
                else if (type === 3) { game.food += effective; game.emitResourceDelta(0, 'food', effective); }
                if (effective > 0) game.matchAnalytics.recordResource(0, type, effective);
            },
            addResourceAI: (amount: number, type: number) => {
                const gatherMult = getSkirmishGatherMultiplier(game.currentScenario?.modifiers);
                const scaled = (game.isMultiplayer
                    ? amount
                    : amount * getAIDifficultyProfile(game.aiDifficulty).incomeMultiplier) * gatherMult;
                if (type === 0) { game.aiResources += scaled; game.emitResourceDelta(1, 'gold', scaled); }
                else if (type === 1) { game.aiWood += scaled; game.emitResourceDelta(1, 'wood', scaled); }
                else if (type === 2) { game.aiStone += scaled; game.emitResourceDelta(1, 'stone', scaled); }
                else if (type === 3) { game.aiFood += scaled; game.emitResourceDelta(1, 'food', scaled); }
                if (scaled > 0) game.matchAnalytics.recordResource(1, type, scaled);
            },
            selectionBox: game.selectionBox,
            spawnProjectile: game.combatManager.spawnProjectile,
            spawnParticle: game.combatManager.spawnParticle,
            spawnDamageText: (x, y, d, c, color?) => game.renderManager.spawnDamageText(x, y, d, c, color),
            toggleObstacle: (c, r, s) => game.pathfindingManager.toggleObstacle(c, r, s),
            onGameOver: game.onGameOver,
            onCriticalEntityDeath: (deadId, fac, unitType) => handleGameCriticalEntityDeath(game, deadId, fac, unitType),
            globalDamageMult: getSkirmishDamageMultiplier(game.currentScenario?.modifiers),
            destroyEntity: (id: number) => { game.destroyEntity(id); },
            spawnSkeleton: (faction: number, x: number, y: number) => { game.combatManager.spawnSkeleton(faction, x, y); },
            spawnCorpse: (x: number, y: number) => { game.combatManager.spawnCorpse(x, y); },
            spawnSylvanUnit: (type: number, faction: number, x: number, y: number) => {
                if (type === 41) materialize(game.combatManager.spawnMoonstalker(faction, x, y), 'reinforcement');
                else if (type === 42) materialize(game.combatManager.spawnSylvanArcher(faction, x, y), 'reinforcement');
                else if (type === 43) materialize(game.combatManager.spawnBriarkin(faction, x, y), 'reinforcement');
                else if (type === 44) materialize(game.combatManager.spawnBoughBallista(faction, x, y), 'reinforcement');
            },
            hasBuilding: (typeId: number, faction: number) => game.hasBuilding(typeId, faction),
            onAttackAlert: (x: number, y: number) => game.triggerAttackAlert(x, y),
            onBuildingComplete: (entityId: number) => {
                if (game.isAIVsAI || !game.isPlaying || game.isGameOver) return;
                if (Faction[entityId] !== game.localPlayerIndex) return;
                const label = unitTypeNames[UnitType[entityId]] || 'Structure';
                const bx = Transform.x[entityId];
                const by = Transform.y[entityId];
                game.audio.playConstructionClick('build_complete', bx, by);
                game.alerts.push({
                    category: 'building',
                    title: `${label} Complete`,
                    detail: 'Construction finished',
                    x: bx,
                    y: by,
                    gameTimeSec: game.gameTime,
                });
            },
            tech: game.tech,
            upgradeMelee: game.upgradeMelee,
            upgradeRanged: game.upgradeRanged,
            aiUpgradeMelee: game.aiDirector.aiUpgradeMelee,
            aiUpgradeRanged: game.aiDirector.aiUpgradeRanged,
            upgradeOrcCleave: game.upgradeOrcCleave,
            upgradeOrcEnsnare: game.upgradeOrcEnsnare,
            upgradeHumanDefend: game.upgradeHumanDefend,
            upgradeHumanLongbows: game.upgradeHumanLongbows,
            upgradeGuardTower: game.upgradeGuardTower,
            upgradeImprovedHarvesting: game.upgradeImprovedHarvesting,
            upgradeReinforcedMasonry: game.upgradeReinforcedMasonry,
            upgradeSpikedBarricades: game.upgradeSpikedBarricades,
            upgradeGunpowder: game.upgradeGunpowder,
            upgradeBurningArrows: game.upgradeBurningArrows,
            upgradeNavalArmor: game.upgradeNavalArmor,
            upgradeHeavyBroadsides: game.upgradeHeavyBroadsides,
            upgradeArrowSlits: game.upgradeArrowSlits,
            tileGrid: game.mapManager.grid,
            alpha: 1.0,
            camera: game.camera,
            fowVisionGraphics: game.renderManager.fowVisionGraphics,
            exploredGraphics: game.renderManager.exploredGraphics,
            fowContainer: game.renderManager.fowContainer,
            fowRenderTexture: game.renderManager.fowRenderTexture,
            ghostMemoryGraphics: game.renderManager.ghostMemoryGraphics,
            allyVisionEnabled: game.renderManager.allyVisionEnabled,
            pixiApp: game.renderManager.pixiApp,
            worldContainer: game.renderManager.worldContainer,
            entityLayer: game.renderManager.entityLayer,
            entityGraphics: game.renderManager.entityGraphics,
            mapGraphics: game.renderManager.mapGraphics,
            mapSpriteContainer: game.renderManager.mapSpriteContainer,
            blightGraphics: game.renderManager.blightGraphics,
            blightMap: game.mapManager.blightMap,
            elevationMap: game.mapManager.elevationMap,
            getElevationAt: (x: number, y: number) => game.mapManager.getElevationAt(x, y),
            riverFords: game.mapManager.riverFords,
            onResourceAlert: (message: string, x: number, y: number) => {
                game.alerts.push({
                    category: 'economy',
                    title: 'Resource Reserve Alert',
                    detail: message,
                    x,
                    y,
                    gameTimeSec: game.gameTime,
                });
                game.minimapPings.push({ x, y, life: 2.4, maxLife: 2.4, color: 0xf59e0b });
                game.renderManager?.addMinimapPing(x, y, 0xf59e0b, 2.0);
            },
            blightNeedsRedraw: game.timeSinceBlightUpdate === 0,
            selectionGraphics: game.renderManager.selectionGraphics,
            minimapGraphics: game.renderManager.minimapGraphics,
            particleGraphics: game.renderManager.particleGraphics,
            minimapNeedsUpdate: false,
            uiText: game.renderManager.uiText,
            mapNeedsRedraw: game.mapNeedsRedraw,
            textures: game.renderManager.loadedTextures,
            audio: game.audio,
            effectManager: game.effectManager,
            currentWeather: game.weatherManager.currentWeather,
            isWaterFrozen: game.mapManager.isWaterFrozen,
            lightningFlashAlpha: game.weatherManager.lightningFlashAlpha,
            boonManager: game.boonManager,
            waypoints: game.waypoints,
            groundOrderPings: game.groundOrderPings,
            gameTime: game.gameTime,
            onVeteranKill: (entityId, unitType, faction, kills, rank, promoted) => {
                game.matchAnalytics.recordVeteranKill(entityId, unitType, faction, kills, rank, promoted);
            },
            onVeteranFallen: (entityId) => {
                game.matchAnalytics.markVeteranFallen(entityId);
            },
            onUnitDamage: (entityId, unitType, faction, amount) => {
                const hasPos = entityId >= 0 && (Masks[entityId] & ComponentMask.Transform) !== 0;
                game.matchAnalytics.recordUnitDamage(
                    entityId,
                    unitType,
                    faction,
                    amount,
                    hasPos ? Transform.x[entityId] : undefined,
                    hasPos ? Transform.y[entityId] : undefined,
                    game.gameTime,
                );
            },
            onUnitHeal: (entityId, unitType, faction, amount) => {
                const hasPos = entityId >= 0 && (Masks[entityId] & ComponentMask.Transform) !== 0;
                game.matchAnalytics.recordUnitHeal(
                    entityId,
                    unitType,
                    faction,
                    amount,
                    hasPos ? Transform.x[entityId] : undefined,
                    hasPos ? Transform.y[entityId] : undefined,
                    game.gameTime,
                );
            },
            onUnitResourceGathered: (entityId, unitType, faction, amount) => {
                game.matchAnalytics.recordUnitResourceGathered(entityId, unitType, faction, amount);
            },
        };
    }

    const gameCtx = game.simCtx;
    gameCtx.dt = dt;
    gameCtx.playerFaction = game.playerFaction;
    gameCtx.aiFaction = game.aiFaction;
    gameCtx.fowEnabled = game.fowEnabled;
    gameCtx.darkness = game.darkness;
    gameCtx.playerSquadFlowFields = game.pathfindingManager.playerSquadFlowFields;
    gameCtx.enemyFlowField = game.pathfindingManager.enemyFlowField;
    gameCtx.enemyFlankFlowField = game.pathfindingManager.enemyFlankFlowField;
    gameCtx.playerAIFlowField = game.pathfindingManager.playerAIFlowField;
    gameCtx.playerAIFlankFlowField = game.pathfindingManager.playerAIFlankFlowField;
    gameCtx.resourceFlowField = game.pathfindingManager.resourceFlowField;
    gameCtx.treeFlowField = game.pathfindingManager.treeFlowField;
    gameCtx.stoneFlowField = game.pathfindingManager.stoneFlowField;
    gameCtx.baseFlowField = game.pathfindingManager.baseFlowField;
    gameCtx.enemyBaseFlowField = game.pathfindingManager.enemyBaseFlowField;
    gameCtx.grid = game.grid;
    gameCtx.playerBase = game.mapManager.playerBase;
    gameCtx.enemyBase = game.mapManager.enemyBase;
    gameCtx.resourceNodes = game.mapManager.resourceNodes;
    gameCtx.treeNodes = game.mapManager.treeNodes;
    gameCtx.stoneNodes = game.mapManager.stoneNodes;
    gameCtx.selectionBox = game.selectionBox;
    gameCtx.spawnProjectile = game.combatManager.spawnProjectile;
    gameCtx.spawnParticle = game.combatManager.spawnParticle;
    gameCtx.onGameOver = game.onGameOver;
    gameCtx.globalDamageMult = getSkirmishDamageMultiplier(game.currentScenario?.modifiers);
    gameCtx.tech = game.tech;
    gameCtx.upgradeMelee = game.upgradeMelee;
    gameCtx.upgradeRanged = game.upgradeRanged;
    gameCtx.aiUpgradeMelee = game.aiDirector.aiUpgradeMelee;
    gameCtx.aiUpgradeRanged = game.aiDirector.aiUpgradeRanged;
    gameCtx.upgradeOrcCleave = game.upgradeOrcCleave;
    gameCtx.upgradeOrcEnsnare = game.upgradeOrcEnsnare;
    gameCtx.upgradeHumanDefend = game.upgradeHumanDefend;
    gameCtx.upgradeHumanLongbows = game.upgradeHumanLongbows;
    gameCtx.upgradeGuardTower = game.upgradeGuardTower;
    gameCtx.upgradeImprovedHarvesting = game.upgradeImprovedHarvesting;
    gameCtx.upgradeReinforcedMasonry = game.upgradeReinforcedMasonry;
    gameCtx.upgradeSpikedBarricades = game.upgradeSpikedBarricades;
    gameCtx.upgradeGunpowder = game.upgradeGunpowder;
    gameCtx.upgradeBurningArrows = game.upgradeBurningArrows;
    gameCtx.upgradeNavalArmor = game.upgradeNavalArmor;
    gameCtx.upgradeHeavyBroadsides = game.upgradeHeavyBroadsides;
    gameCtx.upgradeArrowSlits = game.upgradeArrowSlits;
    gameCtx.tileGrid = game.mapManager.grid;
    gameCtx.camera = game.camera;
    gameCtx.fowVisionGraphics = game.renderManager.fowVisionGraphics;
    gameCtx.exploredGraphics = game.renderManager.exploredGraphics;
    gameCtx.fowContainer = game.renderManager.fowContainer;
    gameCtx.fowRenderTexture = game.renderManager.fowRenderTexture;
    gameCtx.ghostMemoryGraphics = game.renderManager.ghostMemoryGraphics;
    gameCtx.allyVisionEnabled = game.renderManager.allyVisionEnabled;
    gameCtx.pixiApp = game.renderManager.pixiApp;
    gameCtx.worldContainer = game.renderManager.worldContainer;
    gameCtx.entityLayer = game.renderManager.entityLayer;
    gameCtx.entityGraphics = game.renderManager.entityGraphics;
    gameCtx.mapGraphics = game.renderManager.mapGraphics;
    gameCtx.mapSpriteContainer = game.renderManager.mapSpriteContainer;
    gameCtx.blightGraphics = game.renderManager.blightGraphics;
    gameCtx.blightMap = game.mapManager.blightMap;
    gameCtx.blightNeedsRedraw = game.timeSinceBlightUpdate === 0;
    gameCtx.selectionGraphics = game.renderManager.selectionGraphics;
    gameCtx.minimapGraphics = game.renderManager.minimapGraphics;
    gameCtx.particleGraphics = game.renderManager.particleGraphics;
    gameCtx.minimapNeedsUpdate = false;
    gameCtx.uiText = game.renderManager.uiText;
    gameCtx.mapNeedsRedraw = game.mapNeedsRedraw;
    gameCtx.textures = game.renderManager.loadedTextures;
    gameCtx.currentWeather = game.weatherManager.currentWeather;
    gameCtx.isWaterFrozen = game.mapManager.isWaterFrozen;
    gameCtx.lightningFlashAlpha = game.weatherManager.lightningFlashAlpha;
    gameCtx.boonManager = game.boonManager;
    gameCtx.gameTime = game.gameTime;
    return gameCtx;
}

/** Evaluates Sacred Domination timers, Custom Skirmish victory rules, and campaign objectives. */
export function stepMatchVictoryConditions(game: Game, dt: number): void {
    const scenario = game.currentScenario;
    // Track Sacred Domination hold clocks whenever a dynasty controls 2+ Sacred Objectives
    const pSacredHeld = getFactionObjectiveBonuses(SacredSiteState.controllingFaction, 0).heldCount;
    const eSacredHeld = getFactionObjectiveBonuses(SacredSiteState.controllingFaction, 1).heldCount;
    game.sacredHoldTimers[0] = pSacredHeld >= 2
        ? game.sacredHoldTimers[0] + dt
        : Math.max(0, game.sacredHoldTimers[0] - dt * 0.5);
    game.sacredHoldTimers[1] = eSacredHeld >= 2
        ? game.sacredHoldTimers[1] + dt
        : Math.max(0, game.sacredHoldTimers[1] - dt * 0.5);

    if (scenario?.modifiers?.victoryMode) {
        const counts = collectGameFactionVitalCounts(game);
        const pScore = game.killsBlue * 25 + Math.floor((game.resources + game.wood + game.stone) * 0.15) + counts.playerBuildings * 40;
        const eScore = game.killsRed * 25 + Math.floor((game.aiResources + game.aiWood + game.aiStone) * 0.15) + counts.enemyBuildings * 40;
        const outcome = evaluateSkirmishMatchOutcome({
            scenario,
            gameTime: game.gameTime,
            playerTownHalls: counts.playerTownHalls,
            enemyTownHalls: counts.enemyTownHalls,
            playerBuildings: counts.playerBuildings,
            enemyBuildings: counts.enemyBuildings,
            playerHeroesAlive: counts.playerHeroesAlive,
            enemyHeroesAlive: counts.enemyHeroesAlive,
            playerGold: game.resources,
            enemyGold: game.aiResources,
            playerScore: pScore,
            enemyScore: eScore,
            playerSacredHoldSec: game.sacredHoldTimers[0],
            enemySacredHoldSec: game.sacredHoldTimers[1],
        });
        if (outcome.status === 'ended') {
            game.onGameOver(outcome.losingFaction, undefined, outcome.reason);
        }
    } else if (scenario && scenario.objectives.length > 0) {
        let allMandatoryDone = true;
        let anyMandatoryFailed = false;

        for (const obj of scenario.objectives) {
            if (obj.isOptional) continue;
            if ((obj as any).isCompleted) continue;
            if (obj.type === 'Gather') {
                const resAmount = obj.targetResource === 'gold'
                    ? game.resources
                    : obj.targetResource === 'wood'
                        ? game.wood
                        : obj.targetResource === 'stone'
                            ? game.stone
                            : game.food;
                if (resAmount < (obj.targetAmount || 0)) allMandatoryDone = false;
            } else if (obj.type === 'Survive') {
                if (game.gameTime < (obj.targetTime || 0)) allMandatoryDone = false;
            } else if (obj.type === 'ClearCreeps') {
                const allCampsCleared = game.creepManager.camps.length > 0 && game.creepManager.camps.every((c) => c.isCleared);
                if (!allCampsCleared) allMandatoryDone = false;
            } else if (obj.type === 'SlayBoss') {
                let bossAlive = false;
                const bossType = obj.targetUnitType || 37;
                const objCount = ActiveEntities.count;
                const objDense = ActiveEntities.dense;
                for (let k = 0; k < objCount; k++) {
                    const i = objDense[k];
                    if (UnitType[i] === bossType && Faction[i] === 1 && (Masks[i] & ComponentMask.Combat) !== 0 && Combat.hp[i] > 0) {
                        bossAlive = true;
                        break;
                    }
                }
                if (bossAlive) allMandatoryDone = false;
            } else if (obj.type === 'Escort') {
                let kingAlive = false;
                const objCount = ActiveEntities.count;
                const objDense = ActiveEntities.dense;
                for (let k = 0; k < objCount; k++) {
                    const i = objDense[k];
                    if (UnitType[i] === 15 && Faction[i] === 0 && Combat.hp[i] > 0) { kingAlive = true; break; }
                }
                if (!kingAlive) {
                    anyMandatoryFailed = true;
                } else {
                    let enemyBasesLeft = 0;
                    for (let k = 0; k < objCount; k++) {
                        const i = objDense[k];
                        if ((Masks[i] & ComponentMask.Faction) !== 0 && Faction[i] === 1 && (UnitType[i] === 4 || isTownHall(UnitType[i]))) {
                            enemyBasesLeft++;
                        }
                    }
                    if (enemyBasesLeft > 0) allMandatoryDone = false;
                }
            } else if (obj.type === 'DestroyEnemy') {
                let enemyBasesLeft = 0;
                const objCount = ActiveEntities.count;
                const objDense = ActiveEntities.dense;
                for (let k = 0; k < objCount; k++) {
                    const i = objDense[k];
                    if ((Masks[i] & ComponentMask.Faction) !== 0 && Faction[i] === 1 && (UnitType[i] === 4 || isTownHall(UnitType[i]))) {
                        enemyBasesLeft++;
                    }
                }
                if (enemyBasesLeft > 0) allMandatoryDone = false;
            }
        }
        if (anyMandatoryFailed) game.onGameOver(0);
        else if (allMandatoryDone) game.onGameOver(1);
    }
}

/** Runs one fixed simulation step across production, managers, ECS systems, objectives, and replay telemetry. */
export function stepGameSimulation(game: Game, dt: number): void {
    if (game.alertTimer > 0) {
        game.alertTimer -= dt;
        if (game.alertTimer <= 0) game.activeAlertLocation = null;
    }
    game.alerts.prune(game.gameTime);
    for (let i = game.minimapPings.length - 1; i >= 0; i--) {
        const ping = game.minimapPings[i];
        ping.life -= dt;
        if (ping.life <= 0) game.minimapPings.splice(i, 1);
    }

    stepProductionQueues(game, dt);

    game.timeSinceAiUpdate += dt;
    game.economyManager.update(dt);
    game.commanderManager.update(dt);
    game.dynasticManager.update(dt);
    game.moraleManager.update(dt);
    game.tdManager.update(dt);
    game.superweaponManager.update(dt);
    game.tacticalCoverManager.update(dt);
    game.radarManager.update(dt);
    game.castleManager.update(dt);
    game.powerManager.update(dt);

    let playerBaseCount = 0;
    let aiBaseCount = 0;
    const activeCount = ActiveEntities.count;
    const activeDense = ActiveEntities.dense;
    for (let k = 0; k < activeCount; k++) {
        const i = activeDense[k];
        if ((Masks[i] & ComponentMask.Faction) === 0) continue;
        const tierVal = getTownHallTier(UnitType[i]);
        if (tierVal > 0) {
            if (Faction[i] === 0) playerBaseCount += tierVal;
            else if (Faction[i] === 1) aiBaseCount += tierVal;
        }
    }
    const aiIncomeMult = game.isMultiplayer ? 1 : getAIDifficultyProfile(game.aiDifficulty).incomeMultiplier;
    const pIncome = dt * 2 * playerBaseCount;
    const aIncome = dt * 2 * aiBaseCount * aiIncomeMult;
    game.food += pIncome;
    game.resources += pIncome;
    game.aiFood += aIncome;
    game.aiResources += aIncome;
    if (pIncome > 0) {
        game.matchAnalytics.recordResource(0, 0, pIncome);
        game.matchAnalytics.recordResource(0, 3, pIncome);
    }
    if (aIncome > 0) {
        game.matchAnalytics.recordResource(1, 0, aIncome);
        game.matchAnalytics.recordResource(1, 3, aIncome);
    }
    sampleGameMatchAnalytics(game, false);

    stepBlightTerritoryMap(game, dt);

    // Multiplayer factions are both human: no AI director (including its
    // scripted scenario events) may drive either of them, on any peer.
    if (aiDirectorRuns(game.isMultiplayer)) {
        game.aiDirector.update(dt);
        if (game.isAIVsAI && game.playerAIDirector) game.playerAIDirector.update(dt);
    }
    game.effectManager.update(dt);

    const gameCtx = syncSimulationContext(game, dt);

    tickMaterializing(dt);
    spatialGridSystem(gameCtx);
    workerSystem(gameCtx);
    combatSystem(gameCtx);
    game.combatManager.updateTacticalMicroAndAutoCast(dt);
    movementSystem(gameCtx);

    game.heroManager.update(dt);
    game.creepManager.update(dt);
    game.weatherManager.update(dt);
    game.navalManager.update(dt);
    game.boonManager.update(dt);

    game.audio.updateMusic(dt);

    stepMatchVictoryConditions(game, dt);
    sampleGameReplayTelemetry(game, false);
}

/** Periodically records unit movement keyframes (every 2s) and stats (every 5s) into the active battle replay. */
export function sampleGameReplayTelemetry(game: Game, force: boolean): void {
    if (!game.replayManager?.isRecording) return;
    const needMoves = force || game.gameTime >= game.nextReplayMoveSampleSec;
    const needStats = force || game.gameTime >= game.nextReplayStatsSampleSec;
    if (!needMoves && !needStats) return;

    const count = ActiveEntities.count;
    const dense = ActiveEntities.dense;
    const units: ReplayUnitSample[] = [];
    let p1ArmyVal = 0;
    let p2ArmyVal = 0;

    for (let k = 0; k < count; k++) {
        const i = dense[k];
        if ((Masks[i] & ComponentMask.Transform) === 0 || (Masks[i] & ComponentMask.Faction) === 0) continue;
        if (Combat.hp[i] <= 0) continue;
        const fac = Faction[i];
        if (fac !== 0 && fac !== 1) continue;
        const ut = UnitType[i];
        if (ut === 3 || ut === 14 || ut === 38) continue;

        const isStruct = isBuildingType(ut);
        if (needStats) {
            const weight = isStruct ? 45 : (game.heroManager.isHero(i) ? 180 : (ut === 1 ? 20 : 50));
            if (fac === 0) p1ArmyVal += weight;
            else p2ArmyVal += weight;
        }
        if (needMoves && !isStruct) {
            const maxHp = Combat.maxHp[i] > 0 ? Combat.maxHp[i] : 1;
            units.push({
                id: i,
                f: fac,
                t: ut,
                x: Transform.x[i],
                y: Transform.y[i],
                a: MoraleState.facingAngle[i] || 0,
                hp: (Combat.hp[i] / maxHp) * 100,
                fm: MoraleState.formationType[i] || 0,
            });
        }
    }

    const tsMs = game.gameTime * 1000;
    if (needMoves) {
        game.replayManager.recordMovementSnapshot(tsMs, Math.floor(game.simTick / LOCKSTEP_TICKS_PER_TURN), units);
        game.nextReplayMoveSampleSec = game.gameTime + 2.0;
    }
    if (needStats) {
        game.replayManager.recordStatsSample(tsMs, p1ArmyVal, p2ArmyVal, game.resources, game.aiResources);
        game.nextReplayStatsSampleSec = game.gameTime + 5.0;
    }
}
