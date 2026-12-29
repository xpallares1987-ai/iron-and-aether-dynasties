import './style.css';
import { closeTopOpenModal, computeCommandCardSignature, type ModalClosable } from './core/HotkeyRouter';
import { readStoredJson, isStringArray, isNumberRecord } from './core/storage';
import { TacticalMoraleHUD } from './ui/hud/TacticalMoraleHUD';
import { ResourceTickerHUD, type ResourceSnapshot } from './ui/hud/ResourceTickerHUD';
import { CastleLifeModal } from './ui/modals/CastleLifeModal';
import { DynasticAgeModal } from './ui/modals/DynasticAgeModal';
import { TechTreeModal } from './ui/modals/TechTreeModal';
import { SkirmishLobbyModal } from './ui/modals/SkirmishLobbyModal';
import { TacticalMinimapBar } from './ui/TacticalMinimapBar';
import { QUICKSAVE_SLOT_ID } from './core/MatchSaveManager';
import { CommanderHUD } from './ui/hud/CommanderHUD';
import { WeatherForecastModal } from './ui/modals/WeatherForecastModal';
import { HeroSheetModal } from './ui/modals/HeroSheetModal';
import { StockMarketModal } from './ui/modals/StockMarketModal';
import { renderPostMatchScoreboard } from './ui/modals/PostMatchScoreboard';
import { ActiveEntities, Masks, ComponentMask, UnitType, Selected, Faction, Transform, VeterancyState, GlobalCelestialState, TowerDefenseState, SuperweaponState } from './ecs/Components';
import { formatVeterancySummary } from './combat/Veterancy';
import { WEATHER_INFO } from './weather/WeatherManager';

import { Game } from './Game';
import { refreshIcons } from './ui/IconHelper';
export { refreshIcons };
import { MapEditor } from './editor/MapEditor';
import { CustomMapStorage } from './editor/CustomMapStorage';
import { h, lucideIcon } from './ui/dom';
import { Scenarios } from './config/Scenarios';
import { LobbyUI } from './network/LobbyUI';
import { PeerConnection } from './network/PeerConnection';
import { routeGamePacket } from './network/GameNetRouter';
import { WorldCampaignUI } from './campaign/WorldCampaignUI';
import { initLeaderboardUI, saveEntry } from './ui/LeaderboardManager';
import { recordScenarioVictory, type MatchEndResult } from './core/matchResult';
import { ReplayManager } from './replay/ReplayManager';
import { CommandBuilder } from './ui/commands/CommandBuilder';
import { UNIT_PORTRAITS, UNIT_NAME_PORTRAITS } from './ui/UIConstants';
import { MacroHUD } from './ui/MacroHUD';
import { getAIPersonalityProfile, isAIPersonalityId } from './ai/AIPersonality';
import { installImageFallback } from './ui/imageFallback';
import { ModalFocusTrap, attachModalFocusObservers, applyIconButtonAriaLabels } from './ui/Accessibility';
import { formatMatchTime, unitTypeNames } from './app/UnitDisplayCatalog';
import { createDoctrineModalController } from './app/DoctrineModalController';
import { createDiplomacyModalController } from './app/DiplomacyModalController';
import { createSettingsModalController } from './app/SettingsModalController';
import { createRecipeBookController } from './app/RecipeBookController';
import { SpectatorController } from './app/SpectatorController';
import { TournamentController } from './app/TournamentController';

// Before any <img> is created: missing art shows a placeholder instead of a broken icon.
installImageFallback();

const canvas = document.createElement('canvas');
document.getElementById('app')!.appendChild(canvas);


const game = new Game(canvas);
await game.init();


// Initialize Icons
refreshIcons();

// Initialize Leaderboard UI
initLeaderboardUI();

// FPS Counter
const fpsCounter = document.createElement('div');
fpsCounter.id = 'fps-counter';
document.getElementById('game-ui')!.appendChild(fpsCounter);
let fpsFrames = 0;
let fpsLastTime = performance.now();

// UI Containers
const gameUi = document.getElementById('game-ui') as HTMLElement;
const playerTopBar = document.getElementById('player-top-bar') as HTMLElement;
const playerBottomContent = document.getElementById('player-bottom-content') as HTMLElement;
const spectatorController = new SpectatorController(game);

// Player Top Bar Elements
const resourceCount = document.getElementById('resource-count') as HTMLElement;
const woodCount = document.getElementById('wood-count') as HTMLElement;
const stoneCount = document.getElementById('stone-count') as HTMLElement;
const foodCount = document.getElementById('food-count') as HTMLElement;
const populationCount = document.getElementById('population-count') as HTMLElement;
const favorCount = document.getElementById('favor-count') as HTMLElement;
const resourceTickerHUD = new ResourceTickerHUD({
    gold: resourceCount,
    wood: woodCount,
    stone: stoneCount,
    food: foodCount,
    favor: favorCount,
});
function getLocalResourceSnapshot(): ResourceSnapshot {
    const me = game.localPlayerIndex;
    return {
        gold: game.goldOf(me),
        wood: game.woodOf(me),
        stone: game.stoneOf(me),
        food: game.foodOf(me),
        favor: game.favorOf(me),
        maxFavor: game.maxFavor,
    };
}
const objectiveDisplay = document.getElementById('objective-display')!;
if (objectiveDisplay) {
    objectiveDisplay.style.cursor = 'pointer';
    objectiveDisplay.title = 'Click or press [O] for detailed mission objectives';
    objectiveDisplay.addEventListener('click', () => {
        game.audio.playUIClick();
        openObjectivesModal();
    });
}
const dayIcon = document.getElementById('day-icon')!;
const nightIcon = document.getElementById('night-icon')!;
const eclipseIcon = document.getElementById('eclipse-icon') as HTMLElement | null;
const dayNightText = document.getElementById('day-night-text')!;
const dayNightProgress = document.getElementById('day-night-progress')!;
const celestialChronometer = document.getElementById('celestial-chronometer') as HTMLElement | null;
const seasonIndicator = document.getElementById('season-indicator') as HTMLElement | null;
const seasonIcon = document.getElementById('season-icon') as HTMLElement | null;
const seasonName = document.getElementById('season-name') as HTMLElement | null;
const seasonTimer = document.getElementById('season-timer') as HTMLElement | null;
const weatherIndicator = document.getElementById('weather-indicator') as HTMLElement | null;
const weatherIcon = document.getElementById('weather-icon') as HTMLElement | null;
const weatherName = document.getElementById('weather-name') as HTMLElement | null;
const weatherTimer = document.getElementById('weather-timer') as HTMLElement | null;
const fallenHeroAlert = document.getElementById('fallen-hero-alert') as HTMLDivElement | null;
const fallenHeroText = document.getElementById('fallen-hero-text') as HTMLSpanElement | null;

if (celestialChronometer) {
    celestialChronometer.onclick = () => {
        // Toggle/Cycle Celestial Event on click
        game.audio.playUIClick();
        const events = ['None', 'BloodMoon', 'SolarEclipse', 'LunarConjunction'] as const;
        const curIdx = events.indexOf(GlobalCelestialState.currentEvent as any);
        const next = events[(curIdx + 1) % events.length];
        if (next === 'None') {
            GlobalCelestialState.currentEvent = 'None';
            GlobalCelestialState.eventTimer = 0;
        } else {
            game.celestialManager.triggerCelestialEvent(next, 35);
        }
    };
}

if (seasonIndicator) {
    seasonIndicator.onclick = () => {
        // Cycle to next season on click
        game.audio.playUIClick();
        const seasons = ['Spring', 'Summer', 'Autumn', 'Winter'] as const;
        const curIdx = seasons.indexOf(GlobalCelestialState.currentSeason as any);
        const next = seasons[(curIdx + 1) % seasons.length];
        game.celestialManager.setSeason(next);
    };
}

if (fallenHeroAlert) {
    fallenHeroAlert.onclick = () => {
        // Find player's Altar
        const count = ActiveEntities.count;
        const dense = ActiveEntities.dense;
        for (let k = 0; k < count; k++) {
            const i = dense[k];
            if ((Masks[i] & ComponentMask.Faction) !== 0 && Faction[i] === game.localPlayerIndex && UnitType[i] === 52) {
                game.inputManager.clearSelection();
                Selected[i] = 1;
                game.camera.x = -Transform.x[i] + window.innerWidth / 2;
                game.camera.y = -Transform.y[i] + window.innerHeight / 2;
                game.audio.playUIClick();
                break;
            }
        }
    };
}

const selectionName = document.getElementById('selection-name')!;
const selectionDetails = document.getElementById('selection-details')!;
const selectionPortrait = document.getElementById('selection-portrait') as HTMLImageElement;
const commandCard = document.getElementById('command-card')!;

// Spectator Shared Transport Buttons
const spectatorPauseBtn = document.getElementById('spectator-pause-btn')!;
const spectatorSpeedBtn = document.getElementById('spectator-speed-btn')!;
const spectatorMenuBtn = document.getElementById('spectator-menu-btn');

// Phase 3 HUD Elements
const combatAlertBanner = document.getElementById('combat-alert-banner')!;
const selectionTray = document.getElementById('selection-tray')!;
const controlGroupsBar = document.getElementById('control-groups-bar')!;
const productionQueueContainer = document.getElementById('production-queue-container')!;
const pqTimer = document.getElementById('pq-timer')!;
const pqProgressBar = document.getElementById('pq-progress-bar')!;
const pqSlots = document.getElementById('pq-slots')!;

// Hero RPG & Inventory Elements
// heroInventoryPanel in CommandBuilder
// heroLevelBadge
// heroXpBar
// heroXpText
// heroInventorySlots
gameUi.classList.add('hidden');

// Setup Main Menu
const mainMenu = document.getElementById('main-menu');
const scenariosContainer = document.getElementById('scenarios-container');

const factionToggleBtn = document.getElementById('faction-toggle-btn');
if (factionToggleBtn) {
    factionToggleBtn.addEventListener('click', () => {
        game.audio.playUIClick();
        if (game.playerFaction === 'Humans') {
            game.playerFaction = 'Orcs';
            factionToggleBtn.textContent = 'Orcs';
            factionToggleBtn.style.backgroundColor = '#b91c1c';
            if (mainMenu) mainMenu.style.borderColor = '#b91c1c';
        } else if (game.playerFaction === 'Orcs') {
            game.playerFaction = 'Undead';
            factionToggleBtn.textContent = 'Undead';
            factionToggleBtn.style.backgroundColor = '#7e22ce';
            if (mainMenu) mainMenu.style.borderColor = '#7e22ce';
        } else if (game.playerFaction === 'Undead') {
            game.playerFaction = 'NightElves';
            factionToggleBtn.textContent = 'Verdant Wardens';
            factionToggleBtn.style.backgroundColor = '#15803d';
            if (mainMenu) mainMenu.style.borderColor = '#15803d';
        } else {
            game.playerFaction = 'Humans';
            factionToggleBtn.textContent = 'Humans';
            factionToggleBtn.style.backgroundColor = '';
            if (mainMenu) mainMenu.style.borderColor = '#3b82f6';
        }
    });
}

const fowToggleBtn = document.getElementById('fow-toggle-btn');
if (fowToggleBtn) {
    fowToggleBtn.style.backgroundColor = '#15803d'; // Default green
    fowToggleBtn.addEventListener('click', () => {
        game.audio.playUIClick();
        game.fowEnabled = !game.fowEnabled;
        if (game.fowEnabled) {
            fowToggleBtn.textContent = 'Enabled';
            fowToggleBtn.style.backgroundColor = '#15803d';
        } else {
            fowToggleBtn.textContent = 'Disabled';
            fowToggleBtn.style.backgroundColor = '#b91c1c';
        }
    });
}

// Campaign & Scenario System
let currentCampaignTab: 'Humans' | 'Undead' | 'Orcs' | 'NightElves' | 'HighSeas' | 'Skirmish' | 'Custom' = 'Humans';
let selectedScenarioForBriefing: string | null = null;

