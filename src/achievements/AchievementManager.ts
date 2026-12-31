import { readStoredJson, isPlainObject } from '../core/storage';
import {
    ACHIEVEMENT_BY_ID,
    ACHIEVEMENT_CATALOG,
    resolveValorRank,
    type AchievementDefinition,
    type AchievementMetricsSnapshot,
    type ValorRankDefinition,
} from './AchievementCatalog';
import {
    CAREER_STATS_STORAGE_SLOT,
    careerStatsToPeakMetrics,
    clearCareerStats,
    createEmptyCareerStats,
    mergeLiveMetricsIntoCareer,
    readCareerStats,
    writeCareerStats,
    type CareerStatsRecord,
} from './CareerProgressStore';

export const ACHIEVEMENTS_STORAGE_SLOT = 'rts_achievements_v1';

export interface UnlockedAchievementRecord {
    id: string;
    unlockedAt: number;
    matchTimeSec: number;
}

export interface AchievementProgressEntry {
    definition: AchievementDefinition;
    unlocked: boolean;
    record: UnlockedAchievementRecord | null;
    currentValue: number;
    targetValue: number;
    percent: number;
}

export interface CareerValorSummary {
    valorPoints: number;
    maxValorPoints: number;
    rank: ValorRankDefinition;
    nextRank: ValorRankDefinition | null;
    rankProgressPct: number;
    pointsToNextRank: number;
    unlockedCount: number;
    totalCount: number;
    equippedTitle: string;
    equippedTitleAchievementId: string | null;
    availableTitles: Array<{ achievementId: string; title: string }>;
    stats: Readonly<CareerStatsRecord>;
}

export interface AchievementGameAdapter {
    localPlayerIndex?: number;
    killsBlue?: number;
    killsRed?: number;
    resources?: number;
    wood?: number;
    stone?: number;
    aiResources?: number;
    aiWood?: number;
    aiStone?: number;
    favor?: number;
    gameTime?: number;
    ageManager?: {
        getCurrentAge?(faction: number): number;
    };
    tradeManager?: {
        getActiveRouteCount?(faction: number): number;
    };
    navalManager?: {
        getNavalSummary?(faction: number): { totalShips: number };
    };
    combatManager?: {
        getAerialSummary?(faction: number): { skyCitadelCount: number };
        getCovertOpsSummary?(faction: number): { infiltratorCount: number; saboteurCount: number };
    };
    castleManager?: {
        getStrongholdSummary?(faction: number): { popularity: number };
    };
    boonManager?: {
        getBoonSummary?(faction: number): { totalStacks: number };
    };
}

export type AchievementUnlockListener = (
    achievement: AchievementDefinition,
    record: UnlockedAchievementRecord,
) => void;

export interface AchievementManagerOptions {
    storageSlot?: string;
    careerStorageSlot?: string;
    persist?: boolean;
    catalog?: readonly AchievementDefinition[];
}

function isUnlockedRecordList(v: unknown): v is UnlockedAchievementRecord[] {
    if (!Array.isArray(v)) return false;
    return v.every(
        (item) =>
            isPlainObject(item) &&
            typeof item.id === 'string' &&
            typeof item.unlockedAt === 'number' &&
            typeof item.matchTimeSec === 'number',
    );
}

/**
 * Extracts normalized achievement milestone metrics for the local player
 * without mutating game state or throwing when optional managers are absent.
 */
export function collectAchievementMetrics(game: AchievementGameAdapter): AchievementMetricsSnapshot {
    const localPlayer = game.localPlayerIndex ?? 0;
    const isP2 = localPlayer === 1;

    const kills = Math.max(0, Math.floor((isP2 ? game.killsRed : game.killsBlue) ?? 0));
    const gold = Math.max(0, Math.floor((isP2 ? game.aiResources : game.resources) ?? 0));
    const wood = Math.max(0, Math.floor((isP2 ? game.aiWood : game.wood) ?? 0));
    const stone = Math.max(0, Math.floor((isP2 ? game.aiStone : game.stone) ?? 0));
    const favor = Math.max(0, Math.floor(game.favor ?? 0));
    const gameTime = Math.max(0, game.gameTime ?? 0);

    const age = game.ageManager?.getCurrentAge?.(localPlayer) ?? 1;
    const tradeRoutes = game.tradeManager?.getActiveRouteCount?.(localPlayer) ?? 0;
    const ships = game.navalManager?.getNavalSummary?.(localPlayer)?.totalShips ?? 0;
    const skyCitadels = game.combatManager?.getAerialSummary?.(localPlayer)?.skyCitadelCount ?? 0;
    const covert = game.combatManager?.getCovertOpsSummary?.(localPlayer);
    const covertAgents = covert ? covert.infiltratorCount + covert.saboteurCount : 0;
    const popularity = game.castleManager?.getStrongholdSummary?.(localPlayer)?.popularity ?? 0;
    const boonStacks = game.boonManager?.getBoonSummary?.(localPlayer)?.totalStacks ?? 0;

    return {
        kills,
        gold,
        wood,
        stone,
        favor,
        age,
        tradeRoutes,
        ships,
        skyCitadels,
        covertAgents,
        popularity,
        boonStacks,
        gameTime,
    };
}

