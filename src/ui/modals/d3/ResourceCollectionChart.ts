/**
 * D3.js Interactive Resource Collection Charts.
 * View 1 (Breakdown): D3 scaleBand grouped comparison bar chart for Gold, Wood, Stone, Food.
 * View 2 (Timeline):  D3 stack + monotone area stream chart with faction switch,
 *                     clickable resource series filters, and bisector hover scrubber.
 */
import {
    area,
    bisector,
    curveMonotoneX,
    max,
    scaleBand,
    scaleLinear,
    stack,
    type SeriesPoint,
} from 'd3';
import type { MatchAnalyticsSummary } from '../../../core/MatchAnalytics';
import {
    COLOR_OPPONENT,
    COLOR_PLAYER,
    RESOURCE_META,
    type ResourceKey,
    el,
    formatClock,
    formatCompact,
    svgEl,
} from './chartUtils';

export type ResourceChartMode = 'breakdown' | 'timeline';

export interface ResourceTimelinePoint {
    timeSec: number;
    gold: number;
    wood: number;
    stone: number;
    food: number;
    total: number;
}

/**
 * Extracts per-resource cumulative collection timeline for a faction (0 or 1).
 */
export function extractResourceTimeline(
    summary: MatchAnalyticsSummary,
    factionIdx: 0 | 1,
): ResourceTimelinePoint[] {
    const totals = summary.totals[factionIdx];
    const finalGold = Math.max(0, Math.round(totals.goldGathered));
    const finalWood = Math.max(0, Math.round(totals.woodGathered));
    const finalStone = Math.max(0, Math.round(totals.stoneGathered));
    const finalFood = Math.max(0, Math.round(totals.foodGathered));
    const finalSum = finalGold + finalWood + finalStone + finalFood;

    const samples = summary.samples;
    const hasPerResourceSamples = samples.some((s) => {
        const f = s.factions[factionIdx];
        return (
            (f.goldGathered ?? 0) > 0 ||
            (f.woodGathered ?? 0) > 0 ||
            (f.stoneGathered ?? 0) > 0 ||
            (f.foodGathered ?? 0) > 0
        );
    });

    if (samples.length === 0) {
        if (finalSum === 0) return [];
        const dur = Math.max(10, Math.round(summary.durationSec || 10));
        return [
            { timeSec: 0, gold: 0, wood: 0, stone: 0, food: 0, total: 0 },
            { timeSec: dur, gold: finalGold, wood: finalWood, stone: finalStone, food: finalFood, total: finalSum },
        ];
    }

    if (!hasPerResourceSamples) {
        if (finalSum === 0) return [];
        const firstEcon = samples[0].factions[factionIdx].economy;
        const lastEcon = samples[samples.length - 1].factions[factionIdx].economy;
        const econSpan = Math.max(1, lastEcon - firstEcon);
        const maxT = Math.max(1, samples[samples.length - 1].timeSec);

        const pts = samples.map((s) => {
            const f = s.factions[factionIdx];
            const progress = lastEcon > firstEcon
                ? Math.max(0, Math.min(1, (f.economy - firstEcon) / econSpan))
                : s.timeSec / maxT;
            const gold = Math.round(finalGold * progress);
            const wood = Math.round(finalWood * progress);
            const stone = Math.round(finalStone * progress);
            const food = Math.round(finalFood * progress);
            return { timeSec: s.timeSec, gold, wood, stone, food, total: gold + wood + stone + food };
        });
        return pts.length === 1
            ? [pts[0], { ...pts[0], timeSec: Math.max(10, pts[0].timeSec) }]
            : pts;
    }

    const pts = samples.map((s) => {
        const f = s.factions[factionIdx];
        const gold = Math.max(0, Math.round(f.goldGathered ?? 0));
        const wood = Math.max(0, Math.round(f.woodGathered ?? 0));
        const stone = Math.max(0, Math.round(f.stoneGathered ?? 0));
        const food = Math.max(0, Math.round(f.foodGathered ?? 0));
        return { timeSec: s.timeSec, gold, wood, stone, food, total: gold + wood + stone + food };
    });

    const last = pts[pts.length - 1];
    if (finalSum > last.total) {
        last.gold = Math.max(last.gold, finalGold);
        last.wood = Math.max(last.wood, finalWood);
        last.stone = Math.max(last.stone, finalStone);
        last.food = Math.max(last.food, finalFood);
        last.total = last.gold + last.wood + last.stone + last.food;
    }

    return pts.length === 1
        ? [pts[0], { ...pts[0], timeSec: Math.max(10, pts[0].timeSec) }]
        : pts;
}

