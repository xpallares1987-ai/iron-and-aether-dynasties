/**
 * D3.js Interactive Unit Performance Heatmap Matrix.
 * Visualizes per-coordinate combat effectiveness, damage intensity, healing hotspots,
 * and kill/loss dominance across the 16x12 battlefield grid (A1–P12).
 */
import {
    interpolateRgbBasis,
    max,
    scaleBand,
    scaleDiverging,
    scaleSequential,
} from 'd3';
import {
    computeCellEffectiveness,
    HEATMAP_COLS,
    HEATMAP_ROWS,
    type CombatHeatmapCell,
    type CombatHeatmapData,
    type MatchAnalyticsSummary,
} from '../../../core/MatchAnalytics';
import type { ReplayData } from '../../../replay/ReplayTypes';
import { unitTypeNames } from '../../UIConstants';
import {
    COLOR_OPPONENT,
    COLOR_PLAYER,
    el,
    formatCompact,
    svgEl,
} from './chartUtils';

export type HeatmapMetric = 'effectiveness' | 'damage' | 'healing' | 'kd';
export type HeatmapScope = 'both' | 'player' | 'opponent';

export function formatSectorCoord(col: number, row: number): string {
    const colChar = String.fromCharCode(65 + Math.max(0, Math.min(25, col)));
    return `${colChar}${row + 1}`;
}

/**
 * Resolves the spatial combat heatmap matrix from MatchAnalytics, or synthesizes one
 * from recorded ReplayData combat events when analytics spatial cells are absent.
 */
export function extractCombatHeatmapData(
    summary: MatchAnalyticsSummary,
    replay?: ReplayData | null,
): CombatHeatmapData {
    if (summary.combatHeatmap && summary.combatHeatmap.cells.length > 0) {
        return summary.combatHeatmap;
    }

    const worldWidth = Math.max(200, (replay?.mapSize?.cols ?? 100) * 20);
    const worldHeight = Math.max(200, (replay?.mapSize?.rows ?? 100) * 20);
    const cols = summary.combatHeatmap?.cols ?? HEATMAP_COLS;
    const rows = summary.combatHeatmap?.rows ?? HEATMAP_ROWS;

    if (!replay?.combatEvents || replay.combatEvents.length === 0) {
        return { cols, rows, worldWidth, worldHeight, cells: [] };
    }

    const cellW = worldWidth / cols;
    const cellH = worldHeight / rows;
    const map = new Map<number, CombatHeatmapCell>();

    for (const ev of replay.combatEvents) {
        if (!Number.isFinite(ev.x) || !Number.isFinite(ev.y)) continue;
        const nx = Math.max(0, Math.min(0.999999, ev.x / worldWidth));
        const ny = Math.max(0, Math.min(0.999999, ev.y / worldHeight));
        const col = Math.floor(nx * cols);
        const row = Math.floor(ny * rows);
        const key = row * cols + col;
        let cell = map.get(key);
        if (!cell) {
            cell = {
                col,
                row,
                x: Math.round((col + 0.5) * cellW),
                y: Math.round((row + 0.5) * cellH),
                damageDealt: [0, 0],
                healingDone: [0, 0],
                kills: [0, 0],
                losses: [0, 0],
                topUnitType: [-1, -1],
                peakTimeMs: Math.max(0, Math.round(ev.timestampMs)),
            };
            map.set(key, cell);
        }

        const f = ev.faction === 0 ? 0 : (ev.faction === 1 ? 1 : -1);
        if (f === 0 || f === 1) {
            const enemy: 0 | 1 = f === 0 ? 1 : 0;
            if (ev.kind === 'kill' || ev.kind === 'hero_slain' || ev.kind === 'building_destroyed') {
                const weight = ev.kind === 'hero_slain' ? 450 : (ev.kind === 'building_destroyed' ? 350 : 180);
                cell.losses[f]++;
                cell.kills[enemy]++;
                cell.damageDealt[enemy] += weight;
                if (typeof ev.unitType === 'number' && cell.topUnitType[f] === -1) {
                    cell.topUnitType[f] = ev.unitType;
                }
            } else {
                cell.damageDealt[f] += 150;
            }
            if (ev.timestampMs > cell.peakTimeMs) {
                cell.peakTimeMs = Math.max(0, Math.round(ev.timestampMs));
            }
        }
    }

    const cells = Array.from(map.values()).sort((a, b) => (a.row - b.row) || (a.col - b.col));
    return { cols, rows, worldWidth, worldHeight, cells };
}

