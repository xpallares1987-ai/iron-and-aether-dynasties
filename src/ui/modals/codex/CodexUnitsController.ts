import {
    CODEX_FACTION_LABELS,
    CODEX_UNITS,
    CODEX_UNIT_ROLES,
    computeUnitStatComparison,
    filterCodexUnits,
    type CodexFactionId,
    type CodexUnitEntry,
    type UnitSubTabId,
} from '../../../codex/CodexCatalog';
import { h, lucideIcon } from '../../dom';
import {
    buildAnimatedLoreRevealCard,
    buildBookmarkBadge,
    buildBookmarkToggleButton,
    type CodexControllerHost,
} from './CodexModalShared';

export function renderCodexUnitsView(host: CodexControllerHost): void {
    const unitFactionFilter = host.getUnitFactionFilter();
    const unitRoleFilter = host.getUnitRoleFilter();

    const filtered = filterCodexUnits(CODEX_UNITS, {
        faction: unitFactionFilter,
        role: unitRoleFilter,
        query: '',
    });

    const selectedUnit = filtered.find((u) => u.id === host.getSelectedUnitId()) || filtered[0] || null;
    if (selectedUnit) {
        host.setSelectedUnitId(selectedUnit.id);
    }

    const factionOptions: Array<{ id: CodexFactionId | 'Neutral' | 'All'; label: string }> = [
        { id: 'All', label: 'All Factions' },
        { id: 'Humans', label: 'Iron Concord' },
        { id: 'Undead', label: 'Pale Dominion' },
        { id: 'Orcs', label: 'Ashen Clans' },
        { id: 'NightElves', label: 'Verdant Wardens' },
        { id: 'Neutral', label: 'Neutral & Bosses' },
    ];

    const factionFilters = h(
        'div',
        { className: 'cdx-filter-group', attrs: { 'aria-label': 'Filter units by faction' } },
        ...factionOptions.map((opt) =>
            h(
                'button',
                {
                    type: 'button',
                    className: `cdx-filter-btn${unitFactionFilter === opt.id ? ' is-active' : ''}`,
                    attrs: { 'data-unit-faction': opt.id },
                    onClick: () => {
                        host.playClick();
                        host.setUnitFactionFilter(opt.id);
                        host.bumpRevealGeneration();
                        host.render();
                    },
                },
                opt.label,
            ),
        ),
    );

    const roleFilters = h(
        'div',
        { className: 'cdx-filter-group', attrs: { 'aria-label': 'Filter units by combat role' } },
        h(
            'button',
            {
                type: 'button',
                className: `cdx-filter-btn${unitRoleFilter === 'All' ? ' is-active' : ''}`,
                attrs: { 'data-unit-role': 'All' },
                onClick: () => {
                    host.playClick();
                    host.setUnitRoleFilter('All');
                    host.bumpRevealGeneration();
                    host.render();
                },
            },
            'All Roles',
        ),
        ...CODEX_UNIT_ROLES.map((role) =>
            h(
                'button',
                {
                    type: 'button',
                    className: `cdx-filter-btn${unitRoleFilter === role ? ' is-active' : ''}`,
                    attrs: { 'data-unit-role': role },
                    onClick: () => {
                        host.playClick();
                        host.setUnitRoleFilter(role);
                        host.bumpRevealGeneration();
                        host.render();
                    },
                },
                role,
            ),
        ),
    );

    const toolbar = h(
        'div',
        { className: 'cdx-toolbar' },
        factionFilters,
        roleFilters,
    );

    const splitEl = h('div', { id: 'codex-units-split', className: 'cdx-split' });
    populateCodexUnitsSplit(host, splitEl, filtered, selectedUnit);

    host.bodyEl.replaceChildren(
        h('div', { className: 'cdx-view-stack' }, toolbar, splitEl),
    );
}

