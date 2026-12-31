import type { Game } from '../../Game';
import {
    CODEX_ARTIFACTS,
    CODEX_FACTIONS,
    CODEX_UNITS,
    getCodexCompletionStats,
    getLegendaryArtifactStats,
    isLegendaryArtifact,
    resolveCodexBookmarks,
    searchCodexGlobal,
    type ArtifactSubTabId,
    type CodexArtifactCategory,
    type CodexArtifactEntry,
    type CodexFactionEntry,
    type CodexFactionId,
    type CodexSearchScope,
    type CodexTabId,
    type CodexUnitEntry,
    type CodexUnitRole,
    type FactionSubTabId,
    type UnitSubTabId,
} from '../../codex/CodexCatalog';
import {
    clearCodexBookmarks,
    getCampaignScenarioStars,
    getCompletedCampaignScenarios,
    getDiscoveredArtifactIdSet,
    makeCodexBookmarkKey,
    readCodexBookmarks,
    removeCodexBookmark,
    syncCampaignCodexUnlocks,
    toggleCodexBookmark,
    type CodexBookmarkKind,
    type CodexBookmarkRecord,
} from '../../codex/CodexProgressStore';
import { refreshIcons } from '../IconHelper';
import { h, lucideIcon } from '../dom';
import { CodexAudioEngine } from '../../audio/CodexAudioEngine';
import {
    splitLoreSentences,
    type CodexControllerHost,
} from './codex/CodexModalShared';
import {
    renderCodexGlobalSearchResults,
    renderCodexSearchBarState,
} from './codex/CodexSearchController';
import { renderCodexFactionsView } from './codex/CodexFactionsController';
import { renderCodexUnitsView } from './codex/CodexUnitsController';
import { renderCodexArtifactsView } from './codex/CodexArtifactsController';
import { renderCodexBookmarksView } from './codex/CodexBookmarksController';

export interface CodexOpenOptions {
    tab?: CodexTabId;
    faction?: CodexFactionId;
    factionSubTab?: FactionSubTabId;
    unitSubTab?: UnitSubTabId;
    artifactSubTab?: ArtifactSubTabId;
    unitTypeId?: number;
    onClose?: () => void;
}

export class CodexModal {
    public readonly overlayEl: HTMLElement;
    public readonly codexAudio: CodexAudioEngine;
    private readonly dialogEl: HTMLElement;
    private readonly headerMetaEl: HTMLElement;
    private readonly audioToggleBtn: HTMLButtonElement;
    private readonly tabBarEl: HTMLElement;
    private readonly searchBarEl: HTMLElement;
    private readonly globalSearchInput: HTMLInputElement;
    private readonly clearSearchBtn: HTMLButtonElement;
    private readonly searchScopeBarEl: HTMLElement;
    private readonly keywordBarEl: HTMLElement;
    private readonly bodyEl: HTMLElement;
    private readonly controllerHost: CodexControllerHost;

    private game?: Pick<Game, 'audio' | 'playerFaction'>;
    private activeTab: CodexTabId = 'factions';
    private factionSubTab: FactionSubTabId = 'chronicles';
    private unitSubTab: UnitSubTabId = 'stats';
    private artifactSubTab: ArtifactSubTabId = 'legendary';

    private selectedFactionId: CodexFactionId = 'Humans';
    private selectedUnitId: string = CODEX_UNITS[0]?.id || '';
    private selectedArtifactId: string = CODEX_ARTIFACTS[0]?.id || '';
    private revealGeneration = 0;

    private globalSearchQuery = '';
    private searchScope: CodexSearchScope = 'all';
    private activeKeywords: Set<string> = new Set();

    private unitFactionFilter: CodexFactionId | 'Neutral' | 'All' = 'All';
    private unitRoleFilter: CodexUnitRole | 'All' = 'All';

    private artifactCategoryFilter: CodexArtifactCategory | 'All' = 'All';
    private artifactStatusFilter: 'All' | 'Discovered' | 'Undiscovered' = 'All';
    private bookmarkKindFilter: CodexBookmarkKind | 'all' = 'all';

    private onCloseCallback: (() => void) | null = null;
    private discoveredSet: Set<string> = new Set();
    private completedScenarios: string[] = [];
    private scenarioStars: Record<string, number> = {};
    private bookmarks: CodexBookmarkRecord[] = [];
    private bookmarkKeySet: Set<string> = new Set();