export function buildD3ResourceCollectionChart(
    summary: MatchAnalyticsSummary,
    localIdx: 0 | 1,
    oppIdx: 0 | 1,
    playerName: string,
    oppName: string,
): HTMLElement {
    const wrap = el('div', 'display:flex;flex-direction:column;gap:10px;');
    wrap.setAttribute('data-d3-chart', 'resources');

    const pTotals = summary.totals[localIdx];
    const oTotals = summary.totals[oppIdx];
    const mins = Math.max(summary.durationSec / 60, 1 / 60);

    const breakdownData = [
        { meta: RESOURCE_META[0], pVal: Math.round(pTotals.goldGathered), oVal: Math.round(oTotals.goldGathered) },
        { meta: RESOURCE_META[1], pVal: Math.round(pTotals.woodGathered), oVal: Math.round(oTotals.woodGathered) },
        { meta: RESOURCE_META[2], pVal: Math.round(pTotals.stoneGathered), oVal: Math.round(oTotals.stoneGathered) },
        { meta: RESOURCE_META[3], pVal: Math.round(pTotals.foodGathered), oVal: Math.round(oTotals.foodGathered) },
    ];
    const pTotalAll = breakdownData.reduce((acc, d) => acc + d.pVal, 0);
    const oTotalAll = breakdownData.reduce((acc, d) => acc + d.oVal, 0);

    let mode: ResourceChartMode = 'breakdown';
    let timelineFaction: 0 | 1 = localIdx;
    const enabledKeys = new Set<ResourceKey>(['gold', 'wood', 'stone', 'food']);

    const toolbar = el(
        'div',
        'display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;',
    );

    const modeGroup = el(
        'div',
        'display:inline-flex;background:rgba(15,23,42,0.9);border:1px solid rgba(148,163,184,0.22);border-radius:5px;padding:2px;gap:2px;',
    );
    const makeModeBtn = (id: ResourceChartMode, label: string) => {
        const btn = el(
            'button',
            'padding:4px 9px;font-size:11px;font-weight:600;border:none;border-radius:4px;cursor:pointer;white-space:nowrap;',
            label,
        );
        btn.type = 'button';
        btn.setAttribute('data-resource-mode', id);
        btn.addEventListener('click', () => {
            mode = id;
            renderView();
        });
        return btn;
    };
    const btnBreakdown = makeModeBtn('breakdown', 'Resource Comparison');
    const btnTimeline = makeModeBtn('timeline', 'Collection Timeline');
    modeGroup.appendChild(btnBreakdown);
    modeGroup.appendChild(btnTimeline);
    toolbar.appendChild(modeGroup);

    const subControls = el('div', 'display:flex;align-items:center;flex-wrap:wrap;gap:6px;');
    toolbar.appendChild(subControls);
    wrap.appendChild(toolbar);

    const chartSlot = el('div', 'display:flex;flex-direction:column;gap:8px;');
    wrap.appendChild(chartSlot);

    const footer = el(
        'div',
        'display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px;padding-top:8px;border-top:1px solid rgba(148,163,184,0.16);font-size:12px;color:#cbd5e1;font-variant-numeric:tabular-nums;',
    );
    footer.appendChild(el(
        'span',
        '',
        `Total Gathered · ${playerName}: ${pTotalAll.toLocaleString('en-US')} (${Math.round(pTotalAll / mins)}/min)`,
    ));
    footer.appendChild(el(
        'span',
        'color:#94a3b8;',
        `${oppName}: ${oTotalAll.toLocaleString('en-US')} (${Math.round(oTotalAll / mins)}/min)`,
    ));
    wrap.appendChild(footer);

    const renderBreakdownView = () => {
        subControls.replaceChildren();

        const width = 660;
        const height = 198;
        const padL = 52;
        const padR = 16;
        const padT = 16;
        const padB = 30;
        const plotH = height - padT - padB;

        const maxVal = Math.max(100, max(breakdownData, (d) => Math.max(d.pVal, d.oVal)) ?? 100);
        const x0 = scaleBand<ResourceKey>()
            .domain(breakdownData.map((d) => d.meta.key))
            .range([padL, width - padR])
            .paddingInner(0.28)
            .paddingOuter(0.14);
        const x1 = scaleBand<'p' | 'o'>()
            .domain(['p', 'o'])
            .range([0, x0.bandwidth()])
            .padding(0.12);
        const yScale = scaleLinear()
            .domain([0, Math.ceil(maxVal * 1.15)])
            .nice(4)
            .range([padT + plotH, padT]);

        const svg = svgEl('svg', {
            viewBox: `0 0 ${width} ${height}`,
            width: '100%',
            height: String(height),
            role: 'img',
            'data-d3-mode': 'breakdown',
            'aria-label': `D3 resource collection comparison for ${playerName} and ${oppName}`,
        });
        svg.style.display = 'block';

        for (const tickVal of yScale.ticks(4)) {
            const y = yScale(tickVal);
            svg.appendChild(svgEl('line', {
                x1: padL,
                y1: y.toFixed(1),
                x2: width - padR,
                y2: y.toFixed(1),
                stroke: 'rgba(148,163,184,0.15)',
                'stroke-width': 1,
            }));
            const label = svgEl('text', {
                x: padL - 7,
                y: (y + 3.5).toFixed(1),
                fill: '#94a3b8',
                'font-size': 10,
                'text-anchor': 'end',
                'font-family': 'system-ui, sans-serif',
            });
            label.textContent = formatCompact(tickVal);
            svg.appendChild(label);
        }

        const readout = el(
            'div',
            'display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;padding-top:6px;border-top:1px solid rgba(148,163,184,0.14);font-size:11.5px;font-variant-numeric:tabular-nums;',
        );
        const summaryCells = new Map<ResourceKey, HTMLElement>();

        for (const row of breakdownData) {
            const gx = x0(row.meta.key) ?? padL;
            const bw = x1.bandwidth();

            const catLabel = svgEl('text', {
                x: (gx + x0.bandwidth() / 2).toFixed(1),
                y: height - 9,
                fill: row.meta.color,
                'font-size': 11,
                'font-weight': 700,
                'text-anchor': 'middle',
                'font-family': 'system-ui, sans-serif',
            });
            catLabel.textContent = row.meta.label;
            svg.appendChild(catLabel);

            const drawBar = (which: 'p' | 'o', val: number, color: string, owner: string) => {
                const bx = gx + (x1(which) ?? 0);
                const by = yScale(val);
                const bh = Math.max(val > 0 ? 2 : 0, yScale(0) - by);
                const rect = svgEl('rect', {
                    x: bx.toFixed(1),
                    y: by.toFixed(1),
                    width: bw.toFixed(1),
                    height: bh.toFixed(1),
                    rx: 3,
                    fill: color,
                    'fill-opacity': 0.88,
                    'data-resource-bar': `${row.meta.key}-${which}`,
                    style: 'cursor:pointer;transition:opacity 140ms ease;',
                });
                const title = svgEl('title', {});
                title.textContent = `${row.meta.label} · ${owner}: ${val.toLocaleString('en-US')} (${Math.round(val / mins)}/min)`;
                rect.appendChild(title);
                rect.addEventListener('pointerenter', () => {
                    for (const [k, cell] of summaryCells) {
                        cell.style.opacity = k === row.meta.key ? '1' : '0.45';
                    }
                });
                rect.addEventListener('pointerleave', () => {
                    for (const cell of summaryCells.values()) {
                        cell.style.opacity = '1';
                    }
                });
                svg.appendChild(rect);

                if (val > 0) {
                    const valLabel = svgEl('text', {
                        x: (bx + bw / 2).toFixed(1),
                        y: Math.max(padT + 9, by - 4).toFixed(1),
                        fill: '#cbd5e1',
                        'font-size': 9.5,
                        'font-weight': 600,
                        'text-anchor': 'middle',
                        'font-family': 'system-ui, sans-serif',
                    });
                    valLabel.textContent = formatCompact(val);
                    svg.appendChild(valLabel);
                }
            };

            drawBar('p', row.pVal, COLOR_PLAYER, playerName);
            drawBar('o', row.oVal, COLOR_OPPONENT, oppName);

            const cell = el('div', 'display:flex;flex-direction:column;gap:2px;transition:opacity 140ms ease;');
            cell.setAttribute('data-resource-summary', row.meta.key);
            const delta = row.pVal - row.oVal;
            const deltaStr = delta === 0 ? 'Even' : `${delta > 0 ? '+' : ''}${delta.toLocaleString('en-US')}`;
            cell.appendChild(el('div', `font-weight:700;color:${row.meta.color};`, row.meta.label));
            const vals = el('div', 'display:flex;align-items:baseline;gap:5px;flex-wrap:wrap;');
            vals.appendChild(el('span', `color:${COLOR_PLAYER};font-weight:700;`, row.pVal.toLocaleString('en-US')));
            vals.appendChild(el('span', 'color:#475569;font-size:10px;', 'vs'));
            vals.appendChild(el('span', `color:${COLOR_OPPONENT};font-weight:700;`, row.oVal.toLocaleString('en-US')));
            cell.appendChild(vals);
            cell.appendChild(el(
                'div',
                `font-size:10.5px;color:${delta >= 0 ? '#34d399' : '#f87171'};`,
                `${deltaStr} · ${Math.round(row.pVal / mins)}/m`,
            ));
            summaryCells.set(row.meta.key, cell);
            readout.appendChild(cell);
        }

        chartSlot.replaceChildren(svg, readout);
    };

    const renderTimelineView = () => {
        const facBtn = el(
            'button',
            'padding:4px 9px;font-size:11px;font-weight:600;border-radius:4px;cursor:pointer;white-space:nowrap;border:1px solid rgba(148,163,184,0.3);background:rgba(15,23,42,0.8);',
            timelineFaction === localIdx ? `Showing: ${playerName}` : `Showing: ${oppName}`,
        );
        facBtn.type = 'button';
        facBtn.style.color = timelineFaction === localIdx ? COLOR_PLAYER : COLOR_OPPONENT;
        facBtn.setAttribute('data-resource-faction-toggle', 'true');
        facBtn.addEventListener('click', () => {
            timelineFaction = timelineFaction === localIdx ? oppIdx : localIdx;
            renderTimelineView();
        });

        const filterNodes: HTMLElement[] = [facBtn];
        for (const meta of RESOURCE_META) {
            const active = enabledKeys.has(meta.key);
            const btn = el(
                'button',
                `padding:3px 7px;font-size:10.5px;font-weight:600;border-radius:4px;cursor:pointer;white-space:nowrap;border:1px solid ${active ? meta.color : 'rgba(148,163,184,0.22)'};background:${active ? 'rgba(15,23,42,0.9)' : 'transparent'};color:${active ? meta.color : '#64748b'};`,
                meta.label,
            );
            btn.type = 'button';
            btn.setAttribute('data-resource-filter', meta.key);
            btn.addEventListener('click', () => {
                if (enabledKeys.has(meta.key) && enabledKeys.size > 1) {
                    enabledKeys.delete(meta.key);
                } else {
                    enabledKeys.add(meta.key);
                }
                renderTimelineView();
            });
            filterNodes.push(btn);
        }
        subControls.replaceChildren(...filterNodes);

        const series = extractResourceTimeline(summary, timelineFaction);
        if (series.length === 0) {
            chartSlot.replaceChildren(el(
                'div',
                'padding:36px 12px;text-align:center;color:#94a3b8;font-size:13px;',
                'No resource collection timeline samples recorded for this side.',
            ));
            return;
        }

        const activeKeys = RESOURCE_META.map((m) => m.key).filter((k) => enabledKeys.has(k));
        const stacked = stack<ResourceTimelinePoint, ResourceKey>().keys(activeKeys)(series);

        const width = 660;
        const height = 204;
        const padL = 50;
        const padR = 16;
        const padT = 16;
        const padB = 28;
        const plotH = height - padT - padB;

        const maxTime = Math.max(1, series[series.length - 1].timeSec);
        const maxStack = max(stacked, (layer) => max(layer, (d) => d[1]) ?? 0) ?? 100;

        const xScale = scaleLinear().domain([0, maxTime]).range([padL, width - padR]);
        const yScale = scaleLinear()
            .domain([0, Math.max(50, Math.ceil(maxStack * 1.12))])
            .nice(4)
            .range([padT + plotH, padT]);

        const svg = svgEl('svg', {
            viewBox: `0 0 ${width} ${height}`,
            width: '100%',
            height: String(height),
            role: 'img',
            'data-d3-mode': 'timeline',
            'aria-label': `D3 stacked resource collection timeline for ${timelineFaction === localIdx ? playerName : oppName}`,
        });
        svg.style.display = 'block';

        for (const tickVal of yScale.ticks(4)) {
            const y = yScale(tickVal);
            svg.appendChild(svgEl('line', {
                x1: padL,
                y1: y.toFixed(1),
                x2: width - padR,
                y2: y.toFixed(1),
                stroke: 'rgba(148,163,184,0.16)',
                'stroke-width': 1,
            }));
            const label = svgEl('text', {
                x: padL - 7,
                y: (y + 3.5).toFixed(1),
                fill: '#94a3b8',
                'font-size': 10,
                'text-anchor': 'end',
                'font-family': 'system-ui, sans-serif',
            });
            label.textContent = formatCompact(tickVal);
            svg.appendChild(label);
        }

        const xTicks = xScale.ticks(5);
        xTicks.forEach((tVal, idx) => {
            const label = svgEl('text', {
                x: xScale(tVal).toFixed(1),
                y: height - 8,
                fill: '#94a3b8',
                'font-size': 10,
                'text-anchor': idx === 0 ? 'start' : (idx === xTicks.length - 1 ? 'end' : 'middle'),
                'font-family': 'system-ui, sans-serif',
            });
            label.textContent = formatClock(tVal);
            svg.appendChild(label);
        });

        const areaGen = area<SeriesPoint<ResourceTimelinePoint>>()
            .x((d) => xScale(d.data.timeSec))
            .y0((d) => yScale(d[0]))
            .y1((d) => yScale(d[1]))
            .curve(curveMonotoneX);

        for (const layer of stacked) {
            const meta = RESOURCE_META.find((m) => m.key === layer.key)!;
            svg.appendChild(svgEl('path', {
                d: areaGen(layer) ?? '',
                fill: meta.color,
                'fill-opacity': meta.fillOpacity,
                stroke: meta.color,
                'stroke-width': 1.2,
                'data-stack-layer': layer.key,
            }));
        }

        const hoverLine = svgEl('line', {
            x1: padL, y1: padT, x2: padL, y2: padT + plotH,
            stroke: 'rgba(226,232,240,0.55)', 'stroke-width': 1, 'stroke-dasharray': '3,3',
            visibility: 'hidden',
        });
        svg.appendChild(hoverLine);

        const readout = el(
            'div',
            'display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;font-size:12px;color:#cbd5e1;padding-top:6px;border-top:1px solid rgba(148,163,184,0.15);font-variant-numeric:tabular-nums;',
        );
        const timeText = el('span', 'color:#94a3b8;font-weight:600;');
        const detailWrap = el('span', 'display:flex;align-items:center;gap:10px;flex-wrap:wrap;');
        readout.appendChild(timeText);
        readout.appendChild(detailWrap);

        const timeBisector = bisector<ResourceTimelinePoint, number>((d) => d.timeSec).center;

        const setReadout = (idx: number, showCursor: boolean) => {
            const clamped = Math.max(0, Math.min(series.length - 1, idx));
            const pt = series[clamped];
            const ownerName = timelineFaction === localIdx ? playerName : oppName;
            timeText.textContent = `Time ${formatClock(pt.timeSec)} · ${ownerName}`;

            const spans: HTMLElement[] = [];
            for (const meta of RESOURCE_META) {
                if (!enabledKeys.has(meta.key)) continue;
                spans.push(el(
                    'span',
                    `color:${meta.color};font-weight:700;`,
                    `${meta.label}: ${pt[meta.key].toLocaleString('en-US')}`,
                ));
            }
            detailWrap.replaceChildren(...spans);

            if (showCursor) {
                const cx = xScale(pt.timeSec);
                hoverLine.setAttribute('x1', cx.toFixed(1));
                hoverLine.setAttribute('x2', cx.toFixed(1));
                hoverLine.setAttribute('visibility', 'visible');
            } else {
                hoverLine.setAttribute('visibility', 'hidden');
            }
        };

        setReadout(series.length - 1, false);

        svg.addEventListener('pointermove', (ev) => {
            const rect = svg.getBoundingClientRect?.();
            if (!rect || rect.width <= 0) return;
            const relX = ((ev.clientX - rect.left) / rect.width) * width;
            const targetTime = xScale.invert(Math.max(padL, Math.min(width - padR, relX)));
            setReadout(timeBisector(series, targetTime), true);
        });
        svg.addEventListener('pointerleave', () => {
            setReadout(series.length - 1, false);
        });

        chartSlot.replaceChildren(svg, readout);
    };

    const renderView = () => {
        btnBreakdown.style.background = mode === 'breakdown' ? 'rgba(56,189,248,0.22)' : 'transparent';
        btnBreakdown.style.color = mode === 'breakdown' ? '#f8fafc' : '#94a3b8';
        btnTimeline.style.background = mode === 'timeline' ? 'rgba(56,189,248,0.22)' : 'transparent';
        btnTimeline.style.color = mode === 'timeline' ? '#f8fafc' : '#94a3b8';
        if (mode === 'breakdown') {
            renderBreakdownView();
        } else {
            renderTimelineView();
        }
    };

    renderView();
    return wrap;
}
