/**
 * D3.js Interactive Damage & Healing Breakdown Chart.
 * Supports switching between Cumulative Damage (monotone curves + optional Healing overlay)
 * and Interval Spikes (grouped D3 bar chart), with interactive bisector hover scrubbing
 * and clickable replay turning-point pins.
 */
import {
    area,
    bisector,
    curveMonotoneX,
    line,
    max,
    scaleBand,
    scaleLinear,
} from 'd3';
import type { MatchAnalyticsSummary } from '../../../core/MatchAnalytics';
import type { MatchHighlight } from '../../../core/BattleHighlights';
import {
    COLOR_HEAL_OPPONENT,
    COLOR_HEAL_PLAYER,
    COLOR_OPPONENT,
    COLOR_PLAYER,
    categoryColor,
    el,
    formatClock,
    formatCompact,
    svgEl,
} from './chartUtils';

export type DamageChartMode = 'cumulative' | 'intervals';

export interface DamageTimelinePoint {
    timeSec: number;
    playerDamage: number;
    opponentDamage: number;
    playerIntervalDamage: number;
    opponentIntervalDamage: number;
    playerDps: number;
    opponentDps: number;
    playerHealing: number;
    opponentHealing: number;
}

/**
 * Extracts normalized Damage & Healing time-series points for D3 charts.
 * Falls back gracefully to match-end totals when samples predate damage tracking.
 */
