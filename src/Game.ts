import { canAffordFor, spendFor, refundFor, type ResourceCost } from './economy/ResourcePools';
import type { ResourceDeltaEvent, ResourceKind } from './ui/hud/ResourceTickerHUD';
import { createTechState, techFor, researchCost, type TechState } from './combat/TechState';
import { raceOfFaction } from './core/FactionSeats';
import { HotkeyRouter } from './core/HotkeyRouter';
import { KeybindManager } from './core/KeybindConfig';
import { ECS } from './ecs/ECS';
import type { GameContext } from './ecs/Systems';
import { GameConfig } from './config/GameConfig';
import { ActiveEntities, ComponentMask, Transform, Combat, Faction, UnitType, Selected, Masks, MAX_ENTITIES, HeroCooldowns, UnitStance, ConstructionProgress, WorkerState, SacredSiteState } from './ecs/Components';
import { planWorkerRebalance } from './economy/ResourceNodes';
import { computeUpkeepStatus, getHousingSupplyForUnitType, type UpkeepStatus } from './economy/SupplyUpkeep';
import { getFactionObjectiveBonuses } from './world/SkirmishObjectives';
import { cycleSubgroup, resolveActiveSubgroup } from './managers/SelectionHandler';
import { DEFAULT_SPATIAL_CELL_SIZE, SpatialHashGrid, createSpatialHashGridForWorld } from './ecs/SpatialHashGrid';
import { AudioManager } from './audio/AudioManager';
import { VoiceManager } from './audio/VoiceManager';
import { HeroManager } from './managers/HeroManager';
import { CreepManager } from './world/CreepManager';
import { CommanderManager } from './commander/CommanderManager';
import { DynasticManager } from './dynastic/DynasticManager';
import { MoraleManager } from './morale/MoraleManager';
import { TowerDefenseManager } from './td/TowerDefenseManager';
import { SuperweaponManager } from './superweapons/SuperweaponManager';
import { TacticalCoverManager } from './tactical/TacticalCoverManager';
import { RadarManager } from './radar/RadarManager';
import { CastleManager } from './castle/CastleManager';
import { PowerManager } from './power/PowerManager';
import * as PIXI from 'pixi.js';
import { AIDirector } from './ai/AIDirector';
import type { AIDifficultyLevel } from './ai/AIDifficulty';
import {
    loadSavedAIPersonality,
    saveAIPersonality,
    type AIPersonalityId,
} from './ai/AIPersonality';
import {
    BattlefieldAlertFeed,
    computeCenteredCameraPosition,
    getAlertCategoryColor,
    getBattlefieldSectorLabel,
    type BattlefieldAlertCategory,
} from './core/BattlefieldAlerts';
import type { InteractionMode } from './core/Types';
import { EffectManager } from './effects/EffectManager';

import type { ScenarioConfig } from './config/Scenarios';
import { RenderManager } from './managers/RenderManager';
import { InputManager } from './managers/InputManager';
import { CombatManager } from './managers/CombatManager';
import { PathfindingManager } from './managers/PathfindingManager';
import { MapManager } from './managers/MapManager';
import type { CustomMapData } from './config/CustomScenarioTypes';
import { ReplayManager } from './replay/ReplayManager';
import type { ReplayData } from './replay/ReplayTypes';
import { IDENTITY_RIG, screenToWorld as camScreenToWorld, worldToScreen as camWorldToScreen, type CameraRig } from './core/CameraView';
import { LockstepController, LOCKSTEP_TICKS_PER_TURN } from './network/LockstepController';
import { InGameComms } from './network/InGameComms';
import type { NetworkCommand } from './network/NetworkTypes';
import { PRODUCTION_BUILDING_TYPES, type TrainableUnitName } from './config/TrainableUnits';
import { LazyReplayViewer } from './replay/LazyReplayViewer';
import { WeatherManager } from './weather/WeatherManager';
import { EconomyManager } from './economy/EconomyManager';
import { CelestialManager } from './celestial/CelestialManager';
import { GlobalCelestialState } from './ecs/Components';
import { computeDayNightLighting, type DayNightLightingState } from './render/DayNightLighting';
import { ProductionQueueStore, type ProductionQueueItem } from './economy/productionQueues';
import { getTownHallTier, isBuildingType, isPopulationUnit } from './ecs/structureTypes';
import { UnitTypeId } from './core/Constants';
import type { MatchEndResult } from './core/matchResult';
import {
    applyMatchSnapshotToGame,
    captureMatchSnapshot,
    loadMatchSnapshot,
    QUICKSAVE_SLOT_ID,
    saveMatchSnapshot,
} from './core/MatchSaveManager';
import { WaypointManager } from './core/WaypointQueue';
import { MatchAnalytics } from './core/MatchAnalytics';
import { GroundOrderPingStore } from './render/GroundOrderPings';
import { NavalManager } from './combat/NavalManager';
import { BoonManager } from './relics/BoonManager';
import type { UiActionArgs, UiActionName } from './network/UiActionRegistry';
import {
    startGameMatch,
    consecrateGameDoctrine,
    startGameWorldConquestBattle,
    computeSkirmishHudObjective,
    triggerGameOver,
    quitGameToMenu,
} from './core/game/GameMatchLifecycle';
import { stepGameSimulation } from './core/game/GameSimulationTick';

export type { ProductionQueueItem } from './economy/productionQueues';

/** New unit name (lowercased) -> the cost key it had before the rename. */
const RENAMED_UNIT_COST_KEYS: Record<string, string> = {
    stormwing: 'gryphon', rimedrake: 'frostwyrm', thornwingrider: 'hippogryphrider',
    stormseer: 'farseer', rimecaller: 'lich', graveknight: 'deathknight', caskwarden: 'brewmaster',
    stoneshrike: 'gargoyle', ashwingrider: 'wyvernrider', aetherskiff: 'flyingmachine', twinmaw: 'chimera',
    gearlingrocketeer: 'goblinrocketeer',
};

/** Lowercased unit name -> its entry in GameConfig.costs.units, for units without a dedicated cost branch. */
const EXTRA_UNIT_COST_KEYS: Record<string, keyof typeof GameConfig.costs.units> = {
    arcanegolem: 'arcane_golem', carpetbomber: 'carpet_bomber', dreadknight: 'dread_knight',
    druidofthewild: 'druid_of_the_wild', ironjuggernaut: 'iron_juggernaut', plaguefleshhulk: 'plague_abomination',
    scarletinquisitor: 'scarlet_inquisitor', shadowwarden: 'shadow_warden', siegetower: 'siege_tower',
    skycitadel: 'sky_citadel', voidsouleater: 'void_soul_eater', centauroutrider: 'centaur_outrider',
    goblinrocketeer: 'goblin_rocketeer', trolliceberserker: 'troll_ice_berserker',
};

/** Options for Game.startGame. */
export interface StartGameOptions {
    /** Simulation seed; defaults to the lockstep match seed in multiplayer, else a fresh one. */
    seed?: number;
    /** Record this match as a replay (default true; replay playback passes false). */
    record?: boolean;
    /** Set only by startWorldConquestBattle: keeps the conquest flags for this match. */
    worldConquest?: boolean;
}

export class Game {
    public ecs: ECS;
    public grid: SpatialHashGrid;
    public boonManager: BoonManager = new BoonManager(this);
    public weatherManager: WeatherManager = new WeatherManager(this);
    public economyManager: EconomyManager = new EconomyManager(this);
    public celestialManager: CelestialManager = new CelestialManager(this);
    public commanderManager: CommanderManager = new CommanderManager(this);
    public dynasticManager: DynasticManager = new DynasticManager(this);
    public moraleManager: MoraleManager = new MoraleManager(this);
    public tdManager: TowerDefenseManager = new TowerDefenseManager(this);
    public superweaponManager: SuperweaponManager = new SuperweaponManager(this);
    public tacticalCoverManager: TacticalCoverManager = new TacticalCoverManager(this);
    public radarManager: RadarManager = new RadarManager(this);
    public castleManager: CastleManager = new CastleManager(this);
    public powerManager: PowerManager = new PowerManager(this);
    public audio: AudioManager = new AudioManager(this);
    public voice: VoiceManager = new VoiceManager(this);
    public effectManager: EffectManager = new EffectManager(this);
    public heroManager: HeroManager = new HeroManager(this);
    public creepManager: CreepManager = new CreepManager(this);
    public aiDirector!: AIDirector;
    public isAIVsAI: boolean = false;
    public playerAIDirector?: AIDirector;
    /** @internal */
    public readonly productionQueueStore: ProductionQueueStore;
    public get productionQueues(): Map<number, ProductionQueueItem[]> { return this.productionQueueStore.queues; }
    public lastAttackAlertTime: number = -10;
    public activeAlertLocation: { x: number, y: number } | null = null;
    public alertTimer: number = 0;
    public alerts: BattlefieldAlertFeed = new BattlefieldAlertFeed();
    public minimapPings: { x: number, y: number, life: number, maxLife: number, color?: number }[] = [];
    
