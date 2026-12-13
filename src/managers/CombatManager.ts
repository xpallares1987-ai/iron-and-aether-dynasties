import { Game } from '../Game';
import type { CityStateData } from '../ecs/Components';
import { initCombatTypes } from '../ecs/UnitStats';

import { SpawnerManager } from '../entities/SpawnerManager';
import { ProjectileManager } from '../combat/ProjectileManager';
import { AbilityExecutor, type HeroAbilityType } from '../combat/AbilityExecutor';
import { FortificationManager } from '../combat/FortificationManager';
import { NavalManager } from '../combat/NavalManager';
import { EspionageManager } from '../combat/EspionageManager';
import { CityStateManager } from '../diplomacy/CityStateManager';
import { SubterraneanManager } from '../combat/SubterraneanManager';
import { WorldBossManager } from '../combat/WorldBossManager';
import { StatusEffectManager } from '../combat/StatusEffectManager';
import { MercenaryOutpostManager } from '../combat/MercenaryOutpostManager';
import { TradeCaravanManager } from '../economy/TradeCaravanManager';
import { BeastKennelManager } from '../combat/BeastKennelManager';
import { RuneforgeManager } from '../economy/RuneforgeManager';
import { UnderdarkManager } from '../combat/UnderdarkManager';
import { DoctrineEliteManager } from '../combat/DoctrineEliteManager';
import { AerialFleetManager } from '../combat/AerialFleetManager';
import { CastleLifeManager } from '../combat/CastleLifeManager';
import { FactionRecruitManager } from '../combat/FactionRecruitManager';
import { CreepCampManager } from '../combat/CreepCampManager';
import { EntityPlacementManager } from '../combat/EntityPlacementManager';
import { GarrisonManager } from '../combat/GarrisonManager';
import { TechManager, type UpgradeTechType } from '../combat/TechManager';

export class CombatManager {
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


    public spawnCannonTower(faction: number, x: number, y: number): number {
        return this.spawners.spawnCannonTower(faction, x, y);
    }

    public spawnMagicTower(faction: number, x: number, y: number): number {
        return this.spawners.spawnMagicTower(faction, x, y);
    }

    public spawnPlacedEntity(p: { type: string; faction: number; x: number; y: number; unitTypeNumber?: number }): void {
        this.placementManager.spawnPlacedEntity(p);
    }

    public spawnInitialEntities(customUnits?: any[], customBuildings?: any[]): void {
        this.placementManager.spawnInitialEntities(customUnits, customBuildings);
    }

    public spawnDefaultNeutralCampsAndLandmarks(): void {
        this.creepCampManager.spawnDefaultNeutralCampsAndLandmarks();
    }

    private game: Game;
    public cavalryCost = 150;
    public workerCost = 50;



    constructor(game: Game) {
        this.game = game;
        this.spawners = new SpawnerManager(game);
        this.projectileManager = new ProjectileManager(game.ecs, this.initCombatTypes.bind(this));
        this.abilityExecutor = new AbilityExecutor(game, this);
        this.fortificationManager = new FortificationManager(game, this);
        this.navalManager = new NavalManager(game, this);
        this.espionageManager = new EspionageManager(game, this);
        this.cityStateManager = new CityStateManager(game, this);
        this.subterraneanManager = new SubterraneanManager(game, this);
        this.worldBossManager = new WorldBossManager(game, this);
        this.statusEffectManager = new StatusEffectManager(game, this);
        this.mercenaryOutpostManager = new MercenaryOutpostManager(game, this);
        this.tradeCaravanManager = new TradeCaravanManager(game, this);
        this.beastKennelManager = new BeastKennelManager(game, this);
        this.runeforgeManager = new RuneforgeManager(game, this);
        this.underdarkManager = new UnderdarkManager(game, this);
        this.doctrineEliteManager = new DoctrineEliteManager(game, this);
        this.aerialFleetManager = new AerialFleetManager(game, this);
        this.castleLifeManager = new CastleLifeManager(game, this);
        this.factionRecruitManager = new FactionRecruitManager(game, this);
        this.creepCampManager = new CreepCampManager(game, this);
        this.placementManager = new EntityPlacementManager(game, this);
        this.garrisonManager = new GarrisonManager(game, this);
        this.techManager = new TechManager(game, this);
    }

    public castHeroAbility(ability: HeroAbilityType) {
        this.abilityExecutor.castHeroAbility(ability);
    }

    public toggleAutoCast(entityId: number, abilityFlag: number) {
        this.abilityExecutor.toggleAutoCast(entityId, abilityFlag);
    }

    public isAutoCastEnabled(entityId: number, abilityFlag: number): boolean {
        return this.abilityExecutor.isAutoCastEnabled(entityId, abilityFlag);
    }

    public castHeroAbilityForEntity(i: number, ability: string) {
        this.abilityExecutor.castHeroAbilityForEntity(i, ability);
    }

    public updateTacticalMicroAndAutoCast(dt: number) {
        this.abilityExecutor.updateTacticalMicroAndAutoCast(dt);
    }

    public initCombatTypes(id: number, type: number): void {
        initCombatTypes(id, type);
    }

    public spawnBase(faction: number, x: number, y: number): number {
        return this.spawners.spawnBase(faction, x, y);
    }

    public spawnKing(faction: number, x: number, y: number): number {
        return this.spawners.spawnKing(faction, x, y);
    }

    public spawnNecromancer(faction: number, x: number, y: number): number {
        return this.spawners.spawnNecromancer(faction, x, y);
    }

    public spawnWorker(x: number, y: number, faction: number = 0): number {
        return this.spawners.spawnWorker(x, y, faction);
    }

    public spawnMoonstalker(faction: number, x: number, y: number): number {
        return this.spawners.spawnMoonstalker(faction, x, y);
    }

    public spawnSylvanArcher(faction: number, x: number, y: number): number {
        return this.spawners.spawnSylvanArcher(faction, x, y);
    }

    public spawnBriarkin(faction: number, x: number, y: number): number {
        return this.spawners.spawnBriarkin(faction, x, y);
    }

    public spawnBoughBallista(faction: number, x: number, y: number): number {
        return this.spawners.spawnBoughBallista(faction, x, y);
    }

    public spawnMage(faction: number, x: number, y: number): number {
        return this.spawners.spawnMage(faction, x, y);
    }

