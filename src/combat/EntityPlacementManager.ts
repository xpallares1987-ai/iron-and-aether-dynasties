import { simulationRandom } from '../core/DeterministicRandom';
import type { Game } from '../Game';
import type { CombatManager } from '../managers/CombatManager';
import { Garrison, GarrisonedIn } from '../ecs/Components';

export class EntityPlacementManager {
    private game: Game;
    private combatManager: CombatManager;

    constructor(game: Game, combatManager: CombatManager) {
        this.game = game;
        this.combatManager = combatManager;
    }

    public spawnPlacedEntity(p: { type: string; faction: number; x: number; y: number; unitTypeNumber?: number }) {
        const f = p.faction;
        const x = p.x;
        const y = p.y;
        
        switch (p.type) {
            // Heroes
            case 'hero_paladin': this.combatManager.spawnPaladin(f, x, y); break;
            case 'hero_archmage': this.combatManager.spawnMage(f, x, y); break;
            case 'hero_king': this.combatManager.spawnKing(f, x, y); break;
            case 'hero_farseer': this.combatManager.spawnStormseer(f, x, y); break;
            case 'hero_blademaster': case 'hero_deathknight': this.combatManager.spawnGraveKnight(f, x, y); break;
            case 'hero_lich': this.combatManager.spawnRimecaller(f, x, y); break;
            case 'hero_forestavatar': this.combatManager.spawnForestAvatar(f, x, y); break;
            case 'hero_brewmaster': this.combatManager.spawnCaskwarden(f, x, y); break;
            case 'hero_darkranger': this.combatManager.spawnDarkRanger(f, x, y); break;

            // Standard Units
            case 'unit_worker': case 'unit_peasant': case 'unit_peon': case 'unit_acolyte': case 'unit_wisp':
                this.combatManager.spawnWorker(x, y, f); break;
            case 'unit_footman': case 'unit_grunt':
                this.combatManager.spawnFighter(f, x, y); break;
            case 'unit_archer': case 'unit_rifleman': case 'unit_spearthrower': case 'unit_troll_spear':
                this.combatManager.spawnArcher(f, x, y); break;
            case 'unit_knight': case 'unit_raider':
                this.combatManager.spawnCavalry(f, x, y); break;
            case 'unit_priest': case 'unit_shaman':
                this.combatManager.spawnHealer(f, x, y); break;
            case 'unit_sorceress':
                this.combatManager.spawnMage(f, x, y); break;
            case 'unit_catapult': case 'unit_demolisher':
                this.combatManager.spawnCatapult(f, x, y); break;
            case 'unit_gryphon':
                this.combatManager.spawnStormwing(f, x, y); break;
            case 'unit_ram':
                this.combatManager.spawnBatteringRam(f, x, y); break;
            case 'unit_ghoul':
                this.combatManager.spawnSkeleton(f, x, y); break;
            case 'unit_skel_archer':
                this.combatManager.spawnSkeletonArcher(f, x, y); break;
            case 'unit_zombie':
                this.combatManager.spawnZombie(f, x, y); break;
            case 'unit_giant_zombie':
                this.combatManager.spawnGiantZombie(f, x, y); break;
            case 'unit_necromancer':
                this.combatManager.spawnNecromancer(f, x, y); break;
            case 'unit_meat_wagon':
                this.combatManager.spawnCarrionCart(f, x, y); break;
            case 'unit_bone_dragon':
                this.combatManager.spawnBoneDragon(f, x, y); break;
            case 'unit_sylvan_archer':
                this.combatManager.spawnSylvanArcher(f, x, y); break;
            case 'unit_huntress':
                this.combatManager.spawnMoonstalker(f, x, y); break;
            case 'unit_dryad':
                this.combatManager.spawnBriarkin(f, x, y); break;
            case 'unit_glaive_thrower':
                this.combatManager.spawnBoughBallista(f, x, y); break;
            case 'unit_battleship':
                this.combatManager.spawnBattleship(f, x, y); break;
            case 'unit_frigate':
                this.combatManager.spawnFrigate(f, x, y); break;
            case 'unit_transport_ship':
                this.combatManager.spawnTransportShip(f, x, y); break;
            case 'unit_air_transport':
                this.combatManager.spawnAirTransport(f, x, y); break;
            case 'unit_bone_galleon':
                this.combatManager.spawnBoneGalleon(f, x, y); break;
            case 'unit_wraith_raider':
                this.combatManager.spawnWraithRaider(f, x, y); break;
            case 'unit_orc_juggernaut':
                this.combatManager.spawnOrcJuggernaut(f, x, y); break;
            case 'unit_raider_skiff':
                this.combatManager.spawnRaiderSkiff(f, x, y); break;
            case 'unit_dragon_turtle':
                this.combatManager.spawnDragonTurtle(f, x, y); break;
            case 'unit_glaive_clipper':
                this.combatManager.spawnGlaiveClipper(f, x, y); break;
            case 'unit_gargoyle':
                this.combatManager.spawnStoneshrike(f, x, y); break;
            case 'unit_frost_wyrm':
                this.combatManager.spawnRimeDrake(f, x, y); break;
            case 'unit_wyvern_rider':
                this.combatManager.spawnAshwingRider(f, x, y); break;
            case 'unit_flying_machine':
                this.combatManager.spawnAetherSkiff(f, x, y); break;
            case 'unit_hippogryph_rider':
                this.combatManager.spawnThornwingRider(f, x, y); break;
            case 'unit_chimera':
                this.combatManager.spawnTwinmaw(f, x, y); break;

            // Creeps & Bosses
            case 'creep_gnoll': this.combatManager.spawnGnollWarden(f || 2, x, y, 0); break;
            case 'creep_kobold': this.combatManager.spawnForestKobold(f || 2, x, y, 0); break;
            case 'creep_boar': this.combatManager.spawnWildBoar(f || 2, x, y, 0); break;
            case 'creep_ogre': this.combatManager.spawnOgreMageCreep(f || 2, x, y, 1); break;
            case 'creep_golem': this.combatManager.spawnRockGolem(f || 2, x, y, 1); break;
            case 'creep_wolf': this.combatManager.spawnFrostWolf(f || 2, x, y, 1); break;
            case 'creep_whelp': this.combatManager.spawnDragonWhelp(f || 2, x, y, 2); break;
            case 'creep_abomination': this.combatManager.spawnFleshhulkMarauder(f || 2, x, y, 2); break;
            case 'creep_sea_giant': this.combatManager.spawnSeaGiant(f || 2, x, y, 2); break;
            case 'boss_titan': this.combatManager.spawnMountainTitan(f || 2, x, y); break;
            case 'boss_broodmother': this.combatManager.spawnDragonBroodmother(f || 2, x, y); break;
            case 'boss_leviathan': this.combatManager.spawnSeaLeviathan(f || 2, x, y); break;

            // Landmarks
            case 'fountain_health': this.combatManager.spawnFountainOfHealth(x, y); break;
            case 'fountain_mana': this.combatManager.spawnFountainOfMana(x, y); break;
            case 'goblin_merchant': this.combatManager.spawnGearlingMerchant(x, y); break;

            // Buildings
            case 'bld_townhall':
                this.combatManager.spawnBase(f, x, y); break;
            case 'bld_barracks':
                this.combatManager.spawnBarracks(f, x, y); break;
            case 'bld_blacksmith':
                this.combatManager.spawnBlacksmith(f, x, y); break;
            case 'bld_workshop':
                this.combatManager.spawnSiegeWorkshop(f, x, y); break;
            case 'bld_lumbermill':
                this.combatManager.spawnLumberMill(f, x, y); break;
            case 'bld_altar':
                this.combatManager.spawnAltar(f, x, y); break;
            case 'bld_guard_tower':
                this.combatManager.spawnGuardTower(f, x, y); break;
            case 'bld_coastal_cannon':
                this.combatManager.spawnCoastalCannon(f, x, y); break;
            case 'bld_cannon_tower':
                this.combatManager.spawnCannonTower(f, x, y); break;
            case 'bld_magic_tower':
                this.combatManager.spawnMagicTower(f, x, y); break;
            case 'bld_wall':
                this.combatManager.spawnWall(f, x, y); break;
            case 'bld_gate':
                this.combatManager.spawnGate(f, x, y); break;
            case 'bld_shipyard':
                this.combatManager.spawnShipyard(f, x, y); break;
            case 'bld_orc_shipyard':
                this.combatManager.spawnOrcShipyard(f, x, y); break;
            case 'bld_cursed_dock':
                this.combatManager.spawnCursedDock(f, x, y); break;
            case 'bld_elven_anchorage':
                this.combatManager.spawnElvenAnchorage(f, x, y); break;
            case 'bld_aviary':
                this.combatManager.spawnAviary(f, x, y); break;
            case 'bld_bestiary':
                this.combatManager.spawnBestiary(f, x, y); break;
            case 'bld_boneyard':
                this.combatManager.spawnBoneyard(f, x, y); break;
            case 'bld_ancient_of_wind':
                this.combatManager.spawnAncientOfWind(f, x, y); break;
            case 'bld_keep':
                this.combatManager.spawnKeep(f, x, y); break;
            case 'bld_stronghold':
                this.combatManager.spawnStronghold(f, x, y); break;
            case 'bld_fortress':
                this.combatManager.spawnFortress(f, x, y); break;
            case 'bld_halls_of_the_dead':
                this.combatManager.spawnHallsOfTheDead(f, x, y); break;
            case 'bld_black_citadel':
                this.combatManager.spawnBlackCitadel(f, x, y); break;
            case 'bld_tree_of_ages':
                this.combatManager.spawnTreeOfAges(f, x, y); break;
            case 'bld_tree_of_eternity':
                this.combatManager.spawnTreeOfEternity(f, x, y); break;
            case 'unit_militia':
                this.combatManager.spawnMilitia(f, x, y); break;

            default:
                if (p.type.includes('tower')) this.combatManager.spawnTower(f, x, y);
                else if (p.type.includes('barracks')) this.combatManager.spawnBarracks(f, x, y);
                else this.combatManager.spawnFighter(f, x, y);
                break;
        }
    }