/**
 * Tracks in-game achievement milestones, career peak records, Valor rank progression,
 * and unlockable Commander titles with localStorage persistence and live toast listeners.
 */
export class AchievementManager {
    private readonly storageSlot: string;
    private readonly careerStorageSlot: string;
    private readonly persist: boolean;
    private readonly catalog: readonly AchievementDefinition[];
    private readonly unlockedMap = new Map<string, UnlockedAchievementRecord>();
    private readonly listeners = new Set<AchievementUnlockListener>();
    private careerStats: CareerStatsRecord;

    constructor(options: AchievementManagerOptions = {}) {
        this.storageSlot = options.storageSlot ?? ACHIEVEMENTS_STORAGE_SLOT;
        this.careerStorageSlot = options.careerStorageSlot ?? CAREER_STATS_STORAGE_SLOT;
        this.persist = options.persist ?? true;
        this.catalog = options.catalog ?? ACHIEVEMENT_CATALOG;
        this.careerStats = this.persist
            ? readCareerStats(this.careerStorageSlot)
            : createEmptyCareerStats();

        if (this.persist) {
            const saved = readStoredJson<UnlockedAchievementRecord[]>(
                this.storageSlot,
                [],
                isUnlockedRecordList,
            );
            for (const rec of saved) {
                if (this.findDefinition(rec.id)) {
                    this.unlockedMap.set(rec.id, rec);
                }
            }
        }

        // Clear invalid equipped title if its achievement is not unlocked
        if (
            this.careerStats.equippedTitleAchievementId &&
            !this.unlockedMap.has(this.careerStats.equippedTitleAchievementId)
        ) {
            this.careerStats.equippedTitleAchievementId = null;
        }
    }

    public onUnlock(listener: AchievementUnlockListener): () => void {
        this.listeners.add(listener);
        return () => {
            this.listeners.delete(listener);
        };
    }

    public getCatalog(): readonly AchievementDefinition[] {
        return this.catalog;
    }

    public isUnlocked(id: string): boolean {
        return this.unlockedMap.has(id);
    }

    public getUnlockedRecords(): readonly UnlockedAchievementRecord[] {
        return Array.from(this.unlockedMap.values()).sort((a, b) => b.unlockedAt - a.unlockedAt);
    }

    public getProgress(): { unlocked: number; total: number } {
        return {
            unlocked: this.unlockedMap.size,
            total: this.catalog.length,
        };
    }

    public getCareerStats(): Readonly<CareerStatsRecord> {
        return { ...this.careerStats };
    }

    public getValorSummary(): CareerValorSummary {
        let valorPoints = 0;
        let maxValorPoints = 0;
        const availableTitles: Array<{ achievementId: string; title: string }> = [];

        for (const def of this.catalog) {
            maxValorPoints += def.valorPoints;
            if (this.unlockedMap.has(def.id)) {
                valorPoints += def.valorPoints;
                if (def.titleReward) {
                    availableTitles.push({ achievementId: def.id, title: def.titleReward });
                }
            }
        }

        const rankInfo = resolveValorRank(valorPoints);
        let equippedTitle = rankInfo.current.label;
        const eqId = this.careerStats.equippedTitleAchievementId;
        if (eqId && this.unlockedMap.has(eqId)) {
            const eqDef = this.findDefinition(eqId);
            if (eqDef?.titleReward) {
                equippedTitle = eqDef.titleReward;
            }
        }

        return {
            valorPoints,
            maxValorPoints,
            rank: rankInfo.current,
            nextRank: rankInfo.next,
            rankProgressPct: rankInfo.progressPct,
            pointsToNextRank: rankInfo.pointsToNext,
            unlockedCount: this.unlockedMap.size,
            totalCount: this.catalog.length,
            equippedTitle,
            equippedTitleAchievementId: eqId,
            availableTitles,
            stats: this.getCareerStats(),
        };
    }

