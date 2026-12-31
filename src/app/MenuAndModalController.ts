import type { Game } from '../Game';
import { closeTopOpenModal, type ModalClosable } from '../core/HotkeyRouter';
import { AchievementManager } from '../achievements/AchievementManager';
import type { CastleLifeModal } from '../ui/modals/CastleLifeModal';
import type { DynasticAgeModal } from '../ui/modals/DynasticAgeModal';
import type { TechTreeModal } from '../ui/modals/TechTreeModal';
import type { SkirmishLobbyModal } from '../ui/modals/SkirmishLobbyModal';
import type { WeatherForecastModal } from '../ui/modals/WeatherForecastModal';
import type { HeroSheetModal } from '../ui/modals/HeroSheetModal';
import type { StockMarketModal } from '../ui/modals/StockMarketModal';
import type { CodexModal, CodexOpenOptions } from '../ui/modals/CodexModal';
import type { HallOfValorModal, HallOfValorOpenOptions } from '../ui/modals/HallOfValorModal';
import { ModalFocusTrap, attachModalFocusObservers, applyIconButtonAriaLabels } from '../ui/Accessibility';
import { createLazyModalProxy, type LazyModalProxy } from '../ui/LazyModalProxy';

export interface MenuNavigationTargets {
    mainMenuEl: HTMLElement | null;
    openMapEditor: () => void;
    openMultiplayerLobby: () => void;
    openReplayLibrary: () => void;
    openWorldConquest: () => void;
    openMissionBriefing: (scenarioId: string) => void;
    hideMatchOverlays: () => void;
    getPauseMenuEl: () => HTMLElement | null;
}

export interface MenuAndModalControllerDeps {
    game: Game;
    onRequestUiUpdate: () => void;
    navigation: MenuNavigationTargets;
    achievementManager?: AchievementManager;
    doc?: Document;
    mountTo?: HTMLElement | null;
}

export interface EscapeAndFocusDeps {
    tournamentModal: ModalClosable & { overlayEl?: HTMLElement | null };
    commanderHUD: ModalClosable;
    closeSettings: () => void;
    getPauseMenuEl: () => HTMLElement | null;
}

export interface EscapeAndFocusHandle {
    readonly escapeModalStack: ModalClosable[];
    closeTopModal(): boolean;
}

export interface MenuAndModalController {
    readonly achievementManager: AchievementManager;
    readonly stockMarketModal: LazyModalProxy<StockMarketModal>;
    readonly heroSheetModal: LazyModalProxy<HeroSheetModal, [number?]>;
    readonly weatherForecastModal: LazyModalProxy<WeatherForecastModal>;
    readonly dynasticAgeModal: LazyModalProxy<DynasticAgeModal>;
    readonly castleLifeModal: LazyModalProxy<CastleLifeModal>;
    readonly techTreeModal: LazyModalProxy<TechTreeModal>;
    readonly skirmishLobbyModal: LazyModalProxy<SkirmishLobbyModal, Parameters<SkirmishLobbyModal['open']>>;
    readonly codexModal: LazyModalProxy<CodexModal, [CodexOpenOptions?]>;
    readonly hallOfValorModal: LazyModalProxy<HallOfValorModal, [HallOfValorOpenOptions?]>;
    readonly diplomacyModalEl: HTMLElement | null;
    readonly objectivesModalEl: HTMLElement | null;
    readonly recipeBookModalEl: HTMLElement | null;
    openDiplomacyModal(): void;
    openDoctrineModal(): void;
    openRecipeBookModal(): void;
    openHeroSheetModal(heroId?: number): Promise<HeroSheetModal>;
    openWeatherForecastModal(): Promise<WeatherForecastModal>;
    openCodexModal(options?: CodexOpenOptions): Promise<CodexModal>;
    openHallOfValorModal(focusAchievementIdOrOptions?: string | HallOfValorOpenOptions): Promise<HallOfValorModal>;
    updateOpenModals(): void;
    attachEscapeAndFocusHandlers(deps: EscapeAndFocusDeps): EscapeAndFocusHandle;
    destroy(): void;
}

export function elementModalAdapter(
    getEl: () => HTMLElement | null,
    onClose?: () => void,
): ModalClosable {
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
        },
    };
}

