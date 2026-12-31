import {
    AutoCastAbility,
    AutoCastState,
    HeroCooldowns,
    HeroProgression,
    UnitType,
} from '../ecs/Components';
import type { HeroAbilityName } from '../config/CommandAllowlists';

export type HeroCooldownKey = keyof typeof HeroCooldowns;

export interface HeroSkillDef {
    /** 1-3 for base skills, 4 for Level 6 Ultimate. */
    skillIdx: 1 | 2 | 3 | 4;
    /** Ability name routed to CAST_SPELL, or null for passive auras. */
    abilityName: HeroAbilityName | null;
    label: string;
    shortLabel: string;
    hotkey: 'Q' | 'W' | 'E' | 'R' | '';
    icon: string;
    maxRank: 1 | 3;
    baseCooldown: number;
    cooldownKey: HeroCooldownKey | null;
    isPassive: boolean;
    description: string;
    rankScalingText: string;
    autoCastFlag?: number;
}

export interface HeroAscendancyOption {
    path: 1 | 2;
    title: string;
    summary: string;
    icon: string;
}

export interface HeroKitDef {
    heroType: number;
    name: string;
    shortName: string;
    role: string;
    accentColor: string;
    skills: [HeroSkillDef, HeroSkillDef, HeroSkillDef, HeroSkillDef];
    ascendancies: [HeroAscendancyOption, HeroAscendancyOption];
}

export interface HeroSkillRuntimeState {
    def: HeroSkillDef;
    rank: number;
    maxRank: number;
    cooldownRemaining: number;
    cooldownMax: number;
    cooldownPct: number;
    isLearned: boolean;
    isReady: boolean;
    canUpgrade: boolean;
    upgradeRequirement: string | null;
    autoCastActive: boolean;
}

export const PLAYABLE_HERO_TYPES: readonly number[] = [15, 21, 28, 34, 36, 37, 40, 53, 54];

