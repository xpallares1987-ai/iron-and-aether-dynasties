/**
 * Post-Match Battle Report, Interactive SVG Charts with Turning-Point Pins,
 * Match Awards, Side-by-Side MVP Spotlight, and One-Click Replay Highlight Jump.
 *
 * Built exclusively with safe DOM and SVG namespace APIs (zero innerHTML sinks).
 */
import type {
    AnalyticsSample,
    MatchAnalyticsSummary,
    MvpPlayerSummary,
    MvpVeteranRecord,
    TopUnitLeaders,
    UnitPerformanceRecord,
} from '../../core/MatchAnalytics';
import {
    buildBattleReportBundle,
    type HighlightCategory,
    type MatchAward,
    type MatchHighlight,
} from '../../core/BattleHighlights';
import { applyStyleDeclarations } from '../dom';
import type { ReplayData } from '../../replay/ReplayTypes';
import { getVeterancyProfile } from '../../combat/Veterancy';
import { unitTypeNames } from '../UIConstants';
import {
    buildD3CombatHeatmap,
    buildD3DamageChart,
    buildD3ResourceCollectionChart,
} from './PostMatchD3Charts';

export type ScoreboardTab = 'economy' | 'army' | 'damage' | 'heatmap' | 'combat' | 'resources' | 'highlights' | 'summary';

export interface PostMatchScoreboardOptions {
    replay?: ReplayData | null;
    onJumpToReplay?: (timestampMs: number, x?: number, y?: number) => void;
}

const SVG_NS = 'http://www.w3.org/2000/svg';
const COLOR_PLAYER = '#38bdf8';
const COLOR_OPPONENT = '#f87171';
const COLOR_HIGHLIGHT = '#fbbf24';

function formatClock(sec: number): string {
    const s = Math.max(0, Math.floor(sec));
    const mins = Math.floor(s / 60);
    const rem = s % 60;
    return `${mins}:${rem.toString().padStart(2, '0')}`;
}

function formatCompact(n: number): string {
    const abs = Math.abs(n);
    if (abs >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
    if (abs >= 10_000) return `${Math.round(n / 1000)}k`;
    if (abs >= 1_000) return `${(n / 1000).toFixed(1)}k`;
    return `${Math.round(n)}`;
}

function hexColorToCss(color: number): string {
    return `#${color.toString(16).padStart(6, '0')}`;
}

function categoryMeta(cat: HighlightCategory): { label: string; color: string } {
    switch (cat) {
        case 'hero': return { label: 'HERO', color: '#f59e0b' };
        case 'objective': return { label: 'OBJECTIVE', color: '#fbbf24' };
        case 'siege': return { label: 'SIEGE', color: '#fb7185' };
        case 'combat': return { label: 'CLASH', color: '#f87171' };
        case 'economy': return { label: 'ECONOMY', color: '#34d399' };
        default: return { label: 'TURNING POINT', color: '#38bdf8' };
    }
}

function el<K extends keyof HTMLElementTagNameMap>(
    tag: K,
    style?: string,
    text?: string,
): HTMLElementTagNameMap[K] {
    const node = document.createElement(tag);
    if (style) applyStyleDeclarations(node, style);
    if (text !== undefined) node.textContent = text;
    return node;
}

function svgEl<K extends keyof SVGElementTagNameMap>(
    tag: K,
    attrs: Record<string, string | number>,
): SVGElementTagNameMap[K] {
    const node = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) {
        node.setAttribute(k, String(v));
    }
    return node;
}

export function extractSeries(
    samples: readonly AnalyticsSample[],
    metric: 'economy' | 'army' | 'combat',
    localIdx: 0 | 1,
): { times: number[]; player: number[]; opponent: number[]; unitLabel: string } {
    const oppIdx: 0 | 1 = localIdx === 0 ? 1 : 0;
    const times: number[] = [];
    const player: number[] = [];
    const opponent: number[] = [];

    for (const s of samples) {
        times.push(s.timeSec);
        const p = s.factions[localIdx];
        const o = s.factions[oppIdx];
        if (metric === 'economy') {
            player.push(p.economy);
            opponent.push(o.economy);
        } else if (metric === 'army') {
            player.push(p.armySize);
            opponent.push(o.armySize);
        } else {
            player.push(p.kills);
            opponent.push(o.kills);
        }
    }

    const unitLabel = metric === 'economy' ? 'Resources' : (metric === 'army' ? 'Units' : 'Kills');
    return { times, player, opponent, unitLabel };
}

export function pickFeaturedMvp(
    summary: MatchAnalyticsSummary,
    localIdx: 0 | 1,
): { record: MvpVeteranRecord; isPlayer: boolean } | null {
    const playerMvp = summary.mvpByFaction?.[localIdx] ?? null;
    if (playerMvp && playerMvp.kills > 0) {
        return { record: playerMvp, isPlayer: true };
    }
    const overall = summary.overallMvp ?? null;
    if (overall && overall.kills > 0) {
        return { record: overall, isPlayer: overall.faction === localIdx };
    }
    return null;
}

export function resolveMvpPlayer(
    summary: MatchAnalyticsSummary,
    localIdx: 0 | 1,
): MvpPlayerSummary & { isPlayer: boolean } {
    if (summary.mvpPlayer) {
        return {
            ...summary.mvpPlayer,
            isPlayer: summary.mvpPlayer.faction === localIdx,
        };
    }

    const t0 = summary.totals[0];
    const t1 = summary.totals[1];
    const g0 = Math.round(t0.goldGathered + t0.woodGathered + t0.stoneGathered + t0.foodGathered);
    const g1 = Math.round(t1.goldGathered + t1.woodGathered + t1.stoneGathered + t1.foodGathered);
    const d0 = Math.round(summary.totalDamageDealt?.[0] ?? 0);
    const d1 = Math.round(summary.totalDamageDealt?.[1] ?? 0);
    const h0 = Math.round(summary.totalHealingDone?.[0] ?? 0);
    const h1 = Math.round(summary.totalHealingDone?.[1] ?? 0);

    let winner: 0 | 1 = localIdx;
    if (summary.overallScore[1] !== summary.overallScore[0]) {
        winner = summary.overallScore[1] > summary.overallScore[0] ? 1 : 0;
    } else if (t1.kills !== t0.kills) {
        winner = t1.kills > t0.kills ? 1 : 0;
    } else if (d1 !== d0) {
        winner = d1 > d0 ? 1 : 0;
    } else if (g1 !== g0) {
        winner = g1 > g0 ? 1 : 0;
    }

    const wTotals = summary.totals[winner];
    return {
        faction: winner,
        label: winner === 0 ? summary.playerLabel : summary.opponentLabel,
        overallScore: summary.overallScore[winner],
        economyScore: summary.economyScore[winner],
        militaryScore: summary.militaryScore[winner],
        kills: wTotals.kills,
        unitsLost: wTotals.unitsLost,
        damageDealt: winner === 0 ? d0 : d1,
        healingDone: winner === 0 ? h0 : h1,
        resourcesGathered: winner === 0 ? g0 : g1,
        isPlayer: winner === localIdx,
    };
}

