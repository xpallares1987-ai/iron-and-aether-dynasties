import { h } from '../ui/dom';
import type { AIPersonalityId } from '../ai/AIPersonality';
import {
    AITournamentManager,
    TOURNAMENT_FACTION_LABELS,
    TOURNAMENT_MAP_OPTIONS,
    type TournamentDifficulty,
    type TournamentFaction,
    type TournamentMatch,
    type TournamentMatchId,
} from './AITournamentManager';

export interface AITournamentModalCallbacks {
    onWatchLiveMatch: (matchId: TournamentMatchId) => void;
    onClose?: () => void;
    onPlayClick?: () => void;
}

function formatDuration(secs: number): string {
    const clamped = Math.max(0, Math.floor(secs));
    const m = Math.floor(clamped / 60);
    const s = clamped % 60;
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
}

function factionTitle(faction: TournamentFaction | null): string {
    if (!faction) return 'TBD';
    const meta = TOURNAMENT_FACTION_LABELS[faction];
    return `${meta.dynasty} (${faction})`;
}

/**
 * Interactive 4-Faction Single-Elimination AI Tournament Bracket Modal.
 * Pure DOM construction via h() — zero innerHTML sinks.
 */
export class AITournamentModal {
    public readonly overlayEl: HTMLElement;
    private readonly manager: AITournamentManager;
    private readonly callbacks: AITournamentModalCallbacks;
    private isModalOpen: boolean = false;
    private statusBannerText: string | null = null;

    constructor(manager: AITournamentManager, callbacks: AITournamentModalCallbacks, parent?: HTMLElement) {
        this.manager = manager;
        this.callbacks = callbacks;

        this.overlayEl = h('div', {
            id: 'ai-tournament-modal',
            className: 'overlay hidden',
            role: 'dialog',
            attrs: {
                'aria-modal': 'true',
                'aria-label': 'AI vs AI Championship Bracket',
            },
        });

        const mount = parent || (typeof document !== 'undefined' ? document.body : null);
        if (mount) {
            mount.appendChild(this.overlayEl);
        }
    }

    public isOpen(): boolean {
        return this.isModalOpen;
    }

    public open(bannerMessage?: string): void {
        if (bannerMessage !== undefined) {
            this.statusBannerText = bannerMessage;
        }
        this.isModalOpen = true;
        this.overlayEl.classList.remove('hidden');
        this.render();
    }

    public close(): void {
        this.isModalOpen = false;
        this.overlayEl.classList.add('hidden');
        this.callbacks.onClose?.();
    }

