import { describe, it, expect, beforeEach } from 'vitest';
import { WeatherManager } from '../WeatherManager';
import {
    computeEnvironmentGroundSpeedMultiplier,
    computeEnvironmentModifiers,
    computeVisionMultiplier,
    formatDayPhaseLabel,
} from '../WeatherModifiers';
import { computeTerrainTileModifiers } from '../../map/TerrainTactics';
import { TileType } from '../../map/MapGenerator';
import { calculateDamage } from '../../combat/DamageCalculator';
import {
    ActiveEntities,
    Combat,
    ComponentMask,
    Faction,
    Flying,
    GarrisonedIn,
    GlobalCelestialState,
    Masks,
    MoraleState,
    SacredSiteState,
    Transform,
    UnitType,
} from '../../ecs/Components';
import { seedSimulationRandom } from '../../core/DeterministicRandom';

function resetTestEntities(): void {
    while (ActiveEntities.count > 0) {
        const id = ActiveEntities.dense[ActiveEntities.count - 1];
        Masks[id] = 0;
        ActiveEntities.remove(id);
    }
    Masks.fill(0);
}

describe('WeatherManager 3-Front Forecast & Thaw Warning', () => {
    beforeEach(() => {
        seedSimulationRandom(42);
    });

    it('initializes a 3-front forecast timeline with monotonic ETAs and outlook almanac', () => {
        const mockGame = {
            mapManager: { setWaterFrozen: () => {}, isWaterFrozen: false },
            renderManager: { spawnDamageText: () => {} },
            audio: { playWeatherAmbience: () => {} },
            camera: { x: 0, y: 0, scale: 1 },
        } as any;

        const wm = new WeatherManager(mockGame);
        wm.init();

        const [now, next, outlook] = wm.getForecastTimeline();
        expect(now.weather).toBe('Clear');
        expect(now.etaSecs).toBe(0);
        expect(now.durationSecs).toBeGreaterThan(0);
        expect(next.etaSecs).toBe(now.durationSecs);
        expect(outlook.etaSecs).toBeGreaterThan(next.etaSecs);
        expect(next.weather).not.toBe(now.weather);
        expect(outlook.weather).not.toBe(next.weather);

        const almanac = wm.getForecastAlmanac();
        expect(almanac.current.id).toBe('Clear');
        expect(almanac.next.id).toBe(next.weather);
        expect(almanac.outlook.id).toBe(outlook.weather);
        expect(almanac.outlook.etaSecs).toBe(outlook.etaSecs);
    });

    it('raises thaw warning during Blizzard with <= 15s remaining before thawing into non-Blizzard weather', () => {
        let frozen = false;
        const mockGame = {
            mapManager: {
                playerBase: { x: 200, y: 200 },
                get isWaterFrozen() { return frozen; },
                setWaterFrozen: (v: boolean) => { frozen = v; },
            },
            renderManager: { spawnDamageText: () => {} },
            audio: { playWeatherAmbience: () => {}, playSpatial: () => {} },
            camera: { x: 0, y: 0, scale: 1 },
        } as any;

        const wm = new WeatherManager(mockGame);
        wm.setWeather('Blizzard', 25);
        const [, upcomingFront] = wm.getForecastTimeline();
        expect(upcomingFront.weather).not.toBe('Blizzard');

        expect(frozen).toBe(true);
        expect(wm.isThawWarning).toBe(false);

        wm.update(21); // 4s remaining (<= 5s) -> triggers thaw warning
        expect(wm.isThawWarning).toBe(true);

        wm.update(6); // transitions to next non-Blizzard front -> unfreezes water
        expect(wm.currentWeather).toBe(upcomingFront.weather);
        expect(frozen).toBe(false);
        expect(wm.isThawWarning).toBe(false);
    });
});