    public spawnRimecaller(faction: number, x: number, y: number): number {
        return this.spawners.spawnRimecaller(faction, x, y);
    }

    public spawnHighRimecallerBoss(faction: number, x: number, y: number): number {
        return this.spawners.spawnHighRimecallerBoss(faction, x, y);
    }

    public spawnSiegeWorkshop(faction: number, x: number, y: number): number {
        return this.spawners.spawnSiegeWorkshop(faction, x, y);
    }

    public spawnLumberMill(faction: number, x: number, y: number): number {
        return this.spawners.spawnLumberMill(faction, x, y);
    }

    public spawnGoldMine(faction: number, x: number, y: number): number {
        return this.spawners.spawnGoldMine(faction, x, y);
    }

    public spawnFighter(faction: number, x: number, y: number): number {
        return this.spawners.spawnFighter(faction, x, y);
    }

    public spawnPikeman(faction: number, x: number, y: number): number {
        return this.spawners.spawnPikeman(faction, x, y);
    }

    public spawnStormwing(faction: number, x: number, y: number): number {
        return this.spawners.spawnStormwing(faction, x, y);
    }

    public spawnBoneDragon(faction: number, x: number, y: number): number {
        return this.spawners.spawnBoneDragon(faction, x, y);
    }

    public spawnBatteringRam(faction: number, x: number, y: number): number {
        return this.spawners.spawnBatteringRam(faction, x, y);
    }

    public spawnCarrionCart(faction: number, x: number, y: number): number {
        return this.spawners.spawnCarrionCart(faction, x, y);
    }

    public spawnCatapult(faction: number, x: number, y: number): number {
        return this.spawners.spawnCatapult(faction, x, y);
    }

    public spawnHealer(faction: number, x: number, y: number): number {
        return this.spawners.spawnHealer(faction, x, y);
    }

    public spawnArcher(faction: number, x: number, y: number): number {
        return this.spawners.spawnArcher(faction, x, y);
    }

    public spawnTower(faction: number, x: number, y: number): number {
        return this.spawners.spawnTower(faction, x, y);
    }

    public spawnCastle(faction: number, x: number, y: number): number {
        return this.spawners.spawnCastle(faction, x, y);
    }

    public spawnWall(faction: number, x: number, y: number): number {
        return this.spawners.spawnWall(faction, x, y);
    }

    public spawnGate(faction: number, x: number, y: number): number {
        return this.spawners.spawnGate(faction, x, y);
    }

    public toggleGate(gateId: number) {
        this.fortificationManager.toggleGate(gateId);
    }

    public setGateState(gateId: number, state: 0 | 1 | 2) {
        this.fortificationManager.setGateState(gateId, state);
    }

    public buildWallDragLine(startX: number, startY: number, endX: number, endY: number, faction: number): number {
        return this.fortificationManager.buildWallDragLine(startX, startY, endX, endY, faction);
    }

    public mountArcherOnWall(unitId: number, wallId: number): boolean {
        return this.fortificationManager.mountArcherOnWall(unitId, wallId);
    }

    public dismountWall(wallId: number) {
        this.fortificationManager.dismountWall(wallId);
    }

    public repairFortification(workerId: number, targetId: number) {
        this.fortificationManager.repairFortification(workerId, targetId);
    }

    public spawnGuardTower(faction: number, x: number, y: number): number {
        return this.spawners.spawnGuardTower(faction, x, y);
    }

    public spawnCoastalCannon(faction: number, x: number, y: number): number {
        return this.spawners.spawnCoastalCannon(faction, x, y);
    }

    public spawnSunkenShipwreck(x: number, y: number): number {
        return this.spawners.spawnSunkenShipwreck(x, y);
    }

    public spawnShipyard(faction: number, x: number, y: number): number {
        return this.spawners.spawnShipyard(faction, x, y);
    }

    public spawnBattleship(faction: number, x: number, y: number): number {
        return this.spawners.spawnBattleship(faction, x, y);
    }

    public spawnFrigate(faction: number, x: number, y: number): number {
        return this.spawners.spawnFrigate(faction, x, y);
    }

    public spawnTransportShip(faction: number, x: number, y: number): number {
        return this.spawners.spawnTransportShip(faction, x, y);
    }

    public spawnAirTransport(faction: number, x: number, y: number): number {
        return this.spawners.spawnAirTransport(faction, x, y);
    }

    public garrisonUnit(unitId: number, hostId: number): boolean {
        return this.garrisonManager.garrisonUnit(unitId, hostId);
    }

    public ungarrisonAll(hostId: number): void {
        this.garrisonManager.ungarrisonAll(hostId);
    }

    public spawnBarracks(faction: number, x: number, y: number): number {
        return this.spawners.spawnBarracks(faction, x, y);
    }

    public spawnBlacksmith(faction: number, x: number, y: number): number {
        return this.spawners.spawnBlacksmith(faction, x, y);
    }

    public spawnCavalry(faction: number, x: number, y: number): number {
        return this.spawners.spawnCavalry(faction, x, y);
    }

    public spawnCorpse(x: number, y: number): number {
        return this.spawners.spawnCorpse(x, y);
    }

    public spawnSkeleton(faction: number, x: number, y: number): number {
        return this.spawners.spawnSkeleton(faction, x, y);
    }

    public spawnSkeletonArcher(faction: number, x: number, y: number): number {
        return this.spawners.spawnSkeletonArcher(faction, x, y);
    }

    public spawnZombie(faction: number, x: number, y: number): number {
        return this.spawners.spawnZombie(faction, x, y);
    }

    public spawnGiantZombie(faction: number, x: number, y: number): number {
        return this.spawners.spawnGiantZombie(faction, x, y);
    }

    public spawnPaladin(faction: number, x: number, y: number): number {
        return this.spawners.spawnPaladin(faction, x, y);
    }

    public spawnStormseer(faction: number, x: number, y: number): number {
        return this.spawners.spawnStormseer(faction, x, y);
    }

    public spawnForestAvatar(faction: number, x: number, y: number): number {
        return this.spawners.spawnForestAvatar(faction, x, y);
    }

    public spawnGraveKnight(faction: number, x: number, y: number): number {
        return this.spawners.spawnGraveKnight(faction, x, y);
    }

    public spawnTotemWolf(faction: number, x: number, y: number): number {
        return this.spawners.spawnTotemWolf(faction, x, y);
    }

