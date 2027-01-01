import type {
    ReplayCombatEvent,
    ReplayData,
    ReplayMovementSnapshot,
    ReplayTimeSeriesSample,
} from './ReplayTypes';
import { ReplayManager } from './ReplayManager';
import { getFormationInfo, type FormationType } from '../morale/Formations';
import { h, svgNode } from '../ui/dom';
import type { Game } from '../Game';
import type { ScenarioConfig } from '../config/Scenarios';
import type { CustomMapData } from '../config/CustomScenarioTypes';
import type { NetworkCommand } from '../network/NetworkTypes';
import {
    extractReplayHighlights,
    findAdjacentHighlight,
    formatHighlightTimestamp,
    type ReplayTimelineMarker,
} from './ReplayHighlights';
import {
    applySpectatorVisionMode,
    collectSpectatorComparisonSnapshot,
    SpectatorArmyHUD,
    type SpectatorVisionMode,
} from '../ui/hud/SpectatorArmyHUD';

/** Wall-clock budget per frame for seek re-simulation, so the page stays responsive. */
const SEEK_FRAME_BUDGET_MS = 12;

type InspectorTab = 'events' | 'commands' | 'movements' | 'charts';
type EventFilter = 'all' | 'combat' | 'formations' | 'morale';

export interface ReplayViewerCallbacks {
    onExitReplay: () => void;
}

export class ReplayViewer {
    private game: Game;
    private container: HTMLElement;
    private playbackBarElem!: HTMLElement;
    private inspectorDrawerElem!: HTMLElement;
    private inspectorBodyElem!: HTMLElement;
    private libraryModalElem!: HTMLElement;
    private highlightRailElem!: HTMLElement;
    private prevHighlightBtn!: HTMLButtonElement;
    private nextHighlightBtn!: HTMLButtonElement;
    private comparisonHud!: SpectatorArmyHUD;
    private callbacks: ReplayViewerCallbacks;

    public activeReplay: ReplayData | null = null;
    public highlights: ReplayTimelineMarker[] = [];
    /** A replay is loaded and driving the match (true even while paused). */
    public isActive: boolean = false;
    public playbackSpeed: number = 1.0;
    public currentReplayTimeMs: number = 0;
    public totalReplayTimeMs: number = 0;
    public nextTurnIndex: number = 0;
    public visionMode: SpectatorVisionMode = 'god';
    /** Simulated seconds a seek is still fast-forwarding to, or null. */
    private seekTargetSecs: number | null = null;
    /** Whether playback should resume once the current seek finishes. */
    private resumeAfterSeek: boolean = false;
    /** Pending world camera target to focus once a seek completes. */
    private pendingPanTarget: { x: number; y: number } | null = null;

    private inspectorOpen: boolean = false;
    private comparisonHudOpen: boolean = true;
    private activeTab: InspectorTab = 'events';
    private eventFilter: EventFilter = 'all';
    private lastInspectorRefreshMs: number = -9999;
    private lastComparisonRefreshMs: number = -9999;
    private libraryStatusText: string | null = null;
    private libraryStatusIsError: boolean = false;
    private pendingDeleteId: string | null = null;

    /** Playback is running (not paused, not finished). Kept for older callers. */
    public get isPlaying(): boolean {
        return this.isActive && !this.game.isPaused && !this.game.isGameOver;
    }

    constructor(game: Game, callbacks: ReplayViewerCallbacks) {
        this.game = game;
        this.callbacks = callbacks;

        this.container = h('div', {
            id: 'replay-viewer-overlay',
            className: 'replay-viewer-container hidden',
        });
        document.body.appendChild(this.container);

        this.initDOM();
    }