    constructor(game?: Pick<Game, 'audio' | 'playerFaction'>, host?: HTMLElement, codexAudio?: CodexAudioEngine) {
        this.game = game;
        this.codexAudio =
            codexAudio ??
            new CodexAudioEngine({
                volumeSource: () => ({
                    masterVolume: this.game?.audio?.masterVolume ?? 1,
                    sfxVolume: this.game?.audio?.sfxVolume ?? 1,
                    musicVolume: this.game?.audio?.musicVolume ?? 1,
                }),
            });

        this.headerMetaEl = h('p', { className: 'cdx-header-meta' });
        this.tabBarEl = h('div', { className: 'cdx-tabs', role: 'tablist' });
        this.bodyEl = h('div', { className: 'cdx-body' });

        this.globalSearchInput = h('input', {
            id: 'codex-global-search',
            className: 'cdx-search-input cdx-global-search-input',
            type: 'search',
            value: '',
            attrs: {
                placeholder: 'Search factions, units, artifacts, or keywords (e.g. Frost, Hero, Runeforge)...',
                'aria-label': 'Search Codex factions, units, and artifacts',
            },
        }) as HTMLInputElement;
        this.globalSearchInput.addEventListener('input', () => {
            this.setGlobalSearch(this.globalSearchInput.value, false);
        });
        this.globalSearchInput.addEventListener('keydown', (ev: Event) => {
            const kev = ev as KeyboardEvent;
            if (kev.key === 'Enter') {
                this.jumpToTopSearchResult();
            }
        });

        this.clearSearchBtn = h(
            'button',
            {
                id: 'codex-global-search-clear',
                className: 'cdx-search-clear hidden',
                type: 'button',
                title: 'Clear search and keyword filters',
                attrs: { 'aria-label': 'Clear search and keyword filters' },
                onClick: () => this.clearGlobalSearch(),
            },
            lucideIcon('x'),
            'Clear',
        ) as HTMLButtonElement;

        this.searchScopeBarEl = h('div', {
            className: 'cdx-scope-group',
            attrs: { 'aria-label': 'Filter search scope' },
        });
        this.keywordBarEl = h('div', {
            className: 'cdx-keyword-group',
            attrs: { 'aria-label': 'Quick keyword filters' },
        });

        this.searchBarEl = h(
            'div',
            { className: 'cdx-global-search-bar' },
            h(
                'div',
                { className: 'cdx-global-search-row' },
                h(
                    'div',
                    { className: 'cdx-search-wrap cdx-global-search-wrap' },
                    lucideIcon('search'),
                    this.globalSearchInput,
                    this.clearSearchBtn,
                ),
                this.searchScopeBarEl,
            ),
            h(
                'div',
                { className: 'cdx-keyword-row' },
                h('span', { className: 'cdx-keyword-label' }, 'Keywords'),
                this.keywordBarEl,
            ),
        );

        this.audioToggleBtn = h('button', {
            id: 'codex-audio-toggle',
            className: 'cdx-audio-btn',
            type: 'button',
            attrs: {
                'data-codex-audio-toggle': 'true',
                'aria-pressed': 'true',
            },
            onClick: () => this.toggleCodexAudio(),
        }) as HTMLButtonElement;
        this.syncAudioToggleButton();

        const closeBtn = h(
            'button',
            {
                id: 'codex-close-btn',
                className: 'cdx-close-btn',
                type: 'button',
                title: 'Close Codex (Esc)',
                attrs: { 'aria-label': 'Close Codex and Lore Library' },
                onClick: () => this.close(),
            },
            lucideIcon('x'),
        );

        const header = h(
            'header',
            { className: 'cdx-header' },
            h(
                'div',
                { className: 'cdx-title-group' },
                h('div', { className: 'cdx-emblem' }, lucideIcon('book-open')),
                h(
                    'div',
                    { className: 'cdx-title-copy' },
                    h('h2', { id: 'codex-modal-title', className: 'cdx-title' }, 'Codex & Lore Library'),
                    this.headerMetaEl,
                ),
            ),
            h('div', { className: 'cdx-header-actions' }, this.audioToggleBtn, closeBtn),
        );

        this.dialogEl = h(
            'div',
            { className: 'cdx-dialog' },
            header,
            this.tabBarEl,
            this.searchBarEl,
            this.bodyEl,
        );

        this.overlayEl = h(
            'div',
            {
                id: 'codex-modal',
                className: 'cdx-overlay hidden',
                role: 'dialog',
                attrs: {
                    'aria-modal': 'true',
                    'aria-labelledby': 'codex-modal-title',
                },
                onClick: (ev: MouseEvent) => {
                    if (ev.target === this.overlayEl) {
                        this.close();
                    }
                },
            },
            this.dialogEl,
        );

        this.controllerHost = this.createControllerHost();

        const mountTarget = host ?? (typeof document !== 'undefined' ? document.body : null);
        if (mountTarget) {
            mountTarget.appendChild(this.overlayEl);
        }
    }