/**
 * Centralizes modal lifecycle, Main Menu / Pause Menu / Top-Bar entry-point wiring,
 * Escape-key modal stack ordering, focus-trap observation, and live open-modal refreshes.
 * Heavy feature modals (Codex, Hall of Valor, Skirmish Lobby, and in-game modals) are
 * dynamically imported on first open to keep the initial bundle fast.
 */
export function createMenuAndModalController(deps: MenuAndModalControllerDeps): MenuAndModalController {
    const { game, onRequestUiUpdate, navigation } = deps;
    const doc = deps.doc ?? (typeof document !== 'undefined' ? document : undefined);
    const achievementManager = deps.achievementManager ?? new AchievementManager();

    const cleanups: Array<() => void> = [];
    const bindListener = <K extends keyof HTMLElementEventMap>(
        el: HTMLElement | null,
        event: K,
        handler: (ev: HTMLElementEventMap[K]) => void,
    ): void => {
        if (!el) return;
        el.addEventListener(event, handler as EventListener);
        cleanups.push(() => el.removeEventListener(event, handler as EventListener));
    };

    // Focus trap registered when attachEscapeAndFocusHandlers runs; lazy modals
    // automatically register their overlayEl when mounted.
    let activeFocusTrap: ModalFocusTrap | null = null;
    const observedOverlays = new WeakSet<HTMLElement>();
    const observeOverlayIfAvailable = (overlayEl: HTMLElement | null | undefined): void => {
        if (!overlayEl || !activeFocusTrap || typeof MutationObserver === 'undefined') return;
        if (observedOverlays.has(overlayEl)) return;
        observedOverlays.add(overlayEl);
        attachModalFocusObservers([overlayEl], activeFocusTrap);
    };

    // --- Lazy-loaded DOM-backed modal controllers ---
    const diplomacyModalEl = (doc?.getElementById('diplomacy-modal') as HTMLElement | null) ?? null;
    const objectivesModalEl = (doc?.getElementById('objectives-modal') as HTMLElement | null) ?? null;
    const recipeBookModalEl = (doc?.getElementById('recipe-book-modal') as HTMLElement | null) ?? null;

    let diplomacyCtrlPromise: Promise<{ openDiplomacyModal: () => void }> | null = null;
    const openDiplomacyModal = () => {
        if (!diplomacyCtrlPromise) {
            diplomacyCtrlPromise = import('./DiplomacyModalController')
                .then(({ createDiplomacyModalController }) => createDiplomacyModalController(game, onRequestUiUpdate, false))
                .catch((err) => {
                    diplomacyCtrlPromise = null;
                    throw err;
                });
        }
        void diplomacyCtrlPromise.then((ctrl) => ctrl.openDiplomacyModal());
    };

    let doctrineCtrlPromise: Promise<{ openDoctrineModal: () => void }> | null = null;
    const openDoctrineModal = () => {
        if (!doctrineCtrlPromise) {
            doctrineCtrlPromise = import('./DoctrineModalController')
                .then(({ createDoctrineModalController }) => createDoctrineModalController(game, onRequestUiUpdate))
                .catch((err) => {
                    doctrineCtrlPromise = null;
                    throw err;
                });
        }
        void doctrineCtrlPromise.then((ctrl) => ctrl.openDoctrineModal());
    };

    let recipeBookCtrlPromise: Promise<{ openRecipeBookModal: () => void }> | null = null;
    const openRecipeBookModal = () => {
        if (!recipeBookCtrlPromise) {
            recipeBookCtrlPromise = import('./RecipeBookController')
                .then(({ createRecipeBookController }) => createRecipeBookController(game, false))
                .catch((err) => {
                    recipeBookCtrlPromise = null;
                    throw err;
                });
        }
        void recipeBookCtrlPromise.then((ctrl) => ctrl.openRecipeBookModal());
    };

    bindListener(doc?.getElementById('diplomacy-toggle-btn') ?? null, 'click', () => {
        openDiplomacyModal();
    });
    bindListener(doc?.getElementById('diplomacy-modal-close-btn') ?? null, 'click', () => {
        game.audio.playUIClick();
        diplomacyModalEl?.classList.add('hidden');
    });
    bindListener(doc?.getElementById('recipe-book-btn') ?? null, 'click', () => {
        openRecipeBookModal();
    });
    bindListener(doc?.getElementById('recipe-modal-close-btn') ?? null, 'click', () => {
        game.audio.playUIClick();
        recipeBookModalEl?.classList.add('hidden');
    });
    bindListener(doc?.getElementById('recipe-modal-done-btn') ?? null, 'click', () => {
        game.audio.playUIClick();
        recipeBookModalEl?.classList.add('hidden');
    });

    // --- Lazy-loaded dynamic modal proxies ---
    const stockMarketModal = createLazyModalProxy<StockMarketModal>(
        () => import('../ui/modals/StockMarketModal').then(({ StockMarketModal: Cls }) => new Cls(game, onRequestUiUpdate)),
        (m) => observeOverlayIfAvailable((m as unknown as { overlayEl?: HTMLElement | null }).overlayEl),
    );
    const heroSheetModal = createLazyModalProxy<HeroSheetModal, [number?]>(
        () => import('../ui/modals/HeroSheetModal').then(({ HeroSheetModal: Cls }) => new Cls(game, onRequestUiUpdate)),
        (m) => observeOverlayIfAvailable((m as unknown as { overlayEl?: HTMLElement | null }).overlayEl),
    );
    const weatherForecastModal = createLazyModalProxy<WeatherForecastModal>(
        () => import('../ui/modals/WeatherForecastModal').then(({ WeatherForecastModal: Cls }) => new Cls(game)),
        (m) => observeOverlayIfAvailable((m as unknown as { overlayEl?: HTMLElement | null }).overlayEl),
    );
    const dynasticAgeModal = createLazyModalProxy<DynasticAgeModal>(
        () => import('../ui/modals/DynasticAgeModal').then(({ DynasticAgeModal: Cls }) => new Cls(game)),
        (m) => observeOverlayIfAvailable((m as unknown as { overlayEl?: HTMLElement | null }).overlayEl),
    );
    const castleLifeModal = createLazyModalProxy<CastleLifeModal>(
        () => import('../ui/modals/CastleLifeModal').then(({ CastleLifeModal: Cls }) => new Cls(game, onRequestUiUpdate)),
        (m) => observeOverlayIfAvailable((m as unknown as { overlayEl?: HTMLElement | null }).overlayEl),
    );
    const techTreeModal = createLazyModalProxy<TechTreeModal>(
        () => import('../ui/modals/TechTreeModal').then(({ TechTreeModal: Cls }) => new Cls(game, () => { void dynasticAgeModal.open(); })),
        (m) => observeOverlayIfAvailable((m as unknown as { overlayEl?: HTMLElement | null }).overlayEl),
    );
    const skirmishLobbyModal = createLazyModalProxy<SkirmishLobbyModal, Parameters<SkirmishLobbyModal['open']>>(
        () => import('../ui/modals/SkirmishLobbyModal').then(({ SkirmishLobbyModal: Cls }) =>
            new Cls(
                game,
                (config) => {
                    navigation.mainMenuEl?.classList.add('hidden');
                    navigation.hideMatchOverlays();
                    game.startGame(config);
                    onRequestUiUpdate();
                },
                (slotId) => {
                    if (game.loadSavedMatch(slotId)) {
                        navigation.mainMenuEl?.classList.add('hidden');
                        navigation.hideMatchOverlays();
                        onRequestUiUpdate();
                    }
                },
            ),
        ),
        (m) => observeOverlayIfAvailable((m as unknown as { overlayEl?: HTMLElement | null }).overlayEl),
    );
    const codexModal = createLazyModalProxy<CodexModal, [CodexOpenOptions?]>(
        () => import('../ui/modals/CodexModal').then(({ CodexModal: Cls }) => new Cls(game)),
        (m) => observeOverlayIfAvailable(m.overlayEl),
    );
    const hallOfValorModal = createLazyModalProxy<HallOfValorModal, [HallOfValorOpenOptions?]>(
        () => import('../ui/modals/HallOfValorModal').then(({ HallOfValorModal: Cls }) =>
            new Cls(achievementManager, game, deps.mountTo ?? undefined),
        ),
        (m) => observeOverlayIfAvailable(m.overlayEl),
    );

    const openHeroSheetModal = (heroId?: number) => heroSheetModal.open(heroId);
    const openWeatherForecastModal = () => weatherForecastModal.open();
    const openCodexModal = (options?: CodexOpenOptions) => codexModal.open(options);

    const openHallOfValorModal = (focusAchievementIdOrOptions?: string | HallOfValorOpenOptions) => {
        if (typeof focusAchievementIdOrOptions === 'string') {
            return hallOfValorModal.open({ focusAchievementId: focusAchievementIdOrOptions });
        }
        return hallOfValorModal.open(focusAchievementIdOrOptions);
    };

    const restorePauseMenuIfPaused = () => {
        if (game.isPlaying && !game.isGameOver && game.isPaused) {
            navigation.getPauseMenuEl()?.classList.remove('hidden');
        }
    };

    // --- Main Menu Navigation Buttons ---
    bindListener(doc?.getElementById('open-map-editor-btn') ?? null, 'click', () => {
        game.audio.playUIClick();
        navigation.mainMenuEl?.classList.add('hidden');
        navigation.openMapEditor();
    });

    bindListener(doc?.getElementById('open-multiplayer-btn') ?? null, 'click', () => {
        game.audio.playUIClick();
        navigation.mainMenuEl?.classList.add('hidden');
        navigation.openMultiplayerLobby();
    });

    bindListener(doc?.getElementById('open-replays-btn') ?? null, 'click', () => {
        game.audio.playUIClick();
        navigation.mainMenuEl?.classList.add('hidden');
        navigation.openReplayLibrary();
    });

    bindListener(doc?.getElementById('open-world-conquest-btn') ?? null, 'click', () => {
        game.audio.playUIClick();
        navigation.mainMenuEl?.classList.add('hidden');
        navigation.openWorldConquest();
    });

    bindListener(doc?.getElementById('open-siege-btn') ?? null, 'click', () => {
        game.audio.playUIClick();
        navigation.openMissionBriefing('siege_citadel');
    });

    bindListener(doc?.getElementById('open-archipelago-btn') ?? null, 'click', () => {
        game.audio.playUIClick();
        navigation.openMissionBriefing('archipelago_sirens');
    });

    bindListener(doc?.getElementById('return-conquest-btn') ?? null, 'click', () => {
        game.audio.playUIClick();
        const gameOverScreen = doc?.getElementById('game-over-screen');
        if (gameOverScreen) gameOverScreen.classList.add('hidden');
        game.isPlaying = false;
        navigation.openWorldConquest();
    });

    // --- Skirmish Lobby & Save/Load Entry Points ---
    bindListener(doc?.getElementById('open-skirmish-lobby-btn') ?? null, 'click', () => {
        game.audio.playUIClick();
        void skirmishLobbyModal.open('skirmish');
    });

    bindListener(doc?.getElementById('pause-save-load-btn') ?? null, 'click', () => {
        game.audio.playUIClick();
        navigation.getPauseMenuEl()?.classList.add('hidden');
        void skirmishLobbyModal.open('saves');
    });

    // --- Tech Tree Top-Bar Button ---
    bindListener(doc?.getElementById('tech-tree-toggle-btn') ?? null, 'click', () => {
        game.audio.playUIClick();
        void techTreeModal.toggle();
    });

    // --- Codex & Lore Library Entry Points ---
    const openCodexBtn = doc?.getElementById('open-codex-btn') ?? null;
    bindListener(openCodexBtn, 'click', () => {
        void codexModal.open();
    });
    bindListener(openCodexBtn, 'mouseenter', () => {
        game.audio.playUIHover();
    });

    const pauseCodexBtn = doc?.getElementById('pause-codex-btn') ?? null;
    bindListener(pauseCodexBtn, 'click', () => {
        navigation.getPauseMenuEl()?.classList.add('hidden');
        void codexModal.open({
            onClose: restorePauseMenuIfPaused,
        });
    });
    bindListener(pauseCodexBtn, 'mouseenter', () => {
        game.audio.playUIHover();
    });

    // --- Hall of Valor & Career Progression Entry Points ---
    const openHallOfValorBtn = doc?.getElementById('open-hall-of-valor-btn') ?? null;
    bindListener(openHallOfValorBtn, 'click', () => {
        void hallOfValorModal.open();
    });
    bindListener(openHallOfValorBtn, 'mouseenter', () => {
        game.audio.playUIHover();
    });

    const pauseHallOfValorBtn = doc?.getElementById('pause-hall-of-valor-btn') ?? null;
    bindListener(pauseHallOfValorBtn, 'click', () => {
        navigation.getPauseMenuEl()?.classList.add('hidden');
        void hallOfValorModal.open({
            onClose: restorePauseMenuIfPaused,
        });
    });
    bindListener(pauseHallOfValorBtn, 'mouseenter', () => {
        game.audio.playUIHover();
    });

    // --- Faction Tech Doctrine Modal Listeners ---
    bindListener(doc?.getElementById('doctrine-badge') ?? null, 'click', () => {
        game.audio.playUIClick();
        openDoctrineModal();
    });

    bindListener(doc?.getElementById('close-doctrine-modal-btn') ?? null, 'click', () => {
        game.audio.playUIClick();
        const modal = doc?.getElementById('doctrine-modal');
        if (modal) modal.classList.add('hidden');
    });

    // --- Live Open-Modal Refresh Hook (called from updateUI) ---
    function updateOpenModals(): void {
        dynasticAgeModal.update();
        if (techTreeModal.isOpen()) techTreeModal.render();
        castleLifeModal.update();
        if (weatherForecastModal.isOpen()) weatherForecastModal.render();
        if (hallOfValorModal.isOpen()) hallOfValorModal.render();
    }

    // --- Escape Stack & Focus-Trap Observers ---
    function attachEscapeAndFocusHandlers(escapeDeps: EscapeAndFocusDeps): EscapeAndFocusHandle {
        const settingsModalEl = (doc?.getElementById('settings-modal') as HTMLElement | null) ?? null;

        const escapeModalStack: ModalClosable[] = [
            hallOfValorModal,
            codexModal,
            elementModalAdapter(() => doc?.getElementById('doctrine-modal') ?? null),
            elementModalAdapter(() => recipeBookModalEl),
            elementModalAdapter(() => diplomacyModalEl),
            elementModalAdapter(() => objectivesModalEl),
            escapeDeps.tournamentModal,
            stockMarketModal,
            heroSheetModal,
            escapeDeps.commanderHUD,
            dynasticAgeModal,
            techTreeModal,
            skirmishLobbyModal,
            castleLifeModal,
            weatherForecastModal,
            elementModalAdapter(
                () => doc?.getElementById('settings-modal') ?? null,
                () => escapeDeps.closeSettings(),
            ),
        ];

        if (typeof MutationObserver !== 'undefined' && doc) {
            activeFocusTrap = new ModalFocusTrap();
            const staticOverlays = [
                hallOfValorModal.overlayEl,
                codexModal.overlayEl,
                settingsModalEl,
                diplomacyModalEl,
                objectivesModalEl,
                recipeBookModalEl,
                escapeDeps.getPauseMenuEl(),
                escapeDeps.tournamentModal.overlayEl ?? null,
                doc.getElementById('exchange-modal'),
                doc.getElementById('doctrine-modal'),
            ];
            for (const el of staticOverlays) {
                if (el) observedOverlays.add(el);
            }
            attachModalFocusObservers(staticOverlays, activeFocusTrap);
            applyIconButtonAriaLabels(doc);
        }

        return {
            escapeModalStack,
            closeTopModal: () => closeTopOpenModal(escapeModalStack),
        };
    }

    function destroy(): void {
        while (cleanups.length > 0) {
            const cleanup = cleanups.pop();
            cleanup?.();
        }
        hallOfValorModal.destroy();
    }

    return {
        achievementManager,
        stockMarketModal,
        heroSheetModal,
        weatherForecastModal,
        dynasticAgeModal,
        castleLifeModal,
        techTreeModal,
        skirmishLobbyModal,
        codexModal,
        hallOfValorModal,
        diplomacyModalEl,
        objectivesModalEl,
        recipeBookModalEl,
        openDiplomacyModal,
        openDoctrineModal,
        openRecipeBookModal,
        openHeroSheetModal,
        openWeatherForecastModal,
        openCodexModal,
        openHallOfValorModal,
        updateOpenModals,
        attachEscapeAndFocusHandlers,
        destroy,
    };
}