    private initDOM() {
        // 1. Playback Control Bar (safe DOM construction — zero innerHTML)
        const playPauseBtn = h('button', {
            id: 'btn-rep-playpause',
            className: 'editor-btn primary-glow',
            style: 'white-space: nowrap;',
            onClick: () => this.togglePlayPause(),
        }, 'Pause');

        const speedValues: Array<{ val: number; label: string }> = [
            { val: 0.5, label: '0.5x' },
            { val: 1.0, label: '1x' },
            { val: 2.0, label: '2x' },
            { val: 4.0, label: '4x' },
            { val: 8.0, label: '8x' },
        ];
        const speedButtons = speedValues.map(({ val, label }) =>
            h('button', {
                className: val === 1.0 ? 'size-btn active' : 'size-btn',
                style: 'white-space: nowrap;',
                attrs: { 'data-speed': String(val) },
                onClick: (ev) => {
                    const target = ev.currentTarget as HTMLElement;
                    const spd = parseFloat(target.dataset.speed || '1.0');
                    this.playbackSpeed = spd;
                    this.game.gameSpeed = spd;
                    this.playbackBarElem.querySelectorAll('.size-btn').forEach(b => b.classList.remove('active'));
                    target.classList.add('active');
                },
            }, label)
        );
        const speedGroup = h('div', { className: 'replay-speed-group' }, ...speedButtons);
        const leftGroup = h('div', { className: 'replay-playback-left' }, playPauseBtn, speedGroup);

        this.prevHighlightBtn = h('button', {
            id: 'btn-rep-prev-hl',
            type: 'button',
            className: 'editor-btn replay-hl-step-btn',
            style: 'white-space: nowrap;',
            title: 'Jump to previous battle highlight',
            onClick: () => this.stepHighlight('prev'),
        }, '◀ Prev') as HTMLButtonElement;

        this.nextHighlightBtn = h('button', {
            id: 'btn-rep-next-hl',
            type: 'button',
            className: 'editor-btn replay-hl-step-btn',
            style: 'white-space: nowrap;',
            title: 'Jump to next battle highlight',
            onClick: () => this.stepHighlight('next'),
        }, 'Next ▶') as HTMLButtonElement;

        const curTimeEl = h('span', {
            id: 'rep-time-current',
            style: 'font-variant-numeric: tabular-nums;',
        }, '00:00');
        const scrubber = h('input', {
            id: 'rep-scrubber',
            type: 'range',
            min: '0',
            max: '100',
            value: '0',
            className: 'editor-slider',
            style: 'width: 100%;',
            attrs: { 'aria-label': 'Replay timeline scrubber' },
        });
        scrubber.addEventListener('input', () => {
            const pct = parseFloat(scrubber.value) / 100;
            this.seekToTimestamp(pct * this.totalReplayTimeMs);
        });
        this.highlightRailElem = h('div', {
            id: 'rep-highlight-rail',
            className: 'replay-highlight-rail',
            attrs: { 'aria-label': 'Replay timeline highlight markers' },
        });
        const scrubberWrap = h('div', { className: 'replay-scrubber-wrap' },
            this.highlightRailElem,
            scrubber,
        );
        const totalTimeEl = h('span', {
            id: 'rep-time-total',
            style: 'font-variant-numeric: tabular-nums;',
        }, '00:00');
        const centerGroup = h(
            'div',
            { className: 'replay-playback-center' },
            this.prevHighlightBtn,
            curTimeEl,
            scrubberWrap,
            totalTimeEl,
            this.nextHighlightBtn,
        );

        const visSelect = h('select', {
            id: 'rep-vision-select',
            className: 'editor-select',
            style: 'width: 124px;',
            attrs: { 'aria-label': 'Fog of war perspective' },
        },
            h('option', { value: 'god' }, 'All Vision'),
            h('option', { value: 'p1' }, 'Blue Vision'),
            h('option', { value: 'p2' }, 'Red Vision'),
        );
        visSelect.addEventListener('change', () => {
            this.setVisionMode(visSelect.value as SpectatorVisionMode);
        });

        const compareToggleBtn = h('button', {
            id: 'btn-rep-compare-toggle',
            type: 'button',
            className: 'editor-btn primary-glow',
            style: 'white-space: nowrap;',
            title: 'Toggle Live Army & Economy Comparison HUD',
            onClick: () => this.toggleComparisonHUD(),
        }, 'Army HUD');

        const logToggleBtn = h('button', {
            id: 'btn-rep-stats-toggle',
            className: 'editor-btn',
            style: 'white-space: nowrap;',
            title: 'Toggle Battle Log, Movements & Charts',
            onClick: () => this.toggleInspectorDrawer(),
        }, 'Battle Log');

        const exportBtn = h('button', {
            id: 'btn-rep-export',
            className: 'editor-btn',
            style: 'white-space: nowrap;',
            title: 'Download this battle replay as a .rtsreplay.json file',
            onClick: () => {
                if (this.activeReplay) ReplayManager.downloadReplayFile(this.activeReplay);
            },
        }, 'Export');

        const exitBtn = h('button', {
            id: 'btn-rep-exit',
            className: 'editor-btn danger',
            style: 'white-space: nowrap;',
            onClick: () => {
                this.stopPlayback();
                this.callbacks.onExitReplay();
            },
        }, 'Exit');

        const rightGroup = h('div', { className: 'replay-playback-right' }, visSelect, compareToggleBtn, logToggleBtn, exportBtn, exitBtn);

        this.playbackBarElem = h('div', { className: 'replay-playback-bar' }, leftGroup, centerGroup, rightGroup);
        this.container.appendChild(this.playbackBarElem);

        // 2. Live Army & Economy Comparison + Vision Switcher Overlay (top-center)
        this.comparisonHud = new SpectatorArmyHUD({
            container: this.container,
            placement: 'replay',
            onVisionChange: (mode) => this.setVisionMode(mode),
            onJumpCamera: (pt) => {
                this.game.panCameraToWorld(pt.x, pt.y);
            },
        });

        // 3. Tactical Battle Log & Analytics Drawer (collapsed until toggled)
        this.inspectorBodyElem = h('div', { className: 'replay-inspector-body' });
        this.inspectorDrawerElem = h('aside', {
            id: 'replay-inspector-drawer',
            className: 'replay-inspector-drawer hidden',
            role: 'region',
            attrs: { 'aria-label': 'Battle Replay Inspector' },
        });
        this.container.appendChild(this.inspectorDrawerElem);

        // 4. Library Modal
        this.libraryModalElem = h('div', {
            className: 'editor-modal-overlay hidden',
            role: 'dialog',
            attrs: { 'aria-modal': 'true', 'aria-label': 'Match Replays Theater' },
        });
        this.container.appendChild(this.libraryModalElem);
    }