    private lastTime: number = 0;
    private rafId: number = 0;
    private backgroundPumpId: number = 0;
    /** @internal */
    public timeSinceAiUpdate: number = 0;
    /** @internal */
    public timeSinceBlightUpdate: number = 0;
    public interactionMode: InteractionMode = 'Select';
    public salvagedShipwreckCount: number = 0;
    public activeMiracleObeliskId: number = -1;
    public currentViewLayer: 0 | 1 = 0;
    public aiDifficulty: AIDifficultyLevel = 'Medium';
    public aiPersonality: AIPersonalityId = loadSavedAIPersonality();
    /**
     * Race of faction 0 and of faction 1. Simulation code reads them as
     * "faction === 0 ? playerFaction : aiFaction", so they name the same
     * faction on every lockstep peer; the UI reads localFaction instead.
     */
    public playerFaction: 'Humans' | 'Orcs' | 'Undead' | 'NightElves' = 'Humans';
    public aiFaction: 'Humans' | 'Orcs' | 'Undead' | 'NightElves' = 'Undead';

    /** Race of the faction this client controls (faction 1 for a guest). */
    public get localFaction(): 'Humans' | 'Orcs' | 'Undead' | 'NightElves' {
        return raceOfFaction(this.localPlayerIndex, this.playerFaction, this.aiFaction);
    }
    /**
     * Train hotkeys and buttons set this to a unit name. The setter turns it
     * straight into a TRAIN_UNIT order (input layer), so the simulation tick
     * never reads the selection; the getter always reports 'None'.
     */
    public pendingBatchCount: number = 1;
    public get spawnMode(): TrainableUnitName | 'None' { return 'None'; }
    public set spawnMode(unitName: TrainableUnitName | 'None') {
        if (unitName !== 'None') this.requestTrainFromSelection(unitName, this.pendingBatchCount);
    }
    public playerDoctrine: string | null = null;
    public aiDoctrine: string | null = null;
    public fowEnabled: boolean = true;
    /**
     * Faction the fog of war is drawn for: the local player, or the side a
     * replay viewer watches. Render-only; the simulation never reads it.
     */
    public fowVisionFaction: number = 0;
    /** Currently focused UnitTypeId within a mixed selection (cycled via Tab / Shift+Tab). */
    public activeSubgroupType: number | null = null;
    public isPaused: boolean = false;
    public gameSpeed: number = 1;
    public killsBlue: number = 0;
    public lossesBlue: number = 0;
    public killsRed: number = 0;
    public lossesRed: number = 0;
    public resources: number = 250;
    public food: number = 300;
    public favor: number = 50;
    public readonly maxFavor: number = 500;
    public keybinds: KeybindManager = new KeybindManager();
    public waypoints: WaypointManager = new WaypointManager();
    public groundOrderPings: GroundOrderPingStore = new GroundOrderPingStore();
    public matchAnalytics: MatchAnalytics = new MatchAnalytics();
    public aiResources: number = 200;
    public aiWood: number = 200;
    public aiStone: number = 200;
    public aiFood: number = 0;
    public aiFavor: number = 50;
    public wood: number = 100;
    public stone: number = 50;
    /** Discrete resource gain/spend events queued for the local player's HUD ticker. @internal */
    public pendingResourceDeltas: ResourceDeltaEvent[] = [];
    /** Researched technologies per faction (0 = host/player, 1 = guest or AI). */
    public tech: [TechState, TechState] = [createTechState(), createTechState()];
    /** The tech of a faction; factions other than 0 and 1 have none. */
    public techOf(faction: number): Readonly<TechState> { return techFor(this.tech, faction); }
    // Faction-0 facade over tech[0], kept for existing callers and the UI.
    public get upgradeMelee(): number { return this.tech[0].Melee; }
    public set upgradeMelee(v: number) { this.tech[0].Melee = v; }
    public get upgradeRanged(): number { return this.tech[0].Ranged; }
    public set upgradeRanged(v: number) { this.tech[0].Ranged = v; }
    public get upgradeArmor(): number { return this.tech[0].Armor; }
    public set upgradeArmor(v: number) { this.tech[0].Armor = v; }
    public get upgradeOrcCleave(): boolean { return this.tech[0].OrcCleave; }
    public set upgradeOrcCleave(v: boolean) { this.tech[0].OrcCleave = v; }
    public get upgradeOrcEnsnare(): boolean { return this.tech[0].OrcEnsnare; }
    public set upgradeOrcEnsnare(v: boolean) { this.tech[0].OrcEnsnare = v; }
    public get upgradeHumanDefend(): boolean { return this.tech[0].HumanDefend; }
    public set upgradeHumanDefend(v: boolean) { this.tech[0].HumanDefend = v; }
    public get upgradeHumanLongbows(): boolean { return this.tech[0].HumanLongbows; }
    public set upgradeHumanLongbows(v: boolean) { this.tech[0].HumanLongbows = v; }
    public get upgradeGuardTower(): boolean { return this.tech[0].GuardTower; }
    public set upgradeGuardTower(v: boolean) { this.tech[0].GuardTower = v; }
    public get upgradeImprovedHarvesting(): boolean { return this.tech[0].ImprovedHarvesting; }
    public set upgradeImprovedHarvesting(v: boolean) { this.tech[0].ImprovedHarvesting = v; }
    public get upgradeReinforcedMasonry(): boolean { return this.tech[0].ReinforcedMasonry; }
    public set upgradeReinforcedMasonry(v: boolean) { this.tech[0].ReinforcedMasonry = v; }
    public get upgradeSpikedBarricades(): boolean { return this.tech[0].SpikedBarricades; }
    public set upgradeSpikedBarricades(v: boolean) { this.tech[0].SpikedBarricades = v; }
    public get upgradeGunpowder(): boolean { return this.tech[0].Gunpowder; }
    public set upgradeGunpowder(v: boolean) { this.tech[0].Gunpowder = v; }
    public get upgradeBurningArrows(): boolean { return this.tech[0].BurningArrows; }
    public set upgradeBurningArrows(v: boolean) { this.tech[0].BurningArrows = v; }
    public get upgradeNavalArmor(): boolean { return this.tech[0].NavalArmor; }
    public set upgradeNavalArmor(v: boolean) { this.tech[0].NavalArmor = v; }
    public get upgradeHeavyBroadsides(): boolean { return this.tech[0].HeavyBroadsides; }
    public set upgradeHeavyBroadsides(v: boolean) { this.tech[0].HeavyBroadsides = v; }
    public get upgradeArrowSlits(): boolean { return this.tech[0].ArrowSlits; }
    public set upgradeArrowSlits(v: boolean) { this.tech[0].ArrowSlits = v; }
    /** @internal */
    public accumulator: number = 0;
    private fixedDelta: number = 1 / 60;
    /** Fixed simulation ticks run since startGame; lockstep turns and replays are counted in these. */
    public simTick: number = 0;
    /** Seed the simulation generator was given for the current match. */
    public currentSeed: number = 0;
    /** Monotonic id for production-queue entries (deterministic, unlike a random draw). @internal */
    public nextQueueItemId: number = 1;
    /** Reusable scratch buffer for blight map change detection (avoids per-second Uint8Array allocation). @internal */
    public blightPrevBuffer: Uint8Array | null = null;
    /** Pooled simulation GameContext reused across fixed ticks (avoids per-tick object + closure allocations). @internal */
    public simCtx: GameContext | null = null;
    /** Catch-up cap so a long stall (tab in background) cannot freeze the page re-simulating. */
    private static readonly MAX_TICKS_PER_FRAME = 60;
    private canvas: HTMLCanvasElement;
    public selectionBox = { active: false, startX: 0, startY: 0, endX: 0, endY: 0 };
    public initialCameraX: number = 0;
    public initialCameraY: number = 0;
    public cols = 0;
    public rows = 0;
    public camera = { x: 0, y: 0, scale: 1 };
    /** Yaw/tilt of the 3D camera rig; only applied while the 3D renderer is active. */
    public cameraRig: CameraRig = { yaw: 0, tilt: 1 };
    public isGameOver: boolean = false;
    public isPlaying: boolean = false;
    public currentScenario: ScenarioConfig | null = null;
    public gameTime: number = 0;
    public sacredHoldTimers: [number, number] = [0, 0];
    public lastMatchEndReason: string | null = null;
    public darkness: number = 0;
    public lightingState: DayNightLightingState = computeDayNightLighting(30, 'None', 'Clear');
    public renderManager: RenderManager;
    public hotkeyRouter: HotkeyRouter = new HotkeyRouter();
    public inputManager: InputManager;
    public combatManager: CombatManager;
    public navalManager: NavalManager;
    public pathfindingManager: PathfindingManager;
    public mapManager: MapManager;
    public replayManager: ReplayManager;
    public lastFinishedReplay: ReplayData | null = null;
    /** @internal */
    public nextReplayMoveSampleSec: number = 0;
    /** @internal */
    public nextReplayStatsSampleSec: number = 0;
    public lockstepController: LockstepController;
    public inGameComms: InGameComms;
    public replayViewer: LazyReplayViewer;
    public isMultiplayer: boolean = false;
    public localPlayerIndex: number = 0;
    /** @internal */
    public simIdCounter: number = 0;
    public currentWave: number = 0;
    public waveTimer: number = 20;
    public cameraShake: number = 0;
    public dayNightGraphics: PIXI.Graphics;
    
