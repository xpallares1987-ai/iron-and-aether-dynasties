import type { CelestialEventType } from '../ecs/Components';

export type WeatherKind = 'Clear' | 'Rain' | 'Blizzard' | 'Sandstorm' | 'Thunderstorm';

export type DayPhaseName =
    | 'Dawn'
    | 'Morning'
    | 'Midday'
    | 'GoldenHour'
    | 'Dusk'
    | 'Night'
    | 'PreDawn';

export interface DayNightLightingState {
    /** Normalized cycle time wrapped to [0, 240). */
    timeOfDay: number;
    /** True while sun is up ([0, 120)). */
    isDay: boolean;
    /** Human-readable phase label for HUD / tests. */
    phase: DayPhaseName;
    /** Normalized sun/moon elevation above horizon in [0, 1]. */
    celestialElevation: number;
    /** 2D unit direction vector pointing away from the active light source (direction shadows stretch). */
    shadowDirX: number;
    shadowDirY: number;
    /** Shadow length multiplier: compact (~0.54) at noon, dramatic (~1.75) at dawn/dusk, moderate (~0.92) at night. */
    shadowLength: number;
    /** Shadow tint color (cool violet at dawn/dusk, deep indigo at night, neutral charcoal at noon). */
    shadowColor: number;
    /** Base shadow opacity in [0, 0.55]. */
    shadowAlpha: number;
    /** Full-map Pixi ambient wash tint (applied to a white 0xffffff overlay). */
    ambientOverlayColor: number;
    /** Full-map Pixi ambient wash alpha in [0, 0.65]. */
    ambientOverlayAlpha: number;
    /** Strength of warm torch / tower / hero light pools in [0, 1]. */
    nightGlowFactor: number;
    /** 3D directional light offset direction (normalized vector pointing FROM target TO sun/moon). */
    sunDir3D: { x: number; y: number; z: number };
    /** 3D directional light hex color. */
    sunColor3D: number;
    /** 3D directional light intensity. */
    sunIntensity3D: number;
    /** 3D hemisphere sky color. */
    hemiSkyColor3D: number;
    /** 3D hemisphere ground bounce color. */
    hemiGroundColor3D: number;
    /** 3D hemisphere light intensity. */
    hemiIntensity3D: number;
    /** 3D WebGL clear / horizon sky color. */
    clearColor3D: number;
}

export interface EntityShadowSpec {
    contactRx: number;
    contactRy: number;
    castOffsetX: number;
    castOffsetY: number;
    castRx: number;
    castRy: number;
    castAngle: number;
    alpha: number;
    color: number;
}

export interface NightLightSpec {
    radius: number;
    innerRadius: number;
    color: number;
    coreColor: number;
    alpha: number;
}

export const DAY_CYCLE_SECONDS = 240;

interface LightingKeyframe {
    t: number;
    ambientColor: number;
    ambientAlpha: number;
    shadowColor: number;
    shadowAlpha: number;
    nightGlow: number;
    sunColor3D: number;
    sunIntensity3D: number;
    hemiSkyColor3D: number;
    hemiGroundColor3D: number;
    hemiIntensity3D: number;
    clearColor3D: number;
}

