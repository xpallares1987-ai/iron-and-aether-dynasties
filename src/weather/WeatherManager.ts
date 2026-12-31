import { simulationRandom } from '../core/DeterministicRandom';
import type { Game } from '../Game';
import { Masks, ComponentMask, Transform, Combat, UnitType, StatusEffects, ActiveEntities } from '../ecs/Components';

export type WeatherType = 'Clear' | 'Rain' | 'Blizzard' | 'Sandstorm' | 'Thunderstorm';

export interface WeatherModifierInfo {
    name: string;
    icon: string;
    color: string;
    description: string;
    effects: string[];
}

export const WEATHER_INFO: Record<WeatherType, WeatherModifierInfo> = {
    Clear: {
        name: 'Clear Skies',
        icon: 'sun',
        color: '#fbbf24',
        description: 'Optimal visibility and standard battlefield conditions.',
        effects: ['Normal move speeds', 'Standard vision range', '100% spell efficacy']
    },
    Rain: {
        name: 'Heavy Downpour',
        icon: 'cloud-rain',
        color: '#38bdf8',
        description: 'Torrential rains soak the earth and extinguish fire.',
        effects: [
            'Extinguishes all burning effects instantly',
            '-25% Ranged arrow damage & range',
            '+35% Lightning & Chain Lightning damage'
        ]
    },
    Blizzard: {
        name: 'Howling Blizzard',
        icon: 'snowflake',
        color: '#93c5fd',
        description: 'Sub-zero temperatures freeze waterways into solid ice bridges.',
        effects: [
            'Waterways frozen into passable ice bridges',
            '-20% Ground unit movement speed',
            '+35% Frost & Freezing spell duration',
            '5s Thaw Warning before ice melts'
        ]
    },
    Sandstorm: {
        name: 'Blinding Sandstorm',
        icon: 'wind',
        color: '#d97706',
        description: 'Violent swirling sands drastically restrict battlefield sight.',
        effects: [
            '-50% Fog of War vision radius',
            'Disables long-range siege auto-targeting',
            '+15% Evasion for light infantry'
        ]
    },
    Thunderstorm: {
        name: 'Arcane Tempest',
        icon: 'zap',
        color: '#c084fc',
        description: 'Electrified storm clouds unleash violent lightning bolts.',
        effects: [
            'Periodic lightning strikes strike armored units for 150 damage',
            '+25% Mana regeneration for spellcasters',
            'Sky flashes briefly illuminate the battlefield'
        ]
    }
};

export interface ForecastTimelineSlot {
    slot: 'now' | 'next' | 'outlook';
    weather: WeatherType;
    info: WeatherModifierInfo;
    durationSecs: number;
    etaSecs: number;
    progressPct: number;
}

export class WeatherManager {
    public game: Game;
    public currentWeather: WeatherType = 'Clear';
    public nextWeather: WeatherType = 'Rain';
    public durationRemaining: number = 75;
    public weatherTimer: number = 75;
    public isThawWarning: boolean = false;
    public lightningTimer: number = 8;
    public lightningFlashAlpha: number = 0;
    /** Upcoming weather queue: [0] = next front, [1] = outlook front. */
    public forecastQueue: Array<{ weather: WeatherType; durationSecs: number }> = [];

    constructor(game: Game) {
        this.game = game;
    }

    public init() {
        this.currentWeather = 'Clear';
        this.durationRemaining = 60;
        this.weatherTimer = 60;
        this.isThawWarning = false;
        this.forecastQueue = [];
        const first = this.pickRandomWeather(['Rain', 'Blizzard', 'Sandstorm', 'Thunderstorm'], 'Clear');
        const second = this.pickRandomWeather(undefined, first);
        this.forecastQueue.push(
            { weather: first, durationSecs: this.rollDuration() },
            { weather: second, durationSecs: this.rollDuration() },
        );
        this.nextWeather = first;
    }

    private rollDuration(): number {
        return Math.floor(simulationRandom() * 30 + 60); // 60-90s
    }

    private pickRandomWeather(pool?: WeatherType[], exclude?: WeatherType): WeatherType {
        const choices: WeatherType[] = pool || ['Clear', 'Rain', 'Blizzard', 'Sandstorm', 'Thunderstorm'];
        const avoid = exclude ?? this.currentWeather;
        const filtered = choices.filter(w => w !== avoid);
        return filtered[Math.floor(simulationRandom() * filtered.length)] || 'Clear';
    }

