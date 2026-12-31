import {
    CODEX_FACTION_LABELS,
    CODEX_QUICK_KEYWORDS,
    isLegendaryArtifact,
    searchCodexGlobal,
    type CodexGlobalSearchResult,
    type CodexSearchScope,
} from '../../../codex/CodexCatalog';
import { h, lucideIcon } from '../../dom';
import {
    attachArtifactTiltEffect,
    buildArtifactShimmerLayers,
} from '../ArtifactCardTiltEffect';
import { buildBookmarkBadge, type CodexControllerHost } from './CodexModalShared';

export function renderCodexSearchBarState(host: CodexControllerHost): void {
    const active = host.hasActiveGlobalSearch();
    if (active) {
        host.clearSearchBtn.classList.remove('hidden');
    } else {
        host.clearSearchBtn.classList.add('hidden');
    }

    const currentScope = host.getSearchScope();
    const scopes: Array<{ id: CodexSearchScope; label: string }> = [
        { id: 'all', label: 'All' },
        { id: 'factions', label: 'Factions' },
        { id: 'units', label: 'Units' },
        { id: 'artifacts', label: 'Artifacts' },
    ];
    host.searchScopeBarEl.replaceChildren(
        ...scopes.map((sc) =>
            h(
                'button',
                {
                    type: 'button',
                    className: `cdx-filter-btn${currentScope === sc.id ? ' is-active' : ''}`,
                    attrs: { 'data-search-scope': sc.id },
                    onClick: () => host.setSearchScope(sc.id),
                },
                sc.label,
            ),
        ),
    );

    const activeKeywords = host.getActiveKeywords();
    host.keywordBarEl.replaceChildren(
        ...CODEX_QUICK_KEYWORDS.map((kw) => {
            const isSelected = activeKeywords.has(kw);
            return h(
                'button',
                {
                    type: 'button',
                    className: `cdx-keyword-btn${isSelected ? ' is-active' : ''}`,
                    attrs: {
                        'data-codex-keyword': kw,
                        'aria-pressed': isSelected ? 'true' : 'false',
                    },
                    onClick: () => host.toggleKeyword(kw),
                },
                kw,
            );
        }),
    );
}

