export type FactionRace = 'Humans' | 'Orcs' | 'Undead' | 'NightElves';

/**
 * Race of a faction id. Game.playerFaction is faction 0's race and
 * Game.aiFaction faction 1's on every lockstep peer, so the same id names
 * the same race everywhere.
 */
export function raceOfFaction(faction: number, playerFaction: FactionRace, aiFaction: FactionRace): FactionRace {
    return faction === 1 ? aiFaction : playerFaction;
}
