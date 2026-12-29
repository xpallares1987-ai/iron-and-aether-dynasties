import type { ReplayCombatEvent, ReplayData } from './ReplayTypes';

export type ReplayHighlightCategory = 'hero' | 'building' | 'battle' | 'objective' | 'morale';

export interface ReplayTimelineMarker {
    id: string;
    timestampMs: number;
    pct: number;
    category: ReplayHighlightCategory;
    label: string;
    summary: string;
    x: number;
    y: number;
    color: string;
    priority: number;
}

const CATEGORY_META: Record<ReplayHighlightCategory, { label: string; color: string }> = {
    hero: { label: 'Hero Slain', color: '#f43f5e' },
    objective: { label: 'Objective', color: '#10b981' },
    building: { label: 'Structure Lost', color: '#f59e0b' },
    battle: { label: 'Major Battle', color: '#ef4444' },
    morale: { label: 'Army Rout', color: '#c084fc' },
};

export function formatHighlightTimestamp(ms: number): string {
    const totalSec = Math.max(0, Math.floor(ms / 1000));
    const m = Math.floor(totalSec / 60);
    const s = totalSec % 60;
    return `${m < 10 ? '0' : ''}${m}:${s < 10 ? '0' : ''}${s}`;
}

function getEffectiveDurationMs(replay: ReplayData): number {
    let maxMs = Math.max(0, (replay.durationSecs || 0) * 1000);
    const events = replay.combatEvents ?? [];
    if (events.length > 0) {
        const lastEv = events[events.length - 1].timestampMs;
        if (lastEv > maxMs) maxMs = lastEv;
    }
    const stats = replay.stats ?? [];
    if (stats.length > 0) {
        const lastStat = stats[stats.length - 1].timestampMs;
        if (lastStat > maxMs) maxMs = lastStat;
    }
    return Math.max(1000, maxMs);
}

interface RawCandidate {
    timestampMs: number;
    category: ReplayHighlightCategory;
    summary: string;
    x: number;
    y: number;
    priority: number;
}

function detectKillBursts(kills: ReplayCombatEvent[]): RawCandidate[] {
    if (kills.length < 3) return [];
    const sorted = [...kills].sort((a, b) => a.timestampMs - b.timestampMs);
    const windowMs = 6000;
    const candidates: RawCandidate[] = [];

    let i = 0;
    while (i < sorted.length) {
        let j = i;
        let sumX = 0;
        let sumY = 0;
        while (j < sorted.length && sorted[j].timestampMs - sorted[i].timestampMs <= windowMs) {
            sumX += sorted[j].x;
            sumY += sorted[j].y;
            j++;
        }
        const count = j - i;
        if (count >= 3) {
            candidates.push({
                timestampMs: sorted[i].timestampMs,
                category: 'battle',
                summary: `Major Battle (${count} casualties)`,
                x: sumX / count,
                y: sumY / count,
                priority: 60 + Math.min(30, count * 3),
            });
            i = j;
        } else {
            i++;
        }
    }
    return candidates;
}

function detectStatsBattleSwings(replay: ReplayData): RawCandidate[] {
    const stats = replay.stats ?? [];
    if (stats.length < 3) return [];

    const candidates: RawCandidate[] = [];
    for (let i = 1; i < stats.length; i++) {
        const prev = stats[i - 1];
        const curr = stats[i];
        const p1Drop = Math.max(0, prev.p1ArmyValue - curr.p1ArmyValue);
        const p2Drop = Math.max(0, prev.p2ArmyValue - curr.p2ArmyValue);
        const combinedDrop = p1Drop + p2Drop;
        if (combinedDrop >= 120) {
            const heavierSide = p1Drop > p2Drop ? 'Blue' : 'Red';
            candidates.push({
                timestampMs: curr.timestampMs,
                category: 'battle',
                summary: `Army Clash (${heavierSide} took heavy losses)`,
                x: 0,
                y: 0,
                priority: 55 + Math.min(25, Math.floor(combinedDrop / 40)),
            });
        }
    }
    return candidates;
}