export function renderCodexGlobalSearchResults(host: CodexControllerHost): void {
    const query = host.getCombinedSearchQuery();
    const discoveredSet = host.getDiscoveredSet();
    const res: CodexGlobalSearchResult = searchCodexGlobal(
        query,
        discoveredSet,
        host.getSearchScope(),
    );

    const summaryBar = h(
        'div',
        { className: 'cdx-search-summary' },
        h(
            'span',
            { className: 'cdx-search-summary-text' },
            `${res.totalCount} ${res.totalCount === 1 ? 'Result' : 'Results'} for "${query}" · ` +
                `Factions (${res.factions.length}) · Units (${res.units.length}) · Artifacts (${res.artifacts.length})`,
        ),
        h(
            'button',
            {
                type: 'button',
                className: 'cdx-replay-btn',
                onClick: () => host.clearGlobalSearch(),
            },
            lucideIcon('x'),
            'Exit Search',
        ),
    );

    if (res.totalCount === 0) {
        host.bodyEl.replaceChildren(
            h(
                'div',
                { className: 'cdx-search-results-wrap' },
                summaryBar,
                h(
                    'div',
                    { className: 'cdx-empty' },
                    h('p', { className: 'cdx-empty-title' }, `No Codex entries match "${query}"`),
                    h(
                        'p',
                        { className: 'cdx-paragraph' },
                        'Try removing a keyword filter, broadening the search scope to All, or searching by faction, unit role, ability, or discovery clue.',
                    ),
                ),
            ),
        );
        return;
    }

    const groups: HTMLElement[] = [];

    if (res.factions.length > 0) {
        groups.push(
            h(
                'section',
                { className: 'cdx-section' },
                h('h4', { className: 'cdx-section-title' }, `Faction Histories (${res.factions.length})`),
                h(
                    'div',
                    { className: 'cdx-search-grid' },
                    ...res.factions.map((f) =>
                        h(
                            'button',
                            {
                                type: 'button',
                                className: 'cdx-search-card',
                                attrs: { 'data-search-result-faction': f.id },
                                onClick: () => host.jumpToFactionResult(f),
                            },
                            h(
                                'span',
                                { className: 'cdx-item-icon', style: `color: ${f.accentColor};` },
                                lucideIcon(f.emblemIcon),
                            ),
                            h(
                                'span',
                                { className: 'cdx-search-card-copy' },
                                h('span', { className: 'cdx-item-name' }, f.title),
                                h('span', { className: 'cdx-item-sub' }, `${f.epithet} · ${f.capital}`),
                            ),
                            buildBookmarkBadge(host, 'faction', f.id),
                        ),
                    ),
                ),
            ),
        );
    }

    if (res.units.length > 0) {
        groups.push(
            h(
                'section',
                { className: 'cdx-section' },
                h('h4', { className: 'cdx-section-title' }, `Unit Encyclopedia (${res.units.length})`),
                h(
                    'div',
                    { className: 'cdx-search-grid' },
                    ...res.units.map((u) =>
                        h(
                            'button',
                            {
                                type: 'button',
                                className: 'cdx-search-card',
                                attrs: { 'data-search-result-unit': u.id },
                                onClick: () => host.jumpToUnitResult(u),
                            },
                            h('img', {
                                className: 'cdx-list-thumb',
                                src: u.portrait,
                                alt: u.name,
                            }),
                            h(
                                'span',
                                { className: 'cdx-search-card-copy' },
                                h('span', { className: 'cdx-item-name' }, u.name),
                                h(
                                    'span',
                                    { className: 'cdx-item-sub' },
                                    `${CODEX_FACTION_LABELS[u.faction]} · ${u.role} · ${u.stats.hp} HP · ${u.stats.damage} DMG`,
                                ),
                            ),
                            buildBookmarkBadge(host, 'unit', u.id),
                        ),
                    ),
                ),
            ),
        );
    }

    if (res.artifacts.length > 0) {
        groups.push(
            h(
                'section',
                { className: 'cdx-section' },
                h('h4', { className: 'cdx-section-title' }, `Mythical Artifacts (${res.artifacts.length})`),
                h(
                    'div',
                    { className: 'cdx-search-grid' },
                    ...res.artifacts.map((a) => {
                        const discovered = discoveredSet.has(a.id);
                        const legendary = isLegendaryArtifact(a);
                        const card = h(
                            'button',
                            {
                                type: 'button',
                                className: `cdx-search-card${discovered ? ' cdx-artifact-card-mini' : ' is-sealed'}${discovered && legendary ? ' is-legendary' : ''}`,
                                style: discovered ? `--cdx-accent: ${a.accentColor};` : undefined,
                                attrs: { 'data-search-result-artifact': a.id },
                                onClick: () => host.jumpToArtifactResult(a),
                            },
                            ...(discovered ? buildArtifactShimmerLayers(a.accentColor, legendary, 5) : []),
                            h(
                                'span',
                                {
                                    className: 'cdx-item-icon',
                                    style: discovered ? `color: ${a.accentColor};` : undefined,
                                },
                                lucideIcon(discovered ? a.icon : 'lock'),
                            ),
                            h(
                                'span',
                                { className: 'cdx-search-card-copy' },
                                h('span', { className: 'cdx-item-name' }, discovered ? a.name : 'Sealed Relic'),
                                h(
                                    'span',
                                    { className: 'cdx-item-sub' },
                                    discovered
                                        ? `${a.rarity} · ${a.category} · ${a.sourceLabel}`
                                        : `Undiscovered · ${a.rarity} ${a.category} · ${a.sourceLabel}`,
                                ),
                            ),
                            buildBookmarkBadge(host, 'artifact', a.id),
                        );
                        if (discovered) {
                            attachArtifactTiltEffect(card, {
                                maxTiltDeg: 7,
                                accentColor: a.accentColor,
                                emitHoverSparks: true,
                                maxHoverSparks: 6,
                            });
                        }
                        return card;
                    }),
                ),
            ),
        );
    }

    host.bodyEl.replaceChildren(
        h(
            'div',
            { id: 'codex-global-results', className: 'cdx-search-results-wrap' },
            summaryBar,
            h('div', { className: 'cdx-search-results-scroll' }, ...groups),
        ),
    );
}