const campaignTabsContainer = document.getElementById('campaign-tabs');
const missionBriefingModal = document.getElementById('mission-briefing-modal') as HTMLElement | null;
const briefingChapterBadge = document.getElementById('briefing-chapter-badge');
const briefingTitle = document.getElementById('briefing-title');
const briefingSubtitle = document.getElementById('briefing-subtitle');
const briefingDifficultyBadge = document.getElementById('briefing-difficulty-badge');
const briefingHeroLabel = document.getElementById('briefing-hero-label');
const briefingStory = document.getElementById('briefing-story');
const briefingObjectivesList = document.getElementById('briefing-objectives-list');
const briefingPlayerFaction = document.getElementById('briefing-player-faction');
const briefingEnemyFaction = document.getElementById('briefing-enemy-faction');
const briefingStartGold = document.getElementById('briefing-start-gold');
const briefingStartWood = document.getElementById('briefing-start-wood');
const briefingStartBtn = document.getElementById('briefing-start-btn');
const briefingBackBtn = document.getElementById('briefing-back-btn');

const objectivesModal = document.getElementById('objectives-modal') as HTMLElement | null;
const objmodalTitle = document.getElementById('objmodal-title');
const objmodalSubtitle = document.getElementById('objmodal-subtitle');
const objmodalList = document.getElementById('objmodal-list');
const objmodalCloseBtn = document.getElementById('objmodal-close-btn');

const nextChapterBtn = document.getElementById('next-chapter-btn');
const returnMenuBtn = document.getElementById('return-menu-btn');
const campaignProgressSummary = document.getElementById('campaign-progress-summary');

// In-Browser Map Editor Instance
const mapEditor = new MapEditor({
    onTestPlay: (customMap) => {
        if (mainMenu) mainMenu.classList.add('hidden');
        game.audio.playUIClick();
        game.audio.startAmbientMusic();
        game.startGame(customMap);
    },
    onExitToMenu: () => {
        if (mainMenu) mainMenu.classList.remove('hidden');
        renderCampaignScenarios();
    }
});

const openEditorBtn = document.getElementById('open-map-editor-btn');
if (openEditorBtn) {
    openEditorBtn.addEventListener('click', () => {
        game.audio.playUIClick();
        if (mainMenu) mainMenu.classList.add('hidden');
        mapEditor.open();
    });
}

// Multiplayer P2P Match Lobby
const lobbyUI = new LobbyUI(new PeerConnection(), {
    onStartGame: (lobbyState, seed, isHost) => {
        if (mainMenu) mainMenu.classList.add('hidden');
        game.audio.playUIClick();
        game.audio.startAmbientMusic();

        game.isMultiplayer = true;
        game.localPlayerIndex = isHost ? 0 : 1;
        // Absolute seats on both peers: slot 0 is faction 0, slot 1 faction 1.
        // The simulation maps faction ids to races through these two fields.
        game.playerFaction = lobbyState.slots[0]?.faction || 'Humans';
        game.aiFaction = lobbyState.slots[1]?.faction || 'Orcs';

        game.lockstepController.initMultiplayer(lobbyUI.peerConn, game.localPlayerIndex, seed);
        game.inGameComms.init(lobbyUI.peerConn, isHost, lobbyUI.localSlot.name, lobbyUI.localSlot.color);

        game.startGame(lobbyState.customMapData || lobbyState.mapId);
    },
    onExitToMenu: () => {
        if (mainMenu) mainMenu.classList.remove('hidden');
        renderCampaignScenarios();
    },
    // In-match packets: lockstep turns, chat, pings, shared pause, desync.
    onGamePacket: (packet) => {
        routeGamePacket(packet, {
            handleRemoteTurnPacket: (payload) => {
                game.lockstepController.handleRemoteTurnPacket(payload);
                // A hidden tab gets no animation frames: run the ticks this
                // turn unblocked now, so the peer is not kept waiting.
                game.pumpBackgroundTicks();
            },
            displayChatMessage: (payload) => game.inGameComms.displayChatMessage(payload),
            displayTacticalPing: (payload) => game.inGameComms.displayTacticalPing(payload),
            applyRemotePause: (isPaused, requestedBy) => {
                game.setPaused(isPaused, true);
                updatePauseDisplay();
                game.inGameComms.showSystemMessage(`${requestedBy} ${isPaused ? 'paused' : 'resumed'} the game.`);
            },
            showRemoteDesync: (turn) => {
                game.inGameComms.showSystemMessage(`The other player detected a desync on turn ${turn}.`);
            }
        });
    },
    onPingUpdated: (pingMs) => game.inGameComms.updatePingBadge(pingMs),
    onGameDisconnected: (reason) => {
        game.lockstepController.stopMultiplayer();
        game.inGameComms.setLagModalVisible(false);
        game.setPaused(true);
        updatePauseDisplay();
        game.inGameComms.showSystemMessage(`Disconnected: ${reason}`);
        if (game.isPlaying && !game.isGameOver) pauseMenu.classList.remove('hidden');
    }
});

const openMultiplayerBtn = document.getElementById('open-multiplayer-btn');
if (openMultiplayerBtn) {
    openMultiplayerBtn.addEventListener('click', () => {
        game.audio.playUIClick();
        if (mainMenu) mainMenu.classList.add('hidden');
        lobbyUI.openMainMenu();
    });
}

const openReplaysBtn = document.getElementById('open-replays-btn');
if (openReplaysBtn) {
    openReplaysBtn.addEventListener('click', () => {
        game.audio.playUIClick();
        if (mainMenu) mainMenu.classList.add('hidden');
        game.replayViewer.openLibraryModal();
    });
}

// World Conquest Campaign UI
const worldCampaignUI = new WorldCampaignUI(
    'world-conquest-screen',
    (province, isDefending) => {
        if (mainMenu) mainMenu.classList.add('hidden');
        game.audio.playUIClick();
        game.audio.startAmbientMusic();
        game.startWorldConquestBattle(worldCampaignUI.manager, province, isDefending);
    },
    () => {
        if (mainMenu) mainMenu.classList.remove('hidden');
        renderCampaignScenarios();
    }
);

const openWorldConquestBtn = document.getElementById('open-world-conquest-btn');
if (openWorldConquestBtn) {
    openWorldConquestBtn.addEventListener('click', () => {
        game.audio.playUIClick();
        if (mainMenu) mainMenu.classList.add('hidden');
        worldCampaignUI.show();
    });
}

const openSiegeBtn = document.getElementById('open-siege-btn');
if (openSiegeBtn) {
    openSiegeBtn.addEventListener('click', () => {
        game.audio.playUIClick();
        openMissionBriefing('siege_citadel');
    });
}

const openArchipelagoBtn = document.getElementById('open-archipelago-btn');
if (openArchipelagoBtn) {
    openArchipelagoBtn.addEventListener('click', () => {
        game.audio.playUIClick();
        openMissionBriefing('archipelago_sirens');
    });
}

const returnConquestBtn = document.getElementById('return-conquest-btn');
if (returnConquestBtn) {
    returnConquestBtn.addEventListener('click', () => {
        game.audio.playUIClick();
        const gameOverScreen = document.getElementById('game-over-screen');
        if (gameOverScreen) gameOverScreen.classList.add('hidden');
        game.isPlaying = false;
        worldCampaignUI.show();
    });
}

// Roguelike Boon Draft Button Listeners
const boonRerollBtn = document.getElementById('boon-reroll-btn');
if (boonRerollBtn) {
    boonRerollBtn.addEventListener('click', () => {
        game.boonManager.rerollDraft();
    });
}
const boonSkipBtn = document.getElementById('boon-skip-btn');
if (boonSkipBtn) {
    boonSkipBtn.addEventListener('click', () => {
        game.boonManager.skipDraft();
    });
}

function openMissionBriefing(scenarioId: string) {
    let scenario = Scenarios[scenarioId];
    if (!scenario) {
        const customMap = CustomMapStorage.getMap(scenarioId);
        if (customMap) {
            scenario = {
                id: customMap.id,
                name: customMap.name,
                subtitle: customMap.subtitle || 'Custom Scenario',
                description: customMap.description || 'User-crafted scenario',
                storyBriefing: customMap.storyBriefing || 'Enter the battlefield and achieve the scenario objectives.',
                campaign: 'Custom' as any,
                chapterNumber: 1,
                heroName: customMap.playerFaction === 'Humans' ? 'Paladin' : customMap.playerFaction === 'Orcs' ? 'Stormseer' : customMap.playerFaction === 'Undead' ? 'Grave Knight' : 'Priestess',
                heroType: 21,
                playerFaction: customMap.playerFaction,
                aiFaction: customMap.aiFaction,
                aiDifficulty: customMap.aiDifficulty,
                playerStart: customMap.playerStart,
                mapSize: { cols: customMap.cols, rows: customMap.rows },
                objectives: customMap.objectives || [{ type: 'DestroyEnemy', description: 'Destroy the enemy headquarters' }]
            };
        }
    }
    if (!scenario || !missionBriefingModal) return;
    selectedScenarioForBriefing = scenarioId;

    if (briefingChapterBadge) briefingChapterBadge.textContent = (scenario.campaign as any) === 'Custom' ? 'Custom Map' : `Chapter ${scenario.chapterNumber}`;
    if (briefingTitle) briefingTitle.textContent = scenario.name;
    if (briefingSubtitle) briefingSubtitle.textContent = scenario.subtitle;
    if (briefingDifficultyBadge) {
        briefingDifficultyBadge.textContent = scenario.aiDifficulty;
        const diffClass = scenario.aiDifficulty === 'Easy' ? 'diff-easy'
            : scenario.aiDifficulty === 'Medium' ? 'diff-medium'
            : (scenario.aiDifficulty === 'Hard' || scenario.aiDifficulty === 'Brutal') ? 'diff-hard'
            : 'diff-endless';
        briefingDifficultyBadge.className = `diff-badge ${diffClass}`;
    }
    if (briefingHeroLabel) briefingHeroLabel.textContent = `Commander: ${scenario.heroName}`;
    if (briefingStory) briefingStory.textContent = scenario.storyBriefing;

    if (briefingObjectivesList) {
        const rows = scenario.objectives.map((obj) => {
            const icon = obj.isOptional ? 'sparkles' : 'target';
            const label = (obj.isOptional ? '[Optional] ' : '[Primary] ') + (obj.description || (obj.type === 'DestroyEnemy' ? 'Destroy the Enemy Base' : obj.type === 'Survive' ? `Hold out for ${obj.targetTime! / 60} minutes` : obj.type === 'Gather' ? `Harvest ${obj.targetAmount} ${obj.targetResource}` : 'Escort the King to Safety'));
            return h('div', { className: `briefing-obj-item ${obj.isOptional ? 'optional' : ''}` },
                lucideIcon(icon, 'width:14px; height:14px; flex-shrink:0;'),
                ' ',
                h('span', null, label),
            );
        });
        briefingObjectivesList.replaceChildren(...rows);
    }

    if (briefingPlayerFaction) briefingPlayerFaction.textContent = scenario.playerFaction;
    if (briefingEnemyFaction) briefingEnemyFaction.textContent = scenario.aiFaction;
    if (briefingStartGold) briefingStartGold.textContent = (scenario.playerStart?.gold ?? 200).toString();
    if (briefingStartWood) briefingStartWood.textContent = (scenario.playerStart?.wood ?? 200).toString();
    syncAIPersonalityUI();

    missionBriefingModal.classList.remove('hidden');
    refreshIcons(missionBriefingModal);
}

function openObjectivesModal() {
    if (!objectivesModal || !game.currentScenario) return;
    const s = game.currentScenario;
    if (objmodalTitle) objmodalTitle.textContent = s.name;
    if (objmodalSubtitle) objmodalSubtitle.textContent = `${s.subtitle} (Chapter ${s.chapterNumber})`;

    if (objmodalList) {
        const rows = s.objectives.map((obj) => {
            const isCompleted = (obj as any).isCompleted;
            const icon = isCompleted ? 'sparkles' : 'target';
            const label = (obj.isOptional ? '[Optional] ' : '[Primary] ') + (obj.description || (obj.type === 'DestroyEnemy' ? 'Destroy the Enemy Base' : obj.type === 'Survive' ? `Hold out for ${obj.targetTime! / 60} minutes` : obj.type === 'Gather' ? `Harvest ${obj.targetAmount} ${obj.targetResource}` : 'Escort the King to Safety'));
            return h('div', { className: `obj-item ${isCompleted ? 'completed' : ''} ${obj.isOptional ? 'optional' : ''}` },
                lucideIcon(icon),
                ' ',
                h('span', null, label),
            );
        });
        objmodalList.replaceChildren(...rows);
    }

    objectivesModal.classList.remove('hidden');
    refreshIcons(objectivesModal);
}