    get pixiApp() { return this.renderManager.pixiApp; }
    get worldContainer() { return this.renderManager.worldContainer; }
    get mapNeedsRedraw() { return this.renderManager.mapNeedsRedraw; }
    set mapNeedsRedraw(val: boolean) { this.renderManager.mapNeedsRedraw = val; }

    /** The rig actually in effect: identity unless the 3D renderer is drawing the world. */
    public get activeCameraRig(): CameraRig {
        return this.renderManager?.is3DEnabled ? this.cameraRig : IDENTITY_RIG;
    }

    /** Screen pixel -> world (ground) coordinates, honouring the camera rig. */
    public screenToWorld(sx: number, sy: number): { x: number; y: number } {
        return camScreenToWorld(this.camera, this.activeCameraRig, sx, sy, window.innerWidth, window.innerHeight);
    }

    /** World (ground) coordinates -> screen pixel, honouring the camera rig. */
    public worldToScreen(wx: number, wy: number): { x: number; y: number } {
        return camWorldToScreen(this.camera, this.activeCameraRig, wx, wy, window.innerWidth, window.innerHeight);
    }

    /** Centers the viewport on a world coordinate (used by replay event inspection & jump alerts). */
    public panCameraToWorld(wx: number, wy: number): void {
        const viewW = typeof window !== 'undefined' ? window.innerWidth : 1280;
        const viewH = typeof window !== 'undefined' ? window.innerHeight : 720;
        const pos = computeCenteredCameraPosition(wx, wy, this.camera.scale, viewW, viewH, this.cols * 20, this.rows * 20);
        this.camera.x = pos.x;
        this.camera.y = pos.y;
        if (this.renderManager?.worldContainer) {
            this.renderManager.worldContainer.position.set(this.camera.x, this.camera.y);
            this.renderManager.mapNeedsRedraw = true;
        }
    }

    constructor(canvas: HTMLCanvasElement) {
        this.canvas = canvas;
        this.ecs = new ECS();
        this.productionQueueStore = new ProductionQueueStore(this.ecs, item => this.refundQueueItem(item));
        this.cols = Math.ceil(window.innerWidth / 20);
        this.rows = Math.ceil(window.innerHeight / 20);
        this.grid = createSpatialHashGridForWorld(this.cols * 20, this.rows * 20, DEFAULT_SPATIAL_CELL_SIZE, MAX_ENTITIES);
        this.renderManager = new RenderManager(this, this.canvas);
        this.hotkeyRouter.attach(window);
        this.inputManager = new InputManager(this, this.canvas);
        this.combatManager = new CombatManager(this);
        this.navalManager = this.combatManager.navalManager;
        this.pathfindingManager = new PathfindingManager(this, 140, 140);
        this.mapManager = new MapManager(this);
        this.replayManager = new ReplayManager();
        this.lockstepController = new LockstepController(this, this.replayManager, {
            onDesync: (report) => {
                // Not alert(): a modal dialog would freeze this peer's loop.
                this.inGameComms.showSystemMessage(`Desync detected on turn ${report.turn}: the two games have diverged.`);
            },
            onLagStateChanged: (isLagging, _waitingFor) => {
                this.inGameComms.setLagModalVisible(isLagging);
            }
        });
        this.inGameComms = new InGameComms(this);
        this.replayViewer = new LazyReplayViewer(this, {
            onExitReplay: () => {
                this.isPlaying = false;
                const mainMenu = document.getElementById('main-menu');
                if (mainMenu) mainMenu.classList.remove('hidden');
            }
        });
        const mapW = this.cols * 20;
        const mapH = this.rows * 20;
        this.dayNightGraphics = new PIXI.Graphics();
        this.dayNightGraphics.rect(0, 0, mapW, mapH).fill({ color: 0xffffff, alpha: 1.0 });
        this.dayNightGraphics.alpha = 0;
        this.worldContainer.addChild(this.dayNightGraphics);
    }

    public async init() {
        await this.renderManager.init();
        this.aiDirector = new AIDirector(this);
        this.start();
    }

    public getMajorityStance(): number {
        const counts = [0, 0, 0];
        const count = ActiveEntities.count;
        const dense = ActiveEntities.dense;
        for (let k = 0; k < count; k++) {
            const i = dense[k];
            if ((Masks[i] & ComponentMask.Selected) !== 0 && Selected[i] === 1) {
                counts[UnitStance[i]]++;
            }
        }
        if (counts[2] > counts[0] && counts[2] > counts[1]) return 2;
        if (counts[1] > counts[0] && counts[1] > counts[2]) return 1;
        return 0;
    }

    /**
     * Pauses or resumes the match. In multiplayer the pause is shared: a
     * local change is sent to the peer, and a remote one (fromRemote) is
     * applied without echoing it back.
     */
    public setPaused(paused: boolean, fromRemote: boolean = false) {
        if (this.isPaused === paused) return;
        this.isPaused = paused;
        if (this.lockstepController.isMultiplayerActive) {
            if (!fromRemote) this.inGameComms.broadcastPause(paused);
            if (!paused) this.lockstepController.restartWaitClock();
        }
    }

    /**
     * Issues a player order. Orders never touch the simulation directly: they
     * go through the lockstep controller and run at a turn boundary, on both
     * peers in multiplayer, and are recorded for replays. Ignored while a
     * replay is being watched.
     */
    public issueOrder(cmd: Omit<NetworkCommand, 'playerIndex' | 'timestamp'>) {
        if (this.replayViewer?.isActive) return;
        this.lockstepController.queueLocalCommand(cmd);
    }

    /** Ids of the local player's selected entities, in ascending order. */
    public getLocalSelectedIds(): number[] {
        const ids: number[] = [];
        const count = ActiveEntities.count;
        const dense = ActiveEntities.dense;
        const me = this.localPlayerIndex;
        for (let k = 0; k < count; k++) {
            const i = dense[k];
            if ((Masks[i] & ComponentMask.Selected) !== 0 && Selected[i] === 1 && Faction[i] === me) {
                ids.push(i);
            }
        }
        ids.sort((a, b) => a - b);
        return ids;
    }

    public setSelectionStance(stance: number) {
        const entityIds = this.getLocalSelectedIds();
        if (entityIds.length > 0) this.issueOrder({ type: 'SET_STANCE', entityIds, stance });
    }

    /**
     * Orders one or more units from the local player's selected production buildings,
     * load-balancing each queued unit onto the building with the shortest queue.
     * Supports Shift+Click batch queuing (batchCount = 5).
     */
    public requestTrainFromSelection(unitName: TrainableUnitName, batchCount: number = 1) {
        const me = this.localPlayerIndex;
        const selectedProd = this.getLocalSelectedIds().filter(
            id => PRODUCTION_BUILDING_TYPES.includes(UnitType[id]) && ConstructionProgress[id] <= 0
        );
        const candidates: number[] = selectedProd.length > 0 ? selectedProd : [];

        if (candidates.length === 0) {
            const count = ActiveEntities.count;
            const dense = ActiveEntities.dense;
            let firstId = -1;
            for (let k = 0; k < count; k++) {
                const i = dense[k];
                if ((Masks[i] & ComponentMask.Faction) !== 0 && Faction[i] === me && (Masks[i] & ComponentMask.Transform) !== 0) {
                    if (PRODUCTION_BUILDING_TYPES.includes(UnitType[i]) && ConstructionProgress[i] <= 0) {
                        if (firstId === -1 || i < firstId) firstId = i;
                    }
                }
            }
            if (firstId !== -1) candidates.push(firstId);
        }

        if (candidates.length === 0) return;

        // Track virtual queue lengths locally so a batch of 5 fans out evenly across all selected buildings
        const virtualLen = new Map<number, number>();
        for (const id of candidates) {
            virtualLen.set(id, this.productionQueues.get(id)?.length ?? 0);
        }

        const total = Math.max(1, Math.min(10, Math.floor(batchCount)));
        for (let b = 0; b < total; b++) {
            let bestId = candidates[0];
            let bestLen = virtualLen.get(bestId) ?? 0;
            for (let c = 1; c < candidates.length; c++) {
                const cid = candidates[c];
                const len = virtualLen.get(cid) ?? 0;
                if (len < bestLen || (len === bestLen && cid < bestId)) {
                    bestLen = len;
                    bestId = cid;
                }
            }
            this.issueOrder({ type: 'TRAIN_UNIT', targetEntityId: bestId, unitName });
            virtualLen.set(bestId, bestLen + 1);
        }
    }

