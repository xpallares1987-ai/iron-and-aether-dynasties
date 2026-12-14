export type FactionRace = 'Humans' | 'Orcs' | 'Undead' | 'NightElves';

/**
 * Race of a faction id. Game.playerFaction is faction 0's race and
 * Game.aiFaction faction 1's on every lockstep peer, so the same id names
 * the same race everywhere.
 */
export function raceOfFaction(faction: number, playerFaction: FactionRace, aiFaction: FactionRace): FactionRace {
    return faction === 1 ? aiFaction : playerFaction;
}

/**
 * Whether an AI director may drive a faction. In multiplayer both factions
 * are human (host = 0, guest = 1) on every peer, so no director runs there:
 * it would spend the guest's resources and order the guest's units. Solo
 * play keeps the faction 1 director (and the faction 0 one in AI-vs-AI).
 */
export function aiDirectorRuns(isMultiplayer: boolean): boolean {
    return !isMultiplayer;
}