    public spawnInitialEntities(customUnits?: any[], customBuildings?: any[]) {
        const scenario = this.game.currentScenario;
        const px = this.game.mapManager.playerBase.x;
        const py = this.game.mapManager.playerBase.y;
        const ex = this.game.mapManager.enemyBase.x;
        const ey = this.game.mapManager.enemyBase.y;

        if (customBuildings && customBuildings.length > 0) {
            for (const b of customBuildings) {
                this.combatManager.spawnPlacedEntity(b);
            }
        } else {
            // Default base and altar
            this.combatManager.spawnBase(0, px, py);
            this.combatManager.spawnAltar(0, px + 80, py - 60);

            this.combatManager.spawnBase(1, ex, ey);
            this.combatManager.spawnAltar(1, ex - 80, ey + 60);
        }

        if (customUnits && customUnits.length > 0) {
            for (const u of customUnits) {
                this.combatManager.spawnPlacedEntity(u);
            }
        } else {
            // Default 5 workers each
            for (let i = 0; i < 5; i++) {
                this.combatManager.spawnWorker(px + (simulationRandom() - 0.5) * 40, py + (simulationRandom() - 0.5) * 40, 0);
            }
            for (let i = 0; i < 5; i++) {
                this.combatManager.spawnWorker(ex + (simulationRandom() - 0.5) * 40, ey + (simulationRandom() - 0.5) * 40, 1);
            }

            // Spawn Player Scenario Hero
            const hType = scenario?.heroType ?? 15;
            if (hType === 21) this.combatManager.spawnPaladin(0, px - 40, py + 40);
            else if (hType === 28) this.combatManager.spawnMage(0, px - 40, py + 40);
            else if (hType === 34) this.combatManager.spawnStormseer(0, px - 40, py + 40);
            else if (hType === 36) this.combatManager.spawnGraveKnight(0, px - 40, py + 40);
            else if (hType === 37) this.combatManager.spawnRimecaller(0, px - 40, py + 40);
            else if (hType === 40) this.combatManager.spawnForestAvatar(0, px - 40, py + 40);
            else if (hType === 53) this.combatManager.spawnCaskwarden(0, px - 40, py + 40);
            else if (hType === 54) this.combatManager.spawnDarkRanger(0, px - 40, py + 40);
            else this.combatManager.spawnKing(0, px - 40, py + 40);

            // Spawn AI Opponent Hero
            if (scenario?.id === 'siege_citadel') {
                // High Rimecaller Boss is spawned in siege_citadel scenario setup
            } else if (this.game.aiFaction === 'Undead') {
                this.combatManager.spawnRimecaller(1, ex - 40, ey + 40);
            } else if (this.game.aiFaction === 'Orcs') {
                this.combatManager.spawnStormseer(1, ex - 40, ey + 40);
            } else if (this.game.aiFaction === 'NightElves') {
                this.combatManager.spawnForestAvatar(1, ex - 40, ey + 40);
            } else {
                this.combatManager.spawnPaladin(1, ex - 40, ey + 40);
            }
        }

        // Special Scenario Elements
        const obj = scenario?.objectives?.[0];
        if (obj?.type === 'Escort' && (!scenario || scenario.heroType !== 15)) {
            this.combatManager.spawnKing(0, px + 30, py + 30);
        }

        const scId = scenario?.id;
        if (scId === 'highseas_ch1') {
            // Isle of Daggers: Docks, Frigates, and coastal towers
            this.combatManager.spawnShipyard(0, px + 120, py + 120);
            this.combatManager.spawnFrigate(0, px + 220, py + 120);
            this.combatManager.spawnTransportShip(0, px + 200, py + 180);

            this.combatManager.spawnShipyard(1, ex - 140, ey);
            this.combatManager.spawnGuardTower(1, ex - 220, ey - 120);
            this.combatManager.spawnGuardTower(1, ex - 220, ey + 120);
            this.combatManager.spawnFrigate(1, ex - 280, ey);
        } else if (scId === 'highseas_ch2') {
            // Bastion of Ironclad: Fortified walls, gate, guard towers, and garrisoned troops
            this.combatManager.spawnCastle(0, px, py - 100);
            this.combatManager.spawnBlacksmith(0, px + 120, py - 40);
            this.combatManager.spawnLumberMill(0, px - 120, py - 40);

            // Wall rampart & gate across the mountain choke point
            const wallY = py + 500;
            for (let wx = px - 160; wx <= px + 160; wx += 20) {
                if (Math.abs(wx - px) < 25) {
                    this.combatManager.spawnGate(0, wx, wallY);
                } else {
                    this.combatManager.spawnWall(0, wx, wallY);
                }
            }
            const gt1 = this.combatManager.spawnGuardTower(0, px - 60, wallY - 40);
            const gt2 = this.combatManager.spawnGuardTower(0, px + 60, wallY - 40);

            const a1 = this.combatManager.spawnArcher(0, px - 60, wallY - 40);
            const a2 = this.combatManager.spawnArcher(0, px + 60, wallY - 40);
            this.combatManager.garrisonUnit(a1, gt1);
            this.combatManager.garrisonUnit(a2, gt2);

            this.combatManager.spawnSiegeWorkshop(1, ex, ey);
            this.combatManager.spawnCatapult(1, ex - 40, ey - 40);
            this.combatManager.spawnBatteringRam(1, ex + 40, ey - 40);
        } else if (scId === 'highseas_ch3') {
            // Operation Skyfall: Zeppelin Air Transports and strike force
            this.combatManager.spawnSiegeWorkshop(0, px + 100, py - 40);
            this.combatManager.spawnAirTransport(0, px + 60, py + 40);
            
            for (let i = 0; i < 4; i++) {
                this.combatManager.spawnFighter(0, px + (simulationRandom() - 0.5) * 60, py + 60);
            }
            for (let i = 0; i < 2; i++) {
                this.combatManager.spawnArcher(0, px + (simulationRandom() - 0.5) * 60, py + 60);
            }

            this.combatManager.spawnMagicTower(1, ex - 120, ey - 60);
            this.combatManager.spawnMagicTower(1, ex + 120, ey - 60);
            this.combatManager.spawnNecromancer(1, ex, ey + 40);
        } else if (scId === 'highseas_ch4') {
            // The Siege of Kul Tiras: Combined arms grand fleet
            this.combatManager.spawnShipyard(0, px + 140, py - 60);
            this.combatManager.spawnSiegeWorkshop(0, px + 80, py - 140);
            this.combatManager.spawnBattleship(0, px + 220, py - 60);
            this.combatManager.spawnFrigate(0, px + 200, py);
            this.combatManager.spawnAirTransport(0, px + 60, py - 60);

            this.combatManager.spawnCastle(1, ex, ey);
            this.combatManager.spawnShipyard(1, ex, ey + 180);
            this.combatManager.spawnCannonTower(1, ex - 160, ey + 100);
            this.combatManager.spawnCannonTower(1, ex + 160, ey + 100);
            this.combatManager.spawnBattleship(1, ex, ey + 280);

            // Neutral Tavern on center island
            const midX = (this.game.cols * 10);
            const midY = (this.game.rows * 10);
            this.combatManager.spawnTavern(midX, midY);
        } else if (scId === 'siege_citadel') {
            // Forward Siege Camp (Player Base)
            this.combatManager.spawnBarracks(0, px - 120, py - 50);
            this.combatManager.spawnSiegeWorkshop(0, px + 120, py - 50);
            this.combatManager.spawnBlacksmith(0, px - 120, py + 50);
            this.combatManager.spawnPaladin(0, px + 50, py - 40);

            // Starter Siege Catapults & Vanguard Force
            this.combatManager.spawnCatapult(0, px - 60, py - 90);
            this.combatManager.spawnCatapult(0, px + 60, py - 90);

            for (let i = 0; i < 10; i++) {
                this.combatManager.spawnFighter(0, px + (i % 5 - 2) * 35, py - 130 - Math.floor(i / 5) * 30);
            }
            for (let i = 0; i < 6; i++) {
                this.combatManager.spawnArcher(0, px + (i % 3 - 1) * 35, py - 180 - Math.floor(i / 3) * 30);
            }

            // Tier 1: Outer Moat & Perimeter Wall (y = 1400)
            this.combatManager.spawnGate(1, 1200, 1400);
            for (let wx = 600; wx <= 1160; wx += 20) this.combatManager.spawnWall(1, wx, 1400);
            for (let wx = 1240; wx <= 1800; wx += 20) this.combatManager.spawnWall(1, wx, 1400);

            this.combatManager.spawnGuardTower(1, 1140, 1360);
            this.combatManager.spawnGuardTower(1, 1260, 1360);
            this.combatManager.spawnGuardTower(1, 800, 1360);
            this.combatManager.spawnGuardTower(1, 1600, 1360);

            for (let i = 0; i < 8; i++) {
                this.combatManager.spawnSkeletonArcher(1, 850 + i * 100, 1330);
            }
            for (let i = 0; i < 6; i++) {
                this.combatManager.spawnSkeleton(1, 1140 + (i % 3) * 60, 1430 + Math.floor(i / 3) * 30);
            }

            // Tier 2: Inner Courtyard (y = 880 - 1020)
            for (let wx = 850; wx <= 1130; wx += 20) this.combatManager.spawnWall(1, wx, 1020);
            for (let wx = 1270; wx <= 1550; wx += 20) this.combatManager.spawnWall(1, wx, 1020);

            this.combatManager.spawnGuardTower(1, 1100, 950);
            this.combatManager.spawnGuardTower(1, 1300, 950);
            this.combatManager.spawnNecromancer(1, 1150, 890);
            this.combatManager.spawnNecromancer(1, 1250, 890);

            for (let i = 0; i < 8; i++) {
                this.combatManager.spawnZombie(1, 1080 + (i % 4) * 80, 880 + Math.floor(i / 4) * 50);
            }

            // Tier 3: High Rimecaller's Sanctum & Necropolis (y = 350 - 520)
            this.combatManager.spawnHighRimecallerBoss(1, 1200, 430);
            this.combatManager.spawnGuardTower(1, 1060, 390);
            this.combatManager.spawnGuardTower(1, 1340, 390);

            for (let i = 0; i < 4; i++) {
                this.combatManager.spawnSkeletonArcher(1, 1110 + i * 60, 480);
            }
            for (let i = 0; i < 4; i++) {
                this.combatManager.spawnGiantZombie(1, 1110 + i * 60, 520);
            }
        } else if (scId === 'archipelago_sirens') {
            // --- SCENARIO 4: ARCHIPELAGO OF SIRENS ---
            const midX = this.game.cols * 10;
            const midY = this.game.rows * 10;

            // Player Southwest Naval Harbor
            this.combatManager.spawnShipyard(0, px + 100, py - 100);
            this.combatManager.spawnBarracks(0, px - 100, py - 60);
            this.combatManager.spawnLumberMill(0, px - 80, py + 80);
            this.combatManager.spawnBlacksmith(0, px + 100, py + 60);

            // Starting Player Fleet (Scout Skiff & Landing Galleon with 6 assault troops)
            this.game.navalManager.spawnScoutSkiff(0, px + 180, py - 140);
            const landing1 = this.game.navalManager.spawnLandingGalleon(0, px + 240, py - 120);
            for (let i = 0; i < 4; i++) {
                const fId = this.combatManager.spawnFighter(0, px, py);
                if (fId !== -1 && landing1 !== -1) {
                    GarrisonedIn[fId] = landing1;
                    const arr = Garrison.get(landing1) || [];
                    arr.push(fId);
                    Garrison.set(landing1, arr);
                }
            }
            for (let i = 0; i < 2; i++) {
                const aId = this.combatManager.spawnArcher(0, px, py);
                if (aId !== -1 && landing1 !== -1) {
                    GarrisonedIn[aId] = landing1;
                    const arr = Garrison.get(landing1) || [];
                    arr.push(aId);
                    Garrison.set(landing1, arr);
                }
            }
            for (let w = 0; w < 4; w++) {
                this.combatManager.spawnWorker(0, px + (w - 2) * 25, py + 40);
            }

            // 3 Sunken Shipwrecks across ocean channels
            this.combatManager.spawnSunkenShipwreck(px + 450, py - 550);
            this.combatManager.spawnSunkenShipwreck(midX + 250, midY + 350);
            this.combatManager.spawnSunkenShipwreck(ex - 650, ey + 450);

            // Corsair Pirate Skiffs
            this.game.navalManager.spawnScoutSkiff(1, px + 520, py - 620);
            this.game.navalManager.spawnScoutSkiff(1, px + 420, py - 700);
            this.game.navalManager.spawnScoutSkiff(1, px + 640, py - 540);

            // Central Island: Abyssal Kraken Boss
            this.combatManager.spawnAbyssalKraken(midX, midY);

            // Northeast Enemy Island: Fortified Undead Citadel & Coastal Shore Batteries
            this.combatManager.spawnShipyard(1, ex - 120, ey + 120);
            this.combatManager.spawnCoastalCannon(1, ex - 200, ey + 40);
            this.combatManager.spawnCoastalCannon(1, ex - 140, ey + 200);
            this.combatManager.spawnCoastalCannon(1, ex - 40, ey + 260);

            // Enemy Defense Fleet
            this.game.navalManager.spawnWarGalleon(1, ex - 260, ey + 140);
            this.game.navalManager.spawnBombardGalleass(1, ex - 320, ey + 220);

            // Enemy Citadel Garrison
            this.combatManager.spawnNecromancer(1, ex + 40, ey - 40);
            this.combatManager.spawnNecromancer(1, ex - 40, ey - 40);
            for (let i = 0; i < 6; i++) {
                this.combatManager.spawnSkeletonArcher(1, ex + (i - 3) * 30, ey + 60);
            }
            for (let i = 0; i < 6; i++) {
                this.combatManager.spawnGiantZombie(1, ex + (i - 3) * 35, ey - 80);
            }
        }

        // Spawn Default Neutral Creep Camps, World Bosses & Landmarks (if not a custom map override)
        if (!customUnits || customUnits.length === 0) {
            this.combatManager.spawnDefaultNeutralCampsAndLandmarks();
        }
    }

