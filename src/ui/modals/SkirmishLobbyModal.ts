import type { Game } from '../../Game';
import type { ScenarioConfig, SkirmishBiome, SkirmishModifiers, SkirmishVictoryMode } from '../../config/Scenarios';
import { AI_PERSONALITY_PROFILES, type AIPersonalityId } from '../../ai/AIPersonality';
import { FACTION_IDENTITIES, type FactionName } from '../../combat/FactionAsymmetry';
import {
    deleteMatchSave,
    formatSaveClock,
    listMatchSaves,
    QUICKSAVE_SLOT_ID,
} from '../../core/MatchSaveManager';
import {
    DEFAULT_TIMED_LIMIT_SEC,
    describeActiveModifiers,
    ECONOMIC_GOLD_TARGET,
    getBiomeDef,
    getVictoryModeDef,
    SKIRMISH_BIOMES,
    SKIRMISH_MODIFIER_DEFS,
    SKIRMISH_PRESETS,
    VICTORY_MODES,
    type BiomeDefinition,
    type SkirmishPreset,
} from '../../core/SkirmishRules';
import { h, svgNode } from '../dom';

export interface CustomSkirmishSetup {
    playerFaction: FactionName;
    enemyFaction: FactionName | 'Random';
    biome: SkirmishBiome;
    mapSize: 'small' | 'medium' | 'large';
    difficulty: 'Easy' | 'Medium' | 'Hard' | 'Brutal';
    aiPersonality: AIPersonalityId;
    startResources: 'standard' | 'rich' | 'deathmatch';
    fowEnabled: boolean;
    modifiers: SkirmishModifiers;
}

const FACTIONS: readonly FactionName[] = ['Humans', 'Orcs', 'Undead', 'NightElves'];

const MAP_SIZES: Record<'small' | 'medium' | 'large', { label: string; shortLabel: string; cols: number; rows: number }> = {
    small: { label: 'Small (80x80)', shortLabel: '80x80', cols: 80, rows: 80 },
    medium: { label: 'Standard (100x100)', shortLabel: '100x100', cols: 100, rows: 100 },
    large: { label: 'Epic (130x130)', shortLabel: '130x130', cols: 130, rows: 130 },
};

const START_RESOURCE_PRESETS: Record<'standard' | 'rich' | 'deathmatch', { label: string; shortLabel: string; gold: number; wood: number; stone: number; food: number }> = {
    standard: { label: 'Standard', shortLabel: '200g / 200w / 75s', gold: 200, wood: 200, stone: 75, food: 200 },
    rich: { label: 'Rich', shortLabel: '500g / 500w / 200s', gold: 500, wood: 500, stone: 200, food: 350 },
    deathmatch: { label: 'Deathmatch', shortLabel: '1500g / 1200w / 600s', gold: 1500, wood: 1200, stone: 600, food: 600 },
};

const FACTION_HERO_TYPES: Record<FactionName, { heroType: number; heroName: string; roleTag: string }> = {
    Humans: { heroType: 21, heroName: 'Paladin', roleTag: 'Bastion & Cavalry' },
    Orcs: { heroType: 34, heroName: 'Stormseer', roleTag: 'Raiding & Momentum' },
    Undead: { heroType: 36, heroName: 'Grave Knight', roleTag: 'Blight & Attrition' },
    NightElves: { heroType: 40, heroName: 'Forest Avatar', roleTag: 'Ambush & Mobility' },
};

const TIME_LIMIT_OPTIONS: readonly { label: string; seconds: number }[] = [
    { label: 'No Limit', seconds: 0 },
    { label: '10 min', seconds: 600 },
    { label: '12 min', seconds: 720 },
    { label: '15 min', seconds: 900 },
    { label: '20 min', seconds: 1200 },
];

function createDefaultSetup(): CustomSkirmishSetup {
    return {
        playerFaction: 'Humans',
        enemyFaction: 'Orcs',
        biome: 'Temperate',
        mapSize: 'medium',
        difficulty: 'Medium',
        aiPersonality: 'balanced',
        startResources: 'standard',
        fowEnabled: true,
        modifiers: {
            victoryMode: 'conquest',
            suddenDeath: false,
            heroFallDefeat: false,
            glassCannon: false,
            noQuicksave: false,
            timeLimitSec: 0,
            highResources: false,
            startAtNight: false,
            turboEconomy: false,
            customSeed: undefined,
        },
    };
}

/** Builds a ready-to-launch ScenarioConfig from the Custom Skirmish Lobby selections. */
export function buildCustomSkirmishScenario(setup: CustomSkirmishSetup): ScenarioConfig {
    const resolvedEnemy: FactionName = setup.enemyFaction === 'Random'
        ? FACTIONS[Math.floor(Math.random() * FACTIONS.length)]
        : setup.enemyFaction;
    const size = MAP_SIZES[setup.mapSize];
    const startRes = START_RESOURCE_PRESETS[setup.startResources];
    const hero = FACTION_HERO_TYPES[setup.playerFaction];
    const biomeDef = getBiomeDef(setup.biome);
    const victoryMode: SkirmishVictoryMode = setup.modifiers.victoryMode ?? 'conquest';
    const victoryDef = getVictoryModeDef(victoryMode);
    const turboMult = setup.modifiers.turboEconomy ? 1.5 : 1;

    const normalizedMods: SkirmishModifiers = {
        ...setup.modifiers,
        victoryMode,
        timeLimitSec: victoryMode === 'timed_supremacy'
            ? (setup.modifiers.timeLimitSec && setup.modifiers.timeLimitSec > 0
                ? setup.modifiers.timeLimitSec
                : DEFAULT_TIMED_LIMIT_SEC)
            : (setup.modifiers.timeLimitSec || 0),
    };

    const objectives: ScenarioConfig['objectives'] = [];
    if (victoryMode === 'annihilation') {
        objectives.push({ type: 'DestroyEnemy', description: `Raze all ${resolvedEnemy} structures (Total Annihilation)` });
    } else if (victoryMode === 'regicide') {
        objectives.push({ type: 'DestroyEnemy', description: `Slay the ${resolvedEnemy} Hero while guarding your ${hero.heroName}` });
    } else if (victoryMode === 'sacred_domination') {
        objectives.push({ type: 'DestroyEnemy', description: 'Hold 2+ Sacred Objectives for 2:00 continuously or raze the enemy base' });
    } else if (victoryMode === 'economic_boom') {
        objectives.push({
            type: 'Gather',
            targetResource: 'gold',
            targetAmount: ECONOMIC_GOLD_TARGET,
            description: `Amass ${ECONOMIC_GOLD_TARGET.toLocaleString()} Gold before ${resolvedEnemy} or destroy their fortress`,
        });
    } else if (victoryMode === 'timed_supremacy') {
        const mins = Math.round((normalizedMods.timeLimitSec || DEFAULT_TIMED_LIMIT_SEC) / 60);
        objectives.push({
            type: 'Survive',
            targetTime: normalizedMods.timeLimitSec || DEFAULT_TIMED_LIMIT_SEC,
            description: `Lead in War Score after ${mins}:00 or destroy the ${resolvedEnemy} fortress`,
        });
    } else {
        objectives.push({ type: 'DestroyEnemy', description: `Destroy the ${resolvedEnemy} fortress` });
    }

    const activeModLabels = describeActiveModifiers(normalizedMods);
    const modSuffix = activeModLabels.length > 0 ? ` · ${activeModLabels.slice(0, 3).join(', ')}` : '';

    return {
        id: `custom_skirmish_${setup.biome.toLowerCase()}`,
        campaign: 'Skirmish',
        chapterNumber: 0,
        name: `Skirmish: ${biomeDef.label}`,
        subtitle: `${setup.playerFaction} vs ${resolvedEnemy} · ${victoryDef.shortLabel} · ${setup.difficulty}${modSuffix}`,
        description: `${victoryDef.label} on ${biomeDef.label} (${size.cols}x${size.rows}). ${victoryDef.winRule}`,
        storyBriefing: `Lead the ${FACTION_IDENTITIES[setup.playerFaction].title} against ${FACTION_IDENTITIES[resolvedEnemy].title} across ${biomeDef.label}. Victory: ${victoryDef.winRule} Defeat: ${victoryDef.lossRule}`,
        heroName: hero.heroName,
        heroType: hero.heroType,
        mapSize: { cols: size.cols, rows: size.rows },
        playerFaction: setup.playerFaction,
        aiFaction: resolvedEnemy,
        playerStart: {
            gold: Math.round(startRes.gold * turboMult),
            wood: Math.round(startRes.wood * turboMult),
            stone: Math.round(startRes.stone * turboMult),
            food: Math.round(startRes.food * turboMult),
        },
        aiDifficulty: setup.difficulty,
        aiPersonality: setup.aiPersonality,
        fowEnabled: setup.fowEnabled,
        biome: setup.biome,
        startDarkness: Boolean(setup.modifiers.startAtNight),
        modifiers: normalizedMods,
        objectives,
    };
}

