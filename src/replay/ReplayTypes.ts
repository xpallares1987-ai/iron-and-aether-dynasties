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

/** Compact sampled state of a single active unit at a movement keyframe. */
export interface ReplayUnitSample {
    id: number;
    /** Faction index (0 = P1, 1 = P2/AI, 2+ = neutral/other). */
    f: number;
    /** UnitType enum value. */
    t: number;
    x: number;
    y: number;
    /** Facing angle rounded to tenths of a radian. */
    a: number;
    /** Remaining HP percentage (0..100). */
    hp: number;
    /** Active FormationType (0..5). */
    fm: number;
}

export interface ReplayMovementSnapshot {
    timestampMs: number;
    turn: number;
    units: ReplayUnitSample[];
}

export type ReplayCombatEventKind =
    | 'kill'
    | 'building_destroyed'
    | 'hero_slain'
    | 'formation'
    | 'ability'
    | 'morale_rout'
    | 'wave_cleared'
    | 'objective';

export interface ReplayCombatEvent {
    timestampMs: number;
    turn: number;
    kind: ReplayCombatEventKind;
    faction: number;
    x: number;
    y: number;
    summary: string;
    unitType?: number;
    formation?: number;
    detail?: string;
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
    /** Periodic snapshots of unit positions, headings, HP, and formations (v3+). */
    movementSnapshots?: ReplayMovementSnapshot[];
    /** Timestamped tactical combat, formation, ability, and morale events (v3+). */
    combatEvents?: ReplayCombatEvent[];
}
