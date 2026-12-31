import { readStoredJson, isPlainObject } from '../core/storage';
import type { AchievementMetricsSnapshot } from './AchievementCatalog';

export const CAREER_STATS_STORAGE_SLOT = 'rts_career_stats_v1';

export interface CareerStatsRecord {
    peakKills: number;
    peakGold: number;
    peakWood: number;
    peakStone: number;
    peakFavor: number;
    highestAge: number;
    peakTradeRoutes: number;
    peakShips: number;
    peakSkyCitadels: number;
    peakCovertAgents: number;
    peakPopularity: number;
    peakBoonStacks: number;
    lifetimeKills: number;
    matchesCompleted: number;
    victories: number;
    equippedTitleAchievementId: string | null;
}

export function createEmptyCareerStats(): CareerStatsRecord {
    return {
        peakKills: 0,
        peakGold: 0,
        peakWood: 0,
        peakStone: 0,
        peakFavor: 0,
        highestAge: 1,
        peakTradeRoutes: 0,
        peakShips: 0,
        peakSkyCitadels: 0,
        peakCovertAgents: 0,
        peakPopularity: 0,
        peakBoonStacks: 0,
        lifetimeKills: 0,
        matchesCompleted: 0,
        victories: 0,
        equippedTitleAchievementId: null,
    };
}

function isCareerStatsRecord(v: unknown): v is CareerStatsRecord {
    if (!isPlainObject(v)) return false;
    const numericFields: Array<keyof CareerStatsRecord> = [
        'peakKills',
        'peakGold',
        'peakWood',
        'peakStone',
        'peakFavor',
        'highestAge',
        'peakTradeRoutes',
        'peakShips',
        'peakSkyCitadels',
        'peakCovertAgents',
        'peakPopularity',
        'peakBoonStacks',
        'lifetimeKills',
        'matchesCompleted',
        'victories',
    ];
    for (const field of numericFields) {
        if (typeof v[field] !== 'number' || !Number.isFinite(v[field])) return false;
    }
    return (
        v.equippedTitleAchievementId === null ||
        typeof v.equippedTitleAchievementId === 'string'
    );
}

export function readCareerStats(storageSlot = CAREER_STATS_STORAGE_SLOT): CareerStatsRecord {
    return readStoredJson<CareerStatsRecord>(
        storageSlot,
        createEmptyCareerStats(),
        isCareerStatsRecord,
    );
}

export function writeCareerStats(
    stats: CareerStatsRecord,
    storageSlot = CAREER_STATS_STORAGE_SLOT,
): void {
    try {
        localStorage.setItem(storageSlot, JSON.stringify(stats));
    } catch {
        // Ignore private-mode / quota errors
    }
}

export function clearCareerStats(storageSlot = CAREER_STATS_STORAGE_SLOT): void {
    try {
        localStorage.removeItem(storageSlot);
    } catch {
        // Ignore storage errors
    }
}

/**
 * Converts persisted peak career stats into an `AchievementMetricsSnapshot`
 * so the Hall of Valor can render best-ever progress bars even from the Main Menu.
 */
export function careerStatsToPeakMetrics(stats: CareerStatsRecord): AchievementMetricsSnapshot {
    return {
        kills: stats.peakKills,
        gold: stats.peakGold,
        wood: stats.peakWood,
        stone: stats.peakStone,
        favor: stats.peakFavor,
        age: stats.highestAge,
        tradeRoutes: stats.peakTradeRoutes,
        ships: stats.peakShips,
        skyCitadels: stats.peakSkyCitadels,
        covertAgents: stats.peakCovertAgents,
        popularity: stats.peakPopularity,
        boonStacks: stats.peakBoonStacks,
        gameTime: 0,
    };
}

/**
 * Merges a live match metrics snapshot into career peaks, returning true if any peak increased.
 */
export function mergeLiveMetricsIntoCareer(
    stats: CareerStatsRecord,
    live: AchievementMetricsSnapshot,
): boolean {
    let changed = false;
    const bump = <K extends keyof CareerStatsRecord>(key: K, nextVal: number) => {
        if (nextVal > (stats[key] as number)) {
            stats[key] = nextVal as CareerStatsRecord[K];
            changed = true;
        }
    };

    bump('peakKills', live.kills);
    bump('peakGold', live.gold);
    bump('peakWood', live.wood);
    bump('peakStone', live.stone);
    bump('peakFavor', live.favor);
    bump('highestAge', live.age);
    bump('peakTradeRoutes', live.tradeRoutes);
    bump('peakShips', live.ships);
    bump('peakSkyCitadels', live.skyCitadels);
    bump('peakCovertAgents', live.covertAgents);
    bump('peakPopularity', live.popularity);
    bump('peakBoonStacks', live.boonStacks);

    return changed;
}
