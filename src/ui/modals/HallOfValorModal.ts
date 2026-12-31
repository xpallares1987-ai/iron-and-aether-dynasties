import type { Game } from '../../Game';
import {
    ACHIEVEMENT_CATEGORIES,
    ACHIEVEMENT_TIERS,
    ACHIEVEMENT_TIER_LABELS,
    type AchievementCategory,
    type AchievementTier,
} from '../../achievements/AchievementCatalog';
import type {
    AchievementGameAdapter,
    AchievementManager,
    AchievementProgressEntry,
} from '../../achievements/AchievementManager';
import { safeRefreshIcons } from '../IconHelper';
import { h, lucideIcon } from '../dom';

export type HallOfValorStatusFilter = 'all' | 'unlocked' | 'in_progress';

export interface HallOfValorOpenOptions {
    category?: AchievementCategory | 'All';
    focusAchievementId?: string;
    onClose?: () => void;
}

export interface HallOfValorGameAdapter extends AchievementGameAdapter {
    isPlaying?: boolean;
    audio?: Pick<Game['audio'], 'playUIClick' | 'playUIHover'>;
}

export interface HallOfValorFilterState {
    category: AchievementCategory | 'All';
    tier: AchievementTier | 'all';
    status: HallOfValorStatusFilter;
    query: string;
}

/**
 * Pure filter helper for Hall of Valor achievement entries.
 */
export function filterHallOfValorEntries(
    entries: readonly AchievementProgressEntry[],
    filter: HallOfValorFilterState,
): AchievementProgressEntry[] {
    const q = filter.query.trim().toLowerCase();
    return entries.filter((entry) => {
        const def = entry.definition;
        if (filter.category !== 'All' && def.category !== filter.category) return false;
        if (filter.tier !== 'all' && def.tier !== filter.tier) return false;
        if (filter.status === 'unlocked' && !entry.unlocked) return false;
        if (filter.status === 'in_progress' && entry.unlocked) return false;
        if (q.length > 0) {
            const haystack = [
                def.title,
                def.description,
                def.category,
                def.tier,
                def.milestoneLabel,
                def.titleReward ?? '',
            ]
                .join(' ')
                .toLowerCase();
            if (!haystack.includes(q)) return false;
        }
        return true;
    });
}

function formatNumber(n: number): string {
    return Math.floor(n).toLocaleString('en-US');
}

function formatUnlockTime(matchTimeSec: number): string {
    if (matchTimeSec <= 0) return 'Unlocked';
    const mins = Math.floor(matchTimeSec / 60);
    const secs = Math.floor(matchTimeSec % 60);
    return `Unlocked at ${mins}:${secs.toString().padStart(2, '0')}`;
}

/**
 * Achievements Hall of Valor & Career Progression modal.
 * Accessible from Main Menu, Pause Menu, and live Achievement Toasts.
 * Zero `innerHTML` usage; 100% safe DOM construction via `h()` and Lucide icons.
 */
export class HallOfValorModal {
    public readonly overlayEl: HTMLElement;
    private readonly dialogEl: HTMLElement;
    private readonly headerMetaEl: HTMLElement;
    private readonly rankIconEl: HTMLElement;
    private readonly searchInput: HTMLInputElement;
    private readonly clearSearchBtn: HTMLButtonElement;
    private readonly bodyEl: HTMLElement;

    private readonly achievementManager: AchievementManager;
    private readonly game?: HallOfValorGameAdapter;

    private categoryFilter: AchievementCategory | 'All' = 'All';
    private tierFilter: AchievementTier | 'all' = 'all';
    private statusFilter: HallOfValorStatusFilter = 'all';
    private searchQuery = '';
    private focusedAchievementId: string | null = null;
    private confirmResetPending = false;
    private onCloseCallback: (() => void) | null = null;

