import { describe, it, expect, beforeEach } from 'vitest';
import {
    AutoCastAbility,
    AutoCastState,
    HeroCooldowns,
    HeroProgression,
    UnitType,
} from '../../ecs/Components';
import {
    HERO_SKILL_CATALOG,
    PLAYABLE_HERO_TYPES,
    computeHeroCooldownTickRate,
    evaluateSkillUpgradeEligibility,
    getHeroSkillCatalog,
    getHeroSkillStates,
    tickHeroCooldowns,
} from '../HeroSkillCatalog';
import { UI_ACTIONS } from '../../network/UiActionRegistry';

describe('HeroSkillCatalog & Hero RPG Mastery', () => {
    const heroId = 42;

    beforeEach(() => {
        UnitType[heroId] = 0;
        HeroProgression.level[heroId] = 1;
        HeroProgression.skillPoints[heroId] = 0;
        HeroProgression.skill1Rank[heroId] = 1;
        HeroProgression.skill2Rank[heroId] = 0;
        HeroProgression.skill3Rank[heroId] = 0;
        HeroProgression.ultimateRank[heroId] = 0;
        HeroProgression.talentBitmask[heroId] = 0;
        AutoCastState.flags[heroId] = 0;
        for (const key of Object.keys(HeroCooldowns) as Array<keyof typeof HeroCooldowns>) {
            HeroCooldowns[key][heroId] = 0;
        }
    });

    it('provides complete 4-skill kits and 2 ascendancy paths for all 9 playable heroes', () => {
        expect(PLAYABLE_HERO_TYPES).toHaveLength(9);
        for (const heroType of PLAYABLE_HERO_TYPES) {
            const kit = getHeroSkillCatalog(heroType);
            expect(kit).not.toBeNull();
            expect(kit!.skills).toHaveLength(4);
            expect(kit!.ascendancies).toHaveLength(2);
            expect(kit!.skills[3].skillIdx).toBe(4);
            expect(kit!.skills[3].maxRank).toBe(1);
            expect(kit!.skills[3].cooldownKey).not.toBeNull();
            expect(kit!.skills[3].abilityName).not.toBeNull();
            expect(HERO_SKILL_CATALOG[heroType]).toBe(kit);
        }
        expect(getHeroSkillCatalog(999)).toBeNull();
    });

    it('enforces level-gated rank thresholds for base skills and Level 6 ultimates', () => {
        // Rank 0 -> 1 unlocked at Level 1 with SP
        expect(evaluateSkillUpgradeEligibility(1, 1, 2, 0)).toEqual({ canUpgrade: true, requirement: null });
        // Rank 1 -> 2 requires Level 3
        expect(evaluateSkillUpgradeEligibility(2, 1, 1, 1)).toEqual({ canUpgrade: false, requirement: 'Lv 3' });
        expect(evaluateSkillUpgradeEligibility(3, 1, 1, 1)).toEqual({ canUpgrade: true, requirement: null });
        // Rank 2 -> 3 requires Level 5
        expect(evaluateSkillUpgradeEligibility(4, 1, 1, 2)).toEqual({ canUpgrade: false, requirement: 'Lv 5' });
        expect(evaluateSkillUpgradeEligibility(5, 1, 1, 2)).toEqual({ canUpgrade: true, requirement: null });
        // Max rank (3) cannot upgrade further
        expect(evaluateSkillUpgradeEligibility(10, 5, 1, 3)).toEqual({ canUpgrade: false, requirement: null });
        // Ultimate requires Level 6
        expect(evaluateSkillUpgradeEligibility(5, 2, 4, 0)).toEqual({ canUpgrade: false, requirement: 'Lv 6' });
        expect(evaluateSkillUpgradeEligibility(6, 0, 4, 0)).toEqual({ canUpgrade: false, requirement: 'Need SP' });
        expect(evaluateSkillUpgradeEligibility(6, 1, 4, 0)).toEqual({ canUpgrade: true, requirement: null });
        expect(evaluateSkillUpgradeEligibility(10, 2, 4, 1)).toEqual({ canUpgrade: false, requirement: null });
    });

    it('computes Branch 3 Tier 1 Arcane Wellspring CDR and roguelike heroic mastery stacks', () => {
        UnitType[heroId] = 21; // Paladin
        expect(computeHeroCooldownTickRate(heroId, 0)).toBeCloseTo(1.5, 4);

        // Unlock Branch 3 Tier 1 talent (bit 8) -> 1.25x CDR multiplier for standard heroes
        HeroProgression.talentBitmask[heroId] = 1 << 8;
        expect(computeHeroCooldownTickRate(heroId, 0)).toBeCloseTo(1.5 * 1.25, 4);

        // Aethermage (28) gets stronger 25% CDR (1.333x tick rate)
        UnitType[heroId] = 28;
        expect(computeHeroCooldownTickRate(heroId, 0)).toBeCloseTo(1.5 * 1.333, 3);

        // Stack with 2 heroic_mastery roguelike boons
        expect(computeHeroCooldownTickRate(heroId, 2)).toBeCloseTo(1.5 * 1.333 * 1.7, 3);
    });

    it('ticks active and ultimate cooldowns for all 9 playable heroes including Forest Avatar, Caskwarden, and Shadow Ranger', () => {
        for (const heroType of PLAYABLE_HERO_TYPES) {
            UnitType[heroId] = heroType;
            const kit = HERO_SKILL_CATALOG[heroType];

            for (const skill of kit.skills) {
                if (skill.cooldownKey) {
                    HeroCooldowns[skill.cooldownKey][heroId] = 10;
                }
            }

            tickHeroCooldowns(heroId, 2.0, 1.5); // -3.0s

            for (const skill of kit.skills) {
                if (skill.cooldownKey) {
                    expect(HeroCooldowns[skill.cooldownKey][heroId]).toBeCloseTo(7.0, 4);
                }
            }
        }
    });

    it('builds live 4-skill runtime states with auto-cast flags, cooldown percentages, and upgrade eligibility', () => {
        UnitType[heroId] = 21; // Paladin
        HeroProgression.level[heroId] = 6;
        HeroProgression.skillPoints[heroId] = 2;
        HeroProgression.skill1Rank[heroId] = 2;
        HeroProgression.skill2Rank[heroId] = 1;
        HeroProgression.skill3Rank[heroId] = 1;
        HeroProgression.ultimateRank[heroId] = 0;
        HeroCooldowns.heal[heroId] = 5; // baseCooldown = 10 -> 50%
        AutoCastState.flags[heroId] = AutoCastAbility.HolyLight;

        const states = getHeroSkillStates(heroId);
        expect(states).toHaveLength(4);
        expect(states[0].rank).toBe(2);
        expect(states[0].cooldownPct).toBeCloseTo(0.5, 4);
        expect(states[0].isReady).toBe(false);
        expect(states[0].canUpgrade).toBe(true);
        expect(states[0].autoCastActive).toBe(true);

        expect(states[1].isReady).toBe(true);
        expect(states[2].def.isPassive).toBe(true);
        expect(states[3].def.skillIdx).toBe(4);
        expect(states[3].isLearned).toBe(false);
        expect(states[3].canUpgrade).toBe(true);
    });

    it('validates and executes lockstep UI_ACTIONS for hero skills, talents, gem sockets, and ascension', () => {
        const calls: string[] = [];
        const mockGame: any = {
            heroManager: {
                isHero: (id: number) => id === heroId,
                learnSkill: (id: number, idx: number) => calls.push(`skill:${id}:${idx}`),
                allocateTalentPoint: (id: number, branch: number, nodeIdx: number) => calls.push(`talent:${id}:${branch}:${nodeIdx}`),
                socketGem: (id: number, slot: string, gemId: number) => calls.push(`gem:${id}:${slot}:${gemId}`),
                completeAscensionTrial: (id: number) => calls.push(`ascend:${id}`),
            },
        };

        const ctxBase: any = {
            game: mockGame,
            player: 0,
            actor: heroId,
            target: -1,
            x: 0,
            y: 0,
            value: 0,
            param: '',
            canAfford: () => true,
            spend: () => true,
        };

        expect(UI_ACTIONS.learnHeroSkill.check!({ ...ctxBase, value: 4 })).toBe(true);
        expect(UI_ACTIONS.learnHeroSkill.check!({ ...ctxBase, actor: 999, value: 4 })).toBe(false);
        UI_ACTIONS.learnHeroSkill.run({ ...ctxBase, value: 4 });

        // Encoded talent index 9 => branch 3 (floor(9/4)+1), nodeIdx 1 (9 % 4)
        UI_ACTIONS.allocateHeroTalent.run({ ...ctxBase, value: 9 });
        UI_ACTIONS.socketHeroGem.run({ ...ctxBase, param: 'weapon', value: 3 });
        UI_ACTIONS.completeHeroAscension.run({ ...ctxBase });

        expect(calls).toEqual([
            `skill:${heroId}:4`,
            `talent:${heroId}:3:1`,
            `gem:${heroId}:weapon:3`,
            `ascend:${heroId}`,
        ]);
    });
});
