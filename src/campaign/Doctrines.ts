export type DoctrineBranch = 'Logistics' | 'Arcane' | 'Fortification';

export interface DoctrineNode {
    id: string;
    branch: DoctrineBranch;
    tier: number; // 1, 2, 3
    name: string;
    description: string;
    cost: number; // In War Glory
    icon: string; // Lucide icon
    prerequisiteId?: string;
    effects: {
        moveSpeedBonus?: number; // e.g. 0.15 (+15%)
        supplyCapBonus?: number; // e.g. +10
        veteranStatsBonus?: number; // e.g. +0.25 (+25% bonus HP/Dmg to veterans)
        heroCooldownReduction?: number; // e.g. 0.20 (20% CD reduction)
        startingManaPotions?: number; // e.g. 1
        bonusElementalDamage?: number; // e.g. 10
        towerRangeBonus?: number; // e.g. 0.30 (+30% range)
        freeStartingTower?: boolean;
        provinceIncomeBonus?: number; // e.g. 0.35 (+35% tribute)
        startingGoldBonus?: number; // e.g. +150
        startingWoodBonus?: number; // e.g. +150
    };
}

export const DOCTRINES: Record<string, DoctrineNode> = {
    // Branch 1: Military Logistics
    'log_rapid_marching': {
        id: 'log_rapid_marching',
        branch: 'Logistics',
        tier: 1,
        name: 'Rapid Marching',
        description: 'Troop conditioning increases army movement speed by +15% across all battlefields.',
        cost: 60,
        icon: 'footprints',
        effects: { moveSpeedBonus: 0.15 }
    },
    'log_extended_supply': {
        id: 'log_extended_supply',
        branch: 'Logistics',
        tier: 2,
        name: 'Extended Supply Lines',
        description: 'Expands logistics infrastructure, increasing maximum population supply cap by +10 (up to 60).',
        cost: 120,
        icon: 'users',
        prerequisiteId: 'log_rapid_marching',
        effects: { supplyCapBonus: 10 }
    },
    'log_veteran_drill': {
        id: 'log_veteran_drill',
        branch: 'Logistics',
        tier: 3,
        name: 'Elite Veteran Drilling',
        description: 'Veteran battalions gain an extra +25% bonus HP and attack damage scaling per rank star.',
        cost: 200,
        icon: 'swords',
        prerequisiteId: 'log_extended_supply',
        effects: { veteranStatsBonus: 0.25 }
    },

    // Branch 2: Arcane Mastery
    'arc_focus_channeling': {
        id: 'arc_focus_channeling',
        branch: 'Arcane',
        tier: 1,
        name: 'Channeled Focus',
        description: 'Imbues heroes with arcane equilibrium, reducing all active ability cooldowns by 20%.',
        cost: 60,
        icon: 'zap',
        effects: { heroCooldownReduction: 0.20 }
    },
    'arc_alchemical_supply': {
        id: 'arc_alchemical_supply',
        branch: 'Arcane',
        tier: 2,
        name: 'Alchemical Vanguard',
        description: 'Heroes deploy into battle with a free Mana Clarity Potion and Healing Potion in their inventory.',
        cost: 120,
        icon: 'sparkles',
        prerequisiteId: 'arc_focus_channeling',
        effects: { startingManaPotions: 1 }
    },
    'arc_elemental_infusion': {
        id: 'arc_elemental_infusion',
        branch: 'Arcane',
        tier: 3,
        name: 'Elemental Blade Infusion',
        description: 'Imbues all melee and ranged weapons with +10 bonus magical elemental damage on hit.',
        cost: 200,
        icon: 'flame',
        prerequisiteId: 'arc_alchemical_supply',
        effects: { bonusElementalDamage: 10 }
    },

    // Branch 3: Empire Fortification
    'fort_bastion_masonry': {
        id: 'fort_bastion_masonry',
        branch: 'Fortification',
        tier: 1,
        name: 'Bastion Masonry',
        description: 'Reinforced battlements increase defensive tower firing range by +30%.',
        cost: 60,
        icon: 'shield',
        effects: { towerRangeBonus: 0.30 }
    },
    'fort_forward_outpost': {
        id: 'fort_forward_outpost',
        branch: 'Fortification',
        tier: 2,
        name: 'Forward Redoubt',
        description: 'Deploys a pre-built Guard Tower and provides +150 starting Gold and Wood in every battle.',
        cost: 120,
        icon: 'home',
        prerequisiteId: 'fort_bastion_masonry',
        effects: { freeStartingTower: true, startingGoldBonus: 150, startingWoodBonus: 150 }
    },
    'fort_imperial_tribute': {
        id: 'fort_imperial_tribute',
        branch: 'Fortification',
        tier: 3,
        name: 'Imperial Tribute Taxation',
        description: 'Conquered provinces generate +35% increased resource yields and War Glory per strategic turn.',
        cost: 200,
        icon: 'crown',
        prerequisiteId: 'fort_forward_outpost',
        effects: { provinceIncomeBonus: 0.35 }
    }
};