export function renderPostMatchScoreboard(
    container: HTMLElement,
    summary: MatchAnalyticsSummary,
    localPlayerIndex: number = 0,
    options?: PostMatchScoreboardOptions,
): void {
    const localIdx: 0 | 1 = localPlayerIndex === 1 ? 1 : 0;
    const oppIdx: 0 | 1 = localIdx === 0 ? 1 : 0;
    const playerName = localIdx === 0 ? summary.playerLabel : summary.opponentLabel;
    const oppName = localIdx === 0 ? summary.opponentLabel : summary.playerLabel;
    const replay = options?.replay ?? null;
    const onJumpToReplay = options?.onJumpToReplay;

    const bundle = buildBattleReportBundle(summary, replay, localIdx);
    let activeTab: ScoreboardTab = 'economy';

    const root = el(
        'div',
        'display:flex;flex-direction:column;gap:12px;margin:14px 0 8px 0;text-align:left;font-variant-numeric:tabular-nums;',
    );

    // 1. Compact 4-KPI summary bar
    const pTotals = summary.totals[localIdx];
    const kdRatio = pTotals.unitsLost > 0
        ? (pTotals.kills / pTotals.unitsLost).toFixed(2)
        : (pTotals.kills > 0 ? `${pTotals.kills}.00` : '0.00');

    const kpiGrid = el(
        'div',
        'display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;',
    );
    const kpis: Array<{ label: string; value: string; accent?: string }> = [
        { label: 'MATCH TIME', value: formatClock(summary.durationSec) },
        { label: 'KILLS / LOSSES', value: `${pTotals.kills} / ${pTotals.unitsLost} (${kdRatio})`, accent: '#38bdf8' },
        { label: 'ECONOMY SCORE', value: summary.economyScore[localIdx].toLocaleString('en-US'), accent: '#fbbf24' },
        { label: 'TOTAL SCORE', value: summary.overallScore[localIdx].toLocaleString('en-US'), accent: '#34d399' },
    ];
    for (const kpi of kpis) {
        const card = el(
            'div',
            'background:rgba(15,23,42,0.88);border:1px solid rgba(148,163,184,0.22);border-radius:6px;padding:8px 10px;',
        );
        card.appendChild(el('div', 'font-size:10px;letter-spacing:0.06em;color:#94a3b8;font-weight:700;', kpi.label));
        card.appendChild(el(
            'div',
            `font-size:15px;font-weight:700;color:${kpi.accent ?? '#f8fafc'};margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;`,
            kpi.value,
        ));
        kpiGrid.appendChild(card);
    }
    root.appendChild(kpiGrid);

    // 1b. MVP Player & Unit Statistics Summary Card (Top Damage Dealer, Healer, Resource Gatherer)
    root.appendChild(buildMvpPlayerAndUnitStatsCard(summary, localIdx, playerName, oppName));

    // 1c. Battlefield Veteran Spotlight (with side-by-side opponent MVP summary when available)
    const featured = pickFeaturedMvp(summary, localIdx);
    const opponentMvp = summary.mvpByFaction?.[oppIdx] ?? null;
    if (featured) {
        root.appendChild(buildMvpVeteranCard(
            featured.record,
            featured.isPlayer,
            featured.isPlayer && opponentMvp && opponentMvp.kills > 0 ? opponentMvp : null,
            summary,
            localIdx,
            oppIdx,
        ));
    }

    // 1d. Match Honors / Quantitative Awards Strip
    if (bundle.awards.length > 0) {
        root.appendChild(buildAwardsStrip(bundle.awards, playerName, oppName));
    }

    // 2. Segmented Tab Control + Legend row
    const controlsRow = el(
        'div',
        'display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;',
    );

    const tabList = el(
        'div',
        'display:inline-flex;flex-wrap:wrap;background:rgba(15,23,42,0.9);border:1px solid rgba(148,163,184,0.25);border-radius:6px;padding:3px;gap:2px;',
    );
    tabList.setAttribute('role', 'tablist');
    tabList.setAttribute('aria-label', 'Post-match analytics view');

    const hlLabel = bundle.highlights.length > 0 ? `Highlights (${bundle.highlights.length})` : 'Highlights';
    const tabs: Array<{ id: ScoreboardTab; label: string }> = [
        { id: 'economy', label: 'Economy' },
        { id: 'army', label: 'Army' },
        { id: 'damage', label: 'Damage' },
        { id: 'heatmap', label: 'Heatmap' },
        { id: 'combat', label: 'Combat' },
        { id: 'resources', label: 'Resources' },
        { id: 'highlights', label: hlLabel },
        { id: 'summary', label: 'Scoreboard' },
    ];
    const tabButtons = new Map<ScoreboardTab, HTMLButtonElement>();

    const bodySlot = el(
        'div',
        'background:rgba(10,16,30,0.92);border:1px solid rgba(148,163,184,0.24);border-radius:8px;padding:12px;',
    );

    const legend = el('div', 'display:flex;align-items:center;gap:14px;font-size:12px;color:#cbd5e1;');
    const makeLegendItem = (label: string, color: string) => {
        const wrap = el('span', 'display:inline-flex;align-items:center;gap:6px;');
        wrap.appendChild(el('span', `display:inline-block;width:12px;height:3px;background:${color};border-radius:1px;`));
        wrap.appendChild(el('span', 'font-weight:600;', label));
        return wrap;
    };
    legend.appendChild(makeLegendItem(playerName, COLOR_PLAYER));
    legend.appendChild(makeLegendItem(oppName, COLOR_OPPONENT));

    const renderBody = () => {
        for (const [id, btn] of tabButtons) {
            const selected = id === activeTab;
            btn.setAttribute('aria-selected', selected ? 'true' : 'false');
            btn.style.background = selected ? 'rgba(56,189,248,0.2)' : 'transparent';
            btn.style.color = selected ? '#f8fafc' : '#94a3b8';
            btn.style.borderColor = selected ? 'rgba(56,189,248,0.45)' : 'transparent';
        }
        legend.style.visibility = (activeTab === 'summary' || activeTab === 'highlights' || activeTab === 'heatmap') ? 'hidden' : 'visible';

        if (activeTab === 'summary') {
            bodySlot.replaceChildren(buildSummaryTable(summary, localIdx, oppIdx, playerName, oppName));
        } else if (activeTab === 'damage') {
            bodySlot.replaceChildren(buildD3DamageChart(
                summary,
                localIdx,
                playerName,
                oppName,
                bundle.chartPins.combat,
                onJumpToReplay,
            ));
        } else if (activeTab === 'heatmap') {
            bodySlot.replaceChildren(buildD3CombatHeatmap(
                summary,
                localIdx,
                oppIdx,
                playerName,
                oppName,
                replay,
                onJumpToReplay,
            ));
        } else if (activeTab === 'resources') {
            bodySlot.replaceChildren(buildD3ResourceCollectionChart(summary, localIdx, oppIdx, playerName, oppName));
        } else if (activeTab === 'highlights') {
            bodySlot.replaceChildren(buildHighlightsTimeline(bundle.highlights, localIdx, onJumpToReplay));
        } else {
            bodySlot.replaceChildren(buildLineChart(
                summary,
                activeTab,
                localIdx,
                playerName,
                oppName,
                bundle.chartPins[activeTab],
                onJumpToReplay,
            ));
        }
    };

    for (const t of tabs) {
        const btn = el(
            'button',
            'padding:5px 10px;font-size:12px;font-weight:600;border-radius:4px;border:1px solid transparent;cursor:pointer;transition:background 140ms ease,color 140ms ease;',
            t.label,
        );
        btn.type = 'button';
        btn.setAttribute('role', 'tab');
        btn.setAttribute('data-tab', t.id);
        btn.addEventListener('click', () => {
            activeTab = t.id;
            renderBody();
        });
        tabButtons.set(t.id, btn);
        tabList.appendChild(btn);
    }

    controlsRow.appendChild(tabList);
    controlsRow.appendChild(legend);
    root.appendChild(controlsRow);
    root.appendChild(bodySlot);

    renderBody();
    container.replaceChildren(root);
}

