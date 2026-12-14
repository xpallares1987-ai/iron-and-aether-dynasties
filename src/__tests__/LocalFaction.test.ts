import { describe, expect, it } from 'vitest';
import { aiDirectorRuns, raceOfFaction } from '../core/FactionSeats';

// Both lockstep peers hold the same absolute seats: faction 0 Humans,
// faction 1 Orcs. Only the seat each client controls differs.
describe('raceOfFaction', () => {
    it('gives the faction 0 race to the host and to solo play', () => {
        expect(raceOfFaction(0, 'Humans', 'Orcs')).toBe('Humans');
    });

    it('gives the faction 1 race to a lockstep guest', () => {
        expect(raceOfFaction(1, 'Humans', 'Orcs')).toBe('Orcs');
    });
});

describe('aiDirectorRuns', () => {
    it('never lets the AI drive a human faction in multiplayer', () => {
        expect(aiDirectorRuns(true)).toBe(false);
    });

    it('keeps the AI opponent in solo play', () => {
        expect(aiDirectorRuns(false)).toBe(true);
    });
});
