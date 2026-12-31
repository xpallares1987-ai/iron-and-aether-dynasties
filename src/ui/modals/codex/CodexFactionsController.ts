import {
    CODEX_FACTIONS,
    getFactionScenarios,
    type CodexFactionEntry,
    type FactionSubTabId,
} from '../../../codex/CodexCatalog';
import { h, lucideIcon } from '../../dom';
import {
    buildAnimatedLoreRevealCard,
    buildBookmarkBadge,
    buildBookmarkToggleButton,
    type CodexControllerHost,
} from './CodexModalShared';

export function renderCodexFactionsView(host: CodexControllerHost): void {
    const completedSet = new Set(host.getCompletedScenarios());
    const selectedFactionId = host.getSelectedFactionId();
    const selectedFaction =
        CODEX_FACTIONS.find((f) => f.id === selectedFactionId) || CODEX_FACTIONS[0];

    const railItems = CODEX_FACTIONS.map((faction) => {
        const isSelected = faction.id === selectedFaction.id;
        const scenarios = getFactionScenarios(faction);
        const cleared = scenarios.filter((s) => completedSet.has(s.id)).length;

        return h(
            'button',
            {
                type: 'button',
                className: `cdx-list-item cdx-faction-item${isSelected ? ' is-selected' : ''}`,
                attrs: { 'data-codex-faction': faction.id },
                onClick: () => {
                    host.playClick();
                    host.codexAudio.playPageTurn('forward');
                    host.setSelectedFactionId(faction.id);
                    host.bumpRevealGeneration();
                    host.render();
                    host.codexAudio.playVoicePageCue(faction.title, 'faction', faction.id);
                },
            },
            h(
                'span',
                {
                    className: 'cdx-item-icon',
                    style: `color: ${faction.accentColor};`,
                },
                lucideIcon(faction.emblemIcon),
            ),
            h(
                'span',
                { className: 'cdx-item-copy' },
                h('span', { className: 'cdx-item-name' }, faction.title),
                h('span', { className: 'cdx-item-sub' }, `${faction.epithet} · ${cleared}/${scenarios.length} Cleared`),
            ),
            buildBookmarkBadge(host, 'faction', faction.id),
        );
    });

    const detailPane = buildCodexFactionDetail(host, selectedFaction, completedSet);

    host.bodyEl.replaceChildren(
        h(
            'div',
            { className: 'cdx-split' },
            h('aside', { className: 'cdx-rail' }, ...railItems),
            h('section', { className: 'cdx-detail' }, detailPane),
        ),
    );
}