export const HERO_SKILL_CATALOG: Record<number, HeroKitDef> = {
    15: {
        heroType: 15,
        name: 'King (Lord Halric)',
        shortName: 'King',
        role: 'Frontline Commander',
        accentColor: '#f59e0b',
        skills: [
            {
                skillIdx: 1,
                abilityName: 'BattleCry',
                label: 'Battle Cry',
                shortLabel: 'Cry',
                hotkey: 'Q',
                icon: 'megaphone',
                maxRank: 3,
                baseCooldown: 15,
                cooldownKey: 'battleCry',
                isPassive: false,
                description: 'Rallies nearby allies in 220px, granting a combat damage & morale surge.',
                rankScalingText: 'Duration: 8s / 10s / 12s',
            },
            {
                skillIdx: 2,
                abilityName: 'Reinforce',
                label: 'Reinforce',
                shortLabel: 'Reinforce',
                hotkey: 'W',
                icon: 'users',
                maxRank: 3,
                baseCooldown: 45,
                cooldownKey: 'reinforce',
                isPassive: false,
                description: 'Summons royal infantry and archers directly at your stronghold.',
                rankScalingText: 'Troops: 2 / 4 / 6',
            },
            {
                skillIdx: 3,
                abilityName: 'Meteor',
                label: 'Meteor',
                shortLabel: 'Meteor',
                hotkey: 'E',
                icon: 'flame',
                maxRank: 3,
                baseCooldown: 30,
                cooldownKey: 'meteor',
                isPassive: false,
                description: 'Calls down a blazing meteor crater damaging enemies in 180px.',
                rankScalingText: 'Damage: 100 / 200 / 300',
            },
            {
                skillIdx: 4,
                abilityName: 'MeteorSwarm',
                label: 'Meteor Swarm',
                shortLabel: 'Swarm',
                hotkey: 'R',
                icon: 'flame',
                maxRank: 1,
                baseCooldown: 50,
                cooldownKey: 'meteorSwarm',
                isPassive: false,
                description: 'Ultimate: Drops 4 cascading meteors dealing 500 AoE damage and 3s stun.',
                rankScalingText: '500 AoE Dmg · 3s Stun',
            },
        ],
        ascendancies: [
            { path: 1, title: 'Blood Reaver', summary: '+300 HP, +4 Armor, Vampiric Aura', icon: 'skull' },
            { path: 2, title: 'Dread Overlord', summary: '+30 Dmg, +20 Speed, Command Surge', icon: 'crown' },
        ],
    },
    21: {
        heroType: 21,
        name: 'Paladin (Aldric)',
        shortName: 'Paladin',
        role: 'Holy Vanguard',
        accentColor: '#eab308',
        skills: [
            {
                skillIdx: 1,
                abilityName: 'Heal',
                label: 'Holy Light',
                shortLabel: 'Light',
                hotkey: 'Q',
                icon: 'heart',
                maxRank: 3,
                baseCooldown: 10,
                cooldownKey: 'heal',
                isPassive: false,
                description: 'Restores health to allies within 180px and grants 5s regeneration.',
                rankScalingText: 'Heal: 150 / 300 / 450 HP',
                autoCastFlag: AutoCastAbility.HolyLight,
            },
            {
                skillIdx: 2,
                abilityName: 'Smite',
                label: 'Holy Smite',
                shortLabel: 'Smite',
                hotkey: 'W',
                icon: 'zap',
                maxRank: 3,
                baseCooldown: 16,
                cooldownKey: 'smite',
                isPassive: false,
                description: 'Calls down a radiant pillar on the nearest foe within 200px.',
                rankScalingText: 'Damage: 140 / 280 / 420',
                autoCastFlag: AutoCastAbility.Smite,
            },
            {
                skillIdx: 3,
                abilityName: null,
                label: 'Devotion Aura',
                shortLabel: 'Devotion',
                hotkey: '',
                icon: 'shield',
                maxRank: 3,
                baseCooldown: 0,
                cooldownKey: null,
                isPassive: true,
                description: 'Passive: Bolsters armor of nearby friendly troops in battle.',
                rankScalingText: 'Armor Aura: +2 / +4 / +6',
            },
            {
                skillIdx: 4,
                abilityName: 'Resurrection',
                label: 'Resurrection',
                shortLabel: 'Revive',
                hotkey: 'R',
                icon: 'cross',
                maxRank: 1,
                baseCooldown: 55,
                cooldownKey: 'resurrection',
                isPassive: false,
                description: 'Ultimate: Raises 6 fallen fighters and archers around the Paladin.',
                rankScalingText: 'Summons 6 Fallen Allies',
            },
        ],
        ascendancies: [
            { path: 1, title: 'Crusader', summary: '+300 HP, +4 Armor, Holy Radiance', icon: 'crown' },
            { path: 2, title: 'Inquisitor', summary: '+30 Dmg, +20 Speed, Empowered Smite', icon: 'zap' },
        ],
    },
    28: {
        heroType: 28,
        name: 'Aethermage (Vessaran)',
        shortName: 'Aethermage',
        role: 'Arcane Nuker',
        accentColor: '#38bdf8',
        skills: [
            {
                skillIdx: 1,
                abilityName: 'Fireball',
                label: 'Fireball',
                shortLabel: 'Fireball',
                hotkey: 'Q',
                icon: 'flame',
                maxRank: 3,
                baseCooldown: 8,
                cooldownKey: 'fireball',
                isPassive: false,
                description: 'Launches an incandescent orb at the nearest enemy within 240px.',
                rankScalingText: 'Damage: 100 / 200 / 300',
                autoCastFlag: AutoCastAbility.Fireball,
            },
            {
                skillIdx: 2,
                abilityName: 'Blizzard',
                label: 'Blizzard',
                shortLabel: 'Blizzard',
                hotkey: 'W',
                icon: 'snowflake',
                maxRank: 3,
                baseCooldown: 25,
                cooldownKey: 'blizzard',
                isPassive: false,
                description: 'Calls icy hail across 250px, damaging and slowing foes for 5s.',
                rankScalingText: 'Damage: 40 / 80 / 120 + Slow',
                autoCastFlag: AutoCastAbility.Blizzard,
            },
            {
                skillIdx: 3,
                abilityName: null,
                label: 'Brilliance Aura',
                shortLabel: 'Brilliance',
                hotkey: '',
                icon: 'sparkles',
                maxRank: 3,
                baseCooldown: 0,
                cooldownKey: null,
                isPassive: true,
                description: 'Passive: Accelerates spell cycling for nearby allied casters.',
                rankScalingText: 'CDR Aura: +10% / +20% / +30%',
            },
            {
                skillIdx: 4,
                abilityName: 'MassTeleport',
                label: 'Mass Teleport',
                shortLabel: 'Teleport',
                hotkey: 'R',
                icon: 'compass',
                maxRank: 1,
                baseCooldown: 45,
                cooldownKey: 'massTeleport',
                isPassive: false,
                description: 'Ultimate: Instantly recalls the hero and nearby allies back to base.',
                rankScalingText: 'Recalls Army (200px)',
            },
        ],
        ascendancies: [
            { path: 1, title: 'Grand Magus', summary: '+300 HP, +4 Armor, Spell Mastery', icon: 'sparkles' },
            { path: 2, title: 'Frost Sage', summary: '+30 Dmg, +20 Speed, Deep Freeze', icon: 'snowflake' },
        ],
    },
    34: {
        heroType: 34,
        name: 'Stormseer (Korvath)',
        shortName: 'Stormseer',
        role: 'Elemental Shaman',
        accentColor: '#06b6d4',
        skills: [
            {
                skillIdx: 1,
                abilityName: 'ChainLightning',
                label: 'Chain Lightning',
                shortLabel: 'Chain',
                hotkey: 'Q',
                icon: 'zap',
                maxRank: 3,
                baseCooldown: 10,
                cooldownKey: 'chainLightning',
                isPassive: false,
                description: 'Unleashes arcing lightning jumping across clustered foes.',
                rankScalingText: 'Dmg: 70/140/210 · 3-5 Targets',
                autoCastFlag: AutoCastAbility.ChainLightning,
            },
            {
                skillIdx: 2,
                abilityName: 'FeralSpirit',
                label: 'Feral Spirit',
                shortLabel: 'Wolves',
                hotkey: 'W',
                icon: 'dog',
                maxRank: 3,
                baseCooldown: 35,
                cooldownKey: 'feralSpirit',
                isPassive: false,
                description: 'Summons twin ethereal Totem Wolves to flank and pursue enemies.',
                rankScalingText: 'Summons 2 Totem Wolves',
                autoCastFlag: AutoCastAbility.FeralSpirit,
            },
            {
                skillIdx: 3,
                abilityName: null,
                label: 'Command Aura',
                shortLabel: 'Command',
                hotkey: '',
                icon: 'swords',
                maxRank: 3,
                baseCooldown: 0,
                cooldownKey: null,
                isPassive: true,
                description: 'Passive: Empowers nearby friendly warriors with bonus attack power.',
                rankScalingText: 'Attack Aura: +10% / +20% / +30%',
            },
            {
                skillIdx: 4,
                abilityName: 'Earthquake',
                label: 'Earthquake',
                shortLabel: 'Quake',
                hotkey: 'R',
                icon: 'mountain',
                maxRank: 1,
                baseCooldown: 50,
                cooldownKey: 'earthquake',
                isPassive: false,
                description: 'Ultimate: Shatters terrain in 350px, dealing 800 siege damage and 8s slow.',
                rankScalingText: '800 Bldg / 250 Unit · 8s Slow',
            },
        ],
        ascendancies: [
            { path: 1, title: 'Stormcaller', summary: '+300 HP, +4 Armor, Tempest Arc', icon: 'zap' },
            { path: 2, title: 'Earthwarden', summary: '+30 Dmg, +20 Speed, Stone Ward', icon: 'shield' },
        ],
    },
    36: {
        heroType: 36,
        name: 'Ashblade (Kragor)',
        shortName: 'Grave Knight',
        role: 'Death Knight',
        accentColor: '#a855f7',
        skills: [
            {
                skillIdx: 1,
                abilityName: 'DeathCoil',
                label: 'Death Coil',
                shortLabel: 'Coil',
                hotkey: 'Q',
                icon: 'skull',
                maxRank: 3,
                baseCooldown: 7,
                cooldownKey: 'deathCoil',
                isPassive: false,
                description: 'Fires dark energy damaging living foes or healing allied undead.',
                rankScalingText: '130-390 Dmg / 175-525 Heal',
                autoCastFlag: AutoCastAbility.DeathCoil,
            },
            {
                skillIdx: 2,
                abilityName: 'DeathPact',
                label: 'Death Pact',
                shortLabel: 'Pact',
                hotkey: 'W',
                icon: 'bone',
                maxRank: 3,
                baseCooldown: 18,
                cooldownKey: 'deathPact',
                isPassive: false,
                description: 'Channels necrotic vitality to restore the Grave Knight’s health.',
                rankScalingText: 'Self Heal: 200 / 400 / 600 HP',
                autoCastFlag: AutoCastAbility.DeathPact,
            },
            {
                skillIdx: 3,
                abilityName: null,
                label: 'Unholy Aura',
                shortLabel: 'Unholy',
                hotkey: '',
                icon: 'activity',
                maxRank: 3,
                baseCooldown: 0,
                cooldownKey: null,
                isPassive: true,
                description: 'Passive: Accelerates movement and regeneration of nearby undead.',
                rankScalingText: 'Speed & Regen Aura',
            },
            {
                skillIdx: 4,
                abilityName: 'AnimateDead',
                label: 'Animate Dead',
                shortLabel: 'Animate',
                hotkey: 'R',
                icon: 'ghost',
                maxRank: 1,
                baseCooldown: 45,
                cooldownKey: 'animateDead',
                isPassive: false,
                description: 'Ultimate: Raises 6 frenzied skeletal warriors for 35 seconds.',
                rankScalingText: 'Raises 6 Skeletons (35s)',
            },
        ],
        ascendancies: [
            { path: 1, title: 'Blood Reaver', summary: '+300 HP, +4 Armor, Vampiric Aura', icon: 'skull' },
            { path: 2, title: 'Dread Overlord', summary: '+30 Dmg, +20 Speed, Elite Legion', icon: 'ghost' },
        ],
    },
    37: {
        heroType: 37,
        name: 'Rimecaller (Morvane)',
        shortName: 'Rimecaller',
        role: 'Frost Lich',
        accentColor: '#60a5fa',
        skills: [
            {
                skillIdx: 1,
                abilityName: 'FrostNova',
                label: 'Frost Nova',
                shortLabel: 'Nova',
                hotkey: 'Q',
                icon: 'snowflake',
                maxRank: 3,
                baseCooldown: 10,
                cooldownKey: 'frostNova',
                isPassive: false,
                description: 'Blasts foes in 200px with glacial shards, slowing them for 4s.',
                rankScalingText: 'Damage: 80 / 160 / 240 + Slow',
                autoCastFlag: AutoCastAbility.FrostNova,
            },
            {
                skillIdx: 2,
                abilityName: 'FrostArmor',
                label: 'Frost Armor',
                shortLabel: 'Armor',
                hotkey: 'W',
                icon: 'shield',
                maxRank: 3,
                baseCooldown: 12,
                cooldownKey: 'frostArmor',
                isPassive: false,
                description: 'Encases the hero in rime ice for 12s, reducing damage and chilling melee.',
                rankScalingText: '12s Frost Ward',
                autoCastFlag: AutoCastAbility.FrostArmor,
            },
            {
                skillIdx: 3,
                abilityName: 'DarkRitual',
                label: 'Dark Ritual',
                shortLabel: 'Ritual',
                hotkey: 'E',
                icon: 'zap',
                maxRank: 3,
                baseCooldown: 18,
                cooldownKey: 'darkRitual',
                isPassive: false,
                description: 'Resets active cooldowns on Frost Nova, Frost Armor, and Death & Decay.',
                rankScalingText: 'Instant Cooldown Reset',
            },
            {
                skillIdx: 4,
                abilityName: 'DeathAndDecay',
                label: 'Death & Decay',
                shortLabel: 'Decay',
                hotkey: 'R',
                icon: 'flame',
                maxRank: 1,
                baseCooldown: 45,
                cooldownKey: 'deathAndDecay',
                isPassive: false,
                description: 'Ultimate: Withers all foes in 300px for 40% of their max HP.',
                rankScalingText: '40% Max HP AoE Drain',
            },
        ],
        ascendancies: [
            { path: 1, title: 'Frost King', summary: '+300 HP, +4 Armor, Permafrost', icon: 'snowflake' },
            { path: 2, title: 'Soul Harvester', summary: '+30 Dmg, +20 Speed, Soul Drain', icon: 'skull' },
        ],
    },
    40: {
        heroType: 40,
        name: 'Forest Avatar (Sylvaris)',
        shortName: 'Forest Avatar',
        role: 'Sylvan Guardian',
        accentColor: '#22c55e',
        skills: [
            {
                skillIdx: 1,
                abilityName: 'EntanglingRoots',
                label: 'Entangling Roots',
                shortLabel: 'Roots',
                hotkey: 'Q',
                icon: 'link',
                maxRank: 3,
                baseCooldown: 12,
                cooldownKey: 'entanglingRoots',
                isPassive: false,
                description: 'Immobilizes enemies in 220px with crushing briars.',
                rankScalingText: '90-270 Dmg · 6s / 8s / 10s Root',
                autoCastFlag: AutoCastAbility.Roots,
            },
            {
                skillIdx: 2,
                abilityName: 'Overgrowth',
                label: 'Overgrowth',
                shortLabel: 'Grove',
                hotkey: 'W',
                icon: 'sprout',
                maxRank: 3,
                baseCooldown: 18,
                cooldownKey: 'overgrowth',
                isPassive: false,
                description: 'Sprouts fresh timber groves around the Forest Avatar.',
                rankScalingText: 'Grows 3 / 4 / 5 Timber Trees',
                autoCastFlag: AutoCastAbility.Overgrowth,
            },
            {
                skillIdx: 3,
                abilityName: null,
                label: 'Thorns Aura',
                shortLabel: 'Thorns',
                hotkey: '',
                icon: 'shield',
                maxRank: 3,
                baseCooldown: 0,
                cooldownKey: null,
                isPassive: true,
                description: 'Passive: Reflects melee damage back onto enemy attackers.',
                rankScalingText: 'Reflect: 15% / 25% / 35%',
            },
            {
                skillIdx: 4,
                abilityName: 'Starfall',
                label: 'Starfall',
                shortLabel: 'Starfall',
                hotkey: 'R',
                icon: 'star',
                maxRank: 1,
                baseCooldown: 50,
                cooldownKey: 'starfall',
                isPassive: false,
                description: 'Ultimate: Rains 12 star shards dealing 320 AoE damage and healing allies 200 HP.',
                rankScalingText: '320 Dmg / 200 Ally Heal',
            },
        ],
        ascendancies: [
            { path: 1, title: 'Solar Warden', summary: '+300 HP, +4 Armor, Sunfire Heal', icon: 'sun' },
            { path: 2, title: 'Void Stalker', summary: '+30 Dmg, +20 Speed, Chaos Splash', icon: 'moon' },
        ],
    },
    53: {
        heroType: 53,
        name: 'Ironpaw Caskwarden',
        shortName: 'Caskwarden',
        role: 'Tavern Bruiser',
        accentColor: '#f97316',
        skills: [
            {
                skillIdx: 1,
                abilityName: 'BreathOfFire',
                label: 'Breath of Fire',
                shortLabel: 'Breath',
                hotkey: 'Q',
                icon: 'flame',
                maxRank: 3,
                baseCooldown: 10,
                cooldownKey: 'breathOfFire',
                isPassive: false,
                description: 'Scorches foes within 200px and ignites them for 4s burn.',
                rankScalingText: 'Damage: 120 / 240 / 360 + Burn',
                autoCastFlag: AutoCastAbility.BreathOfFire,
            },
            {
                skillIdx: 2,
                abilityName: 'DrunkenHaze',
                label: 'Drunken Haze',
                shortLabel: 'Haze',
                hotkey: 'W',
                icon: 'beer',
                maxRank: 3,
                baseCooldown: 12,
                cooldownKey: 'drunkenHaze',
                isPassive: false,
                description: 'Douses enemies in 180px, slowing them heavily for 6s.',
                rankScalingText: '6s Area Slow',
                autoCastFlag: AutoCastAbility.DrunkenHaze,
            },
            {
                skillIdx: 3,
                abilityName: null,
                label: 'Drunken Brawler',
                shortLabel: 'Brawler',
                hotkey: '',
                icon: 'shield',
                maxRank: 3,
                baseCooldown: 0,
                cooldownKey: null,
                isPassive: true,
                description: 'Passive: Grants dodge evasion and heavy critical strikes.',
                rankScalingText: 'Crit & Evasion Mastery',
            },
            {
                skillIdx: 4,
                abilityName: 'StormEarthFire',
                label: 'Storm, Earth & Fire',
                shortLabel: 'Elements',
                hotkey: 'R',
                icon: 'zap',
                maxRank: 1,
                baseCooldown: 50,
                cooldownKey: 'stormEarthFire',
                isPassive: false,
                description: 'Ultimate: Summons 3 frenzied elemental spirits with 450 HP each.',
                rankScalingText: '3 Elemental Spirits (25s)',
            },
        ],
        ascendancies: [
            { path: 1, title: 'Drunken Master', summary: '+300 HP, +4 Armor, Brawler Form', icon: 'shield' },
            { path: 2, title: 'Elemental Sage', summary: '+30 Dmg, +20 Speed, Elemental Fury', icon: 'flame' },
        ],
    },
    54: {
        heroType: 54,
        name: 'Shadow Ranger (Vespera)',
        shortName: 'Shadow Ranger',
        role: 'Dark Marksman',
        accentColor: '#c084fc',
        skills: [
            {
                skillIdx: 1,
                abilityName: 'BlackArrow',
                label: 'Black Arrow',
                shortLabel: 'Arrow',
                hotkey: 'Q',
                icon: 'crosshair',
                maxRank: 3,
                baseCooldown: 8,
                cooldownKey: 'blackArrow',
                isPassive: false,
                description: 'Fires a cursed arrow that raises a skeleton if it slays its target.',
                rankScalingText: 'Damage: 130 / 260 / 390',
                autoCastFlag: AutoCastAbility.BlackArrow,
            },
            {
                skillIdx: 2,
                abilityName: 'Silence',
                label: 'Silence',
                shortLabel: 'Silence',
                hotkey: 'W',
                icon: 'volume-x',
                maxRank: 3,
                baseCooldown: 14,
                cooldownKey: 'silence',
                isPassive: false,
                description: 'Disrupts and stuns enemy casters within 200px for 3s.',
                rankScalingText: '3s Area Disruption',
                autoCastFlag: AutoCastAbility.Silence,
            },
            {
                skillIdx: 3,
                abilityName: 'LifeDrain',
                label: 'Life Drain',
                shortLabel: 'Drain',
                hotkey: 'E',
                icon: 'heart',
                maxRank: 3,
                baseCooldown: 12,
                cooldownKey: 'lifeDrain',
                isPassive: false,
                description: 'Siphons enemy life force from 220px to restore the Shadow Ranger.',
                rankScalingText: 'Drain: 70 / 140 / 210 HP',
            },
            {
                skillIdx: 4,
                abilityName: 'Charm',
                label: 'Charm',
                shortLabel: 'Charm',
                hotkey: 'R',
                icon: 'heart-handshake',
                maxRank: 1,
                baseCooldown: 55,
                cooldownKey: 'charm',
                isPassive: false,
                description: 'Ultimate: Permanently converts a non-hero enemy unit to your banner.',
                rankScalingText: 'Converts Target Unit',
            },
        ],
        ascendancies: [
            { path: 1, title: 'Shadow Queen', summary: '+300 HP, +4 Armor, Dark Dominion', icon: 'crown' },
            { path: 2, title: 'Banshee Empress', summary: '+30 Dmg, +20 Speed, Wail of Terror', icon: 'ghost' },
        ],
    },
};