    public isOpen(): boolean {
        return !this.overlayEl.classList.contains('hidden');
    }

    public open(options?: CodexOpenOptions): void {
        this.playClick();
        this.onCloseCallback = options?.onClose ?? null;
        this.revealGeneration++;

        syncCampaignCodexUnlocks();
        this.refreshDiscoverySnapshot();

        if (options?.faction && this.isValidFaction(options.faction)) {
            this.selectedFactionId = options.faction;
        } else if (this.game?.playerFaction && this.isValidFaction(this.game.playerFaction)) {
            this.selectedFactionId = this.game.playerFaction;
        }

        if (options?.factionSubTab) this.factionSubTab = options.factionSubTab;
        if (options?.unitSubTab) this.unitSubTab = options.unitSubTab;
        if (options?.artifactSubTab) this.artifactSubTab = options.artifactSubTab;

        if (options?.unitTypeId !== undefined) {
            const match = CODEX_UNITS.find((u) => u.unitTypeId === options.unitTypeId);
            if (match) {
                this.selectedUnitId = match.id;
                this.activeTab = 'units';
            }
        } else if (options?.tab) {
            this.activeTab = options.tab;
        }

        this.overlayEl.classList.remove('hidden');
        this.codexAudio.startAmbient();
        this.codexAudio.playBookOpen();
        this.render();
        this.announceCurrentEntry();
    }

    public close(): void {
        if (!this.isOpen()) return;
        this.playClick();
        this.codexAudio.playBookClose();
        this.codexAudio.stopAmbient();
        this.overlayEl.classList.add('hidden');
        const cb = this.onCloseCallback;
        this.onCloseCallback = null;
        if (cb) cb();
    }

    public toggleCodexAudio(): boolean {
        this.playClick();
        const muted = this.codexAudio.toggleMute(this.isOpen());
        this.syncAudioToggleButton();
        this.safeRefreshIcons();
        return muted;
    }

    public selectTab(tab: CodexTabId): void {
        const hadSearch = this.hasActiveGlobalSearch();
        if (this.activeTab === tab && !hadSearch) return;
        this.playClick();
        this.codexAudio.playPageTurn('forward');
        if (hadSearch) {
            this.resetSearchStateSilently();
        }
        this.activeTab = tab;
        this.revealGeneration++;
        this.render();
        this.announceCurrentEntry();
    }

    public selectFactionSubTab(subTab: FactionSubTabId): void {
        if (this.factionSubTab === subTab) return;
        this.playClick();
        this.codexAudio.playPageTurn('subtab');
        this.factionSubTab = subTab;
        this.revealGeneration++;
        this.render();
    }

    public selectUnitSubTab(subTab: UnitSubTabId): void {
        if (this.unitSubTab === subTab) return;
        this.playClick();
        this.codexAudio.playPageTurn('subtab');
        this.unitSubTab = subTab;
        this.revealGeneration++;
        this.render();
    }

    public selectArtifactSubTab(subTab: ArtifactSubTabId): void {
        if (this.artifactSubTab === subTab) return;
        this.playClick();
        this.codexAudio.playPageTurn('subtab');
        this.artifactSubTab = subTab;
        if (subTab === 'boons') {
            this.artifactCategoryFilter = 'All';
        }
        this.revealGeneration++;
        this.render();
    }

    public setGlobalSearch(query: string, syncInput = true): void {
        this.globalSearchQuery = query;
        if (syncInput) {
            this.globalSearchInput.value = query;
        }
        renderCodexSearchBarState(this.controllerHost);
        this.renderBodyOnly();
        this.safeRefreshIcons();
    }

