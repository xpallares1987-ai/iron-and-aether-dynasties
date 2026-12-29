export type UpkeepTierId = 'none' | 'low' | 'high';

export interface UpkeepStatus {
    tier: UpkeepTierId;
    label: string;
    shortTag: string;
    incomeMultiplier: number;
    color: string;
    isSupplyBlocked: boolean;
    isNearSupplyCap: boolean;
}

/**
 * Housing population contribution per structure type.
 * Ties army growth directly to Town Halls, Farms, Burrows, Ziggurats, Moon Wells, and Houses.
 */
export function getHousingSupplyForUnitType(unitType: number): number {
    // Tier 1 Town Halls
    if (unitType === 5) return 16;
    // Tier 2 Keeps / Strongholds / Ossuary Halls / Elder Boughs
    if (unitType === 75 || unitType === 76 || unitType === 78 || unitType === 80) return 24;
    // Tier 3 Castles / Fortresses / Citadels / Evergrove Crowns
    if (unitType === 10 || unitType === 77 || unitType === 79 || unitType === 81) return 34;
    // Dedicated Housing Structures: Farm(9), Supply/House(29), Burrow/Ziggurat/MoonWell(33, 34, 144, 145)
    if (unitType === 9 || unitType === 29 || unitType === 33 || unitType === 34 || unitType === 144 || unitType === 145) {
        return 10;
    }
    return 0;
}

export function computeUpkeepStatus(population: number, maxPopulation: number): UpkeepStatus {
    const isSupplyBlocked = maxPopulation > 0 && population >= maxPopulation;
    const isNearSupplyCap = !isSupplyBlocked && maxPopulation > 0 && (maxPopulation - population) <= 4;

    if (population <= 35) {
        return {
            tier: 'none',
            label: 'No Upkeep (100% Gold)',
            shortTag: 'No Upkeep',
            incomeMultiplier: 1.0,
            color: '#4ade80',
            isSupplyBlocked,
            isNearSupplyCap,
        };
    }
    if (population <= 60) {
        return {
            tier: 'low',
            label: 'Low Upkeep (85% Gold)',
            shortTag: 'Low Upkeep',
            incomeMultiplier: 0.85,
            color: '#fbbf24',
            isSupplyBlocked,
            isNearSupplyCap,
        };
    }
    return {
        tier: 'high',
        label: 'High Upkeep (70% Gold)',
        shortTag: 'High Upkeep',
        incomeMultiplier: 0.70,
        color: '#f87171',
        isSupplyBlocked,
        isNearSupplyCap,
    };
}