export function buildCodexFactionDetail(
    host: CodexControllerHost,
    faction: CodexFactionEntry,
    completedSet: ReadonlySet<string>,
): HTMLElement {
    const scenarios = getFactionScenarios(faction);
    const factionSubTab = host.getFactionSubTab();
    const scenarioStars = host.getScenarioStars();

    const heroHeader = h(
        'div',
        { className: 'cdx-detail-hero' },
        h('img', {
            className: 'cdx-hero-portrait',
            src: faction.bannerPortrait,
            alt: `${faction.title} stronghold`,
        }),
        h(
            'div',
            { className: 'cdx-hero-copy' },
            h(
                'div',
                { className: 'cdx-hero-title-row' },
                h(
                    'div',
                    { className: 'cdx-hero-title-block' },
                    h(
                        'div',
                        { className: 'cdx-kicker', style: `color: ${faction.accentColor};` },
                        faction.epithet,
                    ),
                    h('h3', { className: 'cdx-detail-title' }, faction.title),
                ),
                buildBookmarkToggleButton(host, 'faction', faction.id, faction.title),
            ),
            h(
                'p',
                { className: 'cdx-meta-line' },
                `Capital: ${faction.capital} · Founded: ${faction.foundingEra}`,
            ),
        ),
    );

    const subTabs: Array<{ id: FactionSubTabId; label: string; icon: string }> = [
        { id: 'chronicles', label: 'History Chronicles', icon: 'scroll-text' },
        { id: 'doctrine', label: 'Asymmetry & Doctrines', icon: 'git-branch' },
        { id: 'champions', label: 'Notable Champions', icon: 'crown' },
    ];

    const subTabBar = h(
        'div',
        { className: 'cdx-subtabs', role: 'tablist', attrs: { 'aria-label': 'Faction chronicle sections' } },
        ...subTabs.map((st) => {
            const active = factionSubTab === st.id;
            return h(
                'button',
                {
                    type: 'button',
                    role: 'tab',
                    className: `cdx-subtab${active ? ' is-active' : ''}`,
                    attrs: {
                        'data-faction-subtab': st.id,
                        'aria-selected': active ? 'true' : 'false',
                    },
                    onClick: () => host.selectFactionSubTab(st.id),
                },
                lucideIcon(st.icon),
                h('span', null, st.label),
            );
        }),
    );

    let panelNodes: HTMLElement[];

    if (factionSubTab === 'chronicles') {
        const overviewReveal = buildAnimatedLoreRevealCard(
            host,
            'Dynastic Chronicle Overview',
            faction.overview,
            faction.accentColor,
        );

        const eraSection = h(
            'section',
            {
                className: 'cdx-section',
                attrs: { 'data-reveal-gen': String(host.getRevealGeneration()) },
            },
            h('h4', { className: 'cdx-section-title' }, 'Era Timeline'),
            h(
                'div',
                { className: 'cdx-timeline' },
                ...faction.chronicleEras.map((m, idx) =>
                    h(
                        'article',
                        {
                            className: 'cdx-timeline-row cdx-reveal-stagger',
                            style: `--cdx-delay: ${(idx + 1) * 110}ms;`,
                        },
                        h('div', { className: 'cdx-timeline-era' }, m.era),
                        h(
                            'div',
                            { className: 'cdx-timeline-body' },
                            h('h5', { className: 'cdx-timeline-title' }, m.title),
                            h('p', { className: 'cdx-paragraph' }, m.summary),
                        ),
                    ),
                ),
            ),
        );

        const chapterSection = h(
            'section',
            { className: 'cdx-section' },
            h('h4', { className: 'cdx-section-title' }, `Campaign Record · ${faction.campaignActLabel}`),
            h(
                'div',
                { className: 'cdx-chapter-list' },
                ...scenarios.map((sc) => {
                    const cleared = completedSet.has(sc.id);
                    const stars = scenarioStars[sc.id] || 0;
                    const statusText = cleared
                        ? `Cleared${stars > 0 ? ` · ${stars}/3 Stars` : ''}`
                        : 'Unclaimed';
                    return h(
                        'div',
                        { className: `cdx-chapter-row${cleared ? ' is-cleared' : ''}` },
                        h(
                            'div',
                            { className: 'cdx-chapter-main' },
                            h('span', { className: 'cdx-chapter-name' }, sc.name),
                            h('span', { className: 'cdx-chapter-sub' }, sc.subtitle),
                        ),
                        h(
                            'span',
                            { className: `cdx-chapter-status${cleared ? ' is-cleared' : ''}` },
                            statusText,
                        ),
                    );
                }),
            ),
        );

        panelNodes = [overviewReveal, eraSection, chapterSection];
    } else if (factionSubTab === 'doctrine') {
        const asymmetrySection = h(
            'section',
            { className: 'cdx-section' },
            h('h4', { className: 'cdx-section-title' }, 'Dynastic Asymmetry & Warfare'),
            h('p', { className: 'cdx-meta-line' }, `${faction.resourceDoctrine} · ${faction.asymmetryHeadline}`),
            h(
                'div',
                { className: 'cdx-card-grid cdx-grid-3' },
                ...faction.asymmetryMechanics.map((mech, idx) =>
                    h(
                        'div',
                        {
                            className: 'cdx-info-card cdx-reveal-stagger',
                            style: `--cdx-delay: ${idx * 85}ms;`,
                        },
                        h('h5', { className: 'cdx-card-title' }, mech.name),
                        h('p', { className: 'cdx-paragraph' }, mech.effect),
                    ),
                ),
            ),
        );

        const doctrineSection = h(
            'section',
            { className: 'cdx-section' },
            h('h4', { className: 'cdx-section-title' }, 'Ascendancy Doctrine Branches'),
            h(
                'div',
                { className: 'cdx-card-grid cdx-grid-2' },
                ...faction.doctrines.map((doc, idx) =>
                    h(
                        'div',
                        {
                            className: 'cdx-info-card cdx-reveal-stagger',
                            style: `--cdx-delay: ${(idx + 1) * 100}ms;`,
                        },
                        h('div', { className: 'cdx-kicker', style: `color: ${doc.color};` }, doc.passiveTitle),
                        h('h5', { className: 'cdx-card-title' }, doc.title),
                        h('p', { className: 'cdx-paragraph' }, doc.lore),
                        h(
                            'p',
                            { className: 'cdx-meta-line cdx-mt-sm' },
                            `Passive: ${doc.passiveDesc} · Signature Elite: ${doc.unitTitle}`,
                        ),
                    ),
                ),
            ),
        );

        panelNodes = [asymmetrySection, doctrineSection];
    } else {
        const championsSection = h(
            'section',
            { className: 'cdx-section' },
            h('h4', { className: 'cdx-section-title' }, 'Notable Dynasty Champions'),
            h(
                'p',
                { className: 'cdx-meta-line' },
                'Select any champion below to inspect their full combat statistics and field dossier.',
            ),
            h(
                'div',
                { className: 'cdx-card-grid cdx-grid-2' },
                ...faction.notableChampions.map((champ, idx) =>
                    h(
                        'button',
                        {
                            type: 'button',
                            className: 'cdx-champion-btn cdx-reveal-stagger',
                            style: `--cdx-delay: ${idx * 95}ms;`,
                            attrs: { 'data-codex-champion': String(champ.unitTypeId) },
                            onClick: () => host.focusUnitByTypeId(champ.unitTypeId),
                        },
                        h('div', { className: 'cdx-card-title' }, champ.name),
                        h('div', { className: 'cdx-meta-line' }, `${champ.title} · Inspect Unit Dossier`),
                        h('p', { className: 'cdx-paragraph' }, champ.bio),
                    ),
                ),
            ),
        );

        panelNodes = [championsSection];
    }

    return h(
        'div',
        { className: 'cdx-detail-stack' },
        heroHeader,
        subTabBar,
        ...panelNodes,
    );
}