    /** Applies a paid UPGRADE_BUILDING order to a tower branch. */
    public applyTowerUpgrade(id: number, toType: 'CannonTower' | 'MagicTower' | 'GuardTower'): void {
        this.techManager.applyTowerUpgrade(id, toType);
    }

    public upgradeTower = (id: number, toType: 'CannonTower' | 'MagicTower' | 'GuardTower') => {
        this.techManager.upgradeTower(id, toType);
    };

    public researchUpgrade = (type: UpgradeTechType, sourceId?: number, faction: number = 0): boolean => {
        return this.techManager.researchUpgrade(type, sourceId, faction);
    };

    public spawnProjectile = (x: number, y: number, vx: number, vy: number, damage: number, faction: number, isExplosive: boolean = false, damageType?: number, targetDist: number = 0): number => {
        return this.projectileManager.spawn({
            x, y, vx, vy, damage, faction, isExplosive, damageType, targetDist
        });
    };


    public spawnParticle = (x: number, y: number, color: number, size: number, life: number, vx: number, vy: number) => {
        this.game.effectManager.spawnParticle(x, y, color, size, life, vx, vy);
    }

    public spawnUnitByName(unitName: string, faction: number, x: number, y: number): void {
        this.placementManager.spawnUnitByName(unitName, faction, x, y);
    }

    public spawnHeavyMortarTeam(faction: number, x: number, y: number): number {
        return this.spawners.spawnHeavyMortarTeam(faction, x, y);
    }

    public spawnGatlingHMGTeam(faction: number, x: number, y: number): number {
        return this.spawners.spawnGatlingHMGTeam(faction, x, y);
    }

    public spawnAntiArmorCannonTeam(faction: number, x: number, y: number): number {
        return this.spawners.spawnAntiArmorCannonTeam(faction, x, y);
    }

    public spawnAltar(faction: number, x: number, y: number): number {
        return this.spawners.spawnAltar(faction, x, y);
    }

    public spawnTavern(x: number, y: number): number {
        return this.spawners.spawnTavern(x, y);
    }

    public spawnCaskwarden(faction: number, x: number, y: number): number {
        return this.spawners.spawnCaskwarden(faction, x, y);
    }

    public spawnDarkRanger(faction: number, x: number, y: number): number {
        return this.spawners.spawnDarkRanger(faction, x, y);
    }

    // --- FACTION NAVAL RECRUITS ---
    public spawnBoneGalleon(faction: number, x: number, y: number): number {
        return this.factionRecruitManager.spawnBoneGalleon(faction, x, y);
    }

    public spawnWraithRaider(faction: number, x: number, y: number): number {
        return this.factionRecruitManager.spawnWraithRaider(faction, x, y);
    }

    public spawnOrcJuggernaut(faction: number, x: number, y: number): number {
        return this.factionRecruitManager.spawnOrcJuggernaut(faction, x, y);
    }

    public spawnRaiderSkiff(faction: number, x: number, y: number): number {
        return this.factionRecruitManager.spawnRaiderSkiff(faction, x, y);
    }

    public spawnDragonTurtle(faction: number, x: number, y: number): number {
        return this.factionRecruitManager.spawnDragonTurtle(faction, x, y);
    }

    public spawnGlaiveClipper(faction: number, x: number, y: number): number {
        return this.factionRecruitManager.spawnGlaiveClipper(faction, x, y);
    }

    // --- FACTION AERIAL RECRUITS ---
    public spawnStoneshrike(faction: number, x: number, y: number): number {
        return this.factionRecruitManager.spawnStoneshrike(faction, x, y);
    }

    public spawnRimeDrake(faction: number, x: number, y: number): number {
        return this.factionRecruitManager.spawnRimeDrake(faction, x, y);
    }

    public spawnAshwingRider(faction: number, x: number, y: number): number {
        return this.factionRecruitManager.spawnAshwingRider(faction, x, y);
    }

    public spawnAetherSkiff(faction: number, x: number, y: number): number {
        return this.factionRecruitManager.spawnAetherSkiff(faction, x, y);
    }

    public spawnThornwingRider(faction: number, x: number, y: number): number {
        return this.factionRecruitManager.spawnThornwingRider(faction, x, y);
    }

    public spawnTwinmaw(faction: number, x: number, y: number): number {
        return this.factionRecruitManager.spawnTwinmaw(faction, x, y);
    }

    // --- FACTION DOCKS & RECRUITMENT STRUCTURES ---
    public spawnAviary(faction: number, x: number, y: number): number {
        return this.factionRecruitManager.spawnAviary(faction, x, y);
    }

    public spawnBestiary(faction: number, x: number, y: number): number {
        return this.factionRecruitManager.spawnBestiary(faction, x, y);
    }

    public spawnBoneyard(faction: number, x: number, y: number): number {
        return this.factionRecruitManager.spawnBoneyard(faction, x, y);
    }

    public spawnAncientOfWind(faction: number, x: number, y: number): number {
        return this.factionRecruitManager.spawnAncientOfWind(faction, x, y);
    }

    public spawnCursedDock(faction: number, x: number, y: number): number {
        return this.factionRecruitManager.spawnCursedDock(faction, x, y);
    }

    public spawnOrcShipyard(faction: number, x: number, y: number): number {
        return this.factionRecruitManager.spawnOrcShipyard(faction, x, y);
    }

    public spawnElvenAnchorage(faction: number, x: number, y: number): number {
        return this.factionRecruitManager.spawnElvenAnchorage(faction, x, y);
    }

    public toggleStoneshrikeStoneForm(id: number): void {
        this.statusEffectManager.toggleStoneshrikeStoneForm(id);
    }

    public toggleTurtleSubmerge(id: number): void {
        this.statusEffectManager.toggleTurtleSubmerge(id);
    }

    public spawnFactionDock(faction: number, x: number, y: number): number {
        return this.factionRecruitManager.spawnFactionDock(faction, x, y);
    }

    public spawnAirBuilding(faction: number, x: number, y: number): number {
        return this.factionRecruitManager.spawnAirBuilding(faction, x, y);
    }

    public spawnKeep(faction: number, x: number, y: number): number {
        return this.factionRecruitManager.spawnKeep(faction, x, y);
    }