export function extractDamageSeries(
    summary: MatchAnalyticsSummary,
    localIdx: 0 | 1,
): DamageTimelinePoint[] {
    const oppIdx: 0 | 1 = localIdx === 0 ? 1 : 0;
    const samples = summary.samples;
    const totalP = Math.round(summary.totalDamageDealt?.[localIdx] ?? 0);
    const totalO = Math.round(summary.totalDamageDealt?.[oppIdx] ?? 0);
    const healP = Math.round(summary.totalHealingDone?.[localIdx] ?? 0);
    const healO = Math.round(summary.totalHealingDone?.[oppIdx] ?? 0);

    const hasSampleDamage = samples.some(
        (s) =>
            (s.factions[localIdx].damageDealt ?? 0) > 0 ||
            (s.factions[oppIdx].damageDealt ?? 0) > 0 ||
            (s.factions[localIdx].healingDone ?? 0) > 0 ||
            (s.factions[oppIdx].healingDone ?? 0) > 0,
    );

    if (samples.length === 0) {
        if (totalP === 0 && totalO === 0 && healP === 0 && healO === 0) return [];
        const dur = Math.max(10, Math.round(summary.durationSec || 10));
        return [
            {
                timeSec: 0,
                playerDamage: 0,
                opponentDamage: 0,
                playerIntervalDamage: 0,
                opponentIntervalDamage: 0,
                playerDps: 0,
                opponentDps: 0,
                playerHealing: 0,
                opponentHealing: 0,
            },
            {
                timeSec: dur,
                playerDamage: totalP,
                opponentDamage: totalO,
                playerIntervalDamage: totalP,
                opponentIntervalDamage: totalO,
                playerDps: Math.round((totalP / dur) * 10) / 10,
                opponentDps: Math.round((totalO / dur) * 10) / 10,
                playerHealing: healP,
                opponentHealing: healO,
            },
        ];
    }

    if (!hasSampleDamage && (totalP > 0 || totalO > 0 || healP > 0 || healO > 0)) {
        const lastKillsP = Math.max(1, samples[samples.length - 1].factions[localIdx].kills);
        const lastKillsO = Math.max(1, samples[samples.length - 1].factions[oppIdx].kills);
        const maxT = Math.max(1, samples[samples.length - 1].timeSec);
        const pts: DamageTimelinePoint[] = [];
        for (let i = 0; i < samples.length; i++) {
            const s = samples[i];
            const fracT = s.timeSec / maxT;
            const pFrac = s.factions[localIdx].kills > 0 ? s.factions[localIdx].kills / lastKillsP : fracT;
            const oFrac = s.factions[oppIdx].kills > 0 ? s.factions[oppIdx].kills / lastKillsO : fracT;
            const pDmg = Math.round(totalP * Math.min(1, pFrac));
            const oDmg = Math.round(totalO * Math.min(1, oFrac));
            const prev = pts[i - 1];
            const dt = prev ? Math.max(1, s.timeSec - prev.timeSec) : Math.max(1, s.timeSec || 1);
            const pInt = prev ? Math.max(0, pDmg - prev.playerDamage) : pDmg;
            const oInt = prev ? Math.max(0, oDmg - prev.opponentDamage) : oDmg;
            pts.push({
                timeSec: s.timeSec,
                playerDamage: pDmg,
                opponentDamage: oDmg,
                playerIntervalDamage: pInt,
                opponentIntervalDamage: oInt,
                playerDps: Math.round((pInt / dt) * 10) / 10,
                opponentDps: Math.round((oInt / dt) * 10) / 10,
                playerHealing: Math.round(healP * fracT),
                opponentHealing: Math.round(healO * fracT),
            });
        }
        return pts;
    }

    if (!hasSampleDamage) return [];

    const points: DamageTimelinePoint[] = [];
    for (let i = 0; i < samples.length; i++) {
        const s = samples[i];
        const pDmg = Math.max(0, Math.round(s.factions[localIdx].damageDealt ?? 0));
        const oDmg = Math.max(0, Math.round(s.factions[oppIdx].damageDealt ?? 0));
        const pHeal = Math.max(0, Math.round(s.factions[localIdx].healingDone ?? 0));
        const oHeal = Math.max(0, Math.round(s.factions[oppIdx].healingDone ?? 0));
        const prev = points[i - 1];
        const dt = prev ? Math.max(1, s.timeSec - prev.timeSec) : Math.max(1, s.timeSec || 1);
        const pInt = prev ? Math.max(0, pDmg - prev.playerDamage) : pDmg;
        const oInt = prev ? Math.max(0, oDmg - prev.opponentDamage) : oDmg;
        points.push({
            timeSec: s.timeSec,
            playerDamage: pDmg,
            opponentDamage: oDmg,
            playerIntervalDamage: pInt,
            opponentIntervalDamage: oInt,
            playerDps: Math.round((pInt / dt) * 10) / 10,
            opponentDps: Math.round((oInt / dt) * 10) / 10,
            playerHealing: pHeal,
            opponentHealing: oHeal,
        });
    }

    const last = points[points.length - 1];
    if (totalP > last.playerDamage || totalO > last.opponentDamage) {
        const endT = Math.max(last.timeSec, Math.round(summary.durationSec * 10) / 10);
        if (Math.abs(endT - last.timeSec) < 0.5) {
            const prev = points[points.length - 2];
            const dt = prev ? Math.max(1, endT - prev.timeSec) : Math.max(1, endT || 1);
            last.playerDamage = Math.max(last.playerDamage, totalP);
            last.opponentDamage = Math.max(last.opponentDamage, totalO);
            last.playerHealing = Math.max(last.playerHealing, healP);
            last.opponentHealing = Math.max(last.opponentHealing, healO);
            last.playerIntervalDamage = prev ? Math.max(0, last.playerDamage - prev.playerDamage) : last.playerDamage;
            last.opponentIntervalDamage = prev ? Math.max(0, last.opponentDamage - prev.opponentDamage) : last.opponentDamage;
            last.playerDps = Math.round((last.playerIntervalDamage / dt) * 10) / 10;
            last.opponentDps = Math.round((last.opponentIntervalDamage / dt) * 10) / 10;
        } else {
            const dt = Math.max(1, endT - last.timeSec);
            const pInt = Math.max(0, totalP - last.playerDamage);
            const oInt = Math.max(0, totalO - last.opponentDamage);
            points.push({
                timeSec: endT,
                playerDamage: Math.max(last.playerDamage, totalP),
                opponentDamage: Math.max(last.opponentDamage, totalO),
                playerIntervalDamage: pInt,
                opponentIntervalDamage: oInt,
                playerDps: Math.round((pInt / dt) * 10) / 10,
                opponentDps: Math.round((oInt / dt) * 10) / 10,
                playerHealing: Math.max(last.playerHealing, healP),
                opponentHealing: Math.max(last.opponentHealing, healO),
            });
        }
    }

    if (points.length === 1) {
        points.push({ ...points[0], timeSec: Math.max(10, points[0].timeSec) });
    }
    return points;
}