const KEYFRAMES: readonly LightingKeyframe[] = [
    {
        t: 0,
        ambientColor: 0xfb923c,
        ambientAlpha: 0.28,
        shadowColor: 0x1e1b3a,
        shadowAlpha: 0.30,
        nightGlow: 0.42,
        sunColor3D: 0xffb974,
        sunIntensity3D: 1.65,
        hemiSkyColor3D: 0xfed7aa,
        hemiGroundColor3D: 0x4c3549,
        hemiIntensity3D: 0.96,
        clearColor3D: 0x282138,
    },
    {
        t: 18,
        ambientColor: 0xfde047,
        ambientAlpha: 0.14,
        shadowColor: 0x1c1f33,
        shadowAlpha: 0.36,
        nightGlow: 0.10,
        sunColor3D: 0xffe29a,
        sunIntensity3D: 2.10,
        hemiSkyColor3D: 0xfff1c2,
        hemiGroundColor3D: 0x554330,
        hemiIntensity3D: 1.14,
        clearColor3D: 0x243044,
    },
    {
        t: 38,
        ambientColor: 0xfffbeb,
        ambientAlpha: 0.03,
        shadowColor: 0x111827,
        shadowAlpha: 0.39,
        nightGlow: 0.0,
        sunColor3D: 0xfff4dc,
        sunIntensity3D: 2.42,
        hemiSkyColor3D: 0xdbeafe,
        hemiGroundColor3D: 0x4e402d,
        hemiIntensity3D: 1.26,
        clearColor3D: 0x1e2c3d,
    },
    {
        t: 60,
        ambientColor: 0xffffff,
        ambientAlpha: 0.0,
        shadowColor: 0x0f172a,
        shadowAlpha: 0.41,
        nightGlow: 0.0,
        sunColor3D: 0xfff7e6,
        sunIntensity3D: 2.60,
        hemiSkyColor3D: 0xcfe3ff,
        hemiGroundColor3D: 0x52422e,
        hemiIntensity3D: 1.32,
        clearColor3D: 0x1b293b,
    },
    {
        t: 84,
        ambientColor: 0xfef08a,
        ambientAlpha: 0.05,
        shadowColor: 0x181c30,
        shadowAlpha: 0.37,
        nightGlow: 0.04,
        sunColor3D: 0xffe5a8,
        sunIntensity3D: 2.24,
        hemiSkyColor3D: 0xfde68a,
        hemiGroundColor3D: 0x4f3a28,
        hemiIntensity3D: 1.15,
        clearColor3D: 0x222938,
    },
    {
        t: 104,
        ambientColor: 0xf97316,
        ambientAlpha: 0.24,
        shadowColor: 0x211432,
        shadowAlpha: 0.33,
        nightGlow: 0.48,
        sunColor3D: 0xff8a47,
        sunIntensity3D: 1.68,
        hemiSkyColor3D: 0xfdba74,
        hemiGroundColor3D: 0x452436,
        hemiIntensity3D: 0.94,
        clearColor3D: 0x2c1b2e,
    },
    {
        t: 122,
        ambientColor: 0x1e1b4b,
        ambientAlpha: 0.40,
        shadowColor: 0x090d1f,
        shadowAlpha: 0.24,
        nightGlow: 0.86,
        sunColor3D: 0x7aa2f7,
        sunIntensity3D: 0.96,
        hemiSkyColor3D: 0x4f63a8,
        hemiGroundColor3D: 0x191d30,
        hemiIntensity3D: 0.68,
        clearColor3D: 0x10162a,
    },
    {
        t: 165,
        ambientColor: 0x0f172a,
        ambientAlpha: 0.48,
        shadowColor: 0x020617,
        shadowAlpha: 0.27,
        nightGlow: 1.0,
        sunColor3D: 0x93c5fd,
        sunIntensity3D: 1.06,
        hemiSkyColor3D: 0x3b528c,
        hemiGroundColor3D: 0x111726,
        hemiIntensity3D: 0.58,
        clearColor3D: 0x090e1c,
    },
    {
        t: 212,
        ambientColor: 0x1e1b4b,
        ambientAlpha: 0.43,
        shadowColor: 0x0f1229,
        shadowAlpha: 0.25,
        nightGlow: 0.88,
        sunColor3D: 0x818cf8,
        sunIntensity3D: 0.92,
        hemiSkyColor3D: 0x4c488f,
        hemiGroundColor3D: 0x1b1a30,
        hemiIntensity3D: 0.66,
        clearColor3D: 0x12152b,
    },
    {
        t: 228,
        ambientColor: 0x7c2d5c,
        ambientAlpha: 0.35,
        shadowColor: 0x18132e,
        shadowAlpha: 0.27,
        nightGlow: 0.66,
        sunColor3D: 0xf472b6,
        sunIntensity3D: 1.24,
        hemiSkyColor3D: 0xc084fc,
        hemiGroundColor3D: 0x2e1f36,
        hemiIntensity3D: 0.80,
        clearColor3D: 0x1f1930,
    },
];

