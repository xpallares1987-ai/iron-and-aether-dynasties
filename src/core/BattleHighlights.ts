/**
 * Post-Match Battle Highlights, Chart Turning-Point Pins, and Match Awards Engine.
 *
 * Pure, deterministic extractor that synthesizes decisive battle moments from
 * recorded ReplayCombatEvents and MatchAnalytics time-series samples so players
 * can inspect turning points on charts and jump straight into Replay playback.
 */
import type { MatchAnalyticsSummary } from './MatchAnalytics';
import type { ReplayCombatEvent, ReplayData } from '../replay/ReplayTypes';

export type HighlightCategory =
    | 'hero'
    | 'objective'
    | 'siege'
    | 'combat'
    | 'economy'
    | 'turning_point';

export interface MatchHighlight {
    id: string;
    timestampMs: number;
    timeSec: number;
    category: HighlightCategory;
    title: string;
    detail: string;
    /** 0 = P1, 1 = P2/AI, -1 = mutual clash */
    faction: number;
    importance: number;
    x?: number;
    y?: number;
    hasReplayAnchor: boolean;
    metricHint?: 'economy' | 'army' | 'combat';
}

export interface MatchAward {
    id: string;
    title: string;
    winner: 'player' | 'opponent' | 'tie';
    valueLabel: string;
    detail: string;
}

export interface BattleReportBundle {
    highlights: MatchHighlight[];
    chartPins: Record<'economy' | 'army' | 'combat', MatchHighlight[]>;
    awards: MatchAward[];
}

const MAX_HIGHLIGHTS = 10;
const MAX_PINS_PER_CHART = 4;
const DEDUP_WINDOW_MS = 7500;

function mapEventMeta(ev: ReplayCombatEvent): {
    category: HighlightCategory;
    importance: number;
    metricHint: 'economy' | 'army' | 'combat';
} {
    switch (ev.kind) {
        case 'hero_slain':
            return { category: 'hero', importance: 100, metricHint: 'combat' };
        case 'building_destroyed':
            return { category: 'siege', importance: 88, metricHint: 'combat' };
        case 'objective':
            return { category: 'objective', importance: 82, metricHint: 'economy' };
        case 'wave_cleared':
            return { category: 'turning_point', importance: 76, metricHint: 'army' };
        case 'morale_rout':
            return { category: 'combat', importance: 68, metricHint: 'combat' };
        case 'ability':
            return { category: 'combat', importance: 56, metricHint: 'combat' };
        case 'formation':
            return { category: 'turning_point', importance: 44, metricHint: 'army' };
        default:
            return { category: 'combat', importance: 32, metricHint: 'combat' };
    }
}