/** Procedural inline SVG emblem for each dynasty (zero external image failure risk). */
function buildFactionCrestSvg(faction: FactionName | 'Random', accent: string): SVGSVGElement {
    const svg = svgNode('svg', {
        viewBox: '0 0 28 28',
        width: 24,
        height: 24,
        'aria-hidden': 'true',
    }, 'flex-shrink:0;display:block;');

    svg.appendChild(svgNode('rect', {
        x: 1.5, y: 1.5, width: 25, height: 25, rx: 5,
        fill: 'rgba(15,23,42,0.85)', stroke: accent, 'stroke-width': 1.4,
    }));

    if (faction === 'Humans') {
        // Shield + vertical blade
        svg.appendChild(svgNode('path', {
            d: 'M14 5 L21 8 V14.5 C21 18.8 17.8 21.8 14 23 C10.2 21.8 7 18.8 7 14.5 V8 Z',
            fill: 'none', stroke: accent, 'stroke-width': 1.6, 'stroke-linejoin': 'round',
        }));
        svg.appendChild(svgNode('line', { x1: 14, y1: 8, x2: 14, y2: 19, stroke: accent, 'stroke-width': 1.5 }));
        svg.appendChild(svgNode('line', { x1: 10.5, y1: 12.5, x2: 17.5, y2: 12.5, stroke: accent, 'stroke-width': 1.5 }));
    } else if (faction === 'Orcs') {
        // Crossed war axes
        svg.appendChild(svgNode('path', {
            d: 'M8 20 L20 8 M20 20 L8 8',
            stroke: accent, 'stroke-width': 1.7, 'stroke-linecap': 'round',
        }));
        svg.appendChild(svgNode('path', {
            d: 'M17 6 C21 6.5 22 9 20 11 M11 6 C7 6.5 6 9 8 11',
            fill: 'none', stroke: accent, 'stroke-width': 1.5, 'stroke-linecap': 'round',
        }));
    } else if (faction === 'Undead') {
        // Crowned obelisk & skull motif
        svg.appendChild(svgNode('polygon', {
            points: '14,5 20,12 18,22 10,22 8,12',
            fill: 'none', stroke: accent, 'stroke-width': 1.5, 'stroke-linejoin': 'round',
        }));
        svg.appendChild(svgNode('circle', { cx: 11.8, cy: 13.5, r: 1.4, fill: accent }));
        svg.appendChild(svgNode('circle', { cx: 16.2, cy: 13.5, r: 1.4, fill: accent }));
        svg.appendChild(svgNode('line', { x1: 11.5, y1: 18, x2: 16.5, y2: 18, stroke: accent, 'stroke-width': 1.4 }));
    } else if (faction === 'NightElves') {
        // Crescent moon & leaf
        svg.appendChild(svgNode('path', {
            d: 'M17.5 7.5 A7 7 0 1 0 17.5 20.5 A5.2 5.2 0 1 1 17.5 7.5 Z',
            fill: accent,
        }));
        svg.appendChild(svgNode('circle', { cx: 18.5, cy: 14, r: 1.6, fill: '#f8fafc' }));
    } else {
        // Random diamond compass
        svg.appendChild(svgNode('polygon', {
            points: '14,6 21,14 14,22 7,14',
            fill: 'none', stroke: accent, 'stroke-width': 1.5, 'stroke-linejoin': 'round',
        }));
        svg.appendChild(svgNode('circle', { cx: 14, cy: 14, r: 2.2, fill: accent }));
    }

    return svg;
}