    public spawnStronghold(faction: number, x: number, y: number): number {
        return this.factionRecruitManager.spawnStronghold(faction, x, y);
    }

    public spawnFortress(faction: number, x: number, y: number): number {
        return this.factionRecruitManager.spawnFortress(faction, x, y);
    }

    public spawnHallsOfTheDead(faction: number, x: number, y: number): number {
        return this.factionRecruitManager.spawnHallsOfTheDead(faction, x, y);
    }

    public spawnBlackCitadel(faction: number, x: number, y: number): number {
        return this.factionRecruitManager.spawnBlackCitadel(faction, x, y);
    }

    public spawnTreeOfAges(faction: number, x: number, y: number): number {
        return this.factionRecruitManager.spawnTreeOfAges(faction, x, y);
    }

    public spawnTreeOfEternity(faction: number, x: number, y: number): number {
        return this.factionRecruitManager.spawnTreeOfEternity(faction, x, y);
    }

    public spawnMilitia(faction: number, x: number, y: number): number {
        return this.factionRecruitManager.spawnMilitia(faction, x, y);
    }

    public upgradeTownHall(id: number): boolean {
        return this.factionRecruitManager.upgradeTownHall(id);
    }

    public callToArms(baseId: number): void {
        this.statusEffectManager.callToArms(baseId);
    }

    public returnToWork(baseId: number): void {
        this.statusEffectManager.returnToWork(baseId);
    }

    public toggleTreeRoot(treeId: number): void {
        this.statusEffectManager.toggleTreeRoot(treeId);
    }

    // --- NEUTRAL CREEP CAMPS & WORLD BOSSES ---
    public spawnGnollWarden(faction: number, x: number, y: number, tier: number = 0): number {
        return this.creepCampManager.spawnGnollWarden(faction, x, y, tier);
    }

    public spawnForestKobold(faction: number, x: number, y: number, tier: number = 0): number {
        return this.creepCampManager.spawnForestKobold(faction, x, y, tier);
    }

    public spawnWildBoar(faction: number, x: number, y: number, tier: number = 0): number {
        return this.creepCampManager.spawnWildBoar(faction, x, y, tier);
    }

    public spawnOgreMageCreep(faction: number, x: number, y: number, tier: number = 1): number {
        return this.creepCampManager.spawnOgreMageCreep(faction, x, y, tier);
    }

    public spawnRockGolem(faction: number, x: number, y: number, tier: number = 1): number {
        return this.creepCampManager.spawnRockGolem(faction, x, y, tier);
    }

    public spawnFrostWolf(faction: number, x: number, y: number, tier: number = 1): number {
        return this.creepCampManager.spawnFrostWolf(faction, x, y, tier);
    }

    public spawnDragonWhelp(faction: number, x: number, y: number, tier: number = 2): number {
        return this.creepCampManager.spawnDragonWhelp(faction, x, y, tier);
    }

    public spawnFleshhulkMarauder(faction: number, x: number, y: number, tier: number = 2): number {
        return this.creepCampManager.spawnFleshhulkMarauder(faction, x, y, tier);
    }

    public spawnSeaGiant(faction: number, x: number, y: number, tier: number = 2): number {
        return this.creepCampManager.spawnSeaGiant(faction, x, y, tier);
    }

    // --- EPIC WORLD BOSSES ---
    public spawnMountainTitan(faction: number, x: number, y: number): number {
        return this.worldBossManager.spawnMountainTitan(faction, x, y);
    }

    public spawnDragonBroodmother(faction: number, x: number, y: number): number {
        return this.worldBossManager.spawnDragonBroodmother(faction, x, y);
    }

    public spawnSeaLeviathan(faction: number, x: number, y: number): number {
        return this.worldBossManager.spawnSeaLeviathan(faction, x, y);
    }

    // --- NEUTRAL LANDMARKS ---
    public spawnFountainOfHealth(x: number, y: number): number {
        return this.creepCampManager.spawnFountainOfHealth(x, y);
    }

    public spawnFountainOfMana(x: number, y: number): number {
        return this.creepCampManager.spawnFountainOfMana(x, y);
    }

    public spawnGearlingMerchant(x: number, y: number): number {
        return this.creepCampManager.spawnGearlingMerchant(x, y);
    }

    // --- CAMP SPAWN HELPER ---
    public spawnCreepCamp(tier: 'green' | 'orange' | 'red' | 'boss_titan' | 'boss_dragon' | 'boss_kraken', x: number, y: number): void {
        this.creepCampManager.spawnCreepCamp(tier, x, y);
    }

    // --- NAVAL WARFARE OVERHAUL & AMPHIBIOUS OPERATIONS ---

    public spawnNavalMine(faction: number, x: number, y: number): number {
        return this.navalManager.spawnNavalMine(faction, x, y);
    }

    public deploySeaMine(shipId: number): boolean {
        return this.navalManager.deploySeaMine(shipId);
    }

    public grappleShip(attackerShipId: number, targetShipId: number): boolean {
        return this.navalManager.grappleShip(attackerShipId, targetShipId);
    }

    public releaseGrapple(shipId: number) {
        this.navalManager.releaseGrapple(shipId);
    }

    public executeAmphibiousLanding(transportId: number, targetX: number, targetY: number): boolean {
        return this.navalManager.executeAmphibiousLanding(transportId, targetX, targetY);
    }

    public fireShoreBombardment(shipId: number, targetX: number, targetY: number): boolean {
        return this.navalManager.fireShoreBombardment(shipId, targetX, targetY);
    }

    public triggerSonarPing(shipId: number): boolean {
        return this.navalManager.triggerSonarPing(shipId);
    }

    public ramShip(rammerId: number, targetId: number): boolean {
        return this.navalManager.ramShip(rammerId, targetId);
    }


    // --- MERCENARY CAMPS, GEARLING WORKSHOPS & CAPTURABLE OUTPOSTS ---

    public spawnNagaMyrmidon(faction: number, x: number, y: number): number {
        return this.mercenaryOutpostManager.spawnNagaMyrmidon(faction, x, y);
    }

    public spawnOgreMage(faction: number, x: number, y: number): number {
        return this.mercenaryOutpostManager.spawnOgreMage(faction, x, y);
    }

    public spawnGearlingSapper(faction: number, x: number, y: number): number {
        return this.mercenaryOutpostManager.spawnGearlingSapper(faction, x, y);
    }

