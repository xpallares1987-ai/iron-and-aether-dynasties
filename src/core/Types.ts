export type FactionType = 'Humans' | 'Orcs' | 'Undead' | 'NightElves';

export type AIControlMode = 'FullAI' | 'Passive' | 'Aggressive' | 'None';

export type AIDifficulty = 'Easy' | 'Medium' | 'Hard' | 'Endless';

export type InteractionMode =
    | 'Command'
    | 'AttackMove'
    | 'Patrol'
    | 'Select'
    | 'AirBuilding'
    | 'BuildAirBuilding'
    | 'BuildTower'
    | 'BuildGuardTower'
    | 'BuildCoastalCannon'
    | 'BuildShipyard'
    | 'BuildBarracks'
    | 'BuildBlacksmith'
    | 'BuildCastle'
    | 'BuildWall'
    | 'BuildGate'
    | 'BuildSiegeWorkshop'
    | 'BuildLumberMill'
    | 'BuildGoldMine'
    | 'BuildAltar'
    | 'BuildMarketplace'
    | 'BuildRuneforge'
    | 'BuildBeastKennel'
    | 'BuildRelicVault'
    | 'BuildTunnelShaft'
    | 'BuildSentryWard'

    | 'BuildObserverWard'
    | 'FlareTarget'
    | 'BuildShadowGuild'

    | 'BuildFireSpire'
    | 'BuildFrostSpire'
    | 'BuildShockSpire'
    | 'BuildEarthSpire'
    | 'BuildSuperweapon'
    | 'BuildRefinery'
    | 'BuildRadarTower'
    | 'BuildRadarJammer'
    | 'BuildGranary'
    | 'BuildBakery'
    | 'BuildAppleOrchard'
    | 'BuildBrewery'
    | 'BuildPitchRig'
    | 'BuildBoilingOil'
    | 'BuildDrawbridge'
    | 'BuildPitchTrap'
    | 'DigMoat'
    | 'PourBoilingOil'
    | 'BuildTier1Generator'
    | 'BuildTier2Generator'
    | 'BuildTier3Generator'
    | 'BuildBatteryBank'
    | 'SatelliteSweep'
    | 'InvokeMiracle'
    | 'InvokeCelestialWrath'
    | 'Possess';


export interface ResourceCost {
    gold?: number;
    wood?: number;
    stone?: number;
    food?: number;
    favor?: number;
}

export interface CommandDef {
    label: string;
    icon: string;
    onClick: () => void;
    onRightClick?: () => void;
    isAutoCast?: boolean;
    autoCastActive?: boolean;
    isActive?: boolean;
    hotkey?: string;
    disabled?: boolean;
    tooltip?: {
        title: string;
        desc: string;
        cost?: ResourceCost;
    };
}