    constructor(
        achievementManager: AchievementManager,
        game?: HallOfValorGameAdapter,
        host?: HTMLElement | null,
    ) {
        this.achievementManager = achievementManager;
        this.game = game;

        this.headerMetaEl = h('p', { className: 'hov-header-meta' });
        this.rankIconEl = h('div', { className: 'hov-emblem', attrs: { 'aria-hidden': 'true' } }, lucideIcon('trophy'));
        this.bodyEl = h('div', { className: 'hov-body' });

        this.searchInput = h('input', {
            id: 'hov-search-input',
            className: 'hov-search-input',
            type: 'search',
            value: '',
            attrs: {
                placeholder: 'Search achievements, milestones, or commander titles...',
                'aria-label': 'Search achievements',
            },
        }) as HTMLInputElement;
        this.searchInput.addEventListener('input', () => {
            this.setSearchQuery(this.searchInput.value, false);
        });

        this.clearSearchBtn = h(
            'button',
            {
                id: 'hov-search-clear',
                type: 'button',
                className: 'hov-clear-btn hidden',
                title: 'Clear search query',
                attrs: { 'aria-label': 'Clear search query' },
                onClick: () => this.setSearchQuery(''),
            },
            lucideIcon('x'),
            'Clear',
        ) as HTMLButtonElement;

        const closeBtn = h(
            'button',
            {
                id: 'hov-close-btn',
                type: 'button',
                className: 'hov-close-btn',
                title: 'Close Hall of Valor (Esc)',
                attrs: { 'aria-label': 'Close Hall of Valor' },
                onClick: () => this.close(),
            },
            lucideIcon('x'),
        );

        const header = h(
            'header',
            { className: 'hov-header' },
            h(
                'div',
                { className: 'hov-title-group' },
                this.rankIconEl,
                h(
                    'div',
                    { className: 'hov-title-copy' },
                    h('h2', { id: 'hov-modal-title', className: 'hov-title' }, 'Hall of Valor'),
                    this.headerMetaEl,
                ),
            ),
            closeBtn,
        );

        this.dialogEl = h(
            'div',
            { className: 'hov-dialog' },
            header,
            this.bodyEl,
        );

        this.overlayEl = h(
            'div',
            {
                id: 'hall-of-valor-modal',
                className: 'hov-overlay hidden',
                role: 'dialog',
                attrs: {
                    'aria-modal': 'true',
                    'aria-labelledby': 'hov-modal-title',
                },
                onClick: (ev: MouseEvent) => {
                    if (ev.target === this.overlayEl) {
                        this.close();
                    }
                },
            },
            this.dialogEl,
        );

        const mountTarget =
            host !== undefined
                ? host
                : typeof document !== 'undefined'
                    ? document.body
                    : null;
        if (mountTarget) {
            mountTarget.appendChild(this.overlayEl);
        }
    }

    public isOpen(): boolean {
        return !this.overlayEl.classList.contains('hidden');
    }

    public open(options?: HallOfValorOpenOptions): void {
        this.playClick();
        this.onCloseCallback = options?.onClose ?? null;
        this.confirmResetPending = false;

        if (options?.focusAchievementId) {
            this.focusedAchievementId = options.focusAchievementId;
            this.categoryFilter = 'All';
            this.tierFilter = 'all';
            this.statusFilter = 'all';
            this.searchQuery = '';
            this.searchInput.value = '';
        } else {
            this.focusedAchievementId = null;
            if (options?.category) {
                this.categoryFilter = options.category;
            }
        }

        this.overlayEl.classList.remove('hidden');
        this.render();
    }

    public close(): void {
        if (!this.isOpen()) return;
        this.playClick();
        this.confirmResetPending = false;
        this.overlayEl.classList.add('hidden');
        const cb = this.onCloseCallback;
        this.onCloseCallback = null;
        if (cb) cb();
    }

    public setCategoryFilter(category: AchievementCategory | 'All'): void {
        if (this.categoryFilter === category) return;
        this.playClick();
        this.categoryFilter = category;
        this.render();
    }

    public setTierFilter(tier: AchievementTier | 'all'): void {
        if (this.tierFilter === tier) return;
        this.playClick();
        this.tierFilter = tier;
        this.render();
    }