export function populateCodexUnitsSplit(
    host: CodexControllerHost,
    splitEl: HTMLElement,
    filtered: CodexUnitEntry[],
    selectedUnit: CodexUnitEntry | null,
): void {
    if (filtered.length === 0) {
        splitEl.replaceChildren(
            h(
                'div',
                { className: 'cdx-empty' },
                h('p', { className: 'cdx-empty-title' }, 'No matching unit dossiers'),
                h('p', { className: 'cdx-paragraph' }, 'Broaden your faction, role, or search filters to view the full military archive.'),
            ),
        );
        return;
    }

    const railItems = filtered.map((unit) => {
        const isSelected = selectedUnit?.id === unit.id;
        return h(
            'button',
            {
                type: 'button',
                className: `cdx-list-item cdx-unit-item${isSelected ? ' is-selected' : ''}`,
                attrs: { 'data-codex-unit': unit.id },
                onClick: () => {
                    host.playClick();
                    host.codexAudio.playPageTurn('forward');
                    host.setSelectedUnitId(unit.id);
                    host.bumpRevealGeneration();
                    populateCodexUnitsSplit(host, splitEl, filtered, unit);
                    host.safeRefreshIcons();
                    host.codexAudio.playVoicePageCue(unit.name, 'unit', unit.faction);
                },
            },
            h('img', {
                className: 'cdx-list-thumb',
                src: unit.portrait,
                alt: unit.name,
            }),
            h(
                'span',
                { className: 'cdx-item-copy' },
                h('span', { className: 'cdx-item-name' }, unit.name),
                h(
                    'span',
                    { className: 'cdx-item-sub' },
                    `${CODEX_FACTION_LABELS[unit.faction]} · ${unit.role}`,
                ),
            ),
            buildBookmarkBadge(host, 'unit', unit.id),
        );
    });

    const detailNode = selectedUnit ? buildCodexUnitDetail(host, selectedUnit) : null;
    splitEl.replaceChildren(
        h('aside', { className: 'cdx-rail' }, ...railItems),
        h('section', { className: 'cdx-detail' }, detailNode),
    );
}