const { openDoctrineModal } = createDoctrineModalController(game, () => updateUI());

function renderCampaignScenarios() {
    if (!scenariosContainer) return;
    scenariosContainer.replaceChildren();

    if (currentCampaignTab === 'Custom') {
        const customMaps = CustomMapStorage.getAllMaps();

        // 1. Create New Map Card
        const newCard = h('div', {
            className: 'scenario-card',
            style: 'border: 2px dashed #fbbf24; display: flex; flex-direction: column; align-items: center; justify-content: center; cursor: pointer; min-height: 160px;',
            onClick: () => {
                game.audio.playUIClick();
                if (mainMenu) mainMenu.classList.add('hidden');
                mapEditor.open();
            },
        },
            h('div', { style: 'font-size: 2.2rem; margin-bottom: 6px;' }, '🛠️'),
            h('h3', { style: 'color: #fbbf24; margin: 0 0 4px 0; font-size: 1.15rem;' }, '+ New Custom Map'),
            h('p', { style: 'color: #9ca3af; font-size: 0.8rem; text-align: center; margin: 0;' }, 'Open Map Editor & Craft Scenario'),
        );
        scenariosContainer.appendChild(newCard);

        // 2. Render all custom maps
        for (const map of customMaps) {
            const diffClass = map.aiDifficulty === 'Easy' ? 'diff-easy'
                : map.aiDifficulty === 'Medium' ? 'diff-medium'
                : (map.aiDifficulty === 'Hard' || map.aiDifficulty === 'Brutal') ? 'diff-hard'
                : 'diff-endless';

            const card = h('div', {
                className: 'scenario-card',
                onClick: () => {
                    game.audio.playUIClick();
                    openMissionBriefing(map.id);
                },
            },
                h('div', { className: 'scenario-card-header' },
                    h('span', { className: 'scenario-card-chapter' }, `${map.cols}x${map.rows}`),
                    h('span', { className: `diff-badge ${diffClass}` }, map.aiDifficulty),
                ),
                h('h3', { className: 'scenario-card-title' }, map.name),
                h('div', { className: 'scenario-card-subtitle' }, map.subtitle || 'Custom Map'),
                h('div', { className: 'scenario-card-desc' }, map.description || 'User-created scenario'),
                h('div', { className: 'scenario-card-footer', style: 'display:flex; justify-content:space-between; align-items:center;' },
                    h('span', { style: 'color:#94a3b8; font-size:0.75rem;' },
                        lucideIcon('shield', 'width:12px; height:12px; display:inline-block; vertical-align:middle;'),
                        ` ${map.playerFaction} vs ${map.aiFaction}`,
                    ),
                    h('button', {
                        className: 'secondary-btn btn-edit-map-card',
                        style: 'padding: 2px 8px; font-size: 0.75rem; background: #2563eb; color: #fff; border-color: #60a5fa;',
                        onClick: (e) => {
                            e.stopPropagation();
                            game.audio.playUIClick();
                            if (mainMenu) mainMenu.classList.add('hidden');
                            mapEditor.open(map);
                        },
                    }, '✏️ Edit'),
                ),
            );

            scenariosContainer.appendChild(card);
        }

        refreshIcons(scenariosContainer);
        return;
    }

    const completedScenarios: string[] = readStoredJson('rts_completed_scenarios', [], isStringArray);
    const starRecord: Record<string, number> = readStoredJson('rts_scenario_stars', {}, isNumberRecord);

    // Determine unlocked scenarios
    const unlocked = new Set<string>();
    for (const key of Object.keys(Scenarios)) {
        if (Scenarios[key].unlockedByDefault) unlocked.add(key);
    }
    for (const completed of completedScenarios) {
        if (Scenarios[completed]?.unlocks) {
            Scenarios[completed].unlocks!.forEach(id => unlocked.add(id));
        }
    }

    const totalScenarios = Object.keys(Scenarios).length;
    const completedCount = completedScenarios.length;
    if (campaignProgressSummary) {
        campaignProgressSummary.textContent = `Campaign Progress: ${completedCount} / ${totalScenarios} Completed`;
    }

    const filtered = Object.keys(Scenarios).filter(k => {
        if (k === 'archipelago_sirens') {
            return currentCampaignTab === 'HighSeas' || currentCampaignTab === 'Skirmish';
        }
        return Scenarios[k].campaign === currentCampaignTab;
    });

    for (const key of filtered) {
        const scenario = Scenarios[key];
        const isUnlocked = unlocked.has(key);
        const stars = starRecord[key] || 0;

        const diffClass = scenario.aiDifficulty === 'Easy' ? 'diff-easy'
            : scenario.aiDifficulty === 'Medium' ? 'diff-medium'
            : (scenario.aiDifficulty === 'Hard' || scenario.aiDifficulty === 'Brutal') ? 'diff-hard'
            : 'diff-endless';

        const statusNode = stars > 0
            ? h('div', { className: 'scenario-stars' }, '⭐'.repeat(stars))
            : isUnlocked
                ? h('span', { style: 'color:#9ca3af; font-size:0.75rem;' }, 'Not Played')
                : h('span', { style: 'color:#ef4444; font-size:0.75rem;' },
                    lucideIcon('lock', 'width:12px; height:12px; display:inline-block; vertical-align:middle;'),
                    ' Locked',
                );

        const card = h('div', {
            className: `scenario-card ${isUnlocked ? '' : 'locked'}`,
        },
            h('div', { className: 'scenario-card-header' },
                h('span', { className: 'scenario-card-chapter' }, `Chapter ${scenario.chapterNumber}`),
                h('span', { className: `diff-badge ${diffClass}` }, scenario.aiDifficulty),
            ),
            h('h3', { className: 'scenario-card-title' }, scenario.name),
            h('div', { className: 'scenario-card-subtitle' }, scenario.subtitle),
            h('div', { className: 'scenario-card-desc' }, scenario.description),
            h('div', { className: 'scenario-card-footer' },
                h('span', { style: 'color:#94a3b8; font-size:0.75rem;' },
                    lucideIcon('crown', 'width:12px; height:12px; display:inline-block; vertical-align:middle; margin-right:3px;'),
                    ` ${scenario.heroName}`,
                ),
                statusNode,
            ),
        );

        if (isUnlocked) {
            card.onclick = () => {
                game.audio.playUIClick();
                openMissionBriefing(key);
            };
            card.onmouseenter = () => game.audio.playUIHover();
        }

        scenariosContainer.appendChild(card);
    }

    refreshIcons(scenariosContainer);
}

// Attach Campaign Tab buttons
if (campaignTabsContainer) {
    const tabs = campaignTabsContainer.querySelectorAll<HTMLButtonElement>('.camp-tab');
    tabs.forEach(tab => {
        tab.addEventListener('click', () => {
            tabs.forEach(t => t.classList.remove('active'));
            tab.classList.add('active');
            currentCampaignTab = tab.getAttribute('data-campaign') as any;
            game.audio.playUIClick();
            renderCampaignScenarios();
        });
    });
}

renderCampaignScenarios();

// AI Personality selectors (main menu utility bar + mission briefing modal)
const aiPersonalitySelect = document.getElementById('ai-personality-select') as HTMLSelectElement | null;
const briefingAiPersonalitySelect = document.getElementById('briefing-ai-personality') as HTMLSelectElement | null;
const briefingAiPersonalityDesc = document.getElementById('briefing-ai-personality-desc') as HTMLElement | null;

function syncAIPersonalityUI() {
    const profile = getAIPersonalityProfile(game.aiPersonality);
    if (aiPersonalitySelect && aiPersonalitySelect.value !== profile.id) {
        aiPersonalitySelect.value = profile.id;
    }
    if (briefingAiPersonalitySelect && briefingAiPersonalitySelect.value !== profile.id) {
        briefingAiPersonalitySelect.value = profile.id;
    }
    if (briefingAiPersonalityDesc) {
        briefingAiPersonalityDesc.textContent = profile.shortDesc;
    }
}

function handleAIPersonalityChange(rawValue: string) {
    if (!isAIPersonalityId(rawValue)) return;
    game.audio.playUIClick();
    game.setAIPersonality(rawValue);
    syncAIPersonalityUI();
}

aiPersonalitySelect?.addEventListener('change', () => {
    handleAIPersonalityChange(aiPersonalitySelect.value);
});
briefingAiPersonalitySelect?.addEventListener('change', () => {
    handleAIPersonalityChange(briefingAiPersonalitySelect.value);
});
syncAIPersonalityUI();

const macroHUD = new MacroHUD(game);

if (briefingStartBtn) {
    briefingStartBtn.addEventListener('click', () => {
        if (!selectedScenarioForBriefing) return;
        game.audio.playUIClick();
        game.audio.startAmbientMusic();
        if (missionBriefingModal) missionBriefingModal.classList.add('hidden');
        if (mainMenu) mainMenu.classList.add('hidden');
        game.startGame(selectedScenarioForBriefing);
    });
}
if (briefingBackBtn) {
    briefingBackBtn.addEventListener('click', () => {
        game.audio.playUIClick();
        if (missionBriefingModal) missionBriefingModal.classList.add('hidden');
    });
}

if (objmodalCloseBtn) {
    objmodalCloseBtn.addEventListener('click', () => {
        game.audio.playUIClick();
        if (objectivesModal) objectivesModal.classList.add('hidden');
    });
}

const diplomacyModal = document.getElementById('diplomacy-modal') as HTMLElement | null;
const { openDiplomacyModal } = createDiplomacyModalController(game, () => updateUI());

// --- GRAND MERCHANT EXCHANGE & STOCK MARKET UI ---
const stockMarketModal = new StockMarketModal(game, () => updateUI());
// openExchangeModal delegated
// --- HERO RPG CHARACTER SHEET & TALENT TREE UI ---
// --- HERO RPG CHARACTER SHEET & TALENT TREE UI ---
const heroSheetModal = new HeroSheetModal(game, () => updateUI());
const openHeroSheetModal = (heroId?: number) => heroSheetModal.open(heroId);
// --- BATTLEFIELD CLIMATE ALMANAC & WEATHER FORECAST MODAL ---
const weatherForecastModal = new WeatherForecastModal(game);
const openWeatherForecastModal = () => weatherForecastModal.open();
// --- TACTICAL COMMANDER POWERS & TOP-BAR HUD ---
const commanderHUD = new CommanderHUD(game);
// --- AGE OF EMPIRES IV-STYLE DYNASTIC AGES & LANDMARKS UI ---
const dynasticAgeModal = new DynasticAgeModal(game);
const techTreeModal = new TechTreeModal(game, () => dynasticAgeModal.open());
const techTreeToggleBtn = document.getElementById('tech-tree-toggle-btn');
if (techTreeToggleBtn) {
    techTreeToggleBtn.addEventListener('click', () => {
        game.audio.playUIClick();
        techTreeModal.toggle();
    });
}
const skirmishLobbyModal = new SkirmishLobbyModal(
    game,
    (config) => {
        mainMenu?.classList.add('hidden');
        pauseMenu?.classList.add('hidden');
        document.getElementById('game-over-screen')?.classList.add('hidden');
        game.startGame(config);
        updateUI();
    },
    (slotId) => {
        if (game.loadSavedMatch(slotId)) {
            mainMenu?.classList.add('hidden');
            pauseMenu?.classList.add('hidden');
            document.getElementById('game-over-screen')?.classList.add('hidden');
            updateUI();
        }
    }
);
const openSkirmishLobbyBtn = document.getElementById('open-skirmish-lobby-btn');
if (openSkirmishLobbyBtn) {
    openSkirmishLobbyBtn.addEventListener('click', () => {
        game.audio.playUIClick();
        skirmishLobbyModal.open('skirmish');
    });
}
const pauseSaveLoadBtn = document.getElementById('pause-save-load-btn');
if (pauseSaveLoadBtn) {
    pauseSaveLoadBtn.addEventListener('click', () => {
        game.audio.playUIClick();
        pauseMenu.classList.add('hidden');
        skirmishLobbyModal.open('saves');
    });
}
const tacticalMinimapBar = new TacticalMinimapBar({
    onFilterChange: (mode) => {
        game.audio.playUIClick();
        game.renderManager.setMinimapFilter(mode);
    },
    onTogglePingMode: () => {
        game.renderManager.minimapPingArmed = !game.renderManager.minimapPingArmed;
        return game.renderManager.minimapPingArmed;
    },
    onQuickSave: () => {
        game.saveCurrentMatch(QUICKSAVE_SLOT_ID, 'Quicksave');
    },
});
game.renderManager.onMinimapPingDisarmed = () => {
    tacticalMinimapBar.setPingArmed(false);
};
// --- STRONGHOLD CASTLE LIFE & SCRIBE DASHBOARD ---
const castleLifeModal = new CastleLifeModal(game, () => updateUI());
// ==========================================
// 🎵 DYNAMIC PROCEDURAL MUSIC ENGINE UI
// ==========================================
const musicIntensityPill = document.getElementById('music-intensity-pill');
const musicPillIcon = document.getElementById('music-pill-icon');
const musicPillText = document.getElementById('music-pill-text');
const musicPillBars = document.getElementById('music-pill-bars');