function buildMvpPlayerAndUnitStatsCard(
    summary: MatchAnalyticsSummary,
    localIdx: 0 | 1,
    playerName: string,
    oppName: string,
): HTMLElement {
    const mvpPlayer = resolveMvpPlayer(summary, localIdx);
    const leaders: TopUnitLeaders = summary.topUnits ?? {
        damageDealer: null,
        healer: null,
        resourceGatherer: null,
    };

    const card = el(
        'section',
        'display:flex;flex-direction:column;gap:12px;padding:14px 16px;border-radius:8px;background:rgba(15,23,42,0.92);border:1px solid rgba(148,163,184,0.24);',
    );
    card.setAttribute('data-section', 'mvp-summary-card');
    card.setAttribute('aria-label', 'MVP player and unit statistics summary');

    // Top row: MVP Player header + concise inline stats
    const header = el(
        'div',
        'display:flex;align-items:flex-end;justify-content:space-between;flex-wrap:wrap;gap:10px;padding-bottom:10px;border-bottom:1px solid rgba(148,163,184,0.16);',
    );

    const playerLead = el('div', 'display:flex;flex-direction:column;gap:3px;min-width:0;');
    const kicker = el('div', 'display:flex;align-items:center;gap:6px;flex-wrap:wrap;font-size:11px;font-weight:600;color:#94a3b8;');
    kicker.appendChild(el('span', 'color:#fbbf24;font-weight:700;', 'Match MVP Player'));
    kicker.appendChild(el('span', 'color:#475569;', '·'));
    kicker.appendChild(el(
        'span',
        `color:${mvpPlayer.isPlayer ? COLOR_PLAYER : COLOR_OPPONENT};`,
        mvpPlayer.isPlayer ? 'Your Command' : 'Opponent Command',
    ));
    kicker.appendChild(el('span', 'color:#475569;', '·'));
    kicker.appendChild(el('span', 'color:#e2e8f0;', `Score ${mvpPlayer.overallScore.toLocaleString('en-US')}`));

    const playerTitle = el(
        'div',
        'font-size:16px;font-weight:700;color:#f8fafc;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;',
        mvpPlayer.label,
    );
    playerTitle.setAttribute('data-mvp-player', mvpPlayer.label);
    playerLead.appendChild(kicker);
    playerLead.appendChild(playerTitle);

    const playerStats = el(
        'div',
        'display:flex;align-items:center;flex-wrap:wrap;gap:8px;font-size:12px;color:#cbd5e1;',
    );
    const statSegments: Array<{ label: string; value: string; color: string }> = [
        { label: 'K/L', value: `${mvpPlayer.kills}/${mvpPlayer.unitsLost}`, color: '#f8fafc' },
        ...(mvpPlayer.damageDealt > 0
            ? [{ label: 'Damage', value: mvpPlayer.damageDealt.toLocaleString('en-US'), color: '#fb923c' }]
            : []),
        ...(mvpPlayer.healingDone > 0
            ? [{ label: 'Healing', value: mvpPlayer.healingDone.toLocaleString('en-US'), color: '#34d399' }]
            : []),
        { label: 'Gathered', value: mvpPlayer.resourcesGathered.toLocaleString('en-US'), color: '#fbbf24' },
    ];
    statSegments.forEach((seg, idx) => {
        if (idx > 0) {
            playerStats.appendChild(el('span', 'color:#475569;', '·'));
        }
        const item = el('span', 'display:inline-flex;align-items:baseline;gap:4px;white-space:nowrap;');
        item.appendChild(el('span', 'color:#94a3b8;font-size:11px;', seg.label));
        item.appendChild(el('span', `color:${seg.color};font-weight:700;`, seg.value));
        playerStats.appendChild(item);
    });

    header.appendChild(playerLead);
    header.appendChild(playerStats);
    card.appendChild(header);

    // Bottom row: 3-column Unit Statistics Leaders (Top Damage Dealer, Top Healer, Top Resource Gatherer)
    const leadersGrid = el(
        'div',
        'display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;',
    );

    const slots: Array<{
        id: 'damage' | 'healer' | 'gatherer';
        title: string;
        record: UnitPerformanceRecord | null;
        metricValue: (r: UnitPerformanceRecord) => string;
        accent: string;
        emptyLabel: string;
    }> = [
        {
            id: 'damage',
            title: 'Top Damage Dealer',
            record: leaders.damageDealer,
            metricValue: (r) => `${r.damageDealt.toLocaleString('en-US')} dmg`,
            accent: '#fb923c',
            emptyLabel: 'No combat damage recorded',
        },
        {
            id: 'healer',
            title: 'Top Healer',
            record: leaders.healer,
            metricValue: (r) => `${r.healingDone.toLocaleString('en-US')} HP`,
            accent: '#34d399',
            emptyLabel: 'No healing recorded',
        },
        {
            id: 'gatherer',
            title: 'Top Resource Gatherer',
            record: leaders.resourceGatherer,
            metricValue: (r) => `${r.resourcesGathered.toLocaleString('en-US')} res`,
            accent: '#fbbf24',
            emptyLabel: 'No harvesting recorded',
        },
    ];

    slots.forEach((slot, idx) => {
        const colStyle = idx > 0
            ? 'display:flex;flex-direction:column;gap:4px;min-width:0;padding-left:12px;border-left:1px solid rgba(148,163,184,0.16);'
            : 'display:flex;flex-direction:column;gap:4px;min-width:0;';
        const col = el('div', colStyle);
        col.setAttribute('data-unit-leader', slot.id);

        col.appendChild(el('div', 'font-size:11px;font-weight:600;color:#94a3b8;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;', slot.title));

        if (slot.record) {
            const rec = slot.record;
            const unitLabel = unitTypeNames[rec.unitType] || `Unit #${rec.unitType}`;
            const ownerIsLocal = rec.faction === localIdx;
            const ownerLabel = ownerIsLocal ? playerName : oppName;
            const ownerColor = ownerIsLocal ? COLOR_PLAYER : COLOR_OPPONENT;

            col.appendChild(el(
                'div',
                `font-size:15px;font-weight:700;color:${slot.accent};white-space:nowrap;overflow:hidden;text-overflow:ellipsis;`,
                slot.metricValue(rec),
            ));

            const unitRow = el(
                'div',
                'font-size:12.5px;font-weight:600;color:#f8fafc;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;',
                unitLabel,
            );
            col.appendChild(unitRow);

            const metaRow = el(
                'div',
                'display:flex;align-items:center;gap:5px;flex-wrap:wrap;font-size:11px;color:#94a3b8;',
            );
            metaRow.appendChild(el('span', `color:${ownerColor};font-weight:600;`, ownerLabel));
            if (slot.id === 'damage' && rec.kills > 0) {
                metaRow.appendChild(el('span', 'color:#475569;', '·'));
                metaRow.appendChild(el('span', 'color:#cbd5e1;', `${rec.kills} ${rec.kills === 1 ? 'kill' : 'kills'}`));
            }
            metaRow.appendChild(el('span', 'color:#475569;', '·'));
            metaRow.appendChild(el(
                'span',
                `color:${rec.survived ? '#34d399' : '#94a3b8'};`,
                rec.survived ? 'Survived' : 'Fallen',
            ));
            col.appendChild(metaRow);
        } else {
            col.appendChild(el('div', 'font-size:15px;font-weight:700;color:#475569;', '—'));
            col.appendChild(el('div', 'font-size:11.5px;color:#64748b;', slot.emptyLabel));
        }

        leadersGrid.appendChild(col);
    });

    card.appendChild(leadersGrid);
    return card;
}

