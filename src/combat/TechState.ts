/**
 * Researched technologies, one state per faction (0 = host/player, 1 = guest or AI).
 * Pure module: no Game import, so the rules can be tested directly.
 */
import { GameConfig } from '../config/GameConfig';
import type { UpgradeTechName } from '../config/CommandAllowlists';

/** Melee and Ranged count levels; Armor counts armor points (+10 per level); the rest are researched-or-not. */
export type TechState = {
    Melee: number;
    Ranged: number;
    Armor: number;
} & { [K in Exclude<UpgradeTechName, 'Melee' | 'Ranged' | 'Armor'>]: boolean };

export function createTechState(): TechState {
    return {
        Melee: 0, Ranged: 0, Armor: 0,
        OrcCleave: false, OrcEnsnare: false, HumanDefend: false, HumanLongbows: false,
        GuardTower: false, ImprovedHarvesting: false, ReinforcedMasonry: false,
        SpikedBarricades: false, Gunpowder: false, BurningArrows: false,
        NavalArmor: false, HeavyBroadsides: false, ArrowSlits: false,
    };
}

/** What factions other than 0 and 1 (neutrals, creeps) have researched: nothing. */
export const NO_TECH: Readonly<TechState> = Object.freeze(createTechState());

/** The tech state of a faction; factions other than 0 and 1 get NO_TECH. */
export function techFor(tech: readonly TechState[], faction: number): Readonly<TechState> {
    return faction === 0 || faction === 1 ? tech[faction] : NO_TECH;
}

/** One-off technologies and their price. */
const FLAG_COSTS: Record<string, { gold: number; wood: number }> = {
    OrcCleave: { gold: 150, wood: 100 }, HumanDefend: { gold: 150, wood: 100 },
    OrcEnsnare: { gold: 200, wood: 150 }, HumanLongbows: { gold: 200, wood: 150 },
    GuardTower: { gold: 100, wood: 120 },
    ImprovedHarvesting: { gold: 150, wood: 80 },
    ReinforcedMasonry: { gold: 180, wood: 140 },
    SpikedBarricades: { gold: 120, wood: 100 },
    Gunpowder: { gold: 200, wood: 150 },
    BurningArrows: { gold: 175, wood: 125 },
    NavalArmor: { gold: 160, wood: 130 },
    HeavyBroadsides: { gold: 220, wood: 160 },
    ArrowSlits: { gold: 140, wood: 100 },
};

/** Price of the next research of a technology; Melee, Ranged and Armor double per level. */
export function researchCost(state: Readonly<TechState>, type: UpgradeTechName): { gold: number; wood: number } {
    const up = GameConfig.costs.upgrades;
    if (type === 'Melee') return { gold: up.melee.gold * Math.pow(2, state.Melee), wood: up.melee.wood * Math.pow(2, state.Melee) };
    if (type === 'Ranged') return { gold: up.ranged.gold * Math.pow(2, state.Ranged), wood: up.ranged.wood * Math.pow(2, state.Ranged) };
    if (type === 'Armor') {
        const level = state.Armor / 10;
        return { gold: up.armor.gold * Math.pow(2, level), wood: up.armor.wood * Math.pow(2, level) };
    }
    return FLAG_COSTS[type];
}

/** Records a research in the state (levels go up, one-off technologies become true). */
export function recordResearch(state: TechState, type: UpgradeTechName): void {
    if (type === 'Melee' || type === 'Ranged') state[type] += 1;
    else if (type === 'Armor') state.Armor += 10;
    else state[type] = true;
}
