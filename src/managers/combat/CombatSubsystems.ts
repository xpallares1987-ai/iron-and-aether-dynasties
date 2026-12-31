import type { Game } from '../../Game';
import type { CombatManager } from '../CombatManager';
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
import { initCombatTypes } from '../../ecs/UnitStats';

import { SpawnerManager } from '../../entities/SpawnerManager';
import { ProjectileManager } from '../../combat/ProjectileManager';
import { AbilityExecutor } from '../../combat/AbilityExecutor';
import { FortificationManager } from '../../combat/FortificationManager';
import { NavalManager } from '../../combat/NavalManager';
import { EspionageManager } from '../../combat/EspionageManager';
import { CityStateManager } from '../../diplomacy/CityStateManager';
import { SubterraneanManager } from '../../combat/SubterraneanManager';
import { WorldBossManager } from '../../combat/WorldBossManager';
import { StatusEffectManager } from '../../combat/StatusEffectManager';
import { MercenaryOutpostManager } from '../../combat/MercenaryOutpostManager';
import { TradeCaravanManager } from '../../economy/TradeCaravanManager';
import { BeastKennelManager } from '../../combat/BeastKennelManager';
import { RuneforgeManager } from '../../economy/RuneforgeManager';
import { UnderdarkManager } from '../../combat/UnderdarkManager';
import { DoctrineEliteManager } from '../../combat/DoctrineEliteManager';
import { AerialFleetManager } from '../../combat/AerialFleetManager';
import { CastleLifeManager } from '../../combat/CastleLifeManager';
import { FactionRecruitManager } from '../../combat/FactionRecruitManager';
import { CreepCampManager } from '../../combat/CreepCampManager';
import { EntityPlacementManager } from '../../combat/EntityPlacementManager';
import { GarrisonManager } from '../../combat/GarrisonManager';
import { TechManager } from '../../combat/TechManager';

export type CombatArchetype =
    | 'hero'
    | 'superweapon'
    | 'structure'
    | 'worker'
    | 'siege'
    | 'naval'
    | 'aerial'
    | 'infantry'
    | 'support';

export interface CombatEntityStatsSummary {
    entityId: number;
    unitType: number;
    faction: number;
    archetype: CombatArchetype;
    hp: number;
    maxHp: number;
    hpPct: number;
    damage: number;
    attackRange: number;
    damageType: number;
    armorType: number;
    veterancyRank: number;
    kills: number;
    heroLevel: number;
    isIronCurtained: boolean;
    powerRating: number;
}

const SUPERWEAPON_UNIT_TYPES = new Set([222, 223, 224, 225]);
const HERO_UNIT_TYPES = new Set([2, 3, 25, 26, 27, 28, 29, 44, 45]);
const NAVAL_UNIT_TYPES = new Set([33, 34, 35, 36, 46, 47, 48, 49, 50, 51, 80]);
const AERIAL_UNIT_TYPES = new Set([8, 9, 37, 52, 53, 54, 55, 56, 57, 175, 176, 178]);
const SIEGE_UNIT_TYPES = new Set([7, 21, 22, 23, 30, 31, 32, 165, 181, 182]);
const SUPPORT_UNIT_TYPES = new Set([6, 15, 240, 241]);
const STRUCTURE_UNIT_TYPES = new Set([
    1, 10, 11, 12, 13, 14, 16, 17, 18, 19, 20, 24, 38, 39, 40, 41, 42, 43,
    58, 59, 60, 61, 62, 63, 64, 65, 66, 67, 68, 69, 70, 71, 72,
    151, 152, 153, 177, 183, 203, 205, 206, 207, 208,
    215, 216, 217, 218, 219, 220, 221, 240, 245, 246, 247, 248, 249, 250, 251, 252, 253, 254,
]);

export function classifyCombatUnitArchetype(unitType: number): CombatArchetype {
    if (SUPERWEAPON_UNIT_TYPES.has(unitType)) return 'superweapon';
    if (HERO_UNIT_TYPES.has(unitType)) return 'hero';
    if (unitType === 0) return 'worker';
    if (NAVAL_UNIT_TYPES.has(unitType)) return 'naval';
    if (AERIAL_UNIT_TYPES.has(unitType)) return 'aerial';
    if (SIEGE_UNIT_TYPES.has(unitType)) return 'siege';
    if (STRUCTURE_UNIT_TYPES.has(unitType)) return 'structure';
    if (SUPPORT_UNIT_TYPES.has(unitType)) return 'support';
    return 'infantry';
}

export function computeCombatPowerRating(entityId: number): number {
    if ((Masks[entityId] & ComponentMask.Combat) === 0 || Combat.hp[entityId] <= 0) {
        return 0;
    }
    const maxHp = Math.max(0, Combat.maxHp[entityId] || Combat.hp[entityId]);
    const dmg = Math.max(0, Combat.damage[entityId] || 0);
    const range = Math.max(0, Combat.attackRange[entityId] || 0);
    const vetBonus = 1 + (VeterancyState.rank[entityId] || 0) * 0.12;
    const heroBonus = 1 + Math.max(0, (HeroProgression.level[entityId] || 1) - 1) * 0.15;
    const ironCurtainMult = (SuperweaponState.ironCurtainTimer[entityId] || 0) > 0 ? 1.5 : 1.0;

    const baseScore = maxHp * 0.35 + dmg * 4.5 + Math.min(350, range) * 0.15;
    return Math.round(baseScore * vetBonus * heroBonus * ironCurtainMult);
}