    /**
     * Redistributes idle or oversaturated local-player workers across active Gold,
     * Wood, and Stone nodes in one click.
     */
    public autoBalanceWorkers(): number {
        const me = this.localPlayerIndex;
        const workers: { id: number; x: number; y: number; workerState: number; isMoving: boolean }[] = [];
        const count = ActiveEntities.count;
        const dense = ActiveEntities.dense;
        for (let k = 0; k < count; k++) {
            const i = dense[k];
            if ((Masks[i] & ComponentMask.Faction) === 0 || Faction[i] !== me) continue;
            if (UnitType[i] !== 1 || Combat.hp[i] <= 0) continue;
            workers.push({
                id: i,
                x: Transform.x[i],
                y: Transform.y[i],
                workerState: WorkerState[i],
                isMoving: false,
            });
        }
        const plan = planWorkerRebalance(
            workers,
            this.mapManager.resourceNodes,
            this.mapManager.treeNodes,
            this.mapManager.stoneNodes
        );
        if (plan.length === 0) return 0;

        for (const step of plan) {
            WorkerState[step.workerId] = step.targetState;
            this.issueOrder({
                type: 'MOVE',
                entityIds: [step.workerId],
                targetX: step.nodeX,
                targetY: step.nodeY,
                queue: false,
            });
        }
        this.alerts.push({
            category: 'unit',
            title: 'Workers Rebalanced',
            detail: `Reassigned ${plan.length} worker${plan.length === 1 ? '' : 's'} to active nodes`,
            x: plan[0].nodeX,
            y: plan[0].nodeY,
            gameTimeSec: this.gameTime,
        });
        return plan.length;
    }

    /** Captures and persists the live match into a named or quicksave slot. */
    public saveCurrentMatch(slotId: string = QUICKSAVE_SLOT_ID, label?: string): boolean {
        if (this.currentScenario?.modifiers?.noQuicksave) {
            this.alerts.push({
                category: 'attack',
                title: 'Ironman Honor Active',
                detail: 'Mid-match saving is disabled for this skirmish',
                x: this.mapManager.playerBase.x,
                y: this.mapManager.playerBase.y,
                gameTimeSec: this.gameTime,
            });
            return false;
        }
        const snapshot = captureMatchSnapshot(this, slotId, label);
        if (!snapshot) return false;
        const ok = saveMatchSnapshot(snapshot);
        if (ok) {
            this.alerts.push({
                category: 'upgrade',
                title: slotId === QUICKSAVE_SLOT_ID ? 'Quicksaved Battle' : 'Match Saved',
                detail: snapshot.meta.label,
                x: this.mapManager.playerBase.x,
                y: this.mapManager.playerBase.y,
                gameTimeSec: this.gameTime,
            });
            this.audio?.playUIClick();
        }
        return ok;
    }

    /** Restores a previously saved match snapshot cleanly into the running engine. */
    public loadSavedMatch(slotId: string = QUICKSAVE_SLOT_ID): boolean {
        const snapshot = loadMatchSnapshot(slotId);
        if (!snapshot) return false;
        const ok = applyMatchSnapshotToGame(this, snapshot);
        if (ok) {
            this.alerts.push({
                category: 'upgrade',
                title: 'Battle Restored',
                detail: snapshot.meta.label,
                x: this.mapManager.playerBase.x,
                y: this.mapManager.playerBase.y,
                gameTimeSec: this.gameTime,
            });
        }
        return ok;
    }

    /** Casts a hero ability with the local player's first selected unit. */
    public requestHeroAbility(spellName: string) {
        const caster = this.getLocalSelectedIds()[0];
        if (caster !== undefined) this.issueOrder({ type: 'CAST_SPELL', entityIds: [caster], spellName });
    }

    /** Casts a hero ability for a specific owned hero entity (used by the Hero Command Bar HUD). */
    public requestHeroAbilityForEntity(heroId: number, spellName: string) {
        if (heroId >= 0) this.issueOrder({ type: 'CAST_SPELL', entityIds: [heroId], spellName });
    }

    /** Uses the item in an inventory slot of one of the local player's heroes. */
    public requestUseItem(heroId: number, slotIndex: number) {
        this.issueOrder({ type: 'USE_ITEM', entityIds: [heroId], slotIndex });
    }

    /**
     * Issues a command-card action from the UI action registry (abilities,
     * toggles, neutral buildings, markets, city-states...). It runs through
     * lockstep for the local player, validated by the registry on every peer.
     */
    public requestUiAction(actionName: UiActionName, args: UiActionArgs = {}) {
        this.issueOrder({
            type: 'UI_ACTION', actionName,
            actorId: args.actor, targetEntityId: args.target,
            targetX: args.x, targetY: args.y, value: args.value, param: args.param,
        });
    }

    /** Unloads every unit garrisoned in a building, ship or transport. */
    public requestUngarrison(hostId: number) {
        this.issueOrder({ type: 'UNGARRISON', targetEntityId: hostId });
    }

    /** Unloads every garrison host in the local player's selection. */
    public requestUngarrisonSelected() {
        for (const id of this.getLocalSelectedIds()) this.requestUngarrison(id);
    }

    /** Upgrades a tower: 'CannonTower', 'MagicTower', 'GuardTower' or 'Flak'. */
    public requestTowerUpgrade(towerId: number, toType: 'CannonTower' | 'MagicTower' | 'GuardTower' | 'Flak') {
        this.issueOrder({ type: 'UPGRADE_BUILDING', targetEntityId: towerId, buildingType: toType });
    }

    /** Researches a technology, optionally at a given building. */
    public requestResearch(techName: string, sourceId?: number) {
        this.issueOrder({ type: 'RESEARCH', techName, targetEntityId: sourceId });
    }

    /** Officer shout of the local player: 'rallyHorn', 'fearRoar' or 'holdLine'. */
    public requestOfficerAbility(abilityName: 'rallyHorn' | 'fearRoar' | 'holdLine') {
        this.issueOrder({ type: 'MORALE_ABILITY', abilityName });
    }

    /** Sets the formation (0-5) of the local player's selected units. */
    public requestFormation(formation: number) {
        const entityIds = this.getLocalSelectedIds();
        if (entityIds.length > 0) this.issueOrder({ type: 'MORALE_ABILITY', abilityName: 'formation', entityIds, value: formation });
    }

    /** Fires a commander power (slot 1-4) of the local player at a point. */
    public requestCommanderPower(slot: 1 | 2 | 3 | 4, targetX: number, targetY: number) {
        this.issueOrder({ type: 'COMMANDER_ABILITY', abilityName: 'power', slotIndex: slot, targetX, targetY });
    }

    /** Picks the local player's commander archetype (0-3). */
    public requestCommanderArchetype(archetype: number) {
        this.issueOrder({ type: 'COMMANDER_ABILITY', abilityName: 'archetype', value: archetype });
    }

    /** Sets one of the local player's commander masteries (1-3) to 0-30 %. */
    public requestCommanderMastery(mastery: 1 | 2 | 3, value: number) {
        this.issueOrder({ type: 'COMMANDER_ABILITY', abilityName: `mastery${mastery}`, value });
    }

    /**
     * Deterministic id for simulation objects (heroes, trade routes,
     * contracts, satchels). Restarts at every match so both peers and a
     * replay hand out the same ids; never use Date.now() in the simulation.
     */
    public nextSimId(): number {
        return ++this.simIdCounter;
    }

    /** Applies a SET_STANCE order (lockstep side): ids are already owner-checked. */
    public applyStance(entityIds: readonly number[], stance: number) {
        for (const id of entityIds) UnitStance[id] = stance;
    }

    public hasBuilding(typeId: number, faction: number = 0): boolean {
        const count = ActiveEntities.count;
        const dense = ActiveEntities.dense;
        for (let k = 0; k < count; k++) {
            const i = dense[k];
            if ((Masks[i] & ComponentMask.UnitType) !== 0 && (Masks[i] & ComponentMask.Faction) !== 0 && Combat.hp[i] > 0 && ConstructionProgress[i] === 0) {
                if (Faction[i] === faction) {
                    const uT = UnitType[i];
                    if (uT === typeId) return true;
                    // Tier hierarchy: Tier 2 (76) and Tier 3 (78/10) satisfy Tier 1 Town Hall (5)
                    if (typeId === 5 && (uT === 76 || uT === 78 || uT === 10)) return true;
                    // Tier 3 satisfies Tier 2 (76)
                    if (typeId === 76 && (uT === 78 || uT === 10)) return true;
                }
            }
        }
        return false;
    }

    public getSelectionSummary(): number[] {
        const types: number[] = [];
        const count = ActiveEntities.count;
        const dense = ActiveEntities.dense;
        for (let k = 0; k < count; k++) {
            const i = dense[k];
            if ((Masks[i] & ComponentMask.Selected) !== 0 && Selected[i] === 1) {
                types.push(UnitType[i]);
            }
        }
        return types;
    }

    /** Price of the next Melee/Ranged/Armor level; faction defaults to 0 (the facade). */
    public getUpgradeCost(type: 'Melee' | 'Ranged' | 'Armor', faction: number = 0): { gold: number, wood: number } {
        return researchCost(this.techOf(faction), type);
    }

