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
    readonly targetValue: number;
    readonly unitLabel: string;
    readonly valorPoints: number;
    readonly titleReward?: string;
    readonly getCurrentValue: (metrics: AchievementMetricsSnapshot) => number;
    readonly check: (metrics: AchievementMetricsSnapshot) => boolean;
}

export interface ValorRankDefinition {
    readonly id: string;
    readonly label: string;
    readonly minValor: number;
    readonly icon: string;
}

export const ACHIEVEMENT_CATEGORIES: readonly AchievementCategory[] = [
    'Combat',
    'Economy',
    'Empire',
    'Celestial',
] as const;

export const ACHIEVEMENT_TIERS: readonly AchievementTier[] = [
    'bronze',
    'silver',
    'gold',
    'mythic',
] as const;

export const ACHIEVEMENT_TIER_LABELS: Readonly<Record<AchievementTier, string>> = {
    bronze: 'Bronze',
    silver: 'Silver',
    gold: 'Gold',
    mythic: 'Mythic',
};

export const ACHIEVEMENT_TIER_VALOR: Readonly<Record<AchievementTier, number>> = {
    bronze: 10,
    silver: 25,
    gold: 50,
    mythic: 100,
};

export const VALOR_RANKS: readonly ValorRankDefinition[] = [
    { id: 'squire', label: 'Iron Squire', minValor: 0, icon: 'shield' },
    { id: 'vanguard', label: 'Banner Vanguard', minValor: 50, icon: 'sword' },
    { id: 'marshal', label: 'Field Marshal', minValor: 150, icon: 'swords' },
    { id: 'lord_commander', label: 'Lord Commander', minValor: 300, icon: 'award' },
    { id: 'high_sovereign', label: 'High Sovereign', minValor: 475, icon: 'crown' },
    { id: 'ascendant_paragon', label: 'Ascendant Paragon', minValor: 650, icon: 'sparkles' },
] as const;

export function resolveValorRank(valorPoints: number): {
    current: ValorRankDefinition;
    next: ValorRankDefinition | null;
    progressPct: number;
    pointsToNext: number;
} {
    let current = VALOR_RANKS[0];
    let next: ValorRankDefinition | null = null;
    for (let i = 0; i < VALOR_RANKS.length; i++) {
        if (valorPoints >= VALOR_RANKS[i].minValor) {
            current = VALOR_RANKS[i];
            next = VALOR_RANKS[i + 1] ?? null;
        }
    }
    if (!next) {
        return { current, next: null, progressPct: 100, pointsToNext: 0 };
    }
    const span = Math.max(1, next.minValor - current.minValor);
    const earnedInSpan = Math.max(0, valorPoints - current.minValor);
    return {
        current,
        next,
        progressPct: Math.min(100, Math.round((earnedInSpan / span) * 100)),
        pointsToNext: Math.max(0, next.minValor - valorPoints),
    };
}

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
        targetValue: 1,
        unitLabel: 'Kills',
        valorPoints: ACHIEVEMENT_TIER_VALOR.bronze,
        titleReward: 'Blooded Vanguard',
        getCurrentValue: (m) => m.kills,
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
        targetValue: 25,
        unitLabel: 'Kills',
        valorPoints: ACHIEVEMENT_TIER_VALOR.silver,
        getCurrentValue: (m) => m.kills,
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
        targetValue: 100,
        unitLabel: 'Kills',
        valorPoints: ACHIEVEMENT_TIER_VALOR.gold,
        titleReward: 'Centurion of Iron',
        getCurrentValue: (m) => m.kills,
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
        targetValue: 250,
        unitLabel: 'Kills',
        valorPoints: ACHIEVEMENT_TIER_VALOR.mythic,
        titleReward: 'Warlord of Aether',
        getCurrentValue: (m) => m.kills,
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
        targetValue: 1000,
        unitLabel: 'Gold',
        valorPoints: ACHIEVEMENT_TIER_VALOR.gold,
        titleReward: 'Keeper of the Vault',
        getCurrentValue: (m) => m.gold,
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
        targetValue: 2500,
        unitLabel: 'Gold',
        valorPoints: ACHIEVEMENT_TIER_VALOR.mythic,
        titleReward: 'Sovereign of Gold',
        getCurrentValue: (m) => m.gold,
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
        targetValue: 1000,
        unitLabel: 'Wood',
        valorPoints: ACHIEVEMENT_TIER_VALOR.silver,
        getCurrentValue: (m) => m.wood,
        check: (m) => m.wood >= 1000,
    },
    {
        id: 'master_mason',
        title: 'Master Mason',
        description: 'Quarry and store 800 Stone for grand fortifications.',
        category: 'Economy',
        tier: 'silver',
        icon: 'mountain',
        milestoneLabel: '800 Stone',
        targetValue: 800,
        unitLabel: 'Stone',
        valorPoints: ACHIEVEMENT_TIER_VALOR.silver,
        getCurrentValue: (m) => m.stone,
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
        targetValue: 3,
        unitLabel: 'Routes',
        valorPoints: ACHIEVEMENT_TIER_VALOR.gold,
        titleReward: 'Grand Merchant',
        getCurrentValue: (m) => m.tradeRoutes,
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
        targetValue: 3,
        unitLabel: 'Age',
        valorPoints: ACHIEVEMENT_TIER_VALOR.gold,
        titleReward: 'Imperial Architect',
        getCurrentValue: (m) => m.age,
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
        targetValue: 5,
        unitLabel: 'Ships',
        valorPoints: ACHIEVEMENT_TIER_VALOR.silver,
        titleReward: 'High Admiral',
        getCurrentValue: (m) => m.ships,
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
        targetValue: 1,
        unitLabel: 'Citadel',
        valorPoints: ACHIEVEMENT_TIER_VALOR.gold,
        titleReward: 'Sky Sovereign',
        getCurrentValue: (m) => m.skyCitadels,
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
        targetValue: 3,
        unitLabel: 'Agents',
        valorPoints: ACHIEVEMENT_TIER_VALOR.silver,
        titleReward: 'Shadow Broker',
        getCurrentValue: (m) => m.covertAgents,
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
        targetValue: 90,
        unitLabel: 'Popularity',
        valorPoints: ACHIEVEMENT_TIER_VALOR.gold,
        getCurrentValue: (m) => m.popularity,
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
        targetValue: 300,
        unitLabel: 'Favor',
        valorPoints: ACHIEVEMENT_TIER_VALOR.silver,
        getCurrentValue: (m) => m.favor,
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
        targetValue: 3,
        unitLabel: 'Boons',
        valorPoints: ACHIEVEMENT_TIER_VALOR.gold,
        titleReward: 'Astral Conduit',
        getCurrentValue: (m) => m.boonStacks,
        check: (m) => m.boonStacks >= 3,
    },
] as const;

export const ACHIEVEMENT_BY_ID: ReadonlyMap<string, AchievementDefinition> = new Map(
    ACHIEVEMENT_CATALOG.map((def) => [def.id, def]),
);
