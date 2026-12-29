import './style.css';
import { closeTopOpenModal, computeCommandCardSignature, type ModalClosable } from './core/HotkeyRouter';
import { readStoredJson, isStringArray, isNumberRecord, isPlainObject } from './core/storage';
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
import { ActiveEntities, Masks, ComponentMask, UnitType, Selected, Combat, Faction, Transform, VeterancyState, GlobalCelestialState, CityStates, MajorDiplomacy, TowerDefenseState, SuperweaponState } from './ecs/Components';
import { formatVeterancySummary } from './combat/Veterancy';
import { ITEM_DATABASE, RECIPES } from './items/ItemDatabase';
import { WEATHER_INFO } from './weather/WeatherManager';

import { Game } from './Game';
// CommodityType removed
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
import { ModalFocusTrap, attachModalFocusObservers, applyIconButtonAriaLabels, mountKeybindsPanel } from './ui/Accessibility';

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
const spectatorTopBar = document.getElementById('spectator-top-bar') as HTMLElement;
const playerBottomContent = document.getElementById('player-bottom-content') as HTMLElement;
const spectatorDashboard = document.getElementById('spectator-dashboard') as HTMLElement;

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

// Spectator Top Bar Elements
const spectatorBlueName = document.getElementById('spectator-blue-name')!;
const spectatorRedName = document.getElementById('spectator-red-name')!;
const spectatorTimeDisplay = document.getElementById('spectator-time-display')!;
const spectatorDayIcon = document.getElementById('spectator-day-icon')!;
const spectatorNightIcon = document.getElementById('spectator-night-icon')!;
const spectatorDayNightText = document.getElementById('spectator-day-night-text')!;
const spectatorDayNightProgress = document.getElementById('spectator-day-night-progress')!;
const spectatorPauseBtn = document.getElementById('spectator-pause-btn')!;
const spectatorSpeedBtn = document.getElementById('spectator-speed-btn')!;
const spectatorSettingsBtn = document.getElementById('spectator-settings-btn');
const spectatorMenuBtn = document.getElementById('spectator-menu-btn');

// Spectator Dashboard Elements
const specBlueTitle = document.getElementById('spec-blue-title')!;
const specBlueWave = document.getElementById('spec-blue-wave')!;
const specBlueSupply = document.getElementById('spec-blue-supply')!;
const specBlueGold = document.getElementById('spec-blue-gold')!;
const specBlueWood = document.getElementById('spec-blue-wood')!;
const specBlueStone = document.getElementById('spec-blue-stone')!;
const specBlueFood = document.getElementById('spec-blue-food')!;
const specBlueKills = document.getElementById('spec-blue-kills')!;
const specBlueLosses = document.getElementById('spec-blue-losses')!;
const specBlueArmyBar = document.getElementById('spec-blue-army-bar')!;
const specBluePills = document.getElementById('spec-blue-pills')!;

const specRedTitle = document.getElementById('spec-red-title')!;
const specRedWave = document.getElementById('spec-red-wave')!;
const specRedSupply = document.getElementById('spec-red-supply')!;
const specRedGold = document.getElementById('spec-red-gold')!;
const specRedWood = document.getElementById('spec-red-wood')!;
const specRedStone = document.getElementById('spec-red-stone')!;
const specRedFood = document.getElementById('spec-red-food')!;
const specRedKills = document.getElementById('spec-red-kills')!;
const specRedLosses = document.getElementById('spec-red-losses')!;
const specRedArmyBar = document.getElementById('spec-red-army-bar')!;
const specRedPills = document.getElementById('spec-red-pills')!;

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

interface DoctrineOptionDef {
    id: string;
    title: string;
    icon: string;
    color: string;
    lore: string;
    passiveTitle: string;
    passiveDesc: string;
    unitTitle: string;
    unitDesc: string;
}

const FACTION_DOCTRINES: Record<string, [DoctrineOptionDef, DoctrineOptionDef]> = {
    'Humans': [
        {
            id: 'ScarletCrusade',
            title: 'Dawnfire Crusade Zealots',
            icon: 'flame',
            color: '#dc2626',
            lore: 'Fanatical crusaders of pure holy zeal determined to purge all corruption and unholy fiends from the realm.',
            passiveTitle: 'Righteous Zeal',
            passiveDesc: '+20% Melee Attack Speed and +15% Holy Damage vs Undead and Orcs.',
            unitTitle: 'Dawnfire Inquisitor (160g, 40w)',
            unitDesc: 'High-damage melee paladin with Holy Pyre Cleave & Purge Heresy silence.'
        },
        {
            id: 'KirinTor',
            title: 'Aetherium Magisters',
            icon: 'zap',
            color: '#818cf8',
            lore: 'Master archmagi and scholars of the Amethyst Spire harnessing raw arcane ley-lines and enchanted constructs.',
            passiveTitle: 'Arcane Attunement',
            passiveDesc: '+25% Spell Damage and +2 Mana/sec to all friendly spellcasters.',
            unitTitle: 'Arcane Golem (200g, 60w, 40s)',
            unitDesc: 'Heavy magical construct with Spell Reflection Shield & Arcane Pulsar AoE stun.'
        }
    ],
    'Orcs': [
        {
            id: 'IronHorde',
            title: 'Ironclad Foundry Steam-Tech',
            icon: 'hammer',
            color: '#b45309',
            lore: 'Brutal Emberpeak industrial forge masters deploying heavy iron plating, siege drillers, and steam-powered war machines.',
            passiveTitle: 'Heavy Armor Plating',
            passiveDesc: '+4 Armor and +25% Siege Damage to all mechanical & melee shock troops.',
            unitTitle: 'Iron Juggernaut Commando (180g, 60w, 30s)',
            unitDesc: 'Armored steam shock trooper with Flamethrower Barrage & Overcharge Rocket Boost.'
        },
        {
            id: 'Shadowmoon',
            title: 'Eclipse Necromancy',
            icon: 'moon',
            color: '#7e22ce',
            lore: 'Ancient orcish dark shamans communing with the void to reanimate souls and drain life essence.',
            passiveTitle: 'Soul Harvest',
            passiveDesc: 'Slaying enemies grants +10% Vampiric Lifesteal and reanimates minor shadow wraiths.',
            unitTitle: 'Void Soul-Eater (150g, 50w)',
            unitDesc: 'Dark ranged warlock with Soul Drain & Nether Nova fear pulse.'
        }
    ],
    'Undead': [
        {
            id: 'CultOfTheDamned',
            title: 'Plaguebinders Guild',
            icon: 'skull',
            color: '#84cc16',
            lore: 'Plague alchemists and necromancers brewing lethal infectious cauldrons to spread the Pale Dominion blight.',
            passiveTitle: 'Virulent Pestilence',
            passiveDesc: 'All attacks apply 6s Poison (15 dmg/s) and slain units trigger toxic corpse explosions.',
            unitTitle: 'Plague Fleshhulk (190g, 70w)',
            unitDesc: 'Giant mutant throwing toxic bile barrels that create lingering poison sludge puddles.'
        },
        {
            id: 'DreadlordCovenant',
            title: 'Dreadwraith Shadow-Covenant',
            icon: 'shield-alert',
            color: '#475569',
            lore: 'Shadowbound dreadwraiths commanding vampiric dread knights with dark hypnosis and nightmare mastery.',
            passiveTitle: 'Vampiric Dominance',
            passiveDesc: '+25% Vampiric Lifesteal aura to all friendly units in 160px & night vision range +50%.',
            unitTitle: 'Dread Knight (220g, 50w)',
            unitDesc: 'Armored winged heavy cavalry with Chaos Cleave & Dark Slumber 4s stun.'
        }
    ],
    'NightElves': [
        {
            id: 'DruidicConclave',
            title: 'Druidic Conclave of the Wild',
            icon: 'trees',
            color: '#16a34a',
            lore: 'Awakened guardians of the Verdant Dream harmonizing with nature and ancient forest beasts.',
            passiveTitle: 'Nature\'s Harmony',
            passiveDesc: 'Friendly units regenerate +12 HP/s near trees & have a 15% chance to apply Entangling Roots.',
            unitTitle: 'Druid of the Wild (170g, 50w)',
            unitDesc: 'Shapeshifting caster with Rejuvenation Bloom and massive Bear Form transformation (+500 HP).'
        },
        {
            id: 'ShadowWardens',
            title: 'Warden Shadow-Stalkers',
            icon: 'swords',
            color: '#065f46',
            lore: 'Ruthless vigilantes and shadow wardens of the Watchers who strike from the darkness with whirling chakrams.',
            passiveTitle: 'Veil of Shadows',
            passiveDesc: 'All units gain camouflage stealth when stationary & deal +30% Backstab Critical Damage.',
            unitTitle: 'Shadow Warden (180g, 40w)',
            unitDesc: 'Dual-chakram assassin with Fan of Knives (180 AoE) & Shadow Blink teleport.'
        }
    ]
};