    public spawnGearlingShredder(faction: number, x: number, y: number): number {
        return this.mercenaryOutpostManager.spawnGearlingShredder(faction, x, y);
    }

    public spawnMercenaryCamp(x: number, y: number): number {
        return this.mercenaryOutpostManager.spawnMercenaryCamp(x, y);
    }

    public spawnGearlingWorkshop(x: number, y: number): number {
        return this.mercenaryOutpostManager.spawnGearlingWorkshop(x, y);
    }

    public spawnClockworkGearling(faction: number, x: number, y: number): number {
        return this.mercenaryOutpostManager.spawnClockworkGearling(faction, x, y);
    }

    public spawnCapturableOutpost(x: number, y: number): number {
        return this.mercenaryOutpostManager.spawnCapturableOutpost(x, y);
    }

    public hireMercenary(campId: number, uType: number, faction: number): boolean {
        return this.mercenaryOutpostManager.hireMercenary(campId, uType, faction);
    }

    public castOgreBloodlust(ogreId: number, targetId: number): boolean {
        return this.mercenaryOutpostManager.castOgreBloodlust(ogreId, targetId);
    }

    public castNagaEnsnare(nagaId: number, targetId: number): boolean {
        return this.mercenaryOutpostManager.castNagaEnsnare(nagaId, targetId);
    }

    public triggerGearlingMapReveal(faction: number, targetX: number, targetY: number): boolean {
        return this.mercenaryOutpostManager.triggerGearlingMapReveal(faction, targetX, targetY);
    }

    public sapperDemolish(sapperId: number, targetId: number): boolean {
        return this.mercenaryOutpostManager.sapperDemolish(sapperId, targetId);
    }

    // --- MARKETPLACES & AUTOMATED TRADE CARAVANS ---

    public spawnMarketplace(faction: number, x: number, y: number): number {
        return this.tradeCaravanManager.spawnMarketplace(faction, x, y);
    }

    public spawnTradeCaravan(faction: number, x: number, y: number): number {
        return this.tradeCaravanManager.spawnTradeCaravan(faction, x, y);
    }

    public assignTradeRoute(caravanId: number, destX: number, destY: number): boolean {
        return this.tradeCaravanManager.assignTradeRoute(caravanId, destX, destY);
    }

    // --- MYSTIC RUNEFORGE & ELEMENTAL SOCKETS ---

    public spawnRuneforge(faction: number, x: number, y: number): number {
        return this.runeforgeManager.spawnRuneforge(faction, x, y);
    }

    public socketHeroRune(heroId: number, slot: "weapon" | "armor", runeType: number): boolean {
        return this.runeforgeManager.socketHeroRune(heroId, slot, runeType);
    }

    public craftAndSocketNearestHero(runeforgeId: number, slot: "weapon" | "armor", runeType: number): boolean {
        return this.runeforgeManager.craftAndSocketNearestHero(runeforgeId, slot, runeType);
    }

    // --- BEAST KENNEL, HERO PET COMPANIONS & MOUNT SYSTEM ---

    public spawnBeastKennel(faction: number, x: number, y: number): number {
        return this.beastKennelManager.spawnBeastKennel(faction, x, y);
    }

    public spawnDireWolf(faction: number, x: number, y: number, heroId: number = -1): number {
        return this.beastKennelManager.spawnDireWolf(faction, x, y, heroId);
    }

    public spawnArmoredBear(faction: number, x: number, y: number, heroId: number = -1): number {
        return this.beastKennelManager.spawnArmoredBear(faction, x, y, heroId);
    }

    public spawnFrostHawk(faction: number, x: number, y: number, heroId: number = -1): number {
        return this.beastKennelManager.spawnFrostHawk(faction, x, y, heroId);
    }

    public spawnShadowPanther(faction: number, x: number, y: number, heroId: number = -1): number {
        return this.beastKennelManager.spawnShadowPanther(faction, x, y, heroId);
    }

    public tamePetForHero(kennelId: number, petType: number): boolean {
        return this.beastKennelManager.tamePetForHero(kennelId, petType);
    }

    public toggleMount(heroId: number): boolean {
        return this.beastKennelManager.toggleMount(heroId);
    }

    public castWolfPounce(petId: number, targetId: number): boolean {
        return this.beastKennelManager.castWolfPounce(petId, targetId);
    }

    public castBearRoar(petId: number): boolean {
        return this.beastKennelManager.castBearRoar(petId);
    }

    public castHawkDive(petId: number, targetId: number): boolean {
        return this.beastKennelManager.castHawkDive(petId, targetId);
    }

    public castPantherAmbush(petId: number, targetId: number): boolean {
        return this.beastKennelManager.castPantherAmbush(petId, targetId);
    }

    public spawnSentryWard(faction: number, x: number, y: number): number {
        return this.mercenaryOutpostManager.spawnSentryWard(faction, x, y);
    }

    public spawnObserverWard(faction: number, x: number, y: number): number {
        return this.mercenaryOutpostManager.spawnObserverWard(faction, x, y);
    }

    public fireFlareGun(unitId: number, targetX: number, targetY: number): boolean {
        return this.mercenaryOutpostManager.fireFlareGun(unitId, targetX, targetY);
    }

    public spawnAncientObelisk(obeliskType: number, x: number, y: number): number {
        return this.runeforgeManager.spawnAncientObelisk(obeliskType, x, y);
    }

    public invokeDivineMiracle(obeliskId: number, targetX: number, targetY: number): boolean {
        return this.runeforgeManager.invokeDivineMiracle(obeliskId, targetX, targetY);
    }

    public rushObeliskCharge(obeliskId: number): boolean {
        return this.runeforgeManager.rushObeliskCharge(obeliskId);
    }

    public spawnRelicVault(faction: number, x: number, y: number): number {
        return this.runeforgeManager.spawnRelicVault(faction, x, y);
    }

    public socketRelic(vaultId: number, slot: 1 | 2 | 3, relicType: number): boolean {
        return this.runeforgeManager.socketRelic(vaultId, slot, relicType);
    }

    public unsocketRelic(vaultId: number, slot: 1 | 2 | 3): boolean {
        return this.runeforgeManager.unsocketRelic(vaultId, slot);
    }

    public activateRelicPower(vaultId: number, slot: 1 | 2 | 3): boolean {
        return this.runeforgeManager.activateRelicPower(vaultId, slot);
    }

