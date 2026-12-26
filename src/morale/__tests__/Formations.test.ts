import { beforeEach, describe, expect, it } from 'vitest';
import {
    computeAttackAngleDiff,
    computeFormationOffsets,
    FORMATION_DEFS,
    getFormationCombatModifiers,
    getFormationSpeedMultiplier,
    getPhalanxAntiCavalryMultiplier,
} from '../Formations';
import { calculateDamage } from '../../combat/DamageCalculator';
import {
    Flying,
    GarrisonedIn,
    GlobalCelestialState,
    MoraleState,
    PetCompanionState,
    Transform,
    UnitType,
} from '../../ecs/Components';

describe('Tactical Formations', () => {
    beforeEach(() => {
        GlobalCelestialState.currentEvent = 'None';
        GlobalCelestialState.isDay = false;
        MoraleState.formationType.fill(0);
        MoraleState.facingAngle.fill(0);
        UnitType.fill(0);
        Transform.x.fill(0);
        Transform.y.fill(0);
        Transform.z.fill(0);
        Flying.fill(0);
        GarrisonedIn.fill(-1);
        PetCompanionState.isMounted.fill(0);
    });

    it('defines all 6 formations with distinct speed multipliers', () => {
        expect(FORMATION_DEFS).toHaveLength(6);
        expect(getFormationSpeedMultiplier(0)).toBe(1.0);  // Standard Line
        expect(getFormationSpeedMultiplier(1)).toBe(1.35); // Wedge charge
        expect(getFormationSpeedMultiplier(2)).toBe(0.7);  // Shield Wall
        expect(getFormationSpeedMultiplier(3)).toBe(0.85); // Phalanx
        expect(getFormationSpeedMultiplier(4)).toBe(1.15); // Loose Skirmish
        expect(getFormationSpeedMultiplier(5)).toBe(0.3);  // Square Box
    });

    it('builds a symmetric Wedge pointing along facingAngle and rotates cleanly by 90 degrees', () => {
        const ids = [1, 2, 3, 4, 5, 6];
        const east = computeFormationOffsets(ids, 1, 0);
        // Apex (index 0) leads furthest along +X and is centered on Y=0
        expect(east[0].offsetX).toBeGreaterThan(east[1].offsetX);
        expect(east[1].offsetX).toBeGreaterThan(east[3].offsetX);
        expect(east[0].offsetY).toBeCloseTo(0, 5);
        // Second rank (2 units) is symmetric across Y=0
        expect(east[1].offsetY).toBeCloseTo(-east[2].offsetY, 5);

        // Rotate 90 degrees (+PI/2): apex now leads along +Y and centers on X=0
        const south = computeFormationOffsets(ids, 1, Math.PI / 2);
        expect(south[0].offsetY).toBeCloseTo(east[0].offsetX, 4);
        expect(south[0].offsetX).toBeCloseTo(0, 4);
    });

    it('places melee units ahead of ranged units in Standard Line', () => {
        // IDs 10..13 are archers (type 2), IDs 20..23 are fighters (type 0)
        const ids = [10, 11, 12, 13, 20, 21, 22, 23];
        const getType = (id: number) => (id < 20 ? 2 : 0);
        const offsets = computeFormationOffsets(ids, 0, 0, getType);

        const byId = new Map(offsets.map(o => [o.entityId, o]));
        const avgMeleeX = [20, 21, 22, 23].reduce((s, id) => s + byId.get(id)!.offsetX, 0) / 4;
        const avgArcherX = [10, 11, 12, 13].reduce((s, id) => s + byId.get(id)!.offsetX, 0) / 4;
        expect(avgMeleeX).toBeGreaterThan(avgArcherX);
    });

    it('forms a hollow 4-wall Square Box with ranged units sheltered inside the perimeter', () => {
        // 8 melee fighters on the 4 walls + 4 archers sheltered inside
        const meleeIds = [1, 2, 3, 4, 5, 6, 7, 8];
        const archerIds = [9, 10, 11, 12];
        const offsets = computeFormationOffsets(
            [...archerIds, ...meleeIds],
            5,
            0,
            (id) => (id >= 9 ? 2 : 0),
        );
        const byId = new Map(offsets.map(o => [o.entityId, o]));

        const maxMeleeRadius = Math.min(
            ...meleeIds.map(id => Math.max(Math.abs(byId.get(id)!.offsetX), Math.abs(byId.get(id)!.offsetY)))
        );
        const maxArcherRadius = Math.max(
            ...archerIds.map(id => Math.max(Math.abs(byId.get(id)!.offsetX), Math.abs(byId.get(id)!.offsetY)))
        );
        // Every melee unit sits on the outer square wall; every archer sits strictly inside
        expect(maxMeleeRadius).toBeGreaterThanOrEqual(28);
        expect(maxArcherRadius).toBeLessThan(maxMeleeRadius);
    });

    it('spreads Loose Skirmish much wider than Shield Wall', () => {
        const ids = [1, 2, 3, 4, 5, 6, 7, 8];
        const spread = (form: 2 | 4) => {
            const pts = computeFormationOffsets(ids, form, 0);
            return pts.reduce((s, p) => s + Math.hypot(p.offsetX, p.offsetY), 0) / pts.length;
        };
        expect(spread(4)).toBeGreaterThan(spread(2) * 1.8);
    });

    it('evaluates directional combat modifiers for Wedge, Shield Wall, Phalanx, Skirmish, and Square', () => {
        // Wedge attacker deals +40% impact & knockback
        const wedgeStrike = getFormationCombatModifiers({
            attackerFormation: 1,
            defenderFormation: 0,
            attackerUnitType: 0,
            damageType: 0,
            attackAngleDiff: Math.PI / 2, // flank -> no Line front bonus
        });
        expect(wedgeStrike.damageMultiplier).toBeCloseTo(1.4, 4);
        expect(wedgeStrike.knockbackBonus).toBeGreaterThan(0);

        // Wedge defender flanked takes +15% damage
        const wedgeFlanked = getFormationCombatModifiers({
            attackerFormation: 0,
            defenderFormation: 1,
            attackerUnitType: 0,
            damageType: 0,
            attackAngleDiff: Math.PI / 2,
        });
        expect(wedgeFlanked.damageMultiplier).toBeCloseTo(1.15, 4);

        // Shield Wall cuts frontal piercing missiles by 50%
        const shieldMissile = getFormationCombatModifiers({
            attackerFormation: 0,
            defenderFormation: 2,
            attackerUnitType: 2,
            damageType: 1,
            attackAngleDiff: 0.1,
        });
        expect(shieldMissile.damageMultiplier).toBeCloseTo(0.5, 4);

        // Phalanx deals 2x vs cavalry and takes +30% from rear
        const phalanxVsCav = getPhalanxAntiCavalryMultiplier(3, 8, false);
        expect(phalanxVsCav.damageMultiplier).toBe(2.0);
        expect(phalanxVsCav.knockbackBonus).toBeGreaterThan(0);

        const phalanxRear = getFormationCombatModifiers({
            attackerFormation: 0,
            defenderFormation: 3,
            attackerUnitType: 0,
            damageType: 0,
            attackAngleDiff: Math.PI,
        });
        expect(phalanxRear.damageMultiplier).toBeCloseTo(1.3, 4);

        // Loose Skirmish cuts AoE/Siege by 60%, vulnerable (+40%) vs Cavalry
        const skirmishAoE = getFormationCombatModifiers({
            attackerFormation: 0,
            defenderFormation: 4,
            attackerUnitType: 13,
            damageType: 3,
            attackAngleDiff: 0,
            isAoE: true,
        });
        expect(skirmishAoE.damageMultiplier).toBeCloseTo(0.4, 4);

        const skirmishCav = getFormationCombatModifiers({
            attackerFormation: 0,
            defenderFormation: 4,
            attackerUnitType: 8,
            damageType: 0,
            attackAngleDiff: 0,
        });
        expect(skirmishCav.damageMultiplier).toBeCloseTo(1.4, 4);

        // Square Box is flank-immune with 20% damage reduction even from the rear
        const squareRear = getFormationCombatModifiers({
            attackerFormation: 0,
            defenderFormation: 5,
            attackerUnitType: 0,
            damageType: 0,
            attackAngleDiff: Math.PI,
        });
        expect(squareRear.flankImmune).toBe(true);
        expect(squareRear.damageMultiplier).toBeCloseTo(0.8, 4);
    });

    it('integrates formation modifiers directly inside DamageCalculator.calculateDamage', () => {
        const attacker = 10;
        const defender = 11;
        UnitType[attacker] = 12; // Pikeman
        UnitType[defender] = 8;  // Cavalry
        Transform.x[defender] = 100;
        Transform.y[defender] = 100;
        Transform.x[attacker] = 130;
        Transform.y[attacker] = 100;
        MoraleState.facingAngle[defender] = 0; // facing attacker (+X)

        // Baseline: Line vs Line (Line defender gets -10% front defense -> 90)
        MoraleState.formationType[attacker] = 0;
        MoraleState.formationType[defender] = 0;
        const baseline = calculateDamage(100, 0, 0, defender, attacker);
        expect(baseline).toBeCloseTo(90, 4);

        // Phalanx pikeman vs Cavalry in Standard Line -> 2x anti-cavalry => 180
        MoraleState.formationType[attacker] = 3;
        const phalanxHit = calculateDamage(100, 0, 0, defender, attacker);
        expect(phalanxHit).toBeCloseTo(180, 4);

        // Defender switches to Square Box: 20% all-around armor reduction -> 100 * 0.8 * 2.0 = 160
        MoraleState.formationType[defender] = 5;
        const vsSquare = calculateDamage(100, 0, 0, defender, attacker);
        expect(vsSquare).toBeCloseTo(160, 4);

        // Attack angle diff helper returns 0 for direct front, PI for direct rear
        expect(computeAttackAngleDiff(100, 100, 0, 150, 100)).toBeCloseTo(0, 5);
        expect(computeAttackAngleDiff(100, 100, 0, 50, 100)).toBeCloseTo(Math.PI, 5);
    });
});