export function clamp01(v: number): number {
    return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

export function lerp(a: number, b: number, t: number): number {
    return a + (b - a) * t;
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
    if (edge1 === edge0) return x < edge0 ? 0 : 1;
    const t = clamp01((x - edge0) / (edge1 - edge0));
    return t * t * (3 - 2 * t);
}

/** Smoothly interpolates two 24-bit RGB hex colors. */
export function lerpHexColor(a: number, b: number, t: number): number {
    const f = clamp01(t);
    const ar = (a >> 16) & 0xff;
    const ag = (a >> 8) & 0xff;
    const ab = a & 0xff;
    const br = (b >> 16) & 0xff;
    const bg = (b >> 8) & 0xff;
    const bb = b & 0xff;
    const r = Math.round(ar + (br - ar) * f);
    const g = Math.round(ag + (bg - ag) * f);
    const bl = Math.round(ab + (bb - ab) * f);
    return (r << 16) | (g << 8) | bl;
}

function wrapTime(timeOfDay: number): number {
    const m = timeOfDay % DAY_CYCLE_SECONDS;
    return m < 0 ? m + DAY_CYCLE_SECONDS : m;
}

function classifyPhase(t: number): DayPhaseName {
    if (t < 24) return 'Dawn';
    if (t < 46) return 'Morning';
    if (t < 86) return 'Midday';
    if (t < 112) return 'GoldenHour';
    if (t < 130) return 'Dusk';
    if (t < 214) return 'Night';
    return 'PreDawn';
}

function sampleKeyframes(t: number): { a: LightingKeyframe; b: LightingKeyframe; u: number } {
    const len = KEYFRAMES.length;
    for (let i = 0; i < len; i++) {
        const cur = KEYFRAMES[i];
        const next = KEYFRAMES[(i + 1) % len];
        const span = i === len - 1 ? DAY_CYCLE_SECONDS - cur.t + next.t : next.t - cur.t;
        const rel = i === len - 1
            ? (t >= cur.t ? t - cur.t : DAY_CYCLE_SECONDS - cur.t + t)
            : t - cur.t;
        if (rel >= 0 && rel <= span) {
            const u = smoothstep(0, 1, span > 0 ? rel / span : 0);
            return { a: cur, b: next, u };
        }
    }
    return { a: KEYFRAMES[0], b: KEYFRAMES[1], u: 0 };
}

/**
 * Computes continuous, real-time lighting & shadow parameters for both the 2D Pixi canvas
 * and the 3D Three.js renderer from the 240s day-night cycle, celestial events, and weather.
 */
export function computeDayNightLighting(
    rawTimeOfDay: number,
    celestialEvent: CelestialEventType = 'None',
    weather: WeatherKind = 'Clear',
    minDarkness: number = 0,
): DayNightLightingState {
    const t = wrapTime(rawTimeOfDay);
    const isDay = t < 120;
    const phase = classifyPhase(t);
    const { a, b, u } = sampleKeyframes(t);

    let ambientOverlayColor = lerpHexColor(a.ambientColor, b.ambientColor, u);
    let ambientOverlayAlpha = lerp(a.ambientAlpha, b.ambientAlpha, u);
    let shadowColor = lerpHexColor(a.shadowColor, b.shadowColor, u);
    let shadowAlpha = lerp(a.shadowAlpha, b.shadowAlpha, u);
    let nightGlowFactor = lerp(a.nightGlow, b.nightGlow, u);
    let sunColor3D = lerpHexColor(a.sunColor3D, b.sunColor3D, u);
    let sunIntensity3D = lerp(a.sunIntensity3D, b.sunIntensity3D, u);
    let hemiSkyColor3D = lerpHexColor(a.hemiSkyColor3D, b.hemiSkyColor3D, u);
    let hemiGroundColor3D = lerpHexColor(a.hemiGroundColor3D, b.hemiGroundColor3D, u);
    let hemiIntensity3D = lerp(a.hemiIntensity3D, b.hemiIntensity3D, u);
    let clearColor3D = lerpHexColor(a.clearColor3D, b.clearColor3D, u);

    // Continuous celestial arc: sun sweeps East -> Overhead -> West across [0, 120),
    // moon sweeps East -> Overhead -> West across [120, 240), with smooth twilight cross-fade.
    const dayPhase = clamp01(t / 120);
    const nightPhase = clamp01((t - 120) / 120);

    // Sun position vector (pointing from battlefield toward sun): +X East, +Y Up, +Z South
    const sunElev = Math.sin(dayPhase * Math.PI);
    const sunLx = Math.cos(dayPhase * Math.PI);
    const sunLy = 0.24 + 0.96 * sunElev;
    const sunLz = 0.36 + 0.14 * sunElev;

    // Moon position vector: slightly shallower arc
    const moonElev = Math.sin(nightPhase * Math.PI);
    const moonLx = Math.cos(nightPhase * Math.PI);
    const moonLy = 0.28 + 0.78 * moonElev;
    const moonLz = 0.42 + 0.10 * moonElev;

    // Smooth twilight handoff factor: 0 = sun dominant, 1 = moon dominant.
    let moonWeight: number;
    let twilightDamp = 1.0;
    if (t >= 112 && t <= 128) {
        moonWeight = smoothstep(112, 128, t);
        twilightDamp = 1 - 0.52 * Math.sin(moonWeight * Math.PI);
    } else if (t >= 232) {
        const w = smoothstep(232, 248, t);
        moonWeight = 1 - w;
        twilightDamp = 1 - 0.52 * Math.sin(w * Math.PI);
    } else if (t <= 8) {
        const w = smoothstep(-8, 8, t);
        moonWeight = 1 - w;
        twilightDamp = 1 - 0.52 * Math.sin(w * Math.PI);
    } else {
        moonWeight = isDay ? 0 : 1;
    }

    const lx = lerp(sunLx, moonLx, moonWeight);
    const ly = lerp(sunLy, moonLy, moonWeight);
    const lz = lerp(sunLz, moonLz, moonWeight);
    const lLen = Math.hypot(lx, ly, lz) || 1;
    const sunDir3D = { x: lx / lLen, y: ly / lLen, z: lz / lLen };

    // 2D shadow cast direction is opposite horizontal light direction (-lx, -lz).
    const horizLen = Math.hypot(lx, lz) || 1;
    const shadowDirX = -lx / horizLen;
    const shadowDirY = -lz / horizLen;

    const celestialElevation = lerp(sunElev, moonElev, moonWeight);
    // Low sun => long dramatic shadows (~1.78); high noon => compact (~0.54); night moon => ~0.92.
    const dayShadowLen = lerp(1.78, 0.54, Math.pow(sunElev, 1.15));
    const nightShadowLen = lerp(1.24, 0.88, Math.pow(moonElev, 1.0));
    const shadowLength = lerp(dayShadowLen, nightShadowLen, moonWeight);
    shadowAlpha *= twilightDamp;

    // Weather overcast attenuation
    if (weather === 'Rain') {
        shadowAlpha *= 0.55;
        sunIntensity3D *= 0.72;
        ambientOverlayColor = lerpHexColor(ambientOverlayColor, 0x334155, 0.30);
        ambientOverlayAlpha = Math.max(ambientOverlayAlpha, 0.14);
    } else if (weather === 'Blizzard') {
        shadowAlpha *= 0.42;
        sunIntensity3D *= 0.64;
        ambientOverlayColor = lerpHexColor(ambientOverlayColor, 0x93c5fd, 0.35);
        ambientOverlayAlpha = Math.max(ambientOverlayAlpha, 0.16);
        hemiSkyColor3D = lerpHexColor(hemiSkyColor3D, 0xdbeafe, 0.45);
    } else if (weather === 'Sandstorm') {
        shadowAlpha *= 0.52;
        sunIntensity3D *= 0.78;
        ambientOverlayColor = lerpHexColor(ambientOverlayColor, 0xd97706, 0.42);
        ambientOverlayAlpha = Math.max(ambientOverlayAlpha, 0.20);
        sunColor3D = lerpHexColor(sunColor3D, 0xfbbf24, 0.45);
    } else if (weather === 'Thunderstorm') {
        shadowAlpha *= 0.34;
        sunIntensity3D *= 0.54;
        ambientOverlayColor = lerpHexColor(ambientOverlayColor, 0x0f172a, 0.55);
        ambientOverlayAlpha = Math.max(ambientOverlayAlpha, 0.30);
        nightGlowFactor = Math.max(nightGlowFactor, 0.45);
    }

    // Celestial event overrides
    if (celestialEvent === 'BloodMoon') {
        ambientOverlayColor = 0x7f1d1d;
        ambientOverlayAlpha = 0.50;
        shadowColor = 0x2b0707;
        shadowAlpha = Math.max(0.24, shadowAlpha * 0.95);
        nightGlowFactor = Math.max(nightGlowFactor, 0.94);
        sunColor3D = 0xf87171;
        sunIntensity3D = 1.35;
        hemiSkyColor3D = 0x991b1b;
        hemiGroundColor3D = 0x2b1111;
        hemiIntensity3D = 0.72;
        clearColor3D = 0x20090c;
    } else if (celestialEvent === 'SolarEclipse') {
        ambientOverlayColor = 0x020617;
        ambientOverlayAlpha = 0.64;
        shadowColor = 0x020617;
        shadowAlpha *= 0.45;
        nightGlowFactor = 1.0;
        sunColor3D = 0x6366f1;
        sunIntensity3D = 0.58;
        hemiSkyColor3D = 0x1e1b4b;
        hemiGroundColor3D = 0x090d1a;
        hemiIntensity3D = 0.44;
        clearColor3D = 0x040712;
    } else if (celestialEvent === 'LunarConjunction') {
        ambientOverlayColor = 0x38bdf8;
        ambientOverlayAlpha = 0.30;
        shadowColor = 0x0c1e35;
        shadowAlpha = Math.min(0.46, Math.max(0.26, shadowAlpha * 1.15));
        nightGlowFactor = Math.max(nightGlowFactor, 0.80);
        sunColor3D = 0x7dd3fc;
        sunIntensity3D = 1.55;
        hemiSkyColor3D = 0x38bdf8;
        hemiGroundColor3D = 0x13263d;
        hemiIntensity3D = 0.88;
        clearColor3D = 0x0c1f33;
    }

    // Scenario darkness floor (e.g., nocturnal campaign missions)
    if (minDarkness > 0 && ambientOverlayAlpha < minDarkness) {
        const boost = clamp01((minDarkness - ambientOverlayAlpha) / 0.55);
        ambientOverlayAlpha = minDarkness;
        ambientOverlayColor = lerpHexColor(ambientOverlayColor, 0x0f172a, boost);
        nightGlowFactor = Math.max(nightGlowFactor, clamp01(minDarkness * 1.65));
        sunIntensity3D = lerp(sunIntensity3D, 0.95, boost);
        hemiIntensity3D = lerp(hemiIntensity3D, 0.62, boost);
    }

    return {
        timeOfDay: t,
        isDay,
        phase,
        celestialElevation,
        shadowDirX,
        shadowDirY,
        shadowLength,
        shadowColor,
        shadowAlpha: Math.min(0.55, Math.max(0, shadowAlpha)),
        ambientOverlayColor,
        ambientOverlayAlpha: Math.min(0.65, Math.max(0, ambientOverlayAlpha)),
        nightGlowFactor: clamp01(nightGlowFactor),
        sunDir3D,
        sunColor3D,
        sunIntensity3D,
        hemiSkyColor3D,
        hemiGroundColor3D,
        hemiIntensity3D,
        clearColor3D,
    };
}

/**
 * Computes the ground-contact and directional cast shadow geometry for a 2D canvas entity.
 * Flying units (altitudeZ > 0) detach and drift along the sun's cast direction while softening.
 */
export function computeEntityShadowSpec(
    baseRadius: number,
    isStructure: boolean,
    isHero: boolean,
    isFlying: boolean,
    altitudeZ: number,
    lighting: DayNightLightingState,
): EntityShadowSpec {
    const r = Math.max(6, baseRadius);
    const heightScale = isStructure ? 1.38 : (isHero ? 1.18 : 0.92);
    const castDistance = r * 0.55 * lighting.shadowLength * heightScale;
    const alt = Math.max(0, altitudeZ) + (isFlying ? Math.max(14, r * 0.85) : 0);
    const altShift = alt * (0.45 + lighting.shadowLength * 0.35);

    const castOffsetX = lighting.shadowDirX * (castDistance + altShift);
    const castOffsetY = lighting.shadowDirY * (castDistance + altShift) + r * 0.22;

    const altitudeAtten = isFlying || altitudeZ > 1 ? Math.max(0.42, 1 - alt / 110) : 1.0;
    const stretch = isStructure ? 1.0 + lighting.shadowLength * 0.34 : 0.95 + lighting.shadowLength * 0.42;

    return {
        contactRx: isFlying ? r * 0.68 : r * (isStructure ? 1.06 : 0.78),
        contactRy: isFlying ? r * 0.36 : r * (isStructure ? 0.56 : 0.42),
        castRx: r * (isStructure ? 0.96 : 0.72) * stretch * altitudeAtten,
        castRy: r * (isStructure ? 0.58 : 0.38) * altitudeAtten,
        castOffsetX,
        castOffsetY,
        castAngle: Math.atan2(lighting.shadowDirY, lighting.shadowDirX),
        alpha: lighting.shadowAlpha * (isStructure ? 1.12 : 0.95) * altitudeAtten,
        color: lighting.shadowColor,
    };
}

/**
 * Computes warm flickering torch / hearth / arcane glow specs for structures, heroes, casters,
 * and incendiary projectiles during dusk, night, eclipses, and dark scenarios.
 */
export function computeNightLightSpec(
    unitType: number,
    isStructure: boolean,
    isHero: boolean,
    isProjectile: boolean,
    lighting: DayNightLightingState,
    timeSec: number,
    entityId: number,
): NightLightSpec | null {
    const glow = lighting.nightGlowFactor;
    if (glow <= 0.03) return null;

    const flicker = 0.91 + 0.09 * Math.sin(timeSec * 6.4 + entityId * 1.73);

    if (isProjectile) {
        return {
            radius: 26 * flicker,
            innerRadius: 10 * flicker,
            color: 0xf97316,
            coreColor: 0xfef08a,
            alpha: 0.30 * glow,
        };
    }

    if (isStructure) {
        // Magic Towers / Power Generators / Obelisks => arcane cyan-violet glow
        if (unitType === 23 || (unitType >= 260 && unitType <= 263)) {
            return {
                radius: 86 * flicker,
                innerRadius: 34 * flicker,
                color: 0x38bdf8,
                coreColor: 0xe0f2fe,
                alpha: 0.34 * glow,
            };
        }
        // Town Halls, Castles, Keeps, Citadels
        if (unitType === 5 || unitType === 10 || unitType === 240) {
            return {
                radius: 112 * flicker,
                innerRadius: 46 * flicker,
                color: 0xf59e0b,
                coreColor: 0xfef3c7,
                alpha: 0.36 * glow,
            };
        }
        // Watchtowers / Cannon Towers
        if (unitType === 4 || unitType === 22) {
            return {
                radius: 82 * flicker,
                innerRadius: 30 * flicker,
                color: 0xfb923c,
                coreColor: 0xfef08a,
                alpha: 0.34 * glow,
            };
        }
        // Walls & Gates: subtle battlement sconce
        if (unitType === 11 || unitType === 32) {
            return {
                radius: 42 * flicker,
                innerRadius: 16 * flicker,
                color: 0xf59e0b,
                coreColor: 0xfde68a,
                alpha: 0.18 * glow,
            };
        }
        // Barracks, Blacksmith, Workshop, Mills, Mines
        return {
            radius: 72 * flicker,
            innerRadius: 28 * flicker,
            color: 0xf59e0b,
            coreColor: 0xfde68a,
            alpha: 0.28 * glow,
        };
    }

    if (isHero || unitType === 15) {
        return {
            radius: 60 * flicker,
            innerRadius: 24 * flicker,
            color: 0xfacc15,
            coreColor: 0xfef9c3,
            alpha: 0.30 * glow,
        };
    }

    // Mages, Healers, Necromancers emit subtle arcane lantern glow
    if (unitType === 6 || unitType === 20 || unitType === 24) {
        const isNecro = unitType === 20;
        return {
            radius: 44 * flicker,
            innerRadius: 16 * flicker,
            color: isNecro ? 0xa855f7 : 0x60a5fa,
            coreColor: isNecro ? 0xf3e8ff : 0xe0f2fe,
            alpha: 0.24 * glow,
        };
    }

    return null;
}