    public setStatusFilter(status: HallOfValorStatusFilter): void {
        if (this.statusFilter === status) return;
        this.playClick();
        this.statusFilter = status;
        this.render();
    }

    public setSearchQuery(query: string, syncInput = true): void {
        this.searchQuery = query;
        if (syncInput) {
            this.searchInput.value = query;
        }
        this.render();
    }

    public clearAllFilters(): void {
        this.playClick();
        this.categoryFilter = 'All';
        this.tierFilter = 'all';
        this.statusFilter = 'all';
        this.searchQuery = '';
        this.searchInput.value = '';
        this.focusedAchievementId = null;
        this.render();
    }

    public equipTitle(achievementId: string | null): boolean {
        this.playClick();
        const changed = this.achievementManager.equipTitle(achievementId);
        if (changed) {
            this.render();
        }
        return changed;
    }

    public triggerResetFlow(): void {
        this.playClick();
        if (!this.confirmResetPending) {
            this.confirmResetPending = true;
            this.render();
            return;
        }
        this.confirmResetPending = false;
        this.focusedAchievementId = null;
        this.achievementManager.resetProgress();
        this.render();
    }

    public cancelResetFlow(): void {
        if (!this.confirmResetPending) return;
        this.playClick();
        this.confirmResetPending = false;
        this.render();
    }

    public destroy(): void {
        if (this.overlayEl.parentNode) {
            this.overlayEl.parentNode.removeChild(this.overlayEl);
        }
    }

    public render(): void {
        const valor = this.achievementManager.getValorSummary();
        const liveGame = this.game?.isPlaying ? this.game : undefined;
        const allEntries = this.achievementManager.getAchievementProgressList(liveGame);

        this.rankIconEl.replaceChildren(lucideIcon(valor.rank.icon));
        this.headerMetaEl.textContent =
            `${valor.equippedTitle} · ${valor.rank.label} · ` +
            `${formatNumber(valor.valorPoints)} / ${formatNumber(valor.maxValorPoints)} Valor · ` +
            `${valor.unlockedCount} / ${valor.totalCount} Achievements`;

        if (this.searchQuery.trim().length > 0) {
            this.clearSearchBtn.classList.remove('hidden');
        } else {
            this.clearSearchBtn.classList.add('hidden');
        }

        const careerSection = this.buildCareerOverview(valor);
        const filterToolbar = this.buildFilterToolbar(allEntries);
        const filtered = filterHallOfValorEntries(allEntries, {
            category: this.categoryFilter,
            tier: this.tierFilter,
            status: this.statusFilter,
            query: this.searchQuery,
        });
        const gridSection = this.buildAchievementGrid(filtered, valor.equippedTitleAchievementId);
        const footerSection = this.buildFooter(filtered.length, allEntries.length);

        this.bodyEl.replaceChildren(
            careerSection,
            filterToolbar,
            gridSection,
            footerSection,
        );

        safeRefreshIcons(this.overlayEl);
    }