export function buildCodexUnitDetail(
    host: CodexControllerHost,
    unit: CodexUnitEntry,
): HTMLElement {
    const unitSubTab = host.getUnitSubTab();
    const subTabs: Array<{ id: UnitSubTabId; label: string; icon: string }> = [
        { id: 'stats', label: 'Unit Stats', icon: 'activity' },
        { id: 'tactics', label: 'Tactics & Matchups', icon: 'crosshair' },
        { id: 'lore', label: 'Field Lore', icon: 'scroll-text' },
    ];

    const subTabBar = h(
        'div',
        { className: 'cdx-subtabs', role: 'tablist', attrs: { 'aria-label': 'Unit dossier sections' } },
        ...subTabs.map((st) => {
            const active = unitSubTab === st.id;
            return h(
                'button',
                {
                    type: 'button',
                    role: 'tab',
                    className: `cdx-subtab${active ? ' is-active' : ''}`,
                    attrs: {
                        'data-unit-subtab': st.id,
                        'aria-selected': active ? 'true' : 'false',
                    },
                    onClick: () => host.selectUnitSubTab(st.id),
                },
                lucideIcon(st.icon),
                h('span', null, st.label),
            );
        }),
    );

    let panelNodes: HTMLElement[];

    if (unitSubTab === 'stats') {
        const comparison = computeUnitStatComparison(unit);
        const statsEntries: Array<{ label: string; value: string }> = [
            { label: 'Health', value: `${unit.stats.hp}` },
            { label: 'Damage', value: `${unit.stats.damage}` },
            { label: 'Armor', value: `${unit.stats.armor}` },
            { label: 'Range', value: unit.stats.range <= 60 ? 'Melee' : `${unit.stats.range}` },
            { label: 'Speed', value: `${unit.stats.speed}` },
            { label: 'Cost', value: unit.stats.costGold > 0 ? `${unit.stats.costGold}g` : 'World Boss' },
        ];

        panelNodes = [
            h(
                'section',
                { className: 'cdx-section' },
                h('h4', { className: 'cdx-section-title' }, 'Combat Profile'),
                h(
                    'div',
                    { className: 'cdx-stat-grid' },
                    ...statsEntries.map((st) =>
                        h(
                            'div',
                            { className: 'cdx-stat-cell' },
                            h('span', { className: 'cdx-stat-label' }, st.label),
                            h('span', { className: 'cdx-stat-value' }, st.value),
                        ),
                    ),
                ),
            ),
            h(
                'section',
                {
                    className: 'cdx-section',
                    attrs: { 'data-reveal-gen': String(host.getRevealGeneration()) },
                },
                h('h4', { className: 'cdx-section-title' }, `Comparative Ratings · ${comparison.scaleLabel}`),
                h(
                    'p',
                    { className: 'cdx-meta-line' },
                    `Effective Toughness: ${comparison.effectiveToughness} EHP · Classification: ${unit.tier}`,
                ),
                h(
                    'div',
                    { className: 'cdx-bar-list' },
                    ...comparison.bars.map((bar, idx) =>
                        h(
                            'div',
                            { className: 'cdx-bar-row' },
                            h('span', { className: 'cdx-bar-label' }, bar.label),
                            h(
                                'div',
                                { className: 'cdx-bar-track' },
                                h('div', {
                                    className: 'cdx-bar-fill',
                                    style: `width: ${bar.pct}%; --cdx-delay: ${idx * 75}ms; --cdx-accent: ${unit.accentColor};`,
                                }),
                            ),
                            h('span', { className: 'cdx-bar-val' }, bar.valueText),
                        ),
                    ),
                ),
            ),
            h(
                'section',
                { className: 'cdx-section' },
                h('h4', { className: 'cdx-section-title' }, 'Signature Capabilities'),
                h('p', { className: 'cdx-meta-line' }, unit.abilities.join(' · ')),
            ),
        ];
    } else if (unitSubTab === 'tactics') {
        panelNodes = [
            h(
                'section',
                { className: 'cdx-section' },
                h('h4', { className: 'cdx-section-title' }, 'Tactical Matchups'),
                h(
                    'div',
                    { className: 'cdx-card-grid cdx-grid-2' },
                    h(
                        'div',
                        { className: 'cdx-info-card cdx-reveal-stagger', style: '--cdx-delay: 0ms;' },
                        h('h5', { className: 'cdx-card-title cdx-text-good' }, 'Strong Against'),
                        h('p', { className: 'cdx-paragraph' }, unit.strongAgainst.join(' · ')),
                    ),
                    h(
                        'div',
                        { className: 'cdx-info-card cdx-reveal-stagger', style: '--cdx-delay: 90ms;' },
                        h('h5', { className: 'cdx-card-title cdx-text-warn' }, 'Vulnerable To'),
                        h('p', { className: 'cdx-paragraph' }, unit.weakAgainst.join(' · ')),
                    ),
                ),
            ),
            h(
                'section',
                { className: 'cdx-section' },
                h('h4', { className: 'cdx-section-title' }, 'Field Doctrine'),
                h(
                    'div',
                    { className: 'cdx-info-card cdx-reveal-stagger', style: '--cdx-delay: 140ms;' },
                    h('p', { className: 'cdx-paragraph' }, unit.tacticalNote),
                ),
            ),
            h(
                'section',
                { className: 'cdx-section' },
                h('h4', { className: 'cdx-section-title' }, 'Active & Passive Abilities'),
                h('p', { className: 'cdx-meta-line' }, unit.abilities.join(' · ')),
            ),
        ];
    } else {
        panelNodes = [
            buildAnimatedLoreRevealCard(host, 'Archival Field Record', unit.lore, unit.accentColor),
            h(
                'section',
                { className: 'cdx-section' },
                h('h4', { className: 'cdx-section-title' }, 'Battlefield Role Summary'),
                h('p', { className: 'cdx-paragraph' }, `${unit.summary} ${unit.tacticalNote}`),
            ),
        ];
    }

    return h(
        'div',
        { className: 'cdx-detail-stack' },
        h(
            'div',
            { className: 'cdx-detail-hero' },
            h('img', {
                className: 'cdx-hero-portrait',
                src: unit.portrait,
                alt: unit.name,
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
                            { className: 'cdx-kicker', style: `color: ${unit.accentColor};` },
                            `${CODEX_FACTION_LABELS[unit.faction]} · ${unit.role} · ${unit.tier}`,
                        ),
                        h('h3', { className: 'cdx-detail-title' }, unit.name),
                    ),
                    buildBookmarkToggleButton(host, 'unit', unit.id, unit.name),
                ),
                h('p', { className: 'cdx-lead' }, unit.summary),
            ),
        ),
        subTabBar,
        ...panelNodes,
    );
}