    public equipTitle(achievementId: string | null): boolean {
        if (achievementId === null) {
            this.careerStats.equippedTitleAchievementId = null;
            this.saveCareerToStorage();
            return true;
        }
        if (!this.unlockedMap.has(achievementId)) return false;
        const def = this.findDefinition(achievementId);
        if (!def?.titleReward) return false;

        this.careerStats.equippedTitleAchievementId = achievementId;
        this.saveCareerToStorage();
        return true;
    }

    public getAchievementProgressList(
        liveGame?: AchievementGameAdapter | null,
    ): AchievementProgressEntry[] {
        const peakMetrics = careerStatsToPeakMetrics(this.careerStats);
        const liveMetrics = liveGame ? collectAchievementMetrics(liveGame) : null;

        return this.catalog.map((def) => {
            const record = this.unlockedMap.get(def.id) ?? null;
            const unlocked = record !== null;
            const peakVal = Math.max(0, def.getCurrentValue(peakMetrics));
            const liveVal = liveMetrics ? Math.max(0, def.getCurrentValue(liveMetrics)) : 0;
            const rawCurrent = Math.max(peakVal, liveVal);
            const currentValue = unlocked ? Math.max(def.targetValue, rawCurrent) : rawCurrent;
            const percent = unlocked
                ? 100
                : Math.min(100, Math.floor((Math.min(currentValue, def.targetValue) / Math.max(1, def.targetValue)) * 100));

            return {
                definition: def,
                unlocked,
                record,
                currentValue,
                targetValue: def.targetValue,
                percent,
            };
        });
    }

    public unlock(id: string, matchTimeSec = 0): AchievementDefinition | null {
        if (this.unlockedMap.has(id)) return null;
        const def = this.findDefinition(id);
        if (!def) return null;

        const record: UnlockedAchievementRecord = {
            id: def.id,
            unlockedAt: Date.now(),
            matchTimeSec: Math.max(0, Math.floor(matchTimeSec)),
        };
        this.unlockedMap.set(def.id, record);
        this.saveToStorage();

        for (const listener of this.listeners) {
            listener(def, record);
        }
        return def;
    }

    public evaluateMetrics(metrics: AchievementMetricsSnapshot): AchievementDefinition[] {
        if (mergeLiveMetricsIntoCareer(this.careerStats, metrics)) {
            this.saveCareerToStorage();
        }
        const newlyUnlocked: AchievementDefinition[] = [];
        for (const def of this.catalog) {
            if (this.unlockedMap.has(def.id)) continue;
            if (def.check(metrics)) {
                const unlocked = this.unlock(def.id, metrics.gameTime);
                if (unlocked) {
                    newlyUnlocked.push(unlocked);
                }
            }
        }
        return newlyUnlocked;
    }

    public evaluate(game: AchievementGameAdapter): AchievementDefinition[] {
        const metrics = collectAchievementMetrics(game);
        return this.evaluateMetrics(metrics);
    }

    public recordMatchResult(summary: { kills: number; gold: number; victory: boolean }): void {
        this.careerStats.matchesCompleted += 1;
        if (summary.victory) {
            this.careerStats.victories += 1;
        }
        const matchKills = Math.max(0, Math.floor(summary.kills));
        const matchGold = Math.max(0, Math.floor(summary.gold));
        this.careerStats.lifetimeKills += matchKills;
        if (matchKills > this.careerStats.peakKills) {
            this.careerStats.peakKills = matchKills;
        }
        if (matchGold > this.careerStats.peakGold) {
            this.careerStats.peakGold = matchGold;
        }
        this.saveCareerToStorage();
    }

    public resetProgress(): void {
        this.unlockedMap.clear();
        this.careerStats = createEmptyCareerStats();
        if (this.persist) {
            try {
                localStorage.removeItem(this.storageSlot);
            } catch {
                // Ignore storage errors in restricted environments
            }
            clearCareerStats(this.careerStorageSlot);
        }
    }

    private findDefinition(id: string): AchievementDefinition | undefined {
        if (this.catalog === ACHIEVEMENT_CATALOG) {
            return ACHIEVEMENT_BY_ID.get(id);
        }
        return this.catalog.find((d) => d.id === id);
    }

    private saveToStorage(): void {
        if (!this.persist) return;
        try {
            localStorage.setItem(
                this.storageSlot,
                JSON.stringify(Array.from(this.unlockedMap.values())),
            );
        } catch {
            // Ignore quota/private-mode storage failures
        }
    }

    private saveCareerToStorage(): void {
        if (!this.persist) return;
        writeCareerStats(this.careerStats, this.careerStorageSlot);
    }
}
