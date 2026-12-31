import type { CityStateData } from '../../ecs/Components';
import type { HeroAbilityType } from '../../combat/AbilityExecutor';
import type { UpgradeTechType } from '../../combat/TechManager';
import { CombatSpawningFacade } from './CombatSpawningFacade';

/**
 * Tactical ability, tech, fortification, espionage, naval, subterranean,
 * aerial, and city-state diplomacy facade layer for CombatManager.
 */
export class CombatTacticalFacade extends CombatSpawningFacade {
    // --- HERO ABILITIES & AUTO-CAST ---
    public castHeroAbility(ability: HeroAbilityType): void {
        this.abilityExecutor.castHeroAbility(ability);
    }

    public toggleAutoCast(entityId: number, abilityFlag: number): void {
        this.abilityExecutor.toggleAutoCast(entityId, abilityFlag);
    }

    public isAutoCastEnabled(entityId: number, abilityFlag: number): boolean {
        return this.abilityExecutor.isAutoCastEnabled(entityId, abilityFlag);
    }

    public castHeroAbilityForEntity(i: number, ability: string): void {
        this.abilityExecutor.castHeroAbilityForEntity(i, ability);
    }

    public updateTacticalMicroAndAutoCast(dt: number): void {
        this.abilityExecutor.updateTacticalMicroAndAutoCast(dt);
    }

    // --- FORTIFICATIONS & GARRISON ---
    public toggleGate(gateId: number): void {
        this.fortificationManager.toggleGate(gateId);
    }

    public setGateState(gateId: number, state: 0 | 1 | 2): void {
        this.fortificationManager.setGateState(gateId, state);
    }

    public mountArcherOnWall(unitId: number, wallId: number): boolean {
        return this.fortificationManager.mountArcherOnWall(unitId, wallId);
    }

    public dismountWall(wallId: number): void {
        this.fortificationManager.dismountWall(wallId);
    }

    public repairFortification(workerId: number, targetId: number): void {
        this.fortificationManager.repairFortification(workerId, targetId);
    }

    public garrisonUnit(unitId: number, hostId: number): boolean {
        return this.garrisonManager.garrisonUnit(unitId, hostId);
    }

    public ungarrisonAll(hostId: number): void {
        this.garrisonManager.ungarrisonAll(hostId);
    }

    // --- TECH, TOWER & TOWN HALL UPGRADES ---
    /** Applies a paid UPGRADE_BUILDING order to a tower branch. */
    public applyTowerUpgrade(id: number, toType: 'CannonTower' | 'MagicTower' | 'GuardTower'): void {
        this.techManager.applyTowerUpgrade(id, toType);
    }

    public upgradeTower = (id: number, toType: 'CannonTower' | 'MagicTower' | 'GuardTower'): void => {
        this.techManager.upgradeTower(id, toType);
    };

    public researchUpgrade = (type: UpgradeTechType, sourceId?: number, faction: number = 0): boolean => {
        return this.techManager.researchUpgrade(type, sourceId, faction);
    };

    public upgradeTownHall(id: number): boolean {
        return this.factionRecruitManager.upgradeTownHall(id);
    }

    // --- STATUS TOGGLES & BASE CALLS ---
    public toggleStoneshrikeStoneForm(id: number): void {
        this.statusEffectManager.toggleStoneshrikeStoneForm(id);
    }

