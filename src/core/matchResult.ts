import { readStoredJson, isStringArray, isNumberRecord } from './storage';
import type { MatchAnalyticsSummary } from './MatchAnalytics';
import { syncCampaignCodexUnlocks } from '../codex/CodexProgressStore';

/**
 * What a finished match hands to the UI. Game computes it and stays free of
 * DOM and storage work; main.ts shows the result screen and saves progress.
 */
export interface MatchEndResult {
    outcome: 'Victory' | 'Defeat';
    losingFaction: number;
    endReason?: string | null;
    scenarioId: string | null;
    scenarioSubtitle: string | null;
    /** 1–3 on a victory, 0 on a defeat. */
    stars: number;
    gameTime: number;
    kills: number;
    losses: number;
    wave: number;
    gold: number;
    isWorldConquestBattle: boolean;
    analytics?: MatchAnalyticsSummary;
    replayId?: string;
}

export interface StarInputs {
    scenarioId: string | null;
    gameTime: number;
    losses: number;
    /** Type of the scenario's optional (bonus) objective, if any. */
    bonusObjectiveType: string | null;
    /** True when the map has creep camps and all of them were cleared. */
    allCampsCleared: boolean;
}

/** Star rating of a victory: one for winning, up to two more for the bonus goals. */
export function computeVictoryStars(s: StarInputs): number {
    let stars = 1;
    if (s.scenarioId === 'siege_citadel') {
        if (s.gameTime < 600) stars++; // under 10 minutes
        if (s.losses < 15) stars++;
    } else {
        if (s.bonusObjectiveType === 'ClearCreeps' && s.allCampsCleared) stars++;
        else if (s.gameTime < 480) stars++;
        if (s.losses < 8) stars++;
    }
    return stars;
}

export const COMPLETED_SCENARIOS_KEY = 'rts_completed_scenarios';
export const SCENARIO_STARS_KEY = 'rts_scenario_stars';

/** Marks a won scenario as completed and keeps its best star rating. */
export function recordScenarioVictory(scenarioId: string, stars: number): void {
    const completed: string[] = readStoredJson(COMPLETED_SCENARIOS_KEY, [], isStringArray);
    const starRecord: Record<string, number> = readStoredJson(SCENARIO_STARS_KEY, {}, isNumberRecord);
    if (!completed.includes(scenarioId)) completed.push(scenarioId);
    starRecord[scenarioId] = Math.max(starRecord[scenarioId] || 0, stars);
    try {
        localStorage.setItem(COMPLETED_SCENARIOS_KEY, JSON.stringify(completed));
        localStorage.setItem(SCENARIO_STARS_KEY, JSON.stringify(starRecord));
    } catch (err) {
        console.warn('[matchResult] Could not save scenario progress:', err);
    }
    syncCampaignCodexUnlocks(completed);
}