export function getHeroSkillCatalog(heroType: number): HeroKitDef | null {
    return HERO_SKILL_CATALOG[heroType] ?? null;
}

/**
 * Pure skill upgrade eligibility check matching HeroManager.canLearnSkill.
 */
export function evaluateSkillUpgradeEligibility(
    level: number,
    skillPoints: number,
    skillIdx: 1 | 2 | 3 | 4,
    currentRank: number,
): { canUpgrade: boolean; requirement: string | null } {
    if (skillIdx === 4) {
        if (currentRank >= 1) return { canUpgrade: false, requirement: null };
        if (level < 6) return { canUpgrade: false, requirement: 'Lv 6' };
        if (skillPoints <= 0) return { canUpgrade: false, requirement: 'Need SP' };
        return { canUpgrade: true, requirement: null };
    }

    if (currentRank >= 3) return { canUpgrade: false, requirement: null };
    const reqLevel = currentRank === 0 ? 1 : (currentRank === 1 ? 3 : 5);
    if (level < reqLevel) return { canUpgrade: false, requirement: `Lv ${reqLevel}` };
    if (skillPoints <= 0) return { canUpgrade: false, requirement: 'Need SP' };
    return { canUpgrade: true, requirement: null };
}

/**
 * Computes cooldown tick speed multiplier for a hero combining base rate,
 * Branch 3 Tier 1 Arcane Wellspring / Leyline Channeling talent, and roguelike boons.
 */
