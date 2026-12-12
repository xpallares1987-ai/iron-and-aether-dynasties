import { describe, it, expect, beforeEach } from 'vitest';
import { buildArchetypes, classifyUnitType, infantryWeapon, resetClassificationCache, type ArchetypeId } from '../Models';

describe('infantryWeapon', () => {
    it('maps melee reach to sword or spear', () => {
        expect(infantryWeapon(15, 0)).toBe('sword');
        expect(infantryWeapon(25, 0)).toBe('sword');
        expect(infantryWeapon(30, 0)).toBe('spear');
        expect(infantryWeapon(20, 1)).toBe('spear'); // piercing melee = pikes
    });

    it('maps ranged attacks by damage type', () => {
        expect(infantryWeapon(140, 1)).toBe('bow');
        expect(infantryWeapon(140, 0)).toBe('bow');
        expect(infantryWeapon(160, 2)).toBe('staff');
        expect(infantryWeapon(200, 3)).toBe('musket');
        expect(infantryWeapon(120, 4)).toBe('musket');
    });
});

describe('classifyUnitType', () => {
    beforeEach(() => resetClassificationCache());

    it('keeps projectiles and corpses in 2D', () => {
        expect(classifyUnitType(3, false)).toBeNull();
        expect(classifyUnitType(14, true)).toBeNull();
        expect(classifyUnitType(38, false)).toBeNull();
    });

    it('uses ID sets for buildings, ships and siege', () => {
        expect(classifyUnitType(5, false)).toBe('keep');
        expect(classifyUnitType(4, false, 200, 1)).toBe('tower');
        expect(classifyUnitType(31, false)).toBe('goldMine');
        expect(classifyUnitType(47, false)).toBe('ship');
        expect(classifyUnitType(13, false, 300, 3)).toBe('siege');
    });

    it('gives terrain features static 3D models instead of opaque 2D sprites', () => {
        expect(classifyUnitType(118, false)).toBe('cave');     // Cave Entrance
        expect(classifyUnitType(119, false)).toBe('cave');     // Tunnel Shaft
        expect(classifyUnitType(130, false)).toBe('cliff');
        expect(classifyUnitType(129, false)).toBe('bridge');
        expect(classifyUnitType(120, false)).toBe('crystals'); // Glow Crystals
    });

    it('derives infantry weapons from combat stats', () => {
        expect(classifyUnitType(0, false, 20, 0)).toBe('sword');   // Fighter
        expect(classifyUnitType(2, false, 140, 1)).toBe('bow');    // Archer
        expect(classifyUnitType(12, false, 30, 1)).toBe('spear');  // Pikeman
        expect(classifyUnitType(28, false, 160, 2)).toBe('staff'); // Mage
    });

    it('splits cavalry by reach', () => {
        expect(classifyUnitType(8, false, 25, 0)).toBe('cavalryMelee');
        expect(classifyUnitType(85, false, 150, 1)).toBe('cavalryRanged');
    });

    it('caches per type from the first sighting', () => {
        expect(classifyUnitType(2, false, 140, 1)).toBe('bow');
        expect(classifyUnitType(2, false, 0, 0)).toBe('bow');
    });

    it('lifts mobile units that are airborne but never buildings', () => {
        expect(classifyUnitType(0, true, 20, 0)).toBe('flyer');
        expect(classifyUnitType(0, false)).toBe('sword');
        expect(classifyUnitType(24, false)).toBe('flyer');
        expect(classifyUnitType(4, true)).toBe('tower');
    });
});

describe('buildArchetypes', () => {
    const specs = buildArchetypes();

    it('gives every merged part matching limb and pivot attributes', () => {
        for (const id of Object.keys(specs) as ArchetypeId[]) {
            for (const part of specs[id].parts) {
                const n = part.geometry.getAttribute('position').count;
                expect(part.geometry.getAttribute('aLimb').count, id).toBe(n);
                expect(part.geometry.getAttribute('aPivot').itemSize, id).toBe(3);
            }
        }
    });

    const limbsOf = (id: ArchetypeId) => {
        const set = new Set<number>();
        for (const part of specs[id].parts) {
            const a = part.geometry.getAttribute('aLimb');
            for (let v = 0; v < a.count; v++) set.add(a.getX(v));
        }
        return set;
    };

    it('rigs bipeds with legs, both arms and a head', () => {
        for (const id of ['sword', 'spear', 'bow', 'musket', 'staff'] as ArchetypeId[]) {
            expect(specs[id].rig).toBe('biped');
            expect([...limbsOf(id)].sort()).toEqual([0, 1, 2, 3, 4, 5]);
        }
    });

    it('rigs mounts with leg pairs, a weapon arm and a horse head', () => {
        for (const id of ['cavalryMelee', 'cavalryRanged'] as ArchetypeId[]) {
            expect(specs[id].rig).toBe('mount');
            const l = limbsOf(id);
            for (const want of [1, 2, 3, 5]) expect(l.has(want), `${id} limb ${want}`).toBe(true);
        }
    });

    it('splits flyer wings and keeps buildings static', () => {
        const l = limbsOf('flyer');
        expect(l.has(3) && l.has(4)).toBe(true);
        expect(specs.keep.rig).toBe('static');
        expect([...limbsOf('keep')]).toEqual([0]);
    });

    it('assigns distinct weapon ids to infantry archetypes', () => {
        const w = ['sword', 'spear', 'bow', 'musket', 'staff'].map(id => specs[id as ArchetypeId].weapon);
        expect(new Set(w).size).toBe(5);
    });
});