function buildAwardsStrip(
    awards: readonly MatchAward[],
    playerName: string,
    oppName: string,
): HTMLElement {
    const grid = el(
        'div',
        'display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;',
    );
    for (const award of awards) {
        const accent = award.winner === 'player'
            ? COLOR_PLAYER
            : (award.winner === 'opponent' ? COLOR_OPPONENT : '#94a3b8');
        const winnerLabel = award.winner === 'player'
            ? playerName
            : (award.winner === 'opponent' ? oppName : 'Tied');

        const cell = el(
            'div',
            'background:rgba(15,23,42,0.72);border:1px solid rgba(148,163,184,0.18);border-radius:6px;padding:7px 9px;display:flex;flex-direction:column;gap:2px;',
        );
        cell.setAttribute('data-award', award.id);
        cell.appendChild(el('div', 'font-size:9.5px;letter-spacing:0.06em;font-weight:700;color:#94a3b8;text-transform:uppercase;', award.title));
        cell.appendChild(el('div', `font-size:13px;font-weight:800;color:${accent};white-space:nowrap;overflow:hidden;text-overflow:ellipsis;`, award.valueLabel));
        cell.appendChild(el(
            'div',
            'font-size:10.5px;color:#cbd5e1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;',
            `${winnerLabel} · ${award.detail}`,
        ));
        grid.appendChild(cell);
    }
    return grid;
}

