import type { Game } from '../Game';
import { UnitSpawner } from './UnitSpawner';
import { BuildingSpawner } from './BuildingSpawner';
import { NavalSpawner } from './NavalSpawner';
import { HeroSpawner } from './HeroSpawner';
import { BossSpawner } from './BossSpawner';
import { NeutralSpawner } from './NeutralSpawner';

export class SpawnerManager {
    public game: Game;

    public units: UnitSpawner;
    public buildings: BuildingSpawner;
    public naval: NavalSpawner;
    public heroes: HeroSpawner;
    public bosses: BossSpawner;
    public neutrals: NeutralSpawner;

    constructor(game: Game) {
        this.game = game;

        this.units = new UnitSpawner(game);
        this.buildings = new BuildingSpawner(game);
        this.naval = new NavalSpawner(game);
        this.heroes = new HeroSpawner(game);
        this.bosses = new BossSpawner(game);
        this.neutrals = new NeutralSpawner(game);
    }

    // Direct Delegation Facade
    // Units
    public spawnWorker(x: number, y: number, faction: number = 0): number { return this.units.spawnWorker(x, y, faction); }
    public spawnFighter(faction: number, x: number, y: number): number { return this.units.spawnFighter(faction, x, y); }
    public spawnPikeman(faction: number, x: number, y: number): number { return this.units.spawnPikeman(faction, x, y); }
    public spawnArcher(faction: number, x: number, y: number): number { return this.units.spawnArcher(faction, x, y); }
    public spawnHealer(faction: number, x: number, y: number): number { return this.units.spawnHealer(faction, x, y); }
    public spawnCavalry(faction: number, x: number, y: number): number { return this.units.spawnCavalry(faction, x, y); }
    public spawnCatapult(faction: number, x: number, y: number): number { return this.units.spawnCatapult(faction, x, y); }
    public spawnStormwing(faction: number, x: number, y: number): number { return this.units.spawnStormwing(faction, x, y); }
    public spawnBoneDragon(faction: number, x: number, y: number): number { return this.units.spawnBoneDragon(faction, x, y); }
    public spawnBatteringRam(faction: number, x: number, y: number): number { return this.units.spawnBatteringRam(faction, x, y); }
    public spawnCarrionCart(faction: number, x: number, y: number): number { return this.units.spawnCarrionCart(faction, x, y); }
    public spawnMage(faction: number, x: number, y: number): number { return this.units.spawnMage(faction, x, y); }
    public spawnRimecaller(faction: number, x: number, y: number): number { return this.units.spawnRimecaller(faction, x, y); }
    public spawnMoonstalker(faction: number, x: number, y: number): number { return this.units.spawnMoonstalker(faction, x, y); }
    public spawnSylvanArcher(faction: number, x: number, y: number): number { return this.units.spawnSylvanArcher(faction, x, y); }
    public spawnBriarkin(faction: number, x: number, y: number): number { return this.units.spawnBriarkin(faction, x, y); }
    public spawnBoughBallista(faction: number, x: number, y: number): number { return this.units.spawnBoughBallista(faction, x, y); }
    public spawnMilitia(faction: number, x: number, y: number): number { return this.units.spawnMilitia(faction, x, y); }
    public spawnClockworkGearling(faction: number, x: number, y: number): number { return this.units.spawnClockworkGearling(faction, x, y); }
    public spawnShadowInfiltrator(faction: number, x: number, y: number): number { return this.units.spawnShadowInfiltrator(faction, x, y); }
    public spawnMasterSaboteur(faction: number, x: number, y: number): number { return this.units.spawnMasterSaboteur(faction, x, y); }

