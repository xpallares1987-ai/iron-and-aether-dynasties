import type { Game } from '../Game';
import { MAX_ENTITIES } from '../core/Constants';
import { raceOfFaction, type FactionRace } from '../core/FactionSeats';
import { GameConfig } from '../config/GameConfig';
import { raceOfFaction } from '../core/FactionSeats';
import { Masks, ComponentMask, Selected, Faction, UnitType, WorkerState, WorkerTargetEntity, ConstructionProgress } from '../ecs/Components';

/** Every structure the build menu can place; the UI_ACTION 'placeStructure' allowlist. */
import type { ResourceCost } from '../economy/ResourcePools';
import {
    Masks, ComponentMask, Selected, Faction, UnitType, WorkerState,
    WorkerTargetEntity, ConstructionProgress, Transform, Render, Combat,
} from '../ecs/Components';

/**
 * Closed catalogue of everything the build UI can place. A BUILD_STRUCTURE
 * command carries one of these names; anything else is rejected at execution
 * on every peer, so a modified peer cannot spawn arbitrary entities.
 */
export const STRUCTURE_BUILD_TYPES = [
    'Tower', 'GuardTower', 'CoastalCannon', 'Shipyard', 'AirBuilding',
    'Barracks', 'Blacksmith', 'Castle', 'Wall', 'Gate', 'SiegeWorkshop',
    'LumberMill', 'GoldMine', 'Altar', 'Marketplace', 'Runeforge',
    'BeastKennel', 'RelicVault', 'TunnelShaft', 'SentryWard', 'ObserverWard',
    'ShadowGuild', 'RadarTower', 'RadarJammer', 'Granary', 'Bakery',
    'AppleOrchard', 'Brewery', 'PitchRig', 'BoilingOil', 'Drawbridge',
    'PitchTrap', 'Moat', 'Tier1Generator', 'Tier2Generator', 'Tier3Generator', 'BatteryBank',
] as const;

export type StructureBuildType = typeof STRUCTURE_BUILD_TYPES[number];

export class BuildingPlacementHandler {
    private game: Game;

    constructor(game: Game) {
        this.game = game;
    }

    /**
     * Places a structure for the local player: the order goes through
     * lockstep (UI_ACTION 'placeStructure') with the local player's selected
     * workers as builders, so every peer builds it at the same turn.
     */
    public buildStructureAt(x: number, y: number, type: StructureBuildType): void {
        const me = this.game.localPlayerIndex;
        const builders: number[] = [];
        for (let i = 0; i < MAX_ENTITIES; i++) {
            if ((Masks[i] & ComponentMask.Selected) !== 0 && Selected[i] === 1 && Faction[i] === me && UnitType[i] === 1) {
                builders.push(i);
            }
        }
        this.game.requestUiAction('placeStructure', { x, y, param: type, units: builders });
    }

