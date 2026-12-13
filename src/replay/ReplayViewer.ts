import type { ReplayData } from './ReplayTypes';
import { ReplayManager } from './ReplayManager';
import { escapeHtml } from '../network/sanitize';
import type { Game } from '../Game';
import type { ScenarioConfig } from '../config/Scenarios';
import type { CustomMapData } from '../config/CustomScenarioTypes';

/** Wall-clock budget per frame for seek re-simulation, so the page stays responsive. */
const SEEK_FRAME_BUDGET_MS = 12;

export interface ReplayViewerCallbacks {
    onExitReplay: () => void;
}

export class ReplayViewer {
    private game: Game;
    private container: HTMLElement;
    private playbackBarElem!: HTMLElement;
    private libraryModalElem!: HTMLElement;
    private callbacks: ReplayViewerCallbacks;

    public activeReplay: ReplayData | null = null;
    /** A replay is loaded and driving the match (true even while paused). */
    public isActive: boolean = false;
    public playbackSpeed: number = 1.0;
    public currentReplayTimeMs: number = 0;
    public totalReplayTimeMs: number = 0;
    public nextTurnIndex: number = 0;
    public visionMode: 'god' | 'p1' | 'p2' = 'god';
    /** Simulated seconds a seek is still fast-forwarding to, or null. */
    private seekTargetSecs: number | null = null;
    /** Whether playback should resume once the current seek finishes. */
    private resumeAfterSeek: boolean = false;

    /** Playback is running (not paused, not finished). Kept for older callers. */
    public get isPlaying(): boolean {
        return this.isActive && !this.game.isPaused && !this.game.isGameOver;
    }

    constructor(game: Game, callbacks: ReplayViewerCallbacks) {
        this.game = game;
        this.callbacks = callbacks;

        this.container = document.createElement('div');
        this.container.id = 'replay-viewer-overlay';
        this.container.className = 'replay-viewer-container hidden';
        document.body.appendChild(this.container);

        this.initDOM();
    }

    private initDOM() {
        // 1. Playback Control Bar
        this.playbackBarElem = document.createElement('div');
        this.playbackBarElem.className = 'replay-playback-bar';
        this.playbackBarElem.innerHTML = `
            <div class="replay-playback-left">
                <button id="btn-rep-playpause" class="editor-btn primary-glow">⏸️ Pause</button>
                <div class="replay-speed-group">
                    <button class="size-btn" data-speed="0.5">0.5x</button>
                    <button class="size-btn active" data-speed="1.0">1x</button>
                    <button class="size-btn" data-speed="2.0">2x</button>
                    <button class="size-btn" data-speed="4.0">4x</button>
                    <button class="size-btn" data-speed="8.0">8x</button>
                </div>
            </div>

            <div class="replay-playback-center">
                <span id="rep-time-current">00:00</span>
                <input type="range" id="rep-scrubber" min="0" max="100" value="0" class="editor-slider" style="flex: 1;" />
                <span id="rep-time-total">00:00</span>
            </div>

            <div class="replay-playback-right">
                <select id="rep-vision-select" class="editor-select" style="width: 140px;">
                    <option value="god">👁️ God Vision</option>
                    <option value="p1">🔵 Player 1 Vision</option>
                    <option value="p2">🔴 Player 2 Vision</option>
                </select>
                <button id="btn-rep-stats-toggle" class="editor-btn" title="Toggle APM / Value Charts">📊 Stats</button>
                <button id="btn-rep-exit" class="editor-btn danger">❌ Exit</button>
            </div>
        `;
        this.container.appendChild(this.playbackBarElem);

        // 2. Library Modal
        this.libraryModalElem = document.createElement('div');
        this.libraryModalElem.className = 'editor-modal-overlay hidden';
        this.container.appendChild(this.libraryModalElem);

        this.wirePlaybackEvents();
    }