    public toggleComparisonHUD(force?: boolean): void {
        this.comparisonHudOpen = force !== undefined ? force : !this.comparisonHudOpen;
        this.comparisonHud.setVisible(this.isActive && this.comparisonHudOpen);
        const btn = this.playbackBarElem.querySelector('#btn-rep-compare-toggle');
        btn?.classList.toggle('primary-glow', this.comparisonHudOpen);
        if (this.isActive && this.comparisonHudOpen) {
            this.refreshComparisonHUD();
        }
    }

    public setVisionMode(mode: SpectatorVisionMode): void {
        this.visionMode = mode;
        const visSelect = this.playbackBarElem.querySelector('#rep-vision-select') as HTMLSelectElement | null;
        if (visSelect && visSelect.value !== mode) {
            visSelect.value = mode;
        }
        this.applyVisionMode();
        this.comparisonHud.setActiveVisionButton(mode);
    }

    public jumpToHighlight(marker: ReplayTimelineMarker): void {
        if (!this.activeReplay) return;
        const leadInMs = Math.max(0, marker.timestampMs - 2500);
        if (marker.x !== 0 || marker.y !== 0) {
            this.pendingPanTarget = { x: marker.x, y: marker.y };
            this.game.panCameraToWorld(marker.x, marker.y);
        }
        this.resumeAfterSeek = true;
        this.seekToTimestamp(leadInMs);
    }

    public stepHighlight(direction: 'prev' | 'next'): ReplayTimelineMarker | null {
        const target = findAdjacentHighlight(this.highlights, this.currentReplayTimeMs, direction);
        if (!target) return null;
        this.jumpToHighlight(target);
        return target;
    }

    private renderHighlightMarkers(): void {
        if (!this.activeReplay) {
            this.highlights = [];
            this.highlightRailElem.replaceChildren();
            this.prevHighlightBtn.disabled = true;
            this.nextHighlightBtn.disabled = true;
            return;
        }
        this.highlights = extractReplayHighlights(this.activeReplay);
        const hasHighlights = this.highlights.length > 0;
        this.prevHighlightBtn.disabled = !hasHighlights;
        this.nextHighlightBtn.disabled = !hasHighlights;

        const pins = this.highlights.map((marker) => {
            const stamp = formatHighlightTimestamp(marker.timestampMs);
            const tip = `[${stamp}] ${marker.label}: ${marker.summary}`;
            return h('button', {
                type: 'button',
                className: `replay-hl-pin cat-${marker.category}`,
                style: `left: ${marker.pct.toFixed(2)}%; background: ${marker.color};`,
                title: tip,
                attrs: {
                    'data-hl-id': marker.id,
                    'aria-label': tip,
                },
                onClick: (ev) => {
                    ev.stopPropagation();
                    this.jumpToHighlight(marker);
                },
            });
        });
        this.highlightRailElem.replaceChildren(...pins);
    }

    private syncActiveHighlightPin(): void {
        if (this.highlights.length === 0) return;
        const curMs = this.currentReplayTimeMs;
        const pins = this.highlightRailElem.querySelectorAll('.replay-hl-pin');
        pins.forEach((pin, idx) => {
            const marker = this.highlights[idx];
            if (!marker) return;
            const isNear = Math.abs(marker.timestampMs - curMs) <= 3500;
            pin.classList.toggle('active', isNear);
        });
    }

    private refreshComparisonHUD(): void {
        if (!this.isActive || !this.comparisonHudOpen) return;
        const snap = collectSpectatorComparisonSnapshot(this.game);
        this.comparisonHud.update(snap);
        this.lastComparisonRefreshMs = this.currentReplayTimeMs;
    }

    public toggleInspectorDrawer(force?: boolean): void {
        this.inspectorOpen = force !== undefined ? force : !this.inspectorOpen;
        this.inspectorDrawerElem.classList.toggle('hidden', !this.inspectorOpen);
        const btn = this.playbackBarElem.querySelector('#btn-rep-stats-toggle');
        btn?.classList.toggle('primary-glow', this.inspectorOpen);
        if (this.inspectorOpen) {
            this.renderInspectorDrawer();
        }
    }

    private renderInspectorDrawer(): void {
        const replay = this.activeReplay;
        if (!replay) return;

        const tabs: Array<{ id: InspectorTab; label: string }> = [
            { id: 'events', label: `Events (${replay.combatEvents?.length || 0})` },
            { id: 'commands', label: `Orders (${this.countCommands(replay)})` },
            { id: 'movements', label: `Moves (${replay.movementSnapshots?.length || 0})` },
            { id: 'charts', label: 'Charts' },
        ];

        const header = h('div', { className: 'replay-inspector-header' },
            h('div', { style: 'min-width: 0;' },
                h('div', { className: 'replay-inspector-title' }, replay.title || 'Recorded Battle'),
                h('div', { className: 'replay-inspector-sub' },
                    `${replay.mapName} · ${this.formatDuration(replay.durationSecs)}${replay.winnerFaction ? ` · ${replay.winnerFaction} Win` : ''}`
                ),
            ),
            h('button', {
                className: 'modal-close-btn',
                title: 'Close Battle Log',
                attrs: { 'aria-label': 'Close Battle Log' },
                onClick: () => this.toggleInspectorDrawer(false),
            }, '×'),
        );

        const tabRow = h('div', { className: 'replay-inspector-tabs' },
            ...tabs.map(t =>
                h('button', {
                    className: t.id === this.activeTab ? 'replay-tab-btn active' : 'replay-tab-btn',
                    onClick: () => {
                        this.activeTab = t.id;
                        this.renderInspectorDrawer();
                    },
                }, t.label)
            )
        );

        this.inspectorBodyElem.replaceChildren();
        if (this.activeTab === 'events') {
            this.renderEventsTab(replay);
        } else if (this.activeTab === 'commands') {
            this.renderCommandsTab(replay);
        } else if (this.activeTab === 'movements') {
            this.renderMovementsTab(replay);
        } else {
            this.renderChartsTab(replay);
        }

        this.inspectorDrawerElem.replaceChildren(header, tabRow, this.inspectorBodyElem);
        this.lastInspectorRefreshMs = this.currentReplayTimeMs;
    }

