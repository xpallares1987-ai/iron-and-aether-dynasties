import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
    Combat,
    ComponentMask,
    Faction,
    HeroProgression,
    Masks,
    SuperweaponState,
    UnitType,
    VeterancyState,
} from '../../ecs/Components';
import {
    CombatManager,
    CombatSubsystemContainer,
    CombatSpawningFacade,
    CombatTacticalFacade,
    classifyCombatUnitArchetype,
    computeCombatPowerRating,
    describeCombatEntityStats,
} from '../CombatManager';

function createStubGame() {
    return {
        ecs: {
            createEntity: vi.fn(() => 1),
            destroyEntity: vi.fn(),
        },
        effectManager: {
            spawnParticle: vi.fn(),
        },
        renderManager: {
            spawnDamageText: vi.fn(),
            addMinimapPing: vi.fn(),
        },
        audio: {
            playSpatial: vi.fn(),
        },
    } as any;
}

describe('CombatManager Modular Decomposition & Combat Stats Utilities', () => {
    beforeEach(() => {
        Masks.fill(0);
        Combat.hp.fill(0);
        Combat.maxHp.fill(0);
        Combat.damage.fill(0);
        Combat.attackRange.fill(0);
        UnitType.fill(0);
        Faction.fill(0);
        VeterancyState.rank.fill(0);
        VeterancyState.kills.fill(0);
        HeroProgression.level.fill(0);
        SuperweaponState.ironCurtainTimer.fill(0);
    });

    it('preserves full inheritance chain and initializes all 23 domain subsystems', () => {
        const cm = new CombatManager(createStubGame());
        expect(cm).toBeInstanceOf(CombatManager);
        expect(cm).toBeInstanceOf(CombatTacticalFacade);
        expect(cm).toBeInstanceOf(CombatSpawningFacade);
        expect(cm).toBeInstanceOf(CombatSubsystemContainer);

        expect(cm.cavalryCost).toBe(150);
        expect(cm.workerCost).toBe(50);

        const subsystems = [
            cm.spawners,
            cm.projectileManager,
            cm.abilityExecutor,
            cm.fortificationManager,
            cm.navalManager,
            cm.espionageManager,
            cm.cityStateManager,
            cm.subterraneanManager,
            cm.worldBossManager,
            cm.statusEffectManager,
            cm.mercenaryOutpostManager,
            cm.tradeCaravanManager,
            cm.beastKennelManager,
            cm.runeforgeManager,
            cm.underdarkManager,
            cm.doctrineEliteManager,
            cm.aerialFleetManager,
            cm.castleLifeManager,
            cm.factionRecruitManager,
            cm.creepCampManager,
            cm.placementManager,
            cm.garrisonManager,
            cm.techManager,
        ];

        expect(subsystems).toHaveLength(23);
        for (const sub of subsystems) {
            expect(sub).toBeDefined();
        }
    });

    it('delegates spawning, tactical, diplomacy, and particle calls to the modular subsystems', () => {
        const game = createStubGame();
        const cm = new CombatManager(game);

        const spawnBaseSpy = vi.spyOn(cm.spawners, 'spawnBase').mockReturnValue(77);
        const radarSpy = vi.spyOn(cm.castleLifeManager, 'spawnRadarTower').mockReturnValue(88);
        const genSpy = vi.spyOn(cm.castleLifeManager, 'spawnTier2Generator').mockReturnValue(89);
        const abilitySpy = vi.spyOn(cm.abilityExecutor, 'toggleAutoCast').mockImplementation(() => {});
        const techSpy = vi.spyOn(cm.techManager, 'researchUpgrade').mockReturnValue(true);
        const citySpy = vi.spyOn(cm.cityStateManager, 'sendCityStateGoldTribute').mockReturnValue(true);
        const bossSpy = vi.spyOn(cm.worldBossManager, 'onWorldBossDefeated').mockImplementation(() => {});

        expect(cm.spawnBase(0, 100, 200)).toBe(77);
        expect(spawnBaseSpy).toHaveBeenCalledWith(0, 100, 200);

        expect(cm.spawnRadarTower(0, 300, 400)).toBe(88);
        expect(radarSpy).toHaveBeenCalledWith(0, 300, 400);

        expect(cm.spawnTier2Generator(0, 320, 420)).toBe(89);
        expect(genSpy).toHaveBeenCalledWith(0, 320, 420);

        cm.toggleAutoCast(5, 2);
        expect(abilitySpy).toHaveBeenCalledWith(5, 2);

        expect(cm.researchUpgrade('Melee', 10, 0)).toBe(true);
        expect(techSpy).toHaveBeenCalledWith('Melee', 10, 0);

        expect(cm.sendCityStateGoldTribute(12, 0)).toBe(true);
        expect(citySpy).toHaveBeenCalledWith(12, 0);

        cm.onWorldBossDefeated(99, 0);
        expect(bossSpy).toHaveBeenCalledWith(99, 0);

        cm.spawnParticle(1, 2, 0xffffff, 3, 1.5, 10, -5);
        expect(game.effectManager.spawnParticle).toHaveBeenCalledWith(1, 2, 0xffffff, 3, 1.5, 10, -5);
    });

    it('classifies combat archetypes and computes accurate entity stats and power ratings', () => {
        expect(classifyCombatUnitArchetype(222)).toBe('superweapon');
        expect(classifyCombatUnitArchetype(2)).toBe('hero');
        expect(classifyCombatUnitArchetype(0)).toBe('worker');
        expect(classifyCombatUnitArchetype(33)).toBe('naval');
        expect(classifyCombatUnitArchetype(8)).toBe('aerial');
        expect(classifyCombatUnitArchetype(7)).toBe('siege');
        expect(classifyCombatUnitArchetype(10)).toBe('structure');
        expect(classifyCombatUnitArchetype(241)).toBe('support');
        expect(classifyCombatUnitArchetype(4)).toBe('infantry');

        expect(describeCombatEntityStats(5)).toBeNull();
        expect(computeCombatPowerRating(5)).toBe(0);

        const heroId = 15;
        Masks[heroId] = ComponentMask.Transform | ComponentMask.Combat;
        UnitType[heroId] = 2;
        Faction[heroId] = 0;
        Combat.hp[heroId] = 600;
        Combat.maxHp[heroId] = 800;
        Combat.damage[heroId] = 55;
        Combat.attackRange[heroId] = 45;
        VeterancyState.rank[heroId] = 2;
        VeterancyState.kills[heroId] = 14;
        HeroProgression.level[heroId] = 4;

        const baseSummary = describeCombatEntityStats(heroId)!;
        expect(baseSummary.archetype).toBe('hero');
        expect(baseSummary.hpPct).toBe(75);
        expect(baseSummary.veterancyRank).toBe(2);
        expect(baseSummary.heroLevel).toBe(4);
        expect(baseSummary.isIronCurtained).toBe(false);
        expect(baseSummary.powerRating).toBeGreaterThan(500);

        // Iron Curtain boosts effective power rating by 1.5x
        SuperweaponState.ironCurtainTimer[heroId] = 12;
        const shieldedSummary = describeCombatEntityStats(heroId)!;
        expect(shieldedSummary.isIronCurtained).toBe(true);
        expect(shieldedSummary.powerRating).toBeGreaterThan(baseSummary.powerRating);
    });
});