/** Procedural tactical map preview SVG reflecting each biome's real MapManager topology. */
function buildBiomePreviewSvg(
    biome: BiomeDefinition,
    mapSize: 'small' | 'medium' | 'large',
    startAtNight: boolean
): SVGSVGElement {
    const p = biome.terrainPalette;
    const svg = svgNode('svg', {
        viewBox: '0 0 200 132',
        width: '100%',
        height: '132',
        role: 'img',
        'aria-label': `Tactical terrain preview of ${biome.label}`,
    }, 'display:block;border-radius:6px;border:1px solid rgba(148,163,184,0.28);background:#0f172a;');

    // Base ground fill
    svg.appendChild(svgNode('rect', { x: 0, y: 0, width: 200, height: 132, fill: p.base }));

    // Biome-specific terrain features mirroring MapManager.ts
    if (biome.id === 'Temperate') {
        // Diagonal trade road + curved river + fords
        svg.appendChild(svgNode('path', {
            d: 'M0 102 Q70 86 112 58 T200 22',
            fill: 'none', stroke: p.water, 'stroke-width': 16, 'stroke-linecap': 'round',
        }));
        svg.appendChild(svgNode('line', {
            x1: 22, y1: 20, x2: 178, y2: 112,
            stroke: p.feature, 'stroke-width': 8, 'stroke-linecap': 'round',
        }));
        // Meadow patches
        svg.appendChild(svgNode('ellipse', { cx: 148, cy: 36, rx: 28, ry: 15, fill: p.secondary, opacity: 0.75 }));
        svg.appendChild(svgNode('ellipse', { cx: 48, cy: 96, rx: 30, ry: 16, fill: p.secondary, opacity: 0.75 }));
        // Ford markers
        svg.appendChild(svgNode('circle', { cx: 96, cy: 64, r: 6, fill: '#d6b789', stroke: '#e2e8f0', 'stroke-width': 1 }));
    } else if (biome.id === 'Desert') {
        // Sweeping sand ridges + central oasis ring
        svg.appendChild(svgNode('path', {
            d: 'M0 36 Q60 18 120 42 T200 32 L200 62 Q130 74 60 54 T0 68 Z',
            fill: p.secondary, opacity: 0.65,
        }));
        svg.appendChild(svgNode('path', {
            d: 'M0 94 Q75 80 140 104 T200 90 L200 132 L0 132 Z',
            fill: p.feature, opacity: 0.45,
        }));
        svg.appendChild(svgNode('circle', { cx: 100, cy: 66, r: 22, fill: '#3f7d3a', opacity: 0.72 }));
        svg.appendChild(svgNode('circle', { cx: 100, cy: 66, r: 12, fill: p.water }));
    } else if (biome.id === 'Snow') {
        // Glacial elevation plateaus & frost stream
        svg.appendChild(svgNode('polygon', {
            points: '52,18 128,12 142,44 64,46',
            fill: p.ridge, opacity: 0.85,
        }));
        svg.appendChild(svgNode('polygon', {
            points: '58,86 146,84 134,116 44,114',
            fill: p.ridge, opacity: 0.85,
        }));
        svg.appendChild(svgNode('path', {
            d: 'M16 118 Q98 68 184 14',
            fill: 'none', stroke: p.water, 'stroke-width': 10, 'stroke-dasharray': '14,6',
        }));
    } else if (biome.id === 'Blighted') {
        // Corrupted central basin + glowing necrotic veins
        svg.appendChild(svgNode('ellipse', { cx: 100, cy: 66, rx: 58, ry: 38, fill: p.secondary, opacity: 0.9 }));
        svg.appendChild(svgNode('ellipse', { cx: 100, cy: 66, rx: 32, ry: 22, fill: '#581c87', opacity: 0.75 }));
        svg.appendChild(svgNode('ellipse', { cx: 100, cy: 66, rx: 32, ry: 22, fill: 'none', stroke: '#c084fc', 'stroke-width': 1.2, 'stroke-dasharray': '4,3' }));
    } else if (biome.id === 'Highlands') {
        // Rock ring chokepoints with 4 tactical dirt passes
        svg.appendChild(svgNode('ellipse', {
            cx: 100, cy: 66, rx: 52, ry: 36,
            fill: 'none', stroke: '#1e293b', 'stroke-width': 16,
        }));
        svg.appendChild(svgNode('ellipse', {
            cx: 100, cy: 66, rx: 52, ry: 36,
            fill: 'none', stroke: p.ridge, 'stroke-width': 11, 'stroke-dasharray': '26,14',
        }));
        svg.appendChild(svgNode('line', { x1: 18, y1: 18, x2: 182, y2: 114, stroke: p.feature, 'stroke-width': 10 }));
        svg.appendChild(svgNode('line', { x1: 100, y1: 8, x2: 100, y2: 124, stroke: p.feature, 'stroke-width': 8 }));
        svg.appendChild(svgNode('line', { x1: 12, y1: 66, x2: 188, y2: 66, stroke: p.feature, 'stroke-width': 8 }));
    } else if (biome.id === 'Archipelago') {
        // Two diagonal landmasses + sea channel + center island + sandbar ford
        svg.appendChild(svgNode('polygon', { points: '0,0 116,0 0,94', fill: p.ridge }));
        svg.appendChild(svgNode('polygon', { points: '200,132 84,132 200,38', fill: p.ridge }));
        svg.appendChild(svgNode('line', { x1: 24, y1: 22, x2: 176, y2: 110, stroke: p.feature, 'stroke-width': 9, opacity: 0.85 }));
        svg.appendChild(svgNode('circle', { cx: 100, cy: 66, r: 20, fill: p.feature }));
        svg.appendChild(svgNode('circle', { cx: 100, cy: 66, r: 14, fill: p.ridge }));
    }

    // Subtle grid lines reflecting map size density
    const gridStep = mapSize === 'small' ? 40 : mapSize === 'large' ? 20 : 28;
    for (let gx = gridStep; gx < 200; gx += gridStep) {
        svg.appendChild(svgNode('line', { x1: gx, y1: 0, x2: gx, y2: 132, stroke: 'rgba(255,255,255,0.06)', 'stroke-width': 1 }));
    }
    for (let gy = gridStep; gy < 132; gy += gridStep) {
        svg.appendChild(svgNode('line', { x1: 0, y1: gy, x2: 200, y2: gy, stroke: 'rgba(255,255,255,0.06)', 'stroke-width': 1 }));
    }

    // Nightfall overlay preview if Start Under Nightfall is enabled
    if (startAtNight) {
        svg.appendChild(svgNode('rect', { x: 0, y: 0, width: 200, height: 132, fill: 'rgba(9,16,38,0.48)' }));
    }

    // Three Sacred Objective diamonds (Shrine, Supply Depot, Relic Tower)
    const objectives = [
        { x: 100, y: 66, color: '#f59e0b' },
        { x: 146, y: 34, color: '#c084fc' },
        { x: 54, y: 98, color: '#38bdf8' },
    ];
    for (const o of objectives) {
        svg.appendChild(svgNode('polygon', {
            points: `${o.x},${o.y - 5.5} ${o.x + 5.5},${o.y} ${o.x},${o.y + 5.5} ${o.x - 5.5},${o.y}`,
            fill: o.color, stroke: '#0f172a', 'stroke-width': 1.2,
        }));
    }

    // Player (NW) and Enemy (SE) Base markers
    const drawBase = (x: number, y: number, fill: string, label: string) => {
        svg.appendChild(svgNode('circle', { cx: x, cy: y, r: 9.5, fill, stroke: '#f8fafc', 'stroke-width': 1.6 }));
        const txt = svgNode('text', {
            x, y: y + 3.2, fill: '#ffffff', 'font-size': 8.5, 'font-weight': 700,
            'text-anchor': 'middle', 'font-family': 'system-ui, sans-serif',
        });
        txt.textContent = label;
        svg.appendChild(txt);
    };
    drawBase(26, 24, '#2563eb', 'P1');
    drawBase(174, 108, '#dc2626', 'AI');

    return svg;
}

export class SkirmishLobbyModal {
    private overlay: HTMLDivElement;
    private contentEl: HTMLDivElement;
    private game: Game;
    private onLaunchSkirmish: (config: ScenarioConfig) => void;
    private onResumeSavedMatch: (slotId: string) => void;
    private activeTab: 'skirmish' | 'saves' = 'skirmish';
    private statusMessage: string = '';
    private setup: CustomSkirmishSetup = createDefaultSetup();

    constructor(
        game: Game,
        onLaunchSkirmish: (config: ScenarioConfig) => void,
        onResumeSavedMatch: (slotId: string) => void
    ) {
        this.game = game;
        this.onLaunchSkirmish = onLaunchSkirmish;
        this.onResumeSavedMatch = onResumeSavedMatch;

        this.contentEl = h('div', {
            className: 'menu-content',
            style: [
                'max-width:1120px;width:95vw;max-height:90vh;overflow-y:auto;text-align:left;',
                'padding:20px 24px;box-sizing:border-box;font-variant-numeric:tabular-nums;',
                'background:linear-gradient(180deg,rgba(15,23,42,0.98),rgba(11,17,32,0.98));',
                'border:1px solid rgba(148,163,184,0.28);border-radius:10px;',
            ].join(''),
        });

        this.overlay = h('div', {
            id: 'skirmish-lobby-modal',
            className: 'overlay hidden',
            role: 'dialog',
            attrs: {
                'aria-modal': 'true',
                'aria-label': 'Custom Skirmish Lobby and Saved Matches',
            },
        }, this.contentEl);

        this.overlay.addEventListener('click', (e) => {
            if (e.target === this.overlay) this.close();
        });

        document.body.appendChild(this.overlay);
    }

    public isOpen(): boolean {
        return !this.overlay.classList.contains('hidden');
    }