    private renderEventsTab(replay: ReplayData): void {
        const allEvents = replay.combatEvents ?? [];
        const filters: Array<{ id: EventFilter; label: string }> = [
            { id: 'all', label: 'All' },
            { id: 'combat', label: 'Combat' },
            { id: 'formations', label: 'Formations' },
            { id: 'morale', label: 'Morale' },
        ];

        const filterRow = h('div', { className: 'replay-filter-row' },
            ...filters.map(f =>
                h('button', {
                    className: f.id === this.eventFilter ? 'replay-filter-btn active' : 'replay-filter-btn',
                    onClick: () => {
                        this.eventFilter = f.id;
                        this.renderInspectorDrawer();
                    },
                }, f.label)
            )
        );
        this.inspectorBodyElem.appendChild(filterRow);

        const filtered = allEvents.filter(ev => {
            if (this.eventFilter === 'all') return true;
            if (this.eventFilter === 'combat') {
                return ev.kind === 'kill' || ev.kind === 'building_destroyed' || ev.kind === 'hero_slain' || ev.kind === 'wave_cleared' || ev.kind === 'objective';
            }
            if (this.eventFilter === 'formations') return ev.kind === 'formation';
            return ev.kind === 'morale_rout' || ev.kind === 'ability';
        });

        if (filtered.length === 0) {
            this.inspectorBodyElem.appendChild(
                h('div', { className: 'replay-empty-note' }, 'No recorded events match this filter.')
            );
            return;
        }

        const list = h('div', { className: 'replay-event-list' });
        for (const ev of filtered) {
            const isPast = ev.timestampMs <= this.currentReplayTimeMs + 500;
            const dotColor = this.eventKindColor(ev);
            const row = h('button', {
                className: isPast ? 'replay-event-row reached' : 'replay-event-row',
                title: 'Click to jump playback and center camera on this event',
                onClick: () => this.jumpToEvent(ev),
            },
                h('span', { className: 'replay-event-time' }, this.formatDuration(Math.floor(ev.timestampMs / 1000))),
                h('span', { className: 'replay-event-dot', style: `background: ${dotColor};` }),
                h('span', { className: 'replay-event-text' }, ev.summary),
            );
            list.appendChild(row);
        }
        this.inspectorBodyElem.appendChild(list);
    }

    private renderCommandsTab(replay: ReplayData): void {
        const rows: Array<{ timestampMs: number; turn: number; cmd: NetworkCommand }> = [];
        for (const entry of replay.turns) {
            for (const cmd of entry.commands) {
                rows.push({ timestampMs: entry.timestampMs, turn: entry.turn, cmd });
            }
        }
        if (rows.length === 0) {
            this.inspectorBodyElem.appendChild(
                h('div', { className: 'replay-empty-note' }, 'No player commands were recorded in this match.')
            );
            return;
        }

        const list = h('div', { className: 'replay-event-list' });
        for (const { timestampMs, cmd } of rows) {
            const isPast = timestampMs <= this.currentReplayTimeMs + 500;
            const sideColor = cmd.playerIndex === 0 ? '#60a5fa' : '#f87171';
            const label = this.describeCommand(cmd);
            const row = h('button', {
                className: isPast ? 'replay-event-row reached' : 'replay-event-row',
                title: 'Click to seek replay to this order',
                onClick: () => {
                    if (typeof cmd.targetX === 'number' && typeof cmd.targetY === 'number') {
                        this.pendingPanTarget = { x: cmd.targetX, y: cmd.targetY };
                    }
                    this.seekToTimestamp(timestampMs);
                },
            },
                h('span', { className: 'replay-event-time' }, this.formatDuration(Math.floor(timestampMs / 1000))),
                h('span', { className: 'replay-event-dot', style: `background: ${sideColor};` }),
                h('span', { className: 'replay-event-text' }, label),
            );
            list.appendChild(row);
        }
        this.inspectorBodyElem.appendChild(list);
    }

