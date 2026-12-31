import { h } from '../dom';
import {
    ActiveEntities,
    ComponentMask,
    Faction,
    GlobalCelestialState,
    Masks,
    Selected,
    Transform,
} from '../../ecs/Components';
import type { WeatherType, ForecastTimelineSlot } from '../../weather/WeatherManager';
import {
    computeEnvironmentModifiers,
    type ComputedEnvironmentModifiers,
    type TacticalModifierChip,
} from '../../weather/WeatherModifiers';
import {
    computeTerrainTileModifiers,
    type TerrainTacticalModifiers,
} from '../../map/TerrainTactics';
import { TileType } from '../../map/MapGenerator';

export interface WeatherStripGameAdapter {
    playerFaction: string;
    localPlayerIndex?: number;
    cols: number;
    rows: number;
    darkness?: number;
    mapManager: {
        grid?: TileType[][];
        isWaterFrozen: boolean;
        getElevationAt?: (x: number, y: number) => number;
    };
    weatherManager: {
        currentWeather: WeatherType;
        durationRemaining: number;
        weatherTimer: number;
        isThawWarning: boolean;
        getForecastTimeline(): [ForecastTimelineSlot, ForecastTimelineSlot, ForecastTimelineSlot];
    };
}

export interface WeatherForecastStripSnapshot {
    timeline: [ForecastTimelineSlot, ForecastTimelineSlot, ForecastTimelineSlot];
    env: ComputedEnvironmentModifiers;
    phasePct: number;
    isThawWarning: boolean;
    selectedTerrain: TerrainTacticalModifiers | null;
}

export interface WeatherForecastStripHUDOptions {
    container?: HTMLElement;
    onOpenAlmanac?: () => void;
}

const WEATHER_GLYPHS: Record<WeatherType, string> = {
    Clear: '☀',
    Rain: '🌧',
    Blizzard: '❄',
    Sandstorm: '🌪',
    Thunderstorm: '⚡',
};

const SEASON_GLYPHS: Record<string, string> = {
    Spring: '🌱',
    Summer: '☀',
    Autumn: '🍂',
    Winter: '❄',
};

function formatEta(secs: number): string {
    const s = Math.max(0, Math.ceil(secs));
    if (s < 60) return `${s}s`;
    const m = Math.floor(s / 60);
    const rem = s % 60;
    return `${m}m${rem < 10 ? '0' : ''}${rem}s`;
}

/**
 * Inspects the first selected friendly unit's tile & elevation to surface live terrain footing.
 */
export function sampleSelectedUnitTerrain(game: WeatherStripGameAdapter): TerrainTacticalModifiers | null {
    const grid = game.mapManager?.grid;
    if (!grid || grid.length === 0) return null;
    const localFac = game.localPlayerIndex ?? 0;

    const count = ActiveEntities.count;
    const dense = ActiveEntities.dense;
    for (let k = 0; k < count; k++) {
        const id = dense[k];
        if (Selected[id] !== 1) continue;
        if ((Masks[id] & ComponentMask.Transform) === 0) continue;
        if (Faction[id] !== localFac) continue;

        const wx = Transform.x[id];
        const wy = Transform.y[id];
        const col = Math.max(0, Math.min((game.cols || grid.length) - 1, Math.floor(wx / 20)));
        const row = Math.max(0, Math.min((game.rows || (grid[0]?.length ?? 1)) - 1, Math.floor(wy / 20)));
        const tile = grid[col]?.[row] ?? TileType.Grass;
        const elev = game.mapManager.getElevationAt ? game.mapManager.getElevationAt(wx, wy) : 1;
        return computeTerrainTileModifiers(tile, elev, game.mapManager.isWaterFrozen, game.playerFaction);
    }
    return null;
}

/**
 * Builds an immutable snapshot for the Live Weather & Day-Night Forecast Strip HUD.
 */
export function collectWeatherForecastStripSnapshot(game: WeatherStripGameAdapter): WeatherForecastStripSnapshot {
    const timeline = game.weatherManager.getForecastTimeline();
    const isDay = GlobalCelestialState.isDay;
    const timeOfDay = GlobalCelestialState.timeOfDay;
    const tInPhase = isDay ? timeOfDay : (timeOfDay - 120);
    const phasePct = Math.max(0, Math.min(100, (tInPhase / 120) * 100));

    const env = computeEnvironmentModifiers({
        weather: game.weatherManager.currentWeather,
        timeOfDay,
        dayCount: GlobalCelestialState.dayCount,
        isDay,
        season: GlobalCelestialState.currentSeason,
        celestialEvent: GlobalCelestialState.currentEvent,
        darkness: game.darkness ?? (isDay ? 0 : 0.45),
        isWaterFrozen: Boolean(game.mapManager?.isWaterFrozen),
        isThawWarning: Boolean(game.weatherManager.isThawWarning),
        playerFaction: game.playerFaction,
    });

    return {
        timeline,
        env,
        phasePct,
        isThawWarning: Boolean(game.weatherManager.isThawWarning),
        selectedTerrain: sampleSelectedUnitTerrain(game),
    };
}

