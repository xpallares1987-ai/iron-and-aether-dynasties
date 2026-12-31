import {
    CODEX_ARTIFACTS,
    CODEX_ARTIFACT_CATEGORIES,
    filterArtifactsBySubTab,
    filterCodexArtifacts,
    getCodexCompletionStats,
    getLegendaryArtifactStats,
    isLegendaryArtifact,
    type ArtifactSubTabId,
    type CodexArtifactEntry,
} from '../../../codex/CodexCatalog';
import { h, lucideIcon } from '../../dom';
import {
    attachArtifactTiltEffect,
    buildArtifactShimmerLayers,
} from '../ArtifactCardTiltEffect';
import {
    buildAnimatedLoreRevealCard,
    buildBookmarkBadge,
    buildBookmarkToggleButton,
    type CodexControllerHost,
} from './CodexModalShared';

export function renderCodexArtifactsView(host: CodexControllerHost): void {
    const artifactSubTab = host.getArtifactSubTab();
    const artifactCategoryFilter = host.getArtifactCategoryFilter();
    const artifactStatusFilter = host.getArtifactStatusFilter();
    const discoveredSet = host.getDiscoveredSet();
    const completedScenarios = host.getCompletedScenarios();

    const subTabPool = filterArtifactsBySubTab(CODEX_ARTIFACTS, artifactSubTab);
    const filtered = filterCodexArtifacts(subTabPool, discoveredSet, {
        category: artifactSubTab === 'boons' ? 'All' : artifactCategoryFilter,
        status: artifactStatusFilter,
        query: '',
    });

    const selectedArtifact =
        filtered.find((a) => a.id === host.getSelectedArtifactId()) || filtered[0] || null;
    if (selectedArtifact) {
        host.setSelectedArtifactId(selectedArtifact.id);
    }

    const legStats = getLegendaryArtifactStats(discoveredSet);
    const allBoons = CODEX_ARTIFACTS.filter((a) => a.category === 'Relic Boon');
    const discoveredBoons = allBoons.filter((a) => discoveredSet.has(a.id)).length;
    const fullStats = getCodexCompletionStats(discoveredSet, completedScenarios);

    const activeDiscovered =
        artifactSubTab === 'legendary'
            ? legStats.discovered
            : artifactSubTab === 'boons'
                ? discoveredBoons
                : fullStats.discoveredArtifacts;
    const activeTotal =
        artifactSubTab === 'legendary'
            ? legStats.total
            : artifactSubTab === 'boons'
                ? allBoons.length
                : fullStats.totalArtifacts;
    const pct = activeTotal > 0 ? Math.round((activeDiscovered / activeTotal) * 100) : 0;

    const progressTitle =
        artifactSubTab === 'legendary'
            ? 'Legendary Mythical Artifacts'
            : artifactSubTab === 'boons'
                ? 'Empire Relic Boons'
                : 'Full Reliquary Archive';

    const subTabDefs: Array<{ id: ArtifactSubTabId; label: string; icon: string; count: string }> = [
        {
            id: 'legendary',
            label: 'Legendary Artifacts',
            icon: 'crown',
            count: `${legStats.discovered}/${legStats.total}`,
        },
        {
            id: 'boons',
            label: 'Relic Boons',
            icon: 'sparkles',
            count: `${discoveredBoons}/${allBoons.length}`,
        },
        {
            id: 'all',
            label: 'Full Reliquary',
            icon: 'gem',
            count: `${fullStats.discoveredArtifacts}/${fullStats.totalArtifacts}`,
        },
    ];

    const artifactSubTabs = h(
        'div',
        { className: 'cdx-subtabs cdx-subtabs-bar', role: 'tablist', attrs: { 'aria-label': 'Artifact archive sub-tabs' } },
        ...subTabDefs.map((st) => {
            const active = artifactSubTab === st.id;
            return h(
                'button',
                {
                    type: 'button',
                    role: 'tab',
                    className: `cdx-subtab${active ? ' is-active' : ''}`,
                    attrs: {
                        'data-artifact-subtab': st.id,
                        'aria-selected': active ? 'true' : 'false',
                    },
                    onClick: () => host.selectArtifactSubTab(st.id),
                },
                lucideIcon(st.icon),
                h('span', null, st.label),
                h('span', { className: 'cdx-tab-count' }, st.count),
            );
        }),
    );

    const categoryFilters =
        artifactSubTab === 'boons'
            ? null
            : h(
                  'div',
                  { className: 'cdx-filter-group', attrs: { 'aria-label': 'Filter artifacts by category' } },
                  h(
                      'button',
                      {
                          type: 'button',
                          className: `cdx-filter-btn${artifactCategoryFilter === 'All' ? ' is-active' : ''}`,
                          attrs: { 'data-artifact-category': 'All' },
                          onClick: () => {
                              host.playClick();
                              host.setArtifactCategoryFilter('All');
                              host.bumpRevealGeneration();
                              host.render();
                          },
                      },
                      'All Categories',
                  ),
                  ...CODEX_ARTIFACT_CATEGORIES.map((cat) =>
                      h(
                          'button',
                          {
                              type: 'button',
                              className: `cdx-filter-btn${artifactCategoryFilter === cat ? ' is-active' : ''}`,
                              attrs: { 'data-artifact-category': cat },
                              onClick: () => {
                                  host.playClick();
                                  host.setArtifactCategoryFilter(cat);
                                  host.bumpRevealGeneration();
                                  host.render();
                              },
                          },
                          cat,
                      ),
                  ),
              );

    const statusOptions: Array<'All' | 'Discovered' | 'Undiscovered'> = [
        'All',
        'Discovered',
        'Undiscovered',
    ];
    const statusFilters = h(
        'div',
        { className: 'cdx-filter-group', attrs: { 'aria-label': 'Filter artifacts by discovery status' } },
        ...statusOptions.map((st) =>
            h(
                'button',
                {
                    type: 'button',
                    className: `cdx-filter-btn${artifactStatusFilter === st ? ' is-active' : ''}`,
                    attrs: { 'data-artifact-status': st },
                    onClick: () => {
                        host.playClick();
                        host.setArtifactStatusFilter(st);
                        host.bumpRevealGeneration();
                        host.render();
                    },
                },
                st,
            ),
        ),
    );

    const progressRow = h(
        'div',
        { className: 'cdx-progress-row' },
        h(
            'span',
            { className: 'cdx-progress-label' },
            `${progressTitle} · ${activeDiscovered} of ${activeTotal} Discovered (${pct}%)`,
        ),
        h(
            'div',
            { className: 'cdx-progress-track' },
            h('div', { className: 'cdx-progress-fill', style: `width: ${pct}%;` }),
        ),
    );

    const toolbar = h(
        'div',
        { className: 'cdx-toolbar' },
        progressRow,
        h('div', { className: 'cdx-toolbar-top' }, statusFilters, categoryFilters),
    );

    const splitEl = h('div', { id: 'codex-artifacts-split', className: 'cdx-split' });
    populateCodexArtifactsSplit(host, splitEl, filtered, selectedArtifact);

    host.bodyEl.replaceChildren(
        h('div', { className: 'cdx-view-stack' }, artifactSubTabs, toolbar, splitEl),
    );
}