    private renderMovementsTab(replay: ReplayData): void {
        const snaps = replay.movementSnapshots ?? [];
        if (snaps.length === 0) {
            this.inspectorBodyElem.appendChild(
                h('div', { className: 'replay-empty-note' }, 'This replay predates movement keyframe logging (v3+).')
            );
            return;
        }

        const nearest = this.findNearestSnapshot(snaps, this.currentReplayTimeMs);
        const p1Units = nearest.units.filter(u => u.f === 0);
        const p2Units = nearest.units.filter(u => u.f === 1);

        const formSummary = new Map<number, number>();
        for (const u of p1Units) {
            formSummary.set(u.fm, (formSummary.get(u.fm) || 0) + 1);
        }
        const formText = Array.from(formSummary.entries())
            .sort((a, b) => b[1] - a[1])
            .slice(0, 3)
            .map(([fm, count]) => `${getFormationInfo(fm as FormationType).shortName}: ${count}`)
            .join(' · ') || 'No active squads';

        const summaryBox = h('div', { className: 'replay-move-summary' },
            h('div', { className: 'replay-move-headline' },
                `Keyframe ${this.formatDuration(Math.floor(nearest.timestampMs / 1000))} · Turn ${nearest.turn}`
            ),
            h('div', { className: 'replay-move-metrics' },
                h('span', { style: 'color: #60a5fa;' }, `P1 Active: ${p1Units.length}`),
                h('span', { style: 'color: #64748b;' }, '·'),
                h('span', { style: 'color: #f87171;' }, `P2 Active: ${p2Units.length}`),
                h('span', { style: 'color: #64748b;' }, '·'),
                h('span', { style: 'color: #cbd5e1;' }, `${snaps.length} Frames`),
            ),
            h('div', { className: 'replay-move-forms' }, `P1 Formations: ${formText}`),
        );
        this.inspectorBodyElem.appendChild(summaryBox);

        const list = h('div', { className: 'replay-event-list' });
        // Show up to 80 evenly spaced movement keyframes so scrubbing stays snappy
        const stride = Math.max(1, Math.ceil(snaps.length / 80));
        for (let idx = 0; idx < snaps.length; idx += stride) {
            const snap = snaps[idx];
            let c1 = 0;
            let c2 = 0;
            for (const u of snap.units) {
                if (u.f === 0) c1++;
                else if (u.f === 1) c2++;
            }
            const isCurrent = snap === nearest;
            const row = h('button', {
                className: isCurrent ? 'replay-event-row active' : 'replay-event-row',
                onClick: () => this.seekToTimestamp(snap.timestampMs),
            },
                h('span', { className: 'replay-event-time' }, this.formatDuration(Math.floor(snap.timestampMs / 1000))),
                h('span', { className: 'replay-event-text' }, `P1 ${c1} units · P2 ${c2} units`),
            );
            list.appendChild(row);
        }
        this.inspectorBodyElem.appendChild(list);
    }

    private renderChartsTab(replay: ReplayData): void {
        const stats = replay.stats ?? [];
        if (stats.length < 2) {
            this.inspectorBodyElem.appendChild(
                h('div', { className: 'replay-empty-note' }, 'Not enough timeline samples recorded for charts.')
            );
            return;
        }

        const latest = stats[stats.length - 1];
        const summary = h('div', { className: 'replay-move-summary' },
            h('div', { className: 'replay-move-metrics' },
                h('span', { style: 'color: #60a5fa;' }, `P1 APM ${latest.p1APM}`),
                h('span', { style: 'color: #64748b;' }, '·'),
                h('span', { style: 'color: #f87171;' }, `P2 APM ${latest.p2APM}`),
            ),
            h('div', { className: 'replay-move-forms' },
                `Final Army Value: P1 ${latest.p1ArmyValue} vs P2 ${latest.p2ArmyValue}`
            ),
        );

        const armyChart = this.buildDualLineSvg(
            'Army Value Over Time',
            stats,
            s => s.p1ArmyValue,
            s => s.p2ArmyValue,
        );
        const goldChart = this.buildDualLineSvg(
            'Gold Reserve Over Time',
            stats,
            s => s.p1GoldHarvested,
            s => s.p2GoldHarvested,
        );

        this.inspectorBodyElem.appendChild(summary);
        this.inspectorBodyElem.appendChild(armyChart);
        this.inspectorBodyElem.appendChild(goldChart);
    }

    private buildDualLineSvg(
        title: string,
        stats: ReplayTimeSeriesSample[],
        getP1: (s: ReplayTimeSeriesSample) => number,
        getP2: (s: ReplayTimeSeriesSample) => number,
    ): HTMLElement {
        const W = 290;
        const H = 96;
        const pad = 10;
        const maxT = Math.max(1, stats[stats.length - 1].timestampMs);
        let maxV = 10;
        for (const s of stats) {
            maxV = Math.max(maxV, getP1(s), getP2(s));
        }

        const toPoints = (getter: (s: ReplayTimeSeriesSample) => number): string =>
            stats.map(s => {
                const x = pad + (s.timestampMs / maxT) * (W - pad * 2);
                const y = H - pad - (getter(s) / maxV) * (H - pad * 2);
                return `${x.toFixed(1)},${y.toFixed(1)}`;
            }).join(' ');

        const curX = pad + Math.min(1, this.currentReplayTimeMs / maxT) * (W - pad * 2);

        const svg = svgNode('svg', {
            viewBox: `0 0 ${W} ${H}`,
            width: W,
            height: H,
            class: 'replay-chart-svg',
        });
        svg.appendChild(svgNode('rect', { x: 0, y: 0, width: W, height: H, rx: 4, fill: '#0f172a' }));
        svg.appendChild(svgNode('line', { x1: pad, y1: H - pad, x2: W - pad, y2: H - pad, stroke: '#334155', 'stroke-width': 1 }));
        svg.appendChild(svgNode('polyline', { fill: 'none', stroke: '#60a5fa', 'stroke-width': 2, points: toPoints(getP1) }));
        svg.appendChild(svgNode('polyline', { fill: 'none', stroke: '#f87171', 'stroke-width': 2, points: toPoints(getP2) }));
        svg.appendChild(svgNode('line', {
            x1: curX.toFixed(1),
            y1: pad,
            x2: curX.toFixed(1),
            y2: H - pad,
            stroke: '#fbbf24',
            'stroke-width': 1.2,
            'stroke-dasharray': '3,3',
        }));

        return h('div', { className: 'replay-chart-card' },
            h('div', { className: 'replay-chart-title' }, title),
            svg,
        );
    }

