import type { ScenarioConfig, SkirmishBiome, SkirmishModifiers, SkirmishVictoryMode } from '../config/Scenarios';
import type { FactionName } from '../combat/FactionAsymmetry';

export interface BiomeDefinition {
    id: SkirmishBiome;
    label: string;
    regionTag: string;
    desc: string;
    tacticalNote: string;
    swatch: string;
    accent: string;
    terrainPalette: {
        base: string;
        secondary: string;
        feature: string;
        water: string;
        ridge: string;
    };
}

export const SKIRMISH_BIOMES: readonly BiomeDefinition[] = [
    {
        id: 'Temperate',
        label: 'Temperate Valley',
        regionTag: 'Balanced Plains',
        desc: 'Lush meadows, paved trade roads, and central river fords.',
        tacticalNote: 'Balanced flanks with two river crossings and high-ground overlooks.',
        swatch: '#2E7D32',
        accent: '#4ade80',
        terrainPalette: {
            base: '#285930',
            secondary: '#3b7340',
            feature: '#5c4632',
            water: '#1e4e8c',
            ridge: '#557a52',
        },
    },
    {
        id: 'Desert',
        label: 'Sunscorch Dunes',
        regionTag: 'Open Flanking',
        desc: 'Arid sand basins, dry flats, and contested desert oases.',
        tacticalNote: 'Wide open sightlines reward cavalry flanks and center-dune gold control.',
        swatch: '#d97706',
        accent: '#fbbf24',
        terrainPalette: {
            base: '#9c6626',
            secondary: '#b87d34',
            feature: '#7c4d21',
            water: '#1d7484',
            ridge: '#c99b56',
        },
    },
    {
        id: 'Snow',
        label: 'Frostmarch Basin',
        regionTag: 'Glacial Ridges',
        desc: 'Frozen tundra expanses with crisp ridges and icy passes.',
        tacticalNote: 'Elevated frost plateaus create strong ranged and artillery kill zones.',
        swatch: '#93c5fd',
        accent: '#bae6fd',
        terrainPalette: {
            base: '#8ea8c2',
            secondary: '#b4cae0',
            feature: '#5c6f82',
            water: '#2b588c',
            ridge: '#dce8f5',
        },
    },
    {
        id: 'Blighted',
        label: 'Blighted Mire',
        regionTag: 'Corrupted Basin',
        desc: 'Withered deadlands with a tainted central basin and rich veins.',
        tacticalNote: 'Pre-seeded central blight fuels Undead regen and intense mid-map clashes.',
        swatch: '#7e22ce',
        accent: '#c084fc',
        terrainPalette: {
            base: '#382a4f',
            secondary: '#4c3869',
            feature: '#2c223b',
            water: '#233052',
            ridge: '#634d85',
        },
    },
    {
        id: 'Highlands',
        label: 'Highland Ridges',
        regionTag: 'Chokepoint Crags',
        desc: 'Elevated mountain plateaus split by narrow dirt passes.',
        tacticalNote: 'Fortified corridors amplify elevation bonuses (+18% downhill damage).',
        swatch: '#64748b',
        accent: '#cbd5e1',
        terrainPalette: {
            base: '#475569',
            secondary: '#64748b',
            feature: '#5c4938',
            water: '#1e3a5f',
            ridge: '#94a3b8',
        },
    },
    {
        id: 'Archipelago',
        label: 'Twin Isles',
        regionTag: 'Naval & Fords',
        desc: 'Opposing coastlines divided by a sea channel and central isle.',
        tacticalNote: 'Control the center island mine via naval power or shallow sandbar fords.',
        swatch: '#1d4ed8',
        accent: '#60a5fa',
        terrainPalette: {
            base: '#17386b',
            secondary: '#1f4e8c',
            feature: '#c29248',
            water: '#122c57',
            ridge: '#356b43',
        },
    },
];

export interface VictoryModeDefinition {
    id: SkirmishVictoryMode;
    label: string;
    shortLabel: string;
    winRule: string;
    lossRule: string;
    defaultTimeLimitSec?: number;
}

