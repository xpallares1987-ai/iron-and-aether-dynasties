import { describe, it, expect, beforeEach } from 'vitest';
import { GarrisonManager } from '../GarrisonManager';
import { UnitType, Garrison, GarrisonedIn } from '../../ecs/Components';

const game = {
    renderManager: { spawnDamageText: () => {} },
    audio: { playSpatial: () => {} },
} as any;
const combatManager = { spawnParticle: () => {} } as any;

const HOST = 900;
const UNITS = [901, 902, 903];

describe('GarrisonManager', () => {
    let gm: GarrisonManager;

    beforeEach(() => {
        gm = new GarrisonManager(game, combatManager);
        Garrison.clear();
        for (const u of UNITS) GarrisonedIn[u] = -1;
    });

    it('lets a watch tower (type 4) hold 2 units and rejects the third', () => {
        UnitType[HOST] = 4;
        expect(gm.garrisonUnit(UNITS[0], HOST)).toBe(true);
        expect(gm.garrisonUnit(UNITS[1], HOST)).toBe(true);
        expect(gm.garrisonUnit(UNITS[2], HOST)).toBe(false);
        expect(Garrison.get(HOST)).toEqual([UNITS[0], UNITS[1]]);
        expect(GarrisonedIn[UNITS[0]]).toBe(HOST);
    });

    it('keeps the guard tower (type 45) at 4 units', () => {
        UnitType[HOST] = 45;
        for (let i = 0; i < 3; i++) expect(gm.garrisonUnit(UNITS[i], HOST)).toBe(true);
        expect(Garrison.get(HOST)!.length).toBe(3);
    });

    it('rejects a building that cannot be garrisoned', () => {
        UnitType[HOST] = 11; // wall
        expect(gm.garrisonUnit(UNITS[0], HOST)).toBe(false);
        expect(Garrison.has(HOST)).toBe(false);
    });
});
