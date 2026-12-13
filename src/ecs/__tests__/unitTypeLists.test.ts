import { describe, it, expect } from 'vitest';
import { UnitTypeId } from '../../core/Constants';
import { PRODUCTION_BUILDING_TYPES } from '../../config/TrainableUnits';
import { PALETTE_CATALOG } from '../../config/CustomScenarioTypes';
import { UnitType } from '../Components';
import {
    STATIC_STRUCTURE_TYPES, TOWN_HALL_TIER, FLYING_UNIT_TYPES, NON_UNIT_TYPES,
    isBuildingType, isFlyingType, isPopulationUnit, isTownHall,
} from '../structureTypes';

const KNOWN_IDS = new Set<number>(Object.values(UnitTypeId));
const nameOf = (id: number) => Object.entries(UnitTypeId).find(([, v]) => v === id)?.[0];

// Every shared type list must name real unit types, so a typo or a renumbering
// can never silently drop (or add) a building, flyer or hall again.
describe.each([
    ['STATIC_STRUCTURE_TYPES', [...STATIC_STRUCTURE_TYPES]],
    ['TOWN_HALL_TIER', [...TOWN_HALL_TIER.keys()]],
    ['FLYING_UNIT_TYPES', [...FLYING_UNIT_TYPES]],
    ['NON_UNIT_TYPES', [...NON_UNIT_TYPES]],
    ['PRODUCTION_BUILDING_TYPES', [...PRODUCTION_BUILDING_TYPES]],
])('%s', (_name, ids) => {
    it('only contains IDs defined in UnitTypeId', () => {
        expect(ids.filter(id => !KNOWN_IDS.has(id))).toEqual([]);
    });
});

describe('type list consistency', () => {
    it('every town hall is a building', () => {
        for (const id of TOWN_HALL_TIER.keys()) expect(isBuildingType(id), nameOf(id)).toBe(true);
    });

    it('every production building is a building', () => {
        for (const id of PRODUCTION_BUILDING_TYPES) expect(isBuildingType(id), nameOf(id)).toBe(true);
    });

    it('no flyer is a building', () => {
        for (const id of FLYING_UNIT_TYPES) expect(isBuildingType(id), nameOf(id)).toBe(false);
    });

    it('buildings, projectiles and loot never count as population', () => {
        for (const id of STATIC_STRUCTURE_TYPES) expect(isPopulationUnit(id)).toBe(false);
        for (const id of NON_UNIT_TYPES) expect(isPopulationUnit(id)).toBe(false);
        expect(isPopulationUnit(UnitTypeId.Fighter)).toBe(true);
        expect(isPopulationUnit(UnitTypeId.Stormwing)).toBe(true);
    });

    it('classifies the types the audit flagged', () => {
        expect(isFlyingType(UnitTypeId.AirTransport)).toBe(true); // C: MovementSystem disagreed on 50
        expect(isFlyingType(UnitTypeId.RimeDrake)).toBe(true);
        expect(isBuildingType(UnitTypeId.Cavalry)).toBe(false);    // C5: 8 was in a building list
        expect(isBuildingType(UnitTypeId.EarthShaker)).toBe(false); // C5: 144 was in a building list
        expect(isTownHall(UnitTypeId.TreeOfEternity)).toBe(true);   // C10
        expect(isBuildingType(UnitTypeId.ArcaneDynamo)).toBe(true);
        expect(isTownHall(UnitTypeId.ArcaneDynamo)).toBe(false);
    });
});

describe('UnitType column', () => {
    it('stores every UnitTypeId without wrapping (generators are 260+)', () => {
        const max = Math.max(...KNOWN_IDS);
        const saved = UnitType[0];
        UnitType[0] = max;
        expect(UnitType[0]).toBe(max);
        UnitType[0] = saved;
    });
});

describe('editor palette', () => {
    it('uses the UnitTypeId of the building or unit it names', () => {
        const expected: Record<string, number> = {
            bld_workshop: UnitTypeId.SiegeWorkshop,
            bld_lumbermill: UnitTypeId.LumberMill,
            bld_altar: UnitTypeId.Altar,
            bld_gate: UnitTypeId.Gate,
            unit_bone_dragon: UnitTypeId.RimeDrake,
        };
        for (const [id, type] of Object.entries(expected)) {
            expect(PALETTE_CATALOG.find(p => p.id === id)?.unitTypeNumber, id).toBe(type);
        }
    });

    it('only references defined unit types', () => {
        const bad = PALETTE_CATALOG.filter(p => p.unitTypeNumber !== undefined && !KNOWN_IDS.has(p.unitTypeNumber));
        expect(bad.map(p => p.id)).toEqual([]);
    });
});