/**
 * Extracts de-cluttered, clickable timeline highlight markers for the Replay Theater scrubber.
 * Combines explicit combat milestones (hero kills, destroyed structures, objectives, routs),
 * clustered battle bursts, and army-swing fallbacks for older replays.
 */
export function extractReplayHighlights(replay: ReplayData, maxMarkers: number = 24): ReplayTimelineMarker[] {
    const totalMs = getEffectiveDurationMs(replay);
    const events = replay.combatEvents ?? [];
    const candidates: RawCandidate[] = [];
    const kills: ReplayCombatEvent[] = [];

    for (const ev of events) {
        if (ev.kind === 'hero_slain') {
            candidates.push({
                timestampMs: ev.timestampMs,
                category: 'hero',
                summary: ev.summary || 'Hero Slain',
                x: ev.x,
                y: ev.y,
                priority: 100,
            });
        } else if (ev.kind === 'objective' || ev.kind === 'wave_cleared') {
            candidates.push({
                timestampMs: ev.timestampMs,
                category: 'objective',
                summary: ev.summary || 'Objective Reached',
                x: ev.x,
                y: ev.y,
                priority: 85,
            });
        } else if (ev.kind === 'building_destroyed') {
            candidates.push({
                timestampMs: ev.timestampMs,
                category: 'building',
                summary: ev.summary || 'Structure Destroyed',
                x: ev.x,
                y: ev.y,
                priority: 80,
            });
        } else if (ev.kind === 'morale_rout') {
            candidates.push({
                timestampMs: ev.timestampMs,
                category: 'morale',
                summary: ev.summary || 'Formation Routed',
                x: ev.x,
                y: ev.y,
                priority: 70,
            });
        } else if (ev.kind === 'kill') {
            kills.push(ev);
        }
    }

    candidates.push(...detectKillBursts(kills));

    if (candidates.length < 2) {
        candidates.push(...detectStatsBattleSwings(replay));
    }

    if (candidates.length === 0) return [];

    // Greedily pick highest-priority highlights with minimum horizontal separation
    const minGapMs = Math.max(2500, totalMs * 0.025);
    const byPriority = [...candidates].sort((a, b) => (b.priority - a.priority) || (a.timestampMs - b.timestampMs));
    const kept: RawCandidate[] = [];

    for (const cand of byPriority) {
        if (kept.length >= maxMarkers) break;
        const tooClose = kept.some((existing) => Math.abs(existing.timestampMs - cand.timestampMs) < minGapMs);
        if (!tooClose) kept.push(cand);
    }

    kept.sort((a, b) => a.timestampMs - b.timestampMs);

    return kept.map((cand, idx) => {
        const meta = CATEGORY_META[cand.category];
        const clampedMs = Math.max(0, Math.min(totalMs, cand.timestampMs));
        const pct = Math.max(0, Math.min(100, (clampedMs / totalMs) * 100));
        return {
            id: `hl-${idx}-${Math.round(clampedMs)}`,
            timestampMs: clampedMs,
            pct,
            category: cand.category,
            label: meta.label,
            summary: cand.summary,
            x: cand.x,
            y: cand.y,
            color: meta.color,
            priority: cand.priority,
        };
    });
}

/**
 * Finds the previous or next timeline highlight relative to the current playback time.
 * Includes small hysteresis buffers so stepping right after a jump (which applies a 2.5s lead-in)
 * smoothly advances instead of getting stuck on the same marker.
 */
export function findAdjacentHighlight(
    markers: readonly ReplayTimelineMarker[],
    currentMs: number,
    direction: 'prev' | 'next',
): ReplayTimelineMarker | null {
    if (markers.length === 0) return null;
    if (direction === 'next') {
        for (let i = 0; i < markers.length; i++) {
            if (markers[i].timestampMs > currentMs + 3200) {
                return markers[i];
            }
        }
        return null;
    }
    for (let i = markers.length - 1; i >= 0; i--) {
        if (markers[i].timestampMs < currentMs - 3000) {
            return markers[i];
        }
    }
    return null;
}
