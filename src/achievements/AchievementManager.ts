import { readStoredJson, isPlainObject } from '../core/storage';
import {
    ACHIEVEMENT_BY_ID,
    ACHIEVEMENT_CATALOG,
    type AchievementDefinition,
    type AchievementMetricsSnapshot,
} from './AchievementCatalog';

export const ACHIEVEMENTS_STORAGE_KEY = 'rts_achievements_v1';

export interface UnlockedAchievementRecord {
    id: string;
    unlockedAt: number;
    matchTimeSec: number;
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
    storageKey?: string;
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
 * Tracks in-game achievement milestones, persists unlocked badges in localStorage,
 * and emits real-time unlock events for the AchievementToastHUD.
 */
export class AchievementManager {
    private readonly storageKey: string;
    private readonly persist: boolean;
    private readonly catalog: readonly AchievementDefinition[];
    private readonly unlockedMap = new Map<string, UnlockedAchievementRecord>();
    private readonly listeners = new Set<AchievementUnlockListener>();

    constructor(options: AchievementManagerOptions = {}) {
        this.storageKey = options.storageKey ?? ACHIEVEMENTS_STORAGE_KEY;
        this.persist = options.persist ?? true;
        this.catalog = options.catalog ?? ACHIEVEMENT_CATALOG;

        if (this.persist) {
            const saved = readStoredJson<UnlockedAchievementRecord[]>(
                this.storageKey,
                [],
                isUnlockedRecordList,
            );
            for (const rec of saved) {
                if (this.findDefinition(rec.id)) {
                    this.unlockedMap.set(rec.id, rec);
                }
            }
        }
    }

    public onUnlock(listener: AchievementUnlockListener): () => void {
        this.listeners.add(listener);
        return () => {
            this.listeners.delete(listener);
        };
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

    public resetProgress(): void {
        this.unlockedMap.clear();
        if (this.persist) {
            try {
                localStorage.removeItem(this.storageKey);
            } catch {
                // Ignore storage errors in restricted environments
            }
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
                this.storageKey,
                JSON.stringify(Array.from(this.unlockedMap.values())),
            );
        } catch {
            // Ignore quota/private-mode storage failures
        }
    }
}
