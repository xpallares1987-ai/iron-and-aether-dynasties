import type { Game } from '../Game';
import type { StructureBuildType } from './BuildingPlacementHandler';
import { MAX_ENTITIES } from '../core/Constants';
import { ComponentMask, Selected, Faction, Transform, Render, UnitType, Combat } from '../ecs/Components';

export class BuildInteractionModeHandler {
    private game: Game;
    private buildStructureAt: (x: number, y: number, type: StructureBuildType) => void;

    constructor(game: Game, buildStructureAt: (x: number, y: number, type: StructureBuildType) => void) {
        this.game = game;
        this.buildStructureAt = buildStructureAt;
    }

    public handleInteractionMode(mode: string, wx: number, wy: number): boolean {
        if (mode === 'BuildTower') { this.buildStructureAt(wx, wy, 'Tower'); return true; }
        if (mode === 'BuildGuardTower') { this.buildStructureAt(wx, wy, 'GuardTower'); return true; }
        if (mode === 'BuildFireSpire') { this.game.tdManager.buildElementalTower(200, wx, wy); this.game.interactionMode = 'Command'; return true; }
        if (mode === 'BuildFrostSpire') { this.game.tdManager.buildElementalTower(201, wx, wy); this.game.interactionMode = 'Command'; return true; }
        if (mode === 'BuildShockSpire') { this.game.tdManager.buildElementalTower(202, wx, wy); this.game.interactionMode = 'Command'; return true; }
        if (mode === 'BuildEarthSpire') { this.game.tdManager.buildElementalTower(203, wx, wy); this.game.interactionMode = 'Command'; return true; }
        
        if (mode === 'BuildSuperweapon') {
            const fac = this.game.playerFaction;
            const ut = fac === 'Humans' ? 222 : (fac === 'Orcs' ? 223 : (fac === 'NightElves' ? 224 : 225));
            const costG = 1500;
            const costMat = 800;

            if (this.game.resources >= costG && (fac === 'NightElves' ? this.game.wood >= costMat : this.game.stone >= costMat)) {
                this.game.resources -= costG;
                if (fac === 'NightElves') this.game.wood -= costMat;
                else this.game.stone -= costMat;

                const sid = this.game.ecs.createEntity(
                    ComponentMask.Transform | ComponentMask.Render | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType
                );
                if (sid !== -1) {
                    Transform.x[sid] = wx;
                    Transform.y[sid] = wy;
                    Faction[sid] = 0;
                    Render.radius[sid] = 38;
                    Render.color[sid] = ut === 222 ? 0x38bdf8 : (ut === 223 ? 0xf59e0b : (ut === 224 ? 0xa855f7 : 0xec4899));
                    UnitType[sid] = ut;
                    Combat.hp[sid] = 4000;
                    Combat.maxHp[sid] = 4000;
                    this.game.superweaponManager.registerSuperweaponBuilt(0, sid, ut);
                    this.game.audio.playSpatial('build', wx, wy, 0, 0);
                }
            }
            this.game.interactionMode = 'Select';
            return true;
        }

        if (mode === 'BuildCoastalCannon') { this.buildStructureAt(wx, wy, 'CoastalCannon'); return true; }
        if (mode === 'BuildShipyard') { this.buildStructureAt(wx, wy, 'Shipyard'); return true; }
        if (mode === 'BuildAirBuilding') { this.buildStructureAt(wx, wy, 'AirBuilding'); return true; }
        if (mode === 'BuildBarracks') { this.buildStructureAt(wx, wy, 'Barracks'); return true; }
        if (mode === 'BuildBlacksmith') { this.buildStructureAt(wx, wy, 'Blacksmith'); return true; }
        if (mode === 'BuildCastle') { this.buildStructureAt(wx, wy, 'Castle'); return true; }
        if (mode === 'BuildSiegeWorkshop') { this.buildStructureAt(wx, wy, 'SiegeWorkshop'); return true; }
        if (mode === 'BuildLumberMill') { this.buildStructureAt(wx, wy, 'LumberMill'); return true; }
        if (mode === 'BuildGoldMine') { this.buildStructureAt(wx, wy, 'GoldMine'); return true; }
        if (mode === 'BuildGate') { this.buildStructureAt(wx, wy, 'Gate'); return true; }
        if (mode === 'BuildAltar') { this.buildStructureAt(wx, wy, 'Altar'); return true; }
        if (mode === 'BuildMarketplace') { this.buildStructureAt(wx, wy, 'Marketplace'); return true; }
        if (mode === 'BuildRuneforge') { this.buildStructureAt(wx, wy, 'Runeforge'); return true; }
        if (mode === 'BuildBeastKennel') { this.buildStructureAt(wx, wy, 'BeastKennel'); return true; }
        if (mode === 'BuildRelicVault') { this.buildStructureAt(wx, wy, 'RelicVault'); return true; }
        if (mode === 'BuildTunnelShaft') { this.buildStructureAt(wx, wy, 'TunnelShaft'); return true; }
        if (mode === 'BuildSentryWard') { this.buildStructureAt(wx, wy, 'SentryWard'); return true; }
        if (mode === 'BuildObserverWard') { this.buildStructureAt(wx, wy, 'ObserverWard'); return true; }
        if (mode === 'BuildShadowGuild') { this.buildStructureAt(wx, wy, 'ShadowGuild'); return true; }
        if (mode === 'BuildRadarTower') { this.buildStructureAt(wx, wy, 'RadarTower'); return true; }
        if (mode === 'BuildRadarJammer') { this.buildStructureAt(wx, wy, 'RadarJammer'); return true; }
        if (mode === 'BuildGranary') { this.buildStructureAt(wx, wy, 'Granary'); return true; }
        if (mode === 'BuildBakery') { this.buildStructureAt(wx, wy, 'Bakery'); return true; }
        if (mode === 'BuildAppleOrchard') { this.buildStructureAt(wx, wy, 'AppleOrchard'); return true; }
        if (mode === 'BuildBrewery') { this.buildStructureAt(wx, wy, 'Brewery'); return true; }
        if (mode === 'BuildPitchRig') { this.buildStructureAt(wx, wy, 'PitchRig'); return true; }
        if (mode === 'BuildBoilingOil') { this.buildStructureAt(wx, wy, 'BoilingOil'); return true; }
        if (mode === 'BuildDrawbridge') { this.buildStructureAt(wx, wy, 'Drawbridge'); return true; }
        if (mode === 'ArmPitchTrap') { this.buildStructureAt(wx, wy, 'PitchTrap'); return true; }
        if (mode === 'DigMoat') { this.buildStructureAt(wx, wy, 'Moat'); return true; }
        if (mode === 'BuildTier1Generator') { this.buildStructureAt(wx, wy, 'Tier1Generator'); return true; }
        if (mode === 'BuildTier2Generator') { this.buildStructureAt(wx, wy, 'Tier2Generator'); return true; }
        if (mode === 'BuildTier3Generator') { this.buildStructureAt(wx, wy, 'Tier3Generator'); return true; }
        if (mode === 'BuildBatteryBank') { this.buildStructureAt(wx, wy, 'BatteryBank'); return true; }

        if (mode === 'FlareTarget') {
            for (let i = 0; i < MAX_ENTITIES; i++) {
                if (Selected[i] === 1 && Faction[i] === 0) {
                    if (this.game.combatManager.fireFlareGun(i, wx, wy)) {
                        break;
                    }
                }
            }
            this.game.interactionMode = 'Select';
            return true;
        }

        if (mode === 'PourBoilingOil') {
            let potId = -1;
            for (let i = 0; i < MAX_ENTITIES; i++) {
                if (Selected[i] === 1 && Faction[i] === 0 && UnitType[i] === 252) {
                    potId = i;
                    break;
                }
            }
            if (potId !== -1) {
                this.game.castleManager.pourBoilingOil(potId, wx, wy);
            }
            this.game.interactionMode = 'Command';
            return true;
        }

        if (mode === 'InvokeMiracle') {
            if (this.game.activeMiracleObeliskId !== -1) {
                this.game.combatManager.invokeDivineMiracle(this.game.activeMiracleObeliskId, wx, wy);
                this.game.activeMiracleObeliskId = -1;
                this.game.interactionMode = 'Select';
                return true;
            }
        }

        if (mode === 'InvokeCelestialWrath') {
            this.game.combatManager.invokeCelestialWrath(0, wx, wy);
            this.game.interactionMode = 'Select';
            return true;
        }

        return false;
    }
}
