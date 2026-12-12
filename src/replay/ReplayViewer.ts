import type { ReplayData } from './ReplayTypes';
import { ReplayManager } from './ReplayManager';
import { escapeHtml } from '../network/sanitize';
import type { Game } from '../Game';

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
    public isPlaying: boolean = false;
    public playbackSpeed: number = 1.0;
    public currentReplayTimeMs: number = 0;
    public totalReplayTimeMs: number = 0;
    public nextTurnIndex: number = 0;
    public visionMode: 'god' | 'p1' | 'p2' = 'god';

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
                            <p style="font-size: 0.85rem; color: #94a3b8;">Play matches in Singleplayer or Multiplayer to automatically record your battles.</p>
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

        this.currentReplayTimeMs = 0;
        this.totalReplayTimeMs = replay.durationSecs * 1000;
        this.nextTurnIndex = 0;
        this.isPlaying = true;
        this.playbackSpeed = 1.0;

        // Launch map state in game
        const mapPayload = replay.customMapData || replay.mapName;
        this.game.startGame(mapPayload);

        // Apply spectator vision
        this.applyVisionMode();

        const totElem = this.playbackBarElem.querySelector('#rep-time-total');
        if (totElem) totElem.textContent = this.formatDuration(replay.durationSecs);
    }

    public stopPlayback() {
        this.isPlaying = false;
        this.activeReplay = null;
        this.container.classList.add('hidden');
    }

    public togglePlayPause() {
        this.isPlaying = !this.isPlaying;
        const btn = this.playbackBarElem.querySelector('#btn-rep-playpause');
        if (btn) btn.textContent = this.isPlaying ? '⏸️ Pause' : '▶️ Resume';
    }

    public update(dtMs: number) {
        if (!this.isPlaying || !this.activeReplay) return;

        const effectiveDt = dtMs * this.playbackSpeed;
        this.currentReplayTimeMs += effectiveDt;

        // Execute scheduled turns up to current time
        while (this.nextTurnIndex < this.activeReplay.turns.length) {
            const turnEntry = this.activeReplay.turns[this.nextTurnIndex];
            if (turnEntry.timestampMs <= this.currentReplayTimeMs) {
                for (const cmd of turnEntry.commands) {
                    this.game.lockstepController?.executeCommand(cmd);
                }
                this.nextTurnIndex++;
            } else {
                break;
            }
        }

        // Update UI scrubber
        const pct = Math.min(100, (this.currentReplayTimeMs / this.totalReplayTimeMs) * 100);
        const scrubber = this.playbackBarElem.querySelector('#rep-scrubber') as HTMLInputElement;
        const curElem = this.playbackBarElem.querySelector('#rep-time-current');
        if (scrubber) scrubber.value = pct.toString();
        if (curElem) curElem.textContent = this.formatDuration(Math.floor(this.currentReplayTimeMs / 1000));

        // Replay end check
        if (this.currentReplayTimeMs >= this.totalReplayTimeMs) {
            this.isPlaying = false;
            const btn = this.playbackBarElem.querySelector('#btn-rep-playpause');
            if (btn) btn.textContent = '🔄 Replay Finished';
        }
    }

    public seekToTimestamp(targetMs: number) {
        if (!this.activeReplay) return;

        // Fast re-simulation from start
        this.currentReplayTimeMs = 0;
        this.nextTurnIndex = 0;
        const mapPayload = this.activeReplay.customMapData || this.activeReplay.mapName;
        this.game.startGame(mapPayload);

        while (this.nextTurnIndex < this.activeReplay.turns.length) {
            const turnEntry = this.activeReplay.turns[this.nextTurnIndex];
            if (turnEntry.timestampMs <= targetMs) {
                for (const cmd of turnEntry.commands) {
                    this.game.lockstepController?.executeCommand(cmd);
                }
                this.nextTurnIndex++;
            } else {
                break;
            }
        }

        this.currentReplayTimeMs = targetMs;
        this.applyVisionMode();
    }

    private applyVisionMode() {
        if (this.visionMode === 'god') {
            this.game.fowEnabled = false;
        } else {
            this.game.fowEnabled = true;
            this.game.playerFaction = this.visionMode === 'p1' ? (this.activeReplay?.players[0]?.faction || 'Humans') : (this.activeReplay?.players[1]?.faction || 'Orcs');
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
