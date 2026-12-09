import type { Game } from '../Game';
import { TooltipUI } from './modals/TooltipUI';
import { CommandCardUI } from './hud/CommandCardUI';
import { ProductionQueueUI } from './hud/ProductionQueueUI';
import { SelectionInspectorUI } from './hud/SelectionInspectorUI';
import { ResourceHUD } from './hud/ResourceHUD';
import { CelestialHUD } from './hud/CelestialHUD';
import { PowerGridHUD } from './hud/PowerGridHUD';

import { SpectatorDashboardUI } from './hud/SpectatorDashboardUI';
import { ObjectivesModal } from './modals/ObjectivesModal';
import { MissionBriefingModal } from './modals/MissionBriefingModal';
import { CampaignScenariosUI } from './modals/CampaignScenariosUI';
import { WeatherForecastModal } from './modals/WeatherForecastModal';
import { HeroSheetModal } from './modals/HeroSheetModal';
import { RecipeBookModal } from './modals/RecipeBookModal';
import { MainMenuUI, type MainMenuCallbacks } from './modals/MainMenuUI';
import { HotkeyManager } from './HotkeyManager';
import { refreshIcons } from './IconHelper';
import { unitTypeNames, UNIT_PORTRAITS, UNIT_NAME_PORTRAITS } from './UIConstants';

export class UIManager {
    public game: Game;

    public tooltip: TooltipUI;
    public commandCard: CommandCardUI;
    public productionQueue: ProductionQueueUI;
    public selectionInspector: SelectionInspectorUI;
    public resourceHUD: ResourceHUD;
    public celestialHUD: CelestialHUD;
    public powerGridHUD: PowerGridHUD;
    public spectatorUI: SpectatorDashboardUI;

    public objectivesModal: ObjectivesModal;
    public missionBriefingModal: MissionBriefingModal;
    public campaignScenariosUI: CampaignScenariosUI;
    public weatherForecastModal: WeatherForecastModal;
    public heroSheetModal: HeroSheetModal;
    public recipeBookModal: RecipeBookModal;
    public mainMenuUI: MainMenuUI;
    public hotkeyManager: HotkeyManager;

    private gameUi: HTMLElement | null;
    private playerTopBar: HTMLElement | null;
    private spectatorTopBar: HTMLElement | null;
    private playerBottomContent: HTMLElement | null;
    private spectatorDashboard: HTMLElement | null;
    private controlGroupsBar: HTMLElement | null;

    private fpsCounter: HTMLElement;
    private fpsFrames: number = 0;
    private fpsLastTime: number = performance.now();
    public showFps: boolean = true;

    constructor(
        game: Game,
        mainMenuCallbacks: MainMenuCallbacks = {},
        onToggleMenu?: () => void,
        onToggleSettings?: () => void
    ) {
        this.game = game;

        // Containers
        this.gameUi = document.getElementById('game-ui');
        this.playerTopBar = document.getElementById('top-bar');
        this.spectatorTopBar = document.getElementById('spectator-top-bar');
        this.playerBottomContent = document.getElementById('player-bottom-content');
        this.spectatorDashboard = document.getElementById('spectator-dashboard');
        this.controlGroupsBar = document.getElementById('control-groups-bar');

        // Setup FPS counter
        this.fpsCounter = document.createElement('div');
        this.fpsCounter.id = 'fps-counter';
        document.body.appendChild(this.fpsCounter);

        // Child components
        this.tooltip = new TooltipUI();
        this.commandCard = new CommandCardUI(
            this.tooltip,
            () => this.game.audio.playUIClick(),
            () => this.game.audio.playUIHover(),
            refreshIcons
        );
        this.productionQueue = new ProductionQueueUI(UNIT_NAME_PORTRAITS);
        this.selectionInspector = new SelectionInspectorUI(
            unitTypeNames,
            UNIT_PORTRAITS,
            () => this.game.audio.playUIClick()
        );
        this.resourceHUD = new ResourceHUD();
        this.powerGridHUD = new PowerGridHUD();
        this.weatherForecastModal = new WeatherForecastModal(game);

        this.celestialHUD = new CelestialHUD(game, this.weatherForecastModal);
        this.spectatorUI = new SpectatorDashboardUI(game, onToggleMenu, onToggleSettings);
        this.objectivesModal = new ObjectivesModal(refreshIcons);
        this.missionBriefingModal = new MissionBriefingModal(
            refreshIcons,
            mainMenuCallbacks.onOpenScenario
        );
        this.campaignScenariosUI = new CampaignScenariosUI(
            (scenarioId: string) => this.missionBriefingModal.show(scenarioId),
            mainMenuCallbacks.onOpenEditor || (() => {}),
            () => this.game.audio.playUIClick(),
            () => this.game.audio.playUIHover(),
            refreshIcons
        );
        this.heroSheetModal = new HeroSheetModal(game, () => this.update());
        this.recipeBookModal = new RecipeBookModal(game);
        this.mainMenuUI = new MainMenuUI(game, mainMenuCallbacks);
        this.hotkeyManager = new HotkeyManager(
            () => [],
            () => this.heroSheetModal.open(),
            () => this.objectivesModal.open(this.game)
        );

        refreshIcons();
    }

    public update(): void {
        // Visibility
        if (this.game.isPlaying && !this.game.isGameOver) {
            if (this.gameUi) this.gameUi.classList.remove('hidden');
        } else {
            if (this.gameUi) this.gameUi.classList.add('hidden');
        }

        // FPS counter
        this.fpsFrames++;
        const fpsNow = performance.now();
        if (fpsNow - this.fpsLastTime >= 1000) {
            if (this.showFps) this.fpsCounter.textContent = `FPS: ${this.fpsFrames}`;
            this.fpsFrames = 0;
            this.fpsLastTime = fpsNow;
        }

        const cycleLength = 120;
        const timeInCycle = this.game.gameTime % cycleLength;
        const isNight = timeInCycle > 60;
        const progress = isNight ? ((timeInCycle - 60) / 60) * 100 : (timeInCycle / 60) * 100;

        if (this.game.isAIVsAI) {
            if (this.playerTopBar) this.playerTopBar.classList.add('hidden');
            if (this.spectatorTopBar) this.spectatorTopBar.classList.remove('hidden');
            if (this.playerBottomContent) this.playerBottomContent.classList.add('hidden');
            if (this.spectatorDashboard) this.spectatorDashboard.classList.remove('hidden');
            if (this.controlGroupsBar) this.controlGroupsBar.classList.add('hidden');
            this.spectatorUI.update(isNight, progress);
            return;
        } else {
            if (this.playerTopBar) this.playerTopBar.classList.remove('hidden');
            if (this.spectatorTopBar) this.spectatorTopBar.classList.add('hidden');
            if (this.playerBottomContent) this.playerBottomContent.classList.remove('hidden');
            if (this.spectatorDashboard) this.spectatorDashboard.classList.add('hidden');
            if (this.controlGroupsBar) this.controlGroupsBar.classList.remove('hidden');
        }

        // Update Subsystems
        this.resourceHUD.update(this.game);
        this.celestialHUD.update();
        this.powerGridHUD.update(0);
        this.productionQueue.update(this.game);


        const selection = this.game.getSelectionSummary();
        if (selection.length === 0) {
            this.selectionInspector.updateEmpty();
        } else {
            this.selectionInspector.updateSelection(this.game, selection);
        }
    }
}