    public depositHeroRelicsIntoNearestVault(heroId: number): boolean {
        return this.runeforgeManager.depositHeroRelicsIntoNearestVault(heroId);
    }

    // --- UNDERDARK, PORTALS & DESTRUCTIBLE TERRAIN ---
    public spawnCaveEntrance(x: number, y: number, targetX: number, targetY: number, targetLayer: number, isUnderdarkSelf: boolean = false): number {
        return this.underdarkManager.spawnCaveEntrance(x, y, targetX, targetY, targetLayer, isUnderdarkSelf);
    }

    public spawnTunnelShaft(faction: number, x: number, y: number, targetX: number, targetY: number, targetLayer: number, isUnderdarkSelf: boolean = false): number {
        return this.underdarkManager.spawnTunnelShaft(faction, x, y, targetX, targetY, targetLayer, isUnderdarkSelf);
    }

    public spawnGlowCrystalNode(x: number, y: number): number {
        return this.underdarkManager.spawnGlowCrystalNode(x, y);
    }

    public spawnCaveCrawler(faction: number, x: number, y: number): number {
        return this.underdarkManager.spawnCaveCrawler(faction, x, y);
    }

    public spawnShadowBeholder(faction: number, x: number, y: number): number {
        return this.underdarkManager.spawnShadowBeholder(faction, x, y);
    }

    public spawnMagmaWurm(faction: number, x: number, y: number): number {
        return this.underdarkManager.spawnMagmaWurm(faction, x, y);
    }

    public usePortal(unitId: number, portalId: number): boolean {
        return this.underdarkManager.usePortal(unitId, portalId);
    }

    // --- CELESTIAL FAVOR & DIVINE AVATARS ---
    public spawnArchangel(faction: number, x: number, y: number): number {
        return this.doctrineEliteManager.spawnArchangel(faction, x, y);
    }

    public spawnBloodGodAvatar(faction: number, x: number, y: number): number {
        return this.doctrineEliteManager.spawnBloodGodAvatar(faction, x, y);
    }

    public spawnFrostHarbinger(faction: number, x: number, y: number): number {
        return this.doctrineEliteManager.spawnFrostHarbinger(faction, x, y);
    }

    public spawnAvatarOfElune(faction: number, x: number, y: number): number {
        return this.doctrineEliteManager.spawnAvatarOfElune(faction, x, y);
    }

    public invokeDivineBlessing(faction: number): boolean {
        return this.doctrineEliteManager.invokeDivineBlessing(faction);
    }

    public invokeCelestialWrath(faction: number, x: number, y: number): boolean {
        return this.doctrineEliteManager.invokeCelestialWrath(faction, x, y);
    }

    public summonDivineAvatar(faction: number, x: number, y: number): number {
        return this.doctrineEliteManager.summonDivineAvatar(faction, x, y);
    }

    public assignWorkerToPray(workerId: number): void {
        this.doctrineEliteManager.assignWorkerToPray(workerId);
    }

    public spawnSiegeTower(faction: number, x: number, y: number): number {
        return this.underdarkManager.spawnSiegeTower(faction, x, y);
    }

    public dockSiegeTower(towerId: number, wallId: number): void {
        this.underdarkManager.dockSiegeTower(towerId, wallId);
    }

    public undockSiegeTower(towerId: number): void {
        this.underdarkManager.undockSiegeTower(towerId);
    }

    public spawnRiverBridge(x: number, y: number): number {
        return this.underdarkManager.spawnRiverBridge(x, y);
    }

    public collapseBridge(bridgeId: number): void {
        this.underdarkManager.collapseBridge(bridgeId);
    }

    public repairBridge(bridgeId: number): void {
        this.underdarkManager.repairBridge(bridgeId);
    }

    public spawnCliffCrag(x: number, y: number): number {
        return this.underdarkManager.spawnCliffCrag(x, y);
    }

    public demolishCliff(cliffId: number): void {
        this.underdarkManager.demolishCliff(cliffId);
    }

    public igniteTree(x: number, y: number): void {
        this.underdarkManager.igniteTree(x, y);
    }

    public extinguishWildfires(): void {
        this.underdarkManager.extinguishWildfires();
    }

    // --- DOCTRINE ELITE UNITS & ADVANCED DOCTRINE SPELLS ---
    public spawnScarletInquisitor(faction: number, x: number, y: number): number {
        return this.doctrineEliteManager.spawnScarletInquisitor(faction, x, y);
    }

    public spawnArcaneGolem(faction: number, x: number, y: number): number {
        return this.doctrineEliteManager.spawnArcaneGolem(faction, x, y);
    }

    public spawnIronJuggernaut(faction: number, x: number, y: number): number {
        return this.doctrineEliteManager.spawnIronJuggernaut(faction, x, y);
    }

    public spawnVoidSoulEater(faction: number, x: number, y: number): number {
        return this.doctrineEliteManager.spawnVoidSoulEater(faction, x, y);
    }

    public spawnPlagueFleshhulk(faction: number, x: number, y: number): number {
        return this.doctrineEliteManager.spawnPlagueFleshhulk(faction, x, y);
    }

    public spawnDreadKnight(faction: number, x: number, y: number): number {
        return this.doctrineEliteManager.spawnDreadKnight(faction, x, y);
    }

    public spawnDruidOfTheWild(faction: number, x: number, y: number): number {
        return this.doctrineEliteManager.spawnDruidOfTheWild(faction, x, y);
    }

    public spawnShadowWarden(faction: number, x: number, y: number): number {
        return this.doctrineEliteManager.spawnShadowWarden(faction, x, y);
    }

    public castHolyPyreCleave(casterId: number): void {
        this.doctrineEliteManager.castHolyPyreCleave(casterId);
    }

    public castSpellReflection(casterId: number): void {
        this.doctrineEliteManager.castSpellReflection(casterId);
    }

    public castFlamethrowerBarrage(casterId: number, tx: number, ty: number): void {
        this.doctrineEliteManager.castFlamethrowerBarrage(casterId, tx, ty);
    }

    public castSoulDrain(casterId: number, targetId: number): void {
        this.doctrineEliteManager.castSoulDrain(casterId, targetId);
    }