describe('WeatherModifiers & Day-Night Cycle Computation', () => {
    it('computes combined Fog of War vision multiplier across night darkness, weather, and Solar Eclipse', () => {
        expect(computeVisionMultiplier(0, 'Clear', 'None')).toBeCloseTo(1.0, 4);
        expect(computeVisionMultiplier(0, 'Sandstorm', 'None')).toBeCloseTo(0.5, 4);
        expect(computeVisionMultiplier(0, 'Blizzard', 'None')).toBeCloseTo(0.8, 4);
        expect(computeVisionMultiplier(0, 'Clear', 'SolarEclipse')).toBeCloseTo(0.6, 4);
        // Combined deep night + sandstorm + solar eclipse clamps cleanly at floor 0.35
        expect(computeVisionMultiplier(0.6, 'Sandstorm', 'SolarEclipse')).toBeCloseTo(0.35, 4);
    });

    it('computes combined ground movement speed for weather and seasons', () => {
        expect(computeEnvironmentGroundSpeedMultiplier('Clear', 'Spring')).toBeCloseTo(1.0, 4);
        expect(computeEnvironmentGroundSpeedMultiplier('Clear', 'Summer')).toBeCloseTo(1.1, 4);
        expect(computeEnvironmentGroundSpeedMultiplier('Blizzard', 'Winter')).toBeCloseTo(0.8, 4);
        expect(computeEnvironmentGroundSpeedMultiplier('Blizzard', 'Summer')).toBeCloseTo(0.88, 4);
        expect(computeEnvironmentGroundSpeedMultiplier('Sandstorm', 'Autumn')).toBeCloseTo(0.92, 4);
    });

    it('surfaces accurate directional modifier chips for Sandstorm, Rain, Blizzard Thaw, and Blood Moon', () => {
        const sand = computeEnvironmentModifiers({
            weather: 'Sandstorm',
            timeOfDay: 60,
            dayCount: 2,
            isDay: true,
            season: 'Summer',
            celestialEvent: 'BloodMoon',
            darkness: 0.1,
            isWaterFrozen: false,
            isThawWarning: false,
        });

        expect(sand.phase).toBe('Midday');
        expect(formatDayPhaseLabel(sand.phase)).toBe('Midday');
        expect(sand.evasionChance).toBeCloseTo(0.15, 4);
        expect(sand.allDamageMultiplier).toBeCloseTo(1.15, 4);
        expect(sand.chips.some((c) => c.id === 'blood_moon' && c.tone === 'alert')).toBe(true);
        expect(sand.chips.some((c) => c.id === 'vision' && c.tone === 'debuff')).toBe(true);
        expect(sand.chips.some((c) => c.id === 'evasion' && c.tone === 'buff')).toBe(true);

        const thaw = computeEnvironmentModifiers({
            weather: 'Blizzard',
            timeOfDay: 190,
            dayCount: 3,
            isDay: false,
            season: 'Winter',
            celestialEvent: 'None',
            darkness: 0.5,
            isWaterFrozen: true,
            isThawWarning: true,
        });
        expect(thaw.chips[0].id).toBe('thaw_warning');
        expect(thaw.chips[0].tone).toBe('alert');
    });
});