export const VICTORY_MODES: readonly VictoryModeDefinition[] = [
    {
        id: 'conquest',
        label: 'Fortress Conquest',
        shortLabel: 'Conquest',
        winRule: 'Destroy all enemy Town Halls and Citadels.',
        lossRule: 'Lose all of your Town Halls.',
    },
    {
        id: 'annihilation',
        label: 'Total Annihilation',
        shortLabel: 'Annihilation',
        winRule: 'Raze every enemy structure on the battlefield.',
        lossRule: 'Lose all of your structures.',
    },
    {
        id: 'regicide',
        label: 'Regicide',
        shortLabel: 'Regicide',
        winRule: 'Slay the enemy Dynasty Hero or raze their fortress.',
        lossRule: 'Your Dynasty Hero falls in battle.',
    },
    {
        id: 'sacred_domination',
        label: 'Sacred Domination',
        shortLabel: 'Sacred Hold',
        winRule: 'Hold 2+ Sacred Objectives for 2:00 continuously.',
        lossRule: 'Enemy holds 2+ Sacred Objectives for 2:00 or razes your base.',
    },
    {
        id: 'economic_boom',
        label: 'Economic Supremacy',
        shortLabel: 'Gold Rush',
        winRule: 'Amass 3,000 Gold in your treasury first.',
        lossRule: 'Enemy reaches 3,000 Gold first or destroys your base.',
    },
    {
        id: 'timed_supremacy',
        label: 'Timed Supremacy',
        shortLabel: '12m Blitz',
        winRule: 'Lead in total War Score when the 12:00 clock expires.',
        lossRule: 'Trail in War Score at 12:00 or lose your Town Hall.',
        defaultTimeLimitSec: 720,
    },
];

export const SACRED_HOLD_TARGET_SEC = 120;
export const ECONOMIC_GOLD_TARGET = 3000;
export const DEFAULT_TIMED_LIMIT_SEC = 720;

export interface MatchModifierToggleDef {
    key: keyof SkirmishModifiers;
    label: string;
    category: 'loss' | 'combat' | 'economy' | 'world';
    categoryLabel: string;
    desc: string;
}

export const SKIRMISH_MODIFIER_DEFS: readonly MatchModifierToggleDef[] = [
    {
        key: 'suddenDeath',
        label: 'Sudden Death',
        category: 'loss',
        categoryLabel: 'Loss Rule',
        desc: 'Losing any single Town Hall ends the match immediately; +35% global lethality.',
    },
    {
        key: 'heroFallDefeat',
        label: 'Mortal Champion',
        category: 'loss',
        categoryLabel: 'Loss Rule',
        desc: 'If your Dynasty Hero falls in combat, your army immediately surrenders.',
    },
    {
        key: 'noQuicksave',
        label: 'Ironman Honor',
        category: 'loss',
        categoryLabel: 'Loss Rule',
        desc: 'Disables mid-match saving and F5 Quicksave for unforgiving stakes.',
    },
    {
        key: 'glassCannon',
        label: 'Double Lethality',
        category: 'combat',
        categoryLabel: 'Combat',
        desc: 'All units, heroes, and towers deal +65% damage for fast decisive clashes.',
    },
    {
        key: 'highResources',
        label: 'Rich Veins (+50%)',
        category: 'economy',
        categoryLabel: 'Economy',
        desc: 'Gold mines, timber groves, and stone quarries hold 50% deeper reserves.',
    },
    {
        key: 'turboEconomy',
        label: 'Turbo Economy',
        category: 'economy',
        categoryLabel: 'Economy',
        desc: '+50% starting treasury and +35% faster worker resource gathering.',
    },
    {
        key: 'startAtNight',
        label: 'Nightfall Assault',
        category: 'world',
        categoryLabel: 'Atmosphere',
        desc: 'Battle begins under midnight shadows, empowering nocturnal ambushes.',
    },
];

export function getVictoryModeDef(mode?: SkirmishVictoryMode): VictoryModeDefinition {
    return VICTORY_MODES.find(m => m.id === mode) ?? VICTORY_MODES[0];
}

export function getBiomeDef(biome?: SkirmishBiome): BiomeDefinition {
    return SKIRMISH_BIOMES.find(b => b.id === biome) ?? SKIRMISH_BIOMES[0];
}

/** Global damage multiplier applied by skirmish combat/loss modifiers. */
export function getSkirmishDamageMultiplier(modifiers?: SkirmishModifiers): number {
    if (!modifiers) return 1.0;
    let mult = 1.0;
    if (modifiers.glassCannon) mult *= 1.65;
    if (modifiers.suddenDeath) mult *= 1.35;
    return mult;
}

