import { Scenarios, type ScenarioConfig } from '../config/Scenarios';
import type { AIPersonalityId } from '../ai/AIPersonality';
import { isPlainObject, safeParseJson } from '../core/storage';

export type TournamentFaction = 'Humans' | 'Orcs' | 'Undead' | 'NightElves';
export type TournamentDifficulty = 'Easy' | 'Medium' | 'Hard' | 'Brutal';
export type TournamentMatchId = 'sf1' | 'sf2' | 'final';
export type TournamentMatchStatus = 'pending' | 'ready' | 'in_progress' | 'completed';

export interface TournamentMapOption {
    id: string;
    name: string;
    description: string;
}

export const TOURNAMENT_FACTIONS: readonly TournamentFaction[] = [
    'Humans',
    'Orcs',
    'Undead',
    'NightElves',
];

export const TOURNAMENT_FACTION_LABELS: Record<TournamentFaction, { dynasty: string; color: string }> = {
    Humans: { dynasty: 'Iron Concord', color: '#60a5fa' },
    Orcs: { dynasty: 'Ashen Clans', color: '#f97316' },
    Undead: { dynasty: 'Pale Dominion', color: '#c084fc' },
    NightElves: { dynasty: 'Verdant Wardens', color: '#34d399' },
};

export const TOURNAMENT_MAP_OPTIONS: readonly TournamentMapOption[] = [
    { id: 'ai_spectator', name: 'AI Grand War Arena', description: 'Balanced open valley built for AI vs AI clashes' },
    { id: 'skirmish_1v1', name: 'Tournament Skirmish', description: 'Classic symmetric 1v1 competitive battleground' },
    { id: 'siege_citadel', name: 'Dread Citadel Valley', description: 'Fortified central approaches with high stakes' },
    { id: 'archipelago_sirens', name: 'Archipelago of Sirens', description: 'Coastal islands and amphibious assaults' },
];

export interface TournamentMatchSummary {
    durationSecs: number;
    blueKills: number;
    redKills: number;
    method: 'live' | 'simulated';
}

export interface TournamentMatch {
    id: TournamentMatchId;
    round: 1 | 2;
    label: string;
    blueFaction: TournamentFaction | null;
    redFaction: TournamentFaction | null;
    blueSeed: number | null;
    redSeed: number | null;
    status: TournamentMatchStatus;
    winnerFaction: TournamentFaction | null;
    summary: TournamentMatchSummary | null;
}

export interface TournamentConfig {
    difficulty: TournamentDifficulty;
    mapId: string;
    aiPersonality: AIPersonalityId;
    seed?: number;
    shuffle?: boolean;
}

export interface TournamentState {
    id: string;
    createdAt: number;
    seed: number;
    difficulty: TournamentDifficulty;
    mapId: string;
    mapName: string;
    aiPersonality: AIPersonalityId;
    matches: Record<TournamentMatchId, TournamentMatch>;
    activeMatchId: TournamentMatchId | null;
    championFaction: TournamentFaction | null;
    championshipsWon: Partial<Record<TournamentFaction, number>>;
}

const TOURNAMENT_STORAGE_SLOT = 'rts_ai_tournament_v1';

