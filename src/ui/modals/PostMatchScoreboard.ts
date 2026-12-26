/**
 * Post-Match Scoreboard & Interactive SVG Charts.
 *
 * Built exclusively with safe DOM and SVG namespace APIs (zero innerHTML sinks).
 * Features tabular numerals, high-contrast Player vs Opponent curves, hover
 * inspection across timestamps, and a comparative summary breakdown table.
 */
import type { AnalyticsSample, MatchAnalyticsSummary } from '../../core/MatchAnalytics';

export type ScoreboardTab = 'economy' | 'army' | 'combat' | 'summary';

const SVG_NS = 'http://www.w3.org/2000/svg';
const COLOR_PLAYER = '#38bdf8';
const COLOR_OPPONENT = '#f87171';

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

function el<K extends keyof HTMLElementTagNameMap>(
    tag: K,
    style?: string,
    text?: string,
): HTMLElementTagNameMap[K] {
    const node = document.createElement(tag);
    if (style) node.style.cssText = style;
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
    metric: Exclude<ScoreboardTab, 'summary'>,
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

export function renderPostMatchScoreboard(
    container: HTMLElement,
    summary: MatchAnalyticsSummary,
    localPlayerIndex: number = 0,
): void {
    const localIdx: 0 | 1 = localPlayerIndex === 1 ? 1 : 0;
    const oppIdx: 0 | 1 = localIdx === 0 ? 1 : 0;
    const playerName = localIdx === 0 ? summary.playerLabel : summary.opponentLabel;
    const oppName = localIdx === 0 ? summary.opponentLabel : summary.playerLabel;

    let activeTab: ScoreboardTab = 'economy';

    const root = el(
        'div',
        'display:flex;flex-direction:column;gap:12px;margin:14px 0 8px 0;text-align:left;font-variant-numeric:tabular-nums;',
    );

    // 1. Compact 4-KPI summary bar (tabular numerals, crisp hairline borders)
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
        { label: 'ECONOMY SCORE', value: summary.economyScore[localIdx].toLocaleString(), accent: '#fbbf24' },
        { label: 'TOTAL SCORE', value: summary.overallScore[localIdx].toLocaleString(), accent: '#34d399' },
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

    // 2. Segmented Tab Control + Legend row
    const controlsRow = el(
        'div',
        'display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;',
    );

    const tabList = el(
        'div',
        'display:inline-flex;background:rgba(15,23,42,0.9);border:1px solid rgba(148,163,184,0.25);border-radius:6px;padding:3px;gap:2px;',
    );
    tabList.setAttribute('role', 'tablist');
    tabList.setAttribute('aria-label', 'Post-match analytics view');

    const tabs: Array<{ id: ScoreboardTab; label: string }> = [
        { id: 'economy', label: 'Economy' },
        { id: 'army', label: 'Army' },
        { id: 'combat', label: 'Combat' },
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
        legend.style.visibility = activeTab === 'summary' ? 'hidden' : 'visible';

        if (activeTab === 'summary') {
            bodySlot.replaceChildren(buildSummaryTable(summary, localIdx, oppIdx, playerName, oppName));
        } else {
            bodySlot.replaceChildren(buildLineChart(summary, activeTab, localIdx, playerName, oppName));
        }
    };

    for (const t of tabs) {
        const btn = el(
            'button',
            'padding:5px 11px;font-size:12px;font-weight:600;border-radius:4px;border:1px solid transparent;cursor:pointer;transition:background 140ms ease,color 140ms ease;',
            t.label,
        );
        btn.type = 'button';
        btn.setAttribute('role', 'tab');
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

function buildLineChart(
    summary: MatchAnalyticsSummary,
    metric: Exclude<ScoreboardTab, 'summary'>,
    localIdx: 0 | 1,
    playerName: string,
    oppName: string,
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
    const height = 210;
    const padL = 46;
    const padR = 14;
    const padT = 14;
    const padB = 28;
    const plotW = width - padL - padR;
    const plotH = height - padT - padB;

    const maxTime = Math.max(1, xTimes[xTimes.length - 1]);
    let maxVal = 1;
    for (let i = 0; i < pVals.length; i++) {
        if (pVals[i] > maxVal) maxVal = pVals[i];
        if (oVals[i] > maxVal) maxVal = oVals[i];
    }
    // Round Y ceiling nicely
    const niceMax = Math.max(5, Math.ceil(maxVal * 1.12));

    const xOf = (t: number) => padL + (t / maxTime) * plotW;
    const yOf = (v: number) => padT + plotH - (v / niceMax) * plotH;

    const svg = svgEl('svg', {
        viewBox: `0 0 ${width} ${height}`,
        width: '100%',
        height: '210',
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

    // Interactive hover cursor elements
    const hoverLine = svgEl('line', {
        x1: padL, y1: padT, x2: padL, y2: padT + plotH,
        stroke: 'rgba(226,232,240,0.45)', 'stroke-width': 1, 'stroke-dasharray': '3,3',
        visibility: 'hidden',
    });
    const dotP = svgEl('circle', { r: 4, fill: COLOR_PLAYER, stroke: '#0f172a', 'stroke-width': 1.5, visibility: 'hidden' });
    const dotO = svgEl('circle', { r: 4, fill: COLOR_OPPONENT, stroke: '#0f172a', 'stroke-width': 1.5, visibility: 'hidden' });
    svg.appendChild(hoverLine);
    svg.appendChild(dotO);
    svg.appendChild(dotP);

    // Readout bar below chart (updates on hover, defaults to final timestamp)
    const readout = el(
        'div',
        'display:flex;align-items:center;justify-content:space-between;font-size:12px;color:#cbd5e1;padding-top:4px;border-top:1px solid rgba(148,163,184,0.15);',
    );
    const timeText = el('span', 'color:#94a3b8;font-weight:600;');
    const valuesText = el('span', 'display:flex;gap:14px;');
    const pRead = el('span', `color:${COLOR_PLAYER};font-weight:700;`);
    const oRead = el('span', `color:${COLOR_OPPONENT};font-weight:700;`);
    valuesText.appendChild(pRead);
    valuesText.appendChild(oRead);
    readout.appendChild(timeText);
    readout.appendChild(valuesText);

    const setReadoutIndex = (idx: number, showCursor: boolean) => {
        const clamped = Math.max(0, Math.min(xTimes.length - 1, idx));
        const t = xTimes[clamped];
        const pv = pVals[clamped];
        const ov = oVals[clamped];
        timeText.textContent = `Time ${formatClock(t)} · ${unitLabel}`;
        pRead.textContent = `${playerName}: ${pv.toLocaleString()}`;
        oRead.textContent = `${oppName}: ${ov.toLocaleString()}`;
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
        setReadoutIndex(xTimes.length - 1, false);
    });

    wrap.appendChild(svg);
    wrap.appendChild(readout);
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
        { label: 'Units Trained', pVal: p.unitsTrained, oVal: o.unitsTrained },
        { label: 'Peak Army Size', pVal: p.peakArmy, oVal: o.peakArmy },
        { label: 'Enemy Kills', pVal: p.kills, oVal: o.kills },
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
            row.pVal.toLocaleString(),
        ));
        tr.appendChild(el(
            'td',
            `padding:6px 8px;border-bottom:1px solid rgba(148,163,184,0.12);text-align:right;font-weight:${oLeads ? '700' : '500'};color:${oLeads ? '#f8fafc' : '#cbd5e1'};`,
            row.oVal.toLocaleString(),
        ));
        tbody.appendChild(tr);
    }
    table.appendChild(tbody);
    return table;
}
