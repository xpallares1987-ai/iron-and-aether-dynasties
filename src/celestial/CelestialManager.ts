import { simulationRandom } from '../core/DeterministicRandom';
import type { Game } from '../Game';
import {
    Masks,
    ComponentMask,
    Transform,
    Combat,
    UnitType,
    StatusEffects,
    ActiveEntities,
    GlobalCelestialState,
    Faction,
    StealthState,
} from '../ecs/Components';
import type { SeasonType, CelestialEventType } from '../ecs/Components';
import { computeDayNightLighting } from '../render/DayNightLighting';

export type DayPhaseLabel = 'Dawn' | 'Day' | 'Dusk' | 'Night';

export interface CelestialEventMeta {
    id: CelestialEventType;
    label: string;
    shortEffect: string;
    accentColor: number;
}

export const CELESTIAL_EVENT_INFO: Record<CelestialEventType, CelestialEventMeta> = {
    None: {
        id: 'None',
        label: 'Clear Skies',
        shortEffect: 'Normal astral balance',
        accentColor: 0x94a3b8,
    },
    BloodMoon: {
        id: 'BloodMoon',
        label: 'Blood Moon',
        shortEffect: '+25% Lifesteal & Frenzy',
        accentColor: 0xef4444,
    },
    SolarEclipse: {
        id: 'SolarEclipse',
        label: 'Solar Eclipse',
        shortEffect: '-40% Sight · +25% Magic Dmg',
        accentColor: 0x94a3b8,
    },
    LunarConjunction: {
        id: 'LunarConjunction',
        label: 'Lunar Conjunction',
        shortEffect: '+50% Mana & Favor Regen',
        accentColor: 0x38bdf8,
    },
};

export const FAVOR_MIRACLE_COSTS = {
    blessing: 100,
    omen: 150,
    boonOffering: 180,
    wrath: 250,
    avatar: 500,
} as const;

export interface FactionAstralPassive {
    title: string;
    detail: string;
    active: boolean;
}

export interface CelestialSummary {
    dayCount: number;
    timeOfDay: number;
    phase: DayPhaseLabel;
    isDay: boolean;
    season: SeasonType;
    seasonRemaining: number;
    isRiverFrozen: boolean;
    currentEvent: CelestialEventType;
    eventRemaining: number;
    activeEventMeta: CelestialEventMeta;
    upcomingEvent: Exclude<CelestialEventType, 'None'>;
    upcomingEventMeta: CelestialEventMeta;
    nextOmenIn: number;
    factionPassive: FactionAstralPassive;
    favor: number;
    maxFavor: number;
    omenCooldown: number;
    boonOfferingCooldown: number;
}

const OMEN_CYCLE: readonly Exclude<CelestialEventType, 'None'>[] = [
    'BloodMoon',
    'SolarEclipse',
    'LunarConjunction',
];

export class CelestialManager {
    public game: Game;

    public readonly OMEN_COOLDOWN_SEC = 45.0;
    public readonly BOON_OFFERING_COOLDOWN_SEC = 60.0;
    public readonly DEFAULT_OMEN_DURATION_SEC = 35.0;

    public nextOmenTimer: number = 110.0;
    public upcomingEvent: Exclude<CelestialEventType, 'None'> = 'BloodMoon';
    public omenCooldown: Float32Array = new Float32Array(4);
    public boonOfferingCooldown: Float32Array = new Float32Array(4);

    constructor(game: Game) {
        this.game = game;
    }

    private getBasePosition(faction: number): { x: number; y: number } {
        if (faction === 0) return this.game.mapManager?.playerBase ?? { x: 240, y: 240 };
        return this.game.mapManager?.enemyBase ?? { x: 1800, y: 1200 };
    }

