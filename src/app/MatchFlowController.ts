import { Scenarios } from '../config/Scenarios';
import { recordScenarioVictory, type MatchEndResult } from '../core/matchResult';
import { ReplayManager } from '../replay/ReplayManager';
import { saveEntry } from '../ui/LeaderboardManager';
import type { renderPostMatchScoreboard } from '../ui/modals/PostMatchScoreboard';
import { lucideIcon } from '../ui/dom';
import { refreshIcons } from '../ui/IconHelper';
import { formatMatchTime } from './UnitDisplayCatalog';
import type { Game } from '../Game';

export const MATCH_SPEED_LEVELS = [1, 2, 4] as const;
const MATCH_SPEED_LABELS = ['▶ 1x', '▶▶ 2x', '▶▶▶ 4x'] as const;

export interface MatchTournamentBridge {
    handleMatchEnded(result: MatchEndResult): {
        wasTournamentMatch: boolean;
        headline?: string;
        detail?: string;
    };
    handleQuitToMenu(): void;
}

export interface MatchFlowControllerDeps {
    game: Game;
    tournamentController: MatchTournamentBridge;
    mainMenuEl: HTMLElement | null;
    hideFloatingHuds: () => void;
    onRenderCampaignScenarios: () => void;
    doc?: Document;
    recordVictory?: typeof recordScenarioVictory;
    saveLeaderboardEntry?: typeof saveEntry;
    renderScoreboard?: typeof renderPostMatchScoreboard;
    downloadReplayFile?: typeof ReplayManager.downloadReplayFile;
}

export interface MatchFlowController {
    readonly pauseMenuEl: HTMLDivElement | null;
    hideMatchOverlays(): void;
    showMatchResult(result: MatchEndResult): void;
    quitToMainMenu(): void;
    restartCurrentScenario(): void;
    togglePauseMenu(): void;
    togglePause(): void;
    cycleSpeed(): void;
    stepSpeed(delta: 1 | -1): void;
    updateSpeedDisplay(): void;
    updatePauseDisplay(): void;
    getSpeedIndex(): number;
}

/**
 * Coordinates match overlays, post-match results, restart/quit lifecycle,
 * and pause/game-speed controls without page reloads.
 */
