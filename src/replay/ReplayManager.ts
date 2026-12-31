import { cosmeticRandom } from '../core/DeterministicRandom';
import { isPlainObject, readStoredJson, safeParseJson } from '../core/storage';
import { isCustomMapData } from '../network/PacketGuard';
import { isSafeColor } from '../network/sanitize';
import { downloadJsonFile } from '../ui/dom';
import type {
    ReplayCombatEvent,
    ReplayData,
    ReplayPlayerInfo,
    ReplayUnitSample,
} from './ReplayTypes';
import type { NetworkCommand } from '../network/NetworkTypes';
import type { CustomMapData } from '../config/CustomScenarioTypes';
import type { ScenarioConfig } from '../config/Scenarios';

const REPLAY_STORAGE_SLOT = 'rts_replays_v1';
const MAX_IMPORT_REPLAY_CHARS = 5 * 1024 * 1024;
const ALLOWED_REPLAY_FACTIONS = new Set(['Humans', 'Orcs', 'Undead', 'NightElves']);
const ALLOWED_REPLAY_DIFFICULTIES = new Set(['Easy', 'Medium', 'Hard', 'Brutal', 'Endless']);

function isStoredReplayList(v: unknown): v is ReplayData[] {
    return (
        Array.isArray(v) &&
        v.every(
            (item) =>
                isPlainObject(item) &&
                typeof item.id === 'string' &&
                Array.isArray(item.turns) &&
                Array.isArray(item.players),
        )
    );
}

/** Bounded log caps so long skirmishes stay within browser storage & file size budgets. */
export const MAX_MOVEMENT_SNAPSHOTS = 600;
export const MAX_COMBAT_EVENTS = 1500;

/**
 * 2 = seeded and tick-bound: randomSeed is the seed the match really ran
 * with, turn N starts at simulation tick N * LOCKSTEP_TICKS_PER_TURN, and
 * durationSecs is simulated time.
 * 3 = adds periodic unit movement snapshots (position, heading, HP, formation)
 * and timestamped combat/formation/morale event records alongside lockstep turns.
 */
export const REPLAY_FORMAT_VERSION = 3;

export class ReplayManager {
    public isRecording: boolean = false;
    public currentReplay: ReplayData | null = null;

    private actionCountP1: number = 0;
    private actionCountP2: number = 0;
    private startTime: number = 0;

    /**
     * Start recording a new match session.
     */
    public startRecording(options: {
        title: string;
        mapName: string;
        mapSize: { cols: number; rows: number };
        isCustomMap: boolean;
        customMapData?: CustomMapData;
        scenarioId?: string;
        scenarioConfig?: ScenarioConfig;
        aiDifficulty?: 'Easy' | 'Medium' | 'Hard' | 'Brutal' | 'Endless';
        randomSeed: number;
        players: ReplayPlayerInfo[];
    }) {
        this.isRecording = true;
        this.startTime = Date.now();
        this.actionCountP1 = 0;
        this.actionCountP2 = 0;

        this.currentReplay = {
            id: 'rep_' + Date.now() + '_' + cosmeticRandom().toString(36).substring(2, 7),
            version: REPLAY_FORMAT_VERSION,
            title: options.title,
            mapName: options.mapName,
            mapSize: options.mapSize,
            isCustomMap: options.isCustomMap,
            customMapData: options.customMapData ? JSON.parse(JSON.stringify(options.customMapData)) : undefined,
            scenarioId: options.scenarioId,
            scenarioConfig: options.scenarioConfig ? JSON.parse(JSON.stringify(options.scenarioConfig)) : undefined,
            aiDifficulty: options.aiDifficulty,
            randomSeed: options.randomSeed,
            dateRecorded: Date.now(),
            durationSecs: 0,
            players: options.players,
            turns: [],
            chatLog: [],
            stats: [],
            movementSnapshots: [],
            combatEvents: [],
        };
    }

    /**
     * Record a lockstep turn containing executed commands.
     */
    public recordTurn(turn: number, commands: NetworkCommand[], timestampMs: number) {
        if (!this.isRecording || !this.currentReplay) return;

        if (commands.length > 0) {
            this.currentReplay.turns.push({
                turn,
                timestampMs,
                commands: JSON.parse(JSON.stringify(commands))
            });

            for (const cmd of commands) {
                if (cmd.playerIndex === 0) this.actionCountP1++;
                else if (cmd.playerIndex === 1) this.actionCountP2++;
            }
        }
    }

