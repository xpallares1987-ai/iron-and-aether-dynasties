import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { AchievementManager } from '../../achievements/AchievementManager';
import { ACHIEVEMENT_CATALOG } from '../../achievements/AchievementCatalog';
import { HallOfValorModal, filterHallOfValorEntries } from '../../ui/modals/HallOfValorModal';
import { createMenuAndModalController } from '../MenuAndModalController';

import {
    FakeElement,
    createFakeDocument as makeFakeDocument,
    createFakeStorage as makeFakeStorage,
} from '../../test-utils/fakeDom';

function makeMinimalGame(overrides: Record<string, any> = {}): any {
    return {
        isPlaying: false,
        isGameOver: false,
        isPaused: false,
        localPlayerIndex: 0,
        playerFaction: 'Humans',
        killsBlue: 0,
        killsRed: 0,
        resources: 0,
        gameTime: 0,
        audio: {
            playUIClick: vi.fn(),
            playUIHover: vi.fn(),
            playCodexPageTurn: vi.fn(),
            startCodexAmbience: vi.fn(),
            stopCodexAmbience: vi.fn(),
            setCodexAmbienceMuted: vi.fn(),
            isCodexAmbienceMuted: false,
        },
        startGame: vi.fn(),
        loadSavedMatch: vi.fn(() => false),
        ageManager: {
            getCurrentAge: () => 1,
            getAgeName: () => 'Age I',
            getNextAgeCost: () => null,
            canAdvanceAge: () => false,
            isAdvancing: () => false,
            getAdvanceProgress: () => 0,
            getBuiltLandmarks: () => [],
        },
        castleManager: {
            FEAST_COST_GOLD: 60,
            getStrongholdSummary: () => ({
                popularity: 70,
                tier: 'Stable',
                economySpeedMultiplier: 1,
                moraleBonusPct: 0,
                breakdown: { base: 50, rations: 0, diversity: 10, ale: 10, taxes: 0, feast: 0, total: 70 },
                rationLevel: 2,
                taxRate: 0,
                aleConsumption: 1,
                stock: { bread: 5, apples: 5, meat: 5, ale: 5, pitch: 5, totalFood: 15, foodVarietyCount: 3 },
                feastRemaining: 0,
                feastCooldown: 0,
                wallCount: 0,
                damagedWalls: 0,
                gateCount: 0,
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
        weatherManager: {
            currentWeather: 'Clear',
            nextWeather: 'Rain',
            durationRemaining: 60,
            totalDuration: 120,
            windAngle: 0,
            windStrength: 0.2,
            isStormSurgeActive: false,
            isThawWarning: false,
            getForecastTimeline: () => [],
        },
        ...overrides,
    };
}

describe('HallOfValorModal and MenuAndModalController', () => {
    const origDocument = globalThis.document;
    const origStorage = globalThis.localStorage;

    beforeEach(() => {
        (globalThis as any).localStorage = makeFakeStorage();
    });

    afterEach(() => {
        (globalThis as any).document = origDocument;
        (globalThis as any).localStorage = origStorage;
    });

    it('HallOfValorModal renders progress bars, filters by category/tier/status/search, focuses achievements, equips titles, and supports 2-step reset', () => {
        const { doc, body } = makeFakeDocument();
        (globalThis as any).document = doc;

        const mgr = new AchievementManager({ persist: true });
        mgr.evaluate({ killsBlue: 100, resources: 600, gameTime: 220 });
        mgr.recordMatchResult({ kills: 100, gold: 600, victory: true });

        const game = makeMinimalGame({ isPlaying: true, killsBlue: 100, resources: 600 });
        const onClose = vi.fn();
        const modal = new HallOfValorModal(mgr, game, body as unknown as HTMLElement);

        expect(modal.isOpen()).toBe(false);
        modal.open({ focusAchievementId: 'centurion', onClose });
        expect(modal.isOpen()).toBe(true);

        const overlay = modal.overlayEl as unknown as FakeElement;
        const cards = overlay.findAllByAttr('data-hov-card');
        expect(cards.length).toBe(ACHIEVEMENT_CATALOG.length);
        // Focused achievement is promoted to top and marked as focused
        expect(cards[0].getAttribute('data-hov-card')).toBe('centurion');
        expect(cards[0].classList.contains('is-focused')).toBe(true);

        // Status filter: unlocked only (first_blood, battle_hardened, centurion)
        overlay.findByAttr('data-hov-status', 'unlocked')!.click();
        expect(overlay.findAllByAttr('data-hov-card').map((c) => c.getAttribute('data-hov-card'))).toEqual([
            'centurion',
            'first_blood',
            'battle_hardened',
        ]);

        // Tier filter: gold -> narrows unlocked list to centurion
        overlay.findByAttr('data-hov-tier', 'gold')!.click();
        expect(overlay.findAllByAttr('data-hov-card').map((c) => c.getAttribute('data-hov-card'))).toEqual([
            'centurion',
        ]);

        // Equipping Centurion of Iron title
        const equipBtn = overlay.findByAttr('data-hov-card-equip', 'centurion')!;
        equipBtn.click();
        expect(mgr.getValorSummary().equippedTitle).toBe('Centurion of Iron');
        expect(overlay.findByAttr('data-hov-card-equip', 'centurion')!.textContent).toContain('Equipped');

        // Clicking again unequips title back to default Valor rank label
        overlay.findByAttr('data-hov-card-equip', 'centurion')!.click();
        expect(mgr.getValorSummary().equippedTitleAchievementId).toBeNull();

        // Clear filters & search for "1,000 Gold"
        modal.clearAllFilters();
        modal.setSearchQuery('1,000 Gold');
        const searchMatches = overlay.findAllByAttr('data-hov-card');
        expect(searchMatches.map((c) => c.getAttribute('data-hov-card'))).toEqual(['royal_treasury']);
        // Shows 600 / 1,000 progress on Royal Treasury
        expect(searchMatches[0].textContent).toContain('600 / 1,000');

        // Pure filter helper sanity check
        const mythics = filterHallOfValorEntries(mgr.getAchievementProgressList(game), {
            category: 'All',
            tier: 'mythic',
            status: 'in_progress',
            query: '',
        });
        expect(mythics.length).toBeGreaterThan(0);
        expect(mythics.every((e) => e.definition.tier === 'mythic' && !e.unlocked)).toBe(true);

        // 2-step reset: first click enters confirmation, cancel aborts, second confirm resets
        modal.clearAllFilters();
        overlay.findByAttr('data-hov-action', 'request-reset')!.click();
        expect(overlay.findByAttr('data-hov-action', 'confirm-reset')).not.toBeNull();
        overlay.findByAttr('data-hov-action', 'cancel-reset')!.click();
        expect(mgr.isUnlocked('centurion')).toBe(true);

        overlay.findByAttr('data-hov-action', 'request-reset')!.click();
        overlay.findByAttr('data-hov-action', 'confirm-reset')!.click();
        expect(mgr.isUnlocked('centurion')).toBe(false);
        expect(mgr.getCareerStats().matchesCompleted).toBe(0);

        // Closing invokes onClose callback
        modal.close();
        expect(modal.isOpen()).toBe(false);
        expect(onClose).toHaveBeenCalledTimes(1);

        modal.destroy();
    });

    it('MenuAndModalController wires Main Menu and Pause Menu buttons, Escape stack closing, Pause Menu restore, and updateOpenModals', async () => {
        const { doc, body, byId } = makeFakeDocument([
            'main-menu',
            'pause-menu',
            'game-over-screen',
            'diplomacy-modal',
            'objectives-modal',
            'recipe-book-modal',
            'doctrine-modal',
            'settings-modal',
            'open-hall-of-valor-btn',
            'pause-hall-of-valor-btn',
            'open-codex-btn',
            'pause-codex-btn',
            'open-skirmish-lobby-btn',
            'pause-save-load-btn',
            'tech-tree-toggle-btn',
            'open-map-editor-btn',
            'open-multiplayer-btn',
            'open-replays-btn',
            'open-world-conquest-btn',
            'open-siege-btn',
            'open-archipelago-btn',
            'return-conquest-btn',
            'doctrine-badge',
            'close-doctrine-modal-btn',
        ]);
        (globalThis as any).document = doc;

        const game = makeMinimalGame({ isPlaying: true, isPaused: true, isGameOver: false });
        const nav = {
            mainMenuEl: byId.get('main-menu') as unknown as HTMLElement,
            openMapEditor: vi.fn(),
            openMultiplayerLobby: vi.fn(),
            openReplayLibrary: vi.fn(),
            openWorldConquest: vi.fn(),
            openMissionBriefing: vi.fn(),
            hideMatchOverlays: vi.fn(),
            getPauseMenuEl: () => byId.get('pause-menu') as unknown as HTMLElement,
        };

        const controller = createMenuAndModalController({
            game,
            onRequestUiUpdate: vi.fn(),
            navigation: nav,
            doc: doc as unknown as Document,
            mountTo: body as unknown as HTMLElement,
        });

        const escapeHandle = controller.attachEscapeAndFocusHandlers({
            tournamentModal: { isOpen: () => false, close: vi.fn(), overlayEl: null },
            commanderHUD: { isOpen: () => false, close: vi.fn() },
            closeSettings: vi.fn(),
            getPauseMenuEl: nav.getPauseMenuEl,
        });

        // Lazy modals are not mounted until first opened
        expect(controller.hallOfValorModal.getLoadedInstance()).toBeNull();
        expect(controller.codexModal.getLoadedInstance()).toBeNull();

        // Main Menu Hall of Valor button lazily loads and opens modal
        byId.get('open-hall-of-valor-btn')!.click();
        await controller.hallOfValorModal.whenReady();
        expect(controller.hallOfValorModal.isOpen()).toBe(true);

        // Escape stack closes Hall of Valor first
        expect(escapeHandle.closeTopModal()).toBe(true);
        expect(controller.hallOfValorModal.isOpen()).toBe(false);

        // Pause Menu Hall of Valor button hides pause menu and restores it when closed while paused
        byId.get('pause-menu')!.classList.remove('hidden');
        byId.get('pause-hall-of-valor-btn')!.click();
        expect(byId.get('pause-menu')!.classList.contains('hidden')).toBe(true);
        expect(controller.hallOfValorModal.isOpen()).toBe(true);

        expect(escapeHandle.closeTopModal()).toBe(true);
        expect(controller.hallOfValorModal.isOpen()).toBe(false);
        expect(byId.get('pause-menu')!.classList.contains('hidden')).toBe(false);

        // Pause Menu Codex button lazily loads Codex and Escape closes it + restores Pause Menu
        byId.get('pause-codex-btn')!.click();
        await controller.codexModal.whenReady();
        expect(byId.get('pause-menu')!.classList.contains('hidden')).toBe(true);
        expect(controller.codexModal.isOpen()).toBe(true);
        expect(escapeHandle.closeTopModal()).toBe(true);
        expect(controller.codexModal.isOpen()).toBe(false);
        expect(byId.get('pause-menu')!.classList.contains('hidden')).toBe(false);

        // Main Menu nav buttons route to navigation targets
        byId.get('open-map-editor-btn')!.click();
        expect(nav.openMapEditor).toHaveBeenCalledTimes(1);
        expect(byId.get('main-menu')!.classList.contains('hidden')).toBe(true);

        byId.get('open-siege-btn')!.click();
        expect(nav.openMissionBriefing).toHaveBeenCalledWith('siege_citadel');

        byId.get('open-archipelago-btn')!.click();
        expect(nav.openMissionBriefing).toHaveBeenCalledWith('archipelago_sirens');

        // Tech Tree toggle lazily loads modal & live updateOpenModals runs cleanly
        byId.get('tech-tree-toggle-btn')!.click();
        await controller.techTreeModal.whenReady();
        expect(controller.techTreeModal.isOpen()).toBe(true);
        await controller.openHallOfValorModal('centurion');
        expect(() => controller.updateOpenModals()).not.toThrow();

        // Doctrine close button hides doctrine modal
        byId.get('doctrine-modal')!.classList.remove('hidden');
        byId.get('close-doctrine-modal-btn')!.click();
        expect(byId.get('doctrine-modal')!.classList.contains('hidden')).toBe(true);

        controller.destroy();
    });
});
