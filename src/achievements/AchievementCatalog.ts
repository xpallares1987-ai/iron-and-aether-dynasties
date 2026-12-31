export type AchievementCategory = 'Combat' | 'Economy' | 'Empire' | 'Celestial';

export type AchievementTier = 'bronze' | 'silver' | 'gold' | 'mythic';

export interface AchievementMetricsSnapshot {
    kills: number;
    gold: number;
    wood: number;
    stone: number;
    favor: number;
    age: number;
    tradeRoutes: number;
    ships: number;
    skyCitadels: number;
    covertAgents: number;
    popularity: number;
    boonStacks: number;
    gameTime: number;
}

export interface AchievementDefinition {
    readonly id: string;
    readonly title: string;
    readonly description: string;
    readonly category: AchievementCategory;
    readonly tier: AchievementTier;
    readonly icon: string;
    readonly milestoneLabel: string;
    readonly check: (metrics: AchievementMetricsSnapshot) => boolean;
}

export const ACHIEVEMENT_TIER_LABELS: Readonly<Record<AchievementTier, string>> = {
    bronze: 'Bronze',
    silver: 'Silver',
    gold: 'Gold',
    mythic: 'Mythic',
};

export const ACHIEVEMENT_CATALOG: readonly AchievementDefinition[] = [
    // Combat milestones
    {
        id: 'first_blood',
        title: 'First Blood',
        description: 'Claim your first victory over an enemy unit in battle.',
        category: 'Combat',
        tier: 'bronze',
        icon: 'sword',
        milestoneLabel: '1 Kill',
        check: (m) => m.kills >= 1,
    },
    {
        id: 'battle_hardened',
        title: 'Battle Hardened',
        description: 'Vanquish 25 enemy forces across the battlefield.',
        category: 'Combat',
        tier: 'silver',
        icon: 'swords',
        milestoneLabel: '25 Kills',
        check: (m) => m.kills >= 25,
    },
    {
        id: 'centurion',
        title: 'Centurion',
        description: 'Slay 100 enemy combatants in a single campaign engagement.',
        category: 'Combat',
        tier: 'gold',
        icon: 'skull',
        milestoneLabel: '100 Kills',
        check: (m) => m.kills >= 100,
    },
    {
        id: 'warlord_of_aether',
        title: 'Warlord of Aether',
        description: 'Shatter 250 enemy forces under your banner.',
        category: 'Combat',
        tier: 'mythic',
        icon: 'crown',
        milestoneLabel: '250 Kills',
        check: (m) => m.kills >= 250,
    },

    // Economy milestones
    {
        id: 'royal_treasury',
        title: 'Royal Treasury',
        description: 'Amass 1,000 Gold in your dynasty coffers.',
        category: 'Economy',
        tier: 'gold',
        icon: 'coins',
        milestoneLabel: '1,000 Gold',
        check: (m) => m.gold >= 1000,
    },
    {
        id: 'grand_coffers',
        title: 'Grand Coffers',
        description: 'Accumulate a towering fortune of 2,500 Gold.',
        category: 'Economy',
        tier: 'mythic',
        icon: 'gem',
        milestoneLabel: '2,500 Gold',
        check: (m) => m.gold >= 2500,
    },
    {
        id: 'timber_baron',
        title: 'Timber Baron',
        description: 'Stockpile 1,000 Wood to fuel your war machine.',
        category: 'Economy',
        tier: 'silver',
        icon: 'trees',
        milestoneLabel: '1,000 Wood',
        check: (m) => m.wood >= 1000,
    },
    {
        id: 'master_mason',
        title: 'Master Mason',
        description: 'Quarried and stored 800 Stone for grand fortifications.',
        category: 'Economy',
        tier: 'silver',
        icon: 'mountain',
        milestoneLabel: '800 Stone',
        check: (m) => m.stone >= 800,
    },
    {
        id: 'merchant_prince',
        title: 'Merchant Prince',
        description: 'Sustain 3 active trade caravans simultaneously.',
        category: 'Economy',
        tier: 'gold',
        icon: 'route',
        milestoneLabel: '3 Trade Routes',
        check: (m) => m.tradeRoutes >= 3,
    },

    // Empire & Multi-Domain milestones
    {
        id: 'imperial_ascension',
        title: 'Imperial Ascension',
        description: 'Advance your dynasty to Age III or beyond.',
        category: 'Empire',
        tier: 'gold',
        icon: 'landmark',
        milestoneLabel: 'Age III',
        check: (m) => m.age >= 3,
    },
    {
        id: 'armada_commander',
        title: 'Armada Commander',
        description: 'Commission a naval fleet of 5 or more vessels.',
        category: 'Empire',
        tier: 'silver',
        icon: 'ship',
        milestoneLabel: '5 Ships',
        check: (m) => m.ships >= 5,
    },
    {
        id: 'sky_sovereign',
        title: 'Sky Sovereign',
        description: 'Launch an airborne Sky Citadel over the battlefield.',
        category: 'Empire',
        tier: 'gold',
        icon: 'wind',
        milestoneLabel: '1 Sky Citadel',
        check: (m) => m.skyCitadels >= 1,
    },
    {
        id: 'shadow_broker',
        title: 'Shadow Broker',
        description: 'Deploy 3 covert infiltrators or saboteurs at once.',
        category: 'Empire',
        tier: 'silver',
        icon: 'eye-off',
        milestoneLabel: '3 Covert Ops',
        check: (m) => m.covertAgents >= 3,
    },
    {
        id: 'beloved_sovereign',
        title: 'Beloved Sovereign',
        description: 'Inspire your stronghold to 90 Popularity or higher.',
        category: 'Empire',
        tier: 'gold',
        icon: 'castle',
        milestoneLabel: '90 Popularity',
        check: (m) => m.popularity >= 90,
    },

    // Celestial & Boons milestones
    {
        id: 'chosen_of_the_stars',
        title: 'Chosen of the Stars',
        description: 'Channel 300 Celestial Favor for divine miracles.',
        category: 'Celestial',
        tier: 'silver',
        icon: 'sun',
        milestoneLabel: '300 Favor',
        check: (m) => m.favor >= 300,
    },
    {
        id: 'relic_conduit',
        title: 'Relic Conduit',
        description: 'Attune your army with 3 active Relic Boon stacks.',
        category: 'Celestial',
        tier: 'gold',
        icon: 'sparkles',
        milestoneLabel: '3 Relic Boons',
        check: (m) => m.boonStacks >= 3,
    },
] as const;

export const ACHIEVEMENT_BY_ID: ReadonlyMap<string, AchievementDefinition> = new Map(
    ACHIEVEMENT_CATALOG.map((def) => [def.id, def]),
);