    /**
     * Record a periodic snapshot of active mobile/combat units (positions, heading, HP, formation).
     * Automatically thins older samples if the buffer exceeds MAX_MOVEMENT_SNAPSHOTS.
     */
    public recordMovementSnapshot(timestampMs: number, turn: number, units: ReplayUnitSample[]): void {
        if (!this.isRecording || !this.currentReplay) return;
        const list = (this.currentReplay.movementSnapshots ??= []);
        if (list.length >= MAX_MOVEMENT_SNAPSHOTS) {
            // Deterministically thin every other earlier frame to keep timeline coverage
            const thinned = list.filter((_, idx) => idx % 2 === 0);
            list.length = 0;
            list.push(...thinned);
        }
        list.push({
            timestampMs: Math.round(timestampMs),
            turn,
            units: units.map(u => ({
                id: u.id,
                f: u.f,
                t: u.t,
                x: Math.round(u.x),
                y: Math.round(u.y),
                a: Math.round(u.a * 10) / 10,
                hp: Math.max(0, Math.min(100, Math.round(u.hp))),
                fm: u.fm,
            })),
        });
    }

    /**
     * Record a tactical combat, formation, ability, or morale event.
     */
    public recordCombatEvent(event: ReplayCombatEvent): void {
        if (!this.isRecording || !this.currentReplay) return;
        const events = (this.currentReplay.combatEvents ??= []);
        if (events.length >= MAX_COMBAT_EVENTS) {
            // Keep major events (heroes, buildings, waves, formations) when trimming
            const trimIdx = events.findIndex(e => e.kind === 'kill');
            if (trimIdx >= 0) events.splice(trimIdx, 1);
            else events.shift();
        }
        events.push({
            ...event,
            timestampMs: Math.round(event.timestampMs),
            x: Math.round(event.x),
            y: Math.round(event.y),
        });
    }

    /**
     * Record a chat message during the match.
     */
    public recordChat(senderName: string, senderColor: string, message: string, timestampMs: number) {
        if (!this.isRecording || !this.currentReplay) return;
        this.currentReplay.chatLog.push({
            timestampMs,
            senderName,
            senderColor,
            message
        });
    }

    /**
     * Record periodical stats sample (e.g. every 5 seconds).
     */
    public recordStatsSample(timestampMs: number, p1ArmyVal: number, p2ArmyVal: number, p1Gold: number, p2Gold: number) {
        if (!this.isRecording || !this.currentReplay) return;

        const minutes = Math.max(1 / 60, timestampMs / 60000);
        const p1APM = Math.round((this.actionCountP1 / minutes));
        const p2APM = Math.round((this.actionCountP2 / minutes));

        this.currentReplay.stats.push({
            timestampMs: Math.round(timestampMs),
            p1APM,
            p2APM,
            p1ArmyValue: Math.round(p1ArmyVal),
            p2ArmyValue: Math.round(p2ArmyVal),
            p1GoldHarvested: Math.round(p1Gold),
            p2GoldHarvested: Math.round(p2Gold)
        });
    }

    /**
     * Returns a downloadable deep clone of the in-progress recording without
     * stopping or mutating the active match recording.
     */
    public createLiveSnapshot(simulatedSecs: number): ReplayData | null {
        if (!this.isRecording || !this.currentReplay) return null;
        const copy: ReplayData = JSON.parse(JSON.stringify(this.currentReplay));
        copy.durationSecs = Math.max(1, Math.ceil(simulatedSecs));
        return copy;
    }

    /**
     * Finalize and save recording.
     */
    public stopRecording(winnerFaction?: string, simulatedSecs?: number): ReplayData | null {
        if (!this.isRecording || !this.currentReplay) return null;
        this.isRecording = false;

        // Prefer simulated time: wall-clock time also counts pauses and
        // speed changes, so it would not match the replay's timeline.
        const elapsedSecs = simulatedSecs !== undefined
            ? Math.ceil(simulatedSecs)
            : Math.round((Date.now() - this.startTime) / 1000);
        this.currentReplay.durationSecs = Math.max(1, elapsedSecs);
        this.currentReplay.winnerFaction = winnerFaction;

        const finishedReplay = this.currentReplay;
        this.saveReplayToCatalog(finishedReplay);
        this.currentReplay = null;
        return finishedReplay;
    }

