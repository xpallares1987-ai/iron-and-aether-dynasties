import {
    CODEX_FACTION_LABELS,
    isLegendaryArtifact,
    resolveCodexBookmarks,
    type ResolvedCodexBookmark,
} from '../../../codex/CodexCatalog';
import type { CodexBookmarkKind } from '../../../codex/CodexProgressStore';
import { h, lucideIcon } from '../../dom';
import {
    attachArtifactTiltEffect,
    buildArtifactShimmerLayers,
} from '../ArtifactCardTiltEffect';
import type { CodexControllerHost } from './CodexModalShared';

export function renderCodexBookmarksView(host: CodexControllerHost): void {
    const bookmarks = host.getBookmarks();
    const discoveredSet = host.getDiscoveredSet();
    const bookmarkKindFilter = host.getBookmarkKindFilter();

    const allResolved = resolveCodexBookmarks(bookmarks, discoveredSet, 'all');
    const factionCount = allResolved.filter((b) => b.kind === 'faction').length;
    const unitCount = allResolved.filter((b) => b.kind === 'unit').length;
    const artifactCount = allResolved.filter((b) => b.kind === 'artifact').length;

    const filtered = resolveCodexBookmarks(
        bookmarks,
        discoveredSet,
        bookmarkKindFilter,
    );

    const filterDefs: Array<{ id: CodexBookmarkKind | 'all'; label: string; count: number }> = [
        { id: 'all', label: 'All Saved', count: allResolved.length },
        { id: 'faction', label: 'Factions', count: factionCount },
        { id: 'unit', label: 'Units', count: unitCount },
        { id: 'artifact', label: 'Artifacts', count: artifactCount },
    ];

    const filterGroup = h(
        'div',
        { className: 'cdx-filter-group', attrs: { 'aria-label': 'Filter saved bookmarks by type' } },
        ...filterDefs.map((f) =>
            h(
                'button',
                {
                    type: 'button',
                    className: `cdx-filter-btn${bookmarkKindFilter === f.id ? ' is-active' : ''}`,
                    attrs: { 'data-bookmark-filter': f.id },
                    onClick: () => host.setBookmarkFilter(f.id),
                },
                `${f.label} (${f.count})`,
            ),
        ),
    );

    const clearAllBtn =
        allResolved.length > 0
            ? h(
                  'button',
                  {
                      id: 'codex-clear-bookmarks-btn',
                      type: 'button',
                      className: 'cdx-replay-btn cdx-clear-bookmarks-btn',
                      onClick: () => host.clearAllBookmarks(),
                  },
                  lucideIcon('trash-2'),
                  'Clear All',
              )
            : null;

    const toolbar = h(
        'div',
        { className: 'cdx-toolbar' },
        h(
            'div',
            { className: 'cdx-toolbar-top' },
            filterGroup,
            clearAllBtn,
        ),
    );

    if (allResolved.length === 0) {
        host.bodyEl.replaceChildren(
            h(
                'div',
                { className: 'cdx-view-stack' },
                toolbar,
                h(
                    'div',
                    { id: 'codex-bookmarks-empty', className: 'cdx-empty cdx-bookmarks-empty' },
                    h('div', { className: 'cdx-empty-icon' }, lucideIcon('bookmark')),
                    h('p', { className: 'cdx-empty-title' }, 'No Saved Bookmarks Yet'),
                    h(
                        'p',
                        { className: 'cdx-paragraph' },
                        'Bookmark any Faction Chronicle, Unit Dossier, or Mythical Artifact to pin it here for instant reference during campaigns and skirmishes.',
                    ),
                    h(
                        'div',
                        { className: 'cdx-empty-actions' },
                        h(
                            'button',
                            {
                                type: 'button',
                                className: 'cdx-filter-btn',
                                onClick: () => host.selectTab('factions'),
                            },
                            'Browse Factions',
                        ),
                        h(
                            'button',
                            {
                                type: 'button',
                                className: 'cdx-filter-btn',
                                onClick: () => host.selectTab('units'),
                            },
                            'Browse Units',
                        ),
                        h(
                            'button',
                            {
                                type: 'button',
                                className: 'cdx-filter-btn',
                                onClick: () => host.selectTab('artifacts'),
                            },
                            'Browse Artifacts',
                        ),
                    ),
                ),
            ),
        );
        return;
    }

    if (filtered.length === 0) {
        host.bodyEl.replaceChildren(
            h(
                'div',
                { className: 'cdx-view-stack' },
                toolbar,
                h(
                    'div',
                    { className: 'cdx-empty' },
                    h('p', { className: 'cdx-empty-title' }, 'No bookmarks in this category'),
                    h(
                        'p',
                        { className: 'cdx-paragraph' },
                        'Switch back to All Saved or bookmark entries from other Codex tabs.',
                    ),
                ),
            ),
        );
        return;
    }

    const cards = filtered.map((item) => buildCodexBookmarkCard(host, item));

    host.bodyEl.replaceChildren(
        h(
            'div',
            { className: 'cdx-view-stack' },
            toolbar,
            h(
                'div',
                { id: 'codex-bookmarks-list', className: 'cdx-bookmarks-scroll' },
                h('div', { className: 'cdx-bookmarks-grid' }, ...cards),
            ),
        ),
    );
}

