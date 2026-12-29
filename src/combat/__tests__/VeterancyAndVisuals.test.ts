import { describe, it, expect, beforeEach } from 'vitest';
import {
    Combat,
    ComponentMask,
    Masks,
    UnitType,
    VeterancyState,
} from '../../ecs/Components';
import {
    formatVeterancySummary,
    getVeterancyCooldownScale,
    getVeterancyDamageTakenScale,
    getVeterancyXpProgress,
    isVeterancyEligible,
    rankForKills,
    rankForXp,
    recordCombatSurvivalXp,
    recordUnitKill,
} from '../Veterancy';
import {
    computeHeroXpBarSpec,
    computeHitFlashVisual,
    computeRangePreview,
    computeVeterancyHudSpec,
    getChevronOffsets,
} from '../../render/CombatVisuals';

function setupUnit(id: number, unitType: number, hp: number, damage: number, extraMask: number = 0) {
    Masks[id] = ComponentMask.Transform | ComponentMask.Combat | ComponentMask.UnitType | extraMask;
    UnitType[id] = unitType;
    Combat.hp[id] = hp;
    Combat.maxHp[id] = hp;
    Combat.damage[id] = damage;
    VeterancyState.kills[id] = 0;
    VeterancyState.rank[id] = 0;
    VeterancyState.xp[id] = 0;
}

describe('Unit Veterancy progression', () => {
    beforeEach(() => {
        for (const id of [10, 11, 12, 13, 14]) {
            Masks[id] = 0;
            Combat.hp[id] = 0;
            Combat.maxHp[id] = 0;
            Combat.damage[id] = 0;
            VeterancyState.kills[id] = 0;
            VeterancyState.rank[id] = 0;
            VeterancyState.xp[id] = 0;
        }
    });

    it('maps kill counts to Recruit, Veteran, Elite, and Legend ranks', () => {
        expect(rankForKills(0)).toBe(0);
        expect(rankForKills(1)).toBe(0);
        expect(rankForKills(2)).toBe(1);
        expect(rankForKills(4)).toBe(1);
        expect(rankForKills(5)).toBe(2);
        expect(rankForKills(9)).toBe(2);
        expect(rankForKills(10)).toBe(3);
        expect(rankForKills(42)).toBe(3);
    });

    it('promotes regular combat units and applies incremental HP, damage, speed, and armor bonuses', () => {
        setupUnit(10, 0, 100, 20); // Fighter

        const k1 = recordUnitKill(10);
        expect(k1?.promoted).toBe(false);
        expect(VeterancyState.kills[10]).toBe(1);
        expect(VeterancyState.rank[10]).toBe(0);
        expect(formatVeterancySummary(10)).toBe('1 kill');

        // 2nd kill -> Veteran (+10% HP, +12% Dmg, faster cooldown, 6% damage reduction)
        Combat.hp[10] = 60;
        const k2 = recordUnitKill(10);
        expect(k2?.promoted).toBe(true);
        expect(k2?.newRank).toBe(1);
        expect(k2?.title).toBe('Veteran');
        expect(Combat.maxHp[10]).toBe(110);
        expect(Combat.hp[10]).toBeGreaterThan(60);
        expect(Combat.hp[10]).toBeLessThanOrEqual(110);
        expect(Combat.damage[10]).toBeCloseTo(22.4, 1);
        expect(getVeterancyCooldownScale(10)).toBeLessThan(1);
        expect(getVeterancyDamageTakenScale(10)).toBeCloseTo(0.94, 2);
        expect(formatVeterancySummary(10)).toBe('★ Veteran (2 kills)');

        // Advance to Elite (5 kills) and Legend (10 kills)
        for (let k = 3; k <= 5; k++) recordUnitKill(10);
        expect(VeterancyState.rank[10]).toBe(2);
        expect(formatVeterancySummary(10)).toBe('★★ Elite (5 kills)');

        for (let k = 6; k <= 10; k++) recordUnitKill(10);
        expect(VeterancyState.rank[10]).toBe(3);
        expect(Combat.maxHp[10]).toBe(135);
        expect(Combat.damage[10]).toBeCloseTo(28, 0);
        expect(getVeterancyDamageTakenScale(10)).toBeCloseTo(0.82, 2);
        expect(formatVeterancySummary(10)).toBe('★★★ Legend (10 kills)');
    });

    it('excludes heroes, buildings, workers, and dead entities from unit veterancy', () => {
        setupUnit(11, 15, 400, 40, ComponentMask.Hero); // Hero
        setupUnit(12, 4, 300, 25); // Tower (building)
        setupUnit(13, 1, 60, 5); // Worker
        setupUnit(14, 2, 0, 14); // Dead archer

        expect(isVeterancyEligible(11)).toBe(false);
        expect(isVeterancyEligible(12)).toBe(false);
        expect(isVeterancyEligible(13)).toBe(false);
        expect(isVeterancyEligible(14)).toBe(false);
        expect(recordUnitKill(11)).toBeNull();
        expect(recordUnitKill(12)).toBeNull();
    });

    it('awards combat survival XP and promotes battle-tested survivors without needing the killing blow', () => {
        setupUnit(10, 0, 100, 20);
        expect(rankForXp(0)).toBe(0);
        expect(rankForXp(100)).toBe(1);
        expect(rankForXp(250)).toBe(2);
        expect(rankForXp(500)).toBe(3);

        // Surviving hits incrementally fills the XP progression bar
        const hit1 = recordCombatSurvivalXp(10, 30, true);
        expect(hit1?.promoted).toBe(false);
        expect(VeterancyState.xp[10]).toBeGreaterThan(0);

        const prog1 = getVeterancyXpProgress(10);
        expect(prog1.hasCombatXp).toBe(true);
        expect(prog1.rank).toBe(0);
        expect(prog1.progress).toBeGreaterThan(0);
        expect(prog1.progress).toBeLessThan(1);
        expect(formatVeterancySummary(10)).toContain('XP');

        // Surviving sustained combat promotes the unit to Veteran (Rank 1) at 100 XP
        let promoted = false;
        for (let h = 0; h < 10 && !promoted; h++) {
            const res = recordCombatSurvivalXp(10, 40, true);
            if (res?.promoted) promoted = true;
        }
        expect(promoted).toBe(true);
        expect(VeterancyState.rank[10]).toBe(1);
        expect(Combat.maxHp[10]).toBe(110);
    });
});

