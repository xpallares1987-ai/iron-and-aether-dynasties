import type { CelestialEventType, SeasonType } from '../ecs/Components';
import { computeDayNightLighting, type DayPhaseName } from '../render/DayNightLighting';
import type { WeatherType } from './WeatherManager';

export interface WeatherBaseModifiers {
    visionMultiplier: number;
    groundSpeedMultiplier: number;
    rangedDamageMultiplier: number;
    magicDamageMultiplier: number;
    evasionChance: number;
    manaRegenMultiplier: number;
    extinguishesBurn: boolean;
    freezesWater: boolean;
    disruptsSiegeAutoTarget: boolean;
    frostStunMultiplier: number;
}

export const WEATHER_BASE_MODIFIERS: Record<WeatherType, WeatherBaseModifiers> = {
    Clear: {
        visionMultiplier: 1.0,
        groundSpeedMultiplier: 1.0,
        rangedDamageMultiplier: 1.0,
        magicDamageMultiplier: 1.0,
        evasionChance: 0,
        manaRegenMultiplier: 1.0,
        extinguishesBurn: false,
        freezesWater: false,
        disruptsSiegeAutoTarget: false,
        frostStunMultiplier: 1.0,
    },
    Rain: {
        visionMultiplier: 0.9,
        groundSpeedMultiplier: 0.96,
        rangedDamageMultiplier: 0.75,
        magicDamageMultiplier: 1.35,
        evasionChance: 0,
        manaRegenMultiplier: 1.05,
        extinguishesBurn: true,
        freezesWater: false,
        disruptsSiegeAutoTarget: false,
        frostStunMultiplier: 1.0,
    },
    Blizzard: {
        visionMultiplier: 0.8,
        groundSpeedMultiplier: 0.8,
        rangedDamageMultiplier: 0.9,
        magicDamageMultiplier: 1.15,
        evasionChance: 0,
        manaRegenMultiplier: 1.0,
        extinguishesBurn: false,
        freezesWater: true,
        disruptsSiegeAutoTarget: false,
        frostStunMultiplier: 1.35,
    },
    Sandstorm: {
        visionMultiplier: 0.5,
        groundSpeedMultiplier: 0.92,
        rangedDamageMultiplier: 0.85,
        magicDamageMultiplier: 1.0,
        evasionChance: 0.15,
        manaRegenMultiplier: 1.0,
        extinguishesBurn: false,
        freezesWater: false,
        disruptsSiegeAutoTarget: true,
        frostStunMultiplier: 1.0,
    },
    Thunderstorm: {
        visionMultiplier: 0.85,
        groundSpeedMultiplier: 0.95,
        rangedDamageMultiplier: 0.9,
        magicDamageMultiplier: 1.25,
        evasionChance: 0,
        manaRegenMultiplier: 1.25,
        extinguishesBurn: false,
        freezesWater: false,
        disruptsSiegeAutoTarget: false,
        frostStunMultiplier: 1.0,
    },
};

export type ModifierChipTone = 'buff' | 'debuff' | 'alert' | 'neutral';
export type ModifierChipCategory = 'vision' | 'combat' | 'movement' | 'terrain' | 'celestial';

export interface TacticalModifierChip {
    id: string;
    label: string;
    value: string;
    tone: ModifierChipTone;
    category: ModifierChipCategory;
    detail: string;
}

export interface EnvironmentQueryInput {
    weather: WeatherType;
    timeOfDay: number;
    dayCount: number;
    isDay: boolean;
    season: SeasonType;
    celestialEvent: CelestialEventType;
    darkness: number;
    isWaterFrozen: boolean;
    isThawWarning?: boolean;
    playerFaction?: string;
}

export interface ComputedEnvironmentModifiers {
    weather: WeatherType;
    phase: DayPhaseName;
    phaseLabel: string;
    isDay: boolean;
    dayCount: number;
    season: SeasonType;
    celestialEvent: CelestialEventType;
    visionMultiplier: number;
    groundSpeedMultiplier: number;
    rangedDamageMultiplier: number;
    magicDamageMultiplier: number;
    allDamageMultiplier: number;
    evasionChance: number;
    manaRegenMultiplier: number;
    gatherSpeedMultiplier: number;
    lumberSpeedMultiplier: number;
    extinguishesBurn: boolean;
    freezesWater: boolean;
    disruptsSiegeAutoTarget: boolean;
    frostStunMultiplier: number;
    chips: TacticalModifierChip[];
}

const PHASE_DISPLAY_LABELS: Record<DayPhaseName, string> = {
    Dawn: 'Dawn',
    Morning: 'Morning',
    Midday: 'Midday',
    GoldenHour: 'Golden Hour',
    Dusk: 'Dusk',
    Night: 'Night',
    PreDawn: 'Pre-Dawn',
};

export function formatDayPhaseLabel(phase: DayPhaseName): string {
    return PHASE_DISPLAY_LABELS[phase] ?? phase;
}