function buildMvpVeteranCard(
    mvp: MvpVeteranRecord,
    isPlayer: boolean,
    rivalMvp: MvpVeteranRecord | null,
    summary: MatchAnalyticsSummary,
    localIdx: 0 | 1,
    oppIdx: 0 | 1,
): HTMLElement {
    const profile = getVeterancyProfile(mvp.rank);
    const rankColor = hexColorToCss(profile.color);
    const unitLabel = unitTypeNames[mvp.unitType] || `Combat Unit #${mvp.unitType}`;
    const promotions = summary.veteransPromoted ?? [0, 0];

    const card = el(
        'div',
        `display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;padding:10px 12px;border-radius:8px;background:linear-gradient(135deg,rgba(15,23,42,0.95),rgba(30,41,59,0.78));border:1px solid ${isPlayer ? 'rgba(250,204,21,0.42)' : 'rgba(248,113,113,0.35)'};`,
    );

    const left = el('div', 'display:flex;align-items:center;gap:10px;min-width:0;');
    const emblem = el(
        'div',
        `width:38px;height:38px;border-radius:7px;display:flex;align-items:center;justify-content:center;font-size:14px;font-weight:800;letter-spacing:-1px;flex-shrink:0;background:rgba(15,23,42,0.9);border:1.5px solid ${rankColor};color:${rankColor};`,
        profile.shortTag || '★',
    );
    const meta = el('div', 'display:flex;flex-direction:column;gap:2px;min-width:0;');
    const eyebrowRow = el('div', 'display:flex;align-items:center;gap:6px;flex-wrap:wrap;font-size:10px;letter-spacing:0.08em;font-weight:800;');
    eyebrowRow.appendChild(el(
        'span',
        'color:#fbbf24;text-transform:uppercase;',
        isPlayer ? 'MVP VETERAN · YOUR ARMY' : 'MATCH MVP · ENEMY FORCES',
    ));
    eyebrowRow.appendChild(el('span', 'color:#64748b;', '·'));
    eyebrowRow.appendChild(el(
        'span',
        `color:${mvp.survived ? '#34d399' : '#94a3b8'};`,
        mvp.survived ? 'SURVIVED' : 'FALLEN IN BATTLE',
    ));
    const headline = el(
        'div',
        'font-size:14px;font-weight:700;color:#f8fafc;display:flex;align-items:center;gap:8px;flex-wrap:wrap;',
    );
    headline.appendChild(el('span', '', unitLabel));
    headline.appendChild(el('span', `font-size:12px;font-weight:700;color:${rankColor};`, `${profile.title}${profile.shortTag ? ` ${profile.shortTag}` : ''}`));
    meta.appendChild(eyebrowRow);
    meta.appendChild(headline);
    left.appendChild(emblem);
    left.appendChild(meta);

    const right = el('div', 'display:flex;align-items:center;gap:14px;flex-wrap:wrap;');
    const killBox = el('div', 'text-align:right;');
    killBox.appendChild(el('div', 'font-size:10px;letter-spacing:0.06em;color:#94a3b8;font-weight:700;', 'CONFIRMED KILLS'));
    killBox.appendChild(el('div', `font-size:16px;font-weight:800;color:${isPlayer ? COLOR_PLAYER : COLOR_OPPONENT};`, `${mvp.kills}`));
    right.appendChild(killBox);

    if (rivalMvp) {
        const rivalUnit = unitTypeNames[rivalMvp.unitType] || `Unit #${rivalMvp.unitType}`;
        const rivalBox = el('div', 'text-align:right;padding-left:12px;border-left:1px solid rgba(148,163,184,0.2);');
        rivalBox.appendChild(el('div', 'font-size:10px;letter-spacing:0.06em;color:#94a3b8;font-weight:700;', 'ENEMY MVP'));
        rivalBox.appendChild(el(
            'div',
            `font-size:12.5px;font-weight:700;color:${COLOR_OPPONENT};`,
            `${rivalUnit} · ${rivalMvp.kills} kills`,
        ));
        right.appendChild(rivalBox);
    }

    if (promotions[0] > 0 || promotions[1] > 0) {
        const promoBox = el('div', 'text-align:right;padding-left:12px;border-left:1px solid rgba(148,163,184,0.2);');
        promoBox.appendChild(el('div', 'font-size:10px;letter-spacing:0.06em;color:#94a3b8;font-weight:700;', 'PROMOTIONS'));
        promoBox.appendChild(el(
            'div',
            'font-size:13px;font-weight:700;color:#e2e8f0;',
            `${promotions[localIdx]} vs ${promotions[oppIdx]}`,
        ));
        right.appendChild(promoBox);
    }

    card.appendChild(left);
    card.appendChild(right);
    return card;
}

function buildHighlightsTimeline(
    highlights: readonly MatchHighlight[],
    localIdx: 0 | 1,
    onJumpToReplay?: (timestampMs: number, x?: number, y?: number) => void,
): HTMLElement {
    const wrap = el('div', 'display:flex;flex-direction:column;gap:8px;');

    if (highlights.length === 0) {
        wrap.appendChild(el(
            'div',
            'padding:32px 12px;text-align:center;color:#94a3b8;font-size:13px;',
            'No decisive highlight moments were recorded for this match.',
        ));
        return wrap;
    }

    const header = el(
        'div',
        'display:flex;align-items:center;justify-content:space-between;gap:8px;padding-bottom:6px;border-bottom:1px solid rgba(148,163,184,0.16);font-size:11.5px;color:#94a3b8;',
    );
    header.appendChild(el('span', 'font-weight:700;color:#e2e8f0;', 'Key Battle Turning Points'));
    header.appendChild(el(
        'span',
        '',
        onJumpToReplay ? 'Select any moment to jump straight into Replay playback' : 'Chronological match log',
    ));
    wrap.appendChild(header);

    const list = el('div', 'display:flex;flex-direction:column;gap:6px;max-height:220px;overflow-y:auto;padding-right:2px;');

    for (const h of highlights) {
        const meta = categoryMeta(h.category);
        const sideColor = h.faction === localIdx
            ? COLOR_PLAYER
            : (h.faction === -1 ? COLOR_HIGHLIGHT : COLOR_OPPONENT);

        const row = el(
            'div',
            'display:flex;align-items:center;justify-content:space-between;gap:10px;padding:7px 9px;border-radius:6px;background:rgba(15,23,42,0.78);border:1px solid rgba(148,163,184,0.16);',
        );
        row.setAttribute('data-highlight-id', h.id);

        const left = el('div', 'display:flex;align-items:center;gap:10px;min-width:0;flex:1;');
        left.appendChild(el(
            'span',
            'font-size:12px;font-weight:700;color:#fbbf24;min-width:38px;flex-shrink:0;',
            formatClock(h.timeSec),
        ));
        left.appendChild(el(
            'span',
            `width:3px;height:26px;border-radius:2px;background:${sideColor};flex-shrink:0;`,
        ));

        const info = el('div', 'display:flex;flex-direction:column;gap:1px;min-width:0;');
        const topLine = el('div', 'display:flex;align-items:center;gap:6px;flex-wrap:wrap;');
        topLine.appendChild(el(
            'span',
            `font-size:9.5px;font-weight:800;letter-spacing:0.06em;color:${meta.color};`,
            meta.label,
        ));
        topLine.appendChild(el('span', 'font-size:12.5px;font-weight:700;color:#f8fafc;', h.title));
        info.appendChild(topLine);
        info.appendChild(el('div', 'font-size:11px;color:#94a3b8;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;', h.detail));
        left.appendChild(info);
        row.appendChild(left);

        if (onJumpToReplay && h.hasReplayAnchor) {
            const jumpBtn = el(
                'button',
                'padding:5px 10px;font-size:11px;font-weight:700;border-radius:4px;border:1px solid rgba(56,189,248,0.45);background:rgba(56,189,248,0.16);color:#e0f2fe;cursor:pointer;white-space:nowrap;flex-shrink:0;',
                'Watch',
            );
            jumpBtn.type = 'button';
            jumpBtn.setAttribute('data-jump-ms', String(h.timestampMs));
            jumpBtn.title = `Jump replay to ${formatClock(h.timeSec)}`;
            jumpBtn.addEventListener('click', () => {
                onJumpToReplay(h.timestampMs, h.x, h.y);
            });
            row.appendChild(jumpBtn);
        }

        list.appendChild(row);
    }

    wrap.appendChild(list);
    return wrap;
}

