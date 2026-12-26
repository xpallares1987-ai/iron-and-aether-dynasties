import type { FormationType } from '../morale/Formations';

export type AIPersonalityId = 'balanced' | 'rusher' | 'boomer' | 'turtle';

export interface AIPersonalityProfile {
    id: AIPersonalityId;
    label: string;
    shortDesc: string;
    /** Multiplier on initial wave timer (lower = earlier attacks). */
    waveTimerScale: number;
    /** Multiplier on wave target army size (lower = smaller, earlier waves). */
    waveSizeScale: number;
    /** Multiplier on target worker cap (higher = heavier eco focus). */
    maxWorkersScale: number;
    /** Additive modifier on desired defensive tower count. */
    towerTargetBonus: number;
    /** Multiplier on tactical retreat HP ratio (lower = fights longer). */
    retreatHpRatioScale: number;
    /** Multiplier on marketplace trade rebalancing frequency. */
    tradeAggressionScale: number;
    /** Preferred fallback assault formation when no hard enemy counter applies. */
    preferredAssaultFormation: FormationType;
    /** Preferred fallback defense formation when no hard enemy counter applies. */
    preferredDefenseFormation: FormationType;
}

export const AI_PERSONALITY_STORAGE_KEY = 'rts_ai_personality';

export const AI_PERSONALITY_PROFILES: Record<AIPersonalityId, AIPersonalityProfile> = {
    balanced: {
        id: 'balanced',
        label: 'Balanced',
        shortDesc: 'Adaptive mix of economy, defense, and timed assaults.',
        waveTimerScale: 1.0,
        waveSizeScale: 1.0,
        maxWorkersScale: 1.0,
        towerTargetBonus: 0,
        retreatHpRatioScale: 1.0,
        tradeAggressionScale: 1.0,
        preferredAssaultFormation: 1, // Wedge
        preferredDefenseFormation: 5, // Square
    },
    rusher: {
        id: 'rusher',
        label: 'Rusher',
        shortDesc: 'Relentless early raids with lean economy and minimal towers.',
        waveTimerScale: 0.6,
        waveSizeScale: 0.65,
        maxWorkersScale: 0.8,
        towerTargetBonus: -1,
        retreatHpRatioScale: 0.72,
        tradeAggressionScale: 0.85,
        preferredAssaultFormation: 1, // Wedge charge
        preferredDefenseFormation: 1, // Aggressive counter-charge
    },
    boomer: {
        id: 'boomer',
        label: 'Boomer',
        shortDesc: 'Expands workers aggressively and unleashes massive late waves.',
        waveTimerScale: 1.35,
        waveSizeScale: 1.35,
        maxWorkersScale: 1.4,
        towerTargetBonus: 0,
        retreatHpRatioScale: 1.2,
        tradeAggressionScale: 1.6,
        preferredAssaultFormation: 2, // Shield Wall to preserve costly armies
        preferredDefenseFormation: 2, // Shield Wall
    },
    turtle: {
        id: 'turtle',
        label: 'Turtle',
        shortDesc: 'Fortifies heavily with extra towers and fights defensively.',
        waveTimerScale: 1.45,
        waveSizeScale: 1.25,
        maxWorkersScale: 1.1,
        towerTargetBonus: 3,
        retreatHpRatioScale: 1.35,
        tradeAggressionScale: 1.15,
        preferredAssaultFormation: 2, // Shield Wall methodical advance
        preferredDefenseFormation: 5, // Square Box
    },
};

export const AI_PERSONALITY_LIST: readonly AIPersonalityProfile[] = [
    AI_PERSONALITY_PROFILES.balanced,
    AI_PERSONALITY_PROFILES.rusher,
    AI_PERSONALITY_PROFILES.boomer,
    AI_PERSONALITY_PROFILES.turtle,
];

export function isAIPersonalityId(value: unknown): value is AIPersonalityId {
    return typeof value === 'string' && value in AI_PERSONALITY_PROFILES;
}

export function getAIPersonalityProfile(id?: string | null): AIPersonalityProfile {
    if (isAIPersonalityId(id)) {
        return AI_PERSONALITY_PROFILES[id];
    }
    return AI_PERSONALITY_PROFILES.balanced;
}

export function loadSavedAIPersonality(storage?: Pick<Storage, 'getItem'> | null): AIPersonalityId {
    try {
        const store = storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
        const saved = store?.getItem(AI_PERSONALITY_STORAGE_KEY);
        return isAIPersonalityId(saved) ? saved : 'balanced';
    } catch {
        return 'balanced';
    }
}

export function saveAIPersonality(id: AIPersonalityId, storage?: Pick<Storage, 'setItem'> | null): void {
    try {
        const store = storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
        store?.setItem(AI_PERSONALITY_STORAGE_KEY, id);
    } catch {
        // Ignore private browsing / storage quota errors
    }
}