export function describeCombatEntityStats(entityId: number): CombatEntityStatsSummary | null {
    if (Masks[entityId] === 0) return null;
    const unitType = UnitType[entityId] || 0;
    const hp = Math.max(0, Combat.hp[entityId] || 0);
    const maxHp = Math.max(1, Combat.maxHp[entityId] || hp || 1);
    return {
        entityId,
        unitType,
        faction: Faction[entityId] || 0,
        archetype: classifyCombatUnitArchetype(unitType),
        hp,
        maxHp,
        hpPct: Math.max(0, Math.min(100, Math.round((hp / maxHp) * 100))),
        damage: Combat.damage[entityId] || 0,
        attackRange: Combat.attackRange[entityId] || 0,
        damageType: Combat.damageType[entityId] || 0,
        armorType: Combat.armorType[entityId] || 0,
        veterancyRank: VeterancyState.rank[entityId] || 0,
        kills: VeterancyState.kills[entityId] || 0,
        heroLevel: HeroProgression.level[entityId] || 0,
        isIronCurtained: (SuperweaponState.ironCurtainTimer[entityId] || 0) > 0,
        powerRating: computeCombatPowerRating(entityId),
    };
}

/**
 * Base subsystem wiring container for CombatManager.
 * Owns all 23 specialized domain managers and low-level combat primitives.
 */
export class CombatSubsystemContainer {
    public spawners!: SpawnerManager;
    public projectileManager!: ProjectileManager;
    public abilityExecutor!: AbilityExecutor;
    public fortificationManager!: FortificationManager;
    public navalManager!: NavalManager;
    public espionageManager!: EspionageManager;
    public cityStateManager!: CityStateManager;
    public subterraneanManager!: SubterraneanManager;
    public worldBossManager!: WorldBossManager;
    public statusEffectManager!: StatusEffectManager;
    public mercenaryOutpostManager!: MercenaryOutpostManager;
    public tradeCaravanManager!: TradeCaravanManager;
    public beastKennelManager!: BeastKennelManager;
    public runeforgeManager!: RuneforgeManager;
    public underdarkManager!: UnderdarkManager;
    public doctrineEliteManager!: DoctrineEliteManager;
    public aerialFleetManager!: AerialFleetManager;
    public castleLifeManager!: CastleLifeManager;
    public factionRecruitManager!: FactionRecruitManager;
    public creepCampManager!: CreepCampManager;
    public placementManager!: EntityPlacementManager;
    public garrisonManager!: GarrisonManager;
    public techManager!: TechManager;

    protected game: Game;
    public cavalryCost = 150;
    public workerCost = 50;

    constructor(game: Game) {
        this.game = game;
        const facade = this as unknown as CombatManager;
        this.spawners = new SpawnerManager(game);
        this.projectileManager = new ProjectileManager(game.ecs, this.initCombatTypes.bind(this));
        this.abilityExecutor = new AbilityExecutor(game, facade);
        this.fortificationManager = new FortificationManager(game, facade);
        this.navalManager = new NavalManager(game, facade);
        this.espionageManager = new EspionageManager(game, facade);
        this.cityStateManager = new CityStateManager(game, facade);
        this.subterraneanManager = new SubterraneanManager(game, facade);
        this.worldBossManager = new WorldBossManager(game, facade);
        this.statusEffectManager = new StatusEffectManager(game, facade);
        this.mercenaryOutpostManager = new MercenaryOutpostManager(game, facade);
        this.tradeCaravanManager = new TradeCaravanManager(game, facade);
        this.beastKennelManager = new BeastKennelManager(game, facade);
        this.runeforgeManager = new RuneforgeManager(game, facade);
        this.underdarkManager = new UnderdarkManager(game, facade);
        this.doctrineEliteManager = new DoctrineEliteManager(game, facade);
        this.aerialFleetManager = new AerialFleetManager(game, facade);
        this.castleLifeManager = new CastleLifeManager(game, facade);
        this.factionRecruitManager = new FactionRecruitManager(game, facade);
        this.creepCampManager = new CreepCampManager(game, facade);
        this.placementManager = new EntityPlacementManager(game, facade);
        this.garrisonManager = new GarrisonManager(game, facade);
        this.techManager = new TechManager(game, facade);
    }

    public initCombatTypes(id: number, type: number): void {
        initCombatTypes(id, type);
    }

    public spawnProjectile = (
        x: number,
        y: number,
        vx: number,
        vy: number,
        damage: number,
        faction: number,
        isExplosive: boolean = false,
        damageType?: number,
        targetDist: number = 0,
        ownerId?: number,
    ): number => {
        return this.projectileManager.spawn({
            x, y, vx, vy, damage, faction, isExplosive, damageType, targetDist, ownerId,
        });
    };

    public spawnParticle = (
        x: number,
        y: number,
        color: number,
        size: number,
        life: number,
        vx: number,
        vy: number,
    ): void => {
        this.game.effectManager.spawnParticle(x, y, color, size, life, vx, vy);
    };
}