function buildLineChart(
    summary: MatchAnalyticsSummary,
    metric: 'economy' | 'army' | 'combat',
    localIdx: 0 | 1,
    playerName: string,
    oppName: string,
    pins: readonly MatchHighlight[],
    onJumpToReplay?: (timestampMs: number, x?: number, y?: number) => void,
): HTMLElement {
    const wrap = el('div', 'display:flex;flex-direction:column;gap:8px;');
    const { times, player, opponent, unitLabel } = extractSeries(summary.samples, metric, localIdx);

    if (times.length === 0) {
        wrap.appendChild(el('div', 'padding:36px 12px;text-align:center;color:#94a3b8;font-size:13px;', 'No timeline samples recorded for this match.'));
        return wrap;
    }

    // Ensure at least two X points so single-sample quick ends render a horizontal bar cleanly
    const xTimes = times.length === 1 ? [0, Math.max(10, times[0])] : times;
    const pVals = player.length === 1 ? [player[0], player[0]] : player;
    const oVals = opponent.length === 1 ? [opponent[0], opponent[0]] : opponent;

    const width = 660;
    const height = 212;
    const padL = 46;
    const padR = 14;
    const padT = 16;
    const padB = 28;
    const plotW = width - padL - padR;
    const plotH = height - padT - padB;

    const maxTime = Math.max(1, xTimes[xTimes.length - 1]);
    let maxVal = 1;
    let peakPlayerIdx = 0;
    for (let i = 0; i < pVals.length; i++) {
        if (pVals[i] > maxVal) maxVal = pVals[i];
        if (oVals[i] > maxVal) maxVal = oVals[i];
        if (pVals[i] >= pVals[peakPlayerIdx]) peakPlayerIdx = i;
    }
    const niceMax = Math.max(5, Math.ceil(maxVal * 1.12));

    const xOf = (t: number) => padL + (Math.max(0, Math.min(maxTime, t)) / maxTime) * plotW;
    const yOf = (v: number) => padT + plotH - (v / niceMax) * plotH;

    const svg = svgEl('svg', {
        viewBox: `0 0 ${width} ${height}`,
        width: '100%',
        height: '212',
        role: 'img',
        'aria-label': `${unitLabel} timeline chart comparing ${playerName} and ${oppName}`,
    });
    svg.style.display = 'block';

    // Horizontal gridlines & Y labels
    const ySteps = 4;
    for (let step = 0; step <= ySteps; step++) {
        const val = (niceMax * step) / ySteps;
        const y = yOf(val);
        svg.appendChild(svgEl('line', {
            x1: padL,
            y1: y,
            x2: width - padR,
            y2: y,
            stroke: 'rgba(148,163,184,0.16)',
            'stroke-width': 1,
        }));
        const label = svgEl('text', {
            x: padL - 7,
            y: y + 4,
            fill: '#94a3b8',
            'font-size': 10,
            'text-anchor': 'end',
            'font-family': 'system-ui, sans-serif',
        });
        label.textContent = formatCompact(val);
        svg.appendChild(label);
    }

    // X-axis ticks (5 evenly spaced clock timestamps)
    const xTicks = 4;
    for (let step = 0; step <= xTicks; step++) {
        const t = (maxTime * step) / xTicks;
        const x = xOf(t);
        const label = svgEl('text', {
            x,
            y: height - 8,
            fill: '#94a3b8',
            'font-size': 10,
            'text-anchor': step === 0 ? 'start' : (step === xTicks ? 'end' : 'middle'),
            'font-family': 'system-ui, sans-serif',
        });
        label.textContent = formatClock(t);
        svg.appendChild(label);
    }

    // Build path strings
    const buildPath = (vals: number[]) =>
        vals.map((v, idx) => `${idx === 0 ? 'M' : 'L'}${xOf(xTimes[idx]).toFixed(1)},${yOf(v).toFixed(1)}`).join(' ');
    const buildArea = (vals: number[]) =>
        `${buildPath(vals)} L${xOf(xTimes[xTimes.length - 1]).toFixed(1)},${(padT + plotH).toFixed(1)} L${xOf(xTimes[0]).toFixed(1)},${(padT + plotH).toFixed(1)} Z`;

    svg.appendChild(svgEl('path', { d: buildArea(oVals), fill: COLOR_OPPONENT, 'fill-opacity': 0.1 }));
    svg.appendChild(svgEl('path', { d: buildArea(pVals), fill: COLOR_PLAYER, 'fill-opacity': 0.14 }));
    svg.appendChild(svgEl('path', { d: buildPath(oVals), fill: 'none', stroke: COLOR_OPPONENT, 'stroke-width': 2.2, 'stroke-linejoin': 'round' }));
    svg.appendChild(svgEl('path', { d: buildPath(pVals), fill: 'none', stroke: COLOR_PLAYER, 'stroke-width': 2.5, 'stroke-linejoin': 'round' }));

    // Subtle peak indicator ring on player curve
    if (pVals[peakPlayerIdx] > 0) {
        svg.appendChild(svgEl('circle', {
            cx: xOf(xTimes[peakPlayerIdx]).toFixed(1),
            cy: yOf(pVals[peakPlayerIdx]).toFixed(1),
            r: 3.5,
            fill: '#0f172a',
            stroke: COLOR_PLAYER,
            'stroke-width': 2,
        }));
    }

    // Readout bar below chart (updates on hover or turning-point pin focus)
    const readout = el(
        'div',
        'display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;font-size:12px;color:#cbd5e1;padding-top:6px;border-top:1px solid rgba(148,163,184,0.15);',
    );
    const timeText = el('span', 'color:#94a3b8;font-weight:600;');
    const valuesText = el('span', 'display:flex;align-items:center;gap:12px;flex-wrap:wrap;');
    const pRead = el('span', `color:${COLOR_PLAYER};font-weight:700;`);
    const oRead = el('span', `color:${COLOR_OPPONENT};font-weight:700;`);
    const deltaRead = el('span', 'font-size:11px;font-weight:700;');
    valuesText.appendChild(pRead);
    valuesText.appendChild(oRead);
    valuesText.appendChild(deltaRead);
    readout.appendChild(timeText);
    readout.appendChild(valuesText);

    // Interactive hover cursor elements
    const hoverLine = svgEl('line', {
        x1: padL, y1: padT, x2: padL, y2: padT + plotH,
        stroke: 'rgba(226,232,240,0.45)', 'stroke-width': 1, 'stroke-dasharray': '3,3',
        visibility: 'hidden',
    });
    const dotP = svgEl('circle', { r: 4.5, fill: COLOR_PLAYER, stroke: '#0f172a', 'stroke-width': 1.5, visibility: 'hidden' });
    const dotO = svgEl('circle', { r: 4.5, fill: COLOR_OPPONENT, stroke: '#0f172a', 'stroke-width': 1.5, visibility: 'hidden' });
    svg.appendChild(hoverLine);
    svg.appendChild(dotO);
    svg.appendChild(dotP);

    // Turning-point diamond pins pinned directly to the chart timeline
    let activePin: MatchHighlight | null = null;
    for (const pin of pins) {
        const px = xOf(pin.timeSec);
        const py = padT + 6;
        const pinColor = categoryMeta(pin.category).color;
        svg.appendChild(svgEl('line', {
            x1: px.toFixed(1),
            y1: padT + 11,
            x2: px.toFixed(1),
            y2: padT + plotH,
            stroke: pinColor,
            'stroke-opacity': 0.28,
            'stroke-width': 1,
            'stroke-dasharray': '2,3',
        }));
        const diamond = svgEl('polygon', {
            points: `${px.toFixed(1)},${(py - 5).toFixed(1)} ${(px + 5).toFixed(1)},${py.toFixed(1)} ${px.toFixed(1)},${(py + 5).toFixed(1)} ${(px - 5).toFixed(1)},${py.toFixed(1)}`,
            fill: pinColor,
            stroke: '#0f172a',
            'stroke-width': 1.4,
            'data-pin-id': pin.id,
            style: onJumpToReplay && pin.hasReplayAnchor ? 'cursor:pointer;' : 'cursor:default;',
        });
        const titleNode = svgEl('title', {});
        titleNode.textContent = `${formatClock(pin.timeSec)} · ${pin.title} — ${pin.detail}`;
        diamond.appendChild(titleNode);
        diamond.addEventListener('pointerenter', () => {
            activePin = pin;
            timeText.textContent = `${formatClock(pin.timeSec)} · ${pin.title}`;
        });
        diamond.addEventListener('pointerleave', () => {
            activePin = null;
        });
        if (onJumpToReplay && pin.hasReplayAnchor) {
            diamond.addEventListener('click', (ev) => {
                ev.stopPropagation();
                onJumpToReplay(pin.timestampMs, pin.x, pin.y);
            });
        }
        svg.appendChild(diamond);
    }

    const setReadoutIndex = (idx: number, showCursor: boolean) => {
        const clamped = Math.max(0, Math.min(xTimes.length - 1, idx));
        const t = xTimes[clamped];
        const pv = pVals[clamped];
        const ov = oVals[clamped];
        const diff = pv - ov;
        if (!activePin) {
            timeText.textContent = `Time ${formatClock(t)} · ${unitLabel}`;
        }
        pRead.textContent = `${playerName}: ${pv.toLocaleString('en-US')}`;
        oRead.textContent = `${oppName}: ${ov.toLocaleString('en-US')}`;
        deltaRead.textContent = diff === 0 ? 'Even' : `${diff > 0 ? '+' : ''}${diff.toLocaleString('en-US')}`;
        deltaRead.style.color = diff >= 0 ? '#7dd3fc' : '#fca5a5';
        if (showCursor) {
            const cx = xOf(t);
            hoverLine.setAttribute('x1', cx.toFixed(1));
            hoverLine.setAttribute('x2', cx.toFixed(1));
            hoverLine.setAttribute('visibility', 'visible');
            dotP.setAttribute('cx', cx.toFixed(1));
            dotP.setAttribute('cy', yOf(pv).toFixed(1));
            dotP.setAttribute('visibility', 'visible');
            dotO.setAttribute('cx', cx.toFixed(1));
            dotO.setAttribute('cy', yOf(ov).toFixed(1));
            dotO.setAttribute('visibility', 'visible');
        } else {
            hoverLine.setAttribute('visibility', 'hidden');
            dotP.setAttribute('visibility', 'hidden');
            dotO.setAttribute('visibility', 'hidden');
        }
    };
    setReadoutIndex(xTimes.length - 1, false);

    svg.addEventListener('pointermove', (ev) => {
        const rect = svg.getBoundingClientRect();
        if (rect.width <= 0) return;
        const relX = ((ev.clientX - rect.left) / rect.width) * width;
        const frac = Math.max(0, Math.min(1, (relX - padL) / plotW));
        const targetT = frac * maxTime;
        let bestIdx = 0;
        let bestDist = Infinity;
        for (let i = 0; i < xTimes.length; i++) {
            const d = Math.abs(xTimes[i] - targetT);
            if (d < bestDist) { bestDist = d; bestIdx = i; }
        }
        setReadoutIndex(bestIdx, true);
    });
    svg.addEventListener('pointerleave', () => {
        activePin = null;
        setReadoutIndex(xTimes.length - 1, false);
    });

    wrap.appendChild(svg);
    wrap.appendChild(readout);

    // Compact clickable turning-point legend strip underneath chart when pins exist
    if (pins.length > 0) {
        const pinStrip = el(
            'div',
            'display:flex;align-items:center;flex-wrap:wrap;gap:10px;padding-top:4px;font-size:11px;color:#cbd5e1;',
        );
        for (const pin of pins) {
            const pinColor = categoryMeta(pin.category).color;
            if (onJumpToReplay && pin.hasReplayAnchor) {
                const btn = el(
                    'button',
                    'display:inline-flex;align-items:center;gap:5px;padding:2px 6px;border:none;border-radius:4px;background:rgba(30,41,59,0.65);color:#e2e8f0;font-size:11px;cursor:pointer;',
                );
                btn.type = 'button';
                btn.setAttribute('data-chart-jump-ms', String(pin.timestampMs));
                btn.title = `Jump replay to ${formatClock(pin.timeSec)} (${pin.detail})`;
                btn.appendChild(el('span', `width:6px;height:6px;transform:rotate(45deg);background:${pinColor};display:inline-block;`));
                btn.appendChild(el('span', 'color:#fbbf24;font-weight:700;', formatClock(pin.timeSec)));
                btn.appendChild(el('span', 'color:#e2e8f0;', pin.title));
                btn.addEventListener('click', () => onJumpToReplay(pin.timestampMs, pin.x, pin.y));
                pinStrip.appendChild(btn);
            } else {
                const item = el('span', 'display:inline-flex;align-items:center;gap:5px;');
                item.appendChild(el('span', `width:6px;height:6px;transform:rotate(45deg);background:${pinColor};display:inline-block;`));
                item.appendChild(el('span', 'color:#fbbf24;font-weight:700;', formatClock(pin.timeSec)));
                item.appendChild(el('span', 'color:#cbd5e1;', pin.title));
                pinStrip.appendChild(item);
            }
        }
        wrap.appendChild(pinStrip);
    }

    return wrap;
}