    public castBileBarrelToss(casterId: number, tx: number, ty: number): void {
        this.doctrineEliteManager.castBileBarrelToss(casterId, tx, ty);
    }

    public castDarkSlumber(casterId: number, targetId: number): void {
        this.doctrineEliteManager.castDarkSlumber(casterId, targetId);
    }

    public toggleDruidBearForm(casterId: number): void {
        this.doctrineEliteManager.toggleDruidBearForm(casterId);
    }

    public castFanOfKnives(casterId: number): void {
        this.doctrineEliteManager.castFanOfKnives(casterId);
    }

    public castShadowBlink(casterId: number, tx: number, ty: number): void {
        this.doctrineEliteManager.castShadowBlink(casterId, tx, ty);
    }

    // --- AERIAL FLEET UNITS & ABILITIES ---
    public spawnSkyCitadel(faction: number, x: number, y: number): number {
        return this.aerialFleetManager.spawnSkyCitadel(faction, x, y);
    }

    public spawnCarpetBomber(faction: number, x: number, y: number): number {
        return this.aerialFleetManager.spawnCarpetBomber(faction, x, y);
    }

    public spawnFlakCannon(faction: number, x: number, y: number): number {
        return this.aerialFleetManager.spawnFlakCannon(faction, x, y);
    }

    public spawnParatrooper(faction: number, x: number, y: number): number {
        return this.aerialFleetManager.spawnParatrooper(faction, x, y);
    }

    public initiateBombingRun(bomberId: number, targetX: number, targetY: number): void {
        this.aerialFleetManager.initiateBombingRun(bomberId, targetX, targetY);
    }

    public launchParatrooperDrop(citadelId: number, targetX: number, targetY: number): void {
        this.aerialFleetManager.launchParatrooperDrop(citadelId, targetX, targetY);
    }

    public fireBroadsideVolley(citadelId: number): void {
        this.aerialFleetManager.fireBroadsideVolley(citadelId);
    }

    public upgradeTowerToFlak(towerId: number): void {
        this.aerialFleetManager.upgradeTowerToFlak(towerId);
    }

    /** Applies a paid UPGRADE_BUILDING order to a flak cannon. */
    public applyFlakUpgrade(towerId: number): void {
        this.aerialFleetManager.applyFlakUpgrade(towerId);
    }

    public spawnTunnelBorer(faction: number, x: number, y: number): number {
        return this.subterraneanManager.spawnTunnelBorer(faction, x, y);
    }

    public spawnEarthShaker(faction: number, x: number, y: number): number {
        return this.subterraneanManager.spawnEarthShaker(faction, x, y);
    }

    public spawnTransitTube(faction: number, x: number, y: number): number {
        return this.subterraneanManager.spawnTransitTube(faction, x, y);
    }

    public toggleBorerBurrow(borerId: number): void {
        this.subterraneanManager.toggleBorerBurrow(borerId);
    }

    public excavateTransitTube(borerId: number): number {
        return this.subterraneanManager.excavateTransitTube(borerId);
    }

    public triggerSeismicFissure(shakerId: number): void {
        this.subterraneanManager.triggerSeismicFissure(shakerId);
    }

    public isBorerBurrowed(id: number): boolean {
        return this.subterraneanManager.isBorerBurrowed(id);
    }

    public getBorerTubeCooldown(id: number): number {
        return this.subterraneanManager.getBorerTubeCooldown(id);
    }

    public getEarthShakerFissureCooldown(id: number): number {
        return this.subterraneanManager.getEarthShakerFissureCooldown(id);
    }

    public getTransitTubeGarrisonCount(id: number): number {
        return this.subterraneanManager.getTransitTubeGarrisonCount(id);
    }

    public garrisonIntoTube(tubeId: number, unitId: number): void {
        this.subterraneanManager.garrisonIntoTube(tubeId, unitId);
    }

    public emergeFromTube(sourceTubeId: number, targetTubeId?: number): void {
        this.subterraneanManager.emergeFromTube(sourceTubeId, targetTubeId);
    }

    // --- ESPIONAGE, INFILTRATION & SABOTAGE ---
    public spawnShadowInfiltrator(faction: number, x: number, y: number): number {
        return this.espionageManager.spawnShadowInfiltrator(faction, x, y);
    }

    public spawnMasterSaboteur(faction: number, x: number, y: number): number {
        return this.espionageManager.spawnMasterSaboteur(faction, x, y);
    }

    public spawnShadowGuild(faction: number, x: number, y: number): number {
        return this.espionageManager.spawnShadowGuild(faction, x, y);
    }

    // --- RADAR, STRONGHOLD CASTLE LIFE & POWER GENERATORS ---
    public spawnRadarTower(faction: number, x: number, y: number): number {
        return this.castleLifeManager.spawnRadarTower(faction, x, y);
    }

    public spawnMobileRadarJammer(faction: number, x: number, y: number): number {
        return this.castleLifeManager.spawnMobileRadarJammer(faction, x, y);
    }

    public spawnGranary(faction: number, x: number, y: number): number {
        return this.castleLifeManager.spawnGranary(faction, x, y);
    }

    public spawnBakery(faction: number, x: number, y: number): number {
        return this.castleLifeManager.spawnBakery(faction, x, y);
    }

    public spawnAppleOrchard(faction: number, x: number, y: number): number {
        return this.castleLifeManager.spawnAppleOrchard(faction, x, y);
    }

    public spawnBrewery(faction: number, x: number, y: number): number {
        return this.castleLifeManager.spawnBrewery(faction, x, y);
    }

    public spawnPitchRig(faction: number, x: number, y: number): number {
        return this.castleLifeManager.spawnPitchRig(faction, x, y);
    }

    public spawnBoilingOilPot(faction: number, x: number, y: number): number {
        return this.castleLifeManager.spawnBoilingOilPot(faction, x, y);
    }

    public spawnDrawbridge(faction: number, x: number, y: number): number {
        return this.castleLifeManager.spawnDrawbridge(faction, x, y);
    }

    public spawnPitchTrap(faction: number, x: number, y: number): number {
        return this.castleLifeManager.spawnPitchTrap(faction, x, y);
    }

    public spawnMoatSection(faction: number, x: number, y: number): number {
        return this.castleLifeManager.spawnMoatSection(faction, x, y);
    }

    public spawnTier1Generator(faction: number, x: number, y: number): number {
        return this.castleLifeManager.spawnTier1Generator(faction, x, y);
    }

