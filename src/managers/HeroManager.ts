import { materialize } from '../economy/Materialize';
import { simulationRandom } from '../core/DeterministicRandom';
import type { Game } from '../Game';
import { 
    HeroProgression, HeroInventory, GroundItems, Masks, ComponentMask, Transform, 
    Combat, Faction, UnitType, Render, MAX_ENTITIES, ActiveEntities 
} from '../ecs/Components';
import type { GroundItem, InventorySlot } from '../ecs/Components';
import { ITEM_DATABASE, checkAndPerformItemSynthesis } from '../items/ItemDatabase';
import { recordHeroItemDiscovery } from '../codex/CodexProgressStore';

export interface FallenHeroData {
    id: string;
    heroType: number;
    heroName: string;
    faction: number; // 0: Player, 1: AI
    level: number;
    xp: number;
    maxXp: number;
    skillPoints: number;
    skill1Rank: number;
    skill2Rank: number;
    skill3Rank: number;
    ultimateRank: number;
    ascendancyPath: number;
    bonusDamage: number;
    bonusArmor: number;
    bonusHp: number;
    bonusSpeed: number;
    inventory: (InventorySlot | null)[];
    deathTime: number;
    isReviving: boolean;
    reviveProgress: number; // 0 to 1
    reviveDuration: number; // in seconds
    altarId: number;
    /** Resources actually charged for the running revive, refunded on cancel. */
    paidGold?: number;
    paidWood?: number;
}

export interface TalentNodeDef {
    id: string;
    name: string;
    description: string;
    icon: string;
    minLevel: number;
    requiredPoints: number;
}