    public toggleKeyword(keyword: string): void {
        this.playClick();
        this.codexAudio.playPageTurn('subtab');
        if (this.activeKeywords.has(keyword)) {
            this.activeKeywords.delete(keyword);
        } else {
            this.activeKeywords.add(keyword);
        }
        renderCodexSearchBarState(this.controllerHost);
        this.renderBodyOnly();
        this.safeRefreshIcons();
    }

    public setSearchScope(scope: CodexSearchScope): void {
        if (this.searchScope === scope) return;
        this.playClick();
        this.searchScope = scope;
        renderCodexSearchBarState(this.controllerHost);
        if (this.hasActiveGlobalSearch()) {
            this.renderBodyOnly();
            this.safeRefreshIcons();
        }
    }

    public clearGlobalSearch(): void {
        if (!this.hasActiveGlobalSearch() && this.searchScope === 'all') return;
        this.playClick();
        this.codexAudio.playPageTurn('back');
        this.resetSearchStateSilently();
        this.render();
    }

    public replayLoreReveal(): void {
        this.playClick();
        this.codexAudio.playLoreRevealCue();
        this.revealGeneration++;
        this.render();
        this.announceCurrentLorePassage();
    }

    public focusUnitByTypeId(unitTypeId: number): void {
        const match = CODEX_UNITS.find((u) => u.unitTypeId === unitTypeId);
        if (!match) return;
        this.playClick();
        this.codexAudio.playPageTurn('forward');
        this.resetSearchStateSilently();
        this.unitFactionFilter = 'All';
        this.unitRoleFilter = 'All';
        this.selectedUnitId = match.id;
        this.unitSubTab = 'stats';
        this.activeTab = 'units';
        this.revealGeneration++;
        this.render();
        this.codexAudio.playVoicePageCue(match.name, 'unit', match.faction);
    }

    public toggleBookmark(kind: CodexBookmarkKind, entryId: string): boolean {
        this.playClick();
        const saved = toggleCodexBookmark(kind, entryId);
        this.codexAudio.playBookmarkCue(saved);
        this.render();
        return saved;
    }

    public removeBookmark(kind: CodexBookmarkKind, entryId: string): boolean {
        this.playClick();
        const removed = removeCodexBookmark(kind, entryId);
        if (removed) {
            this.codexAudio.playBookmarkCue(false);
            this.render();
        }
        return removed;
    }

    public clearAllBookmarks(): void {
        if (this.bookmarks.length === 0) return;
        this.playClick();
        this.codexAudio.playBookmarkCue(false);
        clearCodexBookmarks();
        this.bookmarkKindFilter = 'all';
        this.render();
    }

    public setBookmarkFilter(kind: CodexBookmarkKind | 'all'): void {
        if (this.bookmarkKindFilter === kind) return;
        this.playClick();
        this.codexAudio.playPageTurn('subtab');
        this.bookmarkKindFilter = kind;
        this.render();
    }

    public destroy(): void {
        this.codexAudio.destroy();
        if (this.overlayEl.parentElement) {
            this.overlayEl.parentElement.removeChild(this.overlayEl);
        }
    }

    public render(): void {
        this.refreshDiscoverySnapshot();
        const stats = getCodexCompletionStats(this.discoveredSet, this.completedScenarios);
        const legStats = getLegendaryArtifactStats(this.discoveredSet);
        const resolvedCount = resolveCodexBookmarks(this.bookmarks, this.discoveredSet).length;

        this.headerMetaEl.textContent =
            `${stats.discoveredArtifacts} / ${stats.totalArtifacts} Relics (${legStats.discovered}/${legStats.total} Legendary) · ` +
            `${stats.completedChapters} / ${stats.totalChapters} Chapters Cleared · ` +
            `${stats.totalUnits} Unit Dossiers · ` +
            `${resolvedCount} ${resolvedCount === 1 ? 'Bookmark' : 'Bookmarks'}`;

        this.renderTabs(stats.discoveredArtifacts, stats.totalArtifacts, resolvedCount);
        renderCodexSearchBarState(this.controllerHost);
        this.renderBodyOnly();
        this.safeRefreshIcons();
    }