    public spawnTier2Generator(faction: number, x: number, y: number): number {
        return this.castleLifeManager.spawnTier2Generator(faction, x, y);
    }

    public spawnTier3Generator(faction: number, x: number, y: number): number {
        return this.castleLifeManager.spawnTier3Generator(faction, x, y);
    }

    public spawnBatteryBank(faction: number, x: number, y: number): number {
        return this.castleLifeManager.spawnBatteryBank(faction, x, y);
    }

    public toggleWorkerDisguise(unitId: number): void {
        this.espionageManager.toggleWorkerDisguise(unitId);
    }

    public siphonGoldVault(infiltratorId: number, targetBuildingId: number): void {
        this.espionageManager.siphonGoldVault(infiltratorId, targetBuildingId);
    }

    public poisonWell(infiltratorId: number, targetBuildingId: number): void {
        this.espionageManager.poisonWell(infiltratorId, targetBuildingId);
    }

    public plantSatchelCharge(saboteurId: number, targetBuildingId: number): void {
        this.espionageManager.plantSatchelCharge(saboteurId, targetBuildingId);
    }

    public sabotageProductionQueue(saboteurId: number, targetBuildingId: number): void {
        this.espionageManager.sabotageProductionQueue(saboteurId, targetBuildingId);
    }

    public bribeEnemyUnit(saboteurId: number, targetUnitId: number): void {
        this.espionageManager.bribeEnemyUnit(saboteurId, targetUnitId);
    }

    public researchEspionageTech(techId: 'deepCover' | 'shrapnelSatchels' | 'nightshadeToxins' | 'spyNetwork', faction: number): boolean {
        return this.espionageManager.researchEspionageTech(techId, faction);
    }

    public isDisguised(id: number): boolean {
        return this.espionageManager.isDisguised(id);
    }

    public getInfiltratorSiphonCooldown(id: number): number {
        return this.espionageManager.getInfiltratorSiphonCooldown(id);
    }

    public getInfiltratorPoisonCooldown(id: number): number {
        return this.espionageManager.getInfiltratorPoisonCooldown(id);
    }

    public getSaboteurSatchelCooldown(id: number): number {
        return this.espionageManager.getSaboteurSatchelCooldown(id);
    }

    public getSaboteurSabotageCooldown(id: number): number {
        return this.espionageManager.getSaboteurSabotageCooldown(id);
    }

    public getSaboteurBriberyCooldown(id: number): number {
        return this.espionageManager.getSaboteurBriberyCooldown(id);
    }

    // ==========================================
    // MINOR CITY-STATES, VASSALAGE & DIPLOMACY
    // ==========================================

    public spawnCityStateStronghold(type: 'centaur' | 'goblin' | 'troll', x: number, y: number): number {
        return this.cityStateManager.spawnCityStateStronghold(type, x, y);
    }

    public spawnCentaurOutrider(faction: number, x: number, y: number): number {
        return this.cityStateManager.spawnCentaurOutrider(faction, x, y);
    }

    public spawnGearlingRocketeer(faction: number, x: number, y: number): number {
        return this.cityStateManager.spawnGearlingRocketeer(faction, x, y);
    }

    public spawnTrollIceBerserker(faction: number, x: number, y: number): number {
        return this.cityStateManager.spawnTrollIceBerserker(faction, x, y);
    }

    public getCityStateByEntityId(entityId: number): CityStateData | undefined {
        return this.cityStateManager.getCityStateByEntityId(entityId);
    }

    public sendCityStateGoldTribute(entityId: number, faction: number): boolean {
        return this.cityStateManager.sendCityStateGoldTribute(entityId, faction);
    }

    public sendCityStateMaterialTribute(entityId: number, faction: number): boolean {
        return this.cityStateManager.sendCityStateMaterialTribute(entityId, faction);
    }

    public updateCityStateSuzerain(cs: CityStateData): void {
        this.cityStateManager.updateCityStateSuzerain(cs);
    }

    public callCityStateToArms(entityId: number, faction: number): boolean {
        return this.cityStateManager.callCityStateToArms(entityId, faction);
    }

    public subjugateCityState(entityId: number, conquerorFaction: number): boolean {
        return this.cityStateManager.subjugateCityState(entityId, conquerorFaction);
    }

    public razeCityState(entityId: number, conquerorFaction: number): boolean {
        return this.cityStateManager.razeCityState(entityId, conquerorFaction);
    }

    public proposeNonAggressionPact(proposingFaction: number): boolean {
        return this.cityStateManager.proposeNonAggressionPact(proposingFaction);
    }

    public breakNonAggressionPact(_faction?: number): boolean {
        return this.cityStateManager.breakNonAggressionPact(_faction);
    }

    public payExtortionTribute(faction: number): boolean {
        return this.cityStateManager.payExtortionTribute(faction);
    }

    public rejectExtortionTribute(_faction?: number): boolean {
        return this.cityStateManager.rejectExtortionTribute(_faction);
    }

    public sendDiplomaticGift(fromFaction: number, _toFaction: number, amount: number): boolean {
        return this.cityStateManager.sendDiplomaticGift(fromFaction, _toFaction, amount);
    }

    // --- Epic Multi-Phase World Bosses & Raid Encounters ---

    public spawnPyreLordIgnis(x: number, y: number): number {
        return this.worldBossManager.spawnPyreLordIgnis(x, y);
    }

    public spawnAbyssalKraken(x: number, y: number): number {
        return this.worldBossManager.spawnAbyssalKraken(x, y);
    }

    public spawnVoidSovereign(x: number, y: number): number {
        return this.worldBossManager.spawnVoidSovereign(x, y);
    }

    public spawnCrushingTentacle(x: number, y: number, bossId: number): number {
        return this.worldBossManager.spawnCrushingTentacle(x, y, bossId);
    }

    public spawnVoidling(x: number, y: number, bossId: number): number {
        return this.worldBossManager.spawnVoidling(x, y, bossId);
    }

    public spawnFireWhelp(x: number, y: number, bossId: number): number {
        return this.worldBossManager.spawnFireWhelp(x, y, bossId);
    }

    public onWorldBossDefeated(bossId: number, slayerFaction: number): void {
        this.worldBossManager.onWorldBossDefeated(bossId, slayerFaction);
    }
}

