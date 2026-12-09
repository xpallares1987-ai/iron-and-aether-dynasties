import type { CustomMapData } from '../config/CustomScenarioTypes';
import type { NetworkCommand } from '../network/NetworkTypes';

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
    randomSeed: number;
    dateRecorded: number; // Unix timestamp
    durationSecs: number;
    winnerFaction?: string;
    players: ReplayPlayerInfo[];
    turns: ReplayTurnEntry[];
    chatLog: ReplayChatEntry[];
    stats: ReplayTimeSeriesSample[];
}