    public spawnUnitByName(unitName: string, faction: number, x: number, y: number) {
        const fac = faction === 0 ? this.game.playerFaction : this.game.aiFaction;
        const isUndead = fac === 'Undead';
        const isNightElf = fac === 'NightElves';

        if (unitName === 'Worker') {
            this.combatManager.spawnWorker(x, y, faction);
        } else if (unitName === 'Fighter') {
            if (isUndead) this.combatManager.spawnSkeleton(faction, x, y);
            else this.combatManager.spawnFighter(faction, x, y);
        } else if (unitName === 'Archer') {
            if (isUndead) this.combatManager.spawnSkeletonArcher(faction, x, y);
            else if (isNightElf) this.combatManager.spawnSylvanArcher(faction, x, y);
            else this.combatManager.spawnArcher(faction, x, y);
        } else if (unitName === 'Healer') {
            if (isUndead) this.combatManager.spawnNecromancer(faction, x, y);
            else if (isNightElf) this.combatManager.spawnBriarkin(faction, x, y);
            else this.combatManager.spawnHealer(faction, x, y);
        } else if (unitName === 'Cavalry') {
            if (isUndead) this.combatManager.spawnBoneDragon(faction, x, y);
            else if (isNightElf) this.combatManager.spawnMoonstalker(faction, x, y);
            else this.combatManager.spawnCavalry(faction, x, y);
        } else if (unitName === 'Pikeman') {
            if (isUndead) this.combatManager.spawnZombie(faction, x, y);
            else this.combatManager.spawnPikeman(faction, x, y);
        } else if (unitName === 'Catapult') {
            if (isUndead) this.combatManager.spawnCarrionCart(faction, x, y);
            else if (isNightElf) this.combatManager.spawnBoughBallista(faction, x, y);
            else this.combatManager.spawnCatapult(faction, x, y);
        } else if (unitName === 'BatteringRam') {
            this.combatManager.spawnBatteringRam(faction, x, y);
        } else if (unitName === 'Stormwing') {
            this.combatManager.spawnStormwing(faction, x, y);
        } else if (unitName === 'Mage') {
            if (isUndead) this.combatManager.spawnRimecaller(faction, x, y);
            else this.combatManager.spawnMage(faction, x, y);
        } else if (unitName === 'Rimecaller') {
            this.combatManager.spawnRimecaller(faction, x, y);
        } else if (unitName === 'Paladin') {
            this.combatManager.spawnPaladin(faction, x, y);
        } else if (unitName === 'Stormseer') {
            this.combatManager.spawnStormseer(faction, x, y);
        } else if (unitName === 'GraveKnight') {
            this.combatManager.spawnGraveKnight(faction, x, y);
        } else if (unitName === 'ForestAvatar') {
            this.combatManager.spawnForestAvatar(faction, x, y);
        } else if (unitName === 'Caskwarden') {
            this.combatManager.spawnCaskwarden(faction, x, y);
        } else if (unitName === 'AirTransport') {
            this.combatManager.spawnAirTransport(faction, x, y);
        } else if (unitName === 'Battleship') {
            if (isUndead) this.combatManager.spawnBoneGalleon(faction, x, y);
            else if (fac === 'Orcs') this.combatManager.spawnOrcJuggernaut(faction, x, y);
            else if (isNightElf) this.combatManager.spawnDragonTurtle(faction, x, y);
            else this.combatManager.spawnBattleship(faction, x, y);
        } else if (unitName === 'Frigate') {
            if (isUndead) this.combatManager.spawnWraithRaider(faction, x, y);
            else if (fac === 'Orcs') this.combatManager.spawnRaiderSkiff(faction, x, y);
            else if (isNightElf) this.combatManager.spawnGlaiveClipper(faction, x, y);
            else this.combatManager.spawnFrigate(faction, x, y);
        } else if (unitName === 'ScoutSkiff') {
            this.game.navalManager.spawnScoutSkiff(faction, x, y);
        } else if (unitName === 'WarGalleon') {
            this.game.navalManager.spawnWarGalleon(faction, x, y);
        } else if (unitName === 'LandingGalleon') {
            this.game.navalManager.spawnLandingGalleon(faction, x, y);
        } else if (unitName === 'BombardGalleass') {
            this.game.navalManager.spawnBombardGalleass(faction, x, y);
        } else if (unitName === 'FactionFlagship') {
            const fName = faction === 0 ? this.game.playerFaction : this.game.aiFaction;
            this.game.navalManager.spawnFactionFlagship(faction, x, y, fName);
        } else if (unitName === 'TransportShip') {
            this.combatManager.spawnTransportShip(faction, x, y);
        } else if (unitName === 'BoneGalleon') {
            this.combatManager.spawnBoneGalleon(faction, x, y);
        } else if (unitName === 'WraithRaider') {
            this.combatManager.spawnWraithRaider(faction, x, y);
        } else if (unitName === 'OrcJuggernaut') {
            this.combatManager.spawnOrcJuggernaut(faction, x, y);
        } else if (unitName === 'RaiderSkiff') {
            this.combatManager.spawnRaiderSkiff(faction, x, y);
        } else if (unitName === 'DragonTurtle') {
            this.combatManager.spawnDragonTurtle(faction, x, y);
        } else if (unitName === 'GlaiveClipper') {
            this.combatManager.spawnGlaiveClipper(faction, x, y);
        } else if (unitName === 'Stoneshrike') {
            this.combatManager.spawnStoneshrike(faction, x, y);
        } else if (unitName === 'RimeDrake') {
            this.combatManager.spawnRimeDrake(faction, x, y);
        } else if (unitName === 'AshwingRider') {
            this.combatManager.spawnAshwingRider(faction, x, y);
        } else if (unitName === 'AetherSkiff') {
            this.combatManager.spawnAetherSkiff(faction, x, y);
        } else if (unitName === 'ThornwingRider') {
            this.combatManager.spawnThornwingRider(faction, x, y);
        } else if (unitName === 'Twinmaw') {
            this.combatManager.spawnTwinmaw(faction, x, y);
        } else if (unitName === 'GuardTower') {
            this.combatManager.spawnGuardTower(faction, x, y);
        } else if (unitName === 'CoastalCannon') {
            this.combatManager.spawnCoastalCannon(faction, x, y);
        } else if (unitName === 'Shipyard') {
            if (isUndead) this.combatManager.spawnCursedDock(faction, x, y);
            else if (fac === 'Orcs') this.combatManager.spawnOrcShipyard(faction, x, y);
            else if (isNightElf) this.combatManager.spawnElvenAnchorage(faction, x, y);
            else this.combatManager.spawnShipyard(faction, x, y);
        } else if (unitName === 'Aviary') {
            this.combatManager.spawnAviary(faction, x, y);
        } else if (unitName === 'Bestiary') {
            this.combatManager.spawnBestiary(faction, x, y);
        } else if (unitName === 'Boneyard') {
            this.combatManager.spawnBoneyard(faction, x, y);
        } else if (unitName === 'AncientOfWind') {
            this.combatManager.spawnAncientOfWind(faction, x, y);
        } else if (unitName === 'AirBuilding') {
            if (isUndead) this.combatManager.spawnBoneyard(faction, x, y);
            else if (fac === 'Orcs') this.combatManager.spawnBestiary(faction, x, y);
            else if (isNightElf) this.combatManager.spawnAncientOfWind(faction, x, y);
            else this.combatManager.spawnAviary(faction, x, y);
        } else if (unitName === 'CursedDock') {
            this.combatManager.spawnCursedDock(faction, x, y);
        } else if (unitName === 'OrcShipyard') {
            this.combatManager.spawnOrcShipyard(faction, x, y);
        } else if (unitName === 'ElvenAnchorage') {
            this.combatManager.spawnElvenAnchorage(faction, x, y);
        } else if (unitName === 'GnollWarden') {
            this.combatManager.spawnGnollWarden(faction, x, y);
        } else if (unitName === 'ForestKobold') {
            this.combatManager.spawnForestKobold(faction, x, y);
        } else if (unitName === 'WildBoar') {
            this.combatManager.spawnWildBoar(faction, x, y);
        } else if (unitName === 'OgreMage') {
            this.combatManager.spawnOgreMage(faction, x, y);
        } else if (unitName === 'RockGolem') {
            this.combatManager.spawnRockGolem(faction, x, y);
        } else if (unitName === 'FrostWolf') {
            this.combatManager.spawnFrostWolf(faction, x, y);
        } else if (unitName === 'DragonWhelp') {
            this.combatManager.spawnDragonWhelp(faction, x, y);
        } else if (unitName === 'FleshhulkMarauder') {
            this.combatManager.spawnFleshhulkMarauder(faction, x, y);
        } else if (unitName === 'SeaGiant') {
            this.combatManager.spawnSeaGiant(faction, x, y);
        } else if (unitName === 'MountainTitan') {
            this.combatManager.spawnMountainTitan(faction, x, y);
        } else if (unitName === 'DragonBroodmother') {
            this.combatManager.spawnDragonBroodmother(faction, x, y);
        } else if (unitName === 'SeaLeviathan') {
            this.combatManager.spawnSeaLeviathan(faction, x, y);
        } else if (unitName === 'FountainOfHealth') {
            this.combatManager.spawnFountainOfHealth(x, y);
        } else if (unitName === 'FountainOfMana') {
            this.combatManager.spawnFountainOfMana(x, y);
        } else if (unitName === 'GearlingMerchant') {
            this.combatManager.spawnGearlingMerchant(x, y);
        } else if (unitName === 'SkyCitadel') {
            this.combatManager.spawnSkyCitadel(faction, x, y);
        } else if (unitName === 'CarpetBomber') {
            this.combatManager.spawnCarpetBomber(faction, x, y);
        } else if (unitName === 'FlakCannon') {
            this.combatManager.spawnFlakCannon(faction, x, y);
        } else if (unitName === 'Paratrooper') {
            this.combatManager.spawnParatrooper(faction, x, y);
        } else if (unitName === 'SiegeTower') {
            this.combatManager.spawnSiegeTower(faction, x, y);
        } else if (unitName === 'ScarletInquisitor') {
            this.combatManager.spawnScarletInquisitor(faction, x, y);
        } else if (unitName === 'ArcaneGolem') {
            this.combatManager.spawnArcaneGolem(faction, x, y);
        } else if (unitName === 'IronJuggernaut') {
            this.combatManager.spawnIronJuggernaut(faction, x, y);
        } else if (unitName === 'VoidSoulEater') {
            this.combatManager.spawnVoidSoulEater(faction, x, y);
        } else if (unitName === 'PlagueFleshhulk') {
            this.combatManager.spawnPlagueFleshhulk(faction, x, y);
        } else if (unitName === 'DreadKnight') {
            this.combatManager.spawnDreadKnight(faction, x, y);
        } else if (unitName === 'DruidOfTheWild') {
            this.combatManager.spawnDruidOfTheWild(faction, x, y);
        } else if (unitName === 'ShadowWarden') {
            this.combatManager.spawnShadowWarden(faction, x, y);
        } else if (unitName === 'TunnelBorer') {
            this.combatManager.spawnTunnelBorer(faction, x, y);
        } else if (unitName === 'EarthShaker') {
            this.combatManager.spawnEarthShaker(faction, x, y);
        } else if (unitName === 'ShadowInfiltrator') {
            this.combatManager.spawnShadowInfiltrator(faction, x, y);
        } else if (unitName === 'MasterSaboteur') {
            this.combatManager.spawnMasterSaboteur(faction, x, y);
        } else if (unitName === 'CentaurOutrider') {
            this.combatManager.spawnCentaurOutrider(faction, x, y);
        } else if (unitName === 'GearlingRocketeer') {
            this.combatManager.spawnGearlingRocketeer(faction, x, y);
        } else if (unitName === 'TrollIceBerserker') {
            this.combatManager.spawnTrollIceBerserker(faction, x, y);
        } else if (unitName === 'HeavyMortarTeam') {
            this.combatManager.spawnHeavyMortarTeam(faction, x, y);
        } else if (unitName === 'GatlingHMGTeam') {
            this.combatManager.spawnGatlingHMGTeam(faction, x, y);
        } else if (unitName === 'AntiArmorCannonTeam') {
            this.combatManager.spawnAntiArmorCannonTeam(faction, x, y);
        }
    }

}
