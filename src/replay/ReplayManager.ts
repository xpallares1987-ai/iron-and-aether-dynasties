import { cosmeticRandom } from '../core/DeterministicRandom';
import type { ReplayData, ReplayPlayerInfo } from './ReplayTypes';
import type { NetworkCommand } from '../network/NetworkTypes';
import type { CustomMapData } from '../config/CustomScenarioTypes';
import type { ScenarioConfig } from '../config/Scenarios';

const REPLAY_STORAGE_KEY = 'rts_replays_v1';

/**
 * 2 = seeded and tick-bound: randomSeed is the seed the match really ran
 * with, turn N starts at simulation tick N * LOCKSTEP_TICKS_PER_TURN, and
 * durationSecs is simulated time. Version 1 files stored an unused seed and
 * wall-clock timing, so they cannot reproduce their match.
 */
export const REPLAY_FORMAT_VERSION = 2;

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
            stats: []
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
            timestampMs,
            p1APM,
            p2APM,
            p1ArmyValue: p1ArmyVal,
            p2ArmyValue: p2ArmyVal,
            p1GoldHarvested: p1Gold,
            p2GoldHarvested: p2Gold
        });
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
        try {
            const raw = localStorage.getItem(REPLAY_STORAGE_KEY);
            if (!raw) return [];
            return JSON.parse(raw);
        } catch (e) {
            console.error('[ReplayManager] Error reading replays:', e);
            return [];
        }
    }

    public static saveAllReplays(replays: ReplayData[]): void {
        try {
            localStorage.setItem(REPLAY_STORAGE_KEY, JSON.stringify(replays));
        } catch (e) {
            console.error('[ReplayManager] Error saving replays:', e);
        }
    }

    public saveReplayToCatalog(replay: ReplayData): void {
        const replays = ReplayManager.getAllReplays();
        replays.unshift(replay);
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
        const json = JSON.stringify(replay, null, 2);
        const blob = new Blob([json], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        const sanitized = (replay.title || 'match').toLowerCase().replace(/[^a-z0-9]/g, '_');
        a.download = `${sanitized}_${new Date(replay.dateRecorded).toISOString().slice(0, 10)}.rtsreplay.json`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
    }

    public static importReplayFromJSON(jsonStr: string): ReplayData {
        const data = JSON.parse(jsonStr);
        if (!data.id || !data.turns || !data.players) {
            throw new Error('Invalid RTS replay file structure.');
        }
        const replays = this.getAllReplays();
        // Check if already in list
        const idx = replays.findIndex(r => r.id === data.id);
        if (idx >= 0) replays[idx] = data;
        else replays.unshift(data);
        this.saveAllReplays(replays);
        return data;
    }
}