/**
 * Single authoritative Fog-of-War vision multiplier combining darkness (night/dusk),
 * active weather (Sandstorm -50%, Blizzard -20%, Thunderstorm -15%, Rain -10%),
 * and celestial events (Solar Eclipse -40%). Clamped to [0.35, 1.0].
 */
export function computeVisionMultiplier(
    darkness: number,
    weather: WeatherType = 'Clear',
    celestialEvent: CelestialEventType = 'None',
): number {
    const clampedDark = Math.max(0, Math.min(0.65, darkness));
    const nightPenalty = 1 - (clampedDark / 0.6) * 0.35;
    const weatherMult = WEATHER_BASE_MODIFIERS[weather]?.visionMultiplier ?? 1.0;
    const eclipseMult = celestialEvent === 'SolarEclipse' ? 0.6 : 1.0;
    return Math.max(0.35, Math.min(1.0, nightPenalty * weatherMult * eclipseMult));
}

/**
 * Computes combined ground movement speed multiplier from weather + season.
 * Clamped to [0.65, 1.25] so units remain responsive even in severe storms.
 */
export function computeEnvironmentGroundSpeedMultiplier(
    weather: WeatherType = 'Clear',
    season: SeasonType = 'Spring',
): number {
    const weatherMult = WEATHER_BASE_MODIFIERS[weather]?.groundSpeedMultiplier ?? 1.0;
    const seasonMult = season === 'Summer' ? 1.1 : 1.0;
    return Math.max(0.65, Math.min(1.25, weatherMult * seasonMult));
}

function fmtSignedPct(delta: number): string {
    const pct = Math.round(delta * 100);
    if (pct > 0) return `▲+${pct}%`;
    if (pct < 0) return `▼${pct}%`;
    return '0%';
}

/**
 * Evaluates all active battlefield weather, day-night, season, and celestial effects
 * into both numeric simulation multipliers and concise HUD tactical chips.
 */
