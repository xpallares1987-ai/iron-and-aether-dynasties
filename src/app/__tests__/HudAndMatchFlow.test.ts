import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createHudOrchestrator } from '../HudOrchestrator';
import { createMatchFlowController, MATCH_SPEED_LEVELS } from '../MatchFlowController';
import { TowerDefenseState, SuperweaponState } from '../../ecs/Components';
import { CELESTIAL_EVENT_INFO } from '../../celestial/CelestialManager';
import { WEATHER_INFO } from '../../weather/WeatherManager';

import {
    FakeElement,
    createFakeDocument as makeFakeDocument,
} from '../../test-utils/fakeDom';

function makeFakeGame(overrides: Record<string, any> = {}): any {
    return {
        isPlaying: true,
        isGameOver: false,
        isPaused: false,
        isMultiplayer: false,
        localPlayerIndex: 0,
        gameSpeed: 1,
        gameTime: 95,
        killsBlue: 12,
        killsRed: 4,
        interactionMode: 'Select',
        currentViewLayer: 0,
        favor: 300,
        maxFavor: 500,
        resources: 250,
        playerFaction: 'Humans',
        currentScenario: { id: 'skirmish_plains', campaign: 'Skirmish', unlocks: [] },
        lastFinishedReplay: null,
        camera: { x: 0, y: 0, scale: 1 },
        lockstepController: { isMultiplayerActive: false },
        audio: {
            playUIClick: vi.fn(),
            playUIHover: vi.fn(),
            playAchievementChime: vi.fn(),
            toggleMusicMute: vi.fn(),
            isMusicMuted: false,
            currentIntensityLevel: 'Calm',
        },
        renderManager: { addMinimapPing: vi.fn() },
        weatherManager: {
            currentWeather: 'Clear',
            nextWeather: 'Rain',
            durationRemaining: 60,
            totalDuration: 120,
            windAngle: 0,
            windStrength: 0.2,
            isStormSurgeActive: false,
            isThawWarning: false,
            getForecastTimeline: () => [
                { slot: 'now', weather: 'Clear', info: WEATHER_INFO.Clear, durationSecs: 60, etaSecs: 0, progressPct: 50 },
                { slot: 'next', weather: 'Rain', info: WEATHER_INFO.Rain, durationSecs: 90, etaSecs: 60, progressPct: 0 },
                { slot: 'outlook', weather: 'Clear', info: WEATHER_INFO.Clear, durationSecs: 120, etaSecs: 150, progressPct: 0 },
            ],
        },
        heroManager: {
            getHeroesByFaction: () => [],
            getFallenHeroes: () => [],
        },
        bossManager: { getActiveBossSummaries: () => [] },
        ageManager: {
            getCurrentAge: () => 1,
            getAgeName: () => 'Age I',
            getNextAgeCost: () => null,
            canAdvanceAge: () => false,
            isAdvancing: () => false,
            getAdvanceProgress: () => 0,
            getBuiltLandmarks: () => [],
        },
        tradeManager: {
            getActiveRouteCount: () => 0,
            getTotalTradeGoldPerMin: () => 0,
            getActiveCaravanPositions: () => [],
        },
        cityStateManager: {
            getAllCityStates: () => [],
            getActiveExtortionDemand: () => null,
        },
        powerManager: {
            getPowerSummary: () => ({
                produced: 20,
                consumed: 10,
                net: 10,
                ratio: 2.0,
                status: 'Optimal',
                isLowPower: false,
                isOverdriveActive: false,
                overdriveRemaining: 0,
                overdriveCooldown: 0,
                radarOnline: true,
                satelliteScanCooldown: 0,
            }),
        },
        superweaponManager: {
            activeTargetingFaction: -1,
            startTargeting: vi.fn(),
            cancelTargeting: vi.fn(),
            getSuperweaponSummary: () => ({
                hasSuperweapon: false,
                structureId: -1,
                type: 0,
                name: 'None',
                isReady: false,
                chargeRemaining: 0,
                chargeDuration: 300,
                chargePct: 0,
                isTargeting: false,
                enemyWarnings: [],
            }),
        },
        castleManager: {
            FEAST_COST_GOLD: 60,
            getStrongholdSummary: () => ({
                popularity: 72,
                tier: 'Stable',
                economySpeedMultiplier: 1.0,
                moraleBonusPct: 0,
                breakdown: { base: 50, rations: 0, diversity: 12, ale: 10, taxes: 0, feast: 0, total: 72 },
                rationLevel: 2,
                taxRate: 0,
                aleConsumption: 1,
                stock: { bread: 10, apples: 5, meat: 5, ale: 5, pitch: 5, totalFood: 20, foodVarietyCount: 3 },
                feastRemaining: 0,
                feastCooldown: 0,
                wallCount: 2,
                damagedWalls: 0,
                gateCount: 1,
                barredGates: 0,
                drawbridgeCount: 0,
                raisedDrawbridges: 0,
                mountedArchers: 0,
                oilPotCount: 0,
                readyOilPots: 0,
                pitchTrapCount: 0,
                activeInfernos: 0,
                isLockdownActive: false,
                siegeAlertActive: false,
                firstDamagedFortPos: null,
            }),
        },
        celestialManager: {
            getCelestialSummary: () => ({
                dayCount: 1,
                timeOfDay: 40,
                phase: 'Dawn',
                isDay: true,
                season: 'Spring',
                seasonRemaining: 140,
                isRiverFrozen: false,
                currentEvent: 'None',
                eventRemaining: 0,
                activeEventMeta: CELESTIAL_EVENT_INFO.None,
                upcomingEvent: 'LunarConjunction',
                upcomingEventMeta: CELESTIAL_EVENT_INFO.LunarConjunction,
                nextOmenIn: 55,
                factionPassive: { title: 'Sunlight Discipline', detail: '+2 HP/s daylight regen active', active: true },
                favor: 300,
                maxFavor: 500,
                omenCooldown: 0,
                boonOfferingCooldown: 0,
            }),
        },
        boonManager: {
            openDraft: vi.fn(),
            getBoonSummary: () => ({
                totalStacks: 1,
                uniqueCount: 1,
                synergyTier: 'Resonant',
                favorRegenPerSec: 0.5,
                rerollsRemaining: 1,
                isDraftOpen: false,
                activeList: [],
            }),
        },
        navalManager: {
            getNavalSummary: () => ({
                totalShips: 2,
                flagshipCount: 1,
                flagshipReadyCount: 1,
                primaryFlagshipId: 10,
                primaryFlagshipPos: { x: 400, y: 400 },
                primaryFlagshipCd: 0,
                warGalleonCount: 1,
                bombardGalleassCount: 0,
                readyBombardCount: 0,
                transportCount: 0,
                embarkedTroopsCount: 0,
                pendingLandingsCount: 0,
                loadedTransportId: -1,
                loadedTransportPos: null,
                scoutSkiffCount: 0,
                readyBroadsideCount: 2,
                activeSonarCount: 0,
                readySonarCount: 2,
                seaMineCount: 0,
                dockCount: 1,
                avgSailIntegrityPct: 100,
                salvageableWreckCount: 0,
                nearestWreckPos: null,
                maelstromCount: 0,
                primaryFleetId: 10,
                primaryFleetPos: { x: 400, y: 400 },
            }),
        },
        combatManager: {
            getAerialSummary: () => ({
                skyCitadelCount: 1,
                readyBroadsideCitadels: 1,
                readyParatrooperCitadels: 1,
                primaryCitadelId: 20,
                primaryCitadelPos: { x: 500, y: 500 },
                carpetBomberCount: 0,
                activeBombingRuns: 0,
                primaryBomberId: -1,
                primaryBomberPos: null,
                flakCannonCount: 0,
            }),
            getSubterraneanSummary: () => ({
                borerCount: 1,
                burrowedBorerCount: 0,
                primaryBorerId: 30,
                primaryBorerPos: { x: 600, y: 600 },
                earthShakerCount: 1,
                readyFissureCount: 1,
                primaryShakerId: 31,
                primaryShakerPos: { x: 620, y: 600 },
                transitTubeCount: 0,
                garrisonedTroopsCount: 0,
                loadedTubeId: -1,
                loadedTubePos: null,
            }),
            getCovertOpsSummary: () => ({
                shadowGuildCount: 1,
                primaryGuildPos: { x: 200, y: 200 },
                infiltratorCount: 1,
                disguisedCount: 1,
                unmaskedCount: 0,
                firstUnmaskedId: -1,
                firstUnmaskedPos: null,
                primaryInfiltratorId: 40,
                primaryInfiltratorPos: { x: 700, y: 700 },
                saboteurCount: 0,
                primarySaboteurId: -1,
                primarySaboteurPos: null,
                readySiphonCount: 1,
                readyPoisonCount: 0,
                readySatchelCount: 0,
                readySabotageCount: 0,
                readyBribeCount: 0,
                activeFriendlySatchels: 0,
                nextFriendlySatchelTimer: 0,
                incomingEnemySatchels: 0,
                nearestEnemySatchelTimer: 0,
                nearestEnemySatchelPos: null,
                activePoisonedBuildings: 0,
                researchedTechs: {
                    nightVision: false,
                    silencedDaggers: false,
                    forgedDocuments: false,
                    smokeBombs: false,
                },
                researchedCount: 0,
            }),
        },
        tdManager: { sendNextWaveEarly: vi.fn() },
        replayManager: { createLiveSnapshot: vi.fn(() => null) },
        replayViewer: { isActive: false, startPlayback: vi.fn(), startPlaybackAt: vi.fn() },
        requestUiAction: vi.fn(),
        requestHeroAbilityForEntity: vi.fn(),
        requestUseItem: vi.fn(),
        setPaused(paused: boolean) { this.isPaused = paused; },
        quitToMenu: vi.fn(),
        startGame: vi.fn(),
        ...overrides,
    };
}