function getHeatmapCellValue(
    cell: CombatHeatmapCell,
    metric: HeatmapMetric,
    scope: HeatmapScope,
    localIdx: 0 | 1,
    oppIdx: 0 | 1,
): number {
    if (metric === 'effectiveness') {
        const pEff = computeCellEffectiveness(cell, localIdx);
        const oEff = computeCellEffectiveness(cell, oppIdx);
        if (scope === 'player') return pEff;
        if (scope === 'opponent') return oEff;
        return pEff - oEff;
    }
    if (metric === 'damage') {
        if (scope === 'player') return cell.damageDealt[localIdx];
        if (scope === 'opponent') return cell.damageDealt[oppIdx];
        return cell.damageDealt[localIdx] + cell.damageDealt[oppIdx];
    }
    if (metric === 'healing') {
        if (scope === 'player') return cell.healingDone[localIdx];
        if (scope === 'opponent') return cell.healingDone[oppIdx];
        return cell.healingDone[localIdx] + cell.healingDone[oppIdx];
    }
    const pNet = cell.kills[localIdx] - cell.losses[localIdx];
    const oNet = cell.kills[oppIdx] - cell.losses[oppIdx];
    if (scope === 'player') return pNet;
    if (scope === 'opponent') return oNet;
    return pNet - oNet;
}