    private buildCareerOverview(valor: ReturnType<AchievementManager['getValorSummary']>): HTMLElement {
        const nextRankText = valor.nextRank
            ? `${formatNumber(valor.pointsToNextRank)} Valor to ${valor.nextRank.label}`
            : 'Maximum Valor Rank Reached';

        const winRate =
            valor.stats.matchesCompleted > 0
                ? `${Math.round((valor.stats.victories / valor.stats.matchesCompleted) * 100)}% Win Rate`
                : 'No Matches Recorded';

        const metricsRow = h(
            'div',
            { className: 'hov-metrics-strip' },
            this.buildMetricCell('Valor Score', `${formatNumber(valor.valorPoints)} / ${formatNumber(valor.maxValorPoints)}`, valor.rank.label),
            this.buildMetricCell('Milestones', `${valor.unlockedCount} / ${valor.totalCount}`, `${Math.round((valor.unlockedCount / Math.max(1, valor.totalCount)) * 100)}% Complete`),
            this.buildMetricCell('Peak Records', `${formatNumber(valor.stats.peakKills)} Kills`, `${formatNumber(valor.stats.peakGold)} Peak Gold`),
            this.buildMetricCell('Campaign Record', `${valor.stats.victories}W / ${valor.stats.matchesCompleted}M`, winRate),
        );

        const rankBar = h(
            'div',
            { className: 'hov-rank-progress-wrap' },
            h(
                'div',
                { className: 'hov-rank-progress-head' },
                h('span', { className: 'hov-rank-current' }, `Rank: ${valor.rank.label}`),
                h('span', { className: 'hov-rank-next' }, nextRankText),
            ),
            h(
                'div',
                { className: 'hov-progress-track', role: 'progressbar', attrs: { 'aria-valuenow': String(valor.rankProgressPct), 'aria-valuemin': '0', 'aria-valuemax': '100' } },
                h('div', {
                    className: 'hov-progress-fill is-gold',
                    style: `transform: scaleX(${valor.rankProgressPct / 100});`,
                }),
            ),
        );

        const titleButtons: HTMLElement[] = [
            h(
                'button',
                {
                    type: 'button',
                    className: `hov-filter-btn${valor.equippedTitleAchievementId === null ? ' is-active' : ''}`,
                    attrs: { 'data-hov-equip-title': 'default' },
                    onClick: () => this.equipTitle(null),
                },
                `${valor.rank.label} (Rank)`,
            ),
            ...valor.availableTitles.map((t) => {
                const active = valor.equippedTitleAchievementId === t.achievementId;
                return h(
                    'button',
                    {
                        type: 'button',
                        className: `hov-filter-btn${active ? ' is-active' : ''}`,
                        attrs: { 'data-hov-equip-title': t.achievementId },
                        onClick: () => this.equipTitle(t.achievementId),
                    },
                    t.title,
                );
            }),
        ];

        const titlesRow = h(
            'div',
            { className: 'hov-titles-row' },
            h('span', { className: 'hov-row-label' }, 'Commander Title'),
            h('div', { className: 'hov-titles-list' }, ...titleButtons),
        );

        return h(
            'section',
            { className: 'hov-career-band' },
            metricsRow,
            rankBar,
            titlesRow,
        );
    }

    private buildMetricCell(label: string, primary: string, secondary: string): HTMLElement {
        return h(
            'div',
            { className: 'hov-metric-cell' },
            h('span', { className: 'hov-metric-label' }, label),
            h('strong', { className: 'hov-metric-value' }, primary),
            h('span', { className: 'hov-metric-sub' }, secondary),
        );
    }