    // Buildings
    public spawnBase(faction: number, x: number, y: number): number { return this.buildings.spawnBase(faction, x, y); }
    public spawnBarracks(faction: number, x: number, y: number): number { return this.buildings.spawnBarracks(faction, x, y); }
    public spawnBlacksmith(faction: number, x: number, y: number): number { return this.buildings.spawnBlacksmith(faction, x, y); }
    public spawnTower(faction: number, x: number, y: number): number { return this.buildings.spawnTower(faction, x, y); }
    public spawnCannonTower(faction: number, x: number, y: number): number { return this.buildings.spawnCannonTower(faction, x, y); }
    public spawnMagicTower(faction: number, x: number, y: number): number { return this.buildings.spawnMagicTower(faction, x, y); }
    public spawnGuardTower(faction: number, x: number, y: number): number { return this.buildings.spawnGuardTower(faction, x, y); }
    public spawnCoastalCannon(faction: number, x: number, y: number): number { return this.buildings.spawnCoastalCannon(faction, x, y); }
    public spawnCastle(faction: number, x: number, y: number): number { return this.buildings.spawnCastle(faction, x, y); }
    public spawnWall(faction: number, x: number, y: number): number { return this.buildings.spawnWall(faction, x, y); }
    public spawnGate(faction: number, x: number, y: number): number { return this.buildings.spawnGate(faction, x, y); }
    public spawnSiegeWorkshop(faction: number, x: number, y: number): number { return this.buildings.spawnSiegeWorkshop(faction, x, y); }
    public spawnLumberMill(faction: number, x: number, y: number): number { return this.buildings.spawnLumberMill(faction, x, y); }
    public spawnGoldMine(faction: number, x: number, y: number): number { return this.buildings.spawnGoldMine(faction, x, y); }
    public spawnKeep(faction: number, x: number, y: number): number { return this.buildings.spawnKeep(faction, x, y); }
    public spawnStronghold(faction: number, x: number, y: number): number { return this.buildings.spawnStronghold(faction, x, y); }
    public spawnFortress(faction: number, x: number, y: number): number { return this.buildings.spawnFortress(faction, x, y); }
    public spawnHallsOfTheDead(faction: number, x: number, y: number): number { return this.buildings.spawnHallsOfTheDead(faction, x, y); }
    public spawnBlackCitadel(faction: number, x: number, y: number): number { return this.buildings.spawnBlackCitadel(faction, x, y); }
    public spawnTreeOfAges(faction: number, x: number, y: number): number { return this.buildings.spawnTreeOfAges(faction, x, y); }
    public spawnTreeOfEternity(faction: number, x: number, y: number): number { return this.buildings.spawnTreeOfEternity(faction, x, y); }

    // Naval
    public spawnShipyard(faction: number, x: number, y: number): number { return this.naval.spawnShipyard(faction, x, y); }
    public spawnBattleship(faction: number, x: number, y: number): number { return this.naval.spawnBattleship(faction, x, y); }
    public spawnFrigate(faction: number, x: number, y: number): number { return this.naval.spawnFrigate(faction, x, y); }
    public spawnTransportShip(faction: number, x: number, y: number): number { return this.naval.spawnTransportShip(faction, x, y); }
    public spawnBoneGalleon(faction: number, x: number, y: number): number { return this.naval.spawnBoneGalleon(faction, x, y); }
    public spawnOrcJuggernaut(faction: number, x: number, y: number): number { return this.naval.spawnOrcJuggernaut(faction, x, y); }
    public spawnDragonTurtle(faction: number, x: number, y: number): number { return this.naval.spawnDragonTurtle(faction, x, y); }
    public spawnGlaiveClipper(faction: number, x: number, y: number): number { return this.naval.spawnGlaiveClipper(faction, x, y); }
    public spawnNavalMine(faction: number, x: number, y: number): number { return this.naval.spawnNavalMine(faction, x, y); }

    // Heroes
    public spawnKing(faction: number, x: number, y: number): number { return this.heroes.spawnKing(faction, x, y); }
    public spawnNecromancer(faction: number, x: number, y: number): number { return this.heroes.spawnNecromancer(faction, x, y); }
    public spawnPaladin(faction: number, x: number, y: number): number { return this.heroes.spawnPaladin(faction, x, y); }
    public spawnStormseer(faction: number, x: number, y: number): number { return this.heroes.spawnStormseer(faction, x, y); }
    public spawnForestAvatar(faction: number, x: number, y: number): number { return this.heroes.spawnForestAvatar(faction, x, y); }
    public spawnGraveKnight(faction: number, x: number, y: number): number { return this.heroes.spawnGraveKnight(faction, x, y); }
    public spawnCaskwarden(faction: number, x: number, y: number): number { return this.heroes.spawnCaskwarden(faction, x, y); }
    public spawnDarkRanger(faction: number, x: number, y: number): number { return this.heroes.spawnDarkRanger(faction, x, y); }

    // Bosses
    public spawnPyreLordIgnis(x: number, y: number): number { return this.bosses.spawnPyreLordIgnis(x, y); }
    public spawnAbyssalKraken(x: number, y: number): number { return this.bosses.spawnAbyssalKraken(x, y); }
    public spawnVoidSovereign(x: number, y: number): number { return this.bosses.spawnVoidSovereign(x, y); }
    public spawnCrushingTentacle(x: number, y: number, bossId: number): number { return this.bosses.spawnCrushingTentacle(x, y, bossId); }
    public spawnVoidling(x: number, y: number, bossId: number): number { return this.bosses.spawnVoidling(x, y, bossId); }
    public spawnFireWhelp(x: number, y: number, bossId: number): number { return this.bosses.spawnFireWhelp(x, y, bossId); }
    public spawnHighRimecallerBoss(faction: number, x: number, y: number): number { return this.bosses.spawnHighRimecallerBoss(faction, x, y); }
    public spawnMountainTitan(faction: number, x: number, y: number): number { return this.bosses.spawnMountainTitan(faction, x, y); }
    public spawnDragonBroodmother(faction: number, x: number, y: number): number { return this.bosses.spawnDragonBroodmother(faction, x, y); }
    public spawnSeaLeviathan(faction: number, x: number, y: number): number { return this.bosses.spawnSeaLeviathan(faction, x, y); }

