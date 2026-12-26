import { simulationRandom } from '../core/DeterministicRandom';
import type { Game } from '../Game';
import { Masks, ComponentMask, Transform, Combat, UnitType, StatusEffects, ActiveEntities, GlobalCelestialState, Faction, StealthState } from '../ecs/Components';
import type { SeasonType, CelestialEventType } from '../ecs/Components';

export class CelestialManager {
    public game: Game;

    constructor(game: Game) {
        this.game = game;
    }

    public init(): void {
        GlobalCelestialState.timeOfDay = 30; // Start at morning
        GlobalCelestialState.dayCount = 1;
        GlobalCelestialState.isDay = true;
        GlobalCelestialState.currentSeason = 'Spring';
        GlobalCelestialState.seasonTimer = 180;
        GlobalCelestialState.currentEvent = 'None';
        GlobalCelestialState.eventTimer = 0;
        GlobalCelestialState.isRiverFrozen = false;
        GlobalCelestialState.ambientColor = 0xffffff;
        GlobalCelestialState.ambientAlpha = 0.0;
    }

    public update(dt: number): void {
        // 1. Day / Night Clock Advancement (240s Cycle)
        const prevIsDay = GlobalCelestialState.isDay;
        GlobalCelestialState.timeOfDay += dt;

        if (GlobalCelestialState.timeOfDay >= 240) {
            GlobalCelestialState.timeOfDay -= 240;
            GlobalCelestialState.dayCount++;
        }

        GlobalCelestialState.isDay = GlobalCelestialState.timeOfDay < 120;

        // Day / Night transition announcement & sounds
        if (prevIsDay !== GlobalCelestialState.isDay) {
            const px = this.game.mapManager.playerBase.x;
            const py = this.game.mapManager.playerBase.y;
            if (GlobalCelestialState.isDay) {
                this.game.renderManager.spawnDamageText(px, py - 40, `🌅 DAWN RISES (Day ${GlobalCelestialState.dayCount}) - Humans gain Sunlight Aura`, false, 0xfef08a);
                this.game.audio.playSpatial('build', px, py, 0, 0);
            } else {
                this.game.renderManager.spawnDamageText(px, py - 40, `🌙 NIGHT FALLS - Pale Dominion Gravechill & Verdant Wardens Shade-veil Active!`, false, 0xa855f7);
                this.game.audio.playSpatial('hit', px, py, 0, 0);
            }
        }

        // 2. Calculate Ambient Lighting Color & Darkness Overlay
        this.updateAmbientLighting();

        // 3. Periodic Celestial Events (Blood Moon, Solar Eclipse, Lunar Conjunction)
        this.updateCelestialEvents(dt);

        // 4. Dynamic 4-Season Cycle Progression (180s per season)
        this.updateSeasons(dt);

        // 5. Faction Day/Night Passive Auras & Mechanics
        this.updateFactionNocturnalPassives(dt);
    }

    private updateAmbientLighting(): void {
        const t = GlobalCelestialState.timeOfDay;

        if (GlobalCelestialState.currentEvent === 'BloodMoon') {
            GlobalCelestialState.ambientColor = 0x7f1d1d; // Crimson Blood Moon
            GlobalCelestialState.ambientAlpha = 0.52;
            return;
        } else if (GlobalCelestialState.currentEvent === 'SolarEclipse') {
            GlobalCelestialState.ambientColor = 0x020617; // Abyssal Darkness
            GlobalCelestialState.ambientAlpha = 0.65;
            return;
        } else if (GlobalCelestialState.currentEvent === 'LunarConjunction') {
            GlobalCelestialState.ambientColor = 0x38bdf8; // Glacial Moonbeam Cyan
            GlobalCelestialState.ambientAlpha = 0.32;
            return;
        }

        if (t < 30) {
            // Dawn (0..30s): Golden morning glow
            const pct = t / 30;
            GlobalCelestialState.ambientColor = 0xfde047;
            GlobalCelestialState.ambientAlpha = (1 - pct) * 0.35 + 0.05;
        } else if (t < 90) {
            // Midday (30..90s): Bright sunlight
            GlobalCelestialState.ambientColor = 0xffffff;
            GlobalCelestialState.ambientAlpha = 0.0;
        } else if (t < 120) {
            // Dusk / Sunset (90..120s): Amber orange sunset
            const pct = (t - 90) / 30;
            GlobalCelestialState.ambientColor = 0xf97316;
            GlobalCelestialState.ambientAlpha = pct * 0.35;
        } else if (t < 210) {
            // Deep Starry Night (120..210s): Indigo / deep midnight blue
            GlobalCelestialState.ambientColor = 0x0f172a;
            GlobalCelestialState.ambientAlpha = 0.48;
        } else {
            // Pre-Dawn Twilight (210..240s): Fading violet darkness
            const pct = (t - 210) / 30;
            GlobalCelestialState.ambientColor = 0x1e1b4b;
            GlobalCelestialState.ambientAlpha = 0.48 - pct * 0.15;
        }
    }

