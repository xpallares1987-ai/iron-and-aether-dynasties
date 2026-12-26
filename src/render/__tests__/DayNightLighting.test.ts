import { describe, it, expect } from 'vitest';
import {
    DAY_CYCLE_SECONDS,
    computeDayNightLighting,
    computeEntityShadowSpec,
    computeNightLightSpec,
    lerpHexColor,
    smoothstep,
} from '../DayNightLighting';

describe('DayNightLighting', () => {
    it('lerpHexColor smoothly blends RGB channels and clamps t', () => {
        expect(lerpHexColor(0x000000, 0xffffff, 0)).toBe(0x000000);
        expect(lerpHexColor(0x000000, 0xffffff, 1)).toBe(0xffffff);
        expect(lerpHexColor(0xff0000, 0x0000ff, 0.5)).toBe(0x800080);
        expect(lerpHexColor(0x102030, 0x405060, -2)).toBe(0x102030);
        expect(lerpHexColor(0x102030, 0x405060, 5)).toBe(0x405060);
    });

    it('smoothstep yields 0 at edge0, 0.5 at midpoint, and 1 at edge1', () => {
        expect(smoothstep(10, 20, 5)).toBe(0);
        expect(smoothstep(10, 20, 15)).toBeCloseTo(0.5, 5);
        expect(smoothstep(10, 20, 25)).toBe(1);
    });

    it('transitions continuously around the full 240s cycle with no abrupt alpha or shadow jumps', () => {
        let prev = computeDayNightLighting(0, 'None', 'Clear');
        for (let t = 1; t <= DAY_CYCLE_SECONDS; t++) {
            const cur = computeDayNightLighting(t, 'None', 'Clear');
            expect(Math.abs(cur.ambientOverlayAlpha - prev.ambientOverlayAlpha)).toBeLessThan(0.05);
            expect(Math.abs(cur.shadowAlpha - prev.shadowAlpha)).toBeLessThan(0.06);
            expect(Math.abs(cur.shadowLength - prev.shadowLength)).toBeLessThan(0.12);
            expect(Math.abs(cur.nightGlowFactor - prev.nightGlowFactor)).toBeLessThan(0.08);
            expect(Math.hypot(cur.shadowDirX, cur.shadowDirY)).toBeCloseTo(1, 5);
            expect(Math.hypot(cur.sunDir3D.x, cur.sunDir3D.y, cur.sunDir3D.z)).toBeCloseTo(1, 5);
            prev = cur;
        }
    });

    it('produces compact overhead shadows at noon and long dramatic shadows at dawn and golden hour', () => {
        const dawn = computeDayNightLighting(10, 'None', 'Clear');
        const noon = computeDayNightLighting(60, 'None', 'Clear');
        const golden = computeDayNightLighting(106, 'None', 'Clear');
        const midnight = computeDayNightLighting(165, 'None', 'Clear');

        expect(noon.phase).toBe('Midday');
        expect(noon.ambientOverlayAlpha).toBeCloseTo(0, 4);
        expect(noon.nightGlowFactor).toBe(0);
        expect(noon.shadowLength).toBeLessThan(0.65);

        expect(dawn.shadowLength).toBeGreaterThan(1.3);
        expect(golden.shadowLength).toBeGreaterThan(1.3);
        // Sun rises in the East (+X) so dawn casts shadows West (-X); sets in the West (-X) so dusk casts East (+X).
        expect(dawn.shadowDirX).toBeLessThan(-0.5);
        expect(golden.shadowDirX).toBeGreaterThan(0.5);

        expect(midnight.phase).toBe('Night');
        expect(midnight.isDay).toBe(false);
        expect(midnight.ambientOverlayAlpha).toBeGreaterThan(0.4);
        expect(midnight.nightGlowFactor).toBeGreaterThan(0.9);
        expect(midnight.sunIntensity3D).toBeLessThan(noon.sunIntensity3D);
    });

    it('applies celestial event overrides for BloodMoon, SolarEclipse, and LunarConjunction', () => {
        const blood = computeDayNightLighting(60, 'BloodMoon', 'Clear');
        const eclipse = computeDayNightLighting(60, 'SolarEclipse', 'Clear');
        const lunar = computeDayNightLighting(60, 'LunarConjunction', 'Clear');

        expect(blood.ambientOverlayColor).toBe(0x7f1d1d);
        expect(blood.nightGlowFactor).toBeGreaterThan(0.9);

        expect(eclipse.ambientOverlayColor).toBe(0x020617);
        expect(eclipse.ambientOverlayAlpha).toBeGreaterThan(0.6);
        expect(eclipse.nightGlowFactor).toBe(1);

        expect(lunar.ambientOverlayColor).toBe(0x38bdf8);
        expect(lunar.sunColor3D).toBe(0x7dd3fc);
    });

    it('softens cast shadows during overcast weather and enforces scenario minDarkness', () => {
        const clear = computeDayNightLighting(60, 'None', 'Clear');
        const rain = computeDayNightLighting(60, 'None', 'Rain');
        const storm = computeDayNightLighting(60, 'None', 'Thunderstorm');
        const darkMission = computeDayNightLighting(60, 'None', 'Clear', 0.6);

        expect(rain.shadowAlpha).toBeLessThan(clear.shadowAlpha);
        expect(storm.shadowAlpha).toBeLessThan(rain.shadowAlpha);
        expect(storm.nightGlowFactor).toBeGreaterThan(0.4);

        expect(darkMission.ambientOverlayAlpha).toBeGreaterThanOrEqual(0.6);
        expect(darkMission.nightGlowFactor).toBeGreaterThan(0.8);
    });

    it('offsets flying unit shadows by altitude and elongates structure shadows with sun angle', () => {
        const golden = computeDayNightLighting(105, 'None', 'Clear');
        const infantry = computeEntityShadowSpec(10, false, false, false, 0, golden);
        const flyer = computeEntityShadowSpec(10, false, false, true, 32, golden);
        const castle = computeEntityShadowSpec(28, true, false, false, 0, golden);

        const infantryDist = Math.hypot(infantry.castOffsetX, infantry.castOffsetY);
        const flyerDist = Math.hypot(flyer.castOffsetX, flyer.castOffsetY);
        expect(flyerDist).toBeGreaterThan(infantryDist * 1.8);
        expect(flyer.alpha).toBeLessThan(infantry.alpha);
        expect(castle.castRx).toBeGreaterThan(infantry.castRx * 2);
    });

    it('emits flickering night light pools for structures, towers, heroes, and projectiles only when dark', () => {
        const noon = computeDayNightLighting(60, 'None', 'Clear');
        const night = computeDayNightLighting(165, 'None', 'Clear');

        expect(computeNightLightSpec(5, true, false, false, noon, 10, 1)).toBeNull();

        const hallLight = computeNightLightSpec(5, true, false, false, night, 10, 1);
        const magicTower = computeNightLightSpec(23, true, false, false, night, 10, 2);
        const heroLight = computeNightLightSpec(0, false, true, false, night, 10, 3);
        const archerLight = computeNightLightSpec(2, false, false, false, night, 10, 4);
        const projLight = computeNightLightSpec(3, false, false, true, night, 10, 5);

        expect(hallLight).not.toBeNull();
        expect(hallLight!.radius).toBeGreaterThan(90);
        expect(magicTower!.color).toBe(0x38bdf8);
        expect(heroLight!.color).toBe(0xfacc15);
        expect(archerLight).toBeNull();
        expect(projLight!.color).toBe(0xf97316);
    });
});