    private pickNextUpcomingEvent(avoid?: CelestialEventType): Exclude<CelestialEventType, 'None'> {
        const candidates = avoid && avoid !== 'None'
            ? OMEN_CYCLE.filter((e) => e !== avoid)
            : OMEN_CYCLE;
        const idx = Math.floor(simulationRandom() * candidates.length);
        return candidates[idx] ?? 'BloodMoon';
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
        const initial = computeDayNightLighting(GlobalCelestialState.timeOfDay, 'None', 'Clear');
        GlobalCelestialState.ambientColor = initial.ambientOverlayColor;
        GlobalCelestialState.ambientAlpha = initial.ambientOverlayAlpha;

        this.nextOmenTimer = 110.0;
        this.upcomingEvent = this.pickNextUpcomingEvent();
        this.omenCooldown.fill(0);
        this.boonOfferingCooldown.fill(0);
    }

    public getDayPhase(timeOfDay: number = GlobalCelestialState.timeOfDay): DayPhaseLabel {
        if (timeOfDay < 35) return 'Dawn';
        if (timeOfDay < 105) return 'Day';
        if (timeOfDay < 135) return 'Dusk';
        return 'Night';
    }

    public getFactionAstralPassive(faction: number): FactionAstralPassive {
        const facName = faction === 0 ? this.game.playerFaction : this.game.aiFaction;
        const isDay = GlobalCelestialState.isDay;
        const isBloodMoon = GlobalCelestialState.currentEvent === 'BloodMoon';

        if (facName === 'Humans') {
            return {
                title: 'Sunlight Discipline',
                detail: isDay ? '+2 HP/s daylight regen active' : 'Dormant until Dawn',
                active: isDay,
            };
        }
        if (facName === 'Undead') {
            return {
                title: 'Gravechill Surge',
                detail: !isDay ? '+20% speed & +10% attack speed' : 'Awakens at Nightfall',
                active: !isDay,
            };
        }
        if (facName === 'NightElves') {
            return {
                title: 'Shade-Veil Ambush',
                detail: !isDay ? 'Stationary units gain stealth' : 'Awakens at Nightfall',
                active: !isDay,
            };
        }
        return {
            title: 'Bloodfury Warcry',
            detail: isBloodMoon ? 'Blood Moon frenzy amplified' : 'Surges during Blood Moon',
            active: isBloodMoon,
        };
    }

    public getCelestialSummary(faction: number): CelestialSummary {
        const curEvent = GlobalCelestialState.currentEvent;
        const favor = typeof this.game.favorOf === 'function'
            ? this.game.favorOf(faction)
            : (faction === 0 ? (this.game.favor ?? 0) : (this.game.aiFavor ?? 0));
        const maxFavor = this.game.maxFavor ?? 500;

        return {
            dayCount: GlobalCelestialState.dayCount,
            timeOfDay: GlobalCelestialState.timeOfDay,
            phase: this.getDayPhase(GlobalCelestialState.timeOfDay),
            isDay: GlobalCelestialState.isDay,
            season: GlobalCelestialState.currentSeason,
            seasonRemaining: Math.max(0, GlobalCelestialState.seasonTimer),
            isRiverFrozen: GlobalCelestialState.isRiverFrozen,
            currentEvent: curEvent,
            eventRemaining: Math.max(0, GlobalCelestialState.eventTimer),
            activeEventMeta: CELESTIAL_EVENT_INFO[curEvent] ?? CELESTIAL_EVENT_INFO.None,
            upcomingEvent: this.upcomingEvent,
            upcomingEventMeta: CELESTIAL_EVENT_INFO[this.upcomingEvent],
            nextOmenIn: curEvent === 'None' ? Math.max(0, this.nextOmenTimer) : 0,
            factionPassive: this.getFactionAstralPassive(faction),
            favor: Math.floor(favor),
            maxFavor,
            omenCooldown: Math.max(0, this.omenCooldown[faction] || 0),
            boonOfferingCooldown: Math.max(0, this.boonOfferingCooldown[faction] || 0),
        };
    }

    private spendFavor(faction: number, amount: number): boolean {
        const pool = faction === 0 ? this.game.favor : this.game.aiFavor;
        if (pool < amount) return false;
        if (faction === 0) this.game.favor -= amount;
        else this.game.aiFavor -= amount;
        this.game.emitResourceDelta?.(faction, 'favor', -amount);
        return true;
    }