    private updateCelestialEvents(dt: number): void {
        if (GlobalCelestialState.currentEvent !== 'None') {
            GlobalCelestialState.eventTimer -= dt;
            if (GlobalCelestialState.eventTimer <= 0) {
                const ended = GlobalCelestialState.currentEvent;
                GlobalCelestialState.currentEvent = 'None';
                const px = this.game.mapManager.playerBase.x;
                const py = this.game.mapManager.playerBase.y;
                this.game.renderManager.spawnDamageText(px, py - 50, `✨ ${ended} Celestial Event Concluded`, false, 0xffffff);
            }
        } else {
            // Chance to trigger a Celestial Event every ~2.5 to 4 minutes
            if (simulationRandom() < 0.003 * dt * 60) {
                const events: CelestialEventType[] = ['BloodMoon', 'SolarEclipse', 'LunarConjunction'];
                const chosen = events[Math.floor(simulationRandom() * events.length)];
                this.triggerCelestialEvent(chosen, 35);
            }
        }
    }

    public triggerCelestialEvent(event: CelestialEventType, duration: number = 35): void {
        GlobalCelestialState.currentEvent = event;
        GlobalCelestialState.eventTimer = duration;
        const px = this.game.mapManager.playerBase.x;
        const py = this.game.mapManager.playerBase.y;

        if (event === 'BloodMoon') {
            this.game.renderManager.spawnDamageText(px, py - 60, '🩸 BLOOD MOON RISES! +25% Global Lifesteal & Attack Frenzy!', true, 0xef4444);
            this.game.audio.playSpatial('hit', px, py, 0, 0);
        } else if (event === 'SolarEclipse') {
            this.game.renderManager.spawnDamageText(px, py - 60, '🌑 SOLAR ECLIPSE! Darkness enshrouds the land (-40% sight, +25% magic damage)!', true, 0x94a3b8);
            this.game.audio.playSpatial('hit', px, py, 0, 0);
        } else if (event === 'LunarConjunction') {
            this.game.renderManager.spawnDamageText(px, py - 60, '✨ LUNAR CONJUNCTION! Celestial Moonbeams boost Mana Regen +50%!', true, 0x38bdf8);
            this.game.audio.playSpatial('build', px, py, 0, 0);
        }
    }

    private updateSeasons(dt: number): void {
        GlobalCelestialState.seasonTimer -= dt;
        if (GlobalCelestialState.seasonTimer <= 0) {
            GlobalCelestialState.seasonTimer = 180; // 3 minutes per season

            const seasons: SeasonType[] = ['Spring', 'Summer', 'Autumn', 'Winter'];
            const curIdx = seasons.indexOf(GlobalCelestialState.currentSeason);
            const nextSeason = seasons[(curIdx + 1) % seasons.length];
            this.setSeason(nextSeason);
        }
    }