export function computeHeroCooldownTickRate(
    heroId: number,
    heroicMasteryStacks: number = 0,
): number {
    let mult = 1.5;

    // Branch 3 Tier 1 talent bit is bit 8 ((3 - 1) * 4 + 0)
    const hasArcaneWellspring = (HeroProgression.talentBitmask[heroId] & (1 << 8)) !== 0;
    if (hasArcaneWellspring) {
        // Aethermage gets 25% CDR (1.33x tick rate); other heroes get 20% CDR (1.25x tick rate)
        mult *= UnitType[heroId] === 28 ? 1.333 : 1.25;
    }

    if (heroicMasteryStacks > 0) {
        mult *= 1 + 0.35 * heroicMasteryStacks;
    }

    return mult;
}

/**
 * Ticks down all active ability & ultimate cooldowns for any of the 9 playable heroes.
 */
export function tickHeroCooldowns(heroId: number, dt: number, cooldownRate: number): void {
    const kit = HERO_SKILL_CATALOG[UnitType[heroId]];
    if (!kit) return;
    const delta = dt * cooldownRate;
    for (let s = 0; s < kit.skills.length; s++) {
        const key = kit.skills[s].cooldownKey;
        if (!key) continue;
        const arr = HeroCooldowns[key];
        if (arr[heroId] > 0) {
            arr[heroId] = Math.max(0, arr[heroId] - delta);
        }
    }
}