export function buildD3DamageChart(
    summary: MatchAnalyticsSummary,
    localIdx: 0 | 1,
    playerName: string,
    oppName: string,
    pins: readonly MatchHighlight[],
    onJumpToReplay?: (timestampMs: number, x?: number, y?: number) => void,
): HTMLElement {
    const wrap = el('div', 'display:flex;flex-direction:column;gap:10px;');
    wrap.setAttribute('data-d3-chart', 'damage');

    const series = extractDamageSeries(summary, localIdx);
    const hasHealing = series.some((d) => d.playerHealing > 0 || d.opponentHealing > 0);

    if (series.length === 0) {
        wrap.appendChild(el(
            'div',
            'padding:36px 12px;text-align:center;color:#94a3b8;font-size:13px;',
            'No combat damage telemetry recorded for this match.',
        ));
        return wrap;
    }

    let mode: DamageChartMode = 'cumulative';
    let showHealing = hasHealing;

    const toolbar = el(
        'div',
        'display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;',
    );
    const modeGroup = el(
        'div',
        'display:inline-flex;background:rgba(15,23,42,0.9);border:1px solid rgba(148,163,184,0.22);border-radius:5px;padding:2px;gap:2px;',
    );
    const makeModeBtn = (id: DamageChartMode, label: string) => {
        const btn = el(
            'button',
            'padding:4px 9px;font-size:11px;font-weight:600;border:none;border-radius:4px;cursor:pointer;white-space:nowrap;',
            label,
        );
        btn.type = 'button';
        btn.setAttribute('data-damage-mode', id);
        btn.addEventListener('click', () => {
            mode = id;
            renderChart();
        });
        return btn;
    };
    const btnCum = makeModeBtn('cumulative', 'Cumulative Damage');
    const btnInt = makeModeBtn('intervals', 'Damage Spikes');
    modeGroup.appendChild(btnCum);
    modeGroup.appendChild(btnInt);
    toolbar.appendChild(modeGroup);

    let healToggleBtn: HTMLButtonElement | null = null;
    if (hasHealing) {
        healToggleBtn = el(
            'button',
            'padding:4px 9px;font-size:11px;font-weight:600;border-radius:4px;cursor:pointer;white-space:nowrap;border:1px solid rgba(52,211,153,0.4);',
            'Healing Overlay: On',
        );
        healToggleBtn.type = 'button';
        healToggleBtn.setAttribute('data-toggle-healing', 'true');
        healToggleBtn.addEventListener('click', () => {
            showHealing = !showHealing;
            renderChart();
        });
        toolbar.appendChild(healToggleBtn);
    }

    wrap.appendChild(toolbar);

    const chartSlot = el('div', 'display:flex;flex-direction:column;gap:8px;');
    wrap.appendChild(chartSlot);

    const timeBisector = bisector<DamageTimelinePoint, number>((d) => d.timeSec).center;

    const renderChart = () => {
        btnCum.style.background = mode === 'cumulative' ? 'rgba(56,189,248,0.22)' : 'transparent';
        btnCum.style.color = mode === 'cumulative' ? '#f8fafc' : '#94a3b8';
        btnInt.style.background = mode === 'intervals' ? 'rgba(56,189,248,0.22)' : 'transparent';
        btnInt.style.color = mode === 'intervals' ? '#f8fafc' : '#94a3b8';
        if (healToggleBtn) {
            healToggleBtn.textContent = showHealing ? 'Healing Overlay: On' : 'Healing Overlay: Off';
            healToggleBtn.style.background = showHealing ? 'rgba(52,211,153,0.16)' : 'transparent';
            healToggleBtn.style.color = showHealing ? '#6ee7b7' : '#94a3b8';
            healToggleBtn.style.borderColor = showHealing ? 'rgba(52,211,153,0.45)' : 'rgba(148,163,184,0.25)';
        }

        const width = 660;
        const height = 220;
        const padL = 50;
        const padR = 16;
        const padT = 16;
        const padB = 28;
        const plotH = height - padT - padB;

        const maxTime = Math.max(1, series[series.length - 1].timeSec);
        const xScale = scaleLinear().domain([0, maxTime]).range([padL, width - padR]);

        const maxVal = mode === 'cumulative'
            ? (max(series, (d) =>
                Math.max(
                    d.playerDamage,
                    d.opponentDamage,
                    showHealing ? d.playerHealing : 0,
                    showHealing ? d.opponentHealing : 0,
                ),
            ) ?? 10)
            : (max(series, (d) => Math.max(d.playerIntervalDamage, d.opponentIntervalDamage)) ?? 10);

        const yScale = scaleLinear()
            .domain([0, Math.max(10, Math.ceil(maxVal * 1.14))])
            .nice(4)
            .range([padT + plotH, padT]);

        const svg = svgEl('svg', {
            viewBox: `0 0 ${width} ${height}`,
            width: '100%',
            height: String(height),
            role: 'img',
            'data-d3-mode': mode,
            'aria-label': `D3 interactive damage chart comparing ${playerName} and ${oppName}`,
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
            const x = xScale(tVal);
            const label = svgEl('text', {
                x: x.toFixed(1),
                y: height - 8,
                fill: '#94a3b8',
                'font-size': 10,
                'text-anchor': idx === 0 ? 'start' : (idx === xTicks.length - 1 ? 'end' : 'middle'),
                'font-family': 'system-ui, sans-serif',
            });
            label.textContent = formatClock(tVal);
            svg.appendChild(label);
        });

        const readout = el(
            'div',
            'display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;font-size:12px;color:#cbd5e1;padding-top:6px;border-top:1px solid rgba(148,163,184,0.15);font-variant-numeric:tabular-nums;',
        );
        const timeText = el('span', 'color:#94a3b8;font-weight:600;');
        const statsWrap = el('span', 'display:flex;align-items:center;gap:10px;flex-wrap:wrap;');
        const pRead = el('span', `color:${COLOR_PLAYER};font-weight:700;`);
        const oRead = el('span', `color:${COLOR_OPPONENT};font-weight:700;`);
        const extraRead = el('span', 'font-size:11px;font-weight:600;color:#6ee7b7;');
        statsWrap.appendChild(pRead);
        statsWrap.appendChild(oRead);
        statsWrap.appendChild(extraRead);
        readout.appendChild(timeText);
        readout.appendChild(statsWrap);

        const hoverLine = svgEl('line', {
            x1: padL, y1: padT, x2: padL, y2: padT + plotH,
            stroke: 'rgba(226,232,240,0.45)', 'stroke-width': 1, 'stroke-dasharray': '3,3',
            visibility: 'hidden',
        });
        const dotP = svgEl('circle', { r: 4.5, fill: COLOR_PLAYER, stroke: '#0f172a', 'stroke-width': 1.5, visibility: 'hidden' });
        const dotO = svgEl('circle', { r: 4.5, fill: COLOR_OPPONENT, stroke: '#0f172a', 'stroke-width': 1.5, visibility: 'hidden' });

        if (mode === 'cumulative') {
            const makeArea = (accessor: (d: DamageTimelinePoint) => number) =>
                area<DamageTimelinePoint>()
                    .x((d) => xScale(d.timeSec))
                    .y0(yScale(0))
                    .y1((d) => yScale(accessor(d)))
                    .curve(curveMonotoneX)(series) ?? '';

            const makeLine = (accessor: (d: DamageTimelinePoint) => number) =>
                line<DamageTimelinePoint>()
                    .x((d) => xScale(d.timeSec))
                    .y((d) => yScale(accessor(d)))
                    .curve(curveMonotoneX)(series) ?? '';

            svg.appendChild(svgEl('path', {
                d: makeArea((d) => d.opponentDamage),
                fill: COLOR_OPPONENT,
                'fill-opacity': 0.11,
                'data-series': 'opponent-damage-area',
            }));
            svg.appendChild(svgEl('path', {
                d: makeArea((d) => d.playerDamage),
                fill: COLOR_PLAYER,
                'fill-opacity': 0.15,
                'data-series': 'player-damage-area',
            }));
            svg.appendChild(svgEl('path', {
                d: makeLine((d) => d.opponentDamage),
                fill: 'none',
                stroke: COLOR_OPPONENT,
                'stroke-width': 2.2,
                'data-series': 'opponent-damage-line',
            }));
            svg.appendChild(svgEl('path', {
                d: makeLine((d) => d.playerDamage),
                fill: 'none',
                stroke: COLOR_PLAYER,
                'stroke-width': 2.5,
                'data-series': 'player-damage-line',
            }));

            if (showHealing && hasHealing) {
                svg.appendChild(svgEl('path', {
                    d: makeLine((d) => d.opponentHealing),
                    fill: 'none',
                    stroke: COLOR_HEAL_OPPONENT,
                    'stroke-width': 1.6,
                    'stroke-dasharray': '4,3',
                    'data-series': 'opponent-healing-line',
                }));
                svg.appendChild(svgEl('path', {
                    d: makeLine((d) => d.playerHealing),
                    fill: 'none',
                    stroke: COLOR_HEAL_PLAYER,
                    'stroke-width': 1.8,
                    'stroke-dasharray': '4,3',
                    'data-series': 'player-healing-line',
                }));
            }
        } else {
            const band = scaleBand<number>()
                .domain(series.map((_, idx) => idx))
                .range([padL, width - padR])
                .paddingInner(0.24)
                .paddingOuter(0.08);
            const subW = Math.max(2, band.bandwidth() / 2 - 1);

            series.forEach((pt, idx) => {
                const bx = band(idx) ?? padL;
                const pH = Math.max(0, yScale(0) - yScale(pt.playerIntervalDamage));
                const oH = Math.max(0, yScale(0) - yScale(pt.opponentIntervalDamage));

                svg.appendChild(svgEl('rect', {
                    x: bx.toFixed(1),
                    y: yScale(pt.playerIntervalDamage).toFixed(1),
                    width: subW.toFixed(1),
                    height: pH.toFixed(1),
                    rx: 2,
                    fill: COLOR_PLAYER,
                    'fill-opacity': 0.85,
                    'data-bar': `p-${idx}`,
                }));
                svg.appendChild(svgEl('rect', {
                    x: (bx + subW + 1).toFixed(1),
                    y: yScale(pt.opponentIntervalDamage).toFixed(1),
                    width: subW.toFixed(1),
                    height: oH.toFixed(1),
                    rx: 2,
                    fill: COLOR_OPPONENT,
                    'fill-opacity': 0.82,
                    'data-bar': `o-${idx}`,
                }));
            });
        }

        svg.appendChild(hoverLine);
        svg.appendChild(dotO);
        svg.appendChild(dotP);

        let activePin: MatchHighlight | null = null;
        for (const pin of pins) {
            const px = xScale(Math.max(0, Math.min(maxTime, pin.timeSec)));
            const py = padT + 6;
            const pColor = categoryColor(pin.category);
            svg.appendChild(svgEl('line', {
                x1: px.toFixed(1),
                y1: padT + 11,
                x2: px.toFixed(1),
                y2: padT + plotH,
                stroke: pColor,
                'stroke-opacity': 0.25,
                'stroke-width': 1,
                'stroke-dasharray': '2,3',
            }));
            const diamond = svgEl('polygon', {
                points: `${px.toFixed(1)},${(py - 5).toFixed(1)} ${(px + 5).toFixed(1)},${py.toFixed(1)} ${px.toFixed(1)},${(py + 5).toFixed(1)} ${(px - 5).toFixed(1)},${py.toFixed(1)}`,
                fill: pColor,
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

        const setReadout = (idx: number, showCursor: boolean) => {
            const clamped = Math.max(0, Math.min(series.length - 1, idx));
            const pt = series[clamped];
            if (!activePin) {
                timeText.textContent = mode === 'cumulative'
                    ? `Time ${formatClock(pt.timeSec)} · Cumulative Damage`
                    : `Time ${formatClock(pt.timeSec)} · Interval Damage Burst`;
            }
            if (mode === 'cumulative') {
                pRead.textContent = `${playerName}: ${pt.playerDamage.toLocaleString('en-US')} dmg`;
                oRead.textContent = `${oppName}: ${pt.opponentDamage.toLocaleString('en-US')} dmg`;
                if (showHealing && hasHealing) {
                    extraRead.textContent = `Healing ${pt.playerHealing.toLocaleString('en-US')} vs ${pt.opponentHealing.toLocaleString('en-US')} HP`;
                } else {
                    const diff = pt.playerDamage - pt.opponentDamage;
                    extraRead.textContent = diff === 0 ? 'Even' : `${diff > 0 ? '+' : ''}${diff.toLocaleString('en-US')} dmg`;
                    extraRead.style.color = diff >= 0 ? '#7dd3fc' : '#fca5a5';
                }
            } else {
                pRead.textContent = `${playerName}: +${pt.playerIntervalDamage.toLocaleString('en-US')} (${pt.playerDps}/s)`;
                oRead.textContent = `${oppName}: +${pt.opponentIntervalDamage.toLocaleString('en-US')} (${pt.opponentDps}/s)`;
                const diff = pt.playerIntervalDamage - pt.opponentIntervalDamage;
                extraRead.textContent = diff === 0 ? 'Even exchange' : `${diff > 0 ? '+' : ''}${diff.toLocaleString('en-US')} burst`;
                extraRead.style.color = diff >= 0 ? '#7dd3fc' : '#fca5a5';
            }

            if (showCursor) {
                const cx = xScale(pt.timeSec);
                const pVal = mode === 'cumulative' ? pt.playerDamage : pt.playerIntervalDamage;
                const oVal = mode === 'cumulative' ? pt.opponentDamage : pt.opponentIntervalDamage;
                hoverLine.setAttribute('x1', cx.toFixed(1));
                hoverLine.setAttribute('x2', cx.toFixed(1));
                hoverLine.setAttribute('visibility', 'visible');
                dotP.setAttribute('cx', cx.toFixed(1));
                dotP.setAttribute('cy', yScale(pVal).toFixed(1));
                dotP.setAttribute('visibility', 'visible');
                dotO.setAttribute('cx', cx.toFixed(1));
                dotO.setAttribute('cy', yScale(oVal).toFixed(1));
                dotO.setAttribute('visibility', 'visible');
            } else {
                hoverLine.setAttribute('visibility', 'hidden');
                dotP.setAttribute('visibility', 'hidden');
                dotO.setAttribute('visibility', 'hidden');
            }
        };

        setReadout(series.length - 1, false);

        svg.addEventListener('pointermove', (ev) => {
            const rect = svg.getBoundingClientRect?.();
            if (!rect || rect.width <= 0) return;
            const relX = ((ev.clientX - rect.left) / rect.width) * width;
            const targetTime = xScale.invert(Math.max(padL, Math.min(width - padR, relX)));
            const nearestIdx = timeBisector(series, targetTime);
            setReadout(nearestIdx, true);
        });
        svg.addEventListener('pointerleave', () => {
            activePin = null;
            setReadout(series.length - 1, false);
        });

        chartSlot.replaceChildren(svg, readout);
    };

    renderChart();
    return wrap;
}