    public setSeason(season: SeasonType): void {
        const prev = GlobalCelestialState.currentSeason;
        GlobalCelestialState.currentSeason = season;
        const px = this.game.mapManager.playerBase.x;
        const py = this.game.mapManager.playerBase.y;

        if (season === 'Winter') {
            GlobalCelestialState.isRiverFrozen = true;
            this.game.weatherManager.setWeather('Blizzard', 180);
            this.game.mapManager.setWaterFrozen(true);
            this.game.renderManager.spawnDamageText(px, py - 60, '❄️ WINTER ARRIVES: Rivers Frozen into Walkable Ice Sheets!', true, 0x93c5fd);
            this.game.audio.playSpatial('hit', px, py, 0, 0);
        } else if (prev === 'Winter' && season === 'Spring') {
            GlobalCelestialState.isRiverFrozen = false;
            this.game.weatherManager.setWeather('Rain', 180);
            this.game.mapManager.setWaterFrozen(false);
            this.game.renderManager.spawnDamageText(px, py - 60, '🌸 SPRING THAW: Ice Melted, Flora Regrowth & +20% Lumber Gathering!', true, 0x4ade80);
            this.game.audio.playSpatial('build', px, py, 0, 0);
        } else if (season === 'Summer') {
            this.game.weatherManager.setWeather('Clear', 180);
            this.game.renderManager.spawnDamageText(px, py - 60, '☀️ SUMMER HEATWAVE: Wildfires spread 2x faster & units gain +10% Speed!', true, 0xf59e0b);
            this.game.audio.playSpatial('build', px, py, 0, 0);
        } else if (season === 'Autumn') {
            this.game.weatherManager.setWeather('Sandstorm', 180);
            this.game.renderManager.spawnDamageText(px, py - 60, '🍂 AUTUMN GALE: +35% Gathering Speed! Dry brush rustles.', true, 0xd97706);
            this.game.audio.playSpatial('build', px, py, 0, 0);
        }

        this.game.mapNeedsRedraw = true;
    }

    private updateFactionNocturnalPassives(dt: number): void {
        const isNight = !GlobalCelestialState.isDay;
        const isBloodMoon = GlobalCelestialState.currentEvent === 'BloodMoon';

        const dense = ActiveEntities.dense;
        const count = ActiveEntities.count;
        for (let idx = 0; idx < count; idx++) {
            const i = dense[idx];
            if ((Masks[i] & ComponentMask.Combat) === 0 || Combat.hp[i] <= 0) continue;

            const fac = Faction[i];
            const facName = fac === 0 ? this.game.playerFaction : this.game.aiFaction;

            // 1. Undead (Pale Dominion) - Gravechill nocturnal speed surge (+20% move speed, +10% atk speed at night)
            if (facName === 'Undead' && isNight) {
                if (simulationRandom() < 0.04) {
                    this.game.combatManager.spawnParticle(Transform.x[i], Transform.y[i], 0xa855f7, 1, 0.3, 0, -10);
                }
            }

            // 2. Humans (Iron Concord) - Sunlight Discipline (+2 HP/s regen in daylight)
            if (facName === 'Humans' && !isNight) {
                Combat.hp[i] = Math.min(Combat.maxHp[i], Combat.hp[i] + 2.0 * dt);
                if (simulationRandom() < 0.03) {
                    this.game.combatManager.spawnParticle(Transform.x[i], Transform.y[i], 0xfde047, 1, 0.3, 0, -12);
                }
            }

            // 3. Verdant Wardens - Shade-veil (Invisibility while stationary at night)
            if (facName === 'NightElves' && isNight) {
                const isMoving = Math.hypot(Transform.x[i] - Transform.prevX[i], Transform.y[i] - Transform.prevY[i]) > 0.1;
                const isUnit = UnitType[i] === 0 || UnitType[i] === 2 || UnitType[i] === 41 || UnitType[i] === 42 || UnitType[i] === 43 || UnitType[i] === 138;
                if (isUnit) {
                    if (!isMoving && StatusEffects.burnTimer[i] <= 0) {
                        StealthState.isStealthed[i] = 1;
                    } else if (isMoving && StealthState.isStealthed[i] === 1) {
                        StealthState.isStealthed[i] = 0;
                    }
                }
            }

            // 4. Blood Moon Global Lifesteal Aura
            if (isBloodMoon && simulationRandom() < 0.05) {
                this.game.combatManager.spawnParticle(Transform.x[i], Transform.y[i], 0xef4444, 1, 0.35, (simulationRandom()-0.5)*15, -15);
            }
        }
    }
}