    public getSelectedHeroCooldowns() {
        const count = ActiveEntities.count;
        const dense = ActiveEntities.dense;
        const me = this.localPlayerIndex;
        let fallbackHero = -1;
        let heroId = -1;
        for (let k = 0; k < count; k++) {
            const i = dense[k];
            if (Selected[i] === 1 && Faction[i] === me) {
                const t = UnitType[i];
                if (t === 15 || t === 21 || t === 28 || t === 34 || t === 36 || t === 37 || t === 40 || t === 53 || t === 54) {
                    if (this.activeSubgroupType === t) {
                        heroId = i;
                        break;
                    }
                    if (fallbackHero === -1) fallbackHero = i;
                }
            }
        }
        const i = heroId !== -1 ? heroId : fallbackHero;
        if (i !== -1) {
            return {
                battleCry: HeroCooldowns.battleCry[i], meteor: HeroCooldowns.meteor[i], meteorSwarm: HeroCooldowns.meteorSwarm[i],
                reinforce: HeroCooldowns.reinforce[i], smite: HeroCooldowns.smite[i], heal: HeroCooldowns.heal[i],
                resurrection: HeroCooldowns.resurrection[i], fireball: HeroCooldowns.fireball[i], blizzard: HeroCooldowns.blizzard[i],
                massTeleport: HeroCooldowns.massTeleport[i], chainLightning: HeroCooldowns.chainLightning[i], feralSpirit: HeroCooldowns.feralSpirit[i],
                earthquake: HeroCooldowns.earthquake[i], animateDead: HeroCooldowns.animateDead[i], deathPact: HeroCooldowns.deathPact[i],
                deathCoil: HeroCooldowns.deathCoil[i], frostNova: HeroCooldowns.frostNova[i], frostArmor: HeroCooldowns.frostArmor[i],
                deathAndDecay: HeroCooldowns.deathAndDecay[i], darkRitual: HeroCooldowns.darkRitual[i], overgrowth: HeroCooldowns.overgrowth[i],
                entanglingRoots: HeroCooldowns.entanglingRoots[i], starfall: HeroCooldowns.starfall[i], breathOfFire: HeroCooldowns.breathOfFire[i],
                drunkenHaze: HeroCooldowns.drunkenHaze[i], stormEarthFire: HeroCooldowns.stormEarthFire[i], blackArrow: HeroCooldowns.blackArrow[i],
                silence: HeroCooldowns.silence[i], lifeDrain: HeroCooldowns.lifeDrain[i], charm: HeroCooldowns.charm[i]
            };
        }
        return { 
            battleCry: 0, meteor: 0, meteorSwarm: 0, reinforce: 0, smite: 0, heal: 0, resurrection: 0, fireball: 0, blizzard: 0, massTeleport: 0, chainLightning: 0, feralSpirit: 0, earthquake: 0, animateDead: 0, deathPact: 0, frostNova: 0, frostArmor: 0, deathAndDecay: 0, darkRitual: 0, deathCoil: 0, overgrowth: 0, entanglingRoots: 0, starfall: 0,
            breathOfFire: 0, drunkenHaze: 0, stormEarthFire: 0, blackArrow: 0, silence: 0, lifeDrain: 0, charm: 0
        };
    }

    public currentCustomMap: CustomMapData | null = null;

    public startGame(scenarioIdOrConfig: string | ScenarioConfig | CustomMapData, options: StartGameOptions = {}) {
        startGameMatch(this, scenarioIdOrConfig, options);
    }

    public start() {
        this.lastTime = performance.now();
        this.rafId = requestAnimationFrame(this.loop);
        if (!this.backgroundPumpId) {
            this.backgroundPumpId = window.setInterval(this.pumpBackgroundTicks, 100);
        }
    }

    public stop() {
        cancelAnimationFrame(this.rafId);
        window.clearInterval(this.backgroundPumpId);
        this.backgroundPumpId = 0;
    }

    /**
     * Keeps a multiplayer match running while this tab is hidden. Browsers
     * stop requestAnimationFrame in background tabs, so without this a peer
     * that switches tab or minimises the window freezes the match for both
     * players (the other one waits on its turns forever). Called from a
     * timer (throttled to about once a second when hidden) and whenever a
     * remote turn arrives; it advances the simulation by the real time that
     * has passed, without rendering. Does nothing while the tab is visible.
     */
    public pumpBackgroundTicks = () => {
        if (typeof document === 'undefined' || !document.hidden) return;
        if (!this.lockstepController?.isMultiplayerActive) return;
        if (!this.isPlaying || this.isGameOver || this.isPaused) return;
        const now = performance.now();
        this.accumulator += Math.min(Math.max((now - this.lastTime) / 1000, 0), 1);
        this.lastTime = now;
        this.runPendingTicks();
    };

    public consecrateDoctrine(faction: number, doctrineId: string): void {
        consecrateGameDoctrine(this, faction, doctrineId);
    }

    public isWorldConquestBattle: boolean = false;
    public worldConquestProvince: any = null;
    public isWorldConquestDefending: boolean = false;
    public worldCampaignManager: any = null;

    public startWorldConquestBattle(campaignManager: any, province: any, isDefending: boolean) {
        startGameWorldConquestBattle(this, campaignManager, province, isDefending);
    }

    /** Set by the UI to show the result screen and save progress when a match ends. */
    public onMatchEnded: ((result: MatchEndResult) => void) | null = null;

    /** Evaluates live Custom Skirmish HUD status text for the top objective readout. */
    public getSkirmishHudObjective(): string | null {
        return computeSkirmishHudObjective(this);
    }

    public onGameOver = (losingFaction: number, losingEntityId?: number, reason?: string) => {
        triggerGameOver(this, losingFaction, losingEntityId, reason);
    };

    /**
     * Leaves the current match for the main menu without reloading the page.
     * The simulation stops, a multiplayer session is closed, and an unfinished
     * replay recording is dropped. The next startGame resets the world.
     */
    public quitToMenu() {
        quitGameToMenu(this);
    }

    public onWaveCleared = (waveNum: number) => {
        if (this.isGameOver) return;
        this.renderManager.spawnDamageText((-this.camera.x + window.innerWidth / 2) / this.camera.scale, (-this.camera.y + window.innerHeight / 2 - 60) / this.camera.scale, `⚔️ WAVE ${waveNum} REPELLED!`, false, 0x22c55e);
        this.audio.playSpatial('alert', -this.camera.x + window.innerWidth / 2, -this.camera.y + window.innerHeight / 2, -this.camera.x + window.innerWidth / 2, -this.camera.y + window.innerHeight / 2);
        if (this.replayManager?.isRecording) {
            this.replayManager.recordCombatEvent({
                timestampMs: this.gameTime * 1000,
                turn: Math.floor(this.simTick / LOCKSTEP_TICKS_PER_TURN),
                kind: 'wave_cleared',
                faction: 0,
                x: this.mapManager.playerBase.x,
                y: this.mapManager.playerBase.y,
                summary: `Wave ${waveNum} repelled`,
            });
        }
        this.boonManager.openDraft();
    };

    private loop = (time: number) => {
        const rawDt = (time - this.lastTime) / 1000;
        const dt = Math.min(Math.max(rawDt, 0), 0.1);
        this.lastTime = time;
        if (this.replayViewer?.isActive) this.replayViewer.update(dt * 1000);
        if (this.isPlaying && !this.isGameOver && !this.isPaused) {
            this.audio.updateFrame(dt);
            {
                const sc = this.camera.scale || 1, vw = window.innerWidth, vh = window.innerHeight;
                this.audio.setListener((-this.camera.x + vw / 2) / sc, (-this.camera.y + vh / 2) / sc, sc, vw, vh);
            }
            // Multiplayer always runs at 1x: a local speed change would only
            // make this peer wait longer for the other one.
            const speed = this.lockstepController?.isMultiplayerActive ? 1 : this.gameSpeed;
            this.accumulator += dt * speed;
            this.runPendingTicks();
            const lighting = computeDayNightLighting(
                GlobalCelestialState.timeOfDay,
                GlobalCelestialState.currentEvent,
                this.weatherManager.currentWeather,
                this.currentScenario?.startDarkness ? 0.6 : 0,
            );
            this.lightingState = lighting;
            this.darkness = lighting.ambientOverlayAlpha;
            this.dayNightGraphics.tint = lighting.ambientOverlayColor;
            this.dayNightGraphics.alpha = lighting.ambientOverlayAlpha;
        }
        const alpha = this.accumulator / this.fixedDelta;
        this.inputManager.cameraInputHandler.updateCameraRig(dt);
        this.renderManager.update(dt, alpha);
        this.rafId = requestAnimationFrame(this.loop);
    }

    /** Drains the accumulator in fixed ticks, stopping while lockstep waits for the peer. */
    private runPendingTicks() {
        let ticks = 0;
        while (this.accumulator >= this.fixedDelta && this.isPlaying && !this.isGameOver) {
            if (ticks >= Game.MAX_TICKS_PER_FRAME) {
                this.accumulator = 0;
                break;
            }
            if (!this.advanceSimulationTick()) {
                // Waiting for the remote turn: keep one tick pending so the
                // next frame retries, but do not bank time to burst later.
                this.accumulator = Math.min(this.accumulator, this.fixedDelta);
                break;
            }
            this.accumulator -= this.fixedDelta;
            ticks++;
        }
    }