    private ensureForecastQueue(): void {
        while (this.forecastQueue.length < 2) {
            const prev = this.forecastQueue.length > 0
                ? this.forecastQueue[this.forecastQueue.length - 1].weather
                : this.currentWeather;
            this.forecastQueue.push({
                weather: this.pickRandomWeather(undefined, prev),
                durationSecs: this.rollDuration(),
            });
        }
        this.nextWeather = this.forecastQueue[0].weather;
    }

    public setWeather(weather: WeatherType, duration: number = 75) {
        const prev = this.currentWeather;
        this.currentWeather = weather;
        this.durationRemaining = duration;
        this.weatherTimer = duration;
        this.isThawWarning = false;

        // Manage Water Freezing / Thawing
        if (prev === 'Blizzard' && weather !== 'Blizzard') {
            this.game.mapManager?.setWaterFrozen(false);
            this.game.renderManager?.spawnDamageText(this.game.mapManager.playerBase.x, this.game.mapManager.playerBase.y - 40, '☀️ Waterways Thawed to Liquid!', false, 0x38bdf8);
        } else if (weather === 'Blizzard') {
            this.game.mapManager?.setWaterFrozen(true);
            this.game.renderManager?.spawnDamageText(this.game.mapManager.playerBase.x, this.game.mapManager.playerBase.y - 40, '❄️ BLIZZARD: Rivers Frozen into Passable Ice!', true, 0x93c5fd);
            this.game.audio?.playSpatial('hit', this.game.mapManager.playerBase.x, this.game.mapManager.playerBase.y, 0, 0);
        }

        // Advance queue if the newly set weather matches the head, otherwise rebuild cleanly
        if (this.forecastQueue.length > 0 && this.forecastQueue[0].weather === weather) {
            this.forecastQueue.shift();
        } else {
            this.forecastQueue = [];
        }
        this.ensureForecastQueue();
        this.game.mapNeedsRedraw = true;
    }

    /**
     * Returns the live 3-front weather forecast timeline (Now -> Next -> Outlook)
     * with exact ETAs and normalized progress for HUD strips and the Climate Almanac.
     */
    public getForecastTimeline(): [ForecastTimelineSlot, ForecastTimelineSlot, ForecastTimelineSlot] {
        this.ensureForecastQueue();
        const remSecs = Math.max(0, Math.ceil(this.durationRemaining));
        const total = Math.max(1, this.weatherTimer);
        const progressPct = Math.max(0, Math.min(100, ((total - Math.max(0, this.durationRemaining)) / total) * 100));

        const nextSlot = this.forecastQueue[0];
        const outlookSlot = this.forecastQueue[1];

        return [
            {
                slot: 'now',
                weather: this.currentWeather,
                info: WEATHER_INFO[this.currentWeather],
                durationSecs: remSecs,
                etaSecs: 0,
                progressPct,
            },
            {
                slot: 'next',
                weather: nextSlot.weather,
                info: WEATHER_INFO[nextSlot.weather],
                durationSecs: nextSlot.durationSecs,
                etaSecs: remSecs,
                progressPct: 0,
            },
            {
                slot: 'outlook',
                weather: outlookSlot.weather,
                info: WEATHER_INFO[outlookSlot.weather],
                durationSecs: outlookSlot.durationSecs,
                etaSecs: remSecs + nextSlot.durationSecs,
                progressPct: 0,
            },
        ];
    }

    public getForecastAlmanac(): {
        current: WeatherModifierInfo & { id: WeatherType; timeRemaining: number };
        next: WeatherModifierInfo & { id: WeatherType };
        outlook: WeatherModifierInfo & { id: WeatherType; etaSecs: number };
        isThawWarning: boolean;
    } {
        const [, nextSlot, outlookSlot] = this.getForecastTimeline();
        const curInfo = WEATHER_INFO[this.currentWeather];
        return {
            current: {
                ...curInfo,
                id: this.currentWeather,
                timeRemaining: Math.max(0, Math.ceil(this.durationRemaining))
            },
            next: {
                ...nextSlot.info,
                id: nextSlot.weather
            },
            outlook: {
                ...outlookSlot.info,
                id: outlookSlot.weather,
                etaSecs: outlookSlot.etaSecs,
            },
            isThawWarning: this.isThawWarning
        };
    }