describe('HudOrchestrator and MatchFlowController', () => {
    const origDocument = globalThis.document;

    beforeEach(() => {
        TowerDefenseState.isTDMode = false;
        SuperweaponState.structureEntityId[0] = -1;
    });

    afterEach(() => {
        (globalThis as any).document = origDocument;
    });

    it('HudOrchestrator manages all 6 floating HUDs, wires CelestialBoonHUD miracles, and updates TD/Superweapon topbars', () => {
        const { doc, body, byId } = makeFakeDocument([
            'td-arcade-topbar',
            'td-wave-num',
            'td-lives-num',
            'td-timer-num',
            'td-next-type',
            'td-send-early-btn',
            'superweapon-topbar-widget',
            'superweapon-hud-title',
            'superweapon-hud-timer',
            'superweapon-launch-btn',
        ]);
        (globalThis as any).document = doc;

        const game = makeFakeGame();
        const onRequestUiUpdate = vi.fn();

        const openHallOfValorModal = vi.fn();

        const orch = createHudOrchestrator({
            game,
            onRequestUiUpdate,
            openWeatherForecastModal: vi.fn(),
            openHeroSheetModal: vi.fn(),
            openAgeModal: vi.fn(),
            openDiplomacyModal: vi.fn(),
            openMarketModal: vi.fn(),
            openCastleModal: vi.fn(),
            openHallOfValorModal,
            doc: doc as unknown as Document,
            win: { innerWidth: 1280, innerHeight: 720 },
            mountTo: body as unknown as HTMLElement,
        });

        orch.updateFloatingHuds(true);
        expect(orch.huds.celestialBoonHud.isVisible()).toBe(true);
        expect(orch.huds.strongholdCommandHud.isVisible()).toBe(true);
        expect(orch.huds.admiraltyCovertHud.isVisible()).toBe(true);

        const cbhRoot = orch.huds.celestialBoonHud.root as unknown as FakeElement;
        cbhRoot.findByAttr('data-cbh-action', 'invoke-blessing')?.click();
        expect(game.requestUiAction).toHaveBeenCalledWith('invokeFactionBlessing');

        cbhRoot.findByAttr('data-cbh-action', 'toggle-wrath')?.click();
        expect(game.interactionMode).toBe('InvokeCelestialWrath');
        cbhRoot.findByAttr('data-cbh-action', 'toggle-wrath')?.click();
        expect(game.interactionMode).toBe('Select');

        cbhRoot.findByAttr('data-cbh-action', 'invoke-omen')?.click();
        expect(game.requestUiAction).toHaveBeenCalledWith('invokeAstralOmen');

        cbhRoot.findByAttr('data-cbh-action', 'invoke-boon')?.click();
        expect(game.requestUiAction).toHaveBeenCalledWith('invokeBoonOffering');

        // Admiralty & Covert Ops HUD lockstep action wiring
        const achRoot = orch.huds.admiraltyCovertHud.root as unknown as FakeElement;
        achRoot.findByAttr('data-ach-action', 'fleet-broadside')?.click();
        expect(game.requestUiAction).toHaveBeenCalledWith('fleetBroadsideSalvo');
        achRoot.findByAttr('data-ach-action', 'fleet-sonar')?.click();
        expect(game.requestUiAction).toHaveBeenCalledWith('fleetSonarSweep');
        achRoot.findByAttr('data-ach-tab', 'airdeep')?.click();
        achRoot.findByAttr('data-ach-action', 'aerial-broadside')?.click();
        expect(game.requestUiAction).toHaveBeenCalledWith('aerialBroadsideBarrage');
        achRoot.findByAttr('data-ach-tab', 'covert')?.click();
        achRoot.findByAttr('data-ach-action', 'opportunistic-ops')?.click();
        expect(game.requestUiAction).toHaveBeenCalledWith('executeOpportunisticSpyOps');

        // TD Topbar update
        TowerDefenseState.isTDMode = true;
        TowerDefenseState.currentWave = 2;
        TowerDefenseState.maxWaves = 10;
        TowerDefenseState.lives = 18;
        TowerDefenseState.maxLives = 20;
        TowerDefenseState.waveTimer = 14.2;
        orch.updateTDTopBar();
        expect(byId.get('td-arcade-topbar')!.classList.contains('hidden')).toBe(false);
        expect(byId.get('td-wave-num')!.textContent).toBe('2/10');
        expect(byId.get('td-timer-num')!.textContent).toBe('15s');

        // Superweapon Topbar update
        SuperweaponState.structureEntityId[0] = 42;
        SuperweaponState.superweaponType[0] = 1;
        SuperweaponState.isReady[0] = 1;
        orch.updateSuperweaponTopBar();
        expect(byId.get('superweapon-topbar-widget')!.classList.contains('hidden')).toBe(false);
        expect(byId.get('superweapon-hud-timer')!.textContent).toBe('READY TO LAUNCH!');

        // Achievement toast notification triggers when hitting 100 kills and 1,000 gold
        game.killsBlue = 100;
        game.resources = 1000;
        orch.updateFloatingHuds(true);
        expect(orch.achievementManager.isUnlocked('centurion')).toBe(true);
        expect(orch.achievementManager.isUnlocked('royal_treasury')).toBe(true);
        expect(orch.huds.achievementToastHud.getActiveCount()).toBeGreaterThan(0);
        expect(game.audio.playAchievementChime).toHaveBeenCalled();

        // Clicking an active achievement toast opens Hall of Valor focused on that achievement
        const toastRoot = orch.huds.achievementToastHud.root as unknown as FakeElement;
        const firstActiveId = orch.huds.achievementToastHud.getActiveIds()[0];
        toastRoot.findByAttr('data-atoast-id', firstActiveId)?.click();
        expect(openHallOfValorModal).toHaveBeenCalledWith(firstActiveId);

        orch.hideFloatingHuds();
        expect(orch.huds.celestialBoonHud.isVisible()).toBe(false);
        expect(orch.huds.strongholdCommandHud.isVisible()).toBe(false);
        expect(orch.huds.admiraltyCovertHud.isVisible()).toBe(false);
        expect(orch.huds.achievementToastHud.isVisible()).toBe(false);
        expect(orch.huds.achievementToastHud.getActiveCount()).toBe(0);

        orch.destroy();
    });

    it('MatchFlowController handles pause, speed steps, victory rendering, quit to menu, and solo vs multiplayer restart', () => {
        const { doc, byId } = makeFakeDocument([
            'main-menu',
            'pause-menu',
            'game-over-screen',
            'game-over-title',
            'game-over-subtitle',
            'post-match-scoreboard',
            'return-conquest-btn',
            'return-menu-btn',
            'restart-game-btn',
            'watch-replay-btn',
            'download-replay-btn',
            'pause-btn',
            'spectator-pause-btn',
            'speed-btn',
            'spectator-speed-btn',
            'resume-btn',
            'quit-menu-btn',
        ]);
        (globalThis as any).document = doc;

        const game = makeFakeGame();
        const hideFloatingHuds = vi.fn();
        const onRenderCampaignScenarios = vi.fn();
        const recordVictory = vi.fn();
        const saveLeaderboardEntry = vi.fn();
        const tournamentController = {
            handleMatchEnded: vi.fn(() => ({ wasTournamentMatch: false })),
            handleQuitToMenu: vi.fn(),
        };

        const flow = createMatchFlowController({
            game,
            tournamentController,
            mainMenuEl: byId.get('main-menu') as unknown as HTMLElement,
            hideFloatingHuds,
            onRenderCampaignScenarios,
            doc: doc as unknown as Document,
            recordVictory,
            saveLeaderboardEntry,
        });

        // Pause & Speed controls
        flow.togglePause();
        expect(game.isPaused).toBe(true);
        expect(byId.get('pause-btn')!.title).toBe('Play (Space)');

        flow.stepSpeed(1);
        expect(game.gameSpeed).toBe(MATCH_SPEED_LEVELS[1]);
        expect(byId.get('speed-btn')!.textContent).toBe('▶▶ 2x');
        flow.cycleSpeed();
        expect(game.gameSpeed).toBe(MATCH_SPEED_LEVELS[2]);
        flow.stepSpeed(-1);
        expect(flow.getSpeedIndex()).toBe(1);

        // Victory screen rendering & leaderboard persistence
        flow.showMatchResult({
            outcome: 'Victory',
            scenarioId: 'humans_ch1',
            scenarioSubtitle: 'Dawn over Ironspire',
            endReason: 'Citadel Secured',
            stars: 3,
            gameTime: 185,
            kills: 42,
            losses: 6,
            gold: 1200,
            wave: 4,
            isWorldConquestBattle: false,
        } as any);

        expect(byId.get('game-over-title')!.textContent).toBe('VICTORY');
        expect(byId.get('game-over-subtitle')!.textContent).toContain('⭐⭐⭐');
        expect(byId.get('game-over-screen')!.classList.contains('hidden')).toBe(false);
        expect(recordVictory).toHaveBeenCalledWith('humans_ch1', 3);
        expect(saveLeaderboardEntry).toHaveBeenCalledTimes(1);

        // Quit to menu hides floating HUDs and reveals main menu
        byId.get('main-menu')!.classList.add('hidden');
        flow.quitToMainMenu();
        expect(tournamentController.handleQuitToMenu).toHaveBeenCalledTimes(1);
        expect(hideFloatingHuds).toHaveBeenCalledTimes(1);
        expect(game.quitToMenu).toHaveBeenCalledTimes(1);
        expect(byId.get('main-menu')!.classList.contains('hidden')).toBe(false);
        expect(onRenderCampaignScenarios).toHaveBeenCalledTimes(1);

        // Restart in solo mode calls startGame; in multiplayer falls back to menu
        game.startGame.mockClear();
        flow.restartCurrentScenario();
        expect(game.startGame).toHaveBeenCalledTimes(1);

        game.startGame.mockClear();
        game.isMultiplayer = true;
        flow.restartCurrentScenario();
        expect(game.startGame).not.toHaveBeenCalled();
    });
});
