import type { Game } from '../../Game';
import { GlobalCelestialState } from '../../ecs/Components';
import { WEATHER_INFO, type WeatherType } from '../../weather/WeatherManager';
import { computeEnvironmentModifiers } from '../../weather/WeatherModifiers';
import { refreshIcons } from '../IconHelper';
import { h, lucideIcon } from '../dom';

export class WeatherForecastModal {
    private modal: HTMLElement | null;
    private contentBody: HTMLElement | null;
    private closeBtn: HTMLElement | null;
    private game: Game;

    constructor(game: Game) {
        this.game = game;
        this.modal = document.getElementById('weather-forecast-modal');
        this.contentBody = document.getElementById('weather-forecast-content-body');
        this.closeBtn =
            document.getElementById('weather-forecast-modal-close-btn') ||
            document.getElementById('weather-forecast-modal-close');

        if (this.closeBtn) {
            this.closeBtn.addEventListener('click', () => {
                this.close();
            });
        }
    }

    public open(): void {
        if (!this.modal) return;
        this.game.audio.playUIClick();
        this.modal.classList.remove('hidden');
        this.render();
    }

    public close(): void {
        if (!this.modal) return;
        this.game.audio.playUIClick();
        this.modal.classList.add('hidden');
    }

    public isOpen(): boolean {
        return !!this.modal && !this.modal.classList.contains('hidden');
    }