    public update(dt: number) {
        this.durationRemaining -= dt;

        // 1. Blizzard Ice Thaw Warning (5s before melting)
        if (this.currentWeather === 'Blizzard') {
            if (this.durationRemaining <= 5 && !this.isThawWarning) {
                this.isThawWarning = true;
                this.game.renderManager?.spawnDamageText(
                    this.game.mapManager.playerBase.x,
                    this.game.mapManager.playerBase.y - 60,
                    '⚠️ THAW WARNING: Ice bridges melting in 5s! Retreat to shore!',
                    true,
                    0xf59e0b
                );
                this.game.audio?.playSpatial('hit', this.game.mapManager.playerBase.x, this.game.mapManager.playerBase.y, 0, 0);
            }
        }

        // 2. Weather Cycle Progression
        if (this.durationRemaining <= 0) {
            this.ensureForecastQueue();
            const upcoming = this.forecastQueue[0];
            this.setWeather(upcoming.weather, upcoming.durationSecs);
        }

        // 3. Heavy Rain Elemental Effects (Extinguish Fire)
        if (this.currentWeather === 'Rain') {
            const dense = ActiveEntities.dense;
            const count = ActiveEntities.count;
            for (let idx = 0; idx < count; idx++) {
                const i = dense[idx];
                if ((Masks[i] & ComponentMask.Transform) !== 0 && StatusEffects.burnTimer[i] > 0) {
                    StatusEffects.burnTimer[i] = 0;
                    this.game.combatManager.spawnParticle(Transform.x[i], Transform.y[i], 0x38bdf8, 3, 0.4, 0, -20);
                }
            }
        }

        // 4. Thunderstorm Lightning Strikes
        if (this.currentWeather === 'Thunderstorm') {
            this.lightningTimer -= dt;
            if (this.lightningTimer <= 0) {
                this.lightningTimer = simulationRandom() * 6 + 6; // Every 6-12s
                this.lightningFlashAlpha = 0.85; // Screen flash

                // Pick a target for the lightning strike
                const potentialTargets: number[] = [];
                const dense = ActiveEntities.dense;
                const count = ActiveEntities.count;
                for (let idx = 0; idx < count; idx++) {
                    const i = dense[idx];
                    if ((Masks[i] & ComponentMask.Transform) !== 0 && (Masks[i] & ComponentMask.Combat) !== 0 && Combat.hp[i] > 0) {
                        const uType = UnitType[i];
                        // High-metal/armored units or buildings are lightning attractors
                        if (uType === 4 || uType === 22 || uType === 8 || uType === 12 || uType === 26 || uType === 47 || uType === 58) {
                            potentialTargets.push(i);
                        }
                    }
                }
                potentialTargets.sort((a, b) => a - b);

                if (potentialTargets.length > 0) {
                    const victim = potentialTargets[Math.floor(simulationRandom() * potentialTargets.length)];
                    const vx = Transform.x[victim];
                    const vy = Transform.y[victim];

                    Combat.hp[victim] -= 150;
                    StatusEffects.stunTimer[victim] = 1.5;
                    this.game.renderManager.spawnDamageText(vx, vy - 20, '⚡ LIGHTNING STRIKE! -150', true, 0xc084fc);
                    this.game.audio.playSpatial('hit', vx, vy, 0, 0);
                    if (this.game.renderManager) (this.game.renderManager as any).cameraShake = 16;

                    // Lightning explosion particles
                    for (let p = 0; p < 20; p++) {
                        const angle = (p / 20) * Math.PI * 2;
                        const spd = simulationRandom() * 150 + 50;
                        this.game.combatManager.spawnParticle(vx, vy, 0xc084fc, 4, 0.5, Math.cos(angle) * spd, Math.sin(angle) * spd);
                    }
                }
            }
        }

        // 5. Flash Decay
        if (this.lightningFlashAlpha > 0) {
            this.lightningFlashAlpha = Math.max(0, this.lightningFlashAlpha - dt * 3.5);
        }
    }
}