    private createControllerHost(): CodexControllerHost {
        return {
            bodyEl: this.bodyEl,
            clearSearchBtn: this.clearSearchBtn,
            searchScopeBarEl: this.searchScopeBarEl,
            keywordBarEl: this.keywordBarEl,
            codexAudio: this.codexAudio,

            getActiveTab: () => this.activeTab,
            getFactionSubTab: () => this.factionSubTab,
            getUnitSubTab: () => this.unitSubTab,
            getArtifactSubTab: () => this.artifactSubTab,

            getSelectedFactionId: () => this.selectedFactionId,
            setSelectedFactionId: (id) => {
                this.selectedFactionId = id;
            },
            getSelectedUnitId: () => this.selectedUnitId,
            setSelectedUnitId: (id) => {
                this.selectedUnitId = id;
            },
            getSelectedArtifactId: () => this.selectedArtifactId,
            setSelectedArtifactId: (id) => {
                this.selectedArtifactId = id;
            },

            getRevealGeneration: () => this.revealGeneration,
            bumpRevealGeneration: () => {
                this.revealGeneration++;
            },

            getUnitFactionFilter: () => this.unitFactionFilter,
            setUnitFactionFilter: (filter) => {
                this.unitFactionFilter = filter;
            },
            getUnitRoleFilter: () => this.unitRoleFilter,
            setUnitRoleFilter: (filter) => {
                this.unitRoleFilter = filter;
            },

            getArtifactCategoryFilter: () => this.artifactCategoryFilter,
            setArtifactCategoryFilter: (filter) => {
                this.artifactCategoryFilter = filter;
            },
            getArtifactStatusFilter: () => this.artifactStatusFilter,
            setArtifactStatusFilter: (filter) => {
                this.artifactStatusFilter = filter;
            },

            getBookmarkKindFilter: () => this.bookmarkKindFilter,
            getSearchScope: () => this.searchScope,
            getActiveKeywords: () => this.activeKeywords,
            hasActiveGlobalSearch: () => this.hasActiveGlobalSearch(),
            getCombinedSearchQuery: () => this.getCombinedSearchQuery(),

            getDiscoveredSet: () => this.discoveredSet,
            getCompletedScenarios: () => this.completedScenarios,
            getScenarioStars: () => this.scenarioStars,
            getBookmarks: () => this.bookmarks,
            isEntryBookmarked: (kind, entryId) => this.isEntryBookmarked(kind, entryId),

            playClick: () => this.playClick(),
            render: () => this.render(),
            safeRefreshIcons: () => this.safeRefreshIcons(),

            selectTab: (tab) => this.selectTab(tab),
            selectFactionSubTab: (subTab) => this.selectFactionSubTab(subTab),
            selectUnitSubTab: (subTab) => this.selectUnitSubTab(subTab),
            selectArtifactSubTab: (subTab) => this.selectArtifactSubTab(subTab),
            setSearchScope: (scope) => this.setSearchScope(scope),
            toggleKeyword: (keyword) => this.toggleKeyword(keyword),
            clearGlobalSearch: () => this.clearGlobalSearch(),
            replayLoreReveal: () => this.replayLoreReveal(),
            focusUnitByTypeId: (unitTypeId) => this.focusUnitByTypeId(unitTypeId),
            toggleBookmark: (kind, entryId) => this.toggleBookmark(kind, entryId),
            removeBookmark: (kind, entryId) => this.removeBookmark(kind, entryId),
            clearAllBookmarks: () => this.clearAllBookmarks(),
            setBookmarkFilter: (kind) => this.setBookmarkFilter(kind),
            jumpToFactionResult: (faction) => this.jumpToFactionResult(faction),
            jumpToUnitResult: (unit) => this.jumpToUnitResult(unit),
            jumpToArtifactResult: (artifact) => this.jumpToArtifactResult(artifact),
            announceArtifactSelection: (artifact) => this.announceArtifactSelection(artifact),
        };
    }

    private hasActiveGlobalSearch(): boolean {
        return this.getCombinedSearchQuery().length > 0;
    }

    private getCombinedSearchQuery(): string {
        const parts: string[] = [];
        if (this.globalSearchQuery.trim()) parts.push(this.globalSearchQuery.trim());
        this.activeKeywords.forEach((kw) => parts.push(kw));
        return parts.join(' ');
    }

    private resetSearchStateSilently(): void {
        this.globalSearchQuery = '';
        this.globalSearchInput.value = '';
        this.activeKeywords.clear();
        this.searchScope = 'all';
    }