    public open(tab: 'skirmish' | 'saves' = 'skirmish'): void {
        this.activeTab = tab;
        this.statusMessage = '';
        this.setup.aiPersonality = this.game.aiPersonality;
        this.setup.fowEnabled = this.game.fowEnabled;
        this.render();
        this.overlay.classList.remove('hidden');
    }

    public close(): void {
        this.overlay.classList.add('hidden');
    }

    private applyPreset(preset: SkirmishPreset): void {
        if (preset.playerFaction) this.setup.playerFaction = preset.playerFaction;
        if (preset.enemyFaction) this.setup.enemyFaction = preset.enemyFaction;
        this.setup.biome = preset.biome;
        this.setup.mapSize = preset.mapSize;
        this.setup.difficulty = preset.difficulty;
        this.setup.aiPersonality = preset.aiPersonality;
        this.setup.startResources = preset.startResources;
        this.setup.fowEnabled = preset.fowEnabled;
        this.setup.modifiers = {
            victoryMode: preset.modifiers.victoryMode ?? 'conquest',
            suddenDeath: Boolean(preset.modifiers.suddenDeath),
            heroFallDefeat: Boolean(preset.modifiers.heroFallDefeat),
            glassCannon: Boolean(preset.modifiers.glassCannon),
            noQuicksave: Boolean(preset.modifiers.noQuicksave),
            timeLimitSec: preset.modifiers.timeLimitSec ?? (preset.modifiers.victoryMode === 'timed_supremacy' ? DEFAULT_TIMED_LIMIT_SEC : 0),
            highResources: Boolean(preset.modifiers.highResources),
            startAtNight: Boolean(preset.modifiers.startAtNight),
            turboEconomy: Boolean(preset.modifiers.turboEconomy),
            customSeed: this.setup.modifiers.customSeed,
        };
        this.game.audio?.playUIClick();
        this.render();
    }

    private render(): void {
        const saves = listMatchSaves();

        const tabSkirmishBtn = h('button', {
            type: 'button',
            className: this.activeTab === 'skirmish' ? 'primary-btn' : 'secondary-btn',
            style: 'padding:8px 16px;font-size:0.84rem;white-space:nowrap;flex-shrink:0;',
            attrs: { 'aria-pressed': String(this.activeTab === 'skirmish') },
        }, 'Custom Skirmish');
        tabSkirmishBtn.addEventListener('click', () => {
            this.activeTab = 'skirmish';
            this.statusMessage = '';
            this.render();
        });

        const tabSavesBtn = h('button', {
            type: 'button',
            className: this.activeTab === 'saves' ? 'primary-btn' : 'secondary-btn',
            style: 'padding:8px 16px;font-size:0.84rem;white-space:nowrap;flex-shrink:0;',
            attrs: { 'aria-pressed': String(this.activeTab === 'saves') },
        }, `Saved Matches (${saves.length})`);
        tabSavesBtn.addEventListener('click', () => {
            this.activeTab = 'saves';
            this.statusMessage = '';
            this.render();
        });

        const closeBtn = h('button', {
            type: 'button',
            className: 'secondary-btn',
            style: 'padding:8px 14px;font-size:0.84rem;white-space:nowrap;flex-shrink:0;',
        }, 'Close');
        closeBtn.addEventListener('click', () => this.close());

        const header = h('div', {
            style: 'display:flex;justify-content:space-between;align-items:center;gap:14px;flex-wrap:wrap;padding-bottom:14px;border-bottom:1px solid rgba(148,163,184,0.22);margin-bottom:16px;',
        },
            h('div', null,
                h('h2', { style: 'margin:0;color:#fbbf24;font-size:1.35rem;letter-spacing:0.02em;font-weight:700;' },
                    this.activeTab === 'skirmish' ? 'Custom Skirmish Lobby' : 'Saved Battles'),
                h('div', { style: 'font-size:0.82rem;color:#94a3b8;margin-top:3px;' },
                    this.activeTab === 'skirmish'
                        ? 'Choose opposing dynasties, sculpt the battlefield biome, and customize victory and defeat rules.'
                        : 'Save an active battle to any slot or resume a saved campaign or skirmish.'),
            ),
            h('div', { style: 'display:flex;gap:8px;align-items:center;flex-wrap:wrap;' }, tabSkirmishBtn, tabSavesBtn, closeBtn),
        );

        const body = this.activeTab === 'skirmish'
            ? this.buildSkirmishTab()
            : this.buildSavesTab();

        this.contentEl.replaceChildren(header, body);
    }

    private sectionHeading(title: string, meta?: string): HTMLElement {
        return h('div', {
            style: 'display:flex;justify-content:space-between;align-items:baseline;gap:8px;margin-bottom:9px;',
        },
            h('h3', { style: 'margin:0;font-size:0.9rem;font-weight:700;color:#f8fafc;letter-spacing:0.01em;' }, title),
            meta ? h('span', { style: 'font-size:0.75rem;color:#94a3b8;' }, meta) : null,
        );
    }