export const CLASS_TALENT_TREES: Record<string, { branch1: TalentNodeDef[]; branch2: TalentNodeDef[]; branch3: TalentNodeDef[] }> = {
    default: {
        branch1: [
            { id: 'b1_1', name: 'Battle Surge', description: '+15% Attack Speed and +10 Base Damage.', icon: 'swords', minLevel: 1, requiredPoints: 0 },
            { id: 'b1_2', name: 'Devastating Strikes', description: '+25% Critical Strike Chance for 2.2x damage.', icon: 'flame', minLevel: 4, requiredPoints: 1 },
            { id: 'b1_3', name: 'Cleaving Momentum', description: 'Attacks deal 40% splash damage to nearby enemies in 90px.', icon: 'axe', minLevel: 7, requiredPoints: 2 },
            { id: 'b1_4', name: 'Apex Slayer Form', description: '+50 Bonus Damage and 25% Life Leech on all physical attacks.', icon: 'crown', minLevel: 10, requiredPoints: 3 }
        ],
        branch2: [
            { id: 'b2_1', name: 'Bulwark Presence', description: '+300 Max HP and +4 Base Armor.', icon: 'shield', minLevel: 1, requiredPoints: 0 },
            { id: 'b2_2', name: 'Aegis Protector Aura', description: 'Grants +4 Armor to all friendly units within 180px.', icon: 'shield-half', minLevel: 4, requiredPoints: 1 },
            { id: 'b2_3', name: 'Cleansing Barrier', description: 'Generates a protective shield absorbing 350 damage every 15s in combat.', icon: 'sparkles', minLevel: 7, requiredPoints: 2 },
            { id: 'b2_4', name: 'Immortal Titan', description: '+700 Max HP, +10 HP/s regeneration, and 30% crowd control reduction.', icon: 'heart', minLevel: 10, requiredPoints: 3 }
        ],
        branch3: [
            { id: 'b3_1', name: 'Arcane Wellspring', description: '-20% Cooldown on all active hero abilities.', icon: 'clock', minLevel: 1, requiredPoints: 0 },
            { id: 'b3_2', name: 'Spell Echo Resonance', description: '20% chance for cast spells to trigger twice without mana cost.', icon: 'zap', minLevel: 4, requiredPoints: 1 },
            { id: 'b3_3', name: 'Celestial Surge', description: 'Spells deal +35% more damage and healing spells heal +35% more.', icon: 'sun', minLevel: 7, requiredPoints: 2 },
            { id: 'b3_4', name: 'Demigod Transcendence', description: 'Emits a continuous 30 DPS radiant aura damaging surrounding enemies.', icon: 'moon', minLevel: 10, requiredPoints: 3 }
        ]
    },
    king: {
        branch1: [
            { id: 'king_b1_1', name: 'Royal Bladework', description: '+15% Attack Speed and +12 Base Damage.', icon: 'swords', minLevel: 1, requiredPoints: 0 },
            { id: 'king_b1_2', name: 'Decapitating Strike', description: '+25% Critical Strike Chance for 2.2x damage.', icon: 'flame', minLevel: 4, requiredPoints: 1 },
            { id: 'king_b1_3', name: 'Imperial Cleave', description: 'Melee attacks cleave 40% damage to enemies in a 90px radius.', icon: 'axe', minLevel: 7, requiredPoints: 2 },
            { id: 'king_b1_4', name: 'Sovereign Executioner', description: '+50 Bonus Damage and 25% Life Leech on all physical attacks.', icon: 'crown', minLevel: 10, requiredPoints: 3 }
        ],
        branch2: [
            { id: 'king_b2_1', name: 'Plate of Valemont', description: '+300 Max HP and +4 Base Armor.', icon: 'shield', minLevel: 1, requiredPoints: 0 },
            { id: 'king_b2_2', name: 'King\'s Vanguard Aura', description: 'All nearby friendly units gain +4 Armor and 10% move speed.', icon: 'shield-half', minLevel: 4, requiredPoints: 1 },
            { id: 'king_b2_3', name: 'Royal Bulwark', description: 'Generates a protective shield absorbing 350 damage every 15s in combat.', icon: 'sparkles', minLevel: 7, requiredPoints: 2 },
            { id: 'king_b2_4', name: 'Immortal Monarch', description: '+700 Max HP, +10 HP/s regen, and 30% crowd control reduction.', icon: 'heart', minLevel: 10, requiredPoints: 3 }
        ],
        branch3: [
            { id: 'king_b3_1', name: 'Inspiring Presence', description: '-20% Cooldown on Battle Cry and Reinforce.', icon: 'clock', minLevel: 1, requiredPoints: 0 },
            { id: 'king_b3_2', name: 'Echo of the Crown', description: 'Battle Cry duration +50% and grants nearby units +20% attack speed.', icon: 'zap', minLevel: 4, requiredPoints: 1 },
            { id: 'king_b3_3', name: 'Meteor Tempest', description: 'Meteor calls down 3 additional secondary impacts across 220px.', icon: 'sun', minLevel: 7, requiredPoints: 2 },
            { id: 'king_b3_4', name: 'Wrath of the High King', description: 'Emits a continuous 30 DPS radiant aura and periodically calls down holy smites.', icon: 'moon', minLevel: 10, requiredPoints: 3 }
        ]
    },
    paladin: {
        branch1: [
            { id: 'pal_b1_1', name: 'Crusader\'s Zeal', description: '+15% Attack Speed, Holy attacks deal +15 bonus magic damage.', icon: 'swords', minLevel: 1, requiredPoints: 0 },
            { id: 'pal_b1_2', name: 'Righteous Conviction', description: 'Smite deals +50% critical damage and silences targets for 2s.', icon: 'flame', minLevel: 4, requiredPoints: 1 },
            { id: 'pal_b1_3', name: 'Holy Pyre Cleave', description: 'Melee strikes unleash holy sparks hitting 3 secondary targets for 40 damage.', icon: 'axe', minLevel: 7, requiredPoints: 2 },
            { id: 'pal_b1_4', name: 'Avenging Wrath', description: '+45 Damage, Smite cooldown reduced by 40%, and melee hits heal for 25% damage.', icon: 'crown', minLevel: 10, requiredPoints: 3 }
        ],
        branch2: [
            { id: 'pal_b2_1', name: 'Devotion Bastion', description: '+350 Max HP and +5 Base Armor.', icon: 'shield', minLevel: 1, requiredPoints: 0 },
            { id: 'pal_b2_2', name: 'Sanctified Aura', description: 'Devotion Aura radius doubled and heals all nearby allies for 8 HP/s.', icon: 'shield-half', minLevel: 4, requiredPoints: 1 },
            { id: 'pal_b2_3', name: 'Aegis of the Radiant Order', description: 'Upon dropping below 30% HP, gain a 500 HP divine barrier for 6s.', icon: 'sparkles', minLevel: 7, requiredPoints: 2 },
            { id: 'pal_b2_4', name: 'Living Bastion of Light', description: '+800 Max HP, +12 HP/s regen, and 40% crowd control reduction.', icon: 'heart', minLevel: 10, requiredPoints: 3 }
        ],
        branch3: [
            { id: 'pal_b3_1', name: 'Blessed Wellspring', description: '-20% cooldown on Holy Light and Resurrection.', icon: 'clock', minLevel: 1, requiredPoints: 0 },
            { id: 'pal_b3_2', name: 'Beacon of Hope', description: 'Holy Light heals the target and chains to 2 injured nearby allies.', icon: 'zap', minLevel: 4, requiredPoints: 1 },
            { id: 'pal_b3_3', name: 'Divine Grace', description: 'Healing spells grant recipient +6 Armor and 25% speed for 6s.', icon: 'sun', minLevel: 7, requiredPoints: 2 },
            { id: 'pal_b3_4', name: 'Resurrection Mastery', description: 'Resurrection cooldown halved and revives fallen allies with 100% full health.', icon: 'moon', minLevel: 10, requiredPoints: 3 }
        ]
    },
    archmage: {
        branch1: [
            { id: 'mage_b1_1', name: 'Spark of Combustion', description: '+15 Base Damage, basic attacks deal 20 burn damage over 3s.', icon: 'swords', minLevel: 1, requiredPoints: 0 },
            { id: 'mage_b1_2', name: 'Conflagration', description: 'Fireball explosion radius +50% and deals +35% damage.', icon: 'flame', minLevel: 4, requiredPoints: 1 },
            { id: 'mage_b1_3', name: 'Molten Leyline', description: 'Attacks launch an explosive fireball proc dealing 60 AoE splash damage.', icon: 'axe', minLevel: 7, requiredPoints: 2 },
            { id: 'mage_b1_4', name: 'Phoenix Overlord', description: '+50 Damage, Fire spells pierce magic immunity, and burns explode on death.', icon: 'crown', minLevel: 10, requiredPoints: 3 }
        ],
        branch2: [
            { id: 'mage_b2_1', name: 'Frost Armor Attunement', description: '+250 Max HP, +4 Armor, attackers are slowed by 30%.', icon: 'shield', minLevel: 1, requiredPoints: 0 },
            { id: 'mage_b2_2', name: 'Glacial Shroud', description: 'Blizzard slows enemies by 60% and freezes targets caught for 2s in place.', icon: 'shield-half', minLevel: 4, requiredPoints: 1 },
            { id: 'mage_b2_3', name: 'Arcane Barrier', description: 'Generates a 350 damage mana shield when entering combat.', icon: 'sparkles', minLevel: 7, requiredPoints: 2 },
            { id: 'mage_b2_4', name: 'Cryo-Stasis Core', description: '+600 Max HP, immune to freezing/slowing, and emits a chilling aura.', icon: 'heart', minLevel: 10, requiredPoints: 3 }
        ],
        branch3: [
            { id: 'mage_b3_1', name: 'Leyline Channeling', description: '-25% Cooldown on all active abilities.', icon: 'clock', minLevel: 1, requiredPoints: 0 },
            { id: 'mage_b3_2', name: 'Arcane Echo', description: '25% chance for Blizzard or Fireball to cast twice instantly.', icon: 'zap', minLevel: 4, requiredPoints: 1 },
            { id: 'mage_b3_3', name: 'Dimensional Shift', description: 'Mass Teleport grants all teleported troops +30% damage and a 4s shield.', icon: 'sun', minLevel: 7, requiredPoints: 2 },
            { id: 'mage_b3_4', name: 'Arcane Singularity', description: 'Emits a continuous 35 DPS arcane pulsar pulling and damaging nearby foes.', icon: 'moon', minLevel: 10, requiredPoints: 3 }
        ]
    },
    lich: {
        branch1: [
            { id: 'lich_b1_1', name: 'Chilling Touch', description: '+15 Damage, attacks apply 4s Frostbite slowing attack speed by 25%.', icon: 'swords', minLevel: 1, requiredPoints: 0 },
            { id: 'lich_b1_2', name: 'Shattering Nova', description: 'Frost Nova damage +45% and radius increased to 260px.', icon: 'flame', minLevel: 4, requiredPoints: 1 },
            { id: 'lich_b1_3', name: 'Hailstorm Spikes', description: 'Frost Nova launches ice shards hitting 4 secondary targets for 50 damage.', icon: 'axe', minLevel: 7, requiredPoints: 2 },
            { id: 'lich_b1_4', name: 'Absolute Zero', description: '+45 Damage, Frost Nova freezes enemies for 2s, and grants 25% spell lifesteal.', icon: 'crown', minLevel: 10, requiredPoints: 3 }
        ],
        branch2: [
            { id: 'lich_b2_1', name: 'Ossuary Carapace', description: '+300 Max HP and +5 Base Armor.', icon: 'shield', minLevel: 1, requiredPoints: 0 },
            { id: 'lich_b2_2', name: 'Frost Armor Bastion', description: 'Frost Armor grants +8 Armor and reflects 30% of melee damage.', icon: 'shield-half', minLevel: 4, requiredPoints: 1 },
            { id: 'lich_b2_3', name: 'Phylactery Ward', description: 'When taking fatal damage, survive with 1 HP and gain a 400 HP bone shield for 4s.', icon: 'sparkles', minLevel: 7, requiredPoints: 2 },
            { id: 'lich_b2_4', name: 'Immortal Necrolord', description: '+750 Max HP, +10 HP/s regen, and immune to roots and stuns.', icon: 'heart', minLevel: 10, requiredPoints: 3 }
        ],
        branch3: [
            { id: 'lich_b3_1', name: 'Dark Reservoir', description: '-20% Cooldown on all active abilities.', icon: 'clock', minLevel: 1, requiredPoints: 0 },
            { id: 'lich_b3_2', name: 'Soul Harvest', description: 'Every slain enemy grants +15 Max HP and +1 Damage permanently (up to 30 stacks).', icon: 'zap', minLevel: 4, requiredPoints: 1 },
            { id: 'lich_b3_3', name: 'Crypt Lord\'s Calling', description: 'Dark Ritual summons 2 Skeletal Warriors from the sacrificed soul.', icon: 'sun', minLevel: 7, requiredPoints: 2 },
            { id: 'lich_b3_4', name: 'Maelstrom of Decay', description: 'Death & Decay pulses 50% faster and expands to 360px radius.', icon: 'moon', minLevel: 10, requiredPoints: 3 }
        ]
    },
    farseer: {
        branch1: [
            { id: 'far_b1_1', name: 'Windfury Surge', description: '+20% Attack Speed, attacks have a 20% chance to strike twice.', icon: 'swords', minLevel: 1, requiredPoints: 0 },
            { id: 'far_b1_2', name: 'Forked Lightning', description: 'Chain Lightning bounces to 3 additional targets with no damage falloff.', icon: 'flame', minLevel: 4, requiredPoints: 1 },
            { id: 'far_b1_3', name: 'Thunderous Shockwave', description: 'Attacks discharge an electric arc for 50 damage to all nearby enemies.', icon: 'axe', minLevel: 7, requiredPoints: 2 },
            { id: 'far_b1_4', name: 'Wrath of the Elements', description: '+45 Damage, Chain Lightning deals double damage to main target, 25% lifesteal.', icon: 'crown', minLevel: 10, requiredPoints: 3 }
        ],
        branch2: [
            { id: 'far_b2_1', name: 'Stonebark Skin', description: '+300 Max HP and +4 Base Armor.', icon: 'shield', minLevel: 1, requiredPoints: 0 },
            { id: 'far_b2_2', name: 'Earth Totem Bastion', description: 'Nearby friendly units gain +4 Armor and 20% physical damage reduction.', icon: 'shield-half', minLevel: 4, requiredPoints: 1 },
            { id: 'far_b2_3', name: 'Earthen Shield', description: 'Absorbs 350 damage every 15s in combat.', icon: 'sparkles', minLevel: 7, requiredPoints: 2 },
            { id: 'far_b2_4', name: 'Living Mountain', description: '+700 Max HP, +10 HP/s regen, and 30% CC reduction.', icon: 'heart', minLevel: 10, requiredPoints: 3 }
        ],
        branch3: [
            { id: 'far_b3_1', name: 'Ancestral Haste', description: '-20% Cooldown on all active abilities.', icon: 'clock', minLevel: 1, requiredPoints: 0 },
            { id: 'far_b3_2', name: 'Pack Alpha', description: 'Totem Wolves gain +50% HP, critical strike, and permanent stealth until attacking.', icon: 'zap', minLevel: 4, requiredPoints: 1 },
            { id: 'far_b3_3', name: 'Earthquake Cataclysm', description: 'Earthquake slows enemy buildings and units by 75% and collapses walls.', icon: 'sun', minLevel: 7, requiredPoints: 2 },
            { id: 'far_b3_4', name: 'Elemental Ascendant', description: 'Emits a continuous 30 DPS lightning aura and periodically stuns foes.', icon: 'moon', minLevel: 10, requiredPoints: 3 }
        ]
    },
    deathknight: {
        branch1: [
            { id: 'dk_b1_1', name: 'Gravefrost\'s Edge', description: '+15% Attack Speed and +14 Base Damage.', icon: 'swords', minLevel: 1, requiredPoints: 0 },
            { id: 'dk_b1_2', name: 'Death Strike', description: 'Death Coil deals +40% critical damage or heals undead for +50% more.', icon: 'flame', minLevel: 4, requiredPoints: 1 },
            { id: 'dk_b1_3', name: 'Unholy Cleave', description: 'Melee strikes cleave 40% damage to all nearby enemies in 90px.', icon: 'axe', minLevel: 7, requiredPoints: 2 },
            { id: 'dk_b1_4', name: 'Dominion Lord Form', description: '+50 Damage and 25% Vampiric Lifesteal on all physical attacks.', icon: 'crown', minLevel: 10, requiredPoints: 3 }
        ],
        branch2: [
            { id: 'dk_b2_1', name: 'Saronite Plating', description: '+350 Max HP and +5 Base Armor.', icon: 'shield', minLevel: 1, requiredPoints: 0 },
            { id: 'dk_b2_2', name: 'Unholy Aura Mastery', description: 'Unholy Aura speed boost increased to +25% and regeneration doubled.', icon: 'shield-half', minLevel: 4, requiredPoints: 1 },
            { id: 'dk_b2_3', name: 'Anti-Magic Shell', description: 'Gains an arcane ward absorbing 400 spell damage.', icon: 'sparkles', minLevel: 7, requiredPoints: 2 },
            { id: 'dk_b2_4', name: 'Dread Citadel Juggernaut', description: '+800 Max HP, +12 HP/s regen, and 35% CC reduction.', icon: 'heart', minLevel: 10, requiredPoints: 3 }
        ],
        branch3: [
            { id: 'dk_b3_1', name: 'Necrotic Mastery', description: '-20% Cooldown on all active abilities.', icon: 'clock', minLevel: 1, requiredPoints: 0 },
            { id: 'dk_b3_2', name: 'Corpse Feast', description: 'Death Coil cooldown reduced by 35% and resets on kill.', icon: 'zap', minLevel: 4, requiredPoints: 1 },
            { id: 'dk_b3_3', name: 'Legion of the Damned', description: 'Animate Dead raises 8 corpses with increased movement and attack speed.', icon: 'sun', minLevel: 7, requiredPoints: 2 },
            { id: 'dk_b3_4', name: 'Soul Reaper', description: 'Emits a continuous 30 DPS unholy aura damaging all surrounding mortal foes.', icon: 'moon', minLevel: 10, requiredPoints: 3 }
        ]
    }
};