/** Worker resource gather multiplier from skirmish economy modifiers. */
export function getSkirmishGatherMultiplier(modifiers?: SkirmishModifiers): number {
    return modifiers?.turboEconomy ? 1.35 : 1.0;
}

/**
 * Determines whether losing a specific Town Hall / Hero entity should immediately
 * trigger onGameOver under the active scenario rules.
 */
export function shouldEntityDeathTriggerImmediateLoss(
    scenario: ScenarioConfig | null | undefined,
    unitType: number,
    isHeroEntity: boolean,
    isTownHallEntity: boolean,
    remainingTownHallsOfFaction: number,
    remainingBuildingsOfFaction: number
): { triggersLoss: boolean; reason?: string } {
    const mods = scenario?.modifiers;
    const mode: SkirmishVictoryMode = mods?.victoryMode ?? 'conquest';

    // Mortal Champion / Regicide hero death rule
    if (isHeroEntity && (mode === 'regicide' || mods?.heroFallDefeat)) {
        return {
            triggersLoss: true,
            reason: mode === 'regicide' ? 'Dynasty Hero slain (Regicide)' : 'Dynasty Hero fell (Mortal Champion)',
        };
    }

    // Sudden Death: losing ANY single Town Hall immediately ends the match
    if (isTownHallEntity && mods?.suddenDeath) {
        return {
            triggersLoss: true,
            reason: 'Fortress breached (Sudden Death)',
        };
    }

    // Total Annihilation: only ends when EVERY structure of that faction is gone
    if (mode === 'annihilation') {
        if (remainingBuildingsOfFaction <= 0) {
            return {
                triggersLoss: true,
                reason: 'All structures annihilated',
            };
        }
        return { triggersLoss: false };
    }

    // Default / Conquest / Sacred / Economic / Timed: losing last Town Hall (or King in campaign)
    if (unitType === 15 && !mods?.victoryMode) {
        return { triggersLoss: true, reason: 'Royal Commander fallen' };
    }
    if (isTownHallEntity && remainingTownHallsOfFaction <= 0) {
        return { triggersLoss: true, reason: 'Main fortress destroyed' };
    }
    return { triggersLoss: false };
}

export interface SkirmishOutcomeSnapshot {
    scenario: ScenarioConfig | null | undefined;
    gameTime: number;
    playerTownHalls: number;
    enemyTownHalls: number;
    playerBuildings: number;
    enemyBuildings: number;
    playerHeroesAlive: number;
    enemyHeroesAlive: number;
    playerGold: number;
    enemyGold: number;
    playerScore: number;
    enemyScore: number;
    playerSacredHoldSec: number;
    enemySacredHoldSec: number;
}

export type SkirmishOutcomeResult =
    | { status: 'ongoing' }
    | { status: 'ended'; losingFaction: 0 | 1; reason: string };

/**
 * Evaluates custom skirmish victory and loss modifiers each simulation tick.
 * Only activates when the scenario explicitly defines a skirmish victoryMode or
 * timeLimitSec / loss modifiers, preserving 100% campaign compatibility.
 */