function openDoctrineModal() {
    const modal = document.getElementById('doctrine-modal');
    const container = document.getElementById('doc-cards-container');
    if (!modal || !container) return;

    const fac = game.localFaction;
    const pair = FACTION_DOCTRINES[fac] || FACTION_DOCTRINES['Humans'];

    const docCards = pair.map((doc) => {
        const isSelected = game.playerDoctrine === doc.id;
        return h('div', {
            style: `background: rgba(15, 23, 42, 0.85); border: 2px solid ${isSelected ? doc.color : 'rgba(255,255,255,0.15)'}; border-radius: 10px; padding: 18px; display: flex; flex-direction: column; justify-content: space-between; gap: 14px; box-shadow: 0 0 15px ${isSelected ? doc.color + '66' : 'rgba(0,0,0,0.5)'};`,
        },
            h('div', null,
                h('div', { style: 'display: flex; align-items: center; gap: 10px; margin-bottom: 8px;' },
                    h('div', { style: `width: 42px; height: 42px; border-radius: 8px; background: rgba(0,0,0,0.6); border: 2px solid ${doc.color}; display: flex; align-items: center; justify-content: center;` },
                        lucideIcon(doc.icon, `color: ${doc.color}; width: 24px; height: 24px;`),
                    ),
                    h('div', null,
                        h('h3', { style: `margin: 0; color: ${doc.color}; font-size: 1.15rem;` }, doc.title),
                        h('span', { style: 'font-size: 0.75rem; color: #94a3b8;' }, doc.passiveTitle),
                    ),
                ),
                h('p', { style: 'margin: 0 0 12px 0; font-size: 0.85rem; color: #cbd5e1; line-height: 1.4;' }, doc.lore),
                h('div', { style: `background: rgba(0,0,0,0.4); border-left: 3px solid ${doc.color}; padding: 8px 12px; border-radius: 0 6px 6px 0; margin-bottom: 10px;` },
                    h('div', { style: `font-weight: bold; font-size: 0.8rem; color: ${doc.color}; margin-bottom: 2px;` }, `⚡ Passive Perk: ${doc.passiveTitle}`),
                    h('div', { style: 'font-size: 0.8rem; color: #e2e8f0;' }, doc.passiveDesc),
                ),
                h('div', { style: 'background: rgba(0,0,0,0.4); border-left: 3px solid #fbbf24; padding: 8px 12px; border-radius: 0 6px 6px 0;' },
                    h('div', { style: 'font-weight: bold; font-size: 0.8rem; color: #fbbf24; margin-bottom: 2px;' }, `👑 Elite Unit: ${doc.unitTitle}`),
                    h('div', { style: 'font-size: 0.8rem; color: #e2e8f0;' }, doc.unitDesc),
                ),
            ),
            h('button', {
                className: 'primary-btn btn-consecrate-doc',
                style: `background: ${isSelected ? '#15803d' : doc.color}; width: 100%; padding: 10px; font-weight: bold; font-size: 0.95rem; border: 1px solid rgba(255,255,255,0.3); cursor: pointer; border-radius: 6px; color: #fff;`,
                onClick: isSelected ? undefined : () => {
                    game.audio.playUIClick();
                    game.consecrateDoctrine(0, doc.id);
                    modal.classList.add('hidden');
                    updateUI();
                },
            }, isSelected ? '✓ ACTIVE CONSECRATION' : `Consecrate ${doc.title}`),
        );
    });
    container.replaceChildren(...docCards);

    modal.classList.remove('hidden');
    refreshIcons(modal);
}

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
const diplomacyContentBody = document.getElementById('diplomacy-content-body') as HTMLElement | null;
const diplomacyToggleBtn = document.getElementById('diplomacy-toggle-btn');
const diplomacyModalCloseBtn = document.getElementById('diplomacy-modal-close-btn');