    public render(): void {
        const state = this.manager.getState();

        const header = h('div', { className: 'trn-header' },
            h('div', null,
                h('h2', { className: 'trn-title' }, 'AI vs AI Championship Bracket'),
                h('div', { className: 'trn-subtitle' },
                    `4-Faction Single Elimination · ${state.mapName} · ${state.difficulty} AI`,
                ),
            ),
            h('button', {
                id: 'btn-trn-close',
                type: 'button',
                className: 'secondary-btn',
                style: 'white-space: nowrap;',
                onClick: () => {
                    this.callbacks.onPlayClick?.();
                    this.close();
                },
            }, 'Close'),
        );

        // Configuration controls strip
        const mapSelect = h('select', {
            id: 'trn-map-select',
            className: 'ai-personality-select',
            attrs: { 'aria-label': 'Tournament arena map' },
        }, ...TOURNAMENT_MAP_OPTIONS.map((opt) =>
            h('option', { value: opt.id, attrs: opt.id === state.mapId ? { selected: 'selected' } : undefined }, opt.name),
        )) as HTMLSelectElement;
        mapSelect.value = state.mapId;
        mapSelect.addEventListener('change', () => {
            this.manager.updateSettings({ mapId: mapSelect.value });
            this.render();
        });

        const diffSelect = h('select', {
            id: 'trn-diff-select',
            className: 'ai-personality-select',
            attrs: { 'aria-label': 'Tournament AI difficulty' },
        }, ...(['Easy', 'Medium', 'Hard', 'Brutal'] as TournamentDifficulty[]).map((d) =>
            h('option', { value: d, attrs: d === state.difficulty ? { selected: 'selected' } : undefined }, d),
        )) as HTMLSelectElement;
        diffSelect.value = state.difficulty;
        diffSelect.addEventListener('change', () => {
            this.manager.updateSettings({ difficulty: diffSelect.value as TournamentDifficulty });
            this.render();
        });

        const styleSelect = h('select', {
            id: 'trn-style-select',
            className: 'ai-personality-select',
            attrs: { 'aria-label': 'Tournament AI strategic style' },
        },
            h('option', { value: 'balanced', attrs: state.aiPersonality === 'balanced' ? { selected: 'selected' } : undefined }, 'Balanced'),
            h('option', { value: 'rusher', attrs: state.aiPersonality === 'rusher' ? { selected: 'selected' } : undefined }, 'Rusher'),
            h('option', { value: 'boomer', attrs: state.aiPersonality === 'boomer' ? { selected: 'selected' } : undefined }, 'Boomer'),
            h('option', { value: 'turtle', attrs: state.aiPersonality === 'turtle' ? { selected: 'selected' } : undefined }, 'Turtle'),
        ) as HTMLSelectElement;
        styleSelect.value = state.aiPersonality;
        styleSelect.addEventListener('change', () => {
            this.manager.updateSettings({ aiPersonality: styleSelect.value as AIPersonalityId });
            this.render();
        });

        const shuffleBtn = h('button', {
            id: 'btn-trn-shuffle',
            type: 'button',
            className: 'secondary-btn',
            style: 'white-space: nowrap;',
            onClick: () => {
                this.callbacks.onPlayClick?.();
                this.statusBannerText = 'Seeded a fresh bracket.';
                this.manager.createNewBracket({
                    difficulty: state.difficulty,
                    mapId: state.mapId,
                    aiPersonality: state.aiPersonality,
                    shuffle: true,
                });
                this.render();
            },
        }, 'New Shuffled Bracket');

        const controlsBar = h('div', { className: 'trn-controls' },
            h('label', { className: 'trn-control-field' },
                h('span', null, 'Arena'),
                mapSelect,
            ),
            h('label', { className: 'trn-control-field' },
                h('span', null, 'Difficulty'),
                diffSelect,
            ),
            h('label', { className: 'trn-control-field' },
                h('span', null, 'AI Style'),
                styleSelect,
            ),
            shuffleBtn,
        );

        const bannerEl = this.statusBannerText
            ? h('div', { className: 'trn-banner' }, this.statusBannerText)
            : null;

        // Bracket Columns: Semifinals -> Grand Final -> Champion
        const semisCol = h('div', { className: 'trn-col' },
            h('div', { className: 'trn-col-heading' }, 'ROUND 1 · SEMIFINALS'),
            this.buildMatchCard(state.matches.sf1),
            this.buildMatchCard(state.matches.sf2),
        );

        const finalCol = h('div', { className: 'trn-col trn-col-center' },
            h('div', { className: 'trn-col-heading' }, 'ROUND 2 · GRAND FINAL'),
            this.buildMatchCard(state.matches.final),
        );

        const championCol = h('div', { className: 'trn-col trn-col-center' },
            h('div', { className: 'trn-col-heading' }, 'CHAMPION'),
            this.buildChampionCard(state.championFaction, state.championshipsWon),
        );

        const bracketGrid = h('div', { className: 'trn-bracket-grid' },
            semisCol,
            finalCol,
            championCol,
        );

        const box = h('div', { className: 'menu-content trn-modal-box' },
            header,
            controlsBar,
            bannerEl,
            bracketGrid,
        );

        this.overlayEl.replaceChildren(box);
    }