function synthesizeAnalyticsHighlights(
    summary: MatchAnalyticsSummary,
    localIdx: 0 | 1,
    hasReplay: boolean,
): MatchHighlight[] {
    const samples = summary.samples;
    if (samples.length < 2) return [];

    const oppIdx: 0 | 1 = localIdx === 0 ? 1 : 0;
    const playerName = localIdx === 0 ? summary.playerLabel : summary.opponentLabel;
    const oppName = localIdx === 0 ? summary.opponentLabel : summary.playerLabel;
    const out: MatchHighlight[] = [];

    // 1. Sharpest combat kill spike (Decisive Clash)
    let bestKillDelta = 0;
    let bestKillIdx = -1;
    for (let i = 1; i < samples.length; i++) {
        const prev = samples[i - 1];
        const cur = samples[i];
        const pDelta = Math.max(0, cur.factions[localIdx].kills - prev.factions[localIdx].kills);
        const oDelta = Math.max(0, cur.factions[oppIdx].kills - prev.factions[oppIdx].kills);
        const combined = pDelta + oDelta;
        if (combined > bestKillDelta) {
            bestKillDelta = combined;
            bestKillIdx = i;
        }
    }
    if (bestKillIdx > 0 && bestKillDelta >= 2) {
        const cur = samples[bestKillIdx];
        const prev = samples[bestKillIdx - 1];
        const pDelta = Math.max(0, cur.factions[localIdx].kills - prev.factions[localIdx].kills);
        const oDelta = Math.max(0, cur.factions[oppIdx].kills - prev.factions[oppIdx].kills);
        const winnerFac = pDelta > oDelta ? localIdx : (oDelta > pDelta ? oppIdx : -1);
        out.push({
            id: `syn-clash-${bestKillIdx}`,
            timestampMs: Math.round(cur.timeSec * 1000),
            timeSec: cur.timeSec,
            category: 'combat',
            title: 'Decisive Battlefield Clash',
            detail: `${pDelta} vs ${oDelta} eliminations in a single exchange`,
            faction: winnerFac,
            importance: 86,
            hasReplayAnchor: hasReplay,
            metricHint: 'combat',
        });
    }

    // 2. Peak Combined Army Surge
    let peakArmyVal = 0;
    let peakArmyIdx = -1;
    for (let i = 0; i < samples.length; i++) {
        const s = samples[i];
        const totalArmy = s.factions[localIdx].armySize + s.factions[oppIdx].armySize;
        if (totalArmy > peakArmyVal) {
            peakArmyVal = totalArmy;
            peakArmyIdx = i;
        }
    }
    if (peakArmyIdx >= 0 && peakArmyVal >= 6) {
        const s = samples[peakArmyIdx];
        const pA = s.factions[localIdx].armySize;
        const oA = s.factions[oppIdx].armySize;
        out.push({
            id: `syn-army-${peakArmyIdx}`,
            timestampMs: Math.round(s.timeSec * 1000),
            timeSec: s.timeSec,
            category: 'turning_point',
            title: 'Peak Force Mobilization',
            detail: `${playerName} ${pA} vs ${oppName} ${oA} active combatants`,
            faction: pA >= oA ? localIdx : oppIdx,
            importance: 72,
            hasReplayAnchor: hasReplay,
            metricHint: 'army',
        });
    }

    // 3. Economy Lead Change or Breakout Surge
    let leadChangeIdx = -1;
    let prevSign = 0;
    let biggestEconSwing = 0;
    let biggestEconSwingIdx = -1;
    for (let i = 1; i < samples.length; i++) {
        const prevDiff = samples[i - 1].factions[localIdx].economy - samples[i - 1].factions[oppIdx].economy;
        const curDiff = samples[i].factions[localIdx].economy - samples[i].factions[oppIdx].economy;
        const sign = curDiff > 120 ? 1 : (curDiff < -120 ? -1 : 0);
        if (prevSign !== 0 && sign !== 0 && sign !== prevSign && leadChangeIdx === -1) {
            leadChangeIdx = i;
        }
        if (sign !== 0) prevSign = sign;

        const swing = Math.abs(curDiff - prevDiff);
        if (swing > biggestEconSwing) {
            biggestEconSwing = swing;
            biggestEconSwingIdx = i;
        }
    }

    const econIdx = leadChangeIdx !== -1 ? leadChangeIdx : biggestEconSwingIdx;
    if (econIdx > 0 && (leadChangeIdx !== -1 || biggestEconSwing >= 250)) {
        const s = samples[econIdx];
        const diff = s.factions[localIdx].economy - s.factions[oppIdx].economy;
        const leaderName = diff >= 0 ? playerName : oppName;
        out.push({
            id: `syn-econ-${econIdx}`,
            timestampMs: Math.round(s.timeSec * 1000),
            timeSec: s.timeSec,
            category: 'economy',
            title: leadChangeIdx !== -1 ? 'Economic Lead Flip' : 'Economy Breakout',
            detail: `${leaderName} ${diff >= 0 ? '+' : ''}${Math.round(Math.abs(diff)).toLocaleString()} resource advantage`,
            faction: diff >= 0 ? localIdx : oppIdx,
            importance: leadChangeIdx !== -1 ? 78 : 66,
            hasReplayAnchor: hasReplay,
            metricHint: 'economy',
        });
    }

    return out;
}

/**
 * Extracts ranked, deduplicated battle highlights ordered chronologically,
 * combining recorded spatial replay combat events with analytics turning points.
 */
export function extractMatchHighlights(
    summary: MatchAnalyticsSummary,
    replay?: ReplayData | null,
    localPlayerIndex: number = 0,
): MatchHighlight[] {
    const localIdx: 0 | 1 = localPlayerIndex === 1 ? 1 : 0;
    const hasReplay = Boolean(replay);
    const candidates: MatchHighlight[] = [];

    if (replay?.combatEvents && replay.combatEvents.length > 0) {
        for (let i = 0; i < replay.combatEvents.length; i++) {
            const ev = replay.combatEvents[i];
            const meta = mapEventMeta(ev);
            candidates.push({
                id: `rep-${i}-${ev.timestampMs}`,
                timestampMs: Math.max(0, Math.round(ev.timestampMs)),
                timeSec: Math.max(0, ev.timestampMs / 1000),
                category: meta.category,
                title: ev.summary || 'Key Engagement',
                detail: ev.detail || (ev.kind === 'hero_slain'
                    ? 'Hero fell in combat'
                    : ev.kind === 'building_destroyed'
                        ? 'Structure razed'
                        : ev.kind === 'objective'
                            ? 'Strategic objective captured'
                            : 'Recorded tactical event'),
                faction: ev.faction,
                importance: meta.importance,
                x: Number.isFinite(ev.x) ? ev.x : undefined,
                y: Number.isFinite(ev.y) ? ev.y : undefined,
                hasReplayAnchor: true,
                metricHint: meta.metricHint,
            });
        }
    }

    candidates.push(...synthesizeAnalyticsHighlights(summary, localIdx, hasReplay));

    if (candidates.length === 0) return [];

    // Rank highest-importance candidates first, deduplicating close same-category clusters
    candidates.sort((a, b) => {
        if (b.importance !== a.importance) return b.importance - a.importance;
        const aSpatial = a.x !== undefined ? 1 : 0;
        const bSpatial = b.x !== undefined ? 1 : 0;
        if (bSpatial !== aSpatial) return bSpatial - aSpatial;
        return a.timestampMs - b.timestampMs;
    });

    const chosen: MatchHighlight[] = [];
    for (const c of candidates) {
        if (chosen.length >= MAX_HIGHLIGHTS) break;
        const duplicate = chosen.some(
            kept => kept.category === c.category && Math.abs(kept.timestampMs - c.timestampMs) <= DEDUP_WINDOW_MS,
        );
        if (!duplicate) {
            chosen.push(c);
        }
    }

    // Present chronologically along the match timeline
    chosen.sort((a, b) => a.timestampMs - b.timestampMs);
    return chosen;
}