/**
 * Compact, live battlefield Weather Forecast & Tactical Modifiers HUD Strip.
 * Surfaces the 3-front weather timeline (Now -> Next -> Outlook), Day/Night phase,
 * active combat/vision/movement modifiers, and selected-unit terrain footing.
 * Pure DOM construction via h() — zero innerHTML sinks.
 */
export class WeatherForecastStripHUD {
    public readonly rootEl: HTMLElement;
    private readonly options: WeatherForecastStripHUDOptions;
    private isVisible: boolean = false;
    private isCollapsed: boolean = false;
    private lastSignature: string = '';

    private phaseTextEl: HTMLElement;
    private phaseFillEl: HTMLElement;
    private seasonEl: HTMLElement;
    private timelineRowEl: HTMLElement;
    private modifiersRowEl: HTMLElement;
    private collapseBtn: HTMLButtonElement;
    private detailsWrapEl: HTMLElement;

    constructor(options: WeatherForecastStripHUDOptions = {}) {
        this.options = options;

        this.phaseTextEl = h('span', { className: 'wf-phase-label' }, 'Day 1 · Morning');
        this.phaseFillEl = h('div', { className: 'wf-phase-fill', style: 'width: 25%;' });
        this.seasonEl = h('span', { className: 'wf-season-tag' }, '🌱 Spring');

        const phaseBox = h('div', { className: 'wf-phase-block' },
            h('div', { className: 'wf-phase-top' },
                this.phaseTextEl,
                this.seasonEl,
            ),
            h('div', { className: 'wf-phase-track', title: 'Day / Night cycle progression' },
                this.phaseFillEl,
            ),
        );

        this.timelineRowEl = h('button', {
            type: 'button',
            className: 'wf-timeline-btn',
            title: 'Click to open full Battlefield Climate Almanac',
            attrs: { 'aria-label': 'Open Battlefield Climate Almanac' },
            onClick: () => this.options.onOpenAlmanac?.(),
        });

        this.modifiersRowEl = h('div', {
            className: 'wf-modifiers-row',
            role: 'list',
            attrs: { 'aria-label': 'Active weather, celestial, and terrain modifiers' },
        });

        this.collapseBtn = h('button', {
            type: 'button',
            className: 'wf-collapse-btn',
            title: 'Collapse or expand tactical forecast modifiers',
            onClick: () => this.setCollapsed(!this.isCollapsed),
        }, 'Hide') as HTMLButtonElement;

        const topRow = h('div', { className: 'wf-top-row' },
            phaseBox,
            this.timelineRowEl,
            this.collapseBtn,
        );

        this.detailsWrapEl = h('div', { className: 'wf-details-wrap' },
            this.modifiersRowEl,
        );

        this.rootEl = h('div', {
            id: 'weather-forecast-strip-hud',
            className: 'wf-strip-hud hidden',
            role: 'region',
            attrs: { 'aria-label': 'Live Weather Forecast and Tactical Modifiers' },
        }, topRow, this.detailsWrapEl);

        const parent = options.container || (typeof document !== 'undefined' ? document.body : null);
        if (parent) {
            parent.appendChild(this.rootEl);
        }
    }

    public setVisible(visible: boolean): void {
        if (this.isVisible === visible) return;
        this.isVisible = visible;
        if (visible) this.rootEl.classList.remove('hidden');
        else this.rootEl.classList.add('hidden');
    }

    public setCollapsed(collapsed: boolean): void {
        this.isCollapsed = collapsed;
        if (collapsed) {
            this.detailsWrapEl.classList.add('hidden');
            this.collapseBtn.textContent = 'Mods';
        } else {
            this.detailsWrapEl.classList.remove('hidden');
            this.collapseBtn.textContent = 'Hide';
        }
    }

    public getCollapsed(): boolean {
        return this.isCollapsed;
    }

