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

export class WeatherManager {
    public game: Game;
    public currentWeather: WeatherType = 'Clear';
    public nextWeather: WeatherType = 'Rain';
    public durationRemaining: number = 75;
    public weatherTimer: number = 75;
    public isThawWarning: boolean = false;
    public lightningTimer: number = 8;
    public lightningFlashAlpha: number = 0;

    constructor(game: Game) {
        this.game = game;
    }

    public init() {
        this.currentWeather = 'Clear';
        this.nextWeather = this.pickRandomWeather(['Rain', 'Blizzard', 'Sandstorm', 'Thunderstorm']);
        this.durationRemaining = 60;
        this.weatherTimer = 60;
        this.isThawWarning = false;
    }

    private pickRandomWeather(pool?: WeatherType[]): WeatherType {
        const choices: WeatherType[] = pool || ['Clear', 'Rain', 'Blizzard', 'Sandstorm', 'Thunderstorm'];
        const filtered = choices.filter(w => w !== this.currentWeather);
        return filtered[Math.floor(simulationRandom() * filtered.length)] || 'Clear';
    }

    public setWeather(weather: WeatherType, duration: number = 75) {
        const prev = this.currentWeather;
        this.currentWeather = weather;
        this.durationRemaining = duration;
        this.weatherTimer = duration;
        this.isThawWarning = false;

        // Manage Water Freezing / Thawing
        if (prev === 'Blizzard' && weather !== 'Blizzard') {
            this.game.mapManager.setWaterFrozen(false);
            this.game.renderManager.spawnDamageText(this.game.mapManager.playerBase.x, this.game.mapManager.playerBase.y - 40, '☀️ Waterways Thawed to Liquid!', false, 0x38bdf8);
        } else if (weather === 'Blizzard') {
            this.game.mapManager.setWaterFrozen(true);
            this.game.renderManager.spawnDamageText(this.game.mapManager.playerBase.x, this.game.mapManager.playerBase.y - 40, '❄️ BLIZZARD: Rivers Frozen into Passable Ice!', true, 0x93c5fd);
            this.game.audio.playSpatial('hit', this.game.mapManager.playerBase.x, this.game.mapManager.playerBase.y, 0, 0);
        }

        this.nextWeather = this.pickRandomWeather();
        this.game.mapNeedsRedraw = true;
    }

    public getForecastAlmanac(): {
        current: WeatherModifierInfo & { id: WeatherType; timeRemaining: number };
        next: WeatherModifierInfo & { id: WeatherType };
        isThawWarning: boolean;
    } {
        const curInfo = WEATHER_INFO[this.currentWeather];
        const nextInfo = WEATHER_INFO[this.nextWeather];
        return {
            current: {
                ...curInfo,
                id: this.currentWeather,
                timeRemaining: Math.max(0, Math.ceil(this.durationRemaining))
            },
            next: {
                ...nextInfo,
                id: this.nextWeather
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
                this.game.renderManager.spawnDamageText(
                    this.game.mapManager.playerBase.x,
                    this.game.mapManager.playerBase.y - 60,
                    '⚠️ THAW WARNING: Ice bridges melting in 5s! Retreat to shore!',
                    true,
                    0xf59e0b
                );
                this.game.audio.playSpatial('hit', this.game.mapManager.playerBase.x, this.game.mapManager.playerBase.y, 0, 0);
            }
        }

        // 2. Weather Cycle Progression
        if (this.durationRemaining <= 0) {
            const next = this.nextWeather;
            this.setWeather(next, Math.floor(simulationRandom() * 30 + 60)); // 60-90s duration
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