    private buildSkirmishTab(): HTMLElement {
        const biomeDef = getBiomeDef(this.setup.biome);
        const victoryMode: SkirmishVictoryMode = this.setup.modifiers.victoryMode ?? 'conquest';
        const victoryDef = getVictoryModeDef(victoryMode);

        // --- Quick Presets Bar ---
        const presetButtons = SKIRMISH_PRESETS.map(preset => {
            const btn = h('button', {
                type: 'button',
                title: preset.summary,
                style: [
                    'padding:7px 12px;border-radius:6px;cursor:pointer;font-size:0.78rem;font-weight:600;',
                    'white-space:nowrap;flex-shrink:0;transition:background 0.14s ease,border-color 0.14s ease;',
                    'background:rgba(30,41,59,0.72);border:1px solid rgba(148,163,184,0.24);color:#e2e8f0;',
                ].join(''),
            }, preset.label);
            btn.addEventListener('click', () => this.applyPreset(preset));
            return btn;
        });

        const presetStrip = h('div', {
            style: 'display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;padding:9px 12px;border-radius:7px;background:rgba(30,41,59,0.45);border:1px solid rgba(148,163,184,0.18);',
        },
            h('span', { style: 'font-size:0.78rem;color:#94a3b8;font-weight:600;' }, 'Quick Rulesets'),
            h('div', { style: 'display:flex;gap:6px;flex-wrap:wrap;' }, ...presetButtons),
        );

        // --- 1. Faction Selection (Player vs Opponent) ---
        const buildFactionCard = (
            fac: FactionName | 'Random',
            selected: boolean,
            onClick: () => void,
            sideTone: string
        ) => {
            const isRand = fac === 'Random';
            const info = isRand ? null : FACTION_IDENTITIES[fac];
            const hero = isRand ? null : FACTION_HERO_TYPES[fac];
            const accent = isRand ? '#94a3b8' : info!.accentHex;

            const btn = h('button', {
                type: 'button',
                attrs: { 'aria-pressed': String(selected) },
                style: [
                    'text-align:left;padding:9px 10px;border-radius:7px;cursor:pointer;display:flex;align-items:flex-start;gap:9px;',
                    'transition:background 0.14s ease,border-color 0.14s ease;',
                    selected
                        ? `background:${sideTone};border:1.5px solid ${accent};color:#f8fafc;`
                        : 'background:rgba(15,23,42,0.78);border:1px solid rgba(148,163,184,0.2);color:#cbd5e1;',
                ].join(''),
            },
                buildFactionCrestSvg(fac, selected ? accent : '#64748b'),
                h('div', { style: 'min-width:0;flex:1;' },
                    h('div', { style: 'display:flex;justify-content:space-between;align-items:center;gap:6px;' },
                        h('strong', { style: `font-size:0.84rem;color:${selected ? '#f8fafc' : '#cbd5e1'};` }, isRand ? 'Random' : fac),
                        hero ? h('span', { style: 'font-size:0.7rem;color:#94a3b8;white-space:nowrap;' }, hero.heroName) : null,
                    ),
                    h('div', { style: 'font-size:0.71rem;color:#94a3b8;margin-top:2px;line-height:1.25;' },
                        isRand ? 'Roll any rival dynasty at launch' : info!.mechanicName),
                ),
            );
            btn.addEventListener('click', () => {
                this.game.audio?.playUIClick();
                onClick();
            });
            return btn;
        };

        const playerCards = FACTIONS.map(fac =>
            buildFactionCard(fac, this.setup.playerFaction === fac, () => {
                this.setup.playerFaction = fac;
                this.render();
            }, 'rgba(30,58,138,0.42)')
        );

        const enemyChoices: readonly (FactionName | 'Random')[] = [...FACTIONS, 'Random'];
        const enemyCards = enemyChoices.map(fac =>
            buildFactionCard(fac, this.setup.enemyFaction === fac, () => {
                this.setup.enemyFaction = fac;
                this.render();
            }, 'rgba(127,29,29,0.38)')
        );

        const swapSidesBtn = h('button', {
            type: 'button',
            className: 'secondary-btn',
            style: 'padding:4px 10px;font-size:0.74rem;white-space:nowrap;',
            disabled: this.setup.enemyFaction === 'Random',
            title: this.setup.enemyFaction === 'Random' ? 'Pick a specific opponent faction to swap sides' : 'Swap player and opponent dynasties',
        }, 'Swap Sides');
        swapSidesBtn.addEventListener('click', () => {
            if (this.setup.enemyFaction === 'Random') return;
            const prevPlayer = this.setup.playerFaction;
            this.setup.playerFaction = this.setup.enemyFaction;
            this.setup.enemyFaction = prevPlayer;
            this.game.audio?.playUIClick();
            this.render();
        });

        const pInfo = FACTION_IDENTITIES[this.setup.playerFaction];
        const eInfo = this.setup.enemyFaction === 'Random' ? null : FACTION_IDENTITIES[this.setup.enemyFaction];
        const factionCompareBar = h('div', {
            style: 'display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:10px;margin-top:10px;padding:10px 12px;border-radius:7px;background:rgba(15,23,42,0.72);border:1px solid rgba(148,163,184,0.18);',
        },
            h('div', null,
                h('div', { style: `font-size:0.76rem;font-weight:700;color:${pInfo.accentHex};` },
                    `You · ${pInfo.title} · Hero: ${FACTION_HERO_TYPES[this.setup.playerFaction].heroName}`),
                h('div', { style: 'font-size:0.74rem;color:#cbd5e1;margin-top:3px;line-height:1.35;' }, pInfo.summary),
            ),
            h('div', null,
                h('div', { style: `font-size:0.76rem;font-weight:700;color:${eInfo ? eInfo.accentHex : '#f87171'};` },
                    eInfo
                        ? `Opponent · ${eInfo.title} · Hero: ${FACTION_HERO_TYPES[eInfo.faction].heroName}`
                        : 'Opponent · Random Dynasty'),
                h('div', { style: 'font-size:0.74rem;color:#cbd5e1;margin-top:3px;line-height:1.35;' },
                    eInfo ? eInfo.summary : 'Opponent faction and starting hero are rolled when the battle launches.'),
            ),
        );

        const factionsSection = h('section', { style: 'padding-bottom:14px;border-bottom:1px solid rgba(148,163,184,0.16);' },
            h('div', { style: 'display:flex;justify-content:space-between;align-items:center;margin-bottom:9px;gap:8px;' },
                h('h3', { style: 'margin:0;font-size:0.9rem;font-weight:700;color:#f8fafc;' }, '1. Faction Matchup'),
                swapSidesBtn,
            ),
            h('div', { style: 'display:grid;grid-template-columns:repeat(auto-fit,minmax(250px,1fr));gap:12px;' },
                h('div', null,
                    h('div', { style: 'font-size:0.74rem;color:#93c5fd;font-weight:600;margin-bottom:6px;' }, 'Your Dynasty (Blue)'),
                    h('div', { style: 'display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px;' }, ...playerCards),
                ),
                h('div', null,
                    h('div', { style: 'font-size:0.74rem;color:#fca5a5;font-weight:600;margin-bottom:6px;' }, 'Opponent Dynasty (Red)'),
                    h('div', { style: 'display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px;' }, ...enemyCards),
                ),
            ),
            factionCompareBar,
        );

        // --- 2. Battlefield Biome Maps + Live Tactical Preview ---
        const biomeCards = SKIRMISH_BIOMES.map(b => {
            const active = this.setup.biome === b.id;
            const card = h('button', {
                type: 'button',
                attrs: { 'aria-pressed': String(active) },
                style: [
                    'text-align:left;padding:9px 10px;border-radius:7px;cursor:pointer;display:flex;align-items:flex-start;gap:9px;',
                    'transition:background 0.14s ease,border-color 0.14s ease;',
                    active
                        ? 'background:rgba(30,58,138,0.4);border:1.5px solid #fbbf24;color:#f8fafc;'
                        : 'background:rgba(15,23,42,0.78);border:1px solid rgba(148,163,184,0.2);color:#cbd5e1;',
                ].join(''),
            },
                h('span', {
                    style: `width:13px;height:13px;border-radius:3px;background:${b.swatch};flex-shrink:0;margin-top:2px;border:1px solid rgba(255,255,255,0.3);`,
                }),
                h('div', { style: 'min-width:0;' },
                    h('div', { style: 'font-size:0.81rem;font-weight:700;color:#f8fafc;' }, b.label),
                    h('div', { style: 'font-size:0.7rem;color:#94a3b8;margin-top:1px;' }, b.regionTag),
                ),
            );
            card.addEventListener('click', () => {
                this.setup.biome = b.id;
                this.game.audio?.playUIClick();
                this.render();
            });
            return card;
        });

        const mapSizeButtons = (['small', 'medium', 'large'] as const).map(sz => {
            const active = this.setup.mapSize === sz;
            const btn = h('button', {
                type: 'button',
                attrs: { 'aria-pressed': String(active) },
                style: [
                    'flex:1;padding:6px 8px;border-radius:5px;cursor:pointer;font-size:0.76rem;font-weight:600;white-space:nowrap;',
                    active
                        ? 'background:rgba(37,99,235,0.35);border:1px solid #60a5fa;color:#f8fafc;'
                        : 'background:rgba(15,23,42,0.8);border:1px solid rgba(148,163,184,0.2);color:#94a3b8;',
                ].join(''),
            }, MAP_SIZES[sz].shortLabel);
            btn.addEventListener('click', () => {
                this.setup.mapSize = sz;
                this.game.audio?.playUIClick();
                this.render();
            });
            return btn;
        });

        const seedInput = h('input', {
            type: 'text',
            attrs: { placeholder: 'Random seed', 'aria-label': 'Custom map seed' },
            style: 'flex:1;min-width:0;padding:5px 8px;border-radius:5px;background:#0f172a;border:1px solid rgba(148,163,184,0.25);color:#f8fafc;font-size:0.76rem;font-family:monospace;',
        });
        seedInput.value = this.setup.modifiers.customSeed ? String(this.setup.modifiers.customSeed) : '';
        seedInput.addEventListener('input', () => {
            const parsed = Number.parseInt(seedInput.value.replace(/[^0-9]/g, ''), 10);
            this.setup.modifiers.customSeed = Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
        });

        const randSeedBtn = h('button', {
            type: 'button',
            className: 'secondary-btn',
            style: 'padding:5px 9px;font-size:0.73rem;white-space:nowrap;',
        }, 'Roll Seed');
        randSeedBtn.addEventListener('click', () => {
            this.setup.modifiers.customSeed = Math.floor(100000 + Math.random() * 899999);
            this.game.audio?.playUIClick();
            this.render();
        });

        const biomePreviewCard = h('div', {
            style: 'display:flex;flex-direction:column;gap:8px;padding:10px;border-radius:7px;background:rgba(15,23,42,0.75);border:1px solid rgba(148,163,184,0.2);',
        },
            buildBiomePreviewSvg(biomeDef, this.setup.mapSize, Boolean(this.setup.modifiers.startAtNight)),
            h('div', null,
                h('div', { style: 'font-size:0.8rem;font-weight:700;color:#fbbf24;' }, `${biomeDef.label} · ${MAP_SIZES[this.setup.mapSize].label}`),
                h('div', { style: 'font-size:0.73rem;color:#cbd5e1;margin-top:2px;line-height:1.35;' }, biomeDef.tacticalNote),
            ),
            h('div', { style: 'display:flex;gap:5px;' }, ...mapSizeButtons),
            h('div', { style: 'display:flex;gap:6px;align-items:center;' }, seedInput, randSeedBtn),
        );

        const biomeSection = h('section', { style: 'padding-bottom:14px;border-bottom:1px solid rgba(148,163,184,0.16);' },
            this.sectionHeading('2. Battlefield Biome Map', '6 terrain layouts · symmetric spawns'),
            h('div', { style: 'display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:12px;align-items:stretch;' },
                h('div', { style: 'display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px;align-content:start;' }, ...biomeCards),
                biomePreviewCard,
            ),
        );

        // --- 3. Win Conditions & Loss/Match Modifiers ---
        const victoryCards = VICTORY_MODES.map(mode => {
            const active = victoryMode === mode.id;
            const card = h('button', {
                type: 'button',
                attrs: { 'aria-pressed': String(active) },
                style: [
                    'text-align:left;padding:9px 11px;border-radius:7px;cursor:pointer;display:flex;flex-direction:column;gap:4px;',
                    'transition:background 0.14s ease,border-color 0.14s ease;',
                    active
                        ? 'background:rgba(30,58,138,0.44);border:1.5px solid #fbbf24;color:#f8fafc;'
                        : 'background:rgba(15,23,42,0.78);border:1px solid rgba(148,163,184,0.2);color:#cbd5e1;',
                ].join(''),
            },
                h('div', { style: 'display:flex;justify-content:space-between;align-items:center;gap:6px;' },
                    h('strong', { style: `font-size:0.82rem;color:${active ? '#fbbf24' : '#f8fafc'};` }, mode.label),
                    active ? h('span', { style: 'font-size:0.7rem;color:#93c5fd;font-weight:600;' }, 'Active') : null,
                ),
                h('div', { style: 'font-size:0.72rem;color:#cbd5e1;line-height:1.3;' }, `Win: ${mode.winRule}`),
                h('div', { style: 'font-size:0.7rem;color:#94a3b8;line-height:1.25;' }, `Loss: ${mode.lossRule}`),
            );
            card.addEventListener('click', () => {
                this.setup.modifiers.victoryMode = mode.id;
                if (mode.id === 'timed_supremacy' && (!this.setup.modifiers.timeLimitSec || this.setup.modifiers.timeLimitSec <= 0)) {
                    this.setup.modifiers.timeLimitSec = DEFAULT_TIMED_LIMIT_SEC;
                }
                this.game.audio?.playUIClick();
                this.render();
            });
            return card;
        });

        const makeModifierCard = (
            label: string,
            categoryLabel: string,
            desc: string,
            checked: boolean,
            isLossRule: boolean,
            onToggle: (val: boolean) => void
        ) => {
            const activeBorder = isLossRule ? '#f87171' : '#38bdf8';
            const activeBg = isLossRule ? 'rgba(127,29,29,0.34)' : 'rgba(14,116,144,0.28)';
            const btn = h('button', {
                type: 'button',
                attrs: { 'aria-pressed': String(checked) },
                style: [
                    'text-align:left;padding:9px 11px;border-radius:7px;cursor:pointer;display:flex;flex-direction:column;gap:3px;',
                    'transition:background 0.14s ease,border-color 0.14s ease;',
                    checked
                        ? `background:${activeBg};border:1.5px solid ${activeBorder};color:#f8fafc;`
                        : 'background:rgba(15,23,42,0.72);border:1px solid rgba(148,163,184,0.2);color:#cbd5e1;',
                ].join(''),
            },
                h('div', { style: 'display:flex;justify-content:space-between;align-items:center;gap:8px;' },
                    h('strong', { style: 'font-size:0.8rem;color:#f8fafc;' }, label),
                    h('span', {
                        style: `font-size:0.71rem;font-weight:600;white-space:nowrap;color:${checked ? (isLossRule ? '#fca5a5' : '#7dd3fc') : '#64748b'};`,
                    }, checked ? `${categoryLabel} · On` : `${categoryLabel} · Off`),
                ),
                h('div', { style: 'font-size:0.72rem;color:#94a3b8;line-height:1.3;' }, desc),
            );
            btn.addEventListener('click', () => {
                this.game.audio?.playUIClick();
                onToggle(!checked);
                this.render();
            });
            return btn;
        };

        const modifierCards = [
            ...SKIRMISH_MODIFIER_DEFS.map(def =>
                makeModifierCard(
                    def.label,
                    def.categoryLabel,
                    def.desc,
                    Boolean(this.setup.modifiers[def.key]),
                    def.category === 'loss',
                    (val) => {
                        (this.setup.modifiers as Record<string, unknown>)[def.key] = val;
                    }
                )
            ),
            makeModifierCard(
                'Fog of War',
                'Vision',
                'Shrouds unexplored map territory and enemy troop movements until scouted.',
                this.setup.fowEnabled,
                false,
                (val) => {
                    this.setup.fowEnabled = val;
                }
            ),
        ];

        const rulesSection = h('section', null,
            this.sectionHeading('3. Victory Condition', 'Choose how the match is won'),
            h('div', { style: 'display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:8px;margin-bottom:14px;' }, ...victoryCards),
            this.sectionHeading('4. Loss & Match Modifiers', 'Stackable defeat risks and battlefield mutators'),
            h('div', { style: 'display:grid;grid-template-columns:repeat(auto-fit,minmax(215px,1fr));gap:8px;' }, ...modifierCards),
        );

        const leftColumn = h('div', { style: 'display:flex;flex-direction:column;gap:14px;min-width:0;' },
            factionsSection,
            biomeSection,
            rulesSection,
        );

        // --- Right Column: AI Commander, Economy & Live Match Briefing ---
        const diffButtons = (['Easy', 'Medium', 'Hard', 'Brutal'] as const).map(d => {
            const active = this.setup.difficulty === d;
            const btn = h('button', {
                type: 'button',
                attrs: { 'aria-pressed': String(active) },
                style: [
                    'flex:1;padding:7px 6px;border-radius:5px;cursor:pointer;font-size:0.78rem;font-weight:600;white-space:nowrap;',
                    active
                        ? 'background:rgba(245,158,11,0.24);border:1px solid #fbbf24;color:#fef3c7;'
                        : 'background:rgba(15,23,42,0.85);border:1px solid rgba(148,163,184,0.22);color:#94a3b8;',
                ].join(''),
            }, d);
            btn.addEventListener('click', () => {
                this.setup.difficulty = d;
                this.game.audio?.playUIClick();
                this.render();
            });
            return btn;
        });

        const personalityButtons = (['balanced', 'rusher', 'boomer', 'turtle'] as AIPersonalityId[]).map(pid => {
            const prof = AI_PERSONALITY_PROFILES[pid];
            const active = this.setup.aiPersonality === pid;
            const btn = h('button', {
                type: 'button',
                attrs: { 'aria-pressed': String(active) },
                style: [
                    'text-align:left;padding:7px 9px;border-radius:5px;cursor:pointer;',
                    active
                        ? 'background:rgba(37,99,235,0.32);border:1px solid #60a5fa;color:#f8fafc;'
                        : 'background:rgba(15,23,42,0.82);border:1px solid rgba(148,163,184,0.2);color:#94a3b8;',
                ].join(''),
            },
                h('div', { style: 'font-size:0.78rem;font-weight:700;' }, prof.label),
                h('div', { style: 'font-size:0.69rem;color:#94a3b8;margin-top:1px;line-height:1.2;' }, prof.shortDesc),
            );
            btn.addEventListener('click', () => {
                this.setup.aiPersonality = pid;
                this.game.audio?.playUIClick();
                this.render();
            });
            return btn;
        });

        const econButtons = (['standard', 'rich', 'deathmatch'] as const).map(ek => {
            const active = this.setup.startResources === ek;
            const preset = START_RESOURCE_PRESETS[ek];
            const btn = h('button', {
                type: 'button',
                attrs: { 'aria-pressed': String(active) },
                style: [
                    'flex:1;padding:7px 8px;border-radius:5px;cursor:pointer;text-align:left;',
                    active
                        ? 'background:rgba(16,185,129,0.22);border:1px solid #34d399;color:#f8fafc;'
                        : 'background:rgba(15,23,42,0.85);border:1px solid rgba(148,163,184,0.2);color:#94a3b8;',
                ].join(''),
            },
                h('div', { style: 'font-size:0.78rem;font-weight:700;' }, preset.label),
                h('div', { style: 'font-size:0.68rem;color:#94a3b8;margin-top:2px;' }, preset.shortLabel),
            );
            btn.addEventListener('click', () => {
                this.setup.startResources = ek;
                this.game.audio?.playUIClick();
                this.render();
            });
            return btn;
        });

        const timeSelect = h('select', {
            className: 'ai-personality-select',
            style: 'width:100%;padding:7px 9px;font-size:0.8rem;',
            attrs: { 'aria-label': 'Optional match time limit' },
        },
            ...TIME_LIMIT_OPTIONS.map(opt =>
                h('option', { value: String(opt.seconds) }, opt.label)
            ),
        );
        const effectiveTimeVal = victoryMode === 'timed_supremacy'
            ? (this.setup.modifiers.timeLimitSec || DEFAULT_TIMED_LIMIT_SEC)
            : (this.setup.modifiers.timeLimitSec || 0);
        timeSelect.value = String(effectiveTimeVal);
        timeSelect.addEventListener('change', () => {
            const sec = Number.parseInt(timeSelect.value, 10) || 0;
            this.setup.modifiers.timeLimitSec = victoryMode === 'timed_supremacy' && sec === 0 ? DEFAULT_TIMED_LIMIT_SEC : sec;
            this.render();
        });

        // Live Match Contract Summary
        const turboMult = this.setup.modifiers.turboEconomy ? 1.5 : 1;
        const baseRes = START_RESOURCE_PRESETS[this.setup.startResources];
        const activeModLabels = describeActiveModifiers(this.setup.modifiers);

        const summaryRow = (k: string, v: string, valueColor = '#f8fafc') =>
            h('div', { style: 'display:flex;justify-content:space-between;align-items:baseline;gap:10px;padding:5px 0;border-bottom:1px solid rgba(148,163,184,0.12);font-size:0.78rem;' },
                h('span', { style: 'color:#94a3b8;white-space:nowrap;' }, k),
                h('span', { style: `color:${valueColor};font-weight:600;text-align:right;` }, v),
            );

        const lossConditionsText: string[] = [];
        if (victoryMode === 'annihilation') lossConditionsText.push('Lose all structures');
        else if (victoryMode === 'regicide') lossConditionsText.push('Hero falls');
        else lossConditionsText.push(this.setup.modifiers.suddenDeath ? 'Lose any Town Hall' : 'Lose all Town Halls');
        if (this.setup.modifiers.heroFallDefeat && victoryMode !== 'regicide') lossConditionsText.push('Hero falls');
        if (this.setup.modifiers.noQuicksave) lossConditionsText.push('No saves');

        const resetBtn = h('button', {
            type: 'button',
            className: 'secondary-btn',
            style: 'padding:10px 14px;font-size:0.84rem;white-space:nowrap;',
        }, 'Reset Defaults');
        resetBtn.addEventListener('click', () => {
            this.setup = createDefaultSetup();
            this.game.audio?.playUIClick();
            this.render();
        });

        const launchBtn = h('button', {
            type: 'button',
            className: 'primary-btn',
            style: 'flex:1;padding:11px 20px;font-size:0.92rem;font-weight:700;background:#2563eb;white-space:nowrap;',
        }, 'Launch Skirmish');
        launchBtn.addEventListener('click', () => {
            const config = buildCustomSkirmishScenario(this.setup);
            this.game.audio?.playUIClick();
            this.close();
            this.onLaunchSkirmish(config);
        });

        const rightColumn = h('aside', {
            style: 'display:flex;flex-direction:column;gap:14px;padding:14px 16px;border-radius:8px;background:rgba(15,23,42,0.88);border:1px solid rgba(148,163,184,0.24);align-self:start;',
        },
            h('div', null,
                h('div', { style: 'font-size:0.84rem;font-weight:700;color:#f8fafc;margin-bottom:7px;' }, 'AI Difficulty'),
                h('div', { style: 'display:flex;gap:6px;' }, ...diffButtons),
            ),
            h('div', null,
                h('div', { style: 'font-size:0.84rem;font-weight:700;color:#f8fafc;margin-bottom:7px;' }, 'AI Strategic Doctrine'),
                h('div', { style: 'display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;' }, ...personalityButtons),
            ),
            h('div', null,
                h('div', { style: 'font-size:0.84rem;font-weight:700;color:#f8fafc;margin-bottom:7px;' }, 'Starting Economy'),
                h('div', { style: 'display:flex;gap:6px;' }, ...econButtons),
            ),
            h('div', null,
                h('label', { style: 'display:block;font-size:0.8rem;font-weight:700;color:#f8fafc;margin-bottom:5px;' }, 'Score Time Limit'),
                timeSelect,
            ),
            h('div', { style: 'padding-top:8px;border-top:1px solid rgba(148,163,184,0.2);' },
                h('div', { style: 'font-size:0.84rem;font-weight:700;color:#fbbf24;margin-bottom:6px;' }, 'Match Summary'),
                summaryRow('Matchup', `${this.setup.playerFaction} vs ${this.setup.enemyFaction}`),
                summaryRow('Biome', `${biomeDef.label} · ${MAP_SIZES[this.setup.mapSize].shortLabel}`),
                summaryRow('Victory Rule', victoryDef.label, '#93c5fd'),
                summaryRow('Defeat Rule', lossConditionsText.join(' · '), '#fca5a5'),
                summaryRow('Treasury', `${Math.round(baseRes.gold * turboMult)}g · ${Math.round(baseRes.wood * turboMult)}w · ${Math.round(baseRes.stone * turboMult)}s`),
                summaryRow('Modifiers', activeModLabels.length > 0 ? activeModLabels.join(' · ') : 'Standard rules', activeModLabels.length > 0 ? '#fde68a' : '#94a3b8'),
                summaryRow('Fog of War', this.setup.fowEnabled ? 'Enabled' : 'Revealed'),
            ),
            h('div', { style: 'display:flex;gap:8px;align-items:center;padding-top:6px;' },
                resetBtn,
                launchBtn,
            ),
        );

        const mainSplit = h('div', {
            style: 'display:grid;grid-template-columns:repeat(auto-fit,minmax(310px,1fr));gap:18px;align-items:start;',
        }, leftColumn, rightColumn);

        // Give the left setup workspace wider share on desktop viewports
        if (typeof window !== 'undefined' && window.innerWidth >= 900) {
            mainSplit.style.gridTemplateColumns = 'minmax(0, 1.62fr) minmax(300px, 1fr)';
        }

        return h('div', { style: 'display:flex;flex-direction:column;gap:14px;' },
            presetStrip,
            mainSplit,
        );
    }