/** Seconds a hero brought back with the paid instant revival takes to re-form at the altar. */
const INSTANT_REVIVE_MATERIALIZE_SECONDS = 5;

export class HeroManager {
    public game: Game;
    private nextGroundItemId: number = 1;
    public fallenHeroes: Map<number, FallenHeroData[]> = new Map();

    // XP thresholds for Level 1 through 10
    public static readonly XP_TABLE = [0, 200, 500, 900, 1400, 2000, 2800, 3800, 5000, 6500];

    constructor(game: Game) {
        this.game = game;
        this.fallenHeroes.set(0, []);
        this.fallenHeroes.set(1, []);
    }

    public isHero(entityId: number): boolean {
        if (entityId < 0 || entityId >= MAX_ENTITIES || Masks[entityId] === 0) return false;
        const uType = UnitType[entityId];
        return uType === 15 || uType === 21 || uType === 28 || uType === 34 || uType === 36 || uType === 37 || uType === 40 || uType === 53 || uType === 54;
    }

    public getTalentTreeForHero(heroType: number): { branch1: TalentNodeDef[]; branch2: TalentNodeDef[]; branch3: TalentNodeDef[] } {
        if (heroType === 15) return CLASS_TALENT_TREES.king || CLASS_TALENT_TREES.default;
        if (heroType === 21) return CLASS_TALENT_TREES.paladin || CLASS_TALENT_TREES.default;
        if (heroType === 28) return CLASS_TALENT_TREES.archmage || CLASS_TALENT_TREES.default;
        if (heroType === 34) return CLASS_TALENT_TREES.farseer || CLASS_TALENT_TREES.default;
        if (heroType === 36) return CLASS_TALENT_TREES.deathknight || CLASS_TALENT_TREES.default;
        if (heroType === 37) return CLASS_TALENT_TREES.lich || CLASS_TALENT_TREES.default;
        return CLASS_TALENT_TREES.default;
    }

    public getHeroesByFaction(faction: number): number[] {
        const heroes: number[] = [];
        const count = ActiveEntities.count;
        const dense = ActiveEntities.dense;
        for (let k = 0; k < count; k++) {
            const i = dense[k];
            if ((Masks[i] & ComponentMask.Transform) !== 0 && Faction[i] === faction && this.isHero(i) && Combat.hp[i] > 0) {
                heroes.push(i);
            }
        }
        return heroes;
    }

    public getFallenHeroes(faction: number): FallenHeroData[] {
        return this.fallenHeroes.get(faction) || [];
    }