    private buildFilterToolbar(allEntries: readonly AchievementProgressEntry[]): HTMLElement {
        const categoryCounts = new Map<string, number>();
        categoryCounts.set('All', allEntries.length);
        for (const cat of ACHIEVEMENT_CATEGORIES) {
            categoryCounts.set(cat, allEntries.filter((e) => e.definition.category === cat).length);
        }

        const categoryOptions: Array<AchievementCategory | 'All'> = ['All', ...ACHIEVEMENT_CATEGORIES];
        const categoryGroup = h(
            'div',
            { className: 'hov-filter-group', role: 'tablist', attrs: { 'aria-label': 'Filter by category' } },
            ...categoryOptions.map((cat) =>
                h(
                    'button',
                    {
                        type: 'button',
                        role: 'tab',
                        className: `hov-filter-btn${this.categoryFilter === cat ? ' is-active' : ''}`,
                        attrs: {
                            'data-hov-category': cat,
                            'aria-selected': this.categoryFilter === cat ? 'true' : 'false',
                        },
                        onClick: () => this.setCategoryFilter(cat),
                    },
                    `${cat} (${categoryCounts.get(cat) ?? 0})`,
                ),
            ),
        );

        const tierOptions: Array<{ id: AchievementTier | 'all'; label: string }> = [
            { id: 'all', label: 'All Tiers' },
            ...ACHIEVEMENT_TIERS.map((t) => ({ id: t, label: ACHIEVEMENT_TIER_LABELS[t] })),
        ];
        const tierGroup = h(
            'div',
            { className: 'hov-filter-group', attrs: { 'aria-label': 'Filter by tier' } },
            ...tierOptions.map((opt) =>
                h(
                    'button',
                    {
                        type: 'button',
                        className: `hov-filter-btn${this.tierFilter === opt.id ? ' is-active' : ''}`,
                        attrs: { 'data-hov-tier': opt.id },
                        onClick: () => this.setTierFilter(opt.id),
                    },
                    opt.label,
                ),
            ),
        );

        const statusOptions: Array<{ id: HallOfValorStatusFilter; label: string }> = [
            { id: 'all', label: 'All Status' },
            { id: 'unlocked', label: 'Unlocked' },
            { id: 'in_progress', label: 'In Progress' },
        ];
        const statusGroup = h(
            'div',
            { className: 'hov-filter-group', attrs: { 'aria-label': 'Filter by unlock status' } },
            ...statusOptions.map((opt) =>
                h(
                    'button',
                    {
                        type: 'button',
                        className: `hov-filter-btn${this.statusFilter === opt.id ? ' is-active' : ''}`,
                        attrs: { 'data-hov-status': opt.id },
                        onClick: () => this.setStatusFilter(opt.id),
                    },
                    opt.label,
                ),
            ),
        );

        const searchWrap = h(
            'div',
            { className: 'hov-search-wrap' },
            lucideIcon('search'),
            this.searchInput,
            this.clearSearchBtn,
        );

        return h(
            'section',
            { className: 'hov-toolbar' },
            h('div', { className: 'hov-toolbar-row' }, categoryGroup, searchWrap),
            h('div', { className: 'hov-toolbar-row' }, tierGroup, statusGroup),
        );
    }

    private buildAchievementGrid(
        entries: readonly AchievementProgressEntry[],
        equippedTitleId: string | null,
    ): HTMLElement {
        if (entries.length === 0) {
            return h(
                'div',
                { className: 'hov-empty' },
                h('p', { className: 'hov-empty-title' }, 'No achievements match these filters'),
                h(
                    'button',
                    {
                        type: 'button',
                        className: 'hov-filter-btn is-active',
                        attrs: { 'data-hov-action': 'clear-filters' },
                        onClick: () => this.clearAllFilters(),
                    },
                    'Reset Filters',
                ),
            );
        }

        // Put focused achievement first if present so toast-jump lands cleanly at the top
        const ordered = [...entries];
        if (this.focusedAchievementId) {
            const idx = ordered.findIndex((e) => e.definition.id === this.focusedAchievementId);
            if (idx > 0) {
                const [hit] = ordered.splice(idx, 1);
                ordered.unshift(hit);
            }
        }

        return h(
            'div',
            { className: 'hov-grid', attrs: { 'data-hov-grid': 'true' } },
            ...ordered.map((entry) => this.buildAchievementCard(entry, equippedTitleId)),
        );
    }