    // Neutrals & Landmarks
    public spawnFountainOfHealth(x: number, y: number): number { return this.neutrals.spawnFountainOfHealth(x, y); }
    public spawnFountainOfMana(x: number, y: number): number { return this.neutrals.spawnFountainOfMana(x, y); }
    public spawnGearlingMerchant(x: number, y: number): number { return this.neutrals.spawnGearlingMerchant(x, y); }
    public spawnMercenaryCamp(x: number, y: number): number { return this.neutrals.spawnMercenaryCamp(x, y); }
    public spawnGnollWarden(faction: number, x: number, y: number, tier?: number): number { return this.neutrals.spawnGnollWarden(faction, x, y, tier); }
    public spawnForestKobold(faction: number, x: number, y: number, tier?: number): number { return this.neutrals.spawnForestKobold(faction, x, y, tier); }
    public spawnWildBoar(faction: number, x: number, y: number, tier?: number): number { return this.neutrals.spawnWildBoar(faction, x, y, tier); }
    public spawnOgreMageCreep(faction: number, x: number, y: number, tier?: number): number { return this.neutrals.spawnOgreMageCreep(faction, x, y, tier); }
    public spawnRockGolem(faction: number, x: number, y: number, tier?: number): number { return this.neutrals.spawnRockGolem(faction, x, y, tier); }
    public spawnFrostWolf(faction: number, x: number, y: number, tier?: number): number { return this.neutrals.spawnFrostWolf(faction, x, y, tier); }
    public spawnDragonWhelp(faction: number, x: number, y: number, tier?: number): number { return this.neutrals.spawnDragonWhelp(faction, x, y, tier); }
    public spawnFleshhulkMarauder(faction: number, x: number, y: number, tier?: number): number { return this.neutrals.spawnFleshhulkMarauder(faction, x, y, tier); }
    public spawnSeaGiant(faction: number, x: number, y: number, tier?: number): number { return this.neutrals.spawnSeaGiant(faction, x, y, tier); }
    public spawnCreepCamp(tier: 'green' | 'orange' | 'red' | 'boss_titan' | 'boss_dragon' | 'boss_kraken', x: number, y: number): void {
        if (tier === 'boss_titan') {
            this.spawnMountainTitan(2, x, y);
        } else if (tier === 'boss_dragon') {
            this.spawnDragonBroodmother(2, x, y);
        } else if (tier === 'boss_kraken') {
            this.spawnSeaLeviathan(2, x, y);
        } else {
            this.neutrals.spawnCreepCamp(tier, x, y);
        }
    }

    public spawnCorpse(x: number, y: number): number { return this.units.spawnCorpse(x, y); }
    public spawnSkeleton(faction: number, x: number, y: number): number { return this.units.spawnSkeleton(faction, x, y); }
    public spawnSkeletonArcher(faction: number, x: number, y: number): number { return this.units.spawnSkeletonArcher(faction, x, y); }
    public spawnZombie(faction: number, x: number, y: number): number { return this.units.spawnZombie(faction, x, y); }
    public spawnGiantZombie(faction: number, x: number, y: number): number { return this.units.spawnGiantZombie(faction, x, y); }
    public spawnTotemWolf(faction: number, x: number, y: number): number { return this.units.spawnTotemWolf(faction, x, y); }
    public spawnHeavyMortarTeam(faction: number, x: number, y: number): number { return this.units.spawnHeavyMortarTeam(faction, x, y); }
    public spawnGatlingHMGTeam(faction: number, x: number, y: number): number { return this.units.spawnGatlingHMGTeam(faction, x, y); }
    public spawnAntiArmorCannonTeam(faction: number, x: number, y: number): number { return this.units.spawnAntiArmorCannonTeam(faction, x, y); }

    public spawnSunkenShipwreck(x: number, y: number): number { return this.naval.spawnSunkenShipwreck(x, y); }
    public spawnAirTransport(faction: number, x: number, y: number): number { return this.naval.spawnAirTransport(faction, x, y); }

    public spawnAltar(faction: number, x: number, y: number): number { return this.buildings.spawnAltar(faction, x, y); }
    public spawnTavern(x: number, y: number): number { return this.buildings.spawnTavern(x, y); }
}