    public getHeroName(type: number): string {
        switch (type) {
            case 15: return 'King (Lord Halric)';
            case 21: return 'Paladin (Aldric)';
            case 28: return 'Aethermage (Vessaran)';
            case 34: return 'Stormseer (Korvath)';
            case 36: return 'Ashblade (Kragor)';
            case 37: return 'Rimecaller (Morvane)';
            case 40: return 'Forest Avatar (Sylvaris)';
            case 53: return 'Ironpaw Caskwarden';
            case 54: return 'Shadow Ranger (Vespera)';
            default: return 'Hero';
        }
    }

    public initHero(entityId: number) {
        HeroProgression.level[entityId] = 1;
        HeroProgression.xp[entityId] = 0;
        HeroProgression.maxXp[entityId] = HeroManager.XP_TABLE[1];
        HeroProgression.skillPoints[entityId] = 1;
        HeroProgression.skill1Rank[entityId] = 1;
        HeroProgression.skill2Rank[entityId] = 0;
        HeroProgression.skill3Rank[entityId] = 0;
        HeroProgression.ultimateRank[entityId] = 0;
        HeroProgression.ascendancyPath[entityId] = 0;
        HeroProgression.bonusDamage[entityId] = 0;
        HeroProgression.bonusArmor[entityId] = 0;
        HeroProgression.bonusHp[entityId] = 0;
        HeroProgression.bonusSpeed[entityId] = 0;

        HeroProgression.branch1Points[entityId] = 0;
        HeroProgression.branch2Points[entityId] = 0;
        HeroProgression.branch3Points[entityId] = 0;
        HeroProgression.talentBitmask[entityId] = 0;
        HeroProgression.weaponGem[entityId] = 0;
        HeroProgression.armorGem[entityId] = 0;
        HeroProgression.accessoryGem[entityId] = 0;
        HeroProgression.activeSetBonus[entityId] = 0;
        HeroProgression.isMythicAscended[entityId] = 0;
        HeroProgression.ascensionEmpowerment[entityId] = 0;

        // Initialize 6 empty inventory slots
        const slots: (InventorySlot | null)[] = [null, null, null, null, null, null];
        HeroInventory.set(entityId, slots);
    }

    public getReviveCost(heroOrLevel: FallenHeroData | number, isInstant: boolean = false): { gold: number; wood: number } {
        const level = typeof heroOrLevel === 'number' ? heroOrLevel : heroOrLevel.level;
        const mult = isInstant ? 1.75 : 1.0;
        return {
            gold: Math.round(Math.min(1000, (100 + level * 50) * mult)),
            wood: Math.round(Math.min(500, (level * 25) * mult))
        };
    }

    public getReviveDuration(heroOrLevel: FallenHeroData | number): number {
        const level = typeof heroOrLevel === 'number' ? heroOrLevel : heroOrLevel.level;
        return 10 + level * 4;
    }

    /** Gold/wood pool of a faction: 0 is the player, every other faction shares the AI pool. */
    private canAfford(faction: number, gold: number, wood: number): boolean {
        return faction === 0
            ? this.game.resources >= gold && this.game.wood >= wood
            : this.game.aiResources >= gold && this.game.aiWood >= wood;
    }

    private addResources(faction: number, gold: number, wood: number): void {
        if (faction === 0) { this.game.resources += gold; this.game.wood += wood; }
        else { this.game.aiResources += gold; this.game.aiWood += wood; }
    }

    /**
     * Starts (or, with isInstant, completes) a revive and charges its cost to the
     * hero's own faction. Returns false when the hero is unknown, already being
     * revived, or the faction cannot pay.
     */
    public startRevive(heroOrId: FallenHeroData | string, altarId: number, isInstant: boolean = false): boolean {
        const targetId = typeof heroOrId === 'string' ? heroOrId : heroOrId.id;
        for (const [_fac, list] of this.fallenHeroes.entries()) {
            const fallen = list.find(h => h.id === targetId);
            if (fallen) {
                if (fallen.isReviving) return false;
                const cost = this.getReviveCost(fallen, isInstant);
                if (!this.canAfford(fallen.faction, cost.gold, cost.wood)) return false;
                this.addResources(fallen.faction, -cost.gold, -cost.wood);
                fallen.paidGold = cost.gold;
                fallen.paidWood = cost.wood;
                fallen.isReviving = true;
                fallen.altarId = altarId;
                fallen.reviveDuration = isInstant ? 0.5 : this.getReviveDuration(fallen.level);
                if (isInstant) {
                    fallen.reviveProgress = 1.0;
                    // Paid instant revival skips the altar wait, but the hero still takes a few seconds to re-form.
                    materialize(this.respawnHero(fallen, altarId), INSTANT_REVIVE_MATERIALIZE_SECONDS);
                }
                return true;
            }
        }
        return false;
    }

    public cancelRevive(heroOrId: FallenHeroData | string): boolean {
        const targetId = typeof heroOrId === 'string' ? heroOrId : heroOrId.id;
        for (const [_fac, list] of this.fallenHeroes.entries()) {
            const fallen = list.find(h => h.id === targetId);
            if (fallen) {
                if (!fallen.isReviving) return false;
                this.addResources(fallen.faction, fallen.paidGold ?? 0, fallen.paidWood ?? 0);
                fallen.paidGold = 0;
                fallen.paidWood = 0;
                fallen.isReviving = false;
                fallen.reviveProgress = 0;
                return true;
            }
        }
        return false;
    }

    public onHeroDied(heroId: number) {
        if (!this.isHero(heroId)) return;

        // Check for Aegis of the Immortal (Passive Reincarnation)
        const inv = this.getInventory(heroId);
        const aegisSlotIdx = inv.findIndex(s => s && s.itemId === 'aegis_immortal');
        if (aegisSlotIdx !== -1) {
            inv[aegisSlotIdx] = null; // Consume Aegis
            this.recalculateHeroStats(heroId);
            Combat.hp[heroId] = Combat.maxHp[heroId];
            const hx = Transform.x[heroId];
            const hy = Transform.y[heroId];
            this.game.renderManager.spawnDamageText(hx, hy - 30, 'REINCARNATION!', false, 0xfbbf24);
            this.game.effectManager.addBeam(hx, hy - 250, hx, hy, 0xfbbf24, 0xffffff, 1.2, 30);
            this.game.effectManager.addShockwave(hx, hy, 160, 0xfbbf24, 0.8, 6, 0.4);
            this.game.effectManager.addMagicRune(hx, hy, 70, 0xfbbf24, 'star', 3.0);
            this.game.audio.playSpatial('heal', hx, hy, 0, 0);
            return;
        }

        const faction = Faction[heroId];
        const uType = UnitType[heroId];
        const heroName = this.getHeroName(uType);

        // Find nearest friendly Altar
        let altarId = -1;
        let minDistSq = Infinity;
        const hx = Transform.x[heroId];
        const hy = Transform.y[heroId];

        const count = ActiveEntities.count;
        const dense = ActiveEntities.dense;

        for (let k = 0; k < count; k++) {
            const i = dense[k];
            if (Masks[i] !== 0 && UnitType[i] === 52 && Faction[i] === faction && Combat.hp[i] > 0) {
                const dx = Transform.x[i] - hx;
                const dy = Transform.y[i] - hy;
                const d2 = dx * dx + dy * dy;
                if (d2 < minDistSq) {
                    minDistSq = d2;
                    altarId = i;
                }
            }
        }

        const level = HeroProgression.level[heroId];
        const reviveDuration = this.getReviveDuration(level);

        const fallenData: FallenHeroData = {
            id: `hero_${this.game.nextSimId()}_${heroId}`,
            heroType: uType,
            heroName,
            faction,
            level,
            xp: HeroProgression.xp[heroId],
            maxXp: HeroProgression.maxXp[heroId],
            skillPoints: HeroProgression.skillPoints[heroId],
            skill1Rank: HeroProgression.skill1Rank[heroId],
            skill2Rank: HeroProgression.skill2Rank[heroId],
            skill3Rank: HeroProgression.skill3Rank[heroId],
            ultimateRank: HeroProgression.ultimateRank[heroId],
            ascendancyPath: HeroProgression.ascendancyPath[heroId],
            bonusDamage: HeroProgression.bonusDamage[heroId],
            bonusArmor: HeroProgression.bonusArmor[heroId],
            bonusHp: HeroProgression.bonusHp[heroId],
            bonusSpeed: HeroProgression.bonusSpeed[heroId],
            inventory: [...inv],
            deathTime: this.game.gameTime, // simulation seconds (deterministic)
            isReviving: altarId !== -1,
            reviveProgress: 0,
            reviveDuration,
            altarId
        };

        const list = this.fallenHeroes.get(faction) || [];
        list.push(fallenData);
        this.fallenHeroes.set(faction, list);

        this.game.renderManager.spawnDamageText(hx, hy - 30, `${heroName.toUpperCase()} HAS FALLEN!`, false, 0xef4444);
        this.game.audio.playSpatial('alert', hx, hy, 0, 0);

        if (altarId !== -1) {
            this.game.renderManager.spawnDamageText(Transform.x[altarId], Transform.y[altarId] - 25, `Reviving ${heroName}...`, false, 0x38bdf8);
        }
    }