    private wirePlaybackEvents() {
        // Play / Pause
        this.playbackBarElem.querySelector('#btn-rep-playpause')?.addEventListener('click', () => {
            this.togglePlayPause();
        });

        // Speeds
        this.playbackBarElem.querySelectorAll('.size-btn[data-speed]').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const spd = parseFloat((e.currentTarget as HTMLElement).dataset.speed || '1.0');
                this.playbackSpeed = spd;
                this.game.gameSpeed = spd;
                this.playbackBarElem.querySelectorAll('.size-btn').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
            });
        });

        // Vision Select
        const visSelect = this.playbackBarElem.querySelector('#rep-vision-select') as HTMLSelectElement;
        visSelect?.addEventListener('change', () => {
            this.visionMode = visSelect.value as any;
            this.applyVisionMode();
        });

        // Scrubber
        const scrubber = this.playbackBarElem.querySelector('#rep-scrubber') as HTMLInputElement;
        scrubber?.addEventListener('input', () => {
            const pct = parseFloat(scrubber.value) / 100;
            this.seekToTimestamp(pct * this.totalReplayTimeMs);
        });

        // Exit
        this.playbackBarElem.querySelector('#btn-rep-exit')?.addEventListener('click', () => {
            this.stopPlayback();
            this.callbacks.onExitReplay();
        });
    }

    public openLibraryModal() {
        this.container.classList.remove('hidden');
        this.playbackBarElem.classList.add('hidden');
        this.libraryModalElem.classList.remove('hidden');

        const replays = ReplayManager.getAllReplays();

        this.libraryModalElem.innerHTML = `
            <div class="editor-modal-box wide" style="width: 760px; max-height: 85vh;">
                <div class="editor-modal-header">
                    <h3>🎬 Match Replays Theater</h3>
                    <div style="display: flex; gap: 8px;">
                        <button id="btn-import-replay" class="editor-btn">📥 Import Replay</button>
                        <button class="modal-close-btn" id="btn-close-replay-lib">&times;</button>
                    </div>
                </div>
                <div class="editor-modal-body modal-scroll" style="padding: 16px;">
                    ${replays.length === 0 ? `
                        <div class="empty-inspector" style="padding: 40px 10px;">
                            <p style="font-size: 1.1rem; color: #fef08a;">No recorded matches found.</p>
                            <p style="font-size: 0.85rem; color: #94a3b8;">Finished matches are saved here with their map and seed. Player orders are not recorded yet, so a replay re-runs the opening and the AI rather than the full battle.</p>
                        </div>
                    ` : `
                        <div class="custom-maps-catalog-grid">
                            ${replays.map(r => `
                                <div class="custom-map-card" data-id="${escapeHtml(r.id)}">
                                    <div class="cm-header">
                                        <h4 class="cm-title">${escapeHtml(r.title || 'Recorded Match')}</h4>
                                        <span class="cm-badge">${escapeHtml(this.formatDuration(r.durationSecs))}</span>
                                    </div>
                                    <div class="cm-desc" style="font-size: 0.78rem;">
                                        Map: <strong>${escapeHtml(r.mapName)}</strong><br/>
                                        Players: <strong style="color:#60a5fa;">${escapeHtml(r.players?.[0]?.name || 'P1')} (${escapeHtml(r.players?.[0]?.faction || 'Humans')})</strong> vs <strong style="color:#f87171;">${escapeHtml(r.players?.[1]?.name || 'AI/P2')} (${escapeHtml(r.players?.[1]?.faction || 'Orcs')})</strong>
                                    </div>
                                    <div class="cm-meta">
                                        <span>${escapeHtml(new Date(r.dateRecorded).toLocaleDateString())} ${escapeHtml(new Date(r.dateRecorded).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }))}</span>
                                        ${r.winnerFaction ? `<span style="color:#fbbf24; font-weight:bold;">🏆 ${escapeHtml(r.winnerFaction)} Win</span>` : ''}
                                    </div>
                                    <div class="cm-actions">
                                        <button class="editor-btn primary-glow btn-play-rep" data-id="${escapeHtml(r.id)}" style="flex:1;">▶️ Watch</button>
                                        <button class="editor-btn btn-export-rep" data-id="${escapeHtml(r.id)}">📤</button>
                                        <button class="editor-btn danger btn-del-rep" data-id="${escapeHtml(r.id)}">🗑️</button>
                                    </div>
                                </div>
                            `).join('')}
                        </div>
                    `}
                </div>
            </div>
        `;

        this.libraryModalElem.querySelector('#btn-close-replay-lib')?.addEventListener('click', () => {
            this.container.classList.add('hidden');
            this.callbacks.onExitReplay();
        });

        this.libraryModalElem.querySelector('#btn-import-replay')?.addEventListener('click', () => {
            this.triggerImportReplay();
        });

        this.libraryModalElem.querySelectorAll('.btn-play-rep').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const id = (e.currentTarget as HTMLElement).dataset.id!;
                const target = ReplayManager.getReplay(id);
                if (target) {
                    this.startPlayback(target);
                }
            });
        });

        this.libraryModalElem.querySelectorAll('.btn-export-rep').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const id = (e.currentTarget as HTMLElement).dataset.id!;
                const target = ReplayManager.getReplay(id);
                if (target) ReplayManager.downloadReplayFile(target);
            });
        });

        this.libraryModalElem.querySelectorAll('.btn-del-rep').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const id = (e.currentTarget as HTMLElement).dataset.id!;
                if (confirm('Delete this match recording?')) {
                    ReplayManager.deleteReplay(id);
                    this.openLibraryModal();
                }
            });
        });
    }

    public startPlayback(replay: ReplayData) {
        this.activeReplay = replay;
        this.libraryModalElem.classList.add('hidden');
        this.playbackBarElem.classList.remove('hidden');
        this.container.classList.remove('hidden');

        this.totalReplayTimeMs = replay.durationSecs * 1000;
        this.playbackSpeed = 1.0;
        this.isActive = true;
        this.seekTargetSecs = null;
        this.restartSimulation();
        this.game.isPaused = false;
        this.setPlayPauseLabel();

        const totElem = this.playbackBarElem.querySelector('#rep-time-total');
        if (totElem) totElem.textContent = this.formatDuration(replay.durationSecs);
    }

    /**
     * Restarts the match from tick 0 with the recorded seed and setup, so the
     * same turns re-applied on the same ticks reproduce the same match.
     */
    private restartSimulation() {
        const replay = this.activeReplay;
        if (!replay) return;
        const p1 = replay.players?.[0]?.faction;
        const p2 = replay.players?.[1]?.faction;
        if (p1) this.game.playerFaction = p1 as Game['playerFaction'];
        if (p2) this.game.aiFaction = p2 as Game['aiFaction'];
        if (replay.aiDifficulty) this.game.aiDifficulty = replay.aiDifficulty;
        this.game.isMultiplayer = false;

        this.nextTurnIndex = 0;
        this.currentReplayTimeMs = 0;
        this.game.startGame(ReplayViewer.mapPayloadOf(replay), { seed: replay.randomSeed, record: false });
        this.applyVisionMode();
    }

    /** What startGame needs to rebuild the recorded map, newest format first. */
    private static mapPayloadOf(replay: ReplayData): string | ScenarioConfig | CustomMapData {
        return replay.customMapData || replay.scenarioConfig || replay.scenarioId || replay.mapName;
    }

    public stopPlayback() {
        this.isActive = false;
        this.seekTargetSecs = null;
        this.activeReplay = null;
        this.game.gameSpeed = 1;
        this.game.isPaused = false;
        this.container.classList.add('hidden');
    }

    public togglePlayPause() {
        if (!this.isActive) return;
        if (this.seekTargetSecs !== null) {
            this.resumeAfterSeek = !this.resumeAfterSeek;
        } else if (this.game.isGameOver || this.currentReplayTimeMs >= this.totalReplayTimeMs) {
            // Finished: play again from the start.
            this.restartSimulation();
            this.game.isPaused = false;
        } else {
            this.game.isPaused = !this.game.isPaused;
        }
        this.setPlayPauseLabel();
    }

    private setPlayPauseLabel(finished = false) {
        const btn = this.playbackBarElem.querySelector('#btn-rep-playpause');
        if (!btn) return;
        const running = this.seekTargetSecs !== null ? this.resumeAfterSeek : !this.game.isPaused;
        btn.textContent = finished ? '🔄 Replay Finished' : (running ? '⏸️ Pause' : '▶️ Resume');
    }

    /**
     * Called by Game at each turn boundary while a replay is active: runs the
     * recorded commands of every turn up to this one, before the turn's first tick.
     */
    public applyTurn(turn: number) {
        const replay = this.activeReplay;
        if (!replay) return;
        while (this.nextTurnIndex < replay.turns.length && replay.turns[this.nextTurnIndex].turn <= turn) {
            for (const cmd of replay.turns[this.nextTurnIndex].commands) {
                this.game.lockstepController?.executeCommand(cmd);
            }
            this.nextTurnIndex++;
        }
    }

    /** Per-frame UI update; the simulation itself is advanced by Game's fixed ticks. */
    public update(_dtMs: number) {
        if (!this.isActive || !this.activeReplay) return;

        if (this.seekTargetSecs !== null) this.continueSeek();

        this.currentReplayTimeMs = this.game.gameTime * 1000;
        const pct = this.totalReplayTimeMs > 0 ? Math.min(100, (this.currentReplayTimeMs / this.totalReplayTimeMs) * 100) : 100;
        const scrubber = this.playbackBarElem.querySelector('#rep-scrubber') as HTMLInputElement;
        const curElem = this.playbackBarElem.querySelector('#rep-time-current');
        if (scrubber && this.seekTargetSecs === null) scrubber.value = pct.toString();
        if (curElem) curElem.textContent = this.formatDuration(Math.floor(this.currentReplayTimeMs / 1000));

        if (this.seekTargetSecs === null && !this.game.isPaused
            && (this.game.isGameOver || this.currentReplayTimeMs >= this.totalReplayTimeMs)) {
            this.game.isPaused = true;
            this.setPlayPauseLabel(true);
        }
    }

    /**
     * Jumps to a point in the match. The simulation cannot run backwards, so
     * seeking back restarts from tick 0; either way the match is re-simulated
     * tick by tick (spread over frames) until it reaches the target.
     */
    public seekToTimestamp(targetMs: number) {
        if (!this.activeReplay) return;
        const targetSecs = Math.max(0, Math.min(targetMs, this.totalReplayTimeMs) / 1000);
        if (this.seekTargetSecs === null) this.resumeAfterSeek = !this.game.isPaused;
        if (targetSecs < this.game.gameTime || this.game.isGameOver) this.restartSimulation();
        this.seekTargetSecs = targetSecs;
        // Paused so Game's own loop does not tick while the seek drives the simulation.
        this.game.isPaused = true;
        this.setPlayPauseLabel();
    }

    private continueSeek() {
        const target = this.seekTargetSecs;
        if (target === null) return;
        const deadline = performance.now() + SEEK_FRAME_BUDGET_MS;
        while (this.game.gameTime < target && this.game.isPlaying && !this.game.isGameOver) {
            this.game.advanceSimulationTick();
            if (performance.now() >= deadline) return;
        }
        this.seekTargetSecs = null;
        this.game.isPaused = !this.resumeAfterSeek;
        this.setPlayPauseLabel();
    }

    /**
     * Which side the fog is drawn for. Only the render-side vision faction
     * changes: playerFaction is simulation state (AI, damage, spawns), and
     * switching it mid-replay used to change the match being replayed.
     */
    private applyVisionMode() {
        if (this.visionMode === 'god') {
            this.game.fowEnabled = false;
            this.game.fowVisionFaction = 0;
        } else {
            this.game.fowEnabled = true;
            this.game.fowVisionFaction = this.visionMode === 'p1' ? 0 : 1;
        }
    }

    private triggerImportReplay() {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = '.json,.rtsreplay';
        input.onchange = (e) => {
            const file = (e.target as HTMLInputElement).files?.[0];
            if (!file) return;
            const reader = new FileReader();
            reader.onload = (evt) => {
                try {
                    const str = evt.target?.result as string;
                    const rep = ReplayManager.importReplayFromJSON(str);
                    alert(`Imported replay "${rep.title}"!`);
                    this.openLibraryModal();
                } catch (err: any) {
                    alert(`Failed to import replay: ${err.message}`);
                }
            };
            reader.readAsText(file);
        };
        input.click();
    }

    private formatDuration(secs: number): string {
        const m = Math.floor(secs / 60);
        const s = Math.floor(secs % 60);
        return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
    }
}