    /**
     * Builds a structure for a faction, paid from its pool, and sends its
     * workers among `builders` to raise it (Undead summon it at once, a Night
     * Elf wisp merges into an ancient). Runs on every peer from lockstep.
     */
    public placeStructureFor(faction: number, x: number, y: number, type: StructureBuildType, builders: readonly number[]): void {
        const costG = type === 'ObserverWard' ? 50 : type === 'Tier2Generator' ? 140 : type === 'Tier3Generator' ? 280 : type === 'BatteryBank' ? 100 : type === 'Tier1Generator' ? 0 : type === 'CoastalCannon' ? (GameConfig.costs.buildings.coastal_cannon?.gold || 180) : type === 'BoilingOil' ? 80 : type === 'Moat' ? 10 : type === 'RadarJammer' ? 220 : type === 'RadarTower' ? 160 : type === 'ShadowGuild' ? (GameConfig.costs.buildings.shadow_guild?.gold || 150) : type === 'SentryWard' ? (GameConfig.costs.buildings.sentry_ward?.gold || 50) : type === 'TunnelShaft' ? (GameConfig.costs.buildings.tunnel_shaft?.gold || 150) : type === 'RelicVault' ? (GameConfig.costs.buildings.relic_vault?.gold || 175) : type === 'BeastKennel' ? (GameConfig.costs.buildings.beast_kennel?.gold || 160) : type === 'Runeforge' ? (GameConfig.costs.buildings.runeforge?.gold || 175) : type === 'Marketplace' ? (GameConfig.costs.buildings.marketplace?.gold || 150) : type === 'GoldMine' ? GameConfig.costs.buildings.gold_mine.gold : type === 'LumberMill' ? GameConfig.costs.buildings.lumber_mill.gold : type === 'SiegeWorkshop' ? GameConfig.costs.buildings.siege_workshop.gold : type === 'Castle' ? GameConfig.costs.buildings.castle.gold : type === 'Gate' ? GameConfig.costs.buildings.gate.gold : type === 'Wall' ? GameConfig.costs.buildings.wall.gold : type === 'Altar' ? GameConfig.costs.buildings.altar.gold : type === 'GuardTower' ? (GameConfig.costs.buildings.guard_tower?.gold || 120) : type === 'Shipyard' ? (GameConfig.costs.buildings.shipyard?.gold || 160) : type === 'AirBuilding' ? (GameConfig.costs.buildings.aviary?.gold || 180) : type === 'Tower' ? GameConfig.costs.buildings.tower.gold : type === 'Barracks' ? GameConfig.costs.buildings.barracks.gold : GameConfig.costs.buildings.blacksmith.gold;
        const costW = type === 'ObserverWard' ? 0 : type === 'Tier1Generator' ? 80 : type === 'CoastalCannon' ? (GameConfig.costs.buildings.coastal_cannon?.wood || 100) : type === 'Granary' ? 100 : type === 'Bakery' ? 80 : type === 'AppleOrchard' ? 50 : type === 'Brewery' ? 100 : type === 'PitchRig' ? 80 : type === 'Drawbridge' ? 100 : type === 'PitchTrap' ? 40 : type === 'RadarJammer' ? 120 : type === 'RadarTower' ? 100 : type === 'ShadowGuild' ? (GameConfig.costs.buildings.shadow_guild?.wood || 100) : type === 'SentryWard' ? (GameConfig.costs.buildings.sentry_ward?.wood || 20) : type === 'TunnelShaft' ? (GameConfig.costs.buildings.tunnel_shaft?.wood || 100) : type === 'RelicVault' ? (GameConfig.costs.buildings.relic_vault?.wood || 100) : type === 'BeastKennel' ? (GameConfig.costs.buildings.beast_kennel?.wood || 120) : type === 'Runeforge' ? (GameConfig.costs.buildings.runeforge?.wood || 100) : type === 'Marketplace' ? (GameConfig.costs.buildings.marketplace?.wood || 100) : type === 'GoldMine' ? GameConfig.costs.buildings.gold_mine.wood : type === 'LumberMill' ? GameConfig.costs.buildings.lumber_mill.wood : type === 'SiegeWorkshop' ? GameConfig.costs.buildings.siege_workshop.wood : type === 'Blacksmith' ? GameConfig.costs.buildings.blacksmith.wood : type === 'Castle' ? GameConfig.costs.buildings.castle.wood : type === 'Gate' ? GameConfig.costs.buildings.gate.wood : type === 'Wall' ? GameConfig.costs.buildings.wall.wood : type === 'Altar' ? GameConfig.costs.buildings.altar.wood : type === 'GuardTower' ? (GameConfig.costs.buildings.guard_tower?.wood || 80) : type === 'Shipyard' ? (GameConfig.costs.buildings.shipyard?.wood || 200) : type === 'AirBuilding' ? (GameConfig.costs.buildings.aviary?.wood || 200) : 0;
        const costS = type === 'ObserverWard' ? 0 : type === 'Tier1Generator' ? 40 : type === 'Tier2Generator' ? 80 : type === 'Tier3Generator' ? 150 : type === 'BatteryBank' ? 50 : type === 'CoastalCannon' ? (GameConfig.costs.buildings.coastal_cannon?.stone || 120) : type === 'Granary' ? 40 : type === 'PitchRig' ? 40 : type === 'BoilingOil' ? 40 : type === 'Drawbridge' ? 50 : type === 'RadarJammer' ? 60 : type === 'RadarTower' ? 40 : type === 'ShadowGuild' ? 50 : (type === 'SentryWard') ? 0 : (type === 'TunnelShaft' || type === 'RelicVault') ? 50 : type === 'BeastKennel' ? (GameConfig.costs.buildings.beast_kennel?.stone || 40) : type === 'Runeforge' ? (GameConfig.costs.buildings.runeforge?.stone || 50) : type === 'GoldMine' ? GameConfig.costs.buildings.gold_mine.stone : type === 'LumberMill' ? GameConfig.costs.buildings.lumber_mill.stone : type === 'SiegeWorkshop' ? GameConfig.costs.buildings.siege_workshop.stone : type === 'Castle' ? GameConfig.costs.buildings.castle.stone : type === 'Gate' ? GameConfig.costs.buildings.gate.stone : type === 'Wall' ? GameConfig.costs.buildings.wall.stone : type === 'Altar' ? GameConfig.costs.buildings.altar.stone : type === 'GuardTower' ? 40 : (type === 'Shipyard' || type === 'AirBuilding') ? 50 : 0;

        const cost = { gold: costG, wood: costW, stone: costS };
        const race = raceOfFaction(faction, this.game.playerFaction, this.game.aiFaction);
        if (this.game.canAffordFor(faction, cost)) {
            const col = Math.floor(x / 20);
            const row = Math.floor(y / 20);
            
            if (col >= 0 && col < this.game.cols && row >= 0 && row < this.game.rows) {
                const idx = row * this.game.cols + col;
                let canBuildHere = this.game.pathfindingManager.globalCostField[idx] !== 255;
                if (type === 'Shipyard') {
                    let hasWater = false;
                    let hasLand = false;
                    for (let dx = -1; dx <= 1; dx++) {
                        for (let dy = -1; dy <= 1; dy++) {
                            const nc = col + dx;
                            const nr = row + dy;
                            if (nc >= 0 && nc < this.game.cols && nr >= 0 && nr < this.game.rows) {
                                const nIdx = nr * this.game.cols + nc;
                                if (this.game.pathfindingManager.globalCostField[nIdx] === 255) hasWater = true;
                                else hasLand = true;
                            }
                        }
                    }
                }
            }
            if (hasWater && hasLand) canBuildHere = true;
        }
        if (!canBuildHere) return false;
        if (this.game.mapManager.blightMap[idx] === 1 && race !== 'Undead') return false;
        // A wall segment never stacks on a living entity in its cell (the old
        // drag builder skipped occupied cells; single placement now matches).
        if (type === 'Wall' && this.cellOccupied(col, row)) return false;

                if (canBuildHere) {
                    if (this.game.mapManager.blightMap[idx] === 1 && race !== 'Undead') {
                        return;
                    }
                    if (!this.game.spendFor(faction, cost)) return;
                    const snapX = col * 20 + 10;
                    const snapY = row * 20 + 10;
                    
                    let id = -1;
                    if (type === 'Tower') {
                        id = this.game.combatManager.spawnTower(faction, snapX, snapY);
                    } else if (type === 'GuardTower') {
                        id = this.game.combatManager.spawnGuardTower(faction, snapX, snapY);
                    } else if (type === 'CoastalCannon') {
                        id = this.game.combatManager.spawnCoastalCannon(faction, snapX, snapY);
                    } else if (type === 'Shipyard') {
                        id = this.game.combatManager.spawnFactionDock(faction, snapX, snapY);
                    } else if (type === 'AirBuilding') {
                        id = this.game.combatManager.spawnAirBuilding(faction, snapX, snapY);
                    } else if (type === 'Barracks') {
                        id = this.game.combatManager.spawnBarracks(faction, snapX, snapY);
                    } else if (type === 'Blacksmith') {
                        id = this.game.combatManager.spawnBlacksmith(faction, snapX, snapY);
                    } else if (type === 'Castle') {
                        id = this.game.combatManager.spawnCastle(faction, snapX, snapY);
                    } else if (type === 'SiegeWorkshop') {
                        id = this.game.combatManager.spawnSiegeWorkshop(faction, snapX, snapY);
                    } else if (type === 'LumberMill') {
                        id = this.game.combatManager.spawnLumberMill(faction, snapX, snapY);
                    } else if (type === 'GoldMine') {
                        id = this.game.combatManager.spawnGoldMine(faction, snapX, snapY);
                    } else if (type === 'Altar') {
                        id = this.game.combatManager.spawnAltar(faction, snapX, snapY);
                    } else if (type === 'Marketplace') {
                        id = this.game.combatManager.spawnMarketplace(faction, snapX, snapY);
                    } else if (type === 'Runeforge') {
                        id = this.game.combatManager.spawnRuneforge(faction, snapX, snapY);
                    } else if (type === 'BeastKennel') {
                        id = this.game.combatManager.spawnBeastKennel(faction, snapX, snapY);
                    } else if (type === 'RelicVault') {
                        id = this.game.combatManager.spawnRelicVault(faction, snapX, snapY);
                    } else if (type === 'TunnelShaft') {
                        id = this.game.combatManager.spawnTunnelShaft(faction, snapX, snapY, snapX, snapY, 1);
                    } else if (type === 'SentryWard') {
                        id = this.game.combatManager.spawnSentryWard(faction, snapX, snapY);
                    } else if (type === 'ObserverWard') {
                        id = this.game.combatManager.spawnObserverWard(faction, snapX, snapY);
                    } else if (type === 'ShadowGuild') {
                        id = this.game.combatManager.spawnShadowGuild(faction, snapX, snapY);
                    } else if (type === 'RadarTower') {
                        id = this.game.combatManager.spawnRadarTower(faction, snapX, snapY);
                    } else if (type === 'RadarJammer') {
                        id = this.game.combatManager.spawnMobileRadarJammer(faction, snapX, snapY);
                    } else if (type === 'Granary') {
                        id = this.game.combatManager.spawnGranary(faction, snapX, snapY);
                    } else if (type === 'Bakery') {
                        id = this.game.combatManager.spawnBakery(faction, snapX, snapY);
                    } else if (type === 'AppleOrchard') {
                        id = this.game.combatManager.spawnAppleOrchard(faction, snapX, snapY);
                    } else if (type === 'Brewery') {
                        id = this.game.combatManager.spawnBrewery(faction, snapX, snapY);
                    } else if (type === 'PitchRig') {
                        id = this.game.combatManager.spawnPitchRig(faction, snapX, snapY);
                    } else if (type === 'BoilingOil') {
                        id = this.game.combatManager.spawnBoilingOilPot(faction, snapX, snapY);
                    } else if (type === 'Drawbridge') {
                        id = this.game.combatManager.spawnDrawbridge(faction, snapX, snapY);
                    } else if (type === 'PitchTrap') {
                        id = this.game.combatManager.spawnPitchTrap(faction, snapX, snapY);
                    } else if (type === 'Moat') {
                        id = this.game.combatManager.spawnMoatSection(faction, snapX, snapY);
                    } else if (type === 'Tier1Generator') {
                        id = this.game.combatManager.spawnTier1Generator(faction, snapX, snapY);
                    } else if (type === 'Tier2Generator') {
                        id = this.game.combatManager.spawnTier2Generator(faction, snapX, snapY);
                    } else if (type === 'Tier3Generator') {
                        id = this.game.combatManager.spawnTier3Generator(faction, snapX, snapY);
                    } else if (type === 'BatteryBank') {
                        id = this.game.combatManager.spawnBatteryBank(faction, snapX, snapY);
                    } else if (type === 'Gate') {
                        id = this.game.combatManager.spawnGate(faction, snapX, snapY);
                    } else {
                        id = this.game.combatManager.spawnWall(faction, snapX, snapY);
                    }

                    if (id !== -1) {
                        if (faction === this.game.localPlayerIndex) this.game.audio.playSpatial('build', snapX, snapY, (-this.game.camera.x + window.innerWidth / 2) / this.game.camera.scale, (-this.game.camera.y + window.innerHeight / 2) / this.game.camera.scale);
                        
                        let assignedNEWorker = false;
                        for (const i of builders) {
                            if (Masks[i] !== 0 && Faction[i] === faction && UnitType[i] === 1) {
                                if (race === 'Undead') {
                                    ConstructionProgress[id] = 1;
                                    WorkerState[i] = -1;
                                    break;
                                } else if (race === 'NightElves') {
                                    if (!assignedNEWorker) {
                                        assignedNEWorker = true;
                                        const isAncient = [10, 7, 4, 29, 39, 71, 74].includes(UnitType[id]);
                                        if (isAncient) {
                                            this.game.ecs.destroyEntity(i);
                                        } else {
                                            WorkerState[i] = 6;
                                            WorkerTargetEntity[i] = id;
                                        }
                                    }
                                } else {
                                    WorkerState[i] = 6;
                                    WorkerTargetEntity[i] = id;
                                }
                            }
                        }
                    }
                }
            } else {
                WorkerState[i] = 6;
                WorkerTargetEntity[i] = id;
            }
        }
    }

    private spawnStructure(
        type: StructureBuildType, faction: number, race: FactionRace, snapX: number, snapY: number,
    ): number {
        if (type === 'Superweapon') {
            const ut = race === 'Humans' ? 222 : (race === 'Orcs' ? 223 : (race === 'NightElves' ? 224 : 225));
            const sid = this.game.ecs.createEntity(
                ComponentMask.Transform | ComponentMask.Render | ComponentMask.Combat
                | ComponentMask.Faction | ComponentMask.UnitType,
            );
            if (sid === -1) return -1;
            Transform.x[sid] = snapX;
            Transform.y[sid] = snapY;
            Faction[sid] = faction;
            Render.radius[sid] = 38;
            Render.color[sid] = ut === 222 ? 0x38bdf8 : (ut === 223 ? 0xf59e0b : (ut === 224 ? 0xa855f7 : 0xec4899));
            UnitType[sid] = ut;
            Combat.hp[sid] = 4000;
            Combat.maxHp[sid] = 4000;
            this.game.superweaponManager.registerSuperweaponBuilt(faction, sid, ut);
            return sid;
        }
            let id = -1;
            if (type === 'Tower') {
                id = this.game.combatManager.spawnTower(faction, snapX, snapY);
            } else if (type === 'GuardTower') {
                id = this.game.combatManager.spawnGuardTower(faction, snapX, snapY);
            } else if (type === 'CoastalCannon') {
                id = this.game.combatManager.spawnCoastalCannon(faction, snapX, snapY);
            } else if (type === 'Shipyard') {
                id = this.game.combatManager.spawnFactionDock(faction, snapX, snapY);
            } else if (type === 'AirBuilding') {
                id = this.game.combatManager.spawnAirBuilding(faction, snapX, snapY);
            } else if (type === 'Barracks') {
                id = this.game.combatManager.spawnBarracks(faction, snapX, snapY);
            } else if (type === 'Blacksmith') {
                id = this.game.combatManager.spawnBlacksmith(faction, snapX, snapY);
            } else if (type === 'Castle') {
                id = this.game.combatManager.spawnCastle(faction, snapX, snapY);
            } else if (type === 'SiegeWorkshop') {
                id = this.game.combatManager.spawnSiegeWorkshop(faction, snapX, snapY);
            } else if (type === 'LumberMill') {
                id = this.game.combatManager.spawnLumberMill(faction, snapX, snapY);
            } else if (type === 'GoldMine') {
                id = this.game.combatManager.spawnGoldMine(faction, snapX, snapY);
            } else if (type === 'Altar') {
                id = this.game.combatManager.spawnAltar(faction, snapX, snapY);
            } else if (type === 'Marketplace') {
                id = this.game.combatManager.spawnMarketplace(faction, snapX, snapY);
            } else if (type === 'Runeforge') {
                id = this.game.combatManager.spawnRuneforge(faction, snapX, snapY);
            } else if (type === 'BeastKennel') {
                id = this.game.combatManager.spawnBeastKennel(faction, snapX, snapY);
            } else if (type === 'RelicVault') {
                id = this.game.combatManager.spawnRelicVault(faction, snapX, snapY);
            } else if (type === 'TunnelShaft') {
                id = this.game.combatManager.spawnTunnelShaft(faction, snapX, snapY, snapX, snapY, 1);
            } else if (type === 'SentryWard') {
                id = this.game.combatManager.spawnSentryWard(faction, snapX, snapY);
            } else if (type === 'ObserverWard') {
                id = this.game.combatManager.spawnObserverWard(faction, snapX, snapY);
            } else if (type === 'ShadowGuild') {
                id = this.game.combatManager.spawnShadowGuild(faction, snapX, snapY);
            } else if (type === 'RadarTower') {
                id = this.game.combatManager.spawnRadarTower(faction, snapX, snapY);
            } else if (type === 'RadarJammer') {
                id = this.game.combatManager.spawnMobileRadarJammer(faction, snapX, snapY);
            } else if (type === 'Granary') {
                id = this.game.combatManager.spawnGranary(faction, snapX, snapY);
            } else if (type === 'Bakery') {
                id = this.game.combatManager.spawnBakery(faction, snapX, snapY);
            } else if (type === 'AppleOrchard') {
                id = this.game.combatManager.spawnAppleOrchard(faction, snapX, snapY);
            } else if (type === 'Brewery') {
                id = this.game.combatManager.spawnBrewery(faction, snapX, snapY);
            } else if (type === 'PitchRig') {
                id = this.game.combatManager.spawnPitchRig(faction, snapX, snapY);
            } else if (type === 'BoilingOil') {
                id = this.game.combatManager.spawnBoilingOilPot(faction, snapX, snapY);
            } else if (type === 'Drawbridge') {
                id = this.game.combatManager.spawnDrawbridge(faction, snapX, snapY);
            } else if (type === 'PitchTrap') {
                id = this.game.combatManager.spawnPitchTrap(faction, snapX, snapY);
            } else if (type === 'Moat') {
                id = this.game.combatManager.spawnMoatSection(faction, snapX, snapY);
            } else if (type === 'Tier1Generator') {
                id = this.game.combatManager.spawnTier1Generator(faction, snapX, snapY);
            } else if (type === 'Tier2Generator') {
                id = this.game.combatManager.spawnTier2Generator(faction, snapX, snapY);
            } else if (type === 'Tier3Generator') {
                id = this.game.combatManager.spawnTier3Generator(faction, snapX, snapY);
            } else if (type === 'BatteryBank') {
                id = this.game.combatManager.spawnBatteryBank(faction, snapX, snapY);
            } else if (type === 'Gate') {
                id = this.game.combatManager.spawnGate(faction, snapX, snapY);
            } else if (type === 'Wall') {
                id = this.game.combatManager.spawnWall(faction, snapX, snapY);
            }
        return id;
    }
}