export function createMatchFlowController(deps: MatchFlowControllerDeps): MatchFlowController {
    const {
        game,
        tournamentController,
        mainMenuEl,
        hideFloatingHuds,
        onRenderCampaignScenarios,
    } = deps;
    const doc = deps.doc ?? document;
    const recordVictory = deps.recordVictory ?? recordScenarioVictory;
    const saveLeaderboardEntry = deps.saveLeaderboardEntry ?? saveEntry;
    const injectedRenderScoreboard = deps.renderScoreboard;
    const downloadReplayFile = deps.downloadReplayFile ?? ReplayManager.downloadReplayFile;
    let scoreboardRenderGen = 0;

    const pauseMenuEl = doc.getElementById('pause-menu') as HTMLDivElement | null;
    const resumeBtn = doc.getElementById('resume-btn');
    const pauseDownloadReplayBtn = doc.getElementById('pause-download-replay-btn');
    const restartLevelBtn = doc.getElementById('restart-level-btn');
    const quitMenuBtn = doc.getElementById('quit-menu-btn');
    const menuBtn = doc.getElementById('menu-btn');
    const spectatorMenuBtn = doc.getElementById('spectator-menu-btn');
    const pausePlayBtn = doc.getElementById('pause-btn');
    const spectatorPauseBtn = doc.getElementById('spectator-pause-btn');
    const speedBtn = doc.getElementById('speed-btn');
    const spectatorSpeedBtn = doc.getElementById('spectator-speed-btn');
    const restartBtn = doc.getElementById('restart-game-btn');
    const nextChapterBtn = doc.getElementById('next-chapter-btn');
    const returnMenuBtn = doc.getElementById('return-menu-btn');
    const watchReplayBtn = doc.getElementById('watch-replay-btn');
    const downloadReplayBtn = doc.getElementById('download-replay-btn');

    let currentSpeedIdx = 0;

    function updateSpeedDisplay(): void {
        const label = MATCH_SPEED_LABELS[currentSpeedIdx];
        if (speedBtn) speedBtn.textContent = label;
        if (spectatorSpeedBtn) spectatorSpeedBtn.textContent = label;
    }

    function updatePauseDisplay(): void {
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

    function hideMatchOverlays(): void {
        scoreboardRenderGen++;
        doc.getElementById('game-over-screen')?.classList.add('hidden');
        pauseMenuEl?.classList.add('hidden');
        updatePauseDisplay();
    }

    function showMatchResult(result: MatchEndResult): void {
        const tournamentOutcome = tournamentController.handleMatchEnded(result);
        const conquestBtn = doc.getElementById('return-conquest-btn');
        if (conquestBtn) conquestBtn.style.display = result.isWorldConquestBattle ? 'block' : 'none';
        const menuReturnBtn = doc.getElementById('return-menu-btn');
        if (menuReturnBtn) menuReturnBtn.style.display = result.isWorldConquestBattle ? 'none' : 'block';

        const title = doc.getElementById('game-over-title');
        const subtitle = doc.getElementById('game-over-subtitle');
        if (tournamentOutcome.wasTournamentMatch) {
            if (title) {
                title.textContent = tournamentOutcome.headline || 'MATCH COMPLETE';
                title.style.color = '#c4b5fd';
            }
            if (subtitle) {
                const detailEl = doc.createElement('div');
                detailEl.style.cssText = 'font-weight: bold; color: #e9d5ff;';
                detailEl.textContent = tournamentOutcome.detail || '';
                const statsEl = doc.createElement('div');
                statsEl.style.cssText = 'font-size: 0.9rem; color: #cbd5e1; margin-top: 4px;';
                statsEl.textContent = `Duration: ${formatMatchTime(result.gameTime)} · Blue Kills: ${game.killsBlue} · Red Kills: ${game.killsRed}`;
                subtitle.replaceChildren(detailEl, statsEl);
            }
        } else if (result.outcome === 'Defeat') {
            if (title) {
                title.textContent = 'DEFEAT';
                title.style.color = '#ef4444';
            }
            if (subtitle) {
                const reasonEl = doc.createElement('div');
                reasonEl.style.cssText = 'font-weight: bold; color: #fca5a5;';
                reasonEl.textContent = result.endReason || 'Your forces were overwhelmed.';
                const detailEl = doc.createElement('div');
                detailEl.style.cssText = 'font-size: 0.86rem; color: #cbd5e1; margin-top: 4px;';
                detailEl.textContent = result.scenarioSubtitle || '';
                subtitle.replaceChildren(reasonEl, ...(result.scenarioSubtitle ? [detailEl] : []));
            }
        } else {
            if (title) {
                title.textContent = 'VICTORY';
                title.style.color = '#3b82f6';
            }
            if (subtitle) {
                const starsEl = doc.createElement('div');
                starsEl.style.cssText = 'font-size: 1.5rem; color: #fbbf24; margin-bottom: 6px;';
                starsEl.textContent = '⭐'.repeat(result.stars);
                const nameEl = doc.createElement('div');
                nameEl.style.cssText = 'font-weight: bold; color: #93c5fd;';
                nameEl.textContent = result.endReason || result.scenarioSubtitle || 'Objective Completed';
                const statsEl = doc.createElement('div');
                statsEl.style.cssText = 'font-size: 0.9rem; color: #d1d5db; margin-top: 4px;';
                statsEl.textContent = `Time: ${Math.floor(result.gameTime / 60)}m ${Math.floor(result.gameTime % 60)}s | Kills: ${result.kills} | Losses: ${result.losses}`;
                subtitle.replaceChildren(starsEl, nameEl, statsEl);
            }
            if (result.scenarioId) recordVictory(result.scenarioId, result.stars);
        }

        const scoreboardSlot = doc.getElementById('post-match-scoreboard');
        if (scoreboardSlot) {
            const renderGen = ++scoreboardRenderGen;
            if (result.analytics) {
                const analytics = result.analytics;
                const finishedReplay = game.lastFinishedReplay;
                const scoreboardOpts = {
                    replay: finishedReplay,
                    onJumpToReplay: finishedReplay
                        ? (timestampMs: number, x?: number, y?: number) => {
                            game.audio.playUIClick();
                            hideMatchOverlays();
                            void game.replayViewer.startPlaybackAt(finishedReplay, timestampMs, x, y);
                        }
                        : undefined,
                };
                if (injectedRenderScoreboard) {
                    injectedRenderScoreboard(scoreboardSlot, analytics, game.localPlayerIndex, scoreboardOpts);
                } else {
                    void import('../ui/modals/PostMatchScoreboard').then(({ renderPostMatchScoreboard }) => {
                        if (renderGen !== scoreboardRenderGen) return;
                        renderPostMatchScoreboard(scoreboardSlot, analytics, game.localPlayerIndex, scoreboardOpts);
                    });
                }
            } else {
                scoreboardSlot.replaceChildren();
            }
        }

        const hasReplay = Boolean(result.replayId || game.lastFinishedReplay);
        if (watchReplayBtn) watchReplayBtn.style.display = hasReplay ? 'inline-flex' : 'none';
        if (downloadReplayBtn) downloadReplayBtn.style.display = hasReplay ? 'inline-flex' : 'none';
        if (restartBtn) {
            const isSkirmish = !game.currentScenario || game.currentScenario.campaign === 'Skirmish';
            restartBtn.textContent = isSkirmish ? 'Rematch' : 'Restart Mission';
        }

        doc.getElementById('game-over-screen')?.classList.remove('hidden');

        try {
            saveLeaderboardEntry({
                mode: result.scenarioId || 'Sandbox',
                outcome: result.outcome,
                waves: result.wave,
                kills: result.kills,
                unitsLost: result.losses,
                goldEarned: result.gold,
                timeSurvived: Math.floor(result.gameTime),
                timestamp: Date.now(),
            });
        } catch (err) {
            console.warn('Failed to record leaderboard entry:', err);
        }
    }

    function quitToMainMenu(): void {
        tournamentController.handleQuitToMenu();
        hideFloatingHuds();
        game.quitToMenu();
        hideMatchOverlays();
        if (mainMenuEl) mainMenuEl.classList.remove('hidden');
        onRenderCampaignScenarios();
    }

    function restartCurrentScenario(): void {
        const curScenario = game.currentScenario;
        const curId = curScenario?.id;
        if (!curId || game.isMultiplayer || game.lockstepController?.isMultiplayerActive) {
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

    function togglePauseMenu(): void {
        if (game.isPlaying && !game.isGameOver) {
            game.audio.playUIClick();
            game.setPaused(!game.isPaused);
            if (game.isPaused) {
                pauseMenuEl?.classList.remove('hidden');
            } else {
                pauseMenuEl?.classList.add('hidden');
            }
            updatePauseDisplay();
        }
    }

    function togglePause(): void {
        game.audio.playUIClick();
        game.setPaused(!game.isPaused);
        updatePauseDisplay();
    }

    function cycleSpeed(): void {
        game.audio.playUIClick();
        currentSpeedIdx = (currentSpeedIdx + 1) % MATCH_SPEED_LEVELS.length;
        game.gameSpeed = MATCH_SPEED_LEVELS[currentSpeedIdx];
        updateSpeedDisplay();
    }

    function stepSpeed(delta: 1 | -1): void {
        game.audio.playUIClick();
        currentSpeedIdx = Math.max(0, Math.min(MATCH_SPEED_LEVELS.length - 1, currentSpeedIdx + delta));
        game.gameSpeed = MATCH_SPEED_LEVELS[currentSpeedIdx];
        updateSpeedDisplay();
    }

    // Wire game-over & pause menu controls
    if (restartBtn) {
        restartBtn.addEventListener('click', () => {
            game.audio.playUIClick();
            restartCurrentScenario();
        });
    }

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

    if (downloadReplayBtn) {
        downloadReplayBtn.addEventListener('click', () => {
            game.audio.playUIClick();
            const rep = game.lastFinishedReplay;
            if (rep) {
                downloadReplayFile(rep);
                downloadReplayBtn.textContent = 'Replay Downloaded';
                setTimeout(() => { downloadReplayBtn.textContent = 'Download Replay'; }, 2000);
            }
        });
    }

    if (resumeBtn) {
        resumeBtn.addEventListener('click', () => {
            game.audio.playUIClick();
            game.setPaused(false);
            pauseMenuEl?.classList.add('hidden');
            updatePauseDisplay();
        });
        resumeBtn.addEventListener('mouseenter', () => game.audio.playUIHover());
    }

    if (pauseDownloadReplayBtn) {
        pauseDownloadReplayBtn.addEventListener('click', () => {
            game.audio.playUIClick();
            const snap = game.replayManager.createLiveSnapshot(game.gameTime);
            if (snap) {
                downloadReplayFile(snap);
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

    if (menuBtn) menuBtn.addEventListener('click', togglePauseMenu);
    if (spectatorMenuBtn) spectatorMenuBtn.addEventListener('click', togglePauseMenu);
    if (pausePlayBtn) pausePlayBtn.addEventListener('click', togglePause);
    if (spectatorPauseBtn) spectatorPauseBtn.addEventListener('click', togglePause);
    if (speedBtn) speedBtn.addEventListener('click', cycleSpeed);
    if (spectatorSpeedBtn) spectatorSpeedBtn.addEventListener('click', cycleSpeed);

    return {
        pauseMenuEl,
        hideMatchOverlays,
        showMatchResult,
        quitToMainMenu,
        restartCurrentScenario,
        togglePauseMenu,
        togglePause,
        cycleSpeed,
        stepSpeed,
        updateSpeedDisplay,
        updatePauseDisplay,
        getSpeedIndex: () => currentSpeedIdx,
    };
}