export function computeEnvironmentModifiers(input: EnvironmentQueryInput): ComputedEnvironmentModifiers {
    const base = WEATHER_BASE_MODIFIERS[input.weather] ?? WEATHER_BASE_MODIFIERS.Clear;
    const lighting = computeDayNightLighting(input.timeOfDay, input.celestialEvent, input.weather);

    const visionMultiplier = computeVisionMultiplier(input.darkness, input.weather, input.celestialEvent);
    const groundSpeedMultiplier = computeEnvironmentGroundSpeedMultiplier(input.weather, input.season);

    let rangedDamageMultiplier = base.rangedDamageMultiplier;
    let magicDamageMultiplier = base.magicDamageMultiplier;
    let allDamageMultiplier = 1.0;
    let manaRegenMultiplier = base.manaRegenMultiplier;
    let gatherSpeedMultiplier = 1.0;
    let lumberSpeedMultiplier = 1.0;

    if (input.season === 'Spring') {
        lumberSpeedMultiplier = 1.2;
    } else if (input.season === 'Autumn') {
        gatherSpeedMultiplier = 1.35;
    }

    if (input.celestialEvent === 'BloodMoon') {
        allDamageMultiplier *= 1.15;
    } else if (input.celestialEvent === 'SolarEclipse') {
        magicDamageMultiplier *= 1.25;
    } else if (input.celestialEvent === 'LunarConjunction') {
        manaRegenMultiplier *= 1.5;
    }

    const chips: TacticalModifierChip[] = [];

    if (input.isThawWarning) {
        chips.push({
            id: 'thaw_warning',
            label: 'Ice Thaw',
            value: '⚠ 5s',
            tone: 'alert',
            category: 'terrain',
            detail: 'Frozen rivers are about to melt — pull ground squads to shore immediately.',
        });
    } else if (input.isWaterFrozen) {
        chips.push({
            id: 'ice_bridges',
            label: 'Rivers',
            value: 'Frozen',
            tone: 'alert',
            category: 'terrain',
            detail: 'Waterways are frozen into passable ice bridges (+12% fragile ice damage taken).',
        });
    }

    const visionDelta = visionMultiplier - 1.0;
    if (Math.abs(visionDelta) >= 0.08) {
        chips.push({
            id: 'vision',
            label: 'Vision',
            value: fmtSignedPct(visionDelta),
            tone: visionDelta < 0 ? 'debuff' : 'buff',
            category: 'vision',
            detail: `Fog of War sight radius is at ${Math.round(visionMultiplier * 100)}% of clear daylight range.`,
        });
    }

    const rangedDelta = rangedDamageMultiplier - 1.0;
    if (Math.abs(rangedDelta) >= 0.05) {
        chips.push({
            id: 'ranged_dmg',
            label: 'Ranged',
            value: fmtSignedPct(rangedDelta),
            tone: rangedDelta < 0 ? 'debuff' : 'buff',
            category: 'combat',
            detail: `Ranged & piercing attacks deal ${Math.round(rangedDamageMultiplier * 100)}% damage in ${input.weather}.`,
        });
    }

    const magicDelta = magicDamageMultiplier - 1.0;
    if (Math.abs(magicDelta) >= 0.05) {
        chips.push({
            id: 'magic_dmg',
            label: 'Magic',
            value: fmtSignedPct(magicDelta),
            tone: magicDelta > 0 ? 'buff' : 'debuff',
            category: 'combat',
            detail: `Spell & elemental magic damage scaled to ${Math.round(magicDamageMultiplier * 100)}%.`,
        });
    }

    const speedDelta = groundSpeedMultiplier - 1.0;
    if (Math.abs(speedDelta) >= 0.06) {
        chips.push({
            id: 'move_speed',
            label: 'March',
            value: fmtSignedPct(speedDelta),
            tone: speedDelta > 0 ? 'buff' : 'debuff',
            category: 'movement',
            detail: `Ground army movement speed is ${Math.round(groundSpeedMultiplier * 100)}% due to ${input.weather} & ${input.season}.`,
        });
    }

    if (base.evasionChance > 0) {
        chips.push({
            id: 'evasion',
            label: 'Evasion',
            value: fmtSignedPct(base.evasionChance),
            tone: 'buff',
            category: 'combat',
            detail: `Swirling sands grant +${Math.round(base.evasionChance * 100)}% dodge chance against ranged fire.`,
        });
    }

    if (base.extinguishesBurn) {
        chips.push({
            id: 'no_burn',
            label: 'Fire',
            value: 'Doused',
            tone: 'neutral',
            category: 'combat',
            detail: 'Heavy downpour extinguishes active burn damage over time.',
        });
    }

    const manaDelta = manaRegenMultiplier - 1.0;
    if (manaDelta >= 0.15) {
        chips.push({
            id: 'mana_regen',
            label: 'Mana',
            value: fmtSignedPct(manaDelta),
            tone: 'buff',
            category: 'celestial',
            detail: `Spellcasters regenerate mana ${Math.round(manaDelta * 100)}% faster.`,
        });
    }

    if (input.celestialEvent === 'BloodMoon') {
        chips.push({
            id: 'blood_moon',
            label: 'Blood Moon',
            value: '▲+15% Dmg',
            tone: 'alert',
            category: 'celestial',
            detail: 'Blood Moon frenzy grants +15% attack damage and lifesteal aura.',
        });
    }

    // Faction day/night passive callout for player awareness
    if (input.playerFaction === 'Humans' && input.isDay) {
        chips.push({
            id: 'faction_day',
            label: 'Sunlight',
            value: '▲+15% Armor',
            tone: 'buff',
            category: 'celestial',
            detail: 'Iron Concord daylight discipline: -15% damage taken and +2 HP/s regen.',
        });
    } else if (input.playerFaction === 'Undead' && !input.isDay) {
        chips.push({
            id: 'faction_night',
            label: 'Gravechill',
            value: '▲Night Surge',
            tone: 'buff',
            category: 'celestial',
            detail: 'Pale Dominion units gain up to +40% nocturnal movement speed.',
        });
    } else if (input.playerFaction === 'NightElves' && !input.isDay) {
        chips.push({
            id: 'faction_night',
            label: 'Shade-veil',
            value: 'Stealth',
            tone: 'buff',
            category: 'celestial',
            detail: 'Verdant Wardens meld into shadows while stationary at night.',
        });
    } else if (input.playerFaction === 'Orcs' && (input.celestialEvent === 'BloodMoon' || (input.isDay && input.timeOfDay >= 45 && input.timeOfDay <= 75))) {
        chips.push({
            id: 'faction_noon',
            label: 'Solar Frenzy',
            value: '▲+25% Dmg',
            tone: 'buff',
            category: 'celestial',
            detail: 'Ashen Clans unleash +25% fury during Midday Noon or Blood Moon.',
        });
    }

    if (chips.length === 0) {
        chips.push({
            id: 'clear_nominal',
            label: 'Conditions',
            value: 'Clear',
            tone: 'neutral',
            category: 'vision',
            detail: 'Optimal visibility and standard battlefield footing.',
        });
    }

    return {
        weather: input.weather,
        phase: lighting.phase,
        phaseLabel: formatDayPhaseLabel(lighting.phase),
        isDay: input.isDay,
        dayCount: input.dayCount,
        season: input.season,
        celestialEvent: input.celestialEvent,
        visionMultiplier,
        groundSpeedMultiplier,
        rangedDamageMultiplier,
        magicDamageMultiplier,
        allDamageMultiplier,
        evasionChance: base.evasionChance,
        manaRegenMultiplier,
        gatherSpeedMultiplier,
        lumberSpeedMultiplier,
        extinguishesBurn: base.extinguishesBurn,
        freezesWater: base.freezesWater,
        disruptsSiegeAutoTarget: base.disruptsSiegeAutoTarget,
        frostStunMultiplier: base.frostStunMultiplier,
        chips,
    };
}
