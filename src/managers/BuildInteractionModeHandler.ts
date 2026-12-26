import type { Game } from '../Game';
import type { StructureBuildType } from './BuildingPlacementHandler';
import { Selected, Faction, UnitType, ActiveEntities } from '../ecs/Components';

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
        if (mode === 'BuildFireSpire') { this.buildStructureAt(wx, wy, 'FireSpire'); this.game.interactionMode = 'Command'; return true; }
        if (mode === 'BuildFrostSpire') { this.buildStructureAt(wx, wy, 'FrostSpire'); this.game.interactionMode = 'Command'; return true; }
        if (mode === 'BuildShockSpire') { this.buildStructureAt(wx, wy, 'ShockSpire'); this.game.interactionMode = 'Command'; return true; }
        if (mode === 'BuildEarthSpire') { this.buildStructureAt(wx, wy, 'EarthSpire'); this.game.interactionMode = 'Command'; return true; }
        
        if (mode === 'BuildSuperweapon') {
            this.buildStructureAt(wx, wy, 'Superweapon');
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
            const actor = this.selectedLocalUnit([8, 21, 35, 152]);
            if (actor !== -1) {
                this.game.requestUiAction('fireFlareGun', { actor, x: wx, y: wy });
            }
            this.game.interactionMode = 'Select';
            return true;
        }

        if (mode === 'PourBoilingOil') {
            const actor = this.selectedLocalUnit([252]);
            if (actor !== -1) {
                this.game.requestUiAction('pourBoilingOil', { actor, x: wx, y: wy });
            }
            this.game.interactionMode = 'Command';
            return true;
        }

        if (mode === 'InvokeMiracle') {
            if (this.game.activeMiracleObeliskId !== -1) {
                this.game.requestUiAction('invokeMiracle', {
                    actor: this.game.activeMiracleObeliskId, x: wx, y: wy,
                });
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
        const dense = ActiveEntities.dense;
        const count = ActiveEntities.count;
        for (let idx = 0; idx < count; idx++) {
            const i = dense[idx];
            if (Selected[i] === 1 && Faction[i] === this.game.localPlayerIndex && types.includes(UnitType[i])) {
                return i;
            }
        }
        return -1;
    }
}