    private buildSavesTab(): HTMLElement {
        const saves = listMatchSaves();
        const children: (HTMLElement | null)[] = [];
        const ironmanActive = Boolean(this.game.currentScenario?.modifiers?.noQuicksave);

        if (this.game.isPlaying && this.game.currentScenario) {
            if (ironmanActive) {
                children.push(
                    h('div', {
                        style: 'padding:12px 14px;border-radius:8px;background:rgba(127,29,29,0.28);border:1px solid rgba(248,113,113,0.45);color:#fecaca;font-size:0.84rem;',
                    }, `Ironman Honor is active for ${this.game.currentScenario.name}. Mid-match saving and F5 Quicksave are disabled until the match concludes.`)
                );
            } else {
                const labelInput = h('input', {
                    type: 'text',
                    attrs: { placeholder: `${this.game.currentScenario.name || 'Battle'} (${formatSaveClock(this.game.gameTime)})` },
                    style: 'flex:1;min-width:190px;padding:8px 10px;border-radius:6px;background:#0f172a;border:1px solid #334155;color:#f8fafc;font-size:0.84rem;',
                });

                const quickBtn = h('button', {
                    type: 'button',
                    className: 'secondary-btn',
                    style: 'padding:8px 14px;font-size:0.82rem;white-space:nowrap;',
                }, 'Quicksave (F5)');
                quickBtn.addEventListener('click', () => {
                    const ok = this.game.saveCurrentMatch(QUICKSAVE_SLOT_ID, labelInput.value || 'Quicksave');
                    this.statusMessage = ok ? 'Quicksave stored.' : 'Could not save match (storage full).';
                    this.render();
                });

                const newSlotBtn = h('button', {
                    type: 'button',
                    className: 'primary-btn',
                    style: 'padding:8px 16px;font-size:0.82rem;white-space:nowrap;background:#10b981;',
                }, 'Save New Slot');
                newSlotBtn.addEventListener('click', () => {
                    const slotId = `slot-${Date.now()}`;
                    const ok = this.game.saveCurrentMatch(slotId, labelInput.value || `${this.game.playerFaction} vs ${this.game.aiFaction}`);
                    this.statusMessage = ok ? 'Saved to new slot.' : 'Could not save match (storage full).';
                    this.render();
                });

                children.push(
                    h('div', {
                        style: 'padding:12px 14px;border-radius:8px;background:rgba(15,23,42,0.82);border:1px solid rgba(56,189,248,0.32);display:flex;flex-direction:column;gap:8px;',
                    },
                        h('div', { style: 'font-size:0.8rem;font-weight:700;color:#38bdf8;' },
                            `Active Match · ${this.game.currentScenario.name} · ${formatSaveClock(this.game.gameTime)}`),
                        h('div', { style: 'display:flex;gap:8px;flex-wrap:wrap;align-items:center;' }, labelInput, quickBtn, newSlotBtn),
                    )
                );
            }
        }

        if (this.statusMessage) {
            children.push(
                h('div', {
                    style: 'padding:7px 12px;border-radius:6px;background:rgba(16,185,129,0.16);border:1px solid rgba(16,185,129,0.45);color:#a7f3d0;font-size:0.82rem;',
                }, this.statusMessage)
            );
        }

        if (saves.length === 0) {
            children.push(
                h('div', {
                    style: 'padding:28px 16px;text-align:center;color:#94a3b8;font-size:0.88rem;border:1px dashed rgba(148,163,184,0.28);border-radius:8px;',
                }, 'No saved battles yet. Start a skirmish or campaign mission and press F5 or open Save & Load from the Pause menu.')
            );
        } else {
            const listRows = saves.map(meta => {
                const loadBtn = h('button', {
                    type: 'button',
                    className: 'primary-btn',
                    style: 'padding:6px 14px;font-size:0.8rem;background:#2563eb;white-space:nowrap;',
                }, 'Resume');
                loadBtn.addEventListener('click', () => {
                    this.game.audio?.playUIClick();
                    this.close();
                    this.onResumeSavedMatch(meta.slotId);
                });

                const delBtn = h('button', {
                    type: 'button',
                    className: 'secondary-btn',
                    style: 'padding:6px 10px;font-size:0.78rem;color:#fca5a5;border-color:rgba(248,113,113,0.35);white-space:nowrap;',
                }, 'Delete');
                delBtn.addEventListener('click', () => {
                    deleteMatchSave(meta.slotId);
                    this.statusMessage = `Deleted "${meta.label}".`;
                    this.render();
                });

                const when = new Date(meta.savedAt).toLocaleString(undefined, {
                    month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
                });

                return h('div', {
                    style: 'display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;padding:11px 14px;border-radius:8px;background:rgba(15,23,42,0.78);border:1px solid rgba(148,163,184,0.2);',
                },
                    h('div', null,
                        h('div', { style: 'display:flex;align-items:center;gap:8px;flex-wrap:wrap;' },
                            h('strong', { style: 'color:#f8fafc;font-size:0.9rem;' }, meta.label),
                            meta.slotId === QUICKSAVE_SLOT_ID
                                ? h('span', { style: 'font-size:0.72rem;color:#fbbf24;font-weight:600;' }, '· Quicksave')
                                : null,
                        ),
                        h('div', { style: 'font-size:0.77rem;color:#94a3b8;margin-top:3px;' },
                            `${meta.playerFaction} vs ${meta.aiFaction} · ${meta.biome} · ${meta.aiDifficulty} · Clock ${formatSaveClock(meta.gameTime)} · ${meta.entityCount} units · Saved ${when}`),
                    ),
                    h('div', { style: 'display:flex;gap:8px;align-items:center;' }, loadBtn, delBtn),
                );
            });
            children.push(h('div', { style: 'display:flex;flex-direction:column;gap:8px;' }, ...listRows));
        }

        return h('div', { style: 'display:flex;flex-direction:column;gap:12px;' }, ...children);
    }
}