    /**
     * Runs one fixed simulation tick. Every LOCKSTEP_TICKS_PER_TURN ticks a
     * turn boundary comes first: in multiplayer the lockstep turn must be
     * ready (its commands run before the turn's first tick), and during
     * replay playback the recorded commands of that turn are applied.
     * Game time and the day/night cycle advance here, by the fixed step,
     * so every peer and every replay sees the same values on the same tick.
     * Returns false, without ticking, when lockstep is waiting for the peer.
     */
    public advanceSimulationTick(): boolean {
        if (this.simTick % LOCKSTEP_TICKS_PER_TURN === 0) {
            const turn = this.simTick / LOCKSTEP_TICKS_PER_TURN;
            if (this.lockstepController?.isMultiplayerActive) {
                if (!this.lockstepController.update(this.fixedDelta)) return false;
            } else if (this.replayViewer?.isActive) {
                this.replayViewer.applyTurn(turn);
            } else {
                this.lockstepController.runLocalTurn(turn);
            }
        }
        this.gameTime += this.fixedDelta;
        this.celestialManager.update(this.fixedDelta);
        this.updateLogic(this.fixedDelta);
        this.simTick++;
        return true;
    }

    public getPopulation(faction: number = 0): number {
        let pop = 0;
        const count = ActiveEntities.count;
        const dense = ActiveEntities.dense;
        for (let k = 0; k < count; k++) {
            const i = dense[k];
            if ((Masks[i] & ComponentMask.Combat) !== 0 && Faction[i] === faction && Combat.hp[i] > 0) {
                const type = UnitType[i];
                if (isPopulationUnit(type)) {
                    pop++;
                }
            }
        }
        return pop;
    }

    public getMaxPopulation(faction: number = 0): number {
        let housingSupply = 0;
        let hasAnyHall = false;
        const count = ActiveEntities.count;
        const dense = ActiveEntities.dense;
        for (let k = 0; k < count; k++) {
            const i = dense[k];
            if ((Masks[i] & ComponentMask.Faction) !== 0 && Faction[i] === faction && Combat.hp[i] > 0 && ConstructionProgress[i] <= 0) {
                const ut = UnitType[i];
                if (getTownHallTier(ut) > 0) hasAnyHall = true;
                housingSupply += getHousingSupplyForUnitType(ut);
            }
        }
        const objBonus = getFactionObjectiveBonuses(SacredSiteState.controllingFaction, faction).popCapBonus;
        // Base 34 + Town Hall T1 (16) = 50 starting cap; additional Farms/Burrows/Ziggurats/Keeps/Supply Depots raise cap
        return (hasAnyHall ? 34 : 50) + housingSupply + objBonus;
    }

    public getUpkeepStatus(faction: number = 0): UpkeepStatus {
        return computeUpkeepStatus(this.getPopulation(faction), this.getMaxPopulation(faction));
    }

    public destroyEntity(id: number) {
        if ((Masks[id] & ComponentMask.Faction) !== 0 && (Masks[id] & ComponentMask.UnitType) !== 0) {
            const uType = UnitType[id];
            const isCombatOrWorker = uType !== 3 && uType !== 14 && uType !== 38;
            if (isCombatOrWorker) {
                if (Faction[id] === 0) { this.lossesBlue++; this.killsRed++; }
                else if (Faction[id] === 1) { this.lossesRed++; this.killsBlue++; }
                const hasPos = (Masks[id] & ComponentMask.Transform) !== 0;
                this.matchAnalytics.recordEntityDestroyed(
                    Faction[id],
                    isBuildingType(uType),
                    hasPos ? Transform.x[id] : undefined,
                    hasPos ? Transform.y[id] : undefined,
                    this.gameTime,
                );
                this.matchAnalytics.markUnitFallen(id);
            }
        }
        this.waypoints.onEntityDestroyed(id);
        const uType = UnitType[id];
        const isHero = this.heroManager.isHero(id);
        if (this.replayManager?.isRecording && (Masks[id] & ComponentMask.Transform) !== 0) {
            const isCombatOrWorker = uType !== 3 && uType !== 14 && uType !== 38;
            const fac = Faction[id];
            if (isCombatOrWorker && (fac === 0 || fac === 1 || isHero)) {
                const sideLabel = fac === 0 ? 'Player 1' : fac === 1 ? 'AI/P2' : 'Neutral';
                const kind = isHero ? 'hero_slain' : (isBuildingType(uType) ? 'building_destroyed' : 'kill');
                const summary = isHero
                    ? `${sideLabel} Hero fallen`
                    : isBuildingType(uType)
                        ? `${sideLabel} structure destroyed`
                        : `${sideLabel} unit defeated`;
                this.replayManager.recordCombatEvent({
                    timestampMs: this.gameTime * 1000,
                    turn: Math.floor(this.simTick / LOCKSTEP_TICKS_PER_TURN),
                    kind,
                    faction: fac,
                    x: Transform.x[id],
                    y: Transform.y[id],
                    unitType: uType,
                    summary,
                });
            }
        }
        if (isHero) {
            this.voice.onAlert('heroDown', Faction[id]);
            this.heroManager.onHeroDied(id);
        }
        if ((Masks[id] & ComponentMask.Creep) !== 0) {
            let nearestFaction = 0;
            let minDistSq = Infinity;
            const cx = Transform.x[id];
            const cy = Transform.y[id];
            const count = ActiveEntities.count;
            const dense = ActiveEntities.dense;
            for (let k = 0; k < count; k++) {
                const i = dense[k];
                if (i !== id && (Faction[i] === 0 || Faction[i] === 1) && (Masks[i] & ComponentMask.Combat) !== 0 && Combat.hp[i] > 0) {
                    const dx = Transform.x[i] - cx;
                    const dy = Transform.y[i] - cy;
                    const d2 = dx * dx + dy * dy;
                    if (d2 < minDistSq) { minDistSq = d2; nearestFaction = Faction[i]; }
                }
            }
            this.creepManager.onCreepDeath(id, nearestFaction);
        } else {
            const killerFaction = Faction[id] === 0 ? 1 : 0;
            if (uType === 108) {
                this.economyManager.onCaravanDestroyed(id, killerFaction);
            }
            this.heroManager.distributeKillXp(id, killerFaction);
        }
        if (Faction[id] === 0) {
            const costs = this.playerFaction === 'Orcs' ? GameConfig.costs.orc_units : GameConfig.costs.units;
            let refundFood = 0;
            if (uType === 0) refundFood = costs.fighter.food * 0.5;
            else if (uType === 2) refundFood = costs.archer.food * 0.5;
            else if (uType === 8) refundFood = costs.cavalry.food * 0.5;
            else if (uType === 12) refundFood = costs.pikeman.food * 0.5;
            else if (uType === 1) refundFood = costs.worker.food * 0.5;
            else if (uType === UnitTypeId.Healer) refundFood = costs.healer.food * 0.5;
            else if (uType === 28) refundFood = costs.mage.food * 0.5;
            else if (uType === UnitTypeId.Stormwing) refundFood = costs.gryphon.food * 0.5;
            if (refundFood > 0) this.food += refundFood;
        }
        this.ecs.destroyEntity(id);
    }

    public getFactionUnitBreakdown(faction: number): { counts: Record<number, number>, total: number } {
        const counts: Record<number, number> = {};
        let total = 0;
        const count = ActiveEntities.count;
        const dense = ActiveEntities.dense;
        for (let k = 0; k < count; k++) {
            const i = dense[k];
            if ((Masks[i] & ComponentMask.UnitType) !== 0 && (Masks[i] & ComponentMask.Faction) !== 0 && Faction[i] === faction && Combat.hp[i] > 0) {
                const uType = UnitType[i];
                if (isPopulationUnit(uType)) {
                    counts[uType] = (counts[uType] || 0) + 1;
                    total++;
                }
            }
        }
        return { counts, total };
    }

    public selectOnlyTypeInCurrentSelection(typeId: number) {
        const count = ActiveEntities.count;
        const dense = ActiveEntities.dense;
        for (let k = 0; k < count; k++) {
            const i = dense[k];
            if ((Masks[i] & ComponentMask.Selected) !== 0 && Selected[i] === 1) {
                if (UnitType[i] !== typeId) Selected[i] = 0;
            }
        }
        this.activeSubgroupType = typeId;
    }

    /** Returns the active subgroup type for the current selection (keeps full group selected). */
    public getActiveSubgroupType(selection?: readonly number[]): number | null {
        const types = selection ?? this.getSelectionSummary();
        this.activeSubgroupType = resolveActiveSubgroup(types, this.activeSubgroupType);
        return this.activeSubgroupType;
    }

    /** Cycles the active subgroup (Tab / Shift+Tab) without deselecting any units. */
    public cycleSubSelection(reverse: boolean = false): void {
        const selection = this.getSelectionSummary();
        if (selection.length <= 1) {
            this.activeSubgroupType = selection[0] ?? null;
            return;
        }
        const nextType = cycleSubgroup(selection, this.activeSubgroupType, reverse);
        if (nextType === null || nextType === this.activeSubgroupType) return;
        this.activeSubgroupType = nextType;
        this.audio.playUIClick();
    }

