import type { Game } from '../../Game';
import {
    GlobalCelestialState, Masks, ComponentMask, Faction,
    UnitType, Selected, Transform, MAX_ENTITIES
} from '../../ecs/Components';
import { WEATHER_INFO } from '../../weather/WeatherManager';
import type { WeatherForecastModal } from '../modals/WeatherForecastModal';

export class CelestialHUD {
    private game: Game;
    private weatherModal: WeatherForecastModal;

    private dayIcon: HTMLElement | null;
    private nightIcon: HTMLElement | null;
    private eclipseIcon: HTMLElement | null;
    private dayNightText: HTMLElement | null;
    private dayNightProgress: HTMLElement | null;
    private celestialChronometer: HTMLElement | null;
    private seasonIndicator: HTMLElement | null;
    private seasonIcon: HTMLElement | null;
    private seasonName: HTMLElement | null;
    private seasonTimer: HTMLElement | null;
    private weatherIndicator: HTMLElement | null;
    private weatherIcon: HTMLElement | null;
    private weatherName: HTMLElement | null;
    private weatherTimer: HTMLElement | null;
    private fallenHeroAlert: HTMLElement | null;

    constructor(game: Game, weatherModal: WeatherForecastModal) {
        this.game = game;
        this.weatherModal = weatherModal;

        this.dayIcon = document.getElementById('day-icon');
        this.nightIcon = document.getElementById('night-icon');
        this.eclipseIcon = document.getElementById('eclipse-icon');
        this.dayNightText = document.getElementById('day-night-text');
        this.dayNightProgress = document.getElementById('day-night-progress');
        this.celestialChronometer = document.getElementById('celestial-chronometer');
        this.seasonIndicator = document.getElementById('season-indicator');
        this.seasonIcon = document.getElementById('season-icon');
        this.seasonName = document.getElementById('season-name');
        this.seasonTimer = document.getElementById('season-timer');
        this.weatherIndicator = document.getElementById('weather-indicator');
        this.weatherIcon = document.getElementById('weather-icon');
        this.weatherName = document.getElementById('weather-name');
        this.weatherTimer = document.getElementById('weather-timer');
        this.fallenHeroAlert = document.getElementById('fallen-hero-alert');

        this.initEventListeners();
    }

    private initEventListeners(): void {
        if (this.celestialChronometer) {
            this.celestialChronometer.onclick = () => {
                this.game.audio.playUIClick();
                const events = ['None', 'BloodMoon', 'SolarEclipse', 'LunarConjunction'] as const;
                const curIdx = events.indexOf(GlobalCelestialState.currentEvent as any);
                const next = events[(curIdx + 1) % events.length];
                if (next === 'None') {
                    GlobalCelestialState.currentEvent = 'None';
                    GlobalCelestialState.eventTimer = 0;
                } else {
                    this.game.celestialManager.triggerCelestialEvent(next, 35);
                }
            };
        }

        if (this.seasonIndicator) {
            this.seasonIndicator.onclick = () => {
                this.game.audio.playUIClick();
                const seasons = ['Spring', 'Summer', 'Autumn', 'Winter'] as const;
                const curIdx = seasons.indexOf(GlobalCelestialState.currentSeason as any);
                const next = seasons[(curIdx + 1) % seasons.length];
                this.game.celestialManager.setSeason(next);
            };
        }

        if (this.fallenHeroAlert) {
            this.fallenHeroAlert.onclick = () => {
                // Find player's Altar
                for (let i = 0; i < MAX_ENTITIES; i++) {
                    if ((Masks[i] & ComponentMask.Faction) !== 0 && Faction[i] === 0 && UnitType[i] === 52) {
                        this.game.inputManager.clearSelection();
                        Selected[i] = 1;
                        this.game.camera.x = -Transform.x[i] + window.innerWidth / 2;
                        this.game.camera.y = -Transform.y[i] + window.innerHeight / 2;
                        this.game.audio.playUIClick();
                        break;
                    }
                }
            };
        }

        if (this.weatherIndicator) {
            this.weatherIndicator.onclick = () => {
                this.weatherModal.open();
            };
        }
    }