    public respawnHero(data: FallenHeroData, altarId: number): number {
        let sx = this.game.camera.x;
        let sy = this.game.camera.y;

        if (altarId !== -1 && (Masks[altarId] & ComponentMask.Transform) !== 0) {
            sx = Transform.x[altarId] + 30;
            sy = Transform.y[altarId] + 30;
        }

        let newHeroId = -1;
        if (data.heroType === 21) newHeroId = this.game.combatManager.spawnPaladin(data.faction, sx, sy);
        else if (data.heroType === 15) newHeroId = this.game.combatManager.spawnKing(data.faction, sx, sy);
        else if (data.heroType === 34) newHeroId = this.game.combatManager.spawnStormseer(data.faction, sx, sy);
        else if (data.heroType === 36) newHeroId = this.game.combatManager.spawnGraveKnight(data.faction, sx, sy);
        else if (data.heroType === 40) newHeroId = this.game.combatManager.spawnForestAvatar(data.faction, sx, sy);
        else if (data.heroType === 53) newHeroId = this.game.combatManager.spawnCaskwarden(data.faction, sx, sy);
        else if (data.heroType === 54) newHeroId = this.game.combatManager.spawnDarkRanger(data.faction, sx, sy);
        else newHeroId = this.game.combatManager.spawnPaladin(data.faction, sx, sy);

        if (newHeroId === -1) return -1;

        HeroProgression.level[newHeroId] = data.level;
        HeroProgression.xp[newHeroId] = data.xp;
        HeroProgression.maxXp[newHeroId] = data.maxXp;
        HeroProgression.skillPoints[newHeroId] = data.skillPoints;
        HeroProgression.skill1Rank[newHeroId] = data.skill1Rank;
        HeroProgression.skill2Rank[newHeroId] = data.skill2Rank;
        HeroProgression.skill3Rank[newHeroId] = data.skill3Rank;
        HeroProgression.ultimateRank[newHeroId] = data.ultimateRank;
        HeroProgression.ascendancyPath[newHeroId] = data.ascendancyPath;

        HeroInventory.set(newHeroId, data.inventory);
        this.recalculateHeroStats(newHeroId);

        const list = this.fallenHeroes.get(data.faction) || [];
        this.fallenHeroes.set(data.faction, list.filter(h => h.id !== data.id));

        this.game.effectManager.addBeam(sx, sy - 300, sx, sy, 0x38bdf8, 0xffffff, 1.2, 35);
        this.game.effectManager.addShockwave(sx, sy, 180, 0x38bdf8, 0.8, 6, 0.4);
        this.game.effectManager.addMagicRune(sx, sy, 80, 0x38bdf8, 'star', 3.0);
        this.game.renderManager.spawnDamageText(sx, sy - 30, `${data.heroName} Resurrected!`, false, 0x38bdf8);
        this.game.audio.playSpatial('heal', sx, sy, 0, 0);
        this.game.voice.speakDirect(`${data.heroName} returns to the field!`, data.faction, 'HERO', sx, sy, newHeroId);

        return newHeroId;
    }

    public distributeKillXp(victimId: number, killerFaction: number) {
        const vx = Transform.x[victimId];
        const vy = Transform.y[victimId];
        const uType = UnitType[victimId];

        let xpReward = 35;
        if (uType === 0 || uType === 1 || uType === 2) xpReward = 25;
        else if (uType === 8 || uType === 12 || uType === 13) xpReward = 50;
        else if (uType === 24 || uType === 25 || uType === 26 || uType === 27) xpReward = 90;
        else if (this.isHero(victimId)) xpReward = 250;

        const nearbyHeroes: number[] = [];
        const count = ActiveEntities.count;
        const dense = ActiveEntities.dense;

        for (let k = 0; k < count; k++) {
            const i = dense[k];
            if ((Masks[i] & ComponentMask.Transform) !== 0 && Faction[i] === killerFaction && this.isHero(i) && Combat.hp[i] > 0) {
                const dx = Transform.x[i] - vx;
                const dy = Transform.y[i] - vy;
                if (dx * dx + dy * dy <= 700 * 700) {
                    nearbyHeroes.push(i);
                }
            }
        }

        if (nearbyHeroes.length > 0) {
            const splitXp = Math.round(xpReward / nearbyHeroes.length);
            for (const hId of nearbyHeroes) {
                this.gainXp(hId, splitXp);
            }
        }
    }

    public addXp(heroId: number, amount: number) {
        this.gainXp(heroId, amount);
    }

    public gainXp(heroId: number, amount: number) {
        if (!this.isHero(heroId)) return;
        if (HeroProgression.level[heroId] >= 10) return;

        HeroProgression.xp[heroId] += amount;
        const hx = Transform.x[heroId];
        const hy = Transform.y[heroId];
        this.game.renderManager.spawnDamageText(hx, hy - 15, `+${amount} XP`, false, 0xa855f7);

        while (HeroProgression.level[heroId] < 10 && HeroProgression.xp[heroId] >= HeroManager.XP_TABLE[HeroProgression.level[heroId]]) {
            this.levelUp(heroId);
        }
    }

    public levelUp(heroId: number) {
        HeroProgression.level[heroId]++;
        HeroProgression.skillPoints[heroId]++;
        const newLevel = HeroProgression.level[heroId];
        HeroProgression.maxXp[heroId] = newLevel < 10 ? HeroManager.XP_TABLE[newLevel] : HeroManager.XP_TABLE[9];

        const hpBonus = 120;
        const dmgBonus = 6;
        const armorBonus = 1;
        HeroProgression.bonusHp[heroId] += hpBonus;
        HeroProgression.bonusDamage[heroId] += dmgBonus;
        HeroProgression.bonusArmor[heroId] += armorBonus;
        Combat.maxHp[heroId] += hpBonus;
        Combat.hp[heroId] = Math.min(Combat.maxHp[heroId], Combat.hp[heroId] + hpBonus * 1.5);
        Combat.damage[heroId] += dmgBonus;

        const hx = Transform.x[heroId];
        const hy = Transform.y[heroId];

        this.game.effectManager.addBeam(hx, hy - 250, hx, hy, 0xfbbf24, 0xffffff, 0.9, 28);
        this.game.effectManager.addShockwave(hx, hy, 160, 0xfbbf24, 0.7, 6, 0.3);
        this.game.effectManager.addMagicRune(hx, hy, 65, 0xfbbf24, 'star', 2.0);
        this.game.renderManager.spawnDamageText(hx, hy - 25, `LEVEL UP! (Lv ${newLevel})`, false, 0xffd700);

        for (let p = 0; p < 30; p++) {
            this.game.combatManager.spawnParticle(hx, hy, 0xfbbf24, 4, 1.2, (simulationRandom() - 0.5) * 160, -50 - simulationRandom() * 80);
        }

        this.game.audio.playSpatial('alert', hx, hy, 0, 0);
        this.game.voice.speakDirect(`Level ${newLevel}! My strength surges!`, Faction[heroId], 'HERO', hx, hy, heroId);
    }