    /** Drops an in-progress recording without saving it (match abandoned, replay started). */
    public cancelRecording(): void {
        this.isRecording = false;
        this.currentReplay = null;
    }

    // --- REPLAY CATALOG (LOCALSTORAGE & FILES) ---

    public static getAllReplays(): ReplayData[] {
        return readStoredJson<ReplayData[]>(REPLAY_STORAGE_SLOT, [], isStoredReplayList);
    }

    public static saveAllReplays(replays: ReplayData[]): void {
        try {
            localStorage.setItem(REPLAY_STORAGE_SLOT, JSON.stringify(replays));
        } catch (e) {
            // If storage quota is tight, trim oldest movement snapshots first before failing
            try {
                const compact = replays.slice(0, 15).map((r, idx) =>
                    idx >= 5 ? { ...r, movementSnapshots: r.movementSnapshots?.filter((_, k) => k % 4 === 0) } : r
                );
                localStorage.setItem(REPLAY_STORAGE_SLOT, JSON.stringify(compact));
            } catch (e2) {
                console.error('[ReplayManager] Error saving replays:', e, e2);
            }
        }
    }

    public saveReplayToCatalog(replay: ReplayData): void {
        const replays = ReplayManager.getAllReplays();
        const existing = replays.findIndex(r => r.id === replay.id);
        if (existing >= 0) replays[existing] = replay;
        else replays.unshift(replay);
        // Keep last 30 replays in storage to prevent quota limits
        if (replays.length > 30) replays.pop();
        ReplayManager.saveAllReplays(replays);
    }

    public static getReplay(id: string): ReplayData | null {
        const replays = this.getAllReplays();
        return replays.find(r => r.id === id) || null;
    }

    public static deleteReplay(id: string): boolean {
        const replays = this.getAllReplays();
        const filtered = replays.filter(r => r.id !== id);
        if (filtered.length !== replays.length) {
            this.saveAllReplays(filtered);
            return true;
        }
        return false;
    }

    public static downloadReplayFile(replay: ReplayData): void {
        const datePart = Number.isFinite(replay.dateRecorded)
            ? new Date(replay.dateRecorded).toISOString().slice(0, 10)
            : new Date().toISOString().slice(0, 10);
        downloadJsonFile(replay, `${replay.title || 'match'}_${datePart}`, '.rtsreplay.json', 'match');
    }

