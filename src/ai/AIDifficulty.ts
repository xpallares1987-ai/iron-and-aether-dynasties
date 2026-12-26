export type AIDifficultyLevel = 'Easy' | 'Medium' | 'Hard' | 'Brutal' | 'Endless';

export interface AIDifficultyProfile {
    level: AIDifficultyLevel;
    /** Seconds between high-level macro/tactical decision ticks. */
    decisionIntervalSec: number;
    /** Seconds between combat micro / ability auto-cast decisions. */
    microDelaySec: number;
    /** Multiplier applied to AI resource income (harvest + base trickle). */
    incomeMultiplier: number;
    /** Starting wave index on scenario start. */
    startingWave: number;
    /** Initial wave countdown timer in seconds. */
    initialWaveTimer: number;
    /** Starting bonus upgrades for the AI faction. */
    startingUpgrades: {
        melee: number;
        ranged: number;
        armor: number;
    };
    /** Maximum worker count the AI targets. */
    maxWorkers: number;
    /** Multiplier on wave army size target before launching an attack. */
    waveSizeScale: number;
    /** Seconds between AI scouting dispatches. */
    scoutIntervalSec: number;
    /** Seconds the flanking squad positions before converging. */
    flankPositioningSec: number;
    /** HP ratio threshold below which the AI executes a tactical retreat. */
    retreatHpRatio: number;
    /** Probability per decision tick of rebalancing resources via the market. */
    tradeAggression: number;
}

export const AI_DIFFICULTY_PROFILES: Record<AIDifficultyLevel, AIDifficultyProfile> = {
    Easy: {
        level: 'Easy',
        decisionIntervalSec: 1.75,
        microDelaySec: 1.5,
        incomeMultiplier: 0.75,
        startingWave: 0,
        initialWaveTimer: 75,
        startingUpgrades: { melee: 0, ranged: 0, armor: 0 },
        maxWorkers: 12,
        waveSizeScale: 0.8,
        scoutIntervalSec: 45,
        flankPositioningSec: 20,
        retreatHpRatio: 0.25,
        tradeAggression: 0.08,
    },
    Medium: {
        level: 'Medium',
        decisionIntervalSec: 1.0,
        microDelaySec: 0.6,
        incomeMultiplier: 1.0,
        startingWave: 1,
        initialWaveTimer: 60,
        startingUpgrades: { melee: 0, ranged: 0, armor: 0 },
        maxWorkers: 18,
        waveSizeScale: 1.0,
        scoutIntervalSec: 28,
        flankPositioningSec: 15,
        retreatHpRatio: 0.4,
        tradeAggression: 0.15,
    },
    Hard: {
        level: 'Hard',
        decisionIntervalSec: 0.55,
        microDelaySec: 0.25,
        incomeMultiplier: 1.3,
        startingWave: 3,
        initialWaveTimer: 35,
        startingUpgrades: { melee: 2, ranged: 2, armor: 10 },
        maxWorkers: 24,
        waveSizeScale: 1.2,
        scoutIntervalSec: 18,
        flankPositioningSec: 10,
        retreatHpRatio: 0.5,
        tradeAggression: 0.25,
    },
    Brutal: {
        level: 'Brutal',
        decisionIntervalSec: 0.35,
        microDelaySec: 0.12,
        incomeMultiplier: 1.65,
        startingWave: 4,
        initialWaveTimer: 25,
        startingUpgrades: { melee: 3, ranged: 3, armor: 20 },
        maxWorkers: 28,
        waveSizeScale: 1.45,
        scoutIntervalSec: 12,
        flankPositioningSec: 7,
        retreatHpRatio: 0.55,
        tradeAggression: 0.35,
    },
    Endless: {
        level: 'Endless',
        decisionIntervalSec: 0.75,
        microDelaySec: 0.35,
        incomeMultiplier: 1.25,
        startingWave: 0,
        initialWaveTimer: 45,
        startingUpgrades: { melee: 0, ranged: 0, armor: 0 },
        maxWorkers: 22,
        waveSizeScale: 1.15,
        scoutIntervalSec: 22,
        flankPositioningSec: 12,
        retreatHpRatio: 0.35,
        tradeAggression: 0.2,
    },
};

export function getAIDifficultyProfile(difficulty?: string | null): AIDifficultyProfile {
    if (difficulty && difficulty in AI_DIFFICULTY_PROFILES) {
        return AI_DIFFICULTY_PROFILES[difficulty as AIDifficultyLevel];
    }
    return AI_DIFFICULTY_PROFILES.Medium;
}
