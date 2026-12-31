import type {
    ArtifactSubTabId,
    CodexArtifactCategory,
    CodexArtifactEntry,
    CodexFactionEntry,
    CodexFactionId,
    CodexSearchScope,
    CodexTabId,
    CodexUnitEntry,
    CodexUnitRole,
    FactionSubTabId,
    UnitSubTabId,
} from '../../../codex/CodexCatalog';
import {
    makeCodexBookmarkKey,
    type CodexBookmarkKind,
    type CodexBookmarkRecord,
} from '../../../codex/CodexProgressStore';
import type { CodexAudioEngine } from '../../../audio/CodexAudioEngine';
import { h, lucideIcon } from '../../dom';

export interface CodexControllerHost {
    readonly bodyEl: HTMLElement;
    readonly clearSearchBtn: HTMLButtonElement;
    readonly searchScopeBarEl: HTMLElement;
    readonly keywordBarEl: HTMLElement;
    readonly codexAudio: CodexAudioEngine;

    getActiveTab(): CodexTabId;
    getFactionSubTab(): FactionSubTabId;
    getUnitSubTab(): UnitSubTabId;
    getArtifactSubTab(): ArtifactSubTabId;

    getSelectedFactionId(): CodexFactionId;
    setSelectedFactionId(id: CodexFactionId): void;
    getSelectedUnitId(): string;
    setSelectedUnitId(id: string): void;
    getSelectedArtifactId(): string;
    setSelectedArtifactId(id: string): void;

    getRevealGeneration(): number;
    bumpRevealGeneration(): void;

    getUnitFactionFilter(): CodexFactionId | 'Neutral' | 'All';
    setUnitFactionFilter(filter: CodexFactionId | 'Neutral' | 'All'): void;
    getUnitRoleFilter(): CodexUnitRole | 'All';
    setUnitRoleFilter(filter: CodexUnitRole | 'All'): void;

    getArtifactCategoryFilter(): CodexArtifactCategory | 'All';
    setArtifactCategoryFilter(filter: CodexArtifactCategory | 'All'): void;
    getArtifactStatusFilter(): 'All' | 'Discovered' | 'Undiscovered';
    setArtifactStatusFilter(filter: 'All' | 'Discovered' | 'Undiscovered'): void;

    getBookmarkKindFilter(): CodexBookmarkKind | 'all';
    getSearchScope(): CodexSearchScope;
    getActiveKeywords(): ReadonlySet<string>;
    hasActiveGlobalSearch(): boolean;
    getCombinedSearchQuery(): string;

    getDiscoveredSet(): ReadonlySet<string>;
    getCompletedScenarios(): readonly string[];
    getScenarioStars(): Readonly<Record<string, number>>;
    getBookmarks(): readonly CodexBookmarkRecord[];
    isEntryBookmarked(kind: CodexBookmarkKind, entryId: string): boolean;

    playClick(): void;
    render(): void;
    safeRefreshIcons(): void;

    selectTab(tab: CodexTabId): void;
    selectFactionSubTab(subTab: FactionSubTabId): void;
    selectUnitSubTab(subTab: UnitSubTabId): void;
    selectArtifactSubTab(subTab: ArtifactSubTabId): void;
    setSearchScope(scope: CodexSearchScope): void;
    toggleKeyword(keyword: string): void;
    clearGlobalSearch(): void;
    replayLoreReveal(): void;
    focusUnitByTypeId(unitTypeId: number): void;
    toggleBookmark(kind: CodexBookmarkKind, entryId: string): boolean;
    removeBookmark(kind: CodexBookmarkKind, entryId: string): boolean;
    clearAllBookmarks(): void;
    setBookmarkFilter(kind: CodexBookmarkKind | 'all'): void;
    jumpToFactionResult(faction: CodexFactionEntry): void;
    jumpToUnitResult(unit: CodexUnitEntry): void;
    jumpToArtifactResult(artifact: CodexArtifactEntry): void;
    announceArtifactSelection(artifact: CodexArtifactEntry): void;
}

export function splitLoreSentences(text: string): string[] {
    const parts = text
        .split(/(?<=[.!?])\s+/)
        .map((s) => s.trim())
        .filter(Boolean);
    return parts.length > 0 ? parts : [text];
}

export function buildBookmarkBadge(
    host: CodexControllerHost,
    kind: CodexBookmarkKind,
    entryId: string,
): HTMLElement | null {
    if (!host.isEntryBookmarked(kind, entryId)) return null;
    const key = makeCodexBookmarkKey(kind, entryId);
    return h(
        'span',
        {
            className: 'cdx-rail-bookmark',
            title: 'Bookmarked',
            attrs: { 'data-bookmarked-badge': key, 'aria-label': 'Bookmarked' },
        },
        lucideIcon('bookmark-check'),
    );
}

export function buildBookmarkToggleButton(
    host: CodexControllerHost,
    kind: CodexBookmarkKind,
    entryId: string,
    entryLabel: string,
): HTMLElement {
    const key = makeCodexBookmarkKey(kind, entryId);
    const saved = host.isEntryBookmarked(kind, entryId);
    return h(
        'button',
        {
            type: 'button',
            className: `cdx-bookmark-btn${saved ? ' is-bookmarked' : ''}`,
            title: saved ? `Remove ${entryLabel} from Bookmarks` : `Bookmark ${entryLabel} for quick reference`,
            attrs: {
                'data-codex-bookmark-toggle': key,
                'aria-pressed': saved ? 'true' : 'false',
                'aria-label': saved ? `Remove ${entryLabel} from Bookmarks` : `Bookmark ${entryLabel}`,
            },
            onClick: () => host.toggleBookmark(kind, entryId),
        },
        lucideIcon(saved ? 'bookmark-check' : 'bookmark'),
        h('span', null, saved ? 'Bookmarked' : 'Bookmark'),
    );
}

export function buildAnimatedLoreRevealCard(
    host: CodexControllerHost,
    heading: string,
    loreText: string,
    accentColor?: string,
): HTMLElement {
    const sentences = splitLoreSentences(loreText);
    return h(
        'section',
        {
            className: 'cdx-section cdx-lore-reveal-section',
            attrs: { 'data-reveal-gen': String(host.getRevealGeneration()) },
        },
        h(
            'div',
            { className: 'cdx-section-head' },
            h('h4', { className: 'cdx-section-title' }, heading),
            h(
                'button',
                {
                    type: 'button',
                    className: 'cdx-replay-btn',
                    attrs: { 'data-codex-replay-reveal': 'true' },
                    onClick: () => host.replayLoreReveal(),
                },
                lucideIcon('rotate-ccw'),
                'Replay Reveal',
            ),
        ),
        h(
            'div',
            {
                className: 'cdx-lore-reveal-card',
                style: accentColor ? `--cdx-accent: ${accentColor};` : undefined,
            },
            h('div', { className: 'cdx-lore-sweep', attrs: { 'aria-hidden': 'true' } }),
            h(
                'p',
                { className: 'cdx-lore-reveal-body' },
                ...sentences.map((sentence, idx) =>
                    h(
                        'span',
                        {
                            className: 'cdx-reveal-line',
                            style: `--cdx-delay: ${idx * 130}ms;`,
                        },
                        idx < sentences.length - 1 ? `${sentence} ` : sentence,
                    ),
                ),
            ),
        ),
    );
}