function updateMusicPillUI() {
    if (!musicIntensityPill) return;
    const audio = game.audio;
    const isMuted = audio.isMusicMuted;
    const level = audio.currentIntensityLevel;

    if (isMuted) {
        if (musicPillIcon) musicPillIcon.textContent = '🔇';
        if (musicPillText) {
            musicPillText.textContent = 'Muted';
            musicPillText.style.color = '#94a3b8';
        }
        musicIntensityPill.style.borderColor = '#475569';
        if (musicPillBars) musicPillBars.style.display = 'none';
        return;
    }

    if (musicPillBars) {
        musicPillBars.style.display = 'flex';
        // Subtle animated visualizer bars
        const now = performance.now() * 0.008;
        const spans = musicPillBars.querySelectorAll('span');
        if (spans.length >= 3) {
            const h1 = 4 + Math.sin(now) * 3 + (level !== 'Calm' ? 3 : 0);
            const h2 = 6 + Math.cos(now * 1.3) * 4 + (level === 'War' || level === 'Crisis' ? 4 : 0);
            const h3 = 5 + Math.sin(now * 0.9) * 3 + (level === 'Crisis' ? 5 : 0);
            spans[0].style.height = `${Math.max(2, Math.min(12, h1))}px`;
            spans[1].style.height = `${Math.max(2, Math.min(12, h2))}px`;
            spans[2].style.height = `${Math.max(2, Math.min(12, h3))}px`;

            const barColor = level === 'Crisis' ? '#ef4444' : level === 'War' ? '#f97316' : level === 'Skirmish' ? '#facc15' : '#38bdf8';
            spans[0].style.backgroundColor = barColor;
            spans[1].style.backgroundColor = barColor;
            spans[2].style.backgroundColor = barColor;
        }
    }

    if (level === 'Crisis') {
        if (musicPillIcon) musicPillIcon.textContent = '🚨';
        if (musicPillText) {
            musicPillText.textContent = 'Crisis!';
            musicPillText.style.color = '#ef4444';
        }
        musicIntensityPill.style.borderColor = '#ef4444';
    } else if (level === 'War') {
        if (musicPillIcon) musicPillIcon.textContent = '🔥';
        if (musicPillText) {
            musicPillText.textContent = 'War Clash';
            musicPillText.style.color = '#f97316';
        }
        musicIntensityPill.style.borderColor = '#f97316';
    } else if (level === 'Skirmish') {
        if (musicPillIcon) musicPillIcon.textContent = '⚔️';
        if (musicPillText) {
            musicPillText.textContent = 'Skirmish';
            musicPillText.style.color = '#facc15';
        }
        musicIntensityPill.style.borderColor = '#facc15';
    } else {
        if (musicPillIcon) musicPillIcon.textContent = '🎵';
        if (musicPillText) {
            musicPillText.textContent = 'Calm';
            musicPillText.style.color = '#38bdf8';
        }
        musicIntensityPill.style.borderColor = '#38bdf8';
    }
}

if (musicIntensityPill) {
    musicIntensityPill.addEventListener('click', () => {
        game.audio.playUIClick();
        game.audio.toggleMusicMute();
        updateMusicPillUI();
    });
}

// --- TOTAL WAR-STYLE TACTICAL FORMATIONS & OFFICER MORALE UI ---
const tacticalMoraleHUD = new TacticalMoraleHUD(game);
// --- CUSTOM ARCADE TOWER DEFENSE UI ---
import { TD_WAVES } from './td/TowerDefenseManager';

const tdArcadeTopbar = document.getElementById('td-arcade-topbar');
const tdWaveNum = document.getElementById('td-wave-num');
const tdLivesNum = document.getElementById('td-lives-num');
const tdTimerNum = document.getElementById('td-timer-num');
const tdNextType = document.getElementById('td-next-type');
const tdSendEarlyBtn = document.getElementById('td-send-early-btn');

if (tdSendEarlyBtn) {
    tdSendEarlyBtn.addEventListener('click', () => {
        game.tdManager.sendNextWaveEarly();
    });
}

function updateTDTopBar() {
    if (!tdArcadeTopbar) return;

    if (TowerDefenseState.isTDMode) {
        tdArcadeTopbar.classList.remove('hidden');
        if (tdWaveNum) tdWaveNum.textContent = `${TowerDefenseState.currentWave}/${TowerDefenseState.maxWaves}`;
        if (tdLivesNum) tdLivesNum.textContent = `${TowerDefenseState.lives}/${TowerDefenseState.maxLives}`;
        if (tdTimerNum) tdTimerNum.textContent = `${Math.ceil(TowerDefenseState.waveTimer)}s`;
        
        if (tdNextType) {
            const nextIdx = TowerDefenseState.currentWave;
            if (nextIdx < TD_WAVES.length) {
                const nw = TD_WAVES[nextIdx];
                tdNextType.textContent = nw.name;
            } else {
                tdNextType.textContent = 'Final Victory!';
            }
        }
    } else {
        tdArcadeTopbar.classList.add('hidden');
    }
}

// --- COMMAND & CONQUER-STYLE SUPERWEAPON HUD UI ---
import { SUPERWEAPON_DATABASE } from './superweapons/SuperweaponManager';

const superweaponTopbarWidget = document.getElementById('superweapon-topbar-widget');
const superweaponHudTitle = document.getElementById('superweapon-hud-title');
const superweaponHudTimer = document.getElementById('superweapon-hud-timer');
const superweaponLaunchBtn = document.getElementById('superweapon-launch-btn') as HTMLButtonElement | null;

if (superweaponLaunchBtn) {
    superweaponLaunchBtn.addEventListener('click', () => {
        game.superweaponManager.startTargeting(game.localPlayerIndex);
    });
}