    public getAscendancyTitle(heroId: number): string {
        const asc = HeroProgression.ascendancyPath[heroId];
        if (asc === 0) return '';
        const uType = UnitType[heroId];
        if (uType === 21) return asc === 1 ? 'Crusader' : 'Inquisitor';
        if (uType === 15) return asc === 1 ? 'Blood Reaver' : 'Dread Overlord';
        if (uType === 34) return asc === 1 ? 'Stormcaller' : 'Earthwarden';
        if (uType === 40) return asc === 1 ? 'Solar Warden' : 'Void Stalker';
        if (uType === 36) return asc === 1 ? 'Sword Saint' : 'Shadow Assassin';
        if (uType === 28) return asc === 1 ? 'Grand Magus' : 'Frost Sage';
        if (uType === 37) return asc === 1 ? 'Frost King' : 'Soul Harvester';
        if (uType === 54) return asc === 1 ? 'Shadow Queen' : 'Banshee Empress';
        if (uType === 53) return asc === 1 ? 'Drunken Master' : 'Elemental Sage';
        return asc === 1 ? 'Paragon' : 'Vanguard';
    }

    public chooseAscendancy(heroId: number, path: 1 | 2): boolean {
        if (!this.isHero(heroId) || HeroProgression.level[heroId] < 6) return false;
        if (HeroProgression.ascendancyPath[heroId] !== 0) return false;

        HeroProgression.ascendancyPath[heroId] = path;
        this.recalculateHeroStats(heroId);
        Combat.maxHp[heroId] += (path === 1 ? 300 : 150);
        Combat.hp[heroId] = Math.min(Combat.maxHp[heroId], Combat.hp[heroId] + (path === 1 ? 300 : 150));
        Combat.damage[heroId] += (path === 2 ? 30 : 15);

        const hx = Transform.x[heroId];
        const hy = Transform.y[heroId];
        const title = this.getAscendancyTitle(heroId);

        this.game.effectManager.addBeam(hx, hy - 350, hx, hy, path === 1 ? 0xfbbf24 : 0xa855f7, 0xffffff, 1.5, 40);
        this.game.effectManager.addShockwave(hx, hy, 200, path === 1 ? 0xfbbf24 : 0xa855f7, 1.0, 8, 0.4);
        this.game.effectManager.addMagicRune(hx, hy, 80, path === 1 ? 0xfbbf24 : 0xa855f7, 'star', 3.5);
        this.game.renderManager.spawnDamageText(hx, hy - 35, `✨ ASCENDED: [${title.toUpperCase()}]!`, false, path === 1 ? 0xfbbf24 : 0xa855f7);

        for (let p = 0; p < 45; p++) {
            this.game.combatManager.spawnParticle(hx, hy, path === 1 ? 0xfbbf24 : 0xa855f7, 4.5, 1.4, (simulationRandom() - 0.5) * 200, -70 - simulationRandom() * 100);
        }

        this.game.audio.playHeroSpellSound('HolyLight', hx, hy, this.game.camera.x, this.game.camera.y);
        this.game.voice.speakDirect(`My destiny is fulfilled! I am the ${title}!`, Faction[heroId], 'HERO', hx, hy, heroId);
        return true;
    }

    public respecAscendancy(heroId: number): boolean {
        if (!this.isHero(heroId) || HeroProgression.ascendancyPath[heroId] === 0) return false;
        const fac = Faction[heroId];
        if (!this.game.spendFor(fac, { gold: 250 })) {
            if (fac === this.game.localPlayerIndex) this.game.renderManager.spawnDamageText(Transform.x[heroId], Transform.y[heroId] - 20, 'Need 250 Gold to Respec', false, 0xef4444);
            return false;
        }

        HeroProgression.ascendancyPath[heroId] = 0;
        this.recalculateHeroStats(heroId);
        const hx = Transform.x[heroId];
        const hy = Transform.y[heroId];
        this.game.renderManager.spawnDamageText(hx, hy - 25, 'Ascendancy Reset (250g)', false, 0x38bdf8);
        this.game.audio.playSpatial('heal', hx, hy, 0, 0);
        return true;
    }

    // --- 3-BRANCH RPG TALENT PROGRESSION ---

    public allocateTalentPoint(heroId: number, branch: 1 | 2 | 3, nodeIdx: number): boolean {
        if (!this.isHero(heroId) || HeroProgression.skillPoints[heroId] <= 0) return false;
        const lvl = HeroProgression.level[heroId];

        const minLvls = [1, 4, 7, 10];
        if (lvl < minLvls[nodeIdx]) {
            this.game.renderManager.spawnDamageText(Transform.x[heroId], Transform.y[heroId] - 20, `Requires Hero Level ${minLvls[nodeIdx]}`, false, 0xef4444);
            return false;
        }

        const bitOffset = (branch - 1) * 4 + nodeIdx;
        if ((HeroProgression.talentBitmask[heroId] & (1 << bitOffset)) !== 0) {
            return false;
        }

        HeroProgression.skillPoints[heroId]--;
        HeroProgression.talentBitmask[heroId] |= (1 << bitOffset);

        if (branch === 1) HeroProgression.branch1Points[heroId]++;
        else if (branch === 2) HeroProgression.branch2Points[heroId]++;
        else if (branch === 3) HeroProgression.branch3Points[heroId]++;

        this.recalculateHeroStats(heroId);

        const hx = Transform.x[heroId];
        const hy = Transform.y[heroId];
        const branchNames = ['Martial DPS', 'Bastion Defense', 'Ascendant Transcendence'];
        this.game.renderManager.spawnDamageText(hx, hy - 25, `Learned [${branchNames[branch - 1]} T${nodeIdx + 1}]!`, false, 0x4ade80);
        this.game.audio.playSpatial('heal', hx, hy, 0, 0);
        return true;
    }

    // --- 3-SOCKET RELIC GEM FORGE & SET BONUSES ---

    public socketGem(heroId: number, socket: 'weapon' | 'armor' | 'accessory', gemType: number): boolean {
        if (!this.isHero(heroId)) return false;

        if (socket === 'weapon') HeroProgression.weaponGem[heroId] = gemType;
        else if (socket === 'armor') HeroProgression.armorGem[heroId] = gemType;
        else if (socket === 'accessory') HeroProgression.accessoryGem[heroId] = gemType;

        this.evaluateGemSetBonuses(heroId);
        this.recalculateHeroStats(heroId);

        const hx = Transform.x[heroId];
        const hy = Transform.y[heroId];
        const gemNames = ['Empty', 'Ruby of Annihilation', 'Sapphire of Glacier', 'Topaz of Lightning', 'Emerald of Vitality', 'Amethyst of the Void'];
        this.game.renderManager.spawnDamageText(hx, hy - 25, `💎 Socketed: ${gemNames[gemType]}`, false, 0x38bdf8);
        this.game.audio.playSpatial('deposit', hx, hy, 0, 0);
        return true;
    }