/**
 * Selects up to 4 high-impact clickable turning-point pins for each chart metric tab.
 */
export function selectChartPins(
    highlights: readonly MatchHighlight[],
): Record<'economy' | 'army' | 'combat', MatchHighlight[]> {
    const pickFor = (metric: 'economy' | 'army' | 'combat'): MatchHighlight[] => {
        const preferred = highlights.filter(h => h.metricHint === metric);
        const fallback = highlights.filter(h => h.metricHint !== metric);
        const combined = [...preferred, ...fallback]
            .sort((a, b) => {
                const aPref = a.metricHint === metric ? 1 : 0;
                const bPref = b.metricHint === metric ? 1 : 0;
                if (bPref !== aPref) return bPref - aPref;
                return b.importance - a.importance;
            })
            .slice(0, MAX_PINS_PER_CHART);
        return combined.sort((a, b) => a.timestampMs - b.timestampMs);
    };

    return {
        economy: pickFor('economy'),
        army: pickFor('army'),
        combat: pickFor('combat'),
    };
}

/**
 * Computes quantitative post-match battle honors comparing Player vs Opponent.
 */
export function computeMatchAwards(
    summary: MatchAnalyticsSummary,
    localPlayerIndex: number = 0,
): MatchAward[] {
    const localIdx: 0 | 1 = localPlayerIndex === 1 ? 1 : 0;
    const oppIdx: 0 | 1 = localIdx === 0 ? 1 : 0;
    const p = summary.totals[localIdx];
    const o = summary.totals[oppIdx];
    const mins = Math.max(summary.durationSec / 60, 1 / 60);

    const pGathered = Math.round(p.goldGathered + p.woodGathered + p.stoneGathered + p.foodGathered);
    const oGathered = Math.round(o.goldGathered + o.woodGathered + o.stoneGathered + o.foodGathered);
    const pKd = p.unitsLost > 0 ? p.kills / p.unitsLost : p.kills;
    const oKd = o.unitsLost > 0 ? o.kills / o.unitsLost : o.kills;
    const pApm = Math.round(p.commandsIssued / mins);
    const oApm = Math.round(o.commandsIssued / mins);

    const awards: MatchAward[] = [
        {
            id: 'economy',
            title: 'Economy Juggernaut',
            winner: pGathered > oGathered ? 'player' : (oGathered > pGathered ? 'opponent' : 'tie'),
            valueLabel: `${Math.max(pGathered, oGathered).toLocaleString()} res`,
            detail: `${Math.round(pGathered / mins)}/m vs ${Math.round(oGathered / mins)}/m`,
        },
        {
            id: 'efficiency',
            title: 'Combat Efficiency',
            winner: pKd > oKd + 0.01 ? 'player' : (oKd > pKd + 0.01 ? 'opponent' : 'tie'),
            valueLabel: `${Math.max(pKd, oKd).toFixed(2)} K/D`,
            detail: `${p.kills}/${p.unitsLost} vs ${o.kills}/${o.unitsLost}`,
        },
        {
            id: 'army',
            title: 'Peak Force',
            winner: p.peakArmy > o.peakArmy ? 'player' : (o.peakArmy > p.peakArmy ? 'opponent' : 'tie'),
            valueLabel: `${Math.max(p.peakArmy, o.peakArmy)} units`,
            detail: `${p.peakArmy} vs ${o.peakArmy} max fielded`,
        },
        {
            id: 'tempo',
            title: 'Command Tempo',
            winner: pApm > oApm ? 'player' : (oApm > pApm ? 'opponent' : 'tie'),
            valueLabel: `${Math.max(pApm, oApm)} APM`,
            detail: `${p.commandsIssued} vs ${o.commandsIssued} orders`,
        },
    ];

    const objs = summary.objectivesCaptured;
    if (objs && (objs[0] > 0 || objs[1] > 0)) {
        const pObj = objs[localIdx];
        const oObj = objs[oppIdx];
        awards[3] = {
            id: 'objectives',
            title: 'Relic Conqueror',
            winner: pObj > oObj ? 'player' : (oObj > pObj ? 'opponent' : 'tie'),
            valueLabel: `${Math.max(pObj, oObj)} captured`,
            detail: `${pObj} vs ${oObj} strategic sites`,
        };
    }

    return awards;
}

export function buildBattleReportBundle(
    summary: MatchAnalyticsSummary,
    replay?: ReplayData | null,
    localPlayerIndex: number = 0,
): BattleReportBundle {
    const highlights = extractMatchHighlights(summary, replay, localPlayerIndex);
    const chartPins = selectChartPins(highlights);
    const awards = computeMatchAwards(summary, localPlayerIndex);
    return { highlights, chartPins, awards };
}