export function buildCodexBookmarkCard(
    host: CodexControllerHost,
    item: ResolvedCodexBookmark,
): HTMLElement {
    let visualNode: HTMLElement;
    let kindLabel: string;
    let title: string;
    let subtitle: string;
    let summary: string;
    let accentColor: string | undefined;
    let isSealed = false;
    let onOpen: () => void;

    if (item.kind === 'faction') {
        const f = item.faction;
        visualNode = h(
            'span',
            { className: 'cdx-item-icon', style: `color: ${f.accentColor};` },
            lucideIcon(f.emblemIcon),
        );
        kindLabel = 'Faction Chronicle';
        title = f.title;
        subtitle = `${f.epithet} · ${f.capital}`;
        summary = f.resourceDoctrine;
        accentColor = f.accentColor;
        onOpen = () => host.jumpToFactionResult(f);
    } else if (item.kind === 'unit') {
        const u = item.unit;
        visualNode = h('img', {
            className: 'cdx-list-thumb',
            src: u.portrait,
            alt: u.name,
        });
        kindLabel = 'Unit Dossier';
        title = u.name;
        subtitle = `${CODEX_FACTION_LABELS[u.faction]} · ${u.role} · ${u.tier}`;
        summary = `${u.stats.hp} HP · ${u.stats.damage} DMG · ${u.stats.armor} ARM · ${u.summary}`;
        accentColor = u.accentColor;
        onOpen = () => host.jumpToUnitResult(u);
    } else {
        const a = item.artifact;
        isSealed = !item.discovered;
        visualNode = h(
            'span',
            {
                className: 'cdx-item-icon',
                style: item.discovered ? `color: ${a.accentColor};` : undefined,
            },
            lucideIcon(item.discovered ? a.icon : 'lock'),
        );
        kindLabel = item.discovered ? `${a.rarity} ${a.category}` : 'Sealed Relic Clue';
        title = item.discovered ? a.name : 'Sealed Relic';
        subtitle = a.sourceLabel;
        summary = item.discovered ? a.gameplayEffect : a.discoveryHint;
        accentColor = item.discovered ? a.accentColor : undefined;
        onOpen = () => host.jumpToArtifactResult(a);
    }

    const openBtn = h(
        'button',
        {
            type: 'button',
            className: 'cdx-bookmark-card-main',
            attrs: { 'data-open-bookmark': item.record.key },
            onClick: onOpen,
        },
        visualNode,
        h(
            'span',
            { className: 'cdx-bookmark-card-copy' },
            h(
                'span',
                {
                    className: 'cdx-bookmark-kind-tag',
                    style: accentColor ? `color: ${accentColor};` : undefined,
                },
                kindLabel,
            ),
            h('span', { className: 'cdx-item-name' }, title),
            h('span', { className: 'cdx-item-sub' }, subtitle),
            h('span', { className: 'cdx-bookmark-excerpt' }, summary),
        ),
    );

    const removeBtn = h(
        'button',
        {
            type: 'button',
            className: 'cdx-bookmark-remove',
            title: `Remove ${title} from Bookmarks`,
            attrs: {
                'data-remove-bookmark': item.record.key,
                'aria-label': `Remove ${title} from Bookmarks`,
            },
            onClick: () => host.removeBookmark(item.record.kind, item.record.entryId),
        },
        lucideIcon('trash-2'),
    );

    const isActiveArtifact = item.kind === 'artifact' && item.discovered;
    const isLegendary = item.kind === 'artifact' && isLegendaryArtifact(item.artifact);
    const card = h(
        'article',
        {
            className: `cdx-bookmark-card${isSealed ? ' is-sealed' : ''}${isActiveArtifact ? ' cdx-artifact-card-mini' : ''}${isActiveArtifact && isLegendary ? ' is-legendary' : ''}`,
            style: isActiveArtifact ? `--cdx-accent: ${item.artifact.accentColor};` : undefined,
            attrs: { 'data-bookmark-card': item.record.key },
        },
        ...(isActiveArtifact
            ? buildArtifactShimmerLayers(item.artifact.accentColor, isLegendary, 6)
            : []),
        openBtn,
        removeBtn,
    );

    if (isActiveArtifact) {
        attachArtifactTiltEffect(card, {
            maxTiltDeg: 7,
            accentColor: item.artifact.accentColor,
            emitHoverSparks: true,
            maxHoverSparks: 6,
        });
    }

    return card;
}