    public toggleViewLayer(): void {
        this.currentViewLayer = this.currentViewLayer === 0 ? 1 : 0;
        this.mapNeedsRedraw = true;
        const msg = this.currentViewLayer === 1 ? '🕳️ UNDERDARK CAVERNS VIEW' : '🌍 SURFACE REALM VIEW';
        const col = this.currentViewLayer === 1 ? 0xa855f7 : 0x38bdf8;
        this.renderManager.spawnDamageText((-this.camera.x + window.innerWidth / 2) / this.camera.scale, (-this.camera.y + window.innerHeight / 2) / this.camera.scale - 80, msg, false, col);
        this.audio.playSpatial('alert', 0, 0, 0, 0);
    }

    public addFavor(amount: number): void {
        const prev = this.favor;
        this.favor = Math.max(0, Math.min(500, this.favor + amount));
        const actual = this.favor - prev;
        if (actual !== 0) this.emitResourceDelta(0, 'favor', actual);
    }
    public addFavorAI(amount: number): void {
        const prev = this.aiFavor;
        this.aiFavor = Math.max(0, Math.min(500, this.aiFavor + amount));
        const actual = this.aiFavor - prev;
        if (actual !== 0) this.emitResourceDelta(1, 'favor', actual);
    }

    public emitResourceDelta(faction: number, kind: ResourceKind, delta: number): void {
        if (!this.isPlaying || this.isAIVsAI || faction !== this.localPlayerIndex) return;
        if (!Number.isFinite(delta) || Math.abs(delta) < 0.5) return;
        if (this.pendingResourceDeltas.length >= 64) this.pendingResourceDeltas.shift();
        this.pendingResourceDeltas.push({ kind, delta });
    }

    public drainResourceDeltas(): ResourceDeltaEvent[] {
        if (this.pendingResourceDeltas.length === 0) return [];
        const drained = this.pendingResourceDeltas.slice();
        this.pendingResourceDeltas.length = 0;
        return drained;
    }

    public setAIPersonality(id: AIPersonalityId): void {
        this.aiPersonality = id;
        saveAIPersonality(id);
    }

    public focusAlertLocation(x: number, y: number, category?: BattlefieldAlertCategory): void {
        const pingColor = category ? getAlertCategoryColor(category) : 0x38bdf8;
        this.panCameraToWorld(x, y);
        this.minimapPings.push({ x, y, life: 2.0, maxLife: 2.0, color: pingColor });
        this.renderManager?.addMinimapPing(x, y, pingColor, 1.8);
        const groundKind = category === 'attack'
            ? 'attackMove'
            : (category === 'economy' ? 'gather' : (category === 'objective' ? 'rally' : 'patrol'));
        this.groundOrderPings?.spawn(x, y, groundKind);
        this.audio?.playUIClick();
    }

    public jumpToLatestAlert(): boolean {
        const alert = this.alerts.cycleAlert(this.gameTime);
        if (alert) {
            this.focusAlertLocation(alert.x, alert.y, alert.category);
            return true;
        }
        if (this.activeAlertLocation) {
            this.focusAlertLocation(this.activeAlertLocation.x, this.activeAlertLocation.y, 'attack');
            return true;
        }
        return false;
    }

    public triggerAttackAlert(x: number, y: number) {
        if (this.isAIVsAI || !this.isPlaying || this.isGameOver) return;
        const base = this.mapManager?.playerBase;
        const nearBase = base ? Math.hypot(x - base.x, y - base.y) <= 380 : false;
        const sector = getBattlefieldSectorLabel(x, y, this.cols * 20, this.rows * 20);
        this.alerts.push({
            category: 'attack',
            priority: 'critical',
            title: nearBase ? 'Base Under Attack!' : 'Forces Under Attack',
            detail: `${nearBase ? 'Main Base' : sector} · Click to jump`,
            x,
            y,
            gameTimeSec: this.gameTime,
        });
        if (this.gameTime - this.lastAttackAlertTime < 5) return;
        this.lastAttackAlertTime = this.gameTime;
        this.activeAlertLocation = { x, y };
        this.alertTimer = 3.5;
        this.minimapPings.push({ x, y, life: 3.0, maxLife: 3.0, color: 0xef4444 });
        this.renderManager?.addMinimapPing(x, y, 0xef4444, 2.4);
        this.audio.playSpatial('alert', x, y, (-this.camera.x + window.innerWidth / 2) / this.camera.scale, (-this.camera.y + window.innerHeight / 2) / this.camera.scale);
        const local = this.localFaction;
        const facIdx = local === 'Orcs' ? 1 : (local === 'Undead' ? 2 : (local === 'NightElves' ? 3 : 0));
        this.voice.onAlert('attack', facIdx);
    }

    public getBuildingQueue(buildingId: number): ProductionQueueItem[] {
        return this.productionQueueStore.get(buildingId);
    }

    private refundQueueItem(item: ProductionQueueItem): void {
        this.refundFor(item.faction, item.costs);
    }