    public evaluateGemSetBonuses(heroId: number) {
        const w = HeroProgression.weaponGem[heroId];
        const a = HeroProgression.armorGem[heroId];
        const acc = HeroProgression.accessoryGem[heroId];

        const counts: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
        if (w > 0) counts[w]++;
        if (a > 0) counts[a]++;
        if (acc > 0) counts[acc]++;

        let setBonus = 0;
        if (counts[1] === 3) setBonus = 2;
        else if (counts[1] === 2) setBonus = 1;
        else if (counts[2] === 3) setBonus = 4;
        else if (counts[2] === 2) setBonus = 3;
        else if (counts[3] === 3) setBonus = 6;
        else if (counts[3] === 2) setBonus = 5;
        else if (counts[4] === 3) setBonus = 8;
        else if (counts[4] === 2) setBonus = 7;
        else if (counts[5] === 3) setBonus = 10;
        else if (counts[5] === 2) setBonus = 9;
        else if (counts[1] >= 1 && counts[3] >= 1) setBonus = 11;

        HeroProgression.activeSetBonus[heroId] = setBonus;
    }

    // --- CELESTIAL ASCENSION SHRINES & DEMIGOD TRIALS ---

    public spawnAscensionShrine(x: number, y: number): number {
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Render | ComponentMask.Combat | ComponentMask.UnitType
        );
        if (id === -1) return -1;

        Transform.x[id] = x;
        Transform.y[id] = y;
        Render.radius[id] = 28;
        Render.color[id] = 0x38bdf8;
        UnitType[id] = 162;

        Combat.hp[id] = 5000;
        Combat.maxHp[id] = 5000;
        Combat.armorType[id] = 10;