function mulberry32(seed: number): () => number {
    let a = seed >>> 0;
    return () => {
        a |= 0;
        a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

function getStorage(): Storage | null {
    try {
        if (typeof localStorage !== 'undefined') return localStorage;
    } catch {
        // Storage unavailable
    }
    return null;
}

function resolveMapName(mapId: string): string {
    const found = TOURNAMENT_MAP_OPTIONS.find((m) => m.id === mapId);
    if (found) return found.name;
    return Scenarios[mapId]?.name || 'AI Grand War Arena';
}

/**
 * Manages a 4-faction Single-Elimination AI vs AI Championship bracket.
 * Supports watching matches live in Spectator Mode (automatically recording
 * results when the match concludes) as well as deterministic Quick Sim.
 */
export class AITournamentManager {
    private state: TournamentState;

    constructor(initialConfig?: Partial<TournamentConfig>) {
        const loaded = this.loadFromStorage();
        if (loaded && !initialConfig) {
            this.state = loaded;
        } else {
            this.state = this.buildNewState({
                difficulty: initialConfig?.difficulty ?? 'Hard',
                mapId: initialConfig?.mapId ?? 'ai_spectator',
                aiPersonality: initialConfig?.aiPersonality ?? 'balanced',
                seed: initialConfig?.seed,
                shuffle: initialConfig?.shuffle ?? false,
            }, loaded?.championshipsWon ?? {});
            this.saveToStorage();
        }
    }

    public getState(): TournamentState {
        return this.state;
    }

    public getMatch(matchId: TournamentMatchId): TournamentMatch {
        return this.state.matches[matchId];
    }

    public getActiveMatch(): TournamentMatch | null {
        if (!this.state.activeMatchId) return null;
        return this.state.matches[this.state.activeMatchId] ?? null;
    }

    public getNextPlayableMatch(): TournamentMatch | null {
        const order: TournamentMatchId[] = ['sf1', 'sf2', 'final'];
        for (const id of order) {
            const m = this.state.matches[id];
            if (m.status === 'ready' || m.status === 'in_progress') {
                return m;
            }
        }
        return null;
    }

    public createNewBracket(config: TournamentConfig): TournamentState {
        this.state = this.buildNewState(config, this.state.championshipsWon);
        this.saveToStorage();
        return this.state;
    }

    public updateSettings(partial: Partial<Pick<TournamentConfig, 'difficulty' | 'mapId' | 'aiPersonality'>>): void {
        if (partial.difficulty) this.state.difficulty = partial.difficulty;
        if (partial.mapId) {
            this.state.mapId = partial.mapId;
            this.state.mapName = resolveMapName(partial.mapId);
        }
        if (partial.aiPersonality) this.state.aiPersonality = partial.aiPersonality;
        this.saveToStorage();
    }

    /**
     * Marks a ready match as live/in-progress and builds the AI-vs-AI ScenarioConfig
     * payload to pass directly into `game.startGame(scenario)`.
     */
    public prepareLiveMatch(matchId: TournamentMatchId): ScenarioConfig | null {
        const match = this.state.matches[matchId];
        if (!match || !match.blueFaction || !match.redFaction) return null;
        if (match.status === 'completed') return null;

        // Clear any stale in-progress marker on another match
        for (const key of ['sf1', 'sf2', 'final'] as TournamentMatchId[]) {
            if (key !== matchId && this.state.matches[key].status === 'in_progress') {
                this.state.matches[key].status = 'ready';
            }
        }

        match.status = 'in_progress';
        this.state.activeMatchId = matchId;
        this.saveToStorage();

        const base = Scenarios[this.state.mapId] || Scenarios.ai_spectator || Scenarios.skirmish_1v1;
        const cloned: ScenarioConfig = structuredClone(base);
        cloned.id = `tournament_${matchId}_${this.state.id}`;
        cloned.name = `${match.label}: ${match.blueFaction} vs ${match.redFaction}`;
        cloned.subtitle = `AI Championship · ${this.state.mapName} (${this.state.difficulty})`;
        cloned.campaign = 'Skirmish';
        cloned.playerFaction = match.blueFaction;
        cloned.aiFaction = match.redFaction;
        cloned.aiDifficulty = this.state.difficulty;
        cloned.aiPersonality = this.state.aiPersonality;
        cloned.aiVsAI = true;
        cloned.fowEnabled = false;
        return cloned;
    }

    public cancelActiveLiveMatch(): void {
        if (!this.state.activeMatchId) return;
        const active = this.state.matches[this.state.activeMatchId];
        if (active && active.status === 'in_progress') {
            active.status = 'ready';
        }
        this.state.activeMatchId = null;
        this.saveToStorage();
    }

    /**
     * Records a completed match result (from either a live spectator game or Quick Sim)
     * and advances the winner into the Grand Final or crowns the Tournament Champion.
     */
    public recordMatchResult(
        matchId: TournamentMatchId,
        winnerFaction: TournamentFaction,
        summary: TournamentMatchSummary,
    ): TournamentState {
        const match = this.state.matches[matchId];
        if (!match || !match.blueFaction || !match.redFaction) return this.state;
        if (winnerFaction !== match.blueFaction && winnerFaction !== match.redFaction) {
            return this.state;
        }

        match.status = 'completed';
        match.winnerFaction = winnerFaction;
        match.summary = {
            durationSecs: Math.max(1, Math.round(summary.durationSecs)),
            blueKills: Math.max(0, Math.round(summary.blueKills)),
            redKills: Math.max(0, Math.round(summary.redKills)),
            method: summary.method,
        };

        if (this.state.activeMatchId === matchId) {
            this.state.activeMatchId = null;
        }

        const winnerSeed = winnerFaction === match.blueFaction ? match.blueSeed : match.redSeed;

        if (matchId === 'sf1') {
            const finalMatch = this.state.matches.final;
            finalMatch.blueFaction = winnerFaction;
            finalMatch.blueSeed = winnerSeed;
            if (finalMatch.blueFaction && finalMatch.redFaction && finalMatch.status === 'pending') {
                finalMatch.status = 'ready';
            }
        } else if (matchId === 'sf2') {
            const finalMatch = this.state.matches.final;
            finalMatch.redFaction = winnerFaction;
            finalMatch.redSeed = winnerSeed;
            if (finalMatch.blueFaction && finalMatch.redFaction && finalMatch.status === 'pending') {
                finalMatch.status = 'ready';
            }
        } else if (matchId === 'final') {
            this.state.championFaction = winnerFaction;
            this.state.championshipsWon[winnerFaction] = (this.state.championshipsWon[winnerFaction] ?? 0) + 1;
        }

        this.saveToStorage();
        return this.state;
    }

    /**
     * Resolves the currently active live match given the losing faction index from `Game.onGameOver`
     * (0 = Blue lost so Red won, 1 = Red lost so Blue won).
     */
    public resolveActiveMatchFromGameOver(
        losingFaction: number,
        durationSecs: number,
        blueKills: number,
        redKills: number,
    ): TournamentMatch | null {
        const activeId = this.state.activeMatchId;
        if (!activeId) return null;
        const match = this.state.matches[activeId];
        if (!match || !match.blueFaction || !match.redFaction) return null;

        const winnerFaction = losingFaction === 0 ? match.redFaction : match.blueFaction;
        this.recordMatchResult(activeId, winnerFaction, {
            durationSecs,
            blueKills,
            redKills,
            method: 'live',
        });
        return this.state.matches[activeId];
    }

    /**
     * Deterministic quick simulation for a single ready match so players can jump straight
     * to the Grand Final or simulate an entire bracket instantaneously.
     */
    public quickSimulateMatch(matchId: TournamentMatchId): TournamentMatch | null {
        const match = this.state.matches[matchId];
        if (!match || !match.blueFaction || !match.redFaction) return null;
        if (match.status === 'completed') return match;

        const matchSalt = matchId === 'sf1' ? 101 : matchId === 'sf2' ? 202 : 303;
        const rng = mulberry32(this.state.seed ^ (matchSalt * 2654435761));

        // Slight matchup flavor + seeded randomness for lively variety
        const bluePower = 0.45 + rng() * 0.55;
        const redPower = 0.45 + rng() * 0.55;
        const winnerFaction = bluePower >= redPower ? match.blueFaction : match.redFaction;

        const durationSecs = Math.round(210 + rng() * 270);
        const winnerKills = Math.round(28 + rng() * 44);
        const loserKills = Math.max(8, Math.round(winnerKills * (0.45 + rng() * 0.42)));

        this.recordMatchResult(matchId, winnerFaction, {
            durationSecs,
            blueKills: winnerFaction === match.blueFaction ? winnerKills : loserKills,
            redKills: winnerFaction === match.redFaction ? winnerKills : loserKills,
            method: 'simulated',
        });
        return this.state.matches[matchId];
    }

    private buildNewState(
        config: TournamentConfig,
        championshipsWon: Partial<Record<TournamentFaction, number>>,
    ): TournamentState {
        const seed = config.seed !== undefined ? (config.seed >>> 0) : ((Date.now() ^ 0x9e3779b9) >>> 0);
        const factions: TournamentFaction[] = [...TOURNAMENT_FACTIONS];
        if (config.shuffle) {
            const rng = mulberry32(seed);
            for (let i = factions.length - 1; i > 0; i--) {
                const j = Math.floor(rng() * (i + 1));
                const tmp = factions[i];
                factions[i] = factions[j];
                factions[j] = tmp;
            }
        }

        const mapId = config.mapId || 'ai_spectator';
        return {
            id: `trn_${seed.toString(36)}`,
            createdAt: Date.now(),
            seed,
            difficulty: config.difficulty,
            mapId,
            mapName: resolveMapName(mapId),
            aiPersonality: config.aiPersonality,
            matches: {
                sf1: {
                    id: 'sf1',
                    round: 1,
                    label: 'Semifinal 1',
                    blueFaction: factions[0],
                    redFaction: factions[1],
                    blueSeed: 1,
                    redSeed: 4,
                    status: 'ready',
                    winnerFaction: null,
                    summary: null,
                },
                sf2: {
                    id: 'sf2',
                    round: 1,
                    label: 'Semifinal 2',
                    blueFaction: factions[2],
                    redFaction: factions[3],
                    blueSeed: 2,
                    redSeed: 3,
                    status: 'ready',
                    winnerFaction: null,
                    summary: null,
                },
                final: {
                    id: 'final',
                    round: 2,
                    label: 'Grand Final',
                    blueFaction: null,
                    redFaction: null,
                    blueSeed: null,
                    redSeed: null,
                    status: 'pending',
                    winnerFaction: null,
                    summary: null,
                },
            },
            activeMatchId: null,
            championFaction: null,
            championshipsWon: { ...championshipsWon },
        };
    }

    private saveToStorage(): void {
        const storage = getStorage();
        if (!storage) return;
        try {
            storage.setItem(TOURNAMENT_STORAGE_SLOT, JSON.stringify(this.state));
        } catch {
            // Ignore quota errors
        }
    }

    private loadFromStorage(): TournamentState | null {
        const storage = getStorage();
        if (!storage) return null;
        try {
            const raw = storage.getItem(TOURNAMENT_STORAGE_SLOT);
            if (!raw) return null;
            const parsed = safeParseJson(raw, 512 * 1024);
            if (!isPlainObject(parsed) || !isPlainObject(parsed.matches)) return null;
            if (!isPlainObject(parsed.matches.sf1) || !isPlainObject(parsed.matches.sf2) || !isPlainObject(parsed.matches.final)) {
                return null;
            }
            return parsed as unknown as TournamentState;
        } catch {
            return null;
        }
    }
}