    private renderBodyOnly(): void {
        if (this.hasActiveGlobalSearch()) {
            renderCodexGlobalSearchResults(this.controllerHost);
            return;
        }
        if (this.activeTab === 'factions') {
            renderCodexFactionsView(this.controllerHost);
        } else if (this.activeTab === 'units') {
            renderCodexUnitsView(this.controllerHost);
        } else if (this.activeTab === 'artifacts') {
            renderCodexArtifactsView(this.controllerHost);
        } else {
            renderCodexBookmarksView(this.controllerHost);
        }
    }

    private jumpToTopSearchResult(): void {
        const query = this.getCombinedSearchQuery();
        if (!query) return;
        const results = searchCodexGlobal(query, this.discoveredSet, this.searchScope);
        if (results.factions.length > 0) {
            this.jumpToFactionResult(results.factions[0]);
        } else if (results.units.length > 0) {
            this.jumpToUnitResult(results.units[0]);
        } else if (results.artifacts.length > 0) {
            this.jumpToArtifactResult(results.artifacts[0]);
        }
    }

    private jumpToFactionResult(faction: CodexFactionEntry): void {
        this.playClick();
        this.codexAudio.playPageTurn('forward');
        this.resetSearchStateSilently();
        this.selectedFactionId = faction.id;
        this.activeTab = 'factions';
        this.factionSubTab = 'chronicles';
        this.revealGeneration++;
        this.render();
        this.codexAudio.playVoicePageCue(faction.title, 'faction', faction.id);
    }

    private jumpToUnitResult(unit: CodexUnitEntry): void {
        this.playClick();
        this.codexAudio.playPageTurn('forward');
        this.resetSearchStateSilently();
        this.unitFactionFilter = 'All';
        this.unitRoleFilter = 'All';
        this.selectedUnitId = unit.id;
        this.activeTab = 'units';
        this.unitSubTab = 'stats';
        this.revealGeneration++;
        this.render();
        this.codexAudio.playVoicePageCue(unit.name, 'unit', unit.faction);
    }

    private jumpToArtifactResult(artifact: CodexArtifactEntry): void {
        this.playClick();
        this.codexAudio.playPageTurn('forward');
        this.resetSearchStateSilently();
        this.artifactCategoryFilter = 'All';
        this.artifactStatusFilter = 'All';
        this.artifactSubTab = isLegendaryArtifact(artifact)
            ? 'legendary'
            : artifact.category === 'Relic Boon'
                ? 'boons'
                : 'all';
        this.selectedArtifactId = artifact.id;
        this.activeTab = 'artifacts';
        this.revealGeneration++;
        this.render();
        this.announceArtifactSelection(artifact);
    }

    private syncAudioToggleButton(): void {
        const muted = this.codexAudio.isMuted();
        this.audioToggleBtn.className = `cdx-audio-btn${muted ? ' is-muted' : ''}`;
        this.audioToggleBtn.title = muted
            ? 'Enable Codex Ambience & Voice Cues'
            : 'Mute Codex Ambience & Voice Cues';
        this.audioToggleBtn.setAttribute('aria-pressed', muted ? 'false' : 'true');
        this.audioToggleBtn.setAttribute(
            'aria-label',
            muted ? 'Enable Codex ambience and voice cues' : 'Mute Codex ambience and voice cues',
        );
        this.audioToggleBtn.replaceChildren(
            lucideIcon(muted ? 'volume-x' : 'volume-2'),
            h('span', { className: 'cdx-audio-btn-label' }, muted ? 'Audio Off' : 'Ambience & Voice'),
        );
    }

    private announceCurrentEntry(): void {
        if (this.activeTab === 'factions') {
            const faction =
                CODEX_FACTIONS.find((f) => f.id === this.selectedFactionId) || CODEX_FACTIONS[0];
            if (faction) {
                this.codexAudio.playVoicePageCue(faction.title, 'faction', faction.id);
            }
        } else if (this.activeTab === 'units') {
            const unit = CODEX_UNITS.find((u) => u.id === this.selectedUnitId) || CODEX_UNITS[0];
            if (unit) {
                this.codexAudio.playVoicePageCue(unit.name, 'unit', unit.faction);
            }
        } else if (this.activeTab === 'artifacts') {
            const artifact =
                CODEX_ARTIFACTS.find((a) => a.id === this.selectedArtifactId) || CODEX_ARTIFACTS[0];
            if (artifact) {
                this.announceArtifactSelection(artifact);
            }
        } else if (this.activeTab === 'bookmarks') {
            this.codexAudio.playVoicePageCue('Bookmarks', 'bookmarks');
        }
    }