    private findNearestSnapshot(snaps: ReplayMovementSnapshot[], targetMs: number): ReplayMovementSnapshot {
        let best = snaps[0];
        let bestDist = Math.abs(best.timestampMs - targetMs);
        for (let i = 1; i < snaps.length; i++) {
            const d = Math.abs(snaps[i].timestampMs - targetMs);
            if (d < bestDist) {
                bestDist = d;
                best = snaps[i];
            }
        }
        return best;
    }

    private jumpToEvent(ev: ReplayCombatEvent): void {
        this.pendingPanTarget = { x: ev.x, y: ev.y };
        this.seekToTimestamp(ev.timestampMs);
        this.game.panCameraToWorld(ev.x, ev.y);
    }

    private eventKindColor(ev: ReplayCombatEvent): string {
        switch (ev.kind) {
            case 'formation': return '#38bdf8';
            case 'hero_slain': return '#f59e0b';
            case 'building_destroyed': return '#fb7185';
            case 'objective': return '#fbbf24';
            case 'morale_rout': return '#a855f7';
            case 'ability': return '#34d399';
            case 'wave_cleared': return '#22c55e';
            default: return ev.faction === 0 ? '#60a5fa' : '#f87171';
        }
    }

    private describeCommand(cmd: NetworkCommand): string {
        const side = cmd.playerIndex === 0 ? 'P1' : 'P2';
        const n = cmd.entityIds?.length ?? 0;
        switch (cmd.type) {
            case 'MOVE': return `${side} Move ${n} unit${n === 1 ? '' : 's'} to (${Math.round(cmd.targetX ?? 0)}, ${Math.round(cmd.targetY ?? 0)})`;
            case 'ATTACK_MOVE': return `${side} Attack-Move ${n} unit${n === 1 ? '' : 's'}`;
            case 'PATROL': return `${side} Patrol ${n} unit${n === 1 ? '' : 's'}`;
            case 'ATTACK_TARGET': return `${side} Focus target (${n} unit${n === 1 ? '' : 's'})`;
            case 'TRAIN_UNIT': return `${side} Train ${cmd.unitName || 'unit'}`;
            case 'BUILD_STRUCTURE': return `${side} Build ${cmd.buildingType || 'structure'}`;
            case 'MORALE_ABILITY': {
                if (cmd.abilityName === 'set_formation') {
                    const info = getFormationInfo((cmd.value ?? 0) as FormationType);
                    return `${side} Form ${info.name} (${n} unit${n === 1 ? '' : 's'})`;
                }
                return `${side} Morale: ${cmd.abilityName || 'ability'}`;
            }
            case 'CAST_SPELL': return `${side} Cast ${cmd.spellName || 'spell'}`;
            case 'COMMANDER_ABILITY': return `${side} Commander: ${cmd.abilityName || 'ability'}`;
            case 'RESEARCH': return `${side} Research ${cmd.techName || 'tech'}`;
            case 'SET_RALLY': return `${side} Set rally point`;
            case 'HOLD_POSITION': return `${side} Hold position (${n} unit${n === 1 ? '' : 's'})`;
            case 'SET_STANCE': return `${side} Change stance (${n} unit${n === 1 ? '' : 's'})`;
            case 'STOP': return `${side} Stop (${n} unit${n === 1 ? '' : 's'})`;
            default: return `${side} ${cmd.type}`;
        }
    }

    private countCommands(replay: ReplayData): number {
        let total = 0;
        for (const t of replay.turns) total += t.commands.length;
        return total;
    }

    public openLibraryModal() {
        this.container.classList.remove('hidden');
        this.playbackBarElem.classList.add('hidden');
        this.inspectorDrawerElem.classList.add('hidden');
        this.comparisonHud.setVisible(false);
        this.libraryModalElem.classList.remove('hidden');
        this.renderLibraryModal();
    }