describe('TerrainTactics Footing & DamageCalculator Weather/Terrain Integration', () => {
    beforeEach(() => {
        resetTestEntities();
        seedSimulationRandom(123);
        GlobalCelestialState.isDay = true;
        GlobalCelestialState.timeOfDay = 30;
        GlobalCelestialState.currentEvent = 'None';
        GlobalCelestialState.currentSeason = 'Spring';
        SacredSiteState.controllingFaction.fill(-1);
    });

    it('computes distinct tactical footing modifiers for roads, ridges, blight, sand, snow, and frozen ice', () => {
        const ice = computeTerrainTileModifiers(TileType.Water, 0, true, 'Humans');
        expect(ice.name).toBe('Frozen Ice Bridge');
        expect(ice.damageTakenMultiplier).toBeCloseTo(1.12, 4);
        expect(ice.speedMultiplier).toBeCloseTo(0.92, 4);

        const ridge = computeTerrainTileModifiers(TileType.Grass, 2, false, 'Humans');
        expect(ridge.name).toBe('High Ground Ridge');
        expect(ridge.damageTakenMultiplier).toBeCloseTo(0.92, 4);
        expect(ridge.visionMultiplier).toBeCloseTo(1.25, 4);

        const undeadBlight = computeTerrainTileModifiers(TileType.Blight, 1, false, 'Undead');
        expect(undeadBlight.tone).toBe('buff');
        expect(undeadBlight.speedMultiplier).toBeCloseTo(1.15, 4);
        expect(undeadBlight.damageTakenMultiplier).toBeCloseTo(0.92, 4);

        const livingBlight = computeTerrainTileModifiers(TileType.Blight, 1, false, 'Humans');
        expect(livingBlight.tone).toBe('debuff');
        expect(livingBlight.speedMultiplier).toBeCloseTo(0.92, 4);

        const road = computeTerrainTileModifiers(TileType.Dirt, 1, false, 'Orcs');
        expect(road.name).toBe('Marching Road');
        expect(road.speedMultiplier).toBeCloseTo(1.08, 4);
    });

    it('applies Rain/Blizzard ranged penalty, Thunderstorm magic boost, and target terrain footing in calculateDamage', () => {
        const attacker = 1;
        const target = 2;
        Masks[attacker] = ComponentMask.Transform | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType;
        Masks[target] = ComponentMask.Transform | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType;
        Faction[attacker] = 0;
        Faction[target] = 1;
        UnitType[attacker] = 2; // Archer
        UnitType[target] = 0; // Footman
        Flying[attacker] = 0;
        Flying[target] = 0;
        GarrisonedIn[target] = -1;
        MoraleState.formationType[attacker] = 0;
        MoraleState.formationType[target] = 0;
        Transform.x[attacker] = 100;
        Transform.y[attacker] = 100;
        Transform.x[target] = 200;
        Transform.y[target] = 100;
        Combat.hp[target] = 200;
        Combat.maxHp[target] = 200;

        // Piercing (1) vs Light (0) -> base 1.5x -> 150 dmg in Clear weather on Grass
        const clearRanged = calculateDamage(100, 1, 0, target, attacker, {
            playerFaction: 'Orcs',
            aiFaction: 'Undead',
            currentWeather: 'Clear',
            targetTile: TileType.Grass,
            targetElevation: 1,
        });
        expect(clearRanged).toBeCloseTo(150, 3);

        // Rain: -25% piercing damage -> 112.5
        const rainRanged = calculateDamage(100, 1, 0, target, attacker, {
            playerFaction: 'Orcs',
            aiFaction: 'Undead',
            currentWeather: 'Rain',
            targetTile: TileType.Grass,
            targetElevation: 1,
        });
        expect(rainRanged).toBeCloseTo(112.5, 3);

        // Blizzard: -10% piercing damage, target exposed on Frozen Ice (+12% dmg taken) -> 150 * 0.9 * 1.12 = 151.2
        const blizzardIce = calculateDamage(100, 1, 0, target, attacker, {
            playerFaction: 'Orcs',
            aiFaction: 'Undead',
            currentWeather: 'Blizzard',
            targetTile: TileType.Water,
            targetElevation: 0,
            isWaterFrozen: true,
        });
        expect(blizzardIce).toBeCloseTo(151.2, 3);

        // Thunderstorm: +25% magic (2) vs Heavy (1) -> base 1.5x * 1.25 = 187.5
        const stormMagic = calculateDamage(100, 2, 1, target, attacker, {
            playerFaction: 'Orcs',
            aiFaction: 'Undead',
            currentWeather: 'Thunderstorm',
            targetTile: TileType.Grass,
            targetElevation: 1,
        });
        expect(stormMagic).toBeCloseTo(187.5, 3);

        // High ground ridge footing reduces incoming damage by 8% -> 150 * 0.92 = 138
        const ridgeTarget = calculateDamage(100, 1, 0, target, attacker, {
            playerFaction: 'Orcs',
            aiFaction: 'Undead',
            currentWeather: 'Clear',
            targetTile: TileType.Grass,
            targetElevation: 2,
        });
        expect(ridgeTarget).toBeCloseTo(138, 3);
    });
});