function buildSummaryTable(
    summary: MatchAnalyticsSummary,
    localIdx: 0 | 1,
    oppIdx: 0 | 1,
    playerName: string,
    oppName: string,
): HTMLElement {
    const p = summary.totals[localIdx];
    const o = summary.totals[oppIdx];
    const mins = Math.max(summary.durationSec / 60, 1 / 60);
    const pGathered = Math.round(p.goldGathered + p.woodGathered + p.stoneGathered + p.foodGathered);
    const oGathered = Math.round(o.goldGathered + o.woodGathered + o.stoneGathered + o.foodGathered);
    const promos = summary.veteransPromoted ?? [0, 0];
    const objs = summary.objectivesCaptured ?? [0, 0];
    const dmgTotals = summary.totalDamageDealt ?? [0, 0];
    const healTotals = summary.totalHealingDone ?? [0, 0];

    const table = el('table', 'width:100%;border-collapse:collapse;font-size:12.5px;');
    const thead = document.createElement('thead');
    const hRow = document.createElement('tr');
    const headers: Array<{ text: string; align: string; color: string }> = [
        { text: 'METRIC', align: 'left', color: '#94a3b8' },
        { text: playerName.toUpperCase(), align: 'right', color: COLOR_PLAYER },
        { text: oppName.toUpperCase(), align: 'right', color: COLOR_OPPONENT },
    ];
    for (const h of headers) {
        const th = el(
            'th',
            `padding:6px 8px;border-bottom:1px solid rgba(148,163,184,0.28);text-align:${h.align};color:${h.color};font-size:11px;letter-spacing:0.05em;font-weight:700;`,
            h.text,
        );
        hRow.appendChild(th);
    }
    thead.appendChild(hRow);
    table.appendChild(thead);

    const rows: Array<{ label: string; pVal: number; oVal: number; lowerIsBetter?: boolean }> = [
        { label: 'Overall Score', pVal: summary.overallScore[localIdx], oVal: summary.overallScore[oppIdx] },
        { label: 'Economy Score', pVal: summary.economyScore[localIdx], oVal: summary.economyScore[oppIdx] },
        { label: 'Military Score', pVal: summary.militaryScore[localIdx], oVal: summary.militaryScore[oppIdx] },
        { label: 'Resources Gathered', pVal: pGathered, oVal: oGathered },
        ...(dmgTotals[0] > 0 || dmgTotals[1] > 0
            ? [{ label: 'Total Damage Dealt', pVal: dmgTotals[localIdx], oVal: dmgTotals[oppIdx] }]
            : []),
        ...(healTotals[0] > 0 || healTotals[1] > 0
            ? [{ label: 'Total Healing Done', pVal: healTotals[localIdx], oVal: healTotals[oppIdx] }]
            : []),
        { label: 'Units Trained', pVal: p.unitsTrained, oVal: o.unitsTrained },
        { label: 'Peak Army Size', pVal: p.peakArmy, oVal: o.peakArmy },
        { label: 'Enemy Kills', pVal: p.kills, oVal: o.kills },
        { label: 'Veteran Promotions', pVal: promos[localIdx], oVal: promos[oppIdx] },
        ...(objs[0] > 0 || objs[1] > 0
            ? [{ label: 'Objectives Captured', pVal: objs[localIdx], oVal: objs[oppIdx] }]
            : []),
        { label: 'Units Lost', pVal: p.unitsLost, oVal: o.unitsLost, lowerIsBetter: true },
        { label: 'Buildings Lost', pVal: p.buildingsLost, oVal: o.buildingsLost, lowerIsBetter: true },
        { label: 'Commands / Min (APM)', pVal: Math.round(p.commandsIssued / mins), oVal: Math.round(o.commandsIssued / mins) },
    ];

    const tbody = document.createElement('tbody');
    for (const row of rows) {
        const tr = document.createElement('tr');
        const pLeads = row.lowerIsBetter ? row.pVal < row.oVal : row.pVal > row.oVal;
        const oLeads = row.lowerIsBetter ? row.oVal < row.pVal : row.oVal > row.pVal;

        tr.appendChild(el('td', 'padding:6px 8px;border-bottom:1px solid rgba(148,163,184,0.12);color:#e2e8f0;', row.label));
        tr.appendChild(el(
            'td',
            `padding:6px 8px;border-bottom:1px solid rgba(148,163,184,0.12);text-align:right;font-weight:${pLeads ? '700' : '500'};color:${pLeads ? '#f8fafc' : '#cbd5e1'};`,
            row.pVal.toLocaleString('en-US'),
        ));
        tr.appendChild(el(
            'td',
            `padding:6px 8px;border-bottom:1px solid rgba(148,163,184,0.12);text-align:right;font-weight:${oLeads ? '700' : '500'};color:${oLeads ? '#f8fafc' : '#cbd5e1'};`,
            row.oVal.toLocaleString('en-US'),
        ));
        tbody.appendChild(tr);
    }
    table.appendChild(tbody);
    return table;
}