    private buildAchievementCard(
        entry: AchievementProgressEntry,
        equippedTitleId: string | null,
    ): HTMLElement {
        const def = entry.definition;
        const tierLabel = ACHIEVEMENT_TIER_LABELS[def.tier];
        const isFocused = this.focusedAchievementId === def.id;
        const progressLabel = `${formatNumber(Math.min(entry.currentValue, entry.targetValue))} / ${formatNumber(entry.targetValue)} ${def.unitLabel}`;
        const statusText = entry.unlocked
            ? formatUnlockTime(entry.record?.matchTimeSec ?? 0)
            : `${entry.percent}% Complete`;

        const titleRewardNode = def.titleReward
            ? h(
                'div',
                { className: 'hov-card-reward-row' },
                h('span', { className: 'hov-card-reward-text' }, `Title: ${def.titleReward}`),
                entry.unlocked
                    ? h(
                        'button',
                        {
                            type: 'button',
                            className: `hov-inline-btn${equippedTitleId === def.id ? ' is-equipped' : ''}`,
                            attrs: { 'data-hov-card-equip': def.id },
                            onClick: () => this.equipTitle(equippedTitleId === def.id ? null : def.id),
                        },
                        equippedTitleId === def.id ? 'Equipped' : 'Equip Title',
                    )
                    : null,
            )
            : null;

        return h(
            'article',
            {
                className: `hov-card is-${def.tier}${entry.unlocked ? ' is-unlocked' : ' is-locked'}${isFocused ? ' is-focused' : ''}`,
                attrs: {
                    'data-hov-card': def.id,
                    'data-hov-unlocked': entry.unlocked ? 'true' : 'false',
                },
            },
            h(
                'div',
                { className: 'hov-card-crest', attrs: { 'aria-hidden': 'true' } },
                lucideIcon(entry.unlocked ? def.icon : 'lock'),
            ),
            h(
                'div',
                { className: 'hov-card-main' },
                h(
                    'div',
                    { className: 'hov-card-meta' },
                    h('span', { className: 'hov-card-tier' }, tierLabel),
                    h('span', { className: 'hov-sep', attrs: { 'aria-hidden': 'true' } }, '·'),
                    h('span', null, def.category),
                    h('span', { className: 'hov-sep', attrs: { 'aria-hidden': 'true' } }, '·'),
                    h('span', { className: 'hov-card-valor' }, `+${def.valorPoints} Valor`),
                ),
                h('h3', { className: 'hov-card-title' }, def.title),
                h('p', { className: 'hov-card-desc' }, def.description),
                titleRewardNode,
                h(
                    'div',
                    { className: 'hov-card-progress' },
                    h(
                        'div',
                        { className: 'hov-card-progress-meta' },
                        h('span', null, progressLabel),
                        h('span', { className: entry.unlocked ? 'hov-status-unlocked' : 'hov-status-locked' }, statusText),
                    ),
                    h(
                        'div',
                        {
                            className: 'hov-progress-track',
                            role: 'progressbar',
                            attrs: {
                                'aria-valuenow': String(entry.percent),
                                'aria-valuemin': '0',
                                'aria-valuemax': '100',
                            },
                        },
                        h('div', {
                            className: `hov-progress-fill is-${def.tier}`,
                            style: `transform: scaleX(${entry.percent / 100});`,
                        }),
                    ),
                ),
            ),
        );
    }

    private buildFooter(shownCount: number, totalCount: number): HTMLElement {
        const resetControls = this.confirmResetPending
            ? h(
                'div',
                { className: 'hov-reset-confirm' },
                h('span', { className: 'hov-reset-warn' }, 'Clear all unlocked achievements and career stats?'),
                h(
                    'button',
                    {
                        type: 'button',
                        className: 'hov-inline-btn is-danger',
                        attrs: { 'data-hov-action': 'confirm-reset' },
                        onClick: () => this.triggerResetFlow(),
                    },
                    'Confirm Reset',
                ),
                h(
                    'button',
                    {
                        type: 'button',
                        className: 'hov-inline-btn',
                        attrs: { 'data-hov-action': 'cancel-reset' },
                        onClick: () => this.cancelResetFlow(),
                    },
                    'Cancel',
                ),
            )
            : h(
                'button',
                {
                    type: 'button',
                    className: 'hov-inline-btn',
                    attrs: { 'data-hov-action': 'request-reset' },
                    onClick: () => this.triggerResetFlow(),
                },
                lucideIcon('rotate-ccw'),
                'Reset Career Progress',
            );

        return h(
            'footer',
            { className: 'hov-footer' },
            h(
                'span',
                { className: 'hov-footer-count' },
                `Showing ${shownCount} of ${totalCount} achievements · Saved locally`,
            ),
            resetControls,
        );
    }

    private playClick(): void {
        this.game?.audio?.playUIClick?.();
    }
}