    public update(): void {
        // Celestial Chronometer & Day/Night Progression
        const isDay = GlobalCelestialState.isDay;
        const dayCount = GlobalCelestialState.dayCount;
        const curEvent = GlobalCelestialState.currentEvent;
        const tInPhase = isDay ? GlobalCelestialState.timeOfDay : (GlobalCelestialState.timeOfDay - 120);
        const phasePct = Math.min(100, Math.max(0, (tInPhase / 120) * 100));

        if (this.dayNightText && this.dayNightProgress && this.dayIcon && this.nightIcon) {
            if (curEvent === 'BloodMoon') {
                this.dayNightText.textContent = `🩸 Blood Moon (${Math.ceil(GlobalCelestialState.eventTimer)}s)`;
                this.dayNightText.style.color = '#ef4444';
                this.dayIcon.style.display = 'none';
                this.nightIcon.style.display = 'none';
                if (this.eclipseIcon) this.eclipseIcon.style.display = 'inline-block';
                this.dayNightProgress.style.background = '#dc2626';
            } else if (curEvent === 'SolarEclipse') {
                this.dayNightText.textContent = `🌑 Eclipse (${Math.ceil(GlobalCelestialState.eventTimer)}s)`;
                this.dayNightText.style.color = '#94a3b8';
                this.dayIcon.style.display = 'none';
                this.nightIcon.style.display = 'none';
                if (this.eclipseIcon) this.eclipseIcon.style.display = 'inline-block';
                this.dayNightProgress.style.background = '#334155';
            } else if (curEvent === 'LunarConjunction') {
                this.dayNightText.textContent = `✨ Conjunction (${Math.ceil(GlobalCelestialState.eventTimer)}s)`;
                this.dayNightText.style.color = '#38bdf8';
                this.dayIcon.style.display = 'none';
                this.nightIcon.style.display = 'none';
                if (this.eclipseIcon) this.eclipseIcon.style.display = 'inline-block';
                this.dayNightProgress.style.background = '#0284c7';
            } else if (!isDay) {
                this.dayNightText.textContent = `Night ${dayCount}`;
                this.dayNightText.style.color = '#c084fc';
                this.dayIcon.style.display = 'none';
                this.nightIcon.style.display = 'inline-block';
                if (this.eclipseIcon) this.eclipseIcon.style.display = 'none';
                this.dayNightProgress.style.background = '#8b5cf6';
            } else {
                this.dayNightText.textContent = `Day ${dayCount}`;
                this.dayNightText.style.color = '#f8fafc';
                this.dayIcon.style.display = 'inline-block';
                this.nightIcon.style.display = 'none';
                if (this.eclipseIcon) this.eclipseIcon.style.display = 'none';
                this.dayNightProgress.style.background = '#f59e0b';
            }
            this.dayNightProgress.style.width = `${phasePct}%`;
        }

        // Dynamic 4-Season HUD Pill
        if (this.seasonIndicator && this.seasonName && this.seasonTimer && this.seasonIcon) {
            const curSeason = GlobalCelestialState.currentSeason;
            const sSecs = Math.max(0, Math.ceil(GlobalCelestialState.seasonTimer));
            const sIcons: Record<string, string> = { Spring: '🌸', Summer: '☀️', Autumn: '🍂', Winter: '❄️' };
            const sColors: Record<string, string> = { Spring: '#4ade80', Summer: '#f59e0b', Autumn: '#d97706', Winter: '#93c5fd' };
            const sDescs: Record<string, string> = {
                Spring: '🌸 Spring Thaw: Water liquid, flora rapid growth, +20% lumber harvesting speed.',
                Summer: '☀️ Summer Heatwave: +10% unit move speed, flammable foliage burns 2x faster.',
                Autumn: '🍂 Autumn Harvest: +35% gathering speed, moving through brush rustles dry leaves.',
                Winter: '❄️ Winter Frost: Rivers frozen into solid ice sheets, blizzards slow ranged shots -20%.'
            };

            this.seasonIcon.textContent = sIcons[curSeason] || '🌸';
            this.seasonName.textContent = curSeason;
            this.seasonName.style.color = sColors[curSeason] || '#4ade80';
            this.seasonTimer.textContent = `${sSecs}s`;
            this.seasonIndicator.setAttribute('title', `【SEASON: ${curSeason.toUpperCase()}】\n${sDescs[curSeason] || ''}\n\nNext Season in ${sSecs}s`);
        }

        // Dynamic Weather Forecast Pill
        if (this.weatherIndicator && this.weatherName && this.weatherTimer) {
            const curWeather = this.game.weatherManager.currentWeather;
            const nextWeather = this.game.weatherManager.nextWeather;
            const info = WEATHER_INFO[curWeather];
            const nextInfo = WEATHER_INFO[nextWeather];
            const secs = Math.max(0, Math.ceil(this.game.weatherManager.durationRemaining));

            this.weatherName.textContent = info.name;
            this.weatherName.style.color = info.color;
            this.weatherTimer.textContent = `${secs}s`;
            if (this.weatherIcon) this.weatherIcon.style.color = info.color;

            this.weatherIndicator.setAttribute(
                'title',
                `【${info.name.toUpperCase()}】\n${info.description}\n\nACTIVE MODIFIERS:\n• ${info.effects.join('\n• ')}\n\nNext Weather Front: ${nextInfo.name} (in ${secs}s)\n(Click to Open Climate Almanac)`
            );

            if (this.weatherModal.isOpen()) {
                this.weatherModal.render();
            }
        }
    }
}