function updateSuperweaponTopBar() {
    if (!superweaponTopbarWidget) return;

    const sid = SuperweaponState.structureEntityId[game.localPlayerIndex];
    if (sid !== -1) {
        superweaponTopbarWidget.classList.remove('hidden');
        const sType = SuperweaponState.superweaponType[game.localPlayerIndex];
        const def = SUPERWEAPON_DATABASE[sType];

        if (superweaponHudTitle && def) {
            superweaponHudTitle.textContent = `☢️ ${def.name.toUpperCase()}`;
        }

        if (SuperweaponState.isReady[game.localPlayerIndex] === 1) {
            if (superweaponHudTimer) superweaponHudTimer.textContent = 'READY TO LAUNCH!';
            if (superweaponLaunchBtn) {
                superweaponLaunchBtn.disabled = false;
                superweaponLaunchBtn.style.background = '#dc2626';
                superweaponLaunchBtn.style.borderColor = '#f87171';
                superweaponLaunchBtn.style.cursor = 'pointer';
            }
        } else {
            const timer = SuperweaponState.chargeTimer[game.localPlayerIndex];
            const mins = Math.floor(timer / 60);
            const secs = Math.floor(timer % 60);
            if (superweaponHudTimer) superweaponHudTimer.textContent = `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
            if (superweaponLaunchBtn) {
                superweaponLaunchBtn.disabled = true;
                superweaponLaunchBtn.style.background = '#450a0a';
                superweaponLaunchBtn.style.borderColor = '#7f1d1d';
                superweaponLaunchBtn.style.cursor = 'not-allowed';
            }
        }
    } else {
        superweaponTopbarWidget.classList.add('hidden');
    }
}

// --- Match end, restart and quit (no page reloads) ---

function hideMatchOverlays() {
    document.getElementById('game-over-screen')?.classList.add('hidden');
    document.getElementById('pause-menu')?.classList.add('hidden');
    updatePauseDisplay();
}

const tournamentController = new TournamentController(game, {
    mainMenuEl: mainMenu,
    hideMatchOverlays,
});

/** Shows the result screen and saves progress; Game only reports the result. */
function showMatchResult(result: MatchEndResult) {
    const tournamentOutcome = tournamentController.handleMatchEnded(result);
    const conquestBtn = document.getElementById('return-conquest-btn');
    if (conquestBtn) conquestBtn.style.display = result.isWorldConquestBattle ? 'block' : 'none';
    const menuBtn = document.getElementById('return-menu-btn');
    if (menuBtn) menuBtn.style.display = result.isWorldConquestBattle ? 'none' : 'block';

    const title = document.getElementById('game-over-title');
    const subtitle = document.getElementById('game-over-subtitle');
    if (tournamentOutcome.wasTournamentMatch) {
        if (title) {
            title.innerText = tournamentOutcome.headline || 'MATCH COMPLETE';
            title.style.color = '#c4b5fd';
        }
        if (subtitle) {
            const detailEl = document.createElement('div');
            detailEl.style.cssText = 'font-weight: bold; color: #e9d5ff;';
            detailEl.textContent = tournamentOutcome.detail || '';
            const statsEl = document.createElement('div');
            statsEl.style.cssText = 'font-size: 0.9rem; color: #cbd5e1; margin-top: 4px;';
            statsEl.textContent = `Duration: ${formatMatchTime(result.gameTime)} · Blue Kills: ${game.killsBlue} · Red Kills: ${game.killsRed}`;
            subtitle.replaceChildren(detailEl, statsEl);
        }
    } else if (result.outcome === 'Defeat') {
        if (title) { title.innerText = 'DEFEAT'; title.style.color = '#ef4444'; }
        if (subtitle) {
            const reasonEl = document.createElement('div');
            reasonEl.style.cssText = 'font-weight: bold; color: #fca5a5;';
            reasonEl.textContent = result.endReason || 'Your forces were overwhelmed.';
            const detailEl = document.createElement('div');
            detailEl.style.cssText = 'font-size: 0.86rem; color: #cbd5e1; margin-top: 4px;';
            detailEl.textContent = result.scenarioSubtitle || '';
            subtitle.replaceChildren(reasonEl, ...(result.scenarioSubtitle ? [detailEl] : []));
        }
    } else {
        if (title) { title.innerText = 'VICTORY'; title.style.color = '#3b82f6'; }
        if (subtitle) {
            const starsEl = document.createElement('div');
            starsEl.style.cssText = 'font-size: 1.5rem; color: #fbbf24; margin-bottom: 6px;';
            starsEl.textContent = '⭐'.repeat(result.stars);
            const nameEl = document.createElement('div');
            nameEl.style.cssText = 'font-weight: bold; color: #93c5fd;';
            nameEl.textContent = result.endReason || result.scenarioSubtitle || 'Objective Completed';
            const statsEl = document.createElement('div');
            statsEl.style.cssText = 'font-size: 0.9rem; color: #d1d5db; margin-top: 4px;';
            statsEl.textContent = `Time: ${Math.floor(result.gameTime / 60)}m ${Math.floor(result.gameTime % 60)}s | Kills: ${result.kills} | Losses: ${result.losses}`;
            subtitle.replaceChildren(starsEl, nameEl, statsEl);
        }
        if (result.scenarioId) recordScenarioVictory(result.scenarioId, result.stars);
    }
    const scoreboardSlot = document.getElementById('post-match-scoreboard');
    if (scoreboardSlot) {
        if (result.analytics) {
            const finishedReplay = game.lastFinishedReplay;
            renderPostMatchScoreboard(scoreboardSlot, result.analytics, game.localPlayerIndex, {
                replay: finishedReplay,
                onJumpToReplay: finishedReplay
                    ? (timestampMs, x, y) => {
                        game.audio.playUIClick();
                        hideMatchOverlays();
                        game.replayViewer.startPlaybackAt(finishedReplay, timestampMs, x, y);
                    }
                    : undefined,
            });
        } else {
            scoreboardSlot.replaceChildren();
        }
    }
    const watchReplayBtn = document.getElementById('watch-replay-btn');
    const downloadReplayBtn = document.getElementById('download-replay-btn');
    const restartGameBtn = document.getElementById('restart-game-btn');
    const hasReplay = Boolean(result.replayId || game.lastFinishedReplay);
    if (watchReplayBtn) watchReplayBtn.style.display = hasReplay ? 'inline-flex' : 'none';
    if (downloadReplayBtn) downloadReplayBtn.style.display = hasReplay ? 'inline-flex' : 'none';
    if (restartGameBtn) {
        const isSkirmish = !game.currentScenario || game.currentScenario.campaign === 'Skirmish';
        restartGameBtn.textContent = isSkirmish ? 'Rematch' : 'Restart Mission';
    }

    document.getElementById('game-over-screen')?.classList.remove('hidden');

    try {
        saveEntry({
            mode: result.scenarioId || 'Sandbox',
            outcome: result.outcome,
            waves: result.wave,
            kills: result.kills,
            unitsLost: result.losses,
            goldEarned: result.gold,
            timeSurvived: Math.floor(result.gameTime),
            timestamp: Date.now()
        });
    } catch (err) {
        console.warn('Failed to record leaderboard entry:', err);
    }
}
game.onMatchEnded = showMatchResult;

/** Back to the main menu in-app; the next startGame resets the world. */
function quitToMainMenu() {
    tournamentController.handleQuitToMenu();
    game.quitToMenu();
    hideMatchOverlays();
    if (mainMenu) mainMenu.classList.remove('hidden');
    renderCampaignScenarios(); // refresh completed marks and stars
}

/**
 * Restarts the current scenario in-app. A multiplayer restart is not
 * coordinated between peers, so there it falls back to the menu.
 */
function restartCurrentScenario() {
    const curScenario = game.currentScenario;
    const curId = curScenario?.id;
    if (!curId || game.isMultiplayer || game.lockstepController.isMultiplayerActive) {
        quitToMainMenu();
        return;
    }
    const isBuiltIn = Boolean(Scenarios[curId]);
    const customClone = isBuiltIn ? null : structuredClone(curScenario);
    game.quitToMenu();
    hideMatchOverlays();
    if (customClone) {
        game.startGame(customClone);
    } else {
        game.startGame(curId);
    }
}

const restartBtn = document.getElementById('restart-game-btn');
if (restartBtn) restartBtn.addEventListener('click', () => {
    game.audio.playUIClick();
    restartCurrentScenario();
});

if (nextChapterBtn) {
    nextChapterBtn.addEventListener('click', () => {
        game.audio.playUIClick();
        const nextId = game.currentScenario?.unlocks?.[0];
        if (nextId && Scenarios[nextId]) {
            hideMatchOverlays();
            game.startGame(nextId);
        } else {
            quitToMainMenu();
        }
    });
}

if (returnMenuBtn) {
    returnMenuBtn.addEventListener('click', () => {
        game.audio.playUIClick();
        quitToMainMenu();
    });
}

const watchReplayBtn = document.getElementById('watch-replay-btn');
if (watchReplayBtn) {
    watchReplayBtn.addEventListener('click', () => {
        game.audio.playUIClick();
        const rep = game.lastFinishedReplay;
        if (rep) {
            hideMatchOverlays();
            game.replayViewer.startPlayback(rep);
        }
    });
}

const downloadReplayBtn = document.getElementById('download-replay-btn');
if (downloadReplayBtn) {
    downloadReplayBtn.addEventListener('click', () => {
        game.audio.playUIClick();
        const rep = game.lastFinishedReplay;
        if (rep) {
            ReplayManager.downloadReplayFile(rep);
            downloadReplayBtn.textContent = 'Replay Downloaded';
            setTimeout(() => { downloadReplayBtn.textContent = 'Download Replay'; }, 2000);
        }
    });
}

const pauseMenu = document.getElementById('pause-menu') as HTMLDivElement;
const resumeBtn = document.getElementById('resume-btn');
const pauseDownloadReplayBtn = document.getElementById('pause-download-replay-btn');
const restartLevelBtn = document.getElementById('restart-level-btn');
const quitMenuBtn = document.getElementById('quit-menu-btn');
if (resumeBtn) {
    resumeBtn.addEventListener('click', () => {
        game.audio.playUIClick();
        game.setPaused(false);
        pauseMenu.classList.add('hidden');
    });
    resumeBtn.addEventListener('mouseenter', () => game.audio.playUIHover());
}
if (pauseDownloadReplayBtn) {
    pauseDownloadReplayBtn.addEventListener('click', () => {
        game.audio.playUIClick();
        const snap = game.replayManager.createLiveSnapshot(game.gameTime);
        if (snap) {
            ReplayManager.downloadReplayFile(snap);
            pauseDownloadReplayBtn.textContent = 'Replay Downloaded';
            setTimeout(() => { pauseDownloadReplayBtn.textContent = 'Download Battle Replay'; }, 2000);
        }
    });
    pauseDownloadReplayBtn.addEventListener('mouseenter', () => game.audio.playUIHover());
}
if (restartLevelBtn) {
    restartLevelBtn.addEventListener('click', () => {
        game.audio.playUIClick();
        restartCurrentScenario();
    });
    restartLevelBtn.addEventListener('mouseenter', () => game.audio.playUIHover());
}
if (quitMenuBtn) {
    quitMenuBtn.addEventListener('click', () => {
        game.audio.playUIClick();
        quitToMainMenu();
    });
    quitMenuBtn.addEventListener('mouseenter', () => game.audio.playUIHover());
}

const menuBtn = document.getElementById('menu-btn');

function togglePauseMenu() {
    if (game.isPlaying && !game.isGameOver) {
        game.audio.playUIClick();
        game.setPaused(!game.isPaused);
        if (game.isPaused) {
            pauseMenu.classList.remove('hidden');
        } else {
            pauseMenu.classList.add('hidden');
        }
        updatePauseDisplay();
    }
}

if (menuBtn) menuBtn.addEventListener('click', togglePauseMenu);
if (spectatorMenuBtn) spectatorMenuBtn.addEventListener('click', togglePauseMenu);

// --- Speed Controls ---
const pausePlayBtn = document.getElementById('pause-btn');
const speedBtn = document.getElementById('speed-btn');
const speedLevels = [1, 2, 4];
const speedLabels = ['▶ 1x', '▶▶ 2x', '▶▶▶ 4x'];
let currentSpeedIdx = 0;

function updateSpeedDisplay() {
    if (speedBtn) speedBtn.textContent = speedLabels[currentSpeedIdx];
    if (spectatorSpeedBtn) spectatorSpeedBtn.textContent = speedLabels[currentSpeedIdx];
}

function updatePauseDisplay() {
    const title = game.isPaused ? 'Play (Space)' : 'Pause (Space)';
    const iconName = game.isPaused ? 'play' : 'pause';
    if (pausePlayBtn) {
        pausePlayBtn.title = title;
        pausePlayBtn.replaceChildren(lucideIcon(iconName));
        refreshIcons(pausePlayBtn);
    }
    if (spectatorPauseBtn) {
        spectatorPauseBtn.title = title;
        spectatorPauseBtn.replaceChildren(lucideIcon(iconName));
        refreshIcons(spectatorPauseBtn);
    }
}

function togglePause() {
    game.audio.playUIClick();
    game.setPaused(!game.isPaused);
    updatePauseDisplay();
}

function cycleSpeed() {
    game.audio.playUIClick();
    currentSpeedIdx = (currentSpeedIdx + 1) % speedLevels.length;
    game.gameSpeed = speedLevels[currentSpeedIdx];
    updateSpeedDisplay();
}

if (pausePlayBtn) pausePlayBtn.addEventListener('click', togglePause);
if (spectatorPauseBtn) spectatorPauseBtn.addEventListener('click', togglePause);

if (speedBtn) speedBtn.addEventListener('click', cycleSpeed);
if (spectatorSpeedBtn) spectatorSpeedBtn.addEventListener('click', cycleSpeed);

// --- Combat Alert Banner Interaction ---
if (combatAlertBanner) {
    combatAlertBanner.addEventListener('click', () => {
        if (game.activeAlertLocation) {
            game.audio.playUIClick();
            game.camera.x = -game.activeAlertLocation.x * game.camera.scale + window.innerWidth / 2;
            game.camera.y = -game.activeAlertLocation.y * game.camera.scale + window.innerHeight / 2;
            game.mapNeedsRedraw = true;
        }
    });
}

// --- Faction Tech Doctrine Modal Listeners ---
const doctrineBadge = document.getElementById('doctrine-badge');
if (doctrineBadge) {
    doctrineBadge.addEventListener('click', () => {
        game.audio.playUIClick();
        openDoctrineModal();
    });
}

const closeDoctrineModalBtn = document.getElementById('close-doctrine-modal-btn');
if (closeDoctrineModalBtn) {
    closeDoctrineModalBtn.addEventListener('click', () => {
        game.audio.playUIClick();
        const modal = document.getElementById('doctrine-modal');
        if (modal) modal.classList.add('hidden');
    });
}

// --- Control Group & Idle Quick-Cycle HUD Interaction ---
document.querySelectorAll('.cg-badge').forEach(badge => {
    badge.addEventListener('click', (ev) => {
        const g = parseInt(badge.getAttribute('data-group')!, 10);
        game.audio.playUIClick();
        game.inputManager.selectControlGroup(g, (ev as MouseEvent).shiftKey);
        updateUI();
    });
    badge.addEventListener('dblclick', () => {
        const g = parseInt(badge.getAttribute('data-group')!, 10);
        if (game.inputManager.centerOnControlGroup(g)) {
            game.audio.playUIClick();
        }
    });
    badge.addEventListener('contextmenu', (ev) => {
        ev.preventDefault();
        const g = parseInt(badge.getAttribute('data-group')!, 10);
        game.inputManager.assignControlGroup(g);
        game.audio.playUIClick();
        updateUI();
    });
});

const idleWorkerBtn = document.getElementById('idle-worker-btn') as HTMLButtonElement | null;
const idleWorkerCountEl = document.getElementById('idle-worker-count');
const idleArmyBtn = document.getElementById('idle-army-btn') as HTMLButtonElement | null;
const idleArmyCountEl = document.getElementById('idle-army-count');

if (idleWorkerBtn) {
    idleWorkerBtn.addEventListener('click', (ev) => {
        const id = game.inputManager.cycleIdleWorker(ev.shiftKey);
        if (id !== -1) {
            game.audio.playUIClick();
            updateUI();
        }
    });
}
if (idleArmyBtn) {
    idleArmyBtn.addEventListener('click', (ev) => {
        const count = game.inputManager.selectIdleArmy(ev.shiftKey);
        if (count > 0) {
            game.audio.playUIClick();
            updateUI();
        }
    });
}

// --- Settings (delegated to SettingsModalController) ---
const settingsModal = document.getElementById('settings-modal') as HTMLDivElement | null;
const settingsController = createSettingsModalController(game, fpsCounter, () => updateUI());
const layerToggleText = document.getElementById('layer-toggle-text');

// Keyboard routing is consolidated via game.hotkeyRouter below (modal -> command-card -> gameplay -> global).

interface CommandDef {
    label: string;
    icon: string;
    onClick: () => void;
    onRightClick?: () => void;
    isAutoCast?: boolean;
    autoCastActive?: boolean;
    isActive?: boolean;
    hotkey?: string;
    disabled?: boolean;
    tooltip?: { title: string, desc: string, cost?: { gold?: number, wood?: number, stone?: number, food?: number } };
}

let lastCommandState = '';

function updateCommandCard(commands: (CommandDef | null)[]) {
    const stateStr = computeCommandCardSignature(commands);
    if (stateStr === lastCommandState) return;
    lastCommandState = stateStr;

    commandCard.replaceChildren();
    const tooltip = document.getElementById('tooltip') as HTMLDivElement;
    const tooltipTitle = document.getElementById('tooltip-title') as HTMLHeadingElement;
    const tooltipDesc = document.getElementById('tooltip-desc') as HTMLParagraphElement;
    const tooltipCost = document.getElementById('tooltip-cost') as HTMLDivElement;

    const totalSlots = Math.max(9, commands.length);
    for (let i = 0; i < totalSlots; i++) {
        const cmd = commands[i];
        if (!cmd && i >= 9) continue;
        const slot = document.createElement('div');
        slot.className = 'cmd-slot';
        if (cmd) {
            const slotIdx = i;
            const btn = h('button', {
                className: 'cmd-btn' + (cmd.isActive ? ' active' : '') + (cmd.disabled ? ' disabled' : '') + (cmd.autoCastActive ? ' autocast-active' : ''),
                disabled: Boolean(cmd.disabled),
                attrs: { 'aria-label': cmd.hotkey ? `${cmd.label} (${cmd.hotkey})` : cmd.label },
            },
                h('div', { className: 'hotkey-badge' }, cmd.hotkey || ''),
                cmd.isAutoCast ? h('div', { className: 'autocast-badge' }, cmd.autoCastActive ? 'AUTO' : 'OFF') : null,
                lucideIcon(cmd.icon),
                h('span', null, cmd.label),
            );
            // Look up the live slot at click/hover time so reusing DOM across identical
            // signatures (e.g. switching between two Barracks) never fires a stale closure.
            if (!cmd.disabled) {
                btn.onclick = (ev: MouseEvent) => {
                    const liveCmd = currentCommandSlots[slotIdx];
                    if (!liveCmd || liveCmd.disabled) return;
                    const prevMode = game.interactionMode;
                    game.pendingBatchCount = ev.shiftKey ? 5 : 1;
                    try {
                        liveCmd.onClick();
                    } finally {
                        game.pendingBatchCount = 1;
                    }
                    const isBuildClick =
                        game.interactionMode !== prevMode &&
                        (game.interactionMode.startsWith('Build') || game.interactionMode === 'DigMoat');
                    if (isBuildClick) {
                        game.audio.playConstructionClick('build_click_select');
                    } else {
                        game.audio.playUIClick();
                    }
                };
                if (cmd.onRightClick) {
                    btn.oncontextmenu = (e) => {
                        e.preventDefault();
                        const liveCmd = currentCommandSlots[slotIdx];
                        if (!liveCmd || liveCmd.disabled || !liveCmd.onRightClick) return;
                        liveCmd.onRightClick();
                    };
                }
            }
            if (cmd.tooltip) {
                const showTooltip = () => {
                    const liveCmd = currentCommandSlots[slotIdx] ?? cmd;
                    const tip = liveCmd.tooltip ?? cmd.tooltip!;
                    game.audio.playUIHover();
                    tooltip.classList.add('visible');
                    tooltipTitle.innerText = tip.title;
                    let desc = tip.desc;
                    if (liveCmd.isAutoCast) {
                        desc += `\n[Right-Click: Toggle Auto-Cast (${liveCmd.autoCastActive ? 'ACTIVE' : 'INACTIVE'})]`;
                    }
                    tooltipDesc.innerText = desc;
                    const costNodes: HTMLElement[] = [];
                    if (tip.cost) {
                        const c = tip.cost;
                        if (c.gold) costNodes.push(h('div', { className: 'cost-item cost-gold' }, lucideIcon('coins'), String(c.gold)));
                        if (c.wood) costNodes.push(h('div', { className: 'cost-item cost-wood' }, lucideIcon('trees'), String(c.wood)));
                        if (c.stone) costNodes.push(h('div', { className: 'cost-item cost-stone' }, lucideIcon('mountain'), String(c.stone)));
                        if (c.food) costNodes.push(h('div', { className: 'cost-item cost-food', style: 'color:#f97316;' }, lucideIcon('wheat'), String(c.food)));
                    }
                    tooltipCost.replaceChildren(...costNodes);
                    refreshIcons(tooltipCost);
                };
                const hideTooltip = () => {
                    tooltip.classList.remove('visible');
                };
                btn.onmouseenter = showTooltip;
                btn.onmouseleave = hideTooltip;
                btn.onfocus = showTooltip;
                btn.onblur = hideTooltip;
            } else {
                btn.onmouseenter = () => game.audio.playUIHover();
            }
            slot.appendChild(btn);
        }
        commandCard.appendChild(slot);
    }
    refreshIcons(commandCard);
}

// Recipe Book Modal (delegated to RecipeBookController)
const recipeBookModal = document.getElementById('recipe-book-modal') as HTMLElement | null;
const { openRecipeBookModal } = createRecipeBookController(game);

const commandBuilder = new CommandBuilder({ openHeroSheetModal, openExchangeModal: () => stockMarketModal.open(), openDoctrineModal, openRecipeBookModal, updateUI: () => updateUI() });

/**
 * Single UI render pass. Safe to call any number of times: it never schedules
 * frames itself — only uiLoop() does, so ad-hoc refreshes (Tab, clicks,
 * command callbacks) can no longer stack extra requestAnimationFrame loops.
 */
function updateUI() {
    if (!game.isPlaying || game.isGameOver) {
        gameUi.classList.add('hidden');
        spectatorController.setVisible(false);
        return;
    }
    gameUi.classList.remove('hidden');

    const cycleLength = 120;
    const timeInCycle = game.gameTime % cycleLength;
    const isNight = timeInCycle > 60;
    const progress = isNight ? ((timeInCycle - 60) / 60) * 100 : (timeInCycle / 60) * 100;

    if (game.isAIVsAI) {
        playerTopBar.classList.add('hidden');
        playerBottomContent.classList.add('hidden');
        controlGroupsBar.classList.add('hidden');
        spectatorController.setVisible(true);
        spectatorController.update(isNight, progress);
        return;
    } else {
        playerTopBar.classList.remove('hidden');
        playerBottomContent.classList.remove('hidden');
        controlGroupsBar.classList.remove('hidden');
        spectatorController.setVisible(false);
    }

    // Top Bar (Player Mode) — always reflect the local seat (host=0, guest=1)
    const me = game.localPlayerIndex;
    resourceTickerHUD.tick(performance.now(), getLocalResourceSnapshot(), game.drainResourceDeltas());
    const popNow = game.getPopulation(me);
    const popCap = game.getMaxPopulation(me);
    const upkeepStatus = game.getUpkeepStatus(me);
    populationCount.textContent = upkeepStatus.isSupplyBlocked
        ? `${popNow}/${popCap} MAX`
        : `${popNow}/${popCap}`;
    populationCount.style.color = upkeepStatus.isSupplyBlocked
        ? '#ef4444'
        : (upkeepStatus.isNearSupplyCap ? '#f59e0b' : upkeepStatus.color);
    const popParent = populationCount.parentElement;
    if (popParent) {
        popParent.title = upkeepStatus.isSupplyBlocked
            ? `Supply Blocked (${popNow}/${popCap}) — Build Farms, Houses, or Upgrade Town Hall • ${upkeepStatus.label}`
            : `Population ${popNow}/${popCap} • ${upkeepStatus.label}`;
    }
    commanderHUD.update();
    dynasticAgeModal.update();
    if (techTreeModal.isOpen()) techTreeModal.render();
    tacticalMinimapBar.setVisible(game.isPlaying && !game.isGameOver && Boolean(mainMenu?.classList.contains('hidden')));
    tacticalMoraleHUD.update();
    updateTDTopBar();
    updateSuperweaponTopBar();
    castleLifeModal.update();
    updateMusicPillUI();

    if (cachedDocBadge && cachedDocText) {
        if (game.playerDoctrine) {
            cachedDocBadge.style.display = 'flex';
            const shortNames: Record<string, string> = {
                'ScarletCrusade': '🔥 Dawnfire Crusade',
                'KirinTor': '⚡ Aetherium Order',
                'IronHorde': '⚙️ Ironclad Foundry',
                'Shadowmoon': '🌑 Eclipse Pact',
                'CultOfTheDamned': '☣️ Plaguebinders',
                'DreadlordCovenant': '🦇 Dreadwraiths',
                'DruidicConclave': '🌿 Druids',
                'ShadowWardens': '🗡️ Wardens'
            };
            cachedDocText.textContent = shortNames[game.playerDoctrine] || game.playerDoctrine;
        } else {
            cachedDocBadge.style.display = 'none';
        }
    }
    
    const scenario = game.currentScenario;
    const skirmishHud = game.getSkirmishHudObjective();
    if (skirmishHud) {
        objectiveDisplay.textContent = skirmishHud;
    } else if (scenario?.id === 'siege_citadel') {
        const objs = scenario.objectives;
        const currentObj = objs.find(o => !(o as any).isCompleted) || objs[objs.length - 1];
        if (currentObj) {
            objectiveDisplay.textContent = currentObj.description || 'Objective: Slay High Rimecaller';
        }
    } else {
        const obj = scenario?.objectives[0];
        if (obj) {
            if (obj.type === 'DestroyEnemy') objectiveDisplay.textContent = 'Objective: Destroy Enemy Base';
            else if (obj.type === 'Survive') objectiveDisplay.textContent = `Survive: ${formatMatchTime(Math.max(0, (obj.targetTime || 0) - game.gameTime))}`;
            else if (obj.type === 'Gather') {
                const resAmount = obj.targetResource === 'wood'
                    ? game.woodOf(me)
                    : obj.targetResource === 'stone'
                        ? game.stoneOf(me)
                        : obj.targetResource === 'food'
                            ? game.foodOf(me)
                            : game.goldOf(me);
                objectiveDisplay.textContent = `Gather: ${Math.floor(resAmount)} / ${obj.targetAmount} ${obj.targetResource}`;
            }
            else if (obj.type === 'Escort') objectiveDisplay.textContent = 'Objective: Protect the King';
            else if (obj.type === 'SlayBoss') objectiveDisplay.textContent = 'Objective: Slay the Boss';
        }
    }

    // Fallen Hero Top Bar Alert
    const playerFallen = game.heroManager.getFallenHeroes(me);
    if (fallenHeroAlert && fallenHeroText) {
        if (playerFallen.length > 0) {
            fallenHeroAlert.classList.remove('hidden');
            const f = playerFallen[0];
            fallenHeroText.textContent = f.isReviving 
                ? `Reviving ${f.heroName.split(' ')[0]} (${Math.round(f.reviveProgress * 100)}%)` 
                : `${f.heroName.split(' ')[0]} Fallen (Altar)`;
        } else {
            fallenHeroAlert.classList.add('hidden');
        }
    }
    
    // Celestial Chronometer & Day/Night Progression
    const isDay = GlobalCelestialState.isDay;
    const dayCount = GlobalCelestialState.dayCount;
    const curEvent = GlobalCelestialState.currentEvent;
    const tInPhase = isDay ? GlobalCelestialState.timeOfDay : (GlobalCelestialState.timeOfDay - 120);
    const phasePct = Math.min(100, Math.max(0, (tInPhase / 120) * 100));

    if (dayNightText && dayNightProgress && dayIcon && nightIcon) {
        if (curEvent === 'BloodMoon') {
            dayNightText.textContent = `🩸 Blood Moon (${Math.ceil(GlobalCelestialState.eventTimer)}s)`;
            dayNightText.style.color = '#ef4444';
            dayIcon.style.display = 'none';
            nightIcon.style.display = 'none';
            if (eclipseIcon) eclipseIcon.style.display = 'inline-block';
            dayNightProgress.style.background = '#dc2626';
        } else if (curEvent === 'SolarEclipse') {
            dayNightText.textContent = `🌑 Eclipse (${Math.ceil(GlobalCelestialState.eventTimer)}s)`;
            dayNightText.style.color = '#94a3b8';
            dayIcon.style.display = 'none';
            nightIcon.style.display = 'none';
            if (eclipseIcon) eclipseIcon.style.display = 'inline-block';
            dayNightProgress.style.background = '#334155';
        } else if (curEvent === 'LunarConjunction') {
            dayNightText.textContent = `✨ Conjunction (${Math.ceil(GlobalCelestialState.eventTimer)}s)`;
            dayNightText.style.color = '#38bdf8';
            dayIcon.style.display = 'none';
            nightIcon.style.display = 'none';
            if (eclipseIcon) eclipseIcon.style.display = 'inline-block';
            dayNightProgress.style.background = '#0284c7';
        } else if (!isDay) {
            dayNightText.textContent = `Night ${dayCount}`;
            dayNightText.style.color = '#c084fc';
            dayIcon.style.display = 'none';
            nightIcon.style.display = 'inline-block';
            if (eclipseIcon) eclipseIcon.style.display = 'none';
            dayNightProgress.style.background = '#8b5cf6';
        } else {
            dayNightText.textContent = `Day ${dayCount}`;
            dayNightText.style.color = '#f8fafc';
            dayIcon.style.display = 'inline-block';
            nightIcon.style.display = 'none';
            if (eclipseIcon) eclipseIcon.style.display = 'none';
            dayNightProgress.style.background = '#f59e0b';
        }
        dayNightProgress.style.width = `${phasePct}%`;
    }

    // Dynamic 4-Season HUD Pill
    if (seasonIndicator && seasonName && seasonTimer && seasonIcon) {
        const curSeason = GlobalCelestialState.currentSeason;
        const sSecs = Math.max(0, Math.ceil(GlobalCelestialState.seasonTimer));
        const sIcons: Record<string, string> = { Spring: '🌸', Summer: '☀️', Autumn: '🍂', Winter: '❄️' };
        const sColors: Record<string, string> = { Spring: '#4ade80', Summer: '#f59e0b', Autumn: '#d97706', Winter: '#93c5fd' };
        const sDescs: Record<string, string> = {
            Spring: '🌸 Spring Thaw: Water liquid, flora rapid growth, +20% lumber harvesting speed.',
            Summer: '☀️ Summer Heatwave: +10% unit move speed, flammable foliage burns 2x faster.',
            Autumn: '🍂 Autumn Harvest: +35% gathering speed, moving through brush rustles dry leaves.',
            Winter: '❄️ Winter Frost: Rivers frozen into solid ice sheets, blizzards slow ranged shots -20%.'
        };

        seasonIcon.textContent = sIcons[curSeason] || '🌸';
        seasonName.textContent = curSeason;
        seasonName.style.color = sColors[curSeason] || '#4ade80';
        seasonTimer.textContent = `${sSecs}s`;
        seasonIndicator.setAttribute('title', `【SEASON: ${curSeason.toUpperCase()}】\n${sDescs[curSeason] || ''}\n\nNext Season in ${sSecs}s`);
    }

    // Dynamic Weather Forecast Pill
    if (weatherIndicator && weatherName && weatherTimer) {
        const curWeather = game.weatherManager.currentWeather;
        const nextWeather = game.weatherManager.nextWeather;
        const info = WEATHER_INFO[curWeather];
        const nextInfo = WEATHER_INFO[nextWeather];
        const secs = Math.max(0, Math.ceil(game.weatherManager.durationRemaining));

        weatherName.textContent = info.name;
        weatherName.style.color = info.color;
        weatherTimer.textContent = `${secs}s`;
        if (weatherIcon) weatherIcon.style.color = info.color;

        weatherIndicator.setAttribute(
            'title',
            `【${info.name.toUpperCase()}】\n${info.description}\n\nACTIVE MODIFIERS:\n• ${info.effects.join('\n• ')}\n\nNext Weather Front: ${nextInfo.name} (in ${secs}s)\n(Click to Open Climate Almanac)`
        );
        weatherIndicator.onclick = () => openWeatherForecastModal();

        if (weatherForecastModal.isOpen()) {
            weatherForecastModal.render();
        }
    }

    // Layer Toggle HUD indicator
    if (layerToggleText) {
        if (game.currentViewLayer === 1) {
            layerToggleText.textContent = '🕳️ Underdark';
            layerToggleText.style.color = '#c084fc';
        } else {
            layerToggleText.textContent = '🌍 Surface';
            layerToggleText.style.color = '#38bdf8';
        }
    }

    // Combat Alert Banner
    if (game.alertTimer > 0 && game.activeAlertLocation) {
        combatAlertBanner.classList.remove('hidden');
    } else {
        combatAlertBanner.classList.add('hidden');
    }

    // Control Group & Idle Quick-Cycle HUD Indicators (cached DOM references)
    if (idleWorkerBtn && idleWorkerCountEl) {
        const idleWorkers = game.inputManager.controlGroupHandler.getIdleWorkers().length;
        idleWorkerCountEl.textContent = String(idleWorkers);
        idleWorkerBtn.classList.toggle('has-idle', idleWorkers > 0);
    }
    if (idleArmyBtn && idleArmyCountEl) {
        const idleArmy = game.inputManager.controlGroupHandler.getIdleCombatUnits().length;
        idleArmyCountEl.textContent = String(idleArmy);
        idleArmyBtn.classList.toggle('has-army', idleArmy > 0);
    }
    for (let g = 1; g <= 9; g++) {
        const entry = cachedControlGroupBadges[g];
        if (entry) {
            const alive = game.inputManager.controlGroupHandler.getAliveMembers(g).length;
            if (alive > 0) {
                entry.btn.classList.add('active');
                if (entry.countEl) entry.countEl.textContent = alive.toString();
            } else {
                entry.btn.classList.remove('active');
                if (entry.countEl) entry.countEl.textContent = '';
            }
        }
    }

    macroHUD.update();

    const selection = game.getSelectionSummary();
    const commandSlots: (CommandDef | null)[] = Array(9).fill(null);

    if (selection.length === 0) {
        game.activeSubgroupType = null;
        selectionPortrait.style.display = 'none';
        selectionTray.classList.add('hidden');
        selectionTray.replaceChildren();
        selectionTray.removeAttribute('data-signature');
        selectionName.removeAttribute('data-raw');

        if (selectionName.textContent !== 'Nothing Selected') selectionName.textContent = 'Nothing Selected';
        if (selectionDetails.textContent !== 'Select units to view actions') selectionDetails.textContent = 'Select units to view actions';
        
        commandSlots[6] = { label: 'Select Mode', icon: 'mouse-pointer-2', hotkey: 'Z', onClick: () => { game.interactionMode = 'Select'; }, isActive: game.interactionMode === 'Select' };
        commandSlots[7] = { label: 'Pan/Move', icon: 'move', hotkey: 'X', onClick: () => { game.interactionMode = 'Command'; }, isActive: game.interactionMode === 'Command' };

    } else {
        const typeCount: Record<number, number> = {};
        for (const t of selection) {
            typeCount[t] = (typeCount[t] || 0) + 1;
        }
        
        let desc = '';
        let fallbackPrimaryType = -1;
        let maxCount = 0;
        for (const [tStr, count] of Object.entries(typeCount)) {
            const t = parseInt(tStr);
            desc += `${count}x ${unitTypeNames[t]} `;
            if (count > maxCount) {
                maxCount = count;
                fallbackPrimaryType = t;
            }
        }
        const primaryType = game.getActiveSubgroupType(selection) ?? fallbackPrimaryType;
        const primaryCount = typeCount[primaryType] ?? maxCount;

        // Multi-selection Tray
        if (selection.length > 1) {
            selectionPortrait.style.display = 'none';
            selectionTray.classList.remove('hidden');
            const sig = JSON.stringify(typeCount);
            if (selectionTray.getAttribute('data-signature') !== sig) {
                selectionTray.setAttribute('data-signature', sig);
                const trayNodes: HTMLElement[] = [];
                for (const [tStr, count] of Object.entries(typeCount)) {
                    const t = parseInt(tStr);
                    const portrait = UNIT_PORTRAITS[t] || '/assets/fighter.jpg';
                    trayNodes.push(
                        h('div', {
                            className: 'tray-item',
                            attrs: { 'data-type': String(t) },
                            title: `${unitTypeNames[t]} (${count}) - Click to sub-select (Tab to cycle)`,
                            onClick: () => {
                                game.audio.playUIClick();
                                game.selectOnlyTypeInCurrentSelection(t);
                                updateUI();
                            },
                        },
                            h('img', { src: portrait, alt: unitTypeNames[t] }),
                            h('span', { className: 'tray-count' }, String(count)),
                        ),
                    );
                }
                selectionTray.replaceChildren(...trayNodes);
            }
            selectionTray.querySelectorAll('.tray-item').forEach(el => {
                const t = parseInt(el.getAttribute('data-type') || '-1');
                el.classList.toggle('active', t === primaryType);
            });
        } else {
            selectionTray.classList.add('hidden');
            selectionTray.removeAttribute('data-signature');
            if (UNIT_PORTRAITS[primaryType]) {
                selectionPortrait.src = UNIT_PORTRAITS[primaryType];
                selectionPortrait.style.display = 'block';
            } else {
                selectionPortrait.style.display = 'none';
            }
        }
        
        const newSelectionKey = `${unitTypeNames[primaryType]} (${primaryCount})`;
        if (selectionName.getAttribute('data-raw') !== newSelectionKey) {
            selectionName.setAttribute('data-raw', newSelectionKey);
            selectionName.replaceChildren(
                lucideIcon('users', 'margin-right: 5px;'),
                ` ${newSelectionKey}`,
            );
            refreshIcons(selectionName);
        }
        if (selection.length === 1) {
            const activeCount = ActiveEntities.count;
            const activeDense = ActiveEntities.dense;
            for (let k = 0; k < activeCount; k++) {
                const eid = activeDense[k];
                if ((Masks[eid] & ComponentMask.Selected) !== 0 && Selected[eid] === 1) {
                    const vetText = formatVeterancySummary(eid);
                    if (vetText) desc = `${desc.trim()} • ${vetText}`;
                    break;
                }
            }
        } else {
            let vetCount = 0;
            const activeCount = ActiveEntities.count;
            const activeDense = ActiveEntities.dense;
            for (let k = 0; k < activeCount; k++) {
                const eid = activeDense[k];
                if ((Masks[eid] & ComponentMask.Selected) !== 0 && Selected[eid] === 1 && VeterancyState.rank[eid] > 0) {
                    vetCount++;
                }
            }
            if (vetCount > 0) {
                desc = `${desc.trim()} • ★ ${vetCount} Veteran${vetCount === 1 ? '' : 's'}`;
            }
        }
        if (selectionDetails.textContent !== desc) selectionDetails.textContent = desc;
        
        const builtSlots = commandBuilder.buildCommands(game, primaryType, selection);
        for (let sIdx = 0; sIdx < 9; sIdx++) {
            if (builtSlots[sIdx]) commandSlots[sIdx] = builtSlots[sIdx];
        }
    }

    // Production Queue UI
    let selectedPlayerBuildingId = -1;
    const prodBlds = [5, 7, 10, 29, 46, 51, 52, 68, 69, 70, 71, 72, 73, 74, 148];
    const activeCount = ActiveEntities.count;
    const activeDense = ActiveEntities.dense;
    for (let k = 0; k < activeCount; k++) {
        const i = activeDense[k];
        if ((Masks[i] & ComponentMask.Selected) !== 0 && Selected[i] === 1 && Faction[i] === game.localPlayerIndex) {
            const u = UnitType[i];
            if (prodBlds.includes(u)) {
                selectedPlayerBuildingId = i;
                break;
            }
        }
    }

    if (selectedPlayerBuildingId !== -1) {
        const queue = game.getBuildingQueue(selectedPlayerBuildingId);
        if (queue.length > 0) {
            productionQueueContainer.classList.remove('hidden');
            const cur = queue[0];
            const pct = Math.min(100, (cur.progress / cur.trainTime) * 100);
            pqProgressBar.style.width = `${pct}%`;
            pqTimer.textContent = `${Math.max(0, cur.trainTime - cur.progress).toFixed(1)}s`;
            
            const queueSig = `${queue.length}-${queue.map(q => q.id).join(',')}`;
            if (pqSlots.getAttribute('data-qsig') !== queueSig) {
                pqSlots.setAttribute('data-qsig', queueSig);
                const bldId = selectedPlayerBuildingId;
                const slotNodes = queue.map((item, qIdx) => {
                    const icon = UNIT_NAME_PORTRAITS[item.unitName] || '/assets/fighter.jpg';
                    return h('div', {
                        className: 'pq-slot',
                        attrs: { 'data-qidx': String(qIdx) },
                        title: `${item.unitName} (Click to Cancel & Refund)`,
                        onClick: () => {
                            game.audio.playUIClick();
                            game.issueOrder({ type: 'CANCEL_TRAIN', targetEntityId: bldId, slotIndex: qIdx });
                        },
                    }, h('img', { src: icon, alt: item.unitName }));
                });
                pqSlots.replaceChildren(...slotNodes);
            }
        } else {
            productionQueueContainer.classList.add('hidden');
            pqSlots.removeAttribute('data-qsig');
        }
    } else {
        productionQueueContainer.classList.add('hidden');
        pqSlots.removeAttribute('data-qsig');
    }
    
    currentCommandSlots = commandSlots;
    updateCommandCard(commandSlots);
}





const HOTKEY_MAP: Record<string, number> = {
    'KeyQ': 0, 'KeyW': 1, 'KeyE': 2,
    'KeyA': 3, 'KeyS': 4, 'KeyD': 5,
    'KeyZ': 6, 'KeyX': 7, 'KeyC': 8
};

let currentCommandSlots: (CommandDef | null)[] = Array(9).fill(null);

function elementModalAdapter(getEl: () => HTMLElement | null, onClose?: () => void): ModalClosable {
    return {
        isOpen: () => {
            const el = getEl();
            return !!el && !el.classList.contains('hidden');
        },
        close: () => {
            if (onClose) {
                onClose();
            } else {
                const el = getEl();
                if (el) el.classList.add('hidden');
            }
        }
    };
}

const escapeModalStack: ModalClosable[] = [
    elementModalAdapter(() => document.getElementById('doctrine-modal')),
    elementModalAdapter(() => recipeBookModal),
    elementModalAdapter(() => diplomacyModal),
    elementModalAdapter(() => objectivesModal),
    tournamentController.modal,
    stockMarketModal,
    heroSheetModal,
    commanderHUD,
    dynasticAgeModal,
    techTreeModal,
    skirmishLobbyModal,
    castleLifeModal,
    weatherForecastModal,
    elementModalAdapter(() => document.getElementById('settings-modal'), () => settingsController.closeSettings())
];

const modalFocusTrap = new ModalFocusTrap();
attachModalFocusObservers([
    settingsModal,
    diplomacyModal,
    objectivesModal,
    recipeBookModal,
    pauseMenu,
    tournamentController.modal.overlayEl,
    document.getElementById('exchange-modal'),
    document.getElementById('doctrine-modal'),
], modalFocusTrap);
applyIconButtonAriaLabels(document);

// Layer 1: Modals & Escape handling (always synchronized via each modal's close() method)
game.hotkeyRouter.register('modal', (e) => {
    if (game.keybinds.isCapturing) return false;
    if (e.key !== 'Escape') return false;

    if (closeTopOpenModal(escapeModalStack)) {
        return true;
    }
    if (game.commanderManager && game.commanderManager.activeTargetingSlot) {
        game.commanderManager.cancelTargeting();
        return true;
    }
    if (game.superweaponManager && game.superweaponManager.activeTargetingFaction === game.localPlayerIndex) {
        game.superweaponManager.cancelTargeting();
        return true;
    }
    if (game.isPlaying && !game.isGameOver) {
        game.audio.playUIClick();
        game.setPaused(!game.isPaused);
        if (game.isPaused) {
            pauseMenu.classList.remove('hidden');
        } else {
            pauseMenu.classList.add('hidden');
        }
        updatePauseDisplay();
        return true;
    }
    return false;
});

// Quicksave (F5), Quickload (F9), and Tactical Minimap Ping (G) shortcuts
game.hotkeyRouter.register('global', (e) => {
    if (game.keybinds.isCapturing) return false;
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return false;
    if (e.key === 'F5' && game.isPlaying && !game.isGameOver) {
        e.preventDefault();
        game.saveCurrentMatch(QUICKSAVE_SLOT_ID, 'Quicksave');
        return true;
    }
    if (e.key === 'F9') {
        e.preventDefault();
        if (game.loadSavedMatch(QUICKSAVE_SLOT_ID)) {
            mainMenu?.classList.add('hidden');
            pauseMenu?.classList.add('hidden');
            document.getElementById('game-over-screen')?.classList.add('hidden');
            updateUI();
        }
        return true;
    }
    if ((e.key === 'g' || e.key === 'G') && game.isPlaying && !game.isGameOver && !e.ctrlKey && !e.metaKey && !e.altKey) {
        game.renderManager.minimapPingArmed = !game.renderManager.minimapPingArmed;
        tacticalMinimapBar.setPingArmed(game.renderManager.minimapPingArmed);
        game.audio.playUIClick();
        return true;
    }
    if ((e.key === 'm' || e.key === 'M') && e.altKey && game.isPlaying && !game.isGameOver && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        tacticalMinimapBar.cycleFilter(e.shiftKey ? -1 : 1);
        return true;
    }
    return false;
});

// Layer 2: Command card & Tab subgroup cycling (takes precedence over gameplay/global keys)
game.hotkeyRouter.register('command-card', (e) => {
    if (!game.isPlaying || game.isGameOver || game.isAIVsAI) return false;
    if (game.keybinds.isCapturing) return false;

    if (e.code === 'Tab') {
        if (game.getSelectionSummary().length > 0) {
            e.preventDefault();
            game.cycleSubSelection(e.shiftKey);
            updateUI();
            return true;
        }
        return false;
    }
    if (e.repeat) return false;
    if (e.ctrlKey || e.metaKey || e.altKey) return false;

    // A command's own letter hotkey wins; otherwise fall back to the QWE/ASD/ZXC grid position.
    const k = e.key.toUpperCase();
    let cmd = currentCommandSlots.find(c => c && c.hotkey === k && !c.disabled) ?? null;
    if (!cmd) {
        const slotIdx = HOTKEY_MAP[e.code];
        if (slotIdx !== undefined) {
            const slotCmd = currentCommandSlots[slotIdx];
            if (slotCmd && !slotCmd.disabled) cmd = slotCmd;
        }
    }
    if (cmd && cmd.onClick) {
        const prevMode = game.interactionMode;
        cmd.onClick();
        if (
            game.interactionMode !== prevMode &&
            (game.interactionMode.startsWith('Build') || game.interactionMode === 'DigMoat')
        ) {
            game.audio.playConstructionClick('build_click_select');
        }
        return true;
    }
    return false;
});

// Layer 4: Global match shortcuts (run only if modal, command-card, and gameplay did not claim the key)
game.hotkeyRouter.register('global', (e) => {
    if (!game.isPlaying || game.isGameOver) return false;
    if (game.keybinds.isCapturing) return false;
    if (e.ctrlKey || e.metaKey || e.altKey) return false;

    const kb = game.keybinds;
    if (kb.matches('pause', e)) {
        e.preventDefault();
        game.audio.playUIClick();
        game.setPaused(!game.isPaused);
        updatePauseDisplay();
        return true;
    }
    if (kb.matches('objectives', e) && objectivesModal) {
        if (objectivesModal.classList.contains('hidden')) {
            openObjectivesModal();
        } else {
            objectivesModal.classList.add('hidden');
        }
        return true;
    }
    if (kb.matches('speedUp', e)) {
        game.audio.playUIClick();
        currentSpeedIdx = Math.min(currentSpeedIdx + 1, speedLevels.length - 1);
        game.gameSpeed = speedLevels[currentSpeedIdx];
        updateSpeedDisplay();
        return true;
    }
    if (kb.matches('speedDown', e)) {
        game.audio.playUIClick();
        currentSpeedIdx = Math.max(currentSpeedIdx - 1, 0);
        game.gameSpeed = speedLevels[currentSpeedIdx];
        updateSpeedDisplay();
        return true;
    }
    if ((e.code === 'Tab' || kb.matches('toggleLayer', e)) && game.getSelectionSummary().length === 0) {
        e.preventDefault();
        game.audio.playUIClick();
        game.toggleViewLayer();
        updateUI();
        return true;
    }
    if (kb.matches('diplomacy', e) && game.getSelectionSummary().length === 0 && diplomacyModal) {
        if (diplomacyModal.classList.contains('hidden')) {
            openDiplomacyModal();
        } else {
            diplomacyModal.classList.add('hidden');
        }
        return true;
    }
    if (kb.matches('jumpToAlert', e)) {
        e.preventDefault();
        if (game.jumpToLatestAlert()) {
            game.audio.playUIClick();
        }
        return true;
    }
    const lower = e.key.toLowerCase();
    if (!e.repeat && (kb.matches('heroSheet', e) || lower === 'c')) {
        if (heroSheetModal.isOpen()) heroSheetModal.close();
        else openHeroSheetModal();
        return true;
    }
    return false;
});

// Cached static HUD references to avoid repeated DOM queries during UI refreshes
const cachedDocBadge = document.getElementById('doctrine-badge');
const cachedDocText = document.getElementById('doctrine-badge-text');
const cachedControlGroupBadges: Record<number, { btn: HTMLButtonElement; countEl: Element | null }> = {};
for (let g = 1; g <= 9; g++) {
    const btn = document.querySelector(`.cg-badge[data-group="${g}"]`) as HTMLButtonElement | null;
    if (btn) cachedControlGroupBadges[g] = { btn, countEl: btn.querySelector('.cg-count') };
}

// Start UI loop (the only place that schedules UI frames).
// Routine HUD polling is throttled to ~10 Hz; explicit user actions (Tab, clicks, commands)
// still call updateUI() directly for instant feedback.
const UI_REFRESH_INTERVAL_MS = 100;
let lastUiRefreshTime = 0;
let lastUiPlayingState = false;
let lastUiSpectatorState = false;

function uiLoop(now: number) {
    const isActiveMatch = game.isPlaying && !game.isGameOver;
    const isSpectating = game.isAIVsAI;

    if (isActiveMatch !== lastUiPlayingState) {
        if (isActiveMatch && !isSpectating) {
            game.drainResourceDeltas();
            resourceTickerHUD.snapTo(getLocalResourceSnapshot(), now);
        } else {
            resourceTickerHUD.reset();
        }
    } else if (isActiveMatch && isSpectating !== lastUiSpectatorState) {
        if (!isSpectating) {
            game.drainResourceDeltas();
            resourceTickerHUD.snapTo(getLocalResourceSnapshot(), now);
        } else {
            resourceTickerHUD.reset();
        }
    }
    lastUiSpectatorState = isSpectating;

    if (isActiveMatch) {
        // Smooth 60 FPS resource counter interpolation & floating delta toasts
        if (!isSpectating) {
            resourceTickerHUD.tick(now, getLocalResourceSnapshot(), game.drainResourceDeltas());
        }
        // FPS counter runs every rAF for accurate frame measurement
        fpsFrames++;
        if (now - fpsLastTime >= 1000) {
            if (settingsController.isShowFps()) fpsCounter.textContent = `FPS: ${fpsFrames}`;
            fpsFrames = 0;
            fpsLastTime = now;
        }
    }
    if (isActiveMatch !== lastUiPlayingState || now - lastUiRefreshTime >= UI_REFRESH_INTERVAL_MS) {
        lastUiPlayingState = isActiveMatch;
        lastUiRefreshTime = now;
        updateUI();
    }
    requestAnimationFrame(uiLoop);
}
requestAnimationFrame(uiLoop);