    public render(): void {
        if (!this.contentBody) return;

        const almanac = this.game.weatherManager.getForecastAlmanac();
        const cur = almanac.current;
        const next = almanac.next;
        const outlook = almanac.outlook;
        const curSeason = GlobalCelestialState.currentSeason;
        const isFrozen = this.game.mapManager.isWaterFrozen;
        const env = computeEnvironmentModifiers({
            weather: cur.id,
            timeOfDay: GlobalCelestialState.timeOfDay,
            dayCount: GlobalCelestialState.dayCount,
            isDay: GlobalCelestialState.isDay,
            season: curSeason,
            celestialEvent: GlobalCelestialState.currentEvent,
            darkness: this.game.darkness ?? 0,
            isWaterFrozen: isFrozen,
            isThawWarning: almanac.isThawWarning,
            playerFaction: this.game.playerFaction,
        });

        const weatherTypes: WeatherType[] = ['Clear', 'Rain', 'Blizzard', 'Sandstorm', 'Thunderstorm'];
        const seasons = ['Spring', 'Summer', 'Autumn', 'Winter'];

        const heroBanner = h(
            'div',
            {
                style: `background: linear-gradient(135deg, rgba(30, 41, 59, 0.9), rgba(15, 23, 42, 0.95)); border: 2px solid ${cur.color}; border-radius: 10px; padding: 20px; margin-bottom: 20px; box-shadow: 0 0 25px ${cur.color}33;`,
            },
            h(
                'div',
                { style: 'display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 12px;' },
                h(
                    'div',
                    { style: 'display: flex; align-items: center; gap: 14px;' },
                    h(
                        'div',
                        {
                            style: `background: ${cur.color}22; border: 2px solid ${cur.color}; border-radius: 50%; width: 64px; height: 64px; display: flex; align-items: center; justify-content: center;`,
                        },
                        lucideIcon(cur.icon, `width: 36px; height: 36px; color: ${cur.color};`),
                    ),
                    h(
                        'div',
                        null,
                        h(
                            'div',
                            { style: 'display: flex; align-items: center; gap: 8px; flex-wrap: wrap;' },
                            h('h3', { style: 'margin: 0; font-size: 1.5rem; color: #f8fafc;' }, cur.name),
                            h(
                                'span',
                                {
                                    style: `background: ${cur.color}33; color: ${cur.color}; border: 1px solid ${cur.color}; padding: 2px 8px; border-radius: 4px; font-size: 0.75rem; font-weight: bold;`,
                                },
                                `DAY ${env.dayCount} · ${env.phaseLabel.toUpperCase()}`,
                            ),
                            isFrozen &&
                                h(
                                    'span',
                                    {
                                        style: 'background: #0284c7; color: #fff; padding: 2px 8px; border-radius: 4px; font-size: 0.75rem; font-weight: bold;',
                                    },
                                    almanac.isThawWarning ? 'THAW IN 5s!' : 'RIVERS FROZEN',
                                ),
                        ),
                        h('p', { style: 'margin: 4px 0 0 0; color: #94a3b8; font-size: 0.95rem;' }, cur.description),
                    ),
                ),
                h(
                    'div',
                    { style: 'text-align: right;' },
                    h('div', { style: 'font-size: 0.8rem; color: #94a3b8;' }, 'Front Transitions In:'),
                    h(
                        'div',
                        {
                            style: `font-size: 1.6rem; font-weight: bold; color: ${cur.color}; font-family: monospace; font-variant-numeric: tabular-nums;`,
                        },
                        `${cur.timeRemaining}s`,
                    ),
                ),
            ),
            h(
                'div',
                {
                    style: 'display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; margin-bottom: 12px;',
                },
                h(
                    'div',
                    { style: 'background: rgba(15,23,42,0.85); border: 1px solid #334155; border-radius: 6px; padding: 8px 10px;' },
                    h('div', { style: 'font-size: 0.7rem; color: #94a3b8; text-transform: uppercase;' }, 'FoW Vision'),
                    h('div', { style: 'font-size: 1.05rem; font-weight: 700; color: #f8fafc; font-variant-numeric: tabular-nums;' }, `${Math.round(env.visionMultiplier * 100)}%`),
                ),
                h(
                    'div',
                    { style: 'background: rgba(15,23,42,0.85); border: 1px solid #334155; border-radius: 6px; padding: 8px 10px;' },
                    h('div', { style: 'font-size: 0.7rem; color: #94a3b8; text-transform: uppercase;' }, 'Ranged Dmg'),
                    h('div', { style: 'font-size: 1.05rem; font-weight: 700; color: #f8fafc; font-variant-numeric: tabular-nums;' }, `${Math.round(env.rangedDamageMultiplier * 100)}%`),
                ),
                h(
                    'div',
                    { style: 'background: rgba(15,23,42,0.85); border: 1px solid #334155; border-radius: 6px; padding: 8px 10px;' },
                    h('div', { style: 'font-size: 0.7rem; color: #94a3b8; text-transform: uppercase;' }, 'Magic Dmg'),
                    h('div', { style: 'font-size: 1.05rem; font-weight: 700; color: #f8fafc; font-variant-numeric: tabular-nums;' }, `${Math.round(env.magicDamageMultiplier * 100)}%`),
                ),
                h(
                    'div',
                    { style: 'background: rgba(15,23,42,0.85); border: 1px solid #334155; border-radius: 6px; padding: 8px 10px;' },
                    h('div', { style: 'font-size: 0.7rem; color: #94a3b8; text-transform: uppercase;' }, 'March Speed'),
                    h('div', { style: 'font-size: 1.05rem; font-weight: 700; color: #f8fafc; font-variant-numeric: tabular-nums;' }, `${Math.round(env.groundSpeedMultiplier * 100)}%`),
                ),
            ),
            h(
                'div',
                {
                    style: 'background: rgba(15, 23, 42, 0.7); border: 1px solid rgba(255,255,255,0.1); border-radius: 8px; padding: 12px;',
                },
                h(
                    'strong',
                    { style: 'color: #fbbf24; font-size: 0.85rem; display: block; margin-bottom: 6px;' },
                    'ACTIVE ELEMENTAL & COMBAT MODIFIERS:',
                ),
                h(
                    'div',
                    { style: 'display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 8px;' },
                    ...cur.effects.map((eff) =>
                        h(
                            'div',
                            { style: 'display: flex; align-items: center; gap: 6px; color: #e2e8f0; font-size: 0.85rem;' },
                            h('span', { style: `color: ${cur.color};` }, '•'),
                            eff,
                        ),
                    ),
                ),
            ),
        );

        const radarGrid = h(
            'div',
            { style: 'display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-bottom: 22px;' },
            h(
                'div',
                { style: 'background: rgba(30, 41, 59, 0.7); border: 1px solid #475569; border-radius: 8px; padding: 14px;' },
                h(
                    'div',
                    { style: 'display: flex; align-items: center; gap: 8px; margin-bottom: 8px;' },
                    lucideIcon('compass', 'color: #38bdf8; width: 18px; height: 18px;'),
                    h('strong', { style: 'color: #f8fafc; font-size: 0.95rem;' }, '3-Front Forecast Queue'),
                ),
                h(
                    'div',
                    { style: 'display: flex; align-items: center; gap: 10px; margin-bottom: 8px;' },
                    lucideIcon(next.icon, `width: 24px; height: 24px; color: ${next.color};`),
                    h(
                        'div',
                        null,
                        h('div', { style: `color: ${next.color}; font-weight: bold; font-size: 1rem;` }, `Next: ${next.name}`),
                        h(
                            'div',
                            { style: 'color: #94a3b8; font-size: 0.8rem; font-variant-numeric: tabular-nums;' },
                            `Arrives in ${cur.timeRemaining}s`,
                        ),
                    ),
                ),
                h(
                    'div',
                    { style: 'display: flex; align-items: center; gap: 8px; padding-top: 8px; border-top: 1px solid rgba(148,163,184,0.2);' },
                    lucideIcon(outlook.icon, `width: 18px; height: 18px; color: ${outlook.color};`),
                    h(
                        'div',
                        { style: 'font-size: 0.8rem; color: #cbd5e1; font-variant-numeric: tabular-nums;' },
                        `Outlook: `,
                        h('strong', { style: `color: ${outlook.color};` }, outlook.name),
                        ` (in ~${outlook.etaSecs}s)`,
                    ),
                ),
            ),
            h(
                'div',
                { style: 'background: rgba(30, 41, 59, 0.7); border: 1px solid #475569; border-radius: 8px; padding: 14px;' },
                h(
                    'div',
                    { style: 'display: flex; align-items: center; gap: 8px; margin-bottom: 8px;' },
                    lucideIcon('sun', 'color: #4ade80; width: 18px; height: 18px;'),
                    h('strong', { style: 'color: #f8fafc; font-size: 0.95rem;' }, '4-Season & Terrain Physics'),
                ),
                h(
                    'div',
                    { style: 'display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;' },
                    h(
                        'span',
                        { style: 'font-size: 0.9rem; color: #e2e8f0;' },
                        'Season: ',
                        h('strong', { style: 'color: #4ade80;' }, curSeason),
                    ),
                    h(
                        'span',
                        { style: 'font-size: 0.8rem; color: #94a3b8; font-family: monospace; font-variant-numeric: tabular-nums;' },
                        `${Math.max(0, Math.ceil(GlobalCelestialState.seasonTimer))}s remaining`,
                    ),
                ),
                h(
                    'div',
                    { style: 'display: flex; gap: 6px; margin-bottom: 8px;' },
                    ...seasons.map((s) => {
                        const isCur = s === curSeason;
                        return h(
                            'div',
                            {
                                style: `flex: 1; text-align: center; padding: 5px; border-radius: 4px; background: ${isCur ? '#15803d' : 'rgba(15,23,42,0.8)'}; border: 1px solid ${isCur ? '#4ade80' : '#334155'};`,
                            },
                            h('div', { style: `font-size: 0.75rem; font-weight: bold; color: ${isCur ? '#fff' : '#94a3b8'};` }, s),
                        );
                    }),
                ),
                h('div', { style: 'color: #94a3b8; font-size: 0.74rem; line-height: 1.35;' },
                    'Terrain: High Ground (+18% ranged dmg, +25% vision) · Roads (+8% spd) · Fords/Snow (-8 to -10% spd).',
                ),
            ),
        );

        const encyclopediaHeader = h(
            'h4',
            { style: 'margin: 0 0 10px 0; font-size: 1.05rem; color: #38bdf8; display: flex; align-items: center; gap: 6px;' },
            lucideIcon('book-open'),
            'Complete Climate Encyclopedia',
        );

        const encyclopediaGrid = h(
            'div',
            { style: 'display: grid; grid-template-columns: repeat(auto-fit, minmax(230px, 1fr)); gap: 10px;' },
            ...weatherTypes.map((wType) => {
                const info = WEATHER_INFO[wType];
                const isCurrent = wType === cur.id;
                return h(
                    'div',
                    {
                        style: `background: rgba(15, 23, 42, 0.85); border: 1px solid ${isCurrent ? info.color : '#334155'}; border-radius: 6px; padding: 10px; ${isCurrent ? `box-shadow: 0 0 10px ${info.color}44;` : ''}`,
                    },
                    h(
                        'div',
                        { style: 'display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px;' },
                        h(
                            'div',
                            { style: 'display: flex; align-items: center; gap: 6px;' },
                            lucideIcon(info.icon, `width: 16px; height: 16px; color: ${info.color};`),
                            h('strong', { style: `color: ${info.color}; font-size: 0.9rem;` }, info.name),
                        ),
                        isCurrent && h('span', { style: 'color: #4ade80; font-size: 0.7rem; font-weight: bold;' }, '[NOW]'),
                    ),
                    h('p', { style: 'color: #94a3b8; font-size: 0.75rem; margin: 0 0 6px 0;' }, info.description),
                    h(
                        'div',
                        { style: 'font-size: 0.7rem; color: #cbd5e1;' },
                        ...info.effects.map((e) => h('div', null, `• ${e}`)),
                    ),
                );
            }),
        );

        this.contentBody.replaceChildren(heroBanner, radarGrid, encyclopediaHeader, encyclopediaGrid);
        refreshIcons(this.contentBody);
    }
}
