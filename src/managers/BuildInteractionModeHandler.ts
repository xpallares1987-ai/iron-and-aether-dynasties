import type { Game } from '../Game';
import type { StructureBuildType } from './BuildingPlacementHandler';
import { MAX_ENTITIES } from '../core/Constants';
import { Selected, Faction, UnitType, FlareCooldowns } from '../ecs/Components';

/** Unit types that carry a flare gun (scouts and cavalry). */
const FLARE_UNIT_TYPES: readonly number[] = [8, 21, 35, 152];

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
        if (mode === 'BuildFireSpire') { this.game.requestUiAction('buildElementalTower', { x: wx, y: wy, value: 200 }); this.game.interactionMode = 'Command'; return true; }
        if (mode === 'BuildFrostSpire') { this.game.requestUiAction('buildElementalTower', { x: wx, y: wy, value: 201 }); this.game.interactionMode = 'Command'; return true; }
        if (mode === 'BuildShockSpire') { this.game.requestUiAction('buildElementalTower', { x: wx, y: wy, value: 202 }); this.game.interactionMode = 'Command'; return true; }
        if (mode === 'BuildEarthSpire') { this.game.requestUiAction('buildElementalTower', { x: wx, y: wy, value: 203 }); this.game.interactionMode = 'Command'; return true; }
        
        if (mode === 'BuildSuperweapon') {
            this.game.requestUiAction('buildSuperweapon', { x: wx, y: wy });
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
            // First selected scout of the local player whose flare is ready; it fires through lockstep.
            const me = this.game.localPlayerIndex;
            for (let i = 0; i < MAX_ENTITIES; i++) {
                if (Selected[i] === 1 && Faction[i] === me && FLARE_UNIT_TYPES.includes(UnitType[i]) && FlareCooldowns[i] <= 0) {
                    this.game.requestUiAction('fireFlareGun', { actor: i, x: wx, y: wy });
                    break;
                }
            }
            this.game.interactionMode = 'Select';
            return true;
        }

        if (mode === 'PourBoilingOil') {
            const me = this.game.localPlayerIndex;
            for (let i = 0; i < MAX_ENTITIES; i++) {
                if (Selected[i] === 1 && Faction[i] === me && UnitType[i] === 252) {
                    this.game.requestUiAction('pourBoilingOil', { actor: i, x: wx, y: wy });
                    break;
                }
            }
            this.game.interactionMode = 'Command';
            return true;
        }

        if (mode === 'InvokeMiracle') {
            if (this.game.activeMiracleObeliskId !== -1) {
                this.game.requestUiAction('invokeDivineMiracle', { actor: this.game.activeMiracleObeliskId, x: wx, y: wy });
                this.game.activeMiracleObeliskId = -1;
                this.game.interactionMode = 'Select';
                return true;
            }
        }

        if (mode === 'InvokeCelestialWrath') {
            this.game.requestUiAction('invokeCelestialWrath', { x: wx, y: wy });
            this.game.interactionMode = 'Select';
            return true;
        }

        return false;
    }

    /** First selected unit of the local player with one of these types. */
    private selectedLocalUnit(types: readonly number[]): number {
        for (let i = 0; i < MAX_ENTITIES; i++) {
            if (Selected[i] === 1 && Faction[i] === this.game.localPlayerIndex && types.includes(UnitType[i])) {
                return i;
            }
        }
        return -1;
    }
}