    public static importReplayFromJSON(jsonStr: string): ReplayData {
        if (typeof jsonStr !== 'string' || jsonStr.length > MAX_IMPORT_REPLAY_CHARS) {
            throw new Error('Replay file is too large to import.');
        }
        let data: unknown;
        try {
            data = safeParseJson(jsonStr, MAX_IMPORT_REPLAY_CHARS);
        } catch {
            throw new Error('File is not valid JSON.');
        }
        if (!isPlainObject(data)) {
            throw new Error('Invalid RTS replay file structure.');
        }
        const rec = data;
        if (
            typeof rec.id !== 'string' || rec.id.trim().length === 0 ||
            !Array.isArray(rec.turns) ||
            !Array.isArray(rec.players)
        ) {
            throw new Error('Replay is missing required id, turns, or players arrays.');
        }
        if (rec.movementSnapshots !== undefined && !Array.isArray(rec.movementSnapshots)) {
            throw new Error('Replay movementSnapshots must be an array.');
        }
        if (rec.combatEvents !== undefined && !Array.isArray(rec.combatEvents)) {
            throw new Error('Replay combatEvents must be an array.');
        }
        if (rec.customMapData !== undefined && !isCustomMapData(rec.customMapData)) {
            throw new Error('Replay contains invalid custom map data.');
        }

        const sanitizedPlayers: ReplayPlayerInfo[] = rec.players
            .filter(isPlainObject)
            .slice(0, 8)
            .map((p) => {
                const rawFaction = typeof p.faction === 'string' && ALLOWED_REPLAY_FACTIONS.has(p.faction)
                    ? (p.faction as ReplayPlayerInfo['faction'])
                    : 'Humans';
                const rawColor = typeof p.color === 'string' && isSafeColor(p.color) ? p.color : '#3b82f6';
                return {
                    name: typeof p.name === 'string' && p.name.trim() ? p.name.trim().slice(0, 60) : 'Commander',
                    faction: rawFaction,
                    heroType: typeof p.heroType === 'number' && Number.isFinite(p.heroType) ? Math.floor(p.heroType) : 0,
                    heroName: typeof p.heroName === 'string' && p.heroName.trim() ? p.heroName.trim().slice(0, 60) : 'Hero',
                    color: rawColor,
                    isHost: Boolean(p.isHost),
                };
            });

        const sanitizedChatLog = Array.isArray(rec.chatLog)
            ? rec.chatLog
                .filter(isPlainObject)
                .slice(0, 500)
                .map((c) => ({
                    timestampMs: typeof c.timestampMs === 'number' && Number.isFinite(c.timestampMs) ? Math.max(0, c.timestampMs) : 0,
                    senderName: typeof c.senderName === 'string' ? c.senderName.slice(0, 60) : 'Player',
                    senderColor: typeof c.senderColor === 'string' && isSafeColor(c.senderColor) ? c.senderColor : '#e2e8f0',
                    message: typeof c.message === 'string' ? c.message.slice(0, 400) : '',
                }))
            : [];

        const rawMapSize = isPlainObject(rec.mapSize) ? rec.mapSize : null;
        const cols = rawMapSize && typeof rawMapSize.cols === 'number' && Number.isFinite(rawMapSize.cols)
            ? Math.max(16, Math.min(512, Math.floor(rawMapSize.cols)))
            : 120;
        const rows = rawMapSize && typeof rawMapSize.rows === 'number' && Number.isFinite(rawMapSize.rows)
            ? Math.max(16, Math.min(512, Math.floor(rawMapSize.rows)))
            : 120;

        const normalized: ReplayData = {
            id: rec.id.trim().slice(0, 120),
            version: typeof rec.version === 'number' && Number.isFinite(rec.version) ? rec.version : REPLAY_FORMAT_VERSION,
            title: typeof rec.title === 'string' && rec.title.trim() ? rec.title.trim().slice(0, 120) : 'Imported Match',
            mapName: typeof rec.mapName === 'string' && rec.mapName.trim() ? rec.mapName.trim().slice(0, 120) : 'Skirmish Map',
            mapSize: { cols, rows },
            isCustomMap: Boolean(rec.isCustomMap),
            ...(rec.customMapData !== undefined ? { customMapData: rec.customMapData as CustomMapData } : {}),
            ...(typeof rec.scenarioId === 'string' && rec.scenarioId.trim() ? { scenarioId: rec.scenarioId.trim().slice(0, 80) } : {}),
            ...(isPlainObject(rec.scenarioConfig) ? { scenarioConfig: rec.scenarioConfig as unknown as ScenarioConfig } : {}),
            ...(typeof rec.aiDifficulty === 'string' && ALLOWED_REPLAY_DIFFICULTIES.has(rec.aiDifficulty)
                ? { aiDifficulty: rec.aiDifficulty as ReplayData['aiDifficulty'] }
                : {}),
            randomSeed: typeof rec.randomSeed === 'number' && Number.isFinite(rec.randomSeed) ? rec.randomSeed : 1,
            dateRecorded: typeof rec.dateRecorded === 'number' && Number.isFinite(rec.dateRecorded) ? rec.dateRecorded : Date.now(),
            durationSecs: typeof rec.durationSecs === 'number' && Number.isFinite(rec.durationSecs) && rec.durationSecs > 0 ? rec.durationSecs : 1,
            ...(typeof rec.winnerFaction === 'string' && rec.winnerFaction.trim() ? { winnerFaction: rec.winnerFaction.trim().slice(0, 60) } : {}),
            players: sanitizedPlayers,
            turns: rec.turns as ReplayData['turns'],
            chatLog: sanitizedChatLog,
            stats: Array.isArray(rec.stats) ? (rec.stats as ReplayData['stats']) : [],
            movementSnapshots: Array.isArray(rec.movementSnapshots)
                ? (rec.movementSnapshots.slice(0, MAX_MOVEMENT_SNAPSHOTS) as ReplayData['movementSnapshots'])
                : [],
            combatEvents: Array.isArray(rec.combatEvents)
                ? (rec.combatEvents.slice(0, MAX_COMBAT_EVENTS) as ReplayData['combatEvents'])
                : [],
        };

        const replays = this.getAllReplays();
        const idx = replays.findIndex(r => r.id === normalized.id);
        if (idx >= 0) replays[idx] = normalized;
        else replays.unshift(normalized);
        this.saveAllReplays(replays);
        return normalized;
    }
}