export function populateCodexArtifactsSplit(
    host: CodexControllerHost,
    splitEl: HTMLElement,
    filtered: CodexArtifactEntry[],
    selectedArtifact: CodexArtifactEntry | null,
): void {
    const discoveredSet = host.getDiscoveredSet();

    if (filtered.length === 0) {
        splitEl.replaceChildren(
            h(
                'div',
                { className: 'cdx-empty' },
                h('p', { className: 'cdx-empty-title' }, 'No artifacts match these filters'),
                h('p', { className: 'cdx-paragraph' }, 'Switch sub-tab, category, or discovery status to browse all charted and sealed relics.'),
            ),
        );
        return;
    }

    const railItems = filtered.map((artifact) => {
        const discovered = discoveredSet.has(artifact.id);
        const isSelected = selectedArtifact?.id === artifact.id;
        const legendary = isLegendaryArtifact(artifact);

        return h(
            'button',
            {
                type: 'button',
                className: `cdx-list-item cdx-artifact-item${isSelected ? ' is-selected' : ''}${discovered ? '' : ' is-sealed'}${legendary ? ' is-legendary' : ''}`,
                attrs: {
                    'data-codex-artifact': artifact.id,
                    'data-discovered': discovered ? 'true' : 'false',
                },
                onClick: () => {
                    host.playClick();
                    host.codexAudio.playPageTurn('forward');
                    host.setSelectedArtifactId(artifact.id);
                    host.bumpRevealGeneration();
                    populateCodexArtifactsSplit(host, splitEl, filtered, artifact);
                    host.safeRefreshIcons();
                    host.announceArtifactSelection(artifact);
                },
            },
            h(
                'span',
                {
                    className: 'cdx-item-icon',
                    style: discovered ? `color: ${artifact.accentColor};` : undefined,
                },
                lucideIcon(discovered ? artifact.icon : 'lock'),
            ),
            h(
                'span',
                { className: 'cdx-item-copy' },
                h(
                    'span',
                    { className: 'cdx-item-name' },
                    discovered ? artifact.name : 'Sealed Relic',
                ),
                h(
                    'span',
                    { className: 'cdx-item-sub' },
                    discovered
                        ? `${artifact.rarity} · ${artifact.category}`
                        : `Undiscovered · ${artifact.rarity} ${artifact.category}`,
                ),
            ),
            buildBookmarkBadge(host, 'artifact', artifact.id),
        );
    });

    const detailNode = selectedArtifact
        ? buildCodexArtifactDetail(host, selectedArtifact, discoveredSet.has(selectedArtifact.id))
        : null;

    splitEl.replaceChildren(
        h('aside', { className: 'cdx-rail' }, ...railItems),
        h('section', { className: 'cdx-detail' }, detailNode),
    );
}