    public toggleTurtleSubmerge(id: number): void {
        this.statusEffectManager.toggleTurtleSubmerge(id);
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

    // --- NAVAL OPERATIONS ---
    public deploySeaMine(shipId: number): boolean {
        return this.navalManager.deploySeaMine(shipId);
    }

    public grappleShip(attackerShipId: number, targetShipId: number): boolean {
        return this.navalManager.grappleShip(attackerShipId, targetShipId);
    }

    public releaseGrapple(shipId: number): void {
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

    // --- MERCENARIES, TRADE, RUNEFORGE, PETS & RELICS ---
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

    public fireFlareGun(unitId: number, targetX: number, targetY: number): boolean {
        return this.mercenaryOutpostManager.fireFlareGun(unitId, targetX, targetY);
    }

    public assignTradeRoute(caravanId: number, destX: number, destY: number): boolean {
        return this.tradeCaravanManager.assignTradeRoute(caravanId, destX, destY);
    }

    public socketHeroRune(heroId: number, slot: 'weapon' | 'armor', runeType: number): boolean {
        return this.runeforgeManager.socketHeroRune(heroId, slot, runeType);
    }

    public craftAndSocketNearestHero(runeforgeId: number, slot: 'weapon' | 'armor', runeType: number): boolean {
        return this.runeforgeManager.craftAndSocketNearestHero(runeforgeId, slot, runeType);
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

    public invokeDivineMiracle(obeliskId: number, targetX: number, targetY: number, faction?: number): boolean {
        return this.runeforgeManager.invokeDivineMiracle(obeliskId, targetX, targetY, faction);
    }

    public rushObeliskCharge(obeliskId: number): boolean {
        return this.runeforgeManager.rushObeliskCharge(obeliskId);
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

    // --- UNDERDARK, CELESTIAL & DOCTRINE SPELLS ---
    public usePortal(unitId: number, portalId: number): boolean {
        return this.underdarkManager.usePortal(unitId, portalId);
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

    public dockSiegeTower(towerId: number, wallId: number): void {
        this.underdarkManager.dockSiegeTower(towerId, wallId);
    }

    public undockSiegeTower(towerId: number): void {
        this.underdarkManager.undockSiegeTower(towerId);
    }

    public collapseBridge(bridgeId: number): void {
        this.underdarkManager.collapseBridge(bridgeId);
    }

    public repairBridge(bridgeId: number): void {
        this.underdarkManager.repairBridge(bridgeId);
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

    // --- AERIAL & SUBTERRANEAN OPERATIONS ---
    public initiateBombingRun(bomberId: number, targetX: number, targetY: number): void {
        this.aerialFleetManager.initiateBombingRun(bomberId, targetX, targetY);
    }

    public launchParatrooperDrop(citadelId: number, targetX: number, targetY: number): void {
        this.aerialFleetManager.launchParatrooperDrop(citadelId, targetX, targetY);
    }

    public fireBroadsideVolley(citadelId: number): void {
        this.aerialFleetManager.fireBroadsideVolley(citadelId);
    }

    public getAerialSummary(faction: number) {
        return this.aerialFleetManager.getAerialSummary(faction);
    }

    public fireAllReadyAerialBroadsides(faction: number): number {
        return this.aerialFleetManager.fireAllReadyBroadsides(faction);
    }

    public launchReadyParatrooperDrops(faction: number, targetX?: number, targetY?: number): number {
        return this.aerialFleetManager.launchReadyParatrooperDrops(faction, targetX, targetY);
    }

    public upgradeTowerToFlak(towerId: number): void {
        this.aerialFleetManager.upgradeTowerToFlak(towerId);
    }

    /** Applies a paid UPGRADE_BUILDING order to a flak cannon. */
    public applyFlakUpgrade(towerId: number): void {
        this.aerialFleetManager.applyFlakUpgrade(towerId);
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

    public getSubterraneanSummary(faction: number) {
        return this.subterraneanManager.getSubterraneanSummary(faction);
    }

    public setAllBorersBurrowed(faction: number, burrowed: boolean): number {
        return this.subterraneanManager.setAllBorersBurrowed(faction, burrowed);
    }

    public triggerReadyFissures(faction: number): number {
        return this.subterraneanManager.triggerReadyFissures(faction);
    }

    public emergeAllTubes(faction: number): number {
        return this.subterraneanManager.emergeAllTubes(faction);
    }

    // --- ESPIONAGE & SABOTAGE ---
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

    public researchEspionageTech(
        techId: 'deepCover' | 'shrapnelSatchels' | 'nightshadeToxins' | 'spyNetwork',
        faction: number,
    ): boolean {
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

    public getCovertOpsSummary(faction: number) {
        return this.espionageManager.getCovertOpsSummary(faction);
    }

    public setAllInfiltratorsDisguised(faction: number, disguised: boolean): number {
        return this.espionageManager.setAllDisguised(faction, disguised);
    }

    public executeOpportunisticSpyOps(faction: number): number {
        return this.espionageManager.executeOpportunisticOps(faction);
    }

    // --- CITY-STATE SUZERAINTY & MAJOR DIPLOMACY ---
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

    public sendDiplomaticGift(fromFaction: number, toFaction: number, amount: number): boolean {
        return this.cityStateManager.sendDiplomaticGift(fromFaction, toFaction, amount);
    }

    // --- WORLD BOSS EVENTS ---
    public onWorldBossDefeated(bossId: number, slayerFaction: number): void {
        this.worldBossManager.onWorldBossDefeated(bossId, slayerFaction);
    }
}