    public getUnitCost(unitName: string, faction: number): { gold: number, wood: number, stone: number, food: number, trainTime: number } {
        const fac = faction === 0 ? this.playerFaction : this.aiFaction;
        const uCosts = (fac === 'Orcs' ? GameConfig.costs.orc_units : (fac === 'Undead' ? GameConfig.costs.undead_units : (fac === 'NightElves' ? GameConfig.costs.nightelf_units : GameConfig.costs.units))) as any;
        const mult = faction === 0 ? this.getCostMultiplier() : 1.0;
        let costDef: { food?: number, gold?: number, wood?: number, stone?: number } = {};
        // Renamed units keep the cost and train-time keys of their old names.
        const lowered = unitName.toLowerCase();
        const key = RENAMED_UNIT_COST_KEYS[lowered] ?? lowered;
        if (key === 'worker') costDef = uCosts.worker || GameConfig.costs.units.worker;
        else if (key === 'fighter') costDef = uCosts.fighter || GameConfig.costs.units.fighter;
        else if (key === 'archer') costDef = uCosts.archer || GameConfig.costs.units.archer;
        else if (key === 'healer') costDef = uCosts.healer || GameConfig.costs.units.healer;
        else if (key === 'cavalry') costDef = uCosts.cavalry || GameConfig.costs.units.cavalry;
        else if (key === 'pikeman') costDef = uCosts.pikeman || GameConfig.costs.units.pikeman;
        else if (key === 'catapult') costDef = uCosts.catapult || GameConfig.costs.units.catapult;
        else if (key === 'batteringram' || key === 'battering_ram') costDef = uCosts.battering_ram || GameConfig.costs.units.battering_ram;
        else if (key === 'gryphon') costDef = uCosts.gryphon || GameConfig.costs.units.gryphon;
        else if (key === 'airtransport' || key === 'air_transport') costDef = uCosts.air_transport || GameConfig.costs.units.air_transport;
        else if (key === 'battleship') costDef = uCosts.battleship || (fac === 'Undead' ? GameConfig.costs.undead_units.bone_galleon : (fac === 'Orcs' ? GameConfig.costs.orc_units.orc_juggernaut : (fac === 'NightElves' ? GameConfig.costs.nightelf_units.dragon_turtle : GameConfig.costs.units.battleship)));
        else if (key === 'frigate') costDef = uCosts.frigate || (fac === 'Undead' ? GameConfig.costs.undead_units.wraith_raider : (fac === 'Orcs' ? GameConfig.costs.orc_units.raider_skiff : (fac === 'NightElves' ? GameConfig.costs.nightelf_units.glaive_clipper : GameConfig.costs.units.frigate)));
        else if (key === 'transportship' || key === 'transport_ship') costDef = uCosts.transport_ship || GameConfig.costs.units.transport_ship;
        else if (key === 'mage' || key === 'lich') costDef = uCosts.mage || GameConfig.costs.units.mage;
        else if (key === 'paladin') costDef = uCosts.paladin || GameConfig.costs.units.paladin;
        else if (key === 'farseer') costDef = uCosts.farseer || GameConfig.costs.orc_units.farseer;
        else if (key === 'deathknight') costDef = uCosts.paladin || GameConfig.costs.undead_units.paladin;
        else if (key === 'forestavatar') costDef = uCosts.paladin || GameConfig.costs.units.paladin;
        else if (key === 'bonegalleon' || key === 'bone_galleon') costDef = GameConfig.costs.undead_units.bone_galleon;
        else if (key === 'wraithraider' || key === 'wraith_raider') costDef = GameConfig.costs.undead_units.wraith_raider;
        else if (key === 'orcjuggernaut' || key === 'orc_juggernaut') costDef = GameConfig.costs.orc_units.orc_juggernaut;
        else if (key === 'raiderskiff' || key === 'raider_skiff') costDef = GameConfig.costs.orc_units.raider_skiff;
        else if (key === 'dragonturtle' || key === 'dragon_turtle') costDef = GameConfig.costs.nightelf_units.dragon_turtle;
        else if (key === 'glaiveclipper' || key === 'glaive_clipper') costDef = GameConfig.costs.nightelf_units.glaive_clipper;
        else if (key === 'gargoyle') costDef = GameConfig.costs.undead_units.gargoyle;
        else if (key === 'frostwyrm' || key === 'frost_wyrm') costDef = GameConfig.costs.undead_units.frost_wyrm;
        else if (key === 'wyvernrider' || key === 'wyvern_rider') costDef = GameConfig.costs.orc_units.wyvern_rider;
        else if (key === 'flyingmachine' || key === 'flying_machine') costDef = GameConfig.costs.units.flying_machine;
        else if (key === 'hippogryphrider' || key === 'hippogryph_rider') costDef = GameConfig.costs.nightelf_units.hippogryph_rider;
        else if (key === 'chimera') costDef = GameConfig.costs.nightelf_units.chimera;
        else if (key === 'tunnelborer' || key === 'tunnel_borer') costDef = GameConfig.costs.units.tunnel_borer || { gold: 220, wood: 160, stone: 80 };
        else if (key === 'earthshaker' || key === 'earth_shaker') costDef = GameConfig.costs.units.earth_shaker || { gold: 300, stone: 150 };
        else if (key === 'shadowinfiltrator' || key === 'shadow_infiltrator') costDef = GameConfig.costs.units.shadow_infiltrator || { gold: 150, wood: 50 };
        else if (key === 'mastersaboteur' || key === 'master_saboteur') costDef = GameConfig.costs.units.master_saboteur || { gold: 180, wood: 80, stone: 40 };
        else if (key === 'scoutskiff' || key === 'scout_skiff') costDef = { gold: 100, wood: 100, stone: 0, food: 20 };
        else if (key === 'wargalleon' || key === 'war_galleon') costDef = { gold: 240, wood: 240, stone: 60, food: 40 };
        else if (key === 'landinggalleon' || key === 'landing_galleon') costDef = { gold: 120, wood: 160, stone: 20, food: 20 };
        else if (key === 'bombardgalleass' || key === 'bombard_galleass') costDef = { gold: 280, wood: 200, stone: 100, food: 40 };
        else if (key === 'factionflagship' || key === 'faction_flagship') costDef = { gold: 500, wood: 450, stone: 200, food: 80 };
        else if (key === 'brewmaster') costDef = { food: 50, gold: 200, stone: 50 };
        else if (key === 'darkranger' || key === 'dark_ranger') costDef = { food: 50, gold: 200, stone: 50 };
        else if (key === 'townhalltier2' || key === 'tier2') costDef = GameConfig.costs.upgrades.tier2;
        else if (key === 'townhalltier3' || key === 'tier3') costDef = GameConfig.costs.upgrades.tier3;
        else if (key === 'militia') costDef = { food: 0, gold: 0, wood: 0, stone: 0 };
        else if (key === 'heavymortarteam' || key === 'heavy_mortar_team') costDef = { gold: 180, wood: 80, stone: 0, food: 30 };
        else if (key === 'gatlinghmgteam' || key === 'gatling_hmg_team') costDef = { gold: 200, wood: 100, stone: 0, food: 30 };
        else if (key === 'antiarmorcannonteam' || key === 'anti_armor_cannon_team') costDef = { gold: 220, wood: 0, stone: 120, food: 40 };
        // Late-tier and mercenary units have their cost in GameConfig.costs.units but used to have no
        // branch above, so they trained for free.
        else if (Object.hasOwn(EXTRA_UNIT_COST_KEYS, key)) costDef = GameConfig.costs.units[EXTRA_UNIT_COST_KEYS[key]];
        const trainTimes = GameConfig.costs.trainTimes;
        const keyMap: Record<string, keyof typeof trainTimes> = {
            'batteringram': 'battering_ram', 'airtransport': 'air_transport', 'transportship': 'transport_ship', 'deathknight': 'deathKnight',
            'forestavatar': 'forestAvatar', 'darkranger': 'darkRanger', 'bonegalleon': 'bone_galleon', 'wraithraider': 'wraith_raider',
            'orcjuggernaut': 'orc_juggernaut', 'raiderskiff': 'raider_skiff', 'dragonturtle': 'dragon_turtle', 'glaiveclipper': 'glaive_clipper',
            'frostwyrm': 'frost_wyrm', 'wyvernrider': 'wyvern_rider', 'flyingmachine': 'flying_machine', 'hippogryphrider': 'hippogryph_rider',
            'tunnelborer': 'tunnel_borer', 'earthshaker': 'earth_shaker', 'shadowinfiltrator': 'shadow_infiltrator', 'mastersaboteur': 'master_saboteur',
            'centauroutrider': 'centaur_outrider', 'goblinrocketeer': 'goblin_rocketeer', 'trolliceberserker': 'troll_ice_berserker',
            'townhalltier2': 'tier2', 'townhalltier3': 'tier3'
        };
        const trainTimeKey = (keyMap[key] || key) as keyof typeof trainTimes;
        const trainTime = trainTimes[trainTimeKey] || 5;
        return {
            gold: Math.ceil((costDef.gold || 0) * mult), wood: Math.ceil((costDef.wood || 0) * mult),
            stone: Math.ceil((costDef.stone || 0) * mult), food: Math.ceil((costDef.food || 0) * mult), trainTime
        };
    }

    public getTownHallTier(faction: number): number {
        let maxTier = 1;
        const count = ActiveEntities.count;
        const dense = ActiveEntities.dense;
        for (let k = 0; k < count; k++) {
            const i = dense[k];
            if ((Masks[i] & ComponentMask.Faction) !== 0 && Faction[i] === faction && Combat.hp[i] > 0) {
                const u = UnitType[i];
                if (u === 10 || u === 77 || u === 79 || u === 81) return 3;
                if (u === 75 || u === 76 || u === 78 || u === 80) maxTier = Math.max(maxTier, 2);
            }
        }
        return maxTier;
    }

    /**
     * Resource pools by faction: faction 0 pays from resources/wood/stone/food,
     * any other faction from the ai* pools (the guest in multiplayer, the AI otherwise).
     */
    public canAffordFor(faction: number, cost: ResourceCost): boolean { return canAffordFor(this, faction, cost); }

    /** Charges the faction's pool if it can pay the whole cost; otherwise charges nothing. */
    public spendFor(faction: number, cost: ResourceCost): boolean {
        const ok = spendFor(this, faction, cost);
        if (ok) {
            if (cost.gold) this.emitResourceDelta(faction, 'gold', -cost.gold);
            if (cost.wood) this.emitResourceDelta(faction, 'wood', -cost.wood);
            if (cost.stone) this.emitResourceDelta(faction, 'stone', -cost.stone);
            if (cost.food) this.emitResourceDelta(faction, 'food', -cost.food);
        }
        return ok;
    }

    /** Gold held by a faction (faction 0: resources, otherwise aiResources). */
    public goldOf(faction: number): number { return faction === 0 ? this.resources : this.aiResources; }

    /** Wood held by a faction (faction 0: wood, otherwise aiWood). */
    public woodOf(faction: number): number { return faction === 0 ? this.wood : this.aiWood; }

    /** Stone held by a faction (faction 0: stone, otherwise aiStone). */
    public stoneOf(faction: number): number { return faction === 0 ? this.stone : this.aiStone; }

    /** Food held by a faction (faction 0: food, otherwise aiFood). */
    public foodOf(faction: number): number { return faction === 0 ? this.food : this.aiFood; }

    /** Divine favor held by a faction. */
    public favorOf(faction: number): number { return faction === 0 ? this.favor : this.aiFavor; }

    /** Credits the faction's pool. */
    public refundFor(faction: number, cost: ResourceCost): void {
        refundFor(this, faction, cost);
        if (cost.gold) this.emitResourceDelta(faction, 'gold', cost.gold);
        if (cost.wood) this.emitResourceDelta(faction, 'wood', cost.wood);
        if (cost.stone) this.emitResourceDelta(faction, 'stone', cost.stone);
        if (cost.food) this.emitResourceDelta(faction, 'food', cost.food);
    }

    public queueUnit(buildingId: number, unitName: string, faction: number): boolean {
        const queue = this.getBuildingQueue(buildingId);
        if (queue.length >= 5) return false;
        const cost = this.getUnitCost(unitName, faction);
        if (!this.spendFor(faction, cost)) return false;
        queue.push({ id: 'q' + (this.nextQueueItemId++), unitName, faction, trainTime: cost.trainTime, progress: 0, costs: cost });
        return true;
    }

    public cancelQueueItem(buildingId: number, itemIndex: number): boolean {
        const queue = this.getBuildingQueue(buildingId);
        if (itemIndex < 0 || itemIndex >= queue.length) return false;
        this.refundQueueItem(queue[itemIndex]);
        queue.splice(itemIndex, 1);
        return true;
    }

    public getCostMultiplier(): number {
        const pop = this.getPopulation(0);
        return 1 + (pop * 0.05);
    }

    private updateLogic(dt: number) {
        stepGameSimulation(this, dt);
    }

    public toggleGate = (id: number) => {
        if (UnitType[id] === 32) {
            const isOpen = UnitStance[id] === 1;
            UnitStance[id] = isOpen ? 0 : 1; 
            const col = Math.floor(Transform.x[id] / 20);
            const row = Math.floor(Transform.y[id] / 20);
            this.pathfindingManager.toggleObstacle(col, row, !isOpen);
            this.mapNeedsRedraw = true;
        }
    }
}