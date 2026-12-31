import { CombatSubsystemContainer } from './CombatSubsystems';

/**
 * Spawning facade layer for CombatManager.
 * Groups all unit, building, naval, aerial, creep, landmark, boss, castle-life,
 * generator, radar, and city-state entity creation delegators.
 */
export class CombatSpawningFacade extends CombatSubsystemContainer {
    // --- CORE PLACEMENT & TOWERS ---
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

    public spawnUnitByName(unitName: string, faction: number, x: number, y: number): void {
        this.placementManager.spawnUnitByName(unitName, faction, x, y);
    }

    // --- CORE UNITS, HEROES & STRUCTURES ---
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

    // --- FACTION NAVAL & AERIAL RECRUITS ---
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

    // --- FACTION DOCKS, TIER HALLS & RECRUITMENT STRUCTURES ---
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

    // --- NEUTRAL CREEP CAMPS, LANDMARKS & WORLD BOSSES ---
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

    public spawnMountainTitan(faction: number, x: number, y: number): number {
        return this.worldBossManager.spawnMountainTitan(faction, x, y);
    }

    public spawnDragonBroodmother(faction: number, x: number, y: number): number {
        return this.worldBossManager.spawnDragonBroodmother(faction, x, y);
    }

    public spawnSeaLeviathan(faction: number, x: number, y: number): number {
        return this.worldBossManager.spawnSeaLeviathan(faction, x, y);
    }

    public spawnFountainOfHealth(x: number, y: number): number {
        return this.creepCampManager.spawnFountainOfHealth(x, y);
    }

    public spawnFountainOfMana(x: number, y: number): number {
        return this.creepCampManager.spawnFountainOfMana(x, y);
    }

    public spawnGearlingMerchant(x: number, y: number): number {
        return this.creepCampManager.spawnGearlingMerchant(x, y);
    }

    public spawnCreepCamp(
        tier: 'green' | 'orange' | 'red' | 'boss_titan' | 'boss_dragon' | 'boss_kraken',
        x: number,
        y: number,
    ): void {
        this.creepCampManager.spawnCreepCamp(tier, x, y);
    }

    public spawnNavalMine(faction: number, x: number, y: number): number {
        return this.navalManager.spawnNavalMine(faction, x, y);
    }

    // --- MERCENARIES, OUTPOSTS, TRADE, RUNEFORGE & PETS ---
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

    public spawnMarketplace(faction: number, x: number, y: number): number {
        return this.tradeCaravanManager.spawnMarketplace(faction, x, y);
    }

    public spawnTradeCaravan(faction: number, x: number, y: number): number {
        return this.tradeCaravanManager.spawnTradeCaravan(faction, x, y);
    }

    public spawnRuneforge(faction: number, x: number, y: number): number {
        return this.runeforgeManager.spawnRuneforge(faction, x, y);
    }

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

    public spawnSentryWard(faction: number, x: number, y: number): number {
        return this.mercenaryOutpostManager.spawnSentryWard(faction, x, y);
    }

    public spawnObserverWard(faction: number, x: number, y: number): number {
        return this.mercenaryOutpostManager.spawnObserverWard(faction, x, y);
    }

    public spawnAncientObelisk(obeliskType: number, x: number, y: number): number {
        return this.runeforgeManager.spawnAncientObelisk(obeliskType, x, y);
    }

    public spawnRelicVault(faction: number, x: number, y: number): number {
        return this.runeforgeManager.spawnRelicVault(faction, x, y);
    }

    // --- UNDERDARK, CELESTIAL, DOCTRINE, AERIAL & SUBTERRANEAN ---
    public spawnCaveEntrance(
        x: number,
        y: number,
        targetX: number,
        targetY: number,
        targetLayer: number,
        isUnderdarkSelf: boolean = false,
    ): number {
        return this.underdarkManager.spawnCaveEntrance(x, y, targetX, targetY, targetLayer, isUnderdarkSelf);
    }

    public spawnTunnelShaft(
        faction: number,
        x: number,
        y: number,
        targetX: number,
        targetY: number,
        targetLayer: number,
        isUnderdarkSelf: boolean = false,
    ): number {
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

    public spawnSiegeTower(faction: number, x: number, y: number): number {
        return this.underdarkManager.spawnSiegeTower(faction, x, y);
    }

    public spawnRiverBridge(x: number, y: number): number {
        return this.underdarkManager.spawnRiverBridge(x, y);
    }

    public spawnCliffCrag(x: number, y: number): number {
        return this.underdarkManager.spawnCliffCrag(x, y);
    }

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

    public spawnTunnelBorer(faction: number, x: number, y: number): number {
        return this.subterraneanManager.spawnTunnelBorer(faction, x, y);
    }

    public spawnEarthShaker(faction: number, x: number, y: number): number {
        return this.subterraneanManager.spawnEarthShaker(faction, x, y);
    }

    public spawnTransitTube(faction: number, x: number, y: number): number {
        return this.subterraneanManager.spawnTransitTube(faction, x, y);
    }

    // --- ESPIONAGE, RADAR, CASTLE LIFE & POWER GENERATORS ---
    public spawnShadowInfiltrator(faction: number, x: number, y: number): number {
        return this.espionageManager.spawnShadowInfiltrator(faction, x, y);
    }

    public spawnMasterSaboteur(faction: number, x: number, y: number): number {
        return this.espionageManager.spawnMasterSaboteur(faction, x, y);
    }

    public spawnShadowGuild(faction: number, x: number, y: number): number {
        return this.espionageManager.spawnShadowGuild(faction, x, y);
    }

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

    // --- CITY-STATES & RAID WORLD BOSSES ---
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
}