function renderDiplomacyUI() {
    if (!diplomacyContentBody) return;
    
    const rel = MajorDiplomacy.aiRelation;
    const relColor = rel >= 50 ? '#10b981' : (rel >= 0 ? '#38bdf8' : (rel >= -40 ? '#f59e0b' : '#ef4444'));
    const relStatus = rel >= 50 ? 'Allied Pact' : (rel >= 0 ? 'Peaceful / Neutral' : (rel >= -40 ? 'Tense Rivalry' : 'Bitter Total War'));
    const napSecs = Math.ceil(MajorDiplomacy.napTimer);
    const demanded = MajorDiplomacy.tributeDemanded;
    const demandSecs = Math.ceil(MajorDiplomacy.tributeDemandTimer);

    const dipAction = (name: Parameters<typeof game.requestUiAction>[0], args: Parameters<typeof game.requestUiAction>[1] = {}) => {
        game.audio.playUIClick();
        game.requestUiAction(name, args);
        setTimeout(() => { renderDiplomacyUI(); updateUI(); }, 300);
    };

    const majorCard = h('div', {
        style: 'background: rgba(15, 23, 42, 0.7); border: 1px solid #334155; border-radius: 8px; padding: 16px; margin-bottom: 18px;',
    },
        h('div', { style: 'display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px;' },
            h('div', null,
                h('h3', { style: 'margin: 0; font-size: 1.15rem; color: #f8fafc;' },
                    'Enemy Faction: ',
                    h('span', { style: 'color: #ef4444;' }, game.aiFaction),
                ),
                h('div', { style: `font-size: 0.85rem; color: ${relColor}; font-weight: bold; margin-top: 2px;` },
                    `Diplomatic State: ${relStatus} (${rel > 0 ? '+' : ''}${rel}/100)`,
                ),
            ),
            h('div', { style: 'text-align: right;' },
                napSecs > 0
                    ? h('span', { style: 'background: #10b981; color: #fff; font-size: 0.8rem; font-weight: bold; padding: 4px 10px; border-radius: 4px; display: inline-flex; align-items: center; gap: 4px;' },
                        lucideIcon('shield'),
                        ` Non-Aggression Pact (${napSecs}s)`,
                    )
                    : h('span', { style: 'background: #ef4444; color: #fff; font-size: 0.8rem; font-weight: bold; padding: 4px 10px; border-radius: 4px;' },
                        '⚔️ State of Hostilities',
                    ),
            ),
        ),
        demanded > 0
            ? h('div', { style: 'background: rgba(220, 38, 38, 0.25); border: 1px solid #ef4444; border-radius: 6px; padding: 10px 14px; margin-bottom: 14px; display: flex; justify-content: space-between; align-items: center;' },
                h('div', null,
                    h('strong', { style: 'color: #fca5a5;' }, '⚠️ ENEMY TRIBUTE DEMAND!'),
                    h('div', { style: 'font-size: 0.85rem; color: #fecaca;' }, `Enemy demands ${demanded} Gold or launches an all-out offensive in ${demandSecs}s!`),
                ),
                h('div', { style: 'display: flex; gap: 8px;' },
                    h('button', {
                        className: 'primary-btn dip-pay-extortion',
                        style: 'background: #f59e0b; padding: 6px 12px; font-size: 0.8rem; font-weight: bold;',
                        onClick: () => dipAction('payExtortionTribute'),
                    }, `Pay ${demanded}g (60s Truce)`),
                    h('button', {
                        className: 'secondary-btn dip-reject-extortion',
                        style: 'background: #991b1b; padding: 6px 12px; font-size: 0.8rem; font-weight: bold;',
                        onClick: () => dipAction('rejectExtortionTribute'),
                    }, 'Reject (War!)'),
                ),
            )
            : null,
        h('div', { style: 'display: flex; gap: 10px; flex-wrap: wrap;' },
            napSecs <= 0
                ? h('button', {
                    className: 'primary-btn dip-propose-nap',
                    style: 'background: #0284c7; padding: 7px 14px; font-size: 0.85rem; font-weight: bold; display: flex; align-items: center; gap: 6px;',
                    onClick: () => dipAction('proposeNonAggressionPact'),
                }, lucideIcon('shield'), ' Propose Non-Aggression Pact [100g] (120s)')
                : h('button', {
                    className: 'secondary-btn dip-break-nap',
                    style: 'background: #b91c1c; padding: 7px 14px; font-size: 0.85rem; font-weight: bold; display: flex; align-items: center; gap: 6px;',
                    onClick: () => dipAction('breakNonAggressionPact'),
                }, lucideIcon('shield-alert'), ' Break Treaty & Attack'),
            h('button', {
                className: 'secondary-btn dip-send-gift',
                style: 'background: #15803d; padding: 7px 14px; font-size: 0.85rem; font-weight: bold; display: flex; align-items: center; gap: 6px;',
                onClick: () => dipAction('sendDiplomaticGift'),
            }, lucideIcon('coins'), ' Send 100g Diplomatic Gift (+20 Favor)'),
        ),
    );

    const perkMap: Record<string, { title: string; desc: string }> = {
        centaur: { title: 'Plains Strider', desc: '+15% Army Movement Speed' },
        goblin: { title: 'Trade Monopoly', desc: '+25g/min trickle & 20% market/mercenary discount' },
        troll: { title: 'Glacial Ward', desc: '+20% Frost resistance & slowing frost aura defense' },
    };

    const csCards: HTMLElement[] = [];
    for (const cs of CityStates) {
        if (cs.isRazed) continue;
        const me = game.localPlayerIndex;
        const isSuzerain = cs.suzerain === me;
        const suzTitle = isSuzerain ? '👑 YOU (Suzerain)' : (cs.suzerain === 1 - me ? '⚠️ ENEMY' : '🕊️ Autonomous');
        const perk = perkMap[cs.type] || { title: 'Autonomous', desc: 'Resource trade shipments' };

        csCards.push(
            h('div', { style: `background: rgba(30, 41, 59, 0.7); border: 1px solid ${isSuzerain ? '#3b82f6' : '#475569'}; border-radius: 8px; padding: 14px;` },
                h('div', { style: 'display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 8px;' },
                    h('h4', { style: 'margin: 0; font-size: 0.95rem; color: #f8fafc;' }, cs.name),
                    h('span', { style: `font-size: 0.75rem; font-weight: bold; color: ${isSuzerain ? '#60a5fa' : '#94a3b8'};` }, suzTitle),
                ),
                h('div', { style: 'margin-bottom: 8px; font-size: 0.8rem; color: #94a3b8;' },
                    h('strong', null, 'Perk: '),
                    h('span', { style: 'color: #fbbf24;' }, perk.title),
                    ` (${perk.desc})`,
                ),
                h('div', { style: 'margin-bottom: 10px;' },
                    h('div', { style: 'display: flex; justify-content: space-between; font-size: 0.75rem; color: #cbd5e1; margin-bottom: 3px;' },
                        h('span', null, 'Player Influence: ', h('strong', { style: 'color: #60a5fa;' }, `${cs.playerInfluence}/100`)),
                        h('span', null, 'AI: ', h('strong', { style: 'color: #f87171;' }, `${cs.aiInfluence}/100`)),
                    ),
                    h('div', { style: 'height: 6px; background: #334155; border-radius: 3px; overflow: hidden; display: flex;' },
                        h('div', { style: `width: ${cs.playerInfluence}%; background: #3b82f6;` }),
                        h('div', { style: `width: ${cs.aiInfluence}%; background: #ef4444;` }),
                    ),
                ),
                h('div', { style: 'display: flex; gap: 6px;' },
                    h('button', {
                        className: 'primary-btn dip-tribute-gold',
                        style: 'padding: 5px 8px; font-size: 0.75rem; font-weight: bold; flex: 1;',
                        onClick: () => dipAction('cityStateGoldTribute', { actor: cs.id }),
                    }, '💰 Gift 100g (+25)'),
                    h('button', {
                        className: 'secondary-btn dip-tribute-mat',
                        style: 'padding: 5px 8px; font-size: 0.75rem; font-weight: bold; flex: 1;',
                        onClick: () => dipAction('cityStateMaterialTribute', { actor: cs.id }),
                    }, '🪵 Gift Mats (+25)'),
                ),
            ),
        );
    }

    diplomacyContentBody.replaceChildren(
        majorCard,
        h('h3', { style: 'margin: 0 0 10px 0; font-size: 1.15rem; color: #fbbf24; display: flex; align-items: center; gap: 6px;' },
            lucideIcon('crown'),
            ' Minor Neutral City-States & Fealty',
        ),
        h('div', { style: 'display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 12px;' }, ...csCards),
    );

    if (diplomacyContentBody) refreshIcons(diplomacyContentBody);
}