    private renderLibraryModal() {
        const replays = ReplayManager.getAllReplays();

        const header = h('div', { className: 'editor-modal-header' },
            h('h3', null, 'Battle Replays Theater'),
            h('div', { style: 'display: flex; gap: 8px; align-items: center;' },
                h('button', {
                    id: 'btn-import-replay',
                    className: 'editor-btn',
                    style: 'white-space: nowrap;',
                    onClick: () => this.triggerImportReplay(),
                }, 'Import .json'),
                h('button', {
                    id: 'btn-close-replay-lib',
                    className: 'modal-close-btn',
                    attrs: { 'aria-label': 'Close Replay Theater' },
                    onClick: () => {
                        this.libraryStatusText = null;
                        this.pendingDeleteId = null;
                        this.container.classList.add('hidden');
                        this.callbacks.onExitReplay();
                    },
                }, '×'),
            ),
        );

        const bodyChildren: Array<HTMLElement> = [];
        if (this.libraryStatusText) {
            bodyChildren.push(
                h('div', {
                    className: 'replay-status-banner',
                    style: this.libraryStatusIsError
                        ? 'background: rgba(127, 29, 29, 0.55); border-color: #f87171; color: #fecaca;'
                        : 'background: rgba(6, 78, 59, 0.55); border-color: #34d399; color: #a7f3d0;',
                }, this.libraryStatusText)
            );
        }

        if (replays.length === 0) {
            bodyChildren.push(
                h('div', { className: 'empty-inspector', style: 'padding: 36px 14px;' },
                    h('p', { style: 'font-size: 1.05rem; color: #fef08a; margin-bottom: 6px;' }, 'No recorded battles yet.'),
                    h('p', { style: 'font-size: 0.85rem; color: #94a3b8; max-width: 520px; margin: 0 auto;' },
                        'Completed matches are automatically recorded with player orders, unit movement keyframes, formation changes, and combat logs. You can also export an in-progress battle from the Pause menu or import a .rtsreplay.json file.'
                    ),
                )
            );
        } else {
            const grid = h('div', { className: 'custom-maps-catalog-grid' },
                ...replays.map(r => this.buildReplayCard(r))
            );
            bodyChildren.push(grid);
        }

        const body = h('div', { className: 'editor-modal-body modal-scroll', style: 'padding: 16px;' }, ...bodyChildren);
        const box = h('div', { className: 'editor-modal-box wide', style: 'width: 780px; max-height: 85vh;' }, header, body);
        this.libraryModalElem.replaceChildren(box);
    }