        return id;
    }

    public completeAscensionTrial(heroId: number) {
        if (!this.isHero(heroId)) return;
        HeroProgression.isMythicAscended[heroId] = 1;
        HeroProgression.ascensionEmpowerment[heroId] = 1;

        Combat.maxHp[heroId] = Math.round(Combat.maxHp[heroId] * 1.3);
        Combat.hp[heroId] = Combat.maxHp[heroId];
        Combat.damage[heroId] = Math.round(Combat.damage[heroId] * 1.3) + 20;

        const hx = Transform.x[heroId];
        const hy = Transform.y[heroId];
        const hName = this.getHeroName(UnitType[heroId]);

        this.game.effectManager.addBeam(hx, hy - 400, hx, hy, 0xffd700, 0xffffff, 2.0, 50);
        this.game.effectManager.addShockwave(hx, hy, 250, 0xffd700, 1.2, 10, 0.5);
        this.game.effectManager.addMagicRune(hx, hy, 100, 0xffd700, 'star', 4.0);
        this.game.renderManager.spawnDamageText(hx, hy - 40, `✨ MYTHIC ASCENSION: [DEMIGOD ${hName.toUpperCase()}]!`, false, 0xffd700);

        for (let p = 0; p < 60; p++) {
            this.game.combatManager.spawnParticle(hx, hy, 0xffd700, 5, 1.8, (simulationRandom() - 0.5) * 250, -80 - simulationRandom() * 120);
        }

        this.game.audio.playSpatial('heal', hx, hy, 0, 0);
        this.game.voice.speakDirect(`The cosmos answers my call! I ascend beyond mortal limits!`, Faction[heroId], 'HERO', hx, hy, heroId);
    }

    public canLearnSkill(heroId: number, skillIdx: 1 | 2 | 3 | 4): boolean {
        if (!this.isHero(heroId) || HeroProgression.skillPoints[heroId] <= 0) return false;
        const level = HeroProgression.level[heroId];

        if (skillIdx === 4) {
            return level >= 6 && HeroProgression.ultimateRank[heroId] === 0;
        }

        let curRank = 0;
        if (skillIdx === 1) curRank = HeroProgression.skill1Rank[heroId];
        else if (skillIdx === 2) curRank = HeroProgression.skill2Rank[heroId];
        else if (skillIdx === 3) curRank = HeroProgression.skill3Rank[heroId];

        if (curRank >= 3) return false;
        if (curRank === 0) return true;
        if (curRank === 1) return level >= 3;
        if (curRank === 2) return level >= 5;
        return false;
    }

    public learnSkill(heroId: number, skillIdx: 1 | 2 | 3 | 4): boolean {
        if (!this.canLearnSkill(heroId, skillIdx)) return false;

        HeroProgression.skillPoints[heroId]--;
        if (skillIdx === 1) HeroProgression.skill1Rank[heroId]++;
        else if (skillIdx === 2) HeroProgression.skill2Rank[heroId]++;
        else if (skillIdx === 3) HeroProgression.skill3Rank[heroId]++;
        else if (skillIdx === 4) HeroProgression.ultimateRank[heroId] = 1;

        const hx = Transform.x[heroId];
        const hy = Transform.y[heroId];
        this.game.renderManager.spawnDamageText(hx, hy - 20, 'Skill Upgraded!', false, 0x4ade80);
        this.game.audio.playSpatial('heal', hx, hy, 0, 0);
        return true;
    }

    public getInventory(heroId: number): (InventorySlot | null)[] {
        if (!HeroInventory.has(heroId)) {
            const slots: (InventorySlot | null)[] = [null, null, null, null, null, null];
            HeroInventory.set(heroId, slots);
        }
        return HeroInventory.get(heroId)!;
    }

    public addItem(heroId: number, itemId: string): boolean {
        if (!this.isHero(heroId)) return false;
        const inv = this.getInventory(heroId);

        for (let i = 0; i < 6; i++) {
            if (inv[i] === null) {
                inv[i] = { itemId, charges: 1, cooldownTimer: 0 };
                this.recalculateHeroStats(heroId);
                checkAndPerformItemSynthesis(heroId, this.game);
                const localFaction = this.game.localPlayerIndex ?? 0;
                if (Faction[heroId] === localFaction) {
                    recordHeroItemDiscovery(itemId);
                    for (let s = 0; s < inv.length; s++) {
                        const slot = inv[s];
                        if (slot) recordHeroItemDiscovery(slot.itemId);
                    }
                }
                return true;
            }
        }
        return false;
    }

    public checkAndPerformSynthesis(heroId: number): boolean {
        return checkAndPerformItemSynthesis(heroId, this.game);
    }

    public useItem(heroId: number, slotIdx: number): boolean {
        const inv = this.getInventory(heroId);
        const slot = inv[slotIdx];
        if (!slot || slot.cooldownTimer > 0) return false;

        const def = ITEM_DATABASE[slot.itemId];
        if (!def || !def.onUse) return false;

        const success = def.onUse(heroId, this.game);
        if (success) {
            if (def.type === 'Consumable') {
                inv[slotIdx] = null;
                this.recalculateHeroStats(heroId);
            }
            return true;
        }
        return false;
    }

    public dropItem(heroId: number, slotIdx: number): boolean {
        const inv = this.getInventory(heroId);
        const slot = inv[slotIdx];
        if (!slot) return false;

        const hx = Transform.x[heroId];
        const hy = Transform.y[heroId];
        this.spawnGroundItem(slot.itemId, hx + (simulationRandom() - 0.5) * 30, hy + (simulationRandom() - 0.5) * 30);
        inv[slotIdx] = null;
        this.recalculateHeroStats(heroId);
        return true;
    }

    public recalculateHeroStats(heroId: number) {
        if (!this.isHero(heroId)) return;
        const inv = this.getInventory(heroId);

        let itemDmg = 0;
        let itemArmor = 0;
        let itemHp = 0;
        let itemSpeed = 0;

        for (const slot of inv) {
            if (slot) {
                const def = ITEM_DATABASE[slot.itemId];
                if (def && def.bonusStats) {
                    itemDmg += def.bonusStats.damage || 0;
                    itemArmor += def.bonusStats.armor || 0;
                    itemHp += def.bonusStats.hp || 0;
                    itemSpeed += def.bonusStats.speed || 0;
                }
            }
        }

        const asc = HeroProgression.ascendancyPath[heroId];
        let ascDmg = 0;
        let ascArmor = 0;
        let ascHp = 0;
        let ascSpeed = 0;

        if (asc === 1) {
            ascHp += 300;
            ascArmor += 4;
            ascDmg += 15;
        } else if (asc === 2) {
            ascDmg += 30;
            ascSpeed += 20;
            ascArmor += 2;
        }

        const b1 = HeroProgression.branch1Points[heroId];
        const b2 = HeroProgression.branch2Points[heroId];
        const b3 = HeroProgression.branch3Points[heroId];

        const talentDmg = b1 * 12;
        const talentArmor = b2 * 2;
        const talentHp = b2 * 180;
        const talentSpeed = b1 * 4 + b3 * 3;

        const gems = [HeroProgression.weaponGem[heroId], HeroProgression.armorGem[heroId], HeroProgression.accessoryGem[heroId]];
        let gemDmg = 0;
        let gemArmor = 0;
        let gemHp = 0;

        for (const g of gems) {
            if (g === 1) gemDmg += 18;
            else if (g === 2) { gemHp += 150; gemArmor += 3; }
            else if (g === 3) gemDmg += 12;
            else if (g === 4) gemHp += 220;
            else if (g === 5) gemDmg += 20;
        }

        const setBonus = HeroProgression.activeSetBonus[heroId];
        if (setBonus === 1) gemDmg += 20;
        else if (setBonus === 2) gemDmg += 45;
        else if (setBonus === 3) { gemHp += 250; gemArmor += 4; }
        else if (setBonus === 4) { gemHp += 500; gemArmor += 8; }
        else if (setBonus === 7) gemHp += 400;
        else if (setBonus === 8) gemHp += 800;
        else if (setBonus === 9) gemDmg += 25;
        else if (setBonus === 10) gemDmg += 50;

        HeroProgression.bonusDamage[heroId] = (HeroProgression.level[heroId] - 1) * 6 + itemDmg + ascDmg + talentDmg + gemDmg;
        HeroProgression.bonusArmor[heroId] = (HeroProgression.level[heroId] - 1) * 1 + itemArmor + ascArmor + talentArmor + gemArmor;
        HeroProgression.bonusHp[heroId] = (HeroProgression.level[heroId] - 1) * 120 + itemHp + ascHp + talentHp + gemHp;
        HeroProgression.bonusSpeed[heroId] = itemSpeed + ascSpeed + talentSpeed;
    }

    /** Refunds a hero's talent points for 150 gold from its owner's pool. */
    public respecTalents(heroId: number): boolean {
        if (!this.isHero(heroId)) return false;
        const fac = Faction[heroId];
        const isLocal = fac === this.game.localPlayerIndex;
        if (!this.game.spendFor(fac, { gold: 150 })) {
            if (isLocal) this.game.renderManager.spawnDamageText(Transform.x[heroId], Transform.y[heroId] - 20, 'Need 150 Gold to Respec', false, 0xef4444);
            return false;
        }

        const spent = HeroProgression.branch1Points[heroId] + HeroProgression.branch2Points[heroId] + HeroProgression.branch3Points[heroId];
        HeroProgression.skillPoints[heroId] += spent;
        HeroProgression.branch1Points[heroId] = 0;
        HeroProgression.branch2Points[heroId] = 0;
        HeroProgression.branch3Points[heroId] = 0;
        HeroProgression.talentBitmask[heroId] = 0;

        this.recalculateHeroStats(heroId);

        const hx = Transform.x[heroId];
        const hy = Transform.y[heroId];
        if (isLocal) {
            this.game.renderManager.spawnDamageText(hx, hy - 25, 'Talents Reset (150g)', false, 0x38bdf8);
            this.game.audio.playSpatial('heal', hx, hy, 0, 0);
        }
        return true;
    }

    // --- Ground Items ---
    public spawnGroundItem(itemId: string, x: number, y: number): GroundItem {
        const item: GroundItem = {
            id: this.nextGroundItemId++,
            itemId,
            x,
            y,
            life: 180,
            maxLife: 180,
            bounceOffset: 0
        };
        GroundItems.push(item);
        this.game.effectManager.addShockwave(x, y, 35, 0xfbbf24, 0.4, 2, 0.2);
        return item;
    }

    public update(dt: number) {
        // 1. Update Active Hero Revivals across Factions
        for (const [_faction, list] of this.fallenHeroes.entries()) {
            for (let i = list.length - 1; i >= 0; i--) {
                const fallen = list[i];
                if (fallen.isReviving) {
                    fallen.reviveProgress += dt / fallen.reviveDuration;

                    if (fallen.altarId !== -1 && (Masks[fallen.altarId] & ComponentMask.Transform) !== 0) {
                        const ax = Transform.x[fallen.altarId];
                        const ay = Transform.y[fallen.altarId];
                        if (simulationRandom() < 0.25) {
                            this.game.combatManager.spawnParticle(ax + (simulationRandom() - 0.5) * 30, ay + (simulationRandom() - 0.5) * 30, 0xfbbf24, 3, 0.8, 0, -30);
                        }
                    }

                    if (fallen.reviveProgress >= 1.0) {
                        this.respawnHero(fallen, fallen.altarId);
                    }
                }
            }
        }

        // 2. Update Ground Items animation & lifetime
        for (let i = GroundItems.length - 1; i >= 0; i--) {
            const item = GroundItems[i];
            item.life -= dt;
            item.bounceOffset = Math.sin(performance.now() * 0.004 + item.id) * 4;
            if (item.life <= 0) {
                GroundItems.splice(i, 1);
            }
        }

        // Update item slot cooldowns and auto-pickup for nearby heroes
        for (const [heroId, slots] of HeroInventory.entries()) {
            if (Masks[heroId] === 0 || Combat.hp[heroId] <= 0) continue;

            for (const slot of slots) {
                if (slot && slot.cooldownTimer > 0) {
                    slot.cooldownTimer = Math.max(0, slot.cooldownTimer - dt);
                }
            }

            // Check ground item pickups within 45px
            const hx = Transform.x[heroId];
            const hy = Transform.y[heroId];
            for (let i = GroundItems.length - 1; i >= 0; i--) {
                const gItem = GroundItems[i];
                const dx = gItem.x - hx;
                const dy = gItem.y - hy;
                if (dx * dx + dy * dy < 45 * 45) {
                    const pickedUp = this.addItem(heroId, gItem.itemId);
                    if (pickedUp) {
                        const def = ITEM_DATABASE[gItem.itemId];
                        const itemName = def ? def.name : 'Item';
                        this.game.renderManager.spawnDamageText(hx, hy, `+${itemName}`, false, 0xfbbf24);
                        this.game.audio.playSpatial('build', hx, hy, 0, 0);
                        this.game.effectManager.addBeam(hx, hy - 40, hx, hy, 0xfbbf24, 0xffffff, 0.4, 8);
                        this.game.renderManager.spawnSpeechBubble(hx, hy, `Acquired ${itemName}`, 0xfbbf24, heroId);
                        GroundItems.splice(i, 1);
                    }
                }
            }
        }
    }
}
