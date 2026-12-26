import type { CustomMapData } from '../config/CustomScenarioTypes';
import type { NetworkCommand } from '../network/NetworkTypes';
import type { ScenarioConfig } from '../config/Scenarios';

export interface ReplayPlayerInfo {
    name: string;
    faction: 'Humans' | 'Orcs' | 'Undead' | 'NightElves';
    heroType: number;
    heroName: string;
    color: string;
    isHost: boolean;
}

export interface ReplayTurnEntry {
    turn: number;
    timestampMs: number;
    commands: NetworkCommand[];
}

export interface ReplayChatEntry {
    timestampMs: number;
    senderName: string;
    senderColor: string;
    message: string;
}

export interface ReplayTimeSeriesSample {
    timestampMs: number;
    p1APM: number;
    p2APM: number;
    p1ArmyValue: number;
    p2ArmyValue: number;
    p1GoldHarvested: number;
    p2GoldHarvested: number;
}

export interface ReplayData {
    id: string;
    version: number;
    title: string;
    mapName: string;
    mapSize: { cols: number; rows: number };
    isCustomMap: boolean;
    customMapData?: CustomMapData;
    /** Key into Scenarios for a built-in map (v2+); mapName is only the display name. */
    scenarioId?: string;
    /** Inline scenario for generated matches that have no Scenarios key (v2+). */
    scenarioConfig?: ScenarioConfig;
    /** AI difficulty the match ran with (v2+). */
    aiDifficulty?: 'Easy' | 'Medium' | 'Hard' | 'Brutal' | 'Endless';
    /** Seed the simulation was really seeded with (v2+; unused in v1 files). */
    randomSeed: number;
    dateRecorded: number; // Unix timestamp
    durationSecs: number;
    winnerFaction?: string;
    players: ReplayPlayerInfo[];
    turns: ReplayTurnEntry[];
    chatLog: ReplayChatEntry[];
    stats: ReplayTimeSeriesSample[];
}