    private buildMatchCard(match: TournamentMatch): HTMLElement {
        const statusText = match.status === 'completed'
            ? (match.summary?.method === 'live' ? 'Completed · Live' : 'Completed · Sim')
            : match.status === 'in_progress'
                ? 'Live Match'
                : match.status === 'ready'
                    ? 'Ready'
                    : 'Awaiting Winners';

        const buildSlot = (side: 'blue' | 'red', faction: TournamentFaction | null, seed: number | null) => {
            const isWinner = Boolean(faction && match.winnerFaction === faction);
            const isEliminated = Boolean(faction && match.winnerFaction && match.winnerFaction !== faction);
            const kills = match.summary
                ? (side === 'blue' ? match.summary.blueKills : match.summary.redKills)
                : null;

            return h('div', {
                className: `trn-slot ${side}${isWinner ? ' winner' : ''}${isEliminated ? ' eliminated' : ''}`,
            },
                h('span', { className: 'trn-seed' }, seed !== null ? `#${seed}` : '—'),
                h('span', { className: 'trn-faction-name' }, factionTitle(faction)),
                kills !== null
                    ? h('span', { className: 'trn-kills' }, `${kills} kills`)
                    : h('span', { className: 'trn-side-tag' }, side === 'blue' ? 'BLUE' : 'RED'),
            );
        };

        const canPlay = (match.status === 'ready' || match.status === 'in_progress')
            && Boolean(match.blueFaction && match.redFaction);

        const actionsEl = canPlay
            ? h('div', { className: 'trn-match-actions' },
                h('button', {
                    type: 'button',
                    className: 'primary-btn trn-btn-watch',
                    style: 'white-space: nowrap;',
                    attrs: { 'data-match-watch': match.id },
                    onClick: () => {
                        this.callbacks.onPlayClick?.();
                        this.close();
                        this.callbacks.onWatchLiveMatch(match.id);
                    },
                }, 'Watch Live'),
                h('button', {
                    type: 'button',
                    className: 'secondary-btn trn-btn-sim',
                    style: 'white-space: nowrap;',
                    attrs: { 'data-match-sim': match.id },
                    onClick: () => {
                        this.callbacks.onPlayClick?.();
                        const res = this.manager.quickSimulateMatch(match.id);
                        if (res?.winnerFaction) {
                            this.statusBannerText = `${res.label}: ${res.winnerFaction} advanced (${res.summary?.blueKills ?? 0} - ${res.summary?.redKills ?? 0}).`;
                        }
                        this.render();
                    },
                }, 'Quick Sim'),
            )
            : match.summary
                ? h('div', { className: 'trn-match-result-line' },
                    `${match.winnerFaction} won in ${formatDuration(match.summary.durationSecs)}`,
                )
                : h('div', { className: 'trn-match-result-line muted' },
                    'Complete both semifinals to unlock.',
                );

        return h('div', {
            className: `trn-match-card status-${match.status}`,
            attrs: { 'data-match-id': match.id },
        },
            h('div', { className: 'trn-match-header' },
                h('span', { className: 'trn-match-label' }, match.label),
                h('span', { className: 'trn-match-status' }, statusText),
            ),
            buildSlot('blue', match.blueFaction, match.blueSeed),
            buildSlot('red', match.redFaction, match.redSeed),
            actionsEl,
        );
    }

    private buildChampionCard(
        champion: TournamentFaction | null,
        history: Partial<Record<TournamentFaction, number>>,
    ): HTMLElement {
        const titlesEntries = Object.entries(history)
            .filter(([, wins]) => (wins ?? 0) > 0)
            .sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0));

        const historyEl = titlesEntries.length > 0
            ? h('div', { className: 'trn-history' },
                h('div', { className: 'trn-history-title' }, 'ALL-TIME TITLES'),
                ...titlesEntries.map(([fac, count]) =>
                    h('div', { className: 'trn-history-row' },
                        h('span', null, fac),
                        h('span', { className: 'trn-history-count' }, `${count}`),
                    ),
                ),
            )
            : null;

        if (!champion) {
            return h('div', { className: 'trn-champion-card pending' },
                h('div', { className: 'trn-champion-crown' }, 'CHAMPIONSHIP TROPHY'),
                h('div', { className: 'trn-champion-name muted' }, 'Undecided'),
                h('div', { className: 'trn-champion-note' },
                    'Watch any semifinal live in Spectator Mode or Quick Sim to advance to the Grand Final.',
                ),
                historyEl,
            );
        }

        const meta = TOURNAMENT_FACTION_LABELS[champion];
        return h('div', { className: 'trn-champion-card crowned' },
            h('div', { className: 'trn-champion-crown' }, 'TOURNAMENT CHAMPION'),
            h('div', { className: 'trn-champion-name', style: `color: ${meta.color};` }, meta.dynasty),
            h('div', { className: 'trn-champion-sub' }, `${champion} Faction`),
            h('button', {
                id: 'btn-trn-next-season',
                type: 'button',
                className: 'primary-btn',
                style: 'margin-top: 10px; white-space: nowrap;',
                onClick: () => {
                    this.callbacks.onPlayClick?.();
                    const s = this.manager.getState();
                    this.statusBannerText = 'Started a new tournament season.';
                    this.manager.createNewBracket({
                        difficulty: s.difficulty,
                        mapId: s.mapId,
                        aiPersonality: s.aiPersonality,
                        shuffle: true,
                    });
                    this.render();
                },
            }, 'Start Next Tournament'),
            historyEl,
        );
    }

    public destroy(): void {
        this.overlayEl.remove();
    }
}