    /**
     * Lockstep-safe Favor Miracle: spends 150 Favor to summon the forecasted
     * Celestial Omen immediately for 35s (45s cooldown).
     */
    public invokeAstralOmen(faction: number): boolean {
        if (faction < 0 || faction >= 4) return false;
        if (GlobalCelestialState.currentEvent !== 'None') return false;
        if (this.omenCooldown[faction] > 0) return false;
        if (!this.spendFavor(faction, FAVOR_MIRACLE_COSTS.omen)) return false;

        this.omenCooldown[faction] = this.OMEN_COOLDOWN_SEC;
        const chosen = this.upcomingEvent;
        this.upcomingEvent = this.pickNextUpcomingEvent(chosen);
        this.nextOmenTimer = 120.0 + Math.floor(simulationRandom() * 45);
        this.triggerCelestialEvent(chosen, this.DEFAULT_OMEN_DURATION_SEC, faction);
        return true;
    }

    /**
     * Lockstep-safe Favor Miracle: spends 180 Favor to conjure a Relic Boon Draft
     * for the invoking player (or empowers a remote/AI dynasty with a boon draw).
     */
    public invokeRelicBoonOffering(faction: number): boolean {
        if (faction < 0 || faction >= 4) return false;
        if (this.boonOfferingCooldown[faction] > 0) return false;
        if (!this.spendFavor(faction, FAVOR_MIRACLE_COSTS.boonOffering)) return false;

        this.boonOfferingCooldown[faction] = this.BOON_OFFERING_COOLDOWN_SEC;
        const basePos = this.getBasePosition(faction);
        const localPlayer = this.game.localPlayerIndex ?? 0;

        this.game.renderManager?.spawnDamageText?.(
            basePos.x,
            basePos.y - 45,
            '✨ RELIC BOON OFFERING ANSWERED!',
            false,
            0xfacc15,
        );
        this.game.audio?.playSpatial?.('heal', basePos.x, basePos.y, 0, 0);

        if (faction === localPlayer && !this.game.isAIVsAI) {
            this.game.boonManager?.openDraft?.();
            (this.game as any).alerts?.push?.({
                category: 'objective',
                priority: 'high',
                title: 'Relic Boon Offering Conjured',
                detail: 'Select a new Relic Boon to empower your dynasty',
                x: basePos.x,
                y: basePos.y,
                gameTimeSec: this.game.gameTime || 0,
            });
            this.game.renderManager?.addMinimapPing?.(basePos.x, basePos.y, 0xfacc15, 2.2);
        } else {
            // Deterministic boon tribute for non-local faction
            if (faction === 0) this.game.resources += 100;
            else this.game.aiResources += 100;
        }
        return true;
    }