/**
 * Builds the live 4-skill state array for the Hero Command Bar HUD & Hero Sheet.
 */
export function getHeroSkillStates(heroId: number): HeroSkillRuntimeState[] {
    const kit = HERO_SKILL_CATALOG[UnitType[heroId]];
    if (!kit) return [];

    const level = Math.max(1, HeroProgression.level[heroId] || 1);
    const skillPoints = HeroProgression.skillPoints[heroId] || 0;
    const ranks = [
        HeroProgression.skill1Rank[heroId] || 0,
        HeroProgression.skill2Rank[heroId] || 0,
        HeroProgression.skill3Rank[heroId] || 0,
        HeroProgression.ultimateRank[heroId] || 0,
    ];

    return kit.skills.map((def, idx) => {
        const rank = ranks[idx];
        const cdRem = def.cooldownKey ? Math.max(0, HeroCooldowns[def.cooldownKey][heroId] || 0) : 0;
        const cdMax = def.baseCooldown;
        const cdPct = cdMax > 0 ? Math.max(0, Math.min(1, cdRem / cdMax)) : 0;
        const isLearned = def.skillIdx === 4 ? rank >= 1 : (def.skillIdx === 1 ? Math.max(1, rank) >= 1 : rank >= 1 || !def.isPassive);
        const { canUpgrade, requirement } = evaluateSkillUpgradeEligibility(level, skillPoints, def.skillIdx, rank);
        const autoCastActive = def.autoCastFlag
            ? (AutoCastState.flags[heroId] & def.autoCastFlag) !== 0
            : false;

        return {
            def,
            rank: def.skillIdx === 1 ? Math.max(1, rank) : rank,
            maxRank: def.maxRank,
            cooldownRemaining: cdRem,
            cooldownMax: cdMax,
            cooldownPct: cdPct,
            isLearned,
            isReady: !def.isPassive && isLearned && cdRem <= 0.05,
            canUpgrade,
            upgradeRequirement: requirement,
            autoCastActive,
        };
    });
}