    public update(snapshot: WeatherForecastStripSnapshot): void {
        const [now, next, outlook] = snapshot.timeline;
        const env = snapshot.env;

        // Avoid redundant DOM churn if nothing visible changed
        const terrainKey = snapshot.selectedTerrain ? snapshot.selectedTerrain.shortBadge : '';
        const chipKey = env.chips.map((c) => `${c.id}:${c.value}`).join('|');
        const sig = `${now.weather}:${now.durationSecs}:${next.weather}:${outlook.weather}:${env.dayCount}:${env.phase}:${env.season}:${env.celestialEvent}:${snapshot.isThawWarning}:${Math.round(snapshot.phasePct / 2)}:${chipKey}:${terrainKey}`;
        if (sig === this.lastSignature) return;
        this.lastSignature = sig;

        // 1. Day/Night + Season + Celestial Event status
        const celGlyph = env.celestialEvent === 'BloodMoon'
            ? '🩸 Blood Moon'
            : env.celestialEvent === 'SolarEclipse'
                ? '🌑 Eclipse'
                : env.celestialEvent === 'LunarConjunction'
                    ? '✨ Conjunction'
                    : `${env.isDay ? '☀' : '☾'} Day ${env.dayCount} · ${env.phaseLabel}`;
        this.phaseTextEl.textContent = celGlyph;
        this.phaseTextEl.classList.toggle('is-night', !env.isDay && env.celestialEvent === 'None');
        this.phaseTextEl.classList.toggle('is-event', env.celestialEvent !== 'None');
        this.phaseFillEl.style.width = `${snapshot.phasePct.toFixed(1)}%`;
        this.phaseFillEl.classList.toggle('is-night', !env.isDay);

        const sGlyph = SEASON_GLYPHS[env.season] ?? '🌱';
        this.seasonEl.textContent = `${sGlyph} ${env.season}`;

        // 2. 3-Front Weather Forecast Timeline (Now -> Next -> Outlook)
        const nowNode = h('div', {
            className: `wf-front-slot is-now${snapshot.isThawWarning ? ' is-thaw' : ''}`,
            style: `border-color: ${now.info.color};`,
        },
            h('div', { className: 'wf-front-head' },
                h('span', { className: 'wf-front-glyph', style: `color: ${now.info.color};` }, WEATHER_GLYPHS[now.weather]),
                h('span', { className: 'wf-front-name', style: `color: ${now.info.color};` }, now.info.name),
                h('span', { className: 'wf-front-eta' }, `${now.durationSecs}s`),
            ),
            h('div', { className: 'wf-front-bar' },
                h('div', {
                    className: 'wf-front-bar-fill',
                    style: `width: ${now.progressPct.toFixed(1)}%; background: ${now.info.color};`,
                }),
            ),
        );

        const makeFutureSlot = (slot: ForecastTimelineSlot, prefix: string) =>
            h('div', { className: 'wf-front-slot is-future' },
                h('span', { className: 'wf-front-prefix' }, prefix),
                h('span', { className: 'wf-front-glyph', style: `color: ${slot.info.color};` }, WEATHER_GLYPHS[slot.weather]),
                h('span', { className: 'wf-front-name' }, slot.weather),
                h('span', { className: 'wf-front-eta' }, `+${formatEta(slot.etaSecs)}`),
            );

        this.timelineRowEl.replaceChildren(
            nowNode,
            h('span', { className: 'wf-front-arrow' }, '›'),
            makeFutureSlot(next, 'NEXT'),
            h('span', { className: 'wf-front-arrow' }, '›'),
            makeFutureSlot(outlook, 'THEN'),
        );

        // 3. Active Tactical Combat, Vision, Movement & Selected Terrain Modifiers
        const chipNodes: HTMLElement[] = env.chips.slice(0, 5).map((chip: TacticalModifierChip) =>
            h('div', {
                className: `wf-mod-chip tone-${chip.tone}`,
                role: 'listitem',
                title: chip.detail,
                attrs: { 'data-mod-id': chip.id },
            },
                h('span', { className: 'wf-mod-label' }, chip.label),
                h('span', { className: 'wf-mod-val' }, chip.value),
            ),
        );

        if (snapshot.selectedTerrain && snapshot.selectedTerrain.name !== 'Open Plains') {
            const terr = snapshot.selectedTerrain;
            chipNodes.push(
                h('div', {
                    className: `wf-mod-chip wf-terrain-chip tone-${terr.tone}`,
                    role: 'listitem',
                    title: `${terr.name}: ${terr.summary}`,
                    attrs: { 'data-mod-id': 'selected_terrain' },
                },
                    h('span', { className: 'wf-mod-label' }, 'Footing'),
                    h('span', { className: 'wf-mod-val' }, terr.shortBadge),
                ),
            );
        }

        this.modifiersRowEl.replaceChildren(...chipNodes);
        this.rootEl.classList.toggle('is-thaw-warning', snapshot.isThawWarning);
    }

    public destroy(): void {
        this.rootEl.remove();
    }
}