export function buildCodexArtifactDetail(
    host: CodexControllerHost,
    artifact: CodexArtifactEntry,
    discovered: boolean,
): HTMLElement {
    const legendary = isLegendaryArtifact(artifact);

    if (!discovered) {
        return h(
            'div',
            { className: 'cdx-detail-stack cdx-sealed-dossier' },
            h(
                'div',
                { className: 'cdx-detail-hero' },
                h('div', { className: 'cdx-artifact-seal is-locked cdx-seal-shimmer' }, lucideIcon('lock')),
                h(
                    'div',
                    { className: 'cdx-hero-copy' },
                    h(
                        'div',
                        { className: 'cdx-hero-title-row' },
                        h(
                            'div',
                            { className: 'cdx-hero-title-block' },
                            h('div', { className: 'cdx-kicker' }, `${artifact.category} · ${artifact.rarity} · Sealed Entry`),
                            h('h3', { className: 'cdx-detail-title' }, 'Uncharted Mythical Artifact'),
                        ),
                        buildBookmarkToggleButton(host, 'artifact', artifact.id, 'Sealed Relic'),
                    ),
                    h(
                        'p',
                        { className: 'cdx-lead' },
                        'This relic has not yet been recovered by your dynasty. Unearth it during campaign chapters, World Boss hunts, Mystic Runeforge crafting, or Boon Drafts to unseal its full chronicle.',
                    ),
                ),
            ),
            h(
                'section',
                { className: 'cdx-section cdx-reveal-stagger', style: '--cdx-delay: 60ms;' },
                h('h4', { className: 'cdx-section-title' }, 'Known Provenance'),
                h('p', { className: 'cdx-meta-line' }, artifact.sourceLabel),
            ),
            h(
                'section',
                { className: 'cdx-section cdx-reveal-stagger', style: '--cdx-delay: 140ms;' },
                h('h4', { className: 'cdx-section-title' }, 'Discovery Clue'),
                h('div', { className: 'cdx-info-card' }, h('p', { className: 'cdx-paragraph' }, artifact.discoveryHint)),
            ),
        );
    }

    const recipeSection =
        artifact.recipeComponents && artifact.recipeComponents.length > 0
            ? h(
                  'section',
                  { className: 'cdx-section cdx-reveal-stagger', style: '--cdx-delay: 110ms;' },
                  h('h4', { className: 'cdx-section-title' }, 'Forging & Synthesis Recipe'),
                  h(
                      'div',
                      { className: 'cdx-info-card' },
                      h(
                          'p',
                          { className: 'cdx-paragraph' },
                          artifact.recipeComponents.join('  +  '),
                      ),
                  ),
              )
            : null;

    const heroCard = h(
        'div',
        {
            className: `cdx-detail-hero cdx-artifact-card${legendary ? ' is-legendary' : ''}`,
            style: `--cdx-accent: ${artifact.accentColor}; border-color: ${artifact.accentColor}44;`,
            attrs: {
                'data-active-artifact-card': artifact.id,
                'data-artifact-rarity': artifact.rarity.toLowerCase(),
            },
        },
        ...buildArtifactShimmerLayers(artifact.accentColor, legendary),
        h(
            'div',
            {
                className: `cdx-artifact-seal cdx-tilt-depth-high${legendary ? ' is-legendary-seal' : ''}`,
                style: `color: ${artifact.accentColor}; border-color: ${artifact.accentColor}66;`,
            },
            lucideIcon(artifact.icon),
        ),
        h(
            'div',
            { className: 'cdx-hero-copy cdx-tilt-depth-mid' },
            h(
                'div',
                { className: 'cdx-hero-title-row' },
                h(
                    'div',
                    { className: 'cdx-hero-title-block' },
                    h(
                        'div',
                        { className: 'cdx-kicker', style: `color: ${artifact.accentColor};` },
                        `${artifact.rarity} · ${artifact.category} · Discovered`,
                    ),
                    h('h3', { className: 'cdx-detail-title' }, artifact.name),
                ),
                buildBookmarkToggleButton(host, 'artifact', artifact.id, artifact.name),
            ),
            h('p', { className: 'cdx-meta-line' }, artifact.sourceLabel),
            h('p', { className: 'cdx-lead' }, artifact.gameplayEffect),
        ),
    );

    attachArtifactTiltEffect(heroCard, {
        maxTiltDeg: legendary ? 11 : 8,
        accentColor: artifact.accentColor,
        emitHoverSparks: true,
    });

    return h(
        'div',
        { className: 'cdx-detail-stack' },
        h('div', { className: 'cdx-artifact-tilt-stage' }, heroCard),
        artifact.statBonuses.length > 0
            ? h(
                  'section',
                  { className: 'cdx-section cdx-reveal-stagger', style: '--cdx-delay: 60ms;' },
                  h('h4', { className: 'cdx-section-title' }, 'Relic Enchantments'),
                  h(
                      'ul',
                      { className: 'cdx-bonus-list' },
                      ...artifact.statBonuses.map((line) =>
                          h('li', { className: 'cdx-bonus-item' }, line),
                      ),
                  ),
              )
            : null,
        recipeSection,
        buildAnimatedLoreRevealCard(host, 'Archival Chronicle', artifact.lore, artifact.accentColor),
    );
}