    private announceArtifactSelection(artifact: CodexArtifactEntry): void {
        const discovered = this.discoveredSet.has(artifact.id);
        const legendary = isLegendaryArtifact(artifact);
        this.codexAudio.playArtifactChime(legendary, discovered);
        if (!discovered) {
            this.codexAudio.playVoicePageCue('Sealed Relic', 'artifact_sealed');
        } else {
            this.codexAudio.playVoicePageCue(
                artifact.name,
                legendary ? 'artifact_legendary' : 'artifact',
            );
        }
    }

    private announceCurrentLorePassage(): void {
        if (this.activeTab === 'factions') {
            const faction =
                CODEX_FACTIONS.find((f) => f.id === this.selectedFactionId) || CODEX_FACTIONS[0];
            if (faction) {
                const leadSentence = splitLoreSentences(faction.overview)[0] || faction.overview;
                this.codexAudio.playVoicePageCue(leadSentence, 'lore_reveal', faction.id);
            }
        } else if (this.activeTab === 'units') {
            const unit = CODEX_UNITS.find((u) => u.id === this.selectedUnitId);
            if (unit) {
                const leadSentence = splitLoreSentences(unit.lore)[0] || unit.lore;
                this.codexAudio.playVoicePageCue(leadSentence, 'lore_reveal', unit.faction);
            }
        } else if (this.activeTab === 'artifacts') {
            const artifact = CODEX_ARTIFACTS.find((a) => a.id === this.selectedArtifactId);
            if (artifact && this.discoveredSet.has(artifact.id)) {
                const leadSentence = splitLoreSentences(artifact.lore)[0] || artifact.lore;
                this.codexAudio.playVoicePageCue(leadSentence, 'lore_reveal');
            }
        }
    }

    private isValidFaction(val: string): val is CodexFactionId {
        return val === 'Humans' || val === 'Undead' || val === 'Orcs' || val === 'NightElves';
    }

    private playClick(): void {
        this.game?.audio?.playUIClick?.();
    }

    private refreshDiscoverySnapshot(): void {
        this.completedScenarios = getCompletedCampaignScenarios();
        this.scenarioStars = getCampaignScenarioStars();
        this.discoveredSet = getDiscoveredArtifactIdSet(this.completedScenarios);
        this.bookmarks = readCodexBookmarks();
        this.bookmarkKeySet = new Set(this.bookmarks.map((b) => b.key));
    }

    private isEntryBookmarked(kind: CodexBookmarkKind, entryId: string): boolean {
        return this.bookmarkKeySet.has(makeCodexBookmarkKey(kind, entryId));
    }

    private safeRefreshIcons(): void {
        try {
            if (typeof document !== 'undefined' && typeof this.overlayEl.querySelectorAll === 'function') {
                refreshIcons(this.overlayEl);
            }
        } catch {
            // Headless unit test DOM mock without SVG support
        }
    }

    private renderTabs(
        discoveredArtifacts: number,
        totalArtifacts: number,
        bookmarkCount: number,
    ): void {
        const tabs: Array<{ id: CodexTabId; label: string; icon: string; count?: string }> = [
            { id: 'factions', label: 'Faction Histories', icon: 'shield', count: `${CODEX_FACTIONS.length}` },
            { id: 'units', label: 'Unit Encyclopedia', icon: 'swords', count: `${CODEX_UNITS.length}` },
            {
                id: 'artifacts',
                label: 'Mythical Artifacts',
                icon: 'gem',
                count: `${discoveredArtifacts}/${totalArtifacts}`,
            },
            {
                id: 'bookmarks',
                label: 'Bookmarks',
                icon: 'bookmark',
                count: `${bookmarkCount}`,
            },
        ];

        const nodes = tabs.map((t) => {
            const active = this.activeTab === t.id;
            return h(
                'button',
                {
                    type: 'button',
                    role: 'tab',
                    className: `cdx-tab${active ? ' is-active' : ''}`,
                    attrs: {
                        'data-codex-tab': t.id,
                        'aria-selected': active ? 'true' : 'false',
                    },
                    onClick: () => this.selectTab(t.id),
                },
                lucideIcon(t.icon),
                h('span', { className: 'cdx-tab-label' }, t.label),
                t.count ? h('span', { className: 'cdx-tab-count' }, t.count) : null,
            );
        });

        this.tabBarEl.replaceChildren(...nodes);
    }
}