describe('CombatVisuals helpers', () => {
    it('computes attack and spell range previews by unit role and interaction mode', () => {
        // Pure melee footman -> no range ring clutter
        expect(computeRangePreview(0, 32, false, 'Select')).toBeNull();

        // Archer -> crisp cyan attack range ring; AttackMove switches to crimson
        const archerSel = computeRangePreview(2, 160, false, 'Select');
        expect(archerSel?.radius).toBe(160);
        expect(archerSel?.color).toBe(0x38bdf8);

        const archerAttack = computeRangePreview(2, 160, false, 'AttackMove');
        expect(archerAttack?.color).toBe(0xf43f5e);

        // Tower -> warm gold firing envelope
        const tower = computeRangePreview(4, 220, false, 'Select');
        expect(tower?.radius).toBe(220);
        expect(tower?.color).toBe(0xfbbf24);

        // Mage / caster -> attack range + secondary arcane spell ring
        const mage = computeRangePreview(28, 170, false, 'Select');
        expect(mage?.radius).toBe(170);
        expect(mage?.secondaryRadius).toBeGreaterThan(170);

        // Melee Hero -> purple ability range ring
        const hero = computeRangePreview(15, 35, true, 'Select');
        expect(hero?.radius).toBe(200);
        expect(hero?.color).toBe(0xc084fc);
    });

    it('computes hit-flash additive intensity and scale punch', () => {
        const off = computeHitFlashVisual(0);
        expect(off.active).toBe(false);
        expect(off.scalePulse).toBe(1);
        expect(off.useAdditive).toBe(false);

        const peak = computeHitFlashVisual(0.14, 0.14);
        expect(peak.active).toBe(true);
        expect(peak.intensity).toBe(1);
        expect(peak.useAdditive).toBe(true);
        expect(peak.scalePulse).toBeCloseTo(1.08, 3);

        const tail = computeHitFlashVisual(0.02, 0.14);
        expect(tail.active).toBe(true);
        expect(tail.useAdditive).toBe(false);
        expect(tail.scalePulse).toBeGreaterThan(1);
    });

    it('centers 1, 2, or 3 veterancy chevrons symmetrically around x = 0', () => {
        expect(getChevronOffsets(0)).toEqual([]);
        const one = getChevronOffsets(1, -27);
        expect(one).toEqual([{ x: 0, y: -27 }]);

        const two = getChevronOffsets(2, -27);
        expect(two).toHaveLength(2);
        expect(two[0].x + two[1].x).toBeCloseTo(0, 5);

        const three = getChevronOffsets(3, -27);
        expect(three).toHaveLength(3);
        expect(three[1].x).toBeCloseTo(0, 5);
        expect(three[0].x + three[2].x).toBeCloseTo(0, 5);
    });

    it('computes overhead XP bar and heraldic chevron badge specs above unit and hero health bars', () => {
        // Fresh recruit with no combat XP renders nothing
        expect(computeVeterancyHudSpec(0, 0, false, true)).toBeNull();

        // Combat survivor (Rank 0 with XP) gets an overhead XP bar directly above health bar (-26 < -22)
        const recruitBar = computeVeterancyHudSpec(0, 0.45, true, true);
        expect(recruitBar).not.toBeNull();
        expect(recruitBar!.showXpBar).toBe(true);
        expect(recruitBar!.xpBarY).toBeLessThan(-22);
        expect(recruitBar!.showChevronBadge).toBe(false);

        // Promoted Legend gets full gold XP bar, wider 3-chevron badge above XP bar, crown pip, and aura
        const legend = computeVeterancyHudSpec(3, 1, true, true);
        expect(legend).not.toBeNull();
        expect(legend!.showChevronBadge).toBe(true);
        expect(legend!.chevronCount).toBe(3);
        expect(legend!.badgeCenterY).toBeLessThan(legend!.xpBarY);
        expect(legend!.hasCrownPip).toBe(true);
        expect(legend!.hasLegendAura).toBe(true);

        // Hero XP bar sits above health bar with level medallion above it
        const heroHud = computeHeroXpBarSpec(4, 150, 300, true);
        expect(heroHud.showXpBar).toBe(true);
        expect(heroHud.xpFillRatio).toBeCloseTo(0.5, 4);
        expect(heroHud.badgeCenterY).toBeLessThan(heroHud.xpBarY);
    });
});