    public update(dt: number): void {
        for (let f = 0; f < 4; f++) {
            if (this.omenCooldown[f] > 0) {
                this.omenCooldown[f] = Math.max(0, this.omenCooldown[f] - dt);
            }
            if (this.boonOfferingCooldown[f] > 0) {
                this.boonOfferingCooldown[f] = Math.max(0, this.boonOfferingCooldown[f] - dt);
            }
        }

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
            const basePos = this.getBasePosition(0);
            if (GlobalCelestialState.isDay) {
                this.game.renderManager?.spawnDamageText?.(
                    basePos.x,
                    basePos.y - 40,
                    `🌅 DAWN RISES (Day ${GlobalCelestialState.dayCount}) - Humans gain Sunlight Aura`,
                    false,
                    0xfef08a,
                );
                this.game.audio?.playSpatial?.('build', basePos.x, basePos.y, 0, 0);
            } else {
                this.game.renderManager?.spawnDamageText?.(
                    basePos.x,
                    basePos.y - 40,
                    `🌙 NIGHT FALLS - Pale Dominion Gravechill & Verdant Wardens Shade-veil Active!`,
                    false,
                    0xa855f7,
                );
                this.game.audio?.playSpatial?.('hit', basePos.x, basePos.y, 0, 0);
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

        // 6. Lunar Conjunction passive Favor surge (+2.5 Favor/s for both dynasties)
        if (GlobalCelestialState.currentEvent === 'LunarConjunction') {
            this.game.addFavor?.(2.5 * dt);
            this.game.addFavorAI?.(2.5 * dt);
        }
    }

    private updateAmbientLighting(): void {
        const weather = this.game.weatherManager?.currentWeather ?? 'Clear';
        const state = computeDayNightLighting(
            GlobalCelestialState.timeOfDay,
            GlobalCelestialState.currentEvent,
            weather,
        );
        GlobalCelestialState.ambientColor = state.ambientOverlayColor;
        GlobalCelestialState.ambientAlpha = state.ambientOverlayAlpha;
    }

    private updateCelestialEvents(dt: number): void {
        if (GlobalCelestialState.currentEvent !== 'None') {
            GlobalCelestialState.eventTimer -= dt;
            if (GlobalCelestialState.eventTimer <= 0) {
                const ended = GlobalCelestialState.currentEvent;
                GlobalCelestialState.currentEvent = 'None';
                GlobalCelestialState.eventTimer = 0;
                const basePos = this.getBasePosition(0);
                this.game.renderManager?.spawnDamageText?.(
                    basePos.x,
                    basePos.y - 50,
                    `✨ ${CELESTIAL_EVENT_INFO[ended]?.label ?? ended} Celestial Event Concluded`,
                    false,
                    0xffffff,
                );
            }
        } else {
            this.nextOmenTimer -= dt;
            if (this.nextOmenTimer <= 0) {
                const chosen = this.upcomingEvent;
                this.upcomingEvent = this.pickNextUpcomingEvent(chosen);
                this.nextOmenTimer = 120.0 + Math.floor(simulationRandom() * 45);
                this.triggerCelestialEvent(chosen, this.DEFAULT_OMEN_DURATION_SEC);
            }
        }
    }

    public triggerCelestialEvent(
        event: CelestialEventType,
        duration: number = 35,
        invokedByFaction?: number,
    ): void {
        GlobalCelestialState.currentEvent = event;
        GlobalCelestialState.eventTimer = duration;
        const basePos = this.getBasePosition(invokedByFaction ?? 0);
        const meta = CELESTIAL_EVENT_INFO[event] ?? CELESTIAL_EVENT_INFO.None;

        if (event === 'BloodMoon') {
            this.game.renderManager?.spawnDamageText?.(
                basePos.x,
                basePos.y - 60,
                '🩸 BLOOD MOON RISES! +25% Global Lifesteal & Attack Frenzy!',
                true,
                0xef4444,
            );
            this.game.audio?.playSpatial?.('hit', basePos.x, basePos.y, 0, 0);
        } else if (event === 'SolarEclipse') {
            this.game.renderManager?.spawnDamageText?.(
                basePos.x,
                basePos.y - 60,
                '🌑 SOLAR ECLIPSE! Darkness enshrouds the land (-40% sight, +25% magic damage)!',
                true,
                0x94a3b8,
            );
            this.game.audio?.playSpatial?.('hit', basePos.x, basePos.y, 0, 0);
        } else if (event === 'LunarConjunction') {
            this.game.renderManager?.spawnDamageText?.(
                basePos.x,
                basePos.y - 60,
                '✨ LUNAR CONJUNCTION! Celestial Moonbeams boost Mana & Favor Regen +50%!',
                true,
                0x38bdf8,
            );
            this.game.audio?.playSpatial?.('build', basePos.x, basePos.y, 0, 0);
        }

        if (event !== 'None') {
            const detailPrefix = invokedByFaction !== undefined ? 'Summoned by Favor Rite · ' : '';
            (this.game as any).alerts?.push?.({
                category: 'objective',
                priority: 'high',
                title: `Celestial Omen: ${meta.label}`,
                detail: `${detailPrefix}${meta.shortEffect} (${Math.round(duration)}s)`,
                x: basePos.x,
                y: basePos.y,
                gameTimeSec: this.game.gameTime || 0,
            });
            this.game.renderManager?.addMinimapPing?.(basePos.x, basePos.y, meta.accentColor, 2.2);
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
        const basePos = this.getBasePosition(0);

        if (season === 'Winter') {
            GlobalCelestialState.isRiverFrozen = true;
            this.game.weatherManager?.setWeather?.('Blizzard', 180);
            this.game.mapManager?.setWaterFrozen?.(true);
            this.game.renderManager?.spawnDamageText?.(
                basePos.x,
                basePos.y - 60,
                '❄️ WINTER ARRIVES: Rivers Frozen into Walkable Ice Sheets!',
                true,
                0x93c5fd,
            );
            this.game.audio?.playSpatial?.('hit', basePos.x, basePos.y, 0, 0);
            (this.game as any).alerts?.push?.({
                category: 'objective',
                priority: 'high',
                title: 'Winter Freeze — Rivers Passable',
                detail: 'Blizzards roll in and frozen rivers open new flank routes',
                x: basePos.x,
                y: basePos.y,
                gameTimeSec: this.game.gameTime || 0,
            });
        } else if (prev === 'Winter' && season === 'Spring') {
            GlobalCelestialState.isRiverFrozen = false;
            this.game.weatherManager?.setWeather?.('Rain', 180);
            this.game.mapManager?.setWaterFrozen?.(false);
            this.game.renderManager?.spawnDamageText?.(
                basePos.x,
                basePos.y - 60,
                '🌸 SPRING THAW: Ice Melted, Flora Regrowth & +20% Lumber Gathering!',
                true,
                0x4ade80,
            );
            this.game.audio?.playSpatial?.('build', basePos.x, basePos.y, 0, 0);
        } else if (season === 'Summer') {
            this.game.weatherManager?.setWeather?.('Clear', 180);
            this.game.renderManager?.spawnDamageText?.(
                basePos.x,
                basePos.y - 60,
                '☀️ SUMMER HEATWAVE: Wildfires spread 2x faster & units gain +10% Speed!',
                true,
                0xf59e0b,
            );
            this.game.audio?.playSpatial?.('build', basePos.x, basePos.y, 0, 0);
        } else if (season === 'Autumn') {
            this.game.weatherManager?.setWeather?.('Sandstorm', 180);
            this.game.renderManager?.spawnDamageText?.(
                basePos.x,
                basePos.y - 60,
                '🍂 AUTUMN GALE: +35% Gathering Speed! Dry brush rustles.',
                true,
                0xd97706,
            );
            this.game.audio?.playSpatial?.('build', basePos.x, basePos.y, 0, 0);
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
                    this.game.combatManager?.spawnParticle?.(Transform.x[i], Transform.y[i], 0xa855f7, 1, 0.3, 0, -10);
                }
            }

            // 2. Humans (Iron Concord) - Sunlight Discipline (+2 HP/s regen in daylight)
            if (facName === 'Humans' && !isNight) {
                Combat.hp[i] = Math.min(Combat.maxHp[i], Combat.hp[i] + 2.0 * dt);
                if (simulationRandom() < 0.03) {
                    this.game.combatManager?.spawnParticle?.(Transform.x[i], Transform.y[i], 0xfde047, 1, 0.3, 0, -12);
                }
            }

            // 3. Verdant Wardens - Shade-veil (Invisibility while stationary at night)
            if (facName === 'NightElves' && isNight) {
                const isMoving = Math.hypot(Transform.x[i] - Transform.prevX[i], Transform.y[i] - Transform.prevY[i]) > 0.1;
                const isUnit =
                    UnitType[i] === 0 ||
                    UnitType[i] === 2 ||
                    UnitType[i] === 41 ||
                    UnitType[i] === 42 ||
                    UnitType[i] === 43 ||
                    UnitType[i] === 138;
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
                this.game.combatManager?.spawnParticle?.(
                    Transform.x[i],
                    Transform.y[i],
                    0xef4444,
                    1,
                    0.35,
                    (simulationRandom() - 0.5) * 15,
                    -15,
                );
            }
        }
    }
}