function openDiplomacyModal() {
    if (!diplomacyModal) return;
    game.audio.playUIClick();
    diplomacyModal.classList.remove('hidden');
    renderDiplomacyUI();
}

if (diplomacyToggleBtn) diplomacyToggleBtn.addEventListener('click', openDiplomacyModal);
if (diplomacyModalCloseBtn) diplomacyModalCloseBtn.addEventListener('click', () => {
    game.audio.playUIClick();
    if (diplomacyModal) diplomacyModal.classList.add('hidden');
});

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

/** Shows the result screen and saves progress; Game only reports the result. */
function showMatchResult(result: MatchEndResult) {
    const conquestBtn = document.getElementById('return-conquest-btn');
    if (conquestBtn) conquestBtn.style.display = result.isWorldConquestBattle ? 'block' : 'none';
    const menuBtn = document.getElementById('return-menu-btn');
    if (menuBtn) menuBtn.style.display = result.isWorldConquestBattle ? 'none' : 'block';

    const title = document.getElementById('game-over-title');
    const subtitle = document.getElementById('game-over-subtitle');
    if (result.outcome === 'Defeat') {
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

// --- Settings ---
const settingsModal = document.getElementById('settings-modal') as HTMLDivElement;
const settingsBtn = document.getElementById('settings-btn');
const pauseSettingsBtn = document.getElementById('pause-settings-btn');
const settingsCloseBtn = document.getElementById('settings-close-btn');

// Load saved settings
const savedSettings = readStoredJson<Record<string, any>>('rts_settings', {}, isPlainObject);
let showFps = savedSettings.showFps ?? false;
let isFullscreen = false;

function loadSettings() {
    const s = savedSettings;
    game.audio.masterVolume = (s.masterVolume ?? 100) / 100;
    game.audio.musicVolume = (s.musicVolume ?? 100) / 100;
    game.audio.sfxVolume = (s.sfxVolume ?? 100) / 100;
    game.voice.volume = (s.voiceVolume ?? 100) / 100;
    game.voice.enabled = s.voiceEnabled ?? true;
    game.audio.updateMusicVolume();
    
    (document.getElementById('master-volume') as HTMLInputElement).value = String(s.masterVolume ?? 100);
    (document.getElementById('music-volume') as HTMLInputElement).value = String(s.musicVolume ?? 100);
    (document.getElementById('sfx-volume') as HTMLInputElement).value = String(s.sfxVolume ?? 100);
    (document.getElementById('voice-volume') as HTMLInputElement).value = String(s.voiceVolume ?? 100);
    document.getElementById('master-volume-val')!.textContent = `${s.masterVolume ?? 100}%`;
    document.getElementById('music-volume-val')!.textContent = `${s.musicVolume ?? 100}%`;
    document.getElementById('sfx-volume-val')!.textContent = `${s.sfxVolume ?? 100}%`;
    document.getElementById('voice-volume-val')!.textContent = `${s.voiceVolume ?? 100}%`;
    
    const voiceToggle = document.getElementById('voice-toggle');
    if (voiceToggle) {
        voiceToggle.textContent = game.voice.enabled ? 'Enabled' : 'Muted';
        voiceToggle.style.backgroundColor = game.voice.enabled ? '#15803d' : '#b91c1c';
    }

    const fpsToggle = document.getElementById('fps-toggle')!;
    fpsToggle.textContent = showFps ? 'On' : 'Off';
    fpsToggle.style.backgroundColor = showFps ? '#15803d' : '#b91c1c';
    if (showFps) fpsCounter.classList.add('visible');
}
loadSettings();

function saveSettings() {
    const s = {
        masterVolume: Math.round(game.audio.masterVolume * 100),
        musicVolume: Math.round(game.audio.musicVolume * 100),
        sfxVolume: Math.round(game.audio.sfxVolume * 100),
        voiceVolume: Math.round(game.voice.volume * 100),
        voiceEnabled: game.voice.enabled,
        showFps,
    };
    localStorage.setItem('rts_settings', JSON.stringify(s));
}

function openSettings() {
    game.audio.playUIClick();
    settingsModal.classList.remove('hidden');
}
function closeSettings() {
    game.audio.playUIClick();
    settingsModal.classList.add('hidden');
    saveSettings();
}

if (settingsBtn) settingsBtn.addEventListener('click', openSettings);
if (spectatorSettingsBtn) spectatorSettingsBtn.addEventListener('click', openSettings);
if (pauseSettingsBtn) {
    pauseSettingsBtn.addEventListener('click', openSettings);
    pauseSettingsBtn.addEventListener('mouseenter', () => game.audio.playUIHover());
}
if (settingsCloseBtn) {
    settingsCloseBtn.addEventListener('click', closeSettings);
    settingsCloseBtn.addEventListener('mouseenter', () => game.audio.playUIHover());
}
const keybindsPanelEl = document.getElementById('keybinds-settings-panel');
if (keybindsPanelEl) {
    mountKeybindsPanel(keybindsPanelEl, game.keybinds, () => game.audio.playUIClick());
}

// Volume sliders
function wireSlider(id: string, valId: string, onChange: (v: number) => void) {
    const slider = document.getElementById(id) as HTMLInputElement;
    const valSpan = document.getElementById(valId)!;
    if (!slider) return;
    slider.addEventListener('input', () => {
        const v = parseInt(slider.value);
        valSpan.textContent = `${v}%`;
        onChange(v);
    });
}
wireSlider('master-volume', 'master-volume-val', (v) => {
    game.audio.masterVolume = v / 100;
    game.audio.updateMusicVolume();
});
wireSlider('music-volume', 'music-volume-val', (v) => {
    game.audio.musicVolume = v / 100;
    game.audio.updateMusicVolume();
});
wireSlider('sfx-volume', 'sfx-volume-val', (v) => {
    game.audio.sfxVolume = v / 100;
});
wireSlider('voice-volume', 'voice-volume-val', (v) => {
    game.voice.volume = v / 100;
});

// Voice toggle
const voiceToggle = document.getElementById('voice-toggle');
if (voiceToggle) {
    voiceToggle.addEventListener('click', () => {
        game.audio.playUIClick();
        game.voice.enabled = !game.voice.enabled;
        voiceToggle.textContent = game.voice.enabled ? 'Enabled' : 'Muted';
        voiceToggle.style.backgroundColor = game.voice.enabled ? '#15803d' : '#b91c1c';
        saveSettings();
    });
}

// Fullscreen toggle
const fullscreenToggle = document.getElementById('fullscreen-toggle')!;
if (fullscreenToggle) {
    fullscreenToggle.addEventListener('click', () => {
        game.audio.playUIClick();
        if (!document.fullscreenElement) {
            document.documentElement.requestFullscreen();
            fullscreenToggle.textContent = 'On';
            fullscreenToggle.style.backgroundColor = '#15803d';
        } else {
            document.exitFullscreen();
            fullscreenToggle.textContent = 'Off';
            fullscreenToggle.style.backgroundColor = '';
        }
    });
    document.addEventListener('fullscreenchange', () => {
        isFullscreen = !!document.fullscreenElement;
        fullscreenToggle.textContent = isFullscreen ? 'On' : 'Off';
        fullscreenToggle.style.backgroundColor = isFullscreen ? '#15803d' : '';
    });
}

// 3D graphics toggle (state persisted by RenderManager under 'iad_render3d')
const render3dToggle = document.getElementById('render3d-toggle');
if (render3dToggle) {
    const paint3d = (on: boolean) => {
        render3dToggle.textContent = on ? 'On' : 'Off';
        render3dToggle.style.backgroundColor = on ? '#15803d' : '#b91c1c';
    };
    let stored3d = true;
    try { stored3d = localStorage.getItem('iad_render3d') !== '0'; } catch { /* ignore */ }
    paint3d(stored3d);
    render3dToggle.addEventListener('click', () => {
        game.audio.playUIClick();
        const rm = game.renderManager;
        const target = !rm.is3DWanted;
        paint3d(target);
        void rm.set3DEnabled(target).then((active) => paint3d(active));
    });
}

// FPS toggle
const fpsToggle = document.getElementById('fps-toggle')!;
if (fpsToggle) {
    fpsToggle.addEventListener('click', () => {
        game.audio.playUIClick();
        showFps = !showFps;
        fpsToggle.textContent = showFps ? 'On' : 'Off';
        fpsToggle.style.backgroundColor = showFps ? '#15803d' : '#b91c1c';
        if (showFps) {
            fpsCounter.classList.add('visible');
        } else {
            fpsCounter.classList.remove('visible');
        }
        saveSettings();
    });
}

const layerToggleBtn = document.getElementById('layer-toggle-btn');
const layerToggleText = document.getElementById('layer-toggle-text');
if (layerToggleBtn) {
    layerToggleBtn.addEventListener('click', () => {
        game.audio.playUIClick();
        game.toggleViewLayer();
        updateUI();
    });
}


// Keyboard routing is consolidated via game.hotkeyRouter below (modal -> command-card -> gameplay -> global).


function formatTime(seconds: number): string {
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
}

const unitTypeNames = [
    'Fighter', 'Worker', 'Archer', 'Projectile', 'Tower', 'Base', 'Healer', 'Barracks', 'Cavalry', 'Blacksmith', 
    'Castle', 'Wall', 'Pikeman', 'Catapult', 'Explosive', 'King', 'Skeleton', 'Skeleton Archer', 'Zombie', 'Necromancer', 
    'Giant Zombie', 'Paladin', 'Cannon Tower', 'Magic Tower', 'Stormwing', 'Bone Dragon', 'Battering Ram', 'Carrion Cart', 
    'Mage', 'Siege Workshop', 'Lumber Mill', 'Gold Mine', 'Gate', 'Unknown33', 'Stormseer', 'Totem Wolf', 'Grave Knight', 'Rimecaller',
    'Corpse', 'Rooted Gold Mine', 'Forest Avatar', 'Moonstalker', 'Sylvan Archer', 'Briarkin', 'Bough Ballista',
    'Guard Tower', 'Shipyard', 'Battleship', 'Frigate', 'Transport Ship', 'Air Transport', 'Neutral Tavern', 'Hero Altar', 'Ironpaw Caskwarden', 'Shadow Ranger', 'Naval Cannonball',
    'Bone Galleon', 'Wraith Raider', 'Orc Juggernaut', 'Raider Skiff', 'Dragon Turtle', 'Glaive Clipper', 'Stoneshrike', 'Rime Drake', 'Ashwing Rider', 'Aether Skiff', 'Thornwing Rider', 'Twinmaw',
    'Stormwing Eyrie', 'Bestiary', 'Boneyard', 'Galewood Roost', 'Cursed Dock', 'Orc Shipyard', 'Elven Anchorage',
    'Keep', 'Stronghold', 'Fortress', 'Ossuary Halls', 'Ebon Sepulchre', 'Elder Bough', 'Evergrove Crown', 'Militia',
    'Jackalkin Warden', 'Forest Kobold', 'Wild Boar', 'Ogre Mage Creep', 'Rock Golem', 'Frost Wolf', 'Dragon Whelp', 'Fleshhulk Marauder', 'Sea Giant',
    'Mountain Titan', 'Dragon Broodmother', 'Sea Leviathan', 'Wellspring of Vigor', 'Wellspring of Aether', 'Gearling Merchant', 'Floating Sea Mine',
    'Naga Myrmidon', 'Ogre Mage', 'Gearling Sapper', 'Gearling Shredder', 'Mercenary Camp', 'Gearling Workshop', 'Clockwork Drone', 'Strategic Outpost',
    'Marketplace', 'Trade Caravan', 'Mystic Runeforge', 'Beast Kennel', 'Dire Wolf', 'Armored Bear', 'Frost Hawk', 'Shadow Panther', 'Sentry Ward',
    'Ancient Obelisk', 'Relic Vault', 'Cave Entrance', 'Tunnel Shaft', 'Glow-Crystals', 'Cave Crawler', 'Shadow Beholder', 'Magma Wurm',
    'Archangel of Light', 'Avatar of the Blood God', 'Frost Harbinger', 'Avatar of Aurelia',
    'Siege Tower', 'River Bridge', 'Cliff Crag',
    'Dawnfire Inquisitor', 'Arcane Golem', 'Iron Juggernaut', 'Void Soul-Eater', 'Plague Fleshhulk', 'Dread Knight', 'Druid of the Wild', 'Shadow Warden',
    'Floating Sky Citadel', 'Gearling Carpet Bomber', 'Anti-Air Flak Cannon', 'Paratrooper Commando',
    'Dwarven Tunnel-Borer', 'Earth Shaker Elemental', 'Subterranean Transit Tube',
    'Shadow Infiltrator', 'Master Saboteur', 'Shadow Guild',
    'Centaur Clan Stronghold', 'Gearling Free-City', 'Frost Troll Enclave',
    'Centaur Outrider', 'Gearling Rocketeer', 'Troll Ice-Berserker',
    'Pyre-Lord Ignis', 'Abyssal Kraken', "Xal'Keth Void Sovereign",
    'Crushing Tentacle', 'Voidling', 'Legendary Faction Flagship', 'Plundered Cargo Chest'
];

unitTypeNames[230] = 'Heavy Mortar Team';
unitTypeNames[231] = 'Gatling HMG Team';
unitTypeNames[232] = 'Anti-Armor Cannon Team';
unitTypeNames[233] = 'Abandoned Weapon Kit';
unitTypeNames[240] = 'Radar Sensor Tower';
unitTypeNames[241] = 'Mobile Radar Jammer';
unitTypeNames[245] = 'Granary';
unitTypeNames[246] = 'Wheat Farm';
unitTypeNames[247] = 'Bakery';
unitTypeNames[248] = 'Apple Orchard';
unitTypeNames[249] = 'Hop Farm';
unitTypeNames[250] = 'Brewery';
unitTypeNames[251] = 'Pitch Rig';
unitTypeNames[252] = 'Boiling Oil Pot';
unitTypeNames[253] = 'Working Drawbridge';
unitTypeNames[168] = 'Coastal Shore Cannon';
unitTypeNames[169] = 'Sunken Shipwreck';
unitTypeNames[254] = 'Pitch Tar Trap';
unitTypeNames[255] = 'Water Moat';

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

const UNIT_COLORS: Record<number, string> = {
    0: '#3b82f6', // Fighter
    1: '#eab308', // Worker
    2: '#10b981', // Archer
    6: '#ec4899', // Healer
    8: '#8b5cf6', // Cavalry
    12: '#6366f1', // Pikeman
    13: '#f97316', // Catapult
    15: '#e11d48', // King
    16: '#94a3b8', // Skeleton
    17: '#64748b', // Skeleton Archer
    18: '#15803d', // Zombie
    19: '#7e22ce', // Necromancer
    20: '#047857', // Giant Zombie
    21: '#fbbf24', // Paladin
    24: '#06b6d4', // Stormwing
    25: '#6b7280', // Bone Dragon
    26: '#a16207', // Battering Ram
    27: '#991b1b', // Carrion Cart
    28: '#a855f7', // Mage
    34: '#0284c7', // Stormseer
    35: '#38bdf8', // Totem Wolf
    36: '#4c1d95', // Grave Knight
    37: '#1e3a8a', // Rimecaller
    40: '#22c55e', // Forest Avatar
    41: '#14b8a6', // Moonstalker
    42: '#84cc16', // Sylvan Archer
    43: '#059669', // Briarkin
    44: '#d97706', // Bough Ballista
    45: '#60a5fa', // Guard Tower
    46: '#0284c7', // Shipyard
    47: '#1e40af', // Battleship
    48: '#38bdf8', // Frigate
    49: '#0ea5e9', // Transport Ship
    50: '#f59e0b', // Air Transport
    51: '#f59e0b', // Tavern
    52: '#fbbf24', // Altar
    53: '#d97706', // Caskwarden
    54: '#7c3aed', // Dark Ranger
    56: '#94a3b8', // Bone Galleon
    57: '#38bdf8', // Wraith Raider
    58: '#ea580c', // Orc Juggernaut
    59: '#f97316', // Raider Skiff
    60: '#059669', // Dragon Turtle
    61: '#10b981', // Glaive Clipper
    62: '#64748b', // Stoneshrike
    63: '#0284c7', // Rime Drake
    64: '#ca8a04', // Ashwing Rider
    65: '#eab308', // Aether Skiff
    66: '#14b8a6', // Thornwing Rider
    67: '#0d9488', // Twinmaw
    68: '#38bdf8', // Aviary
    69: '#f97316', // Bestiary
    70: '#7c3aed', // Boneyard
    71: '#10b981', // Galewood Roost
    72: '#64748b', // Cursed Dock
    73: '#dc2626', // Orc Shipyard
    74: '#059669', // Elven Anchorage
    75: '#3b82f6', // Keep
    76: '#ea580c', // Stronghold
    77: '#dc2626', // Fortress
    78: '#6d28d9', // Ossuary Halls
    79: '#312e81', // Ebon Sepulchre
    80: '#16a34a', // Elder Bough
    81: '#059669', // Evergrove Crown
    82: '#38bdf8', // Militia
    99: '#059669', // Naga Myrmidon
    100: '#3b82f6', // Ogre Mage
    101: '#ea580c', // Gearling Sapper
    102: '#d97706', // Gearling Shredder
    103: '#10b981', // Mercenary Camp
    104: '#f59e0b', // Gearling Workshop
    105: '#94a3b8', // Clockwork Drone
    106: '#fbbf24', // Strategic Outpost
    107: '#f59e0b', // Marketplace
    108: '#fbbf24', // Trade Caravan
    109: '#8b5cf6', // Mystic Runeforge
    110: '#15803d', // Beast Kennel
    111: '#94a3b8', // Dire Wolf
    112: '#78350f', // Armored Bear
    113: '#38bdf8', // Frost Hawk
    114: '#1e1b4b', // Shadow Panther
    115: '#38bdf8', // Sentry Ward
    143: '#d97706', // Tunnel Borer
    144: '#78350f', // Earth Shaker
    145: '#0284c7', // Transit Tube
    146: '#475569', // Shadow Infiltrator
    147: '#d97706', // Master Saboteur
    148: '#334155', // Shadow Guild
    149: '#d97706', // Centaur Clan Stronghold
    150: '#84cc16', // Gearling Free-City
    151: '#38bdf8', // Frost Troll Enclave
    152: '#f59e0b', // Centaur Outrider
    153: '#84cc16', // Gearling Rocketeer
    154: '#38bdf8', // Troll Ice-Berserker
    155: '#ef4444', // Pyre-Lord Ignis
    156: '#06b6d4', // Abyssal Kraken
    157: '#a855f7', // Xal'Keth Void Sovereign
    158: '#0891b2', // Crushing Tentacle
    159: '#9333ea', // Voidling
    160: '#f59e0b', // Legendary Faction Flagship
    161: '#fbbf24', // Plundered Cargo Chest
    168: '#d97706', // Coastal Shore Cannon
    169: '#b45309'  // Sunken Shipwreck
};

function renderSpectatorArmy(barEl: HTMLElement, pillsEl: HTMLElement, breakdown: { counts: Record<number, number>, total: number }) {
    if (breakdown.total === 0) {
        barEl.replaceChildren(h('div', { style: 'width: 100%; height: 100%; background: #374151;' }));
        pillsEl.replaceChildren(h('span', { style: 'font-size: 0.75rem; color: #9ca3af;' }, 'No units'));
        return;
    }

    const barSegs: HTMLElement[] = [];
    const pillEls: HTMLElement[] = [];

    for (const [uTypeStr, count] of Object.entries(breakdown.counts)) {
        const uType = parseInt(uTypeStr);
        const name = unitTypeNames[uType] || `Unit #${uType}`;
        const pct = (count / breakdown.total) * 100;
        const color = UNIT_COLORS[uType] || '#9ca3af';

        barSegs.push(h('div', {
            className: 'spec-bar-seg',
            style: `width: ${pct}%; background-color: ${color};`,
            title: `${name}: ${count}`,
        }));
        pillEls.push(h('span', {
            className: 'spec-unit-pill',
            style: `border-left: 3px solid ${color};`,
        }, `${count}x ${name}`));
    }

    barEl.replaceChildren(...barSegs);
    pillsEl.replaceChildren(...pillEls);
}

function updateSpectatorUI(isNight: boolean, progress: number) {
    spectatorTimeDisplay.textContent = formatTime(game.gameTime);
    spectatorBlueName.textContent = `BLUE: ${game.playerFaction}`;
    spectatorRedName.textContent = `RED: ${game.aiFaction}`;

    if (isNight) {
        if (spectatorDayNightText.textContent !== 'Night') {
            spectatorDayNightText.textContent = 'Night';
            spectatorDayIcon.style.display = 'none';
            spectatorNightIcon.style.display = 'inline-block';
            spectatorDayNightProgress.style.background = '#8b5cf6';
        }
    } else {
        if (spectatorDayNightText.textContent !== 'Day') {
            spectatorDayNightText.textContent = 'Day';
            spectatorDayIcon.style.display = 'inline-block';
            spectatorNightIcon.style.display = 'none';
            spectatorDayNightProgress.style.background = '#f59e0b';
        }
    }
    spectatorDayNightProgress.style.width = `${progress}%`;

    // Blue Faction
    specBlueTitle.textContent = `Blue (${game.playerFaction})`;
    specBlueWave.textContent = `Wave ${game.playerAIDirector?.currentWave ?? 1}`;
    specBlueSupply.textContent = `Supply: ${game.getPopulation(0)}/${game.getMaxPopulation(0)}`;
    specBlueGold.textContent = Math.floor(game.resources).toString();
    specBlueWood.textContent = Math.floor(game.wood).toString();
    specBlueStone.textContent = Math.floor(game.stone).toString();
    specBlueFood.textContent = Math.floor(game.food).toString();
    specBlueKills.textContent = `⚔️ Kills: ${game.killsBlue}`;
    specBlueLosses.textContent = `💀 Losses: ${game.lossesBlue}`;

    // Red Faction
    specRedTitle.textContent = `Red (${game.aiFaction})`;
    specRedWave.textContent = `Wave ${game.aiDirector.currentWave}`;
    specRedSupply.textContent = `Supply: ${game.getPopulation(1)}/${game.getMaxPopulation(1)}`;
    specRedGold.textContent = Math.floor(game.aiResources).toString();
    specRedWood.textContent = Math.floor(game.aiWood).toString();
    specRedStone.textContent = Math.floor(game.aiStone).toString();
    specRedFood.textContent = Math.floor(game.aiFood).toString();
    specRedKills.textContent = `⚔️ Kills: ${game.killsRed}`;
    specRedLosses.textContent = `💀 Losses: ${game.lossesRed}`;

    // Army breakdowns
    const blueBreakdown = game.getFactionUnitBreakdown(0);
    const redBreakdown = game.getFactionUnitBreakdown(1);
    renderSpectatorArmy(specBlueArmyBar, specBluePills, blueBreakdown);
    renderSpectatorArmy(specRedArmyBar, specRedPills, redBreakdown);
}

// Recipe Book Modal Elements & Logic
const recipeBookModal = document.getElementById('recipe-book-modal') as HTMLElement;
const recipeBookList = document.getElementById('recipe-book-list') as HTMLElement;
const recipeBookBtn = document.getElementById('recipe-book-btn') as HTMLElement;
const recipeModalCloseBtn = document.getElementById('recipe-modal-close-btn') as HTMLElement;
const recipeModalDoneBtn = document.getElementById('recipe-modal-done-btn') as HTMLElement;

function openRecipeBookModal() {
    if (!recipeBookModal || !recipeBookList) return;
    game.audio.playUIClick();
    recipeBookModal.classList.remove('hidden');

    // Find selected hero or primary player hero
    let activeHeroId = -1;
    const activeCount = ActiveEntities.count;
    const activeDense = ActiveEntities.dense;
    for (let k = 0; k < activeCount; k++) {
        const i = activeDense[k];
        if ((Masks[i] & ComponentMask.Selected) !== 0 && Selected[i] === 1 && Faction[i] === game.localPlayerIndex && game.heroManager.isHero(i)) {
            activeHeroId = i;
            break;
        }
    }
    if (activeHeroId === -1) {
        for (let k = 0; k < activeCount; k++) {
            const i = activeDense[k];
            if (Faction[i] === game.localPlayerIndex && game.heroManager.isHero(i) && Combat.hp[i] > 0) {
                activeHeroId = i;
                break;
            }
        }
    }

    const heroInv = activeHeroId !== -1 ? game.heroManager.getInventory(activeHeroId) : [];
    const heroItemIds = heroInv.filter(Boolean).map(s => s!.itemId);

    const recipeCards: HTMLElement[] = [];
    for (const rec of RECIPES) {
        const targetDef = ITEM_DATABASE[rec.resultId];
        if (!targetDef) continue;

        const hasAllIngredients = rec.ingredients.every((reqId: string) => heroItemIds.includes(reqId));
        const targetHex = `#${targetDef.color.toString(16).padStart(6, '0')}`;

        const ingChildren: HTMLElement[] = [
            h('span', { style: 'font-size: 0.8rem; color: #fbbf24; font-weight: bold;' }, 'Ingredients:'),
        ];
        rec.ingredients.forEach((reqId: string, idx: number) => {
            if (idx > 0) {
                ingChildren.push(h('span', { style: 'color:#9ca3af; font-size:0.8rem;' }, '+'));
            }
            const ingDef = ITEM_DATABASE[reqId];
            const hasIng = heroItemIds.includes(reqId);
            ingChildren.push(
                h('div', {
                    style: `display: flex; align-items: center; gap: 4px; background: ${hasIng ? 'rgba(16,185,129,0.2)' : 'rgba(239,68,68,0.1)'}; border: 1px solid ${hasIng ? '#10b981' : '#ef4444'}; padding: 3px 8px; border-radius: 4px; font-size: 0.75rem; color: ${hasIng ? '#34d399' : '#fca5a5'};`,
                },
                    lucideIcon(ingDef?.icon || 'sparkles', 'width: 14px; height: 14px;'),
                    h('span', null, ingDef?.name || reqId),
                    hasIng ? ' ✓' : ' ✕',
                ),
            );
        });

        recipeCards.push(
            h('div', {
                style: `background: rgba(0,0,0,0.5); border: 1px solid ${hasAllIngredients ? '#fbbf24' : 'rgba(255,255,255,0.1)'}; border-radius: 8px; padding: 14px; display: flex; flex-direction: column; gap: 10px;`,
            },
                h('div', { style: 'display: flex; justify-content: space-between; align-items: flex-start;' },
                    h('div', { style: 'display: flex; align-items: center; gap: 10px;' },
                        h('div', { style: `width: 38px; height: 38px; background: rgba(0,0,0,0.6); border: 2px solid ${targetHex}; border-radius: 6px; display: flex; align-items: center; justify-content: center;` },
                            lucideIcon(targetDef.icon, `color: ${targetHex}; width: 22px; height: 22px;`),
                        ),
                        h('div', null,
                            h('div', { style: 'font-weight: bold; font-size: 1.1rem; color: #f3f4f6;' }, targetDef.name),
                            h('div', { style: 'font-size: 0.8rem; color: #9ca3af;' }, targetDef.description),
                        ),
                    ),
                    hasAllIngredients
                        ? h('span', { style: 'background: #10b981; color: #fff; font-size: 0.75rem; font-weight: bold; padding: 3px 8px; border-radius: 4px;' }, 'READY TO CRAFT')
                        : h('span', { style: 'background: #4b5563; color: #d1d5db; font-size: 0.75rem; padding: 3px 8px; border-radius: 4px;' }, 'COMPONENTS NEEDED'),
                ),
                h('div', { style: 'display: flex; align-items: center; gap: 8px; flex-wrap: wrap; background: rgba(0,0,0,0.3); padding: 8px 12px; border-radius: 6px;' }, ...ingChildren),
                hasAllIngredients && activeHeroId !== -1
                    ? h('div', { style: 'display: flex; justify-content: flex-end;' },
                        h('button', {
                            className: 'primary-btn synthesize-btn',
                            style: 'background: #f59e0b; padding: 6px 16px; font-size: 0.85rem; font-weight: bold;',
                            onClick: () => {
                                game.audio.playUIClick();
                                game.heroManager.checkAndPerformSynthesis(activeHeroId);
                                openRecipeBookModal();
                            },
                        }, 'Auto-Synthesize Now'),
                    )
                    : null,
            ),
        );
    }

    recipeBookList.replaceChildren(...recipeCards);

    if (recipeBookModal) refreshIcons(recipeBookModal);
}

if (recipeBookBtn) recipeBookBtn.addEventListener('click', openRecipeBookModal);
if (recipeModalCloseBtn) recipeModalCloseBtn.addEventListener('click', () => { game.audio.playUIClick(); recipeBookModal?.classList.add('hidden'); });
if (recipeModalDoneBtn) recipeModalDoneBtn.addEventListener('click', () => { game.audio.playUIClick(); recipeBookModal?.classList.add('hidden'); });

const commandBuilder = new CommandBuilder({ openHeroSheetModal, openExchangeModal: () => stockMarketModal.open(), openDoctrineModal, openRecipeBookModal, updateUI: () => updateUI() });

/**
 * Single UI render pass. Safe to call any number of times: it never schedules
 * frames itself — only uiLoop() does, so ad-hoc refreshes (Tab, clicks,
 * command callbacks) can no longer stack extra requestAnimationFrame loops.
 */
function updateUI() {
    if (!game.isPlaying || game.isGameOver) {
        gameUi.classList.add('hidden');
        spectatorTopBar.classList.add('hidden');
        spectatorDashboard.classList.add('hidden');
        return;
    }
    gameUi.classList.remove('hidden');


    const cycleLength = 120;
    const timeInCycle = game.gameTime % cycleLength;
    const isNight = timeInCycle > 60;
    const progress = isNight ? ((timeInCycle - 60) / 60) * 100 : (timeInCycle / 60) * 100;

    if (game.isAIVsAI) {
        playerTopBar.classList.add('hidden');
        spectatorTopBar.classList.remove('hidden');
        playerBottomContent.classList.add('hidden');
        spectatorDashboard.classList.remove('hidden');
        controlGroupsBar.classList.add('hidden');
        updateSpectatorUI(isNight, progress);
        return;
    } else {
        playerTopBar.classList.remove('hidden');
        spectatorTopBar.classList.add('hidden');
        playerBottomContent.classList.remove('hidden');
        spectatorDashboard.classList.add('hidden');
        controlGroupsBar.classList.remove('hidden');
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
            else if (obj.type === 'Survive') objectiveDisplay.textContent = `Survive: ${formatTime(Math.max(0, (obj.targetTime || 0) - game.gameTime))}`;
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
    stockMarketModal,
    heroSheetModal,
    commanderHUD,
    dynasticAgeModal,
    techTreeModal,
    skirmishLobbyModal,
    castleLifeModal,
    weatherForecastModal,
    elementModalAdapter(() => document.getElementById('settings-modal'), () => closeSettings())
];

const modalFocusTrap = new ModalFocusTrap();
attachModalFocusObservers([
    settingsModal,
    diplomacyModal,
    objectivesModal,
    recipeBookModal,
    pauseMenu,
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
            if (showFps) fpsCounter.textContent = `FPS: ${fpsFrames}`;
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






