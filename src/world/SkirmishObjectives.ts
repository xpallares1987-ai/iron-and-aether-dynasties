export interface SkirmishObjectiveDef {
    index: number;
    id: 'aether_shrine' | 'supply_depot' | 'relic_tower';
    name: string;
    shortTag: string;
    buffLabel: string;
    accentColor: number;
    favorPerSec: number;
    goldPerSec: number;
    foodPerSec: number;
    damageBonus: number;   // fractional e.g. 0.12 = +12%
    popCapBonus: number;
}

export const SKIRMISH_OBJECTIVES: readonly SkirmishObjectiveDef[] = [
    {
        index: 0,
        id: 'aether_shrine',
        name: 'Aether Shrine',
        shortTag: 'SHRINE',
        buffLabel: '+3 Favor/s',
        accentColor: 0xc084fc,
        favorPerSec: 3.0,
        goldPerSec: 0,
        foodPerSec: 0,
        damageBonus: 0,
        popCapBonus: 0,
    },
    {
        index: 1,
        id: 'supply_depot',
        name: 'Supply Depot',
        shortTag: 'DEPOT',
        buffLabel: '+2.5 Gold/Food, +6 Pop',
        accentColor: 0xf59e0b,
        favorPerSec: 0,
        goldPerSec: 2.5,
        foodPerSec: 2.5,
        damageBonus: 0,
        popCapBonus: 6,
    },
    {
        index: 2,
        id: 'relic_tower',
        name: 'War Relic Tower',
        shortTag: 'RELIC',
        buffLabel: '+12% Army Damage',
        accentColor: 0x38bdf8,
        favorPerSec: 1.0,
        goldPerSec: 0,
        foodPerSec: 0,
        damageBonus: 0.12,
        popCapBonus: 0,
    },
] as const;

export interface FactionObjectiveBonuses {
    heldCount: number;
    favorPerSec: number;
    goldPerSec: number;
    foodPerSec: number;
    damageMultiplier: number;
    popCapBonus: number;
}

export function getFactionObjectiveBonuses(
    controllingFactions: Int8Array | number[],
    faction: number
): FactionObjectiveBonuses {
    let heldCount = 0;
    let favorPerSec = 0;
    let goldPerSec = 0;
    let foodPerSec = 0;
    let damageBonus = 0;
    let popCapBonus = 0;

    for (let i = 0; i < SKIRMISH_OBJECTIVES.length; i++) {
        if (controllingFactions[i] === faction) {
            const def = SKIRMISH_OBJECTIVES[i];
            heldCount++;
            favorPerSec += def.favorPerSec;
            goldPerSec += def.goldPerSec;
            foodPerSec += def.foodPerSec;
            damageBonus += def.damageBonus;
            popCapBonus += def.popCapBonus;
        }
    }

    return {
        heldCount,
        favorPerSec,
        goldPerSec,
        foodPerSec,
        damageMultiplier: 1 + damageBonus,
        popCapBonus,
    };
}