    private buildReplayCard(r: ReplayData): HTMLElement {
        const cmdCount = this.countCommands(r);
        const eventCount = r.combatEvents?.length ?? 0;
        const moveCount = r.movementSnapshots?.length ?? 0;
        const highlightCount = extractReplayHighlights(r).length;
        const dateStr = `${new Date(r.dateRecorded).toLocaleDateString()} ${new Date(r.dateRecorded).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
        const isConfirmingDel = this.pendingDeleteId === r.id;

        const p1 = `${r.players?.[0]?.name || 'P1'} (${r.players?.[0]?.faction || 'Humans'})`;
        const p2 = `${r.players?.[1]?.name || 'AI/P2'} (${r.players?.[1]?.faction || 'Orcs'})`;

        return h('div', { className: 'custom-map-card', attrs: { 'data-id': r.id } },
            h('div', { className: 'cm-header' },
                h('h4', { className: 'cm-title' }, r.title || 'Recorded Battle'),
                h('span', { style: 'font-variant-numeric: tabular-nums; font-size: 0.82rem; font-weight: 700; color: #fbbf24;' },
                    this.formatDuration(r.durationSecs)
                ),
            ),
            h('div', { className: 'cm-desc', style: 'font-size: 0.78rem; line-height: 1.45;' },
                h('div', null, 'Map: ', h('strong', null, r.mapName)),
                h('div', null,
                    h('strong', { style: 'color: #60a5fa;' }, p1),
                    ' vs ',
                    h('strong', { style: 'color: #f87171;' }, p2),
                ),
                h('div', { style: 'color: #94a3b8; margin-top: 3px; font-variant-numeric: tabular-nums;' },
                    `${highlightCount} highlights · ${cmdCount} orders · ${eventCount} events · ${moveCount} keyframes`
                ),
            ),
            h('div', { className: 'cm-meta' },
                h('span', null, dateStr),
                r.winnerFaction
                    ? h('span', { style: 'color: #fbbf24; font-weight: 700;' }, `${r.winnerFaction} Win`)
                    : null,
            ),
            h('div', { className: 'cm-actions' },
                h('button', {
                    className: 'editor-btn primary-glow btn-play-rep',
                    style: 'flex: 1; white-space: nowrap;',
                    attrs: { 'data-id': r.id },
                    onClick: () => {
                        const target = ReplayManager.getReplay(r.id);
                        if (target) this.startPlayback(target);
                    },
                }, 'Watch'),
                h('button', {
                    className: 'editor-btn btn-export-rep',
                    style: 'white-space: nowrap;',
                    title: 'Download .rtsreplay.json file',
                    attrs: { 'data-id': r.id },
                    onClick: () => {
                        const target = ReplayManager.getReplay(r.id);
                        if (target) {
                            ReplayManager.downloadReplayFile(target);
                            this.setLibraryStatus(`Exported "${target.title}".`, false);
                        }
                    },
                }, 'Download'),
                h('button', {
                    className: 'editor-btn danger btn-del-rep',
                    style: 'white-space: nowrap;',
                    title: isConfirmingDel ? 'Click again to permanently delete' : 'Delete replay',
                    attrs: { 'data-id': r.id },
                    onClick: () => {
                        if (this.pendingDeleteId === r.id) {
                            ReplayManager.deleteReplay(r.id);
                            this.pendingDeleteId = null;
                            this.setLibraryStatus(`Deleted "${r.title || 'Recorded Battle'}".`, false);
                            this.renderLibraryModal();
                        } else {
                            this.pendingDeleteId = r.id;
                            this.renderLibraryModal();
                        }
                    },
                }, isConfirmingDel ? 'Confirm?' : 'Delete'),
            ),
        );
    }

    private setLibraryStatus(msg: string, isError: boolean): void {
        this.libraryStatusText = msg;
        this.libraryStatusIsError = isError;
        this.renderLibraryModal();
    }

    public startPlayback(replay: ReplayData) {
        this.activeReplay = replay;
        this.libraryModalElem.classList.add('hidden');
        this.playbackBarElem.classList.remove('hidden');
        this.container.classList.remove('hidden');
        this.inspectorOpen = false;
        this.inspectorDrawerElem.classList.add('hidden');
        this.playbackBarElem.querySelector('#btn-rep-stats-toggle')?.classList.remove('primary-glow');

        this.totalReplayTimeMs = replay.durationSecs * 1000;
        this.playbackSpeed = 1.0;
        this.game.gameSpeed = 1.0;
        this.playbackBarElem.querySelectorAll('.size-btn').forEach(b => {
            b.classList.toggle('active', (b as HTMLElement).dataset.speed === '1');
        });
        this.isActive = true;
        this.seekTargetSecs = null;
        this.pendingPanTarget = null;
        this.lastComparisonRefreshMs = -9999;
        this.renderHighlightMarkers();
        this.restartSimulation();
        this.game.isPaused = false;
        this.setPlayPauseLabel();
        this.comparisonHud.setVisible(this.comparisonHudOpen);
        this.playbackBarElem.querySelector('#btn-rep-compare-toggle')?.classList.toggle('primary-glow', this.comparisonHudOpen);
        this.refreshComparisonHUD();

        const totElem = this.playbackBarElem.querySelector('#rep-time-total');
        if (totElem) totElem.textContent = this.formatDuration(replay.durationSecs);
    }

    /**
     * Launches a replay straight into a highlighted moment with a brief 3-second
     * tactical lead-in and optional world-coordinate camera focus.
     */
    public startPlaybackAt(replay: ReplayData, timestampMs: number, focusX?: number, focusY?: number): void {
        this.startPlayback(replay);
        const leadInMs = Math.max(0, Math.min(timestampMs - 3000, this.totalReplayTimeMs));
        if (typeof focusX === 'number' && typeof focusY === 'number' && Number.isFinite(focusX) && Number.isFinite(focusY)) {
            this.pendingPanTarget = { x: focusX, y: focusY };
            this.game.panCameraToWorld(focusX, focusY);
        }
        this.toggleInspectorDrawer(true);
        if (leadInMs > 0) {
            this.resumeAfterSeek = true;
            this.seekToTimestamp(leadInMs);
        }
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
        this.pendingPanTarget = null;
        this.activeReplay = null;
        this.highlights = [];
        this.highlightRailElem.replaceChildren();
        this.inspectorOpen = false;
        this.inspectorDrawerElem.classList.add('hidden');
        this.comparisonHud.setVisible(false);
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
        btn.textContent = finished ? 'Replay Again' : (running ? 'Pause' : 'Resume');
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

        if (this.inspectorOpen && Math.abs(this.currentReplayTimeMs - this.lastInspectorRefreshMs) >= 1500) {
            this.renderInspectorDrawer();
        }

        if (this.comparisonHudOpen && Math.abs(this.currentReplayTimeMs - this.lastComparisonRefreshMs) >= 250) {
            this.refreshComparisonHUD();
        }
        this.syncActiveHighlightPin();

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
        if (this.pendingPanTarget) {
            this.game.panCameraToWorld(this.pendingPanTarget.x, this.pendingPanTarget.y);
            this.pendingPanTarget = null;
        }
        if (this.inspectorOpen) {
            this.renderInspectorDrawer();
        }
        this.refreshComparisonHUD();
    }

    /**
     * Which side the fog is drawn for. Only the render-side vision faction
     * changes: playerFaction is simulation state (AI, damage, spawns), and
     * switching it mid-replay used to change the match being replayed.
     */
    private applyVisionMode() {
        applySpectatorVisionMode(this.game, this.visionMode);
    }

    private triggerImportReplay() {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = '.json,.rtsreplay';
        input.onchange = (e) => {
            const file = (e.target as HTMLInputElement).files?.[0];
            if (!file) return;
            const MAX_REPLAY_IMPORT_BYTES = 10 * 1024 * 1024;
            if (file.size > MAX_REPLAY_IMPORT_BYTES) {
                this.setLibraryStatus(`Replay file too large (${Math.round(file.size / 1024)} KB). Max allowed is 10 MB.`, true);
                return;
            }
            const reader = new FileReader();
            reader.onload = (evt) => {
                try {
                    const str = evt.target?.result as string;
                    const rep = ReplayManager.importReplayFromJSON(str);
                    this.setLibraryStatus(`Imported battle replay "${rep.title}".`, false);
                } catch (err: unknown) {
                    const msg = err instanceof Error ? err.message : 'Unknown error';
                    this.setLibraryStatus(`Failed to import replay: ${msg}`, true);
                }
            };
            reader.readAsText(file);
        };
        input.click();
    }

    private formatDuration(secs: number): string {
        const clamped = Math.max(0, Math.floor(secs));
        const m = Math.floor(clamped / 60);
        const s = clamped % 60;
        return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
    }
}