export function evaluateSkirmishMatchOutcome(snap: SkirmishOutcomeSnapshot): SkirmishOutcomeResult {
    const mods = snap.scenario?.modifiers;
    if (!mods) return { status: 'ongoing' };

    const mode: SkirmishVictoryMode = mods.victoryMode ?? 'conquest';
    // Avoid false-positive instant loss on tick 0 before initial entities settle
    if (snap.gameTime < 1.5) return { status: 'ongoing' };

    // 1. Hero loss rules (Regicide & Mortal Champion)
    if (mode === 'regicide') {
        if (snap.playerHeroesAlive <= 0) {
            return { status: 'ended', losingFaction: 0, reason: 'Your Dynasty Hero fell (Regicide)' };
        }
        if (snap.enemyHeroesAlive <= 0) {
            return { status: 'ended', losingFaction: 1, reason: 'Enemy Dynasty Hero slain (Regicide)' };
        }
    } else if (mods.heroFallDefeat) {
        if (snap.playerHeroesAlive <= 0) {
            return { status: 'ended', losingFaction: 0, reason: 'Your Dynasty Hero fell (Mortal Champion)' };
        }
    }

    // 2. Structure elimination checks
    if (mode === 'annihilation') {
        if (snap.playerBuildings <= 0) {
            return { status: 'ended', losingFaction: 0, reason: 'All friendly structures destroyed (Annihilation)' };
        }
        if (snap.enemyBuildings <= 0) {
            return { status: 'ended', losingFaction: 1, reason: 'All enemy structures razed (Annihilation)' };
        }
    } else {
        if (snap.playerTownHalls <= 0) {
            return { status: 'ended', losingFaction: 0, reason: mods.suddenDeath ? 'Fortress lost (Sudden Death)' : 'Your Town Hall was destroyed' };
        }
        if (snap.enemyTownHalls <= 0) {
            return { status: 'ended', losingFaction: 1, reason: mods.suddenDeath ? 'Enemy fortress shattered (Sudden Death)' : 'Enemy fortress destroyed' };
        }
    }

    // 3. Sacred Domination (hold 2+ sacred sites for 120s)
    if (mode === 'sacred_domination') {
        if (snap.playerSacredHoldSec >= SACRED_HOLD_TARGET_SEC) {
            return { status: 'ended', losingFaction: 1, reason: 'Sacred Domination achieved (2:00 hold)' };
        }
        if (snap.enemySacredHoldSec >= SACRED_HOLD_TARGET_SEC) {
            return { status: 'ended', losingFaction: 0, reason: 'Enemy achieved Sacred Domination' };
        }
    }

    // 4. Economic Supremacy (3,000 Gold race)
    if (mode === 'economic_boom') {
        if (snap.playerGold >= ECONOMIC_GOLD_TARGET) {
            return { status: 'ended', losingFaction: 1, reason: `Economic Supremacy (${ECONOMIC_GOLD_TARGET.toLocaleString()} Gold amassed)` };
        }
        if (snap.enemyGold >= ECONOMIC_GOLD_TARGET) {
            return { status: 'ended', losingFaction: 0, reason: `Enemy reached ${ECONOMIC_GOLD_TARGET.toLocaleString()} Gold first` };
        }
    }

    // 5. Timed Supremacy / Optional Time Limit
    const limit = mods.timeLimitSec ?? (mode === 'timed_supremacy' ? DEFAULT_TIMED_LIMIT_SEC : 0);
    if (limit > 0 && snap.gameTime >= limit) {
        if (snap.playerScore >= snap.enemyScore) {
            return {
                status: 'ended',
                losingFaction: 1,
                reason: `Time Expired — Victory by War Score (${Math.round(snap.playerScore)} vs ${Math.round(snap.enemyScore)})`,
            };
        }
        return {
            status: 'ended',
            losingFaction: 0,
            reason: `Time Expired — Defeat by War Score (${Math.round(snap.playerScore)} vs ${Math.round(snap.enemyScore)})`,
        };
    }

    return { status: 'ongoing' };
}