export function buildD3CombatHeatmap(
    summary: MatchAnalyticsSummary,
    localIdx: 0 | 1,
    oppIdx: 0 | 1,
    playerName: string,
    oppName: string,
    replay?: ReplayData | null,
    onJumpToReplay?: (timestampMs: number, x?: number, y?: number) => void,
): HTMLElement {
    const wrap = el('div', 'display:flex;flex-direction:column;gap:10px;');
    wrap.setAttribute('data-d3-chart', 'heatmap');

    const heatmap = extractCombatHeatmapData(summary, replay);
    if (heatmap.cells.length === 0) {
        wrap.appendChild(el(
            'div',
            'padding:36px 12px;text-align:center;color:#94a3b8;font-size:13px;',
            'No spatial combat coordinates recorded for this match.',
        ));
        return wrap;
    }

    let metric: HeatmapMetric = 'effectiveness';
    let scope: HeatmapScope = 'both';
    let pinnedKey: string | null = null;

    const cellMap = new Map<string, CombatHeatmapCell>();
    for (const c of heatmap.cells) {
        cellMap.set(`${c.col}-${c.row}`, c);
    }

    const toolbar = el(
        'div',
        'display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;',
    );

    const metricGroup = el(
        'div',
        'display:inline-flex;flex-wrap:wrap;background:rgba(15,23,42,0.9);border:1px solid rgba(148,163,184,0.22);border-radius:5px;padding:2px;gap:2px;',
    );
    const metricBtns = new Map<HeatmapMetric, HTMLButtonElement>();
    const metricDefs: Array<{ id: HeatmapMetric; label: string }> = [
        { id: 'effectiveness', label: 'Effectiveness' },
        { id: 'damage', label: 'Damage' },
        { id: 'healing', label: 'Healing' },
        { id: 'kd', label: 'Kills / Losses' },
    ];
    for (const def of metricDefs) {
        const btn = el(
            'button',
            'padding:4px 8px;font-size:11px;font-weight:600;border:none;border-radius:4px;cursor:pointer;white-space:nowrap;',
            def.label,
        );
        btn.type = 'button';
        btn.setAttribute('data-heatmap-metric', def.id);
        btn.addEventListener('click', () => {
            metric = def.id;
            renderMatrix();
        });
        metricBtns.set(def.id, btn);
        metricGroup.appendChild(btn);
    }

    const scopeGroup = el(
        'div',
        'display:inline-flex;background:rgba(15,23,42,0.9);border:1px solid rgba(148,163,184,0.22);border-radius:5px;padding:2px;gap:2px;',
    );
    const scopeBtns = new Map<HeatmapScope, HTMLButtonElement>();
    const scopeDefs: Array<{ id: HeatmapScope; label: string }> = [
        { id: 'both', label: 'Both Sides' },
        { id: 'player', label: 'Your Units' },
        { id: 'opponent', label: 'Opponent' },
    ];
    for (const def of scopeDefs) {
        const btn = el(
            'button',
            'padding:4px 8px;font-size:11px;font-weight:600;border:none;border-radius:4px;cursor:pointer;white-space:nowrap;',
            def.label,
        );
        btn.type = 'button';
        btn.setAttribute('data-heatmap-scope', def.id);
        btn.addEventListener('click', () => {
            scope = def.id;
            renderMatrix();
        });
        scopeBtns.set(def.id, btn);
        scopeGroup.appendChild(btn);
    }

    toolbar.appendChild(metricGroup);
    toolbar.appendChild(scopeGroup);
    wrap.appendChild(toolbar);

    const matrixSlot = el('div', 'display:flex;flex-direction:column;gap:8px;');
    wrap.appendChild(matrixSlot);

    const renderMatrix = () => {
        for (const [id, btn] of metricBtns) {
            const active = id === metric;
            btn.style.background = active ? 'rgba(56,189,248,0.22)' : 'transparent';
            btn.style.color = active ? '#f8fafc' : '#94a3b8';
        }
        for (const [id, btn] of scopeBtns) {
            const active = id === scope;
            btn.style.background = active ? 'rgba(56,189,248,0.22)' : 'transparent';
            btn.style.color = active ? '#f8fafc' : '#94a3b8';
        }

        const isDiverging = metric === 'effectiveness' || metric === 'kd';
        const values = heatmap.cells.map((c) => getHeatmapCellValue(c, metric, scope, localIdx, oppIdx));
        const maxAbs = Math.max(1, max(values, (v) => Math.abs(v)) ?? 1);
        const maxPos = Math.max(1, max(values, (v) => Math.max(0, v)) ?? 1);

        let hotspotCell: CombatHeatmapCell = heatmap.cells[0];
        let hotspotMag = -1;
        for (let i = 0; i < heatmap.cells.length; i++) {
            const mag = Math.abs(values[i]);
            if (mag > hotspotMag) {
                hotspotMag = mag;
                hotspotCell = heatmap.cells[i];
            }
        }

        const colorForValue = (val: number): string => {
            if (isDiverging) {
                const divScale = scaleDiverging(
                    interpolateRgbBasis(['#ef4444', '#991b1b', '#1e293b', '#0369a1', '#38bdf8']),
                ).domain([-maxAbs, 0, maxAbs]);
                return divScale(val);
            }
            if (metric === 'healing') {
                const healScale = scaleSequential(
                    interpolateRgbBasis(['#1e293b', '#065f46', '#10b981', '#6ee7b7']),
                ).domain([0, maxPos]);
                return healScale(Math.max(0, val));
            }
            const dmgScale = scaleSequential(
                interpolateRgbBasis(['#1e293b', '#7c2d12', '#ea580c', '#facc15']),
            ).domain([0, maxPos]);
            return dmgScale(Math.max(0, val));
        };

        const width = 660;
        const height = 248;
        const padL = 30;
        const padR = 14;
        const padT = 22;
        const padB = 12;

        const colDomain = Array.from({ length: heatmap.cols }, (_, idx) => idx);
        const rowDomain = Array.from({ length: heatmap.rows }, (_, idx) => idx);

        const xBand = scaleBand<number>()
            .domain(colDomain)
            .range([padL, width - padR])
            .paddingInner(0.08)
            .paddingOuter(0.04);
        const yBand = scaleBand<number>()
            .domain(rowDomain)
            .range([padT, height - padB])
            .paddingInner(0.08)
            .paddingOuter(0.04);

        const svg = svgEl('svg', {
            viewBox: `0 0 ${width} ${height}`,
            width: '100%',
            height: String(height),
            role: 'img',
            'data-d3-mode': `${metric}-${scope}`,
            'aria-label': `D3 unit performance heatmap matrix for ${metric} across ${heatmap.cols} by ${heatmap.rows} battlefield coordinates`,
        });
        svg.style.display = 'block';

        for (const col of colDomain) {
            const label = svgEl('text', {
                x: ((xBand(col) ?? padL) + xBand.bandwidth() / 2).toFixed(1),
                y: 13,
                fill: '#94a3b8',
                'font-size': 9.5,
                'font-weight': 600,
                'text-anchor': 'middle',
                'font-family': 'system-ui, sans-serif',
            });
            label.textContent = String.fromCharCode(65 + col);
            svg.appendChild(label);
        }

        for (const row of rowDomain) {
            const label = svgEl('text', {
                x: padL - 7,
                y: ((yBand(row) ?? padT) + yBand.bandwidth() / 2 + 3.5).toFixed(1),
                fill: '#94a3b8',
                'font-size': 9.5,
                'font-weight': 600,
                'text-anchor': 'end',
                'font-family': 'system-ui, sans-serif',
            });
            label.textContent = String(row + 1);
            svg.appendChild(label);
        }

        const inspector = el(
            'div',
            'display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;padding-top:8px;border-top:1px solid rgba(148,163,184,0.16);font-size:11.5px;color:#cbd5e1;font-variant-numeric:tabular-nums;',
        );
        inspector.setAttribute('data-heatmap-inspector', 'true');
        const inspLeft = el('div', 'display:flex;flex-direction:column;gap:2px;min-width:0;');
        const inspTitle = el('div', 'font-weight:700;color:#f8fafc;');
        const inspMeta = el('div', 'color:#94a3b8;font-size:11px;');
        inspLeft.appendChild(inspTitle);
        inspLeft.appendChild(inspMeta);
        const inspRight = el('div', 'display:flex;align-items:center;gap:10px;flex-wrap:wrap;');
        const inspMetric = el('span', 'font-weight:700;font-size:12.5px;');
        const inspJumpSlot = el('span', 'display:inline-flex;align-items:center;');
        inspRight.appendChild(inspMetric);
        inspRight.appendChild(inspJumpSlot);
        inspector.appendChild(inspLeft);
        inspector.appendChild(inspRight);

        const rectByKey = new Map<string, SVGRectElement>();

        const updateInspector = (cell: CombatHeatmapCell | null, col: number, row: number, isPinned: boolean) => {
            const sector = formatSectorCoord(col, row);
            const wx = cell ? cell.x : Math.round(((col + 0.5) / heatmap.cols) * heatmap.worldWidth);
            const wy = cell ? cell.y : Math.round(((row + 0.5) / heatmap.rows) * heatmap.worldHeight);
            const prefix = isPinned ? `Pinned Sector ${sector}` : `Sector ${sector}`;

            if (!cell) {
                inspTitle.textContent = `${prefix} · (${wx}, ${wy})`;
                inspMeta.textContent = 'No combat engagements recorded in this sector';
                inspMetric.textContent = '0';
                inspMetric.style.color = '#64748b';
                inspJumpSlot.replaceChildren();
                return;
            }

            const val = getHeatmapCellValue(cell, metric, scope, localIdx, oppIdx);
            const pTopId = cell.topUnitType[localIdx];
            const oTopId = cell.topUnitType[oppIdx];
            const topId = scope === 'opponent'
                ? (oTopId >= 0 ? oTopId : pTopId)
                : (pTopId >= 0 ? pTopId : oTopId);
            const topUnitName = topId >= 0 ? (unitTypeNames[topId] || `Unit #${topId}`) : 'Mixed Forces';

            inspTitle.textContent = `${prefix} · (${wx}, ${wy}) · Top Unit: ${topUnitName}`;
            inspMeta.textContent =
                `Damage ${cell.damageDealt[localIdx].toLocaleString('en-US')} vs ${cell.damageDealt[oppIdx].toLocaleString('en-US')} · ` +
                `Healing ${cell.healingDone[localIdx].toLocaleString('en-US')} vs ${cell.healingDone[oppIdx].toLocaleString('en-US')} · ` +
                `Kills ${cell.kills[localIdx]}-${cell.kills[oppIdx]}`;

            if (metric === 'effectiveness') {
                const sign = val > 0 ? '+' : '';
                inspMetric.textContent = `${sign}${val.toLocaleString('en-US')} eff`;
                inspMetric.style.color = val > 0 ? COLOR_PLAYER : (val < 0 ? COLOR_OPPONENT : '#94a3b8');
            } else if (metric === 'damage') {
                inspMetric.textContent = `${val.toLocaleString('en-US')} dmg`;
                inspMetric.style.color = '#fb923c';
            } else if (metric === 'healing') {
                inspMetric.textContent = `${val.toLocaleString('en-US')} HP`;
                inspMetric.style.color = '#34d399';
            } else {
                const sign = val > 0 ? '+' : '';
                inspMetric.textContent = `${sign}${val} net kills`;
                inspMetric.style.color = val > 0 ? COLOR_PLAYER : (val < 0 ? COLOR_OPPONENT : '#94a3b8');
            }

            if (onJumpToReplay && replay) {
                const jumpBtn = el(
                    'button',
                    'padding:4px 9px;font-size:11px;font-weight:700;border-radius:4px;border:1px solid rgba(56,189,248,0.45);background:rgba(56,189,248,0.16);color:#e0f2fe;cursor:pointer;white-space:nowrap;',
                    'Watch Sector',
                );
                jumpBtn.type = 'button';
                jumpBtn.setAttribute('data-heatmap-jump', 'true');
                jumpBtn.addEventListener('click', () => {
                    onJumpToReplay(cell.peakTimeMs, cell.x, cell.y);
                });
                inspJumpSlot.replaceChildren(jumpBtn);
            } else {
                inspJumpSlot.replaceChildren();
            }
        };

        const applyStrokes = (hoverKey: string | null) => {
            for (const [key, rect] of rectByKey) {
                if (key === pinnedKey) {
                    rect.setAttribute('stroke', '#fbbf24');
                    rect.setAttribute('stroke-width', '2');
                } else if (key === hoverKey) {
                    rect.setAttribute('stroke', '#f8fafc');
                    rect.setAttribute('stroke-width', '1.6');
                } else {
                    rect.setAttribute('stroke', 'rgba(148,163,184,0.14)');
                    rect.setAttribute('stroke-width', '0.75');
                }
            }
        };

        const cellW = xBand.bandwidth();
        const cellH = yBand.bandwidth();

        for (const row of rowDomain) {
            for (const col of colDomain) {
                const key = `${col}-${row}`;
                const cell = cellMap.get(key) ?? null;
                const val = cell ? getHeatmapCellValue(cell, metric, scope, localIdx, oppIdx) : 0;
                const hasMetricActivity = cell !== null && (val !== 0 || (metric === 'effectiveness' && (cell.damageDealt[0] + cell.damageDealt[1] + cell.kills[0] + cell.kills[1]) > 0));
                const fill = hasMetricActivity ? colorForValue(val) : 'rgba(15,23,42,0.62)';

                const rect = svgEl('rect', {
                    x: (xBand(col) ?? padL).toFixed(1),
                    y: (yBand(row) ?? padT).toFixed(1),
                    width: cellW.toFixed(1),
                    height: cellH.toFixed(1),
                    rx: 2,
                    fill,
                    stroke: 'rgba(148,163,184,0.14)',
                    'stroke-width': 0.75,
                    'data-heatmap-cell': key,
                    'data-sector': formatSectorCoord(col, row),
                    'data-active': cell ? 'true' : 'false',
                    style: cell ? 'cursor:pointer;transition:opacity 120ms ease;' : 'cursor:default;',
                });

                const title = svgEl('title', {});
                title.textContent = cell
                    ? `Sector ${formatSectorCoord(col, row)} (${cell.x}, ${cell.y}) · ${metric}: ${val.toLocaleString('en-US')}`
                    : `Sector ${formatSectorCoord(col, row)} · No activity`;
                rect.appendChild(title);

                rect.addEventListener('pointerenter', () => {
                    applyStrokes(key);
                    updateInspector(cell, col, row, key === pinnedKey);
                });
                rect.addEventListener('pointerleave', () => {
                    applyStrokes(null);
                    if (pinnedKey && cellMap.has(pinnedKey)) {
                        const pinned = cellMap.get(pinnedKey)!;
                        updateInspector(pinned, pinned.col, pinned.row, true);
                    } else {
                        updateInspector(hotspotCell, hotspotCell.col, hotspotCell.row, false);
                    }
                });
                rect.addEventListener('click', () => {
                    if (!cell) return;
                    pinnedKey = pinnedKey === key ? null : key;
                    applyStrokes(null);
                    if (pinnedKey) {
                        updateInspector(cell, col, row, true);
                    } else {
                        updateInspector(hotspotCell, hotspotCell.col, hotspotCell.row, false);
                    }
                });

                rectByKey.set(key, rect);
                svg.appendChild(rect);
            }
        }

        const legendRow = el(
            'div',
            'display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;font-size:10.5px;color:#94a3b8;font-variant-numeric:tabular-nums;',
        );
        const scaleWrap = el('div', 'display:flex;align-items:center;gap:6px;');
        const minLabel = isDiverging
            ? (scope === 'both' ? `${oppName} (${formatCompact(-maxAbs)})` : `Negative (${formatCompact(-maxAbs)})`)
            : '0';
        const midLabel = isDiverging ? 'Balanced (0)' : formatCompact(Math.round(maxPos / 2));
        const maxLabel = isDiverging
            ? (scope === 'both' ? `${playerName} (+${formatCompact(maxAbs)})` : `Positive (+${formatCompact(maxAbs)})`)
            : formatCompact(maxPos);

        scaleWrap.appendChild(el('span', '', minLabel));
        const rampBar = el('span', 'display:inline-flex;width:130px;height:8px;border-radius:3px;overflow:hidden;border:1px solid rgba(148,163,184,0.2);');
        const steps = 10;
        for (let s = 0; s < steps; s++) {
            const frac = s / (steps - 1);
            const sampleVal = isDiverging ? (-maxAbs + frac * 2 * maxAbs) : (frac * maxPos);
            rampBar.appendChild(el('span', `flex:1;height:100%;background:${colorForValue(sampleVal)};`));
        }
        scaleWrap.appendChild(rampBar);
        scaleWrap.appendChild(el('span', '', maxLabel));

        legendRow.appendChild(scaleWrap);
        legendRow.appendChild(el(
            'span',
            'color:#64748b;',
            `${heatmap.cells.length} active sectors · Mid ${midLabel} · Click a sector to pin`,
        ));

        if (pinnedKey && cellMap.has(pinnedKey)) {
            const pinned = cellMap.get(pinnedKey)!;
            applyStrokes(null);
            updateInspector(pinned, pinned.col, pinned.row, true);
        } else {
            applyStrokes(null);
            updateInspector(hotspotCell, hotspotCell.col, hotspotCell.row, false);
        }

        matrixSlot.replaceChildren(svg, legendRow, inspector);
    };

    renderMatrix();
    return wrap;
}