function fmtClock(sec: number): string {
    const s = Math.max(0, Math.ceil(sec));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${m}:${String(r).padStart(2, '0')}`;
}

/** Builds a concise, live single-line HUD objective readout for Custom Skirmish rules. */
export function formatSkirmishHudObjective(
    scenario: ScenarioConfig | null | undefined,
    stats: {
        gameTime: number;
        playerGold: number;
        enemyGold: number;
        playerScore: number;
        enemyScore: number;
        playerSacredCount: number;
        enemySacredCount: number;
        playerSacredHoldSec: number;
        enemySacredHoldSec: number;
        enemyBuildings: number;
    }
): string | null {
    const mods = scenario?.modifiers;
    if (!mods?.victoryMode) return null;

    const lossTags: string[] = [];
    if (mods.suddenDeath) lossTags.push('Sudden Death');
    if (mods.heroFallDefeat && mods.victoryMode !== 'regicide') lossTags.push('Mortal Hero');
    const suffix = lossTags.length > 0 ? ` · ${lossTags.join(' · ')}` : '';

    switch (mods.victoryMode) {
        case 'annihilation':
            return `Annihilation: ${stats.enemyBuildings} enemy buildings left${suffix}`;
        case 'regicide':
            return `Regicide: Slay Enemy Hero · Guard Yours${suffix}`;
        case 'sacred_domination': {
            if (stats.playerSacredHoldSec > 0) {
                return `Sacred Hold (${stats.playerSacredCount}/3): ${fmtClock(SACRED_HOLD_TARGET_SEC - stats.playerSacredHoldSec)} to win${suffix}`;
            }
            if (stats.enemySacredHoldSec > 0) {
                return `Enemy Sacred Hold (${stats.enemySacredCount}/3): ${fmtClock(SACRED_HOLD_TARGET_SEC - stats.enemySacredHoldSec)} left!${suffix}`;
            }
            return `Sacred Domination: Capture 2/3 Objectives (${stats.playerSacredCount}/3)${suffix}`;
        }
        case 'economic_boom':
            return `Gold Race: ${Math.floor(stats.playerGold).toLocaleString()} / ${ECONOMIC_GOLD_TARGET.toLocaleString()}g (AI ${Math.floor(stats.enemyGold).toLocaleString()}g)${suffix}`;
        case 'timed_supremacy': {
            const limit = mods.timeLimitSec ?? DEFAULT_TIMED_LIMIT_SEC;
            const rem = Math.max(0, limit - stats.gameTime);
            return `Supremacy ${fmtClock(rem)} · Score ${Math.round(stats.playerScore)} vs ${Math.round(stats.enemyScore)}${suffix}`;
        }
        default: {
            const limit = mods.timeLimitSec ?? 0;
            const timerPart = limit > 0 ? ` · ${fmtClock(Math.max(0, limit - stats.gameTime))}` : '';
            return `Conquest: Destroy Enemy Fortress${timerPart}${suffix}`;
        }
    }
}

/** Summarizes active match modifiers into clean short labels for lobby summary & match result. */
export function describeActiveModifiers(modifiers?: SkirmishModifiers): string[] {
    if (!modifiers) return [];
    const labels: string[] = [];
    for (const def of SKIRMISH_MODIFIER_DEFS) {
        if (modifiers[def.key]) labels.push(def.label);
    }
    if (modifiers.timeLimitSec && modifiers.timeLimitSec > 0 && modifiers.victoryMode !== 'timed_supremacy') {
        labels.push(`${Math.round(modifiers.timeLimitSec / 60)}m Time Limit`);
    }
    return labels;
}

export interface SkirmishPreset {
    id: string;
    label: string;
    summary: string;
    playerFaction?: FactionName;
    enemyFaction?: FactionName | 'Random';
    biome: SkirmishBiome;
    mapSize: 'small' | 'medium' | 'large';
    difficulty: 'Easy' | 'Medium' | 'Hard' | 'Brutal';
    aiPersonality: 'balanced' | 'rusher' | 'boomer' | 'turtle';
    startResources: 'standard' | 'rich' | 'deathmatch';
    fowEnabled: boolean;
    modifiers: SkirmishModifiers;
}

export const SKIRMISH_PRESETS: readonly SkirmishPreset[] = [
    {
        id: 'tournament',
        label: 'Tournament 1v1',
        summary: 'Standard Conquest on Temperate Valley with balanced AI.',
        biome: 'Temperate',
        mapSize: 'medium',
        difficulty: 'Medium',
        aiPersonality: 'balanced',
        startResources: 'standard',
        fowEnabled: true,
        modifiers: { victoryMode: 'conquest' },
    },
    {
        id: 'regicide_blitz',
        label: 'Regicide Blitz',
        summary: 'Protect your Hero at all costs on Sunscorch Dunes with +65% lethality.',
        biome: 'Desert',
        mapSize: 'small',
        difficulty: 'Hard',
        aiPersonality: 'rusher',
        startResources: 'rich',
        fowEnabled: true,
        modifiers: { victoryMode: 'regicide', glassCannon: true, turboEconomy: true },
    },
    {
        id: 'relic_wars',
        label: 'Relic Domination',
        summary: 'Control 2/3 shrines for 2:00 on Highland Ridges.',
        biome: 'Highlands',
        mapSize: 'medium',
        difficulty: 'Hard',
        aiPersonality: 'balanced',
        startResources: 'rich',
        fowEnabled: true,
        modifiers: { victoryMode: 'sacred_domination', highResources: true },
    },
    {
        id: 'ironman_nightmare',
        label: 'Ironman Sudden Death',
        summary: 'Brutal AI at Nightfall. No saves, Sudden Death, Mortal Hero.',
        biome: 'Blighted',
        mapSize: 'medium',
        difficulty: 'Brutal',
        aiPersonality: 'rusher',
        startResources: 'standard',
        fowEnabled: true,
        modifiers: {
            victoryMode: 'conquest',
            suddenDeath: true,
            heroFallDefeat: true,
            noQuicksave: true,
            startAtNight: true,
        },
    },
];
