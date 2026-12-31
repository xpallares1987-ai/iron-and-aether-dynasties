import { h } from '../dom';

export interface TiltRectLike {
    left: number;
    top: number;
    width: number;
    height: number;
}

export interface CardTiltMetrics {
    /** Normalized horizontal offset in [-1, 1] (-1 = left edge, +1 = right edge) */
    normX: number;
    /** Normalized vertical offset in [-1, 1] (-1 = top edge, +1 = bottom edge) */
    normY: number;
    /** CSS rotateX angle in degrees (tilting top away when cursor is near top) */
    rotateX: number;
    /** CSS rotateY angle in degrees (tilting right side forward when cursor is near right) */
    rotateY: number;
    /** Glare hotspot X percentage in [0, 100] */
    glareX: number;
    /** Glare hotspot Y percentage in [0, 100] */
    glareY: number;
}

export interface ArtifactTiltOptions {
    /** Maximum pitch/yaw tilt in degrees. Defaults to 10. */
    maxTiltDeg?: number;
    /** Accent color for dynamic hover sparkle motes. */
    accentColor?: string;
    /** Whether to emit pointer-trail shimmer sparks on hover move. Defaults to true. */
    emitHoverSparks?: boolean;
    /** Minimum interval in ms between spawned hover sparks. Defaults to 45. */
    sparkIntervalMs?: number;
    /** Maximum concurrent hover sparks inside the particle layer. Defaults to 12. */
    maxHoverSparks?: number;
}

interface AmbientMoteSeed {
    leftPct: number;
    topPct: number;
    sizePx: number;
    durationSec: number;
    delaySec: number;
    driftX: number;
}

const AMBIENT_MOTE_SEEDS: readonly AmbientMoteSeed[] = [
    { leftPct: 8, topPct: 78, sizePx: 4, durationSec: 3.4, delaySec: 0.0, driftX: 8 },
    { leftPct: 16, topPct: 32, sizePx: 3, durationSec: 4.1, delaySec: 0.5, driftX: -6 },
    { leftPct: 27, topPct: 84, sizePx: 5, durationSec: 3.8, delaySec: 1.1, driftX: 10 },
    { leftPct: 39, topPct: 68, sizePx: 3, durationSec: 4.4, delaySec: 0.3, driftX: -9 },
    { leftPct: 52, topPct: 88, sizePx: 4, durationSec: 3.2, delaySec: 1.6, driftX: 7 },
    { leftPct: 64, topPct: 26, sizePx: 3, durationSec: 4.6, delaySec: 0.9, driftX: -8 },
    { leftPct: 74, topPct: 80, sizePx: 5, durationSec: 3.6, delaySec: 1.9, driftX: 9 },
    { leftPct: 83, topPct: 48, sizePx: 3, durationSec: 4.2, delaySec: 0.4, driftX: -7 },
    { leftPct: 91, topPct: 74, sizePx: 4, durationSec: 3.5, delaySec: 1.3, driftX: -10 },
    { leftPct: 45, topPct: 22, sizePx: 4, durationSec: 4.0, delaySec: 2.1, driftX: 6 },
    { leftPct: 21, topPct: 56, sizePx: 3, durationSec: 3.9, delaySec: 1.7, driftX: 5 },
    { leftPct: 69, topPct: 60, sizePx: 4, durationSec: 3.7, delaySec: 0.7, driftX: -6 },
];

function clamp(val: number, min: number, max: number): number {
    if (!Number.isFinite(val)) return 0;
    return Math.max(min, Math.min(max, val));
}

function roundTo2(val: number): number {
    const rounded = Math.round(val * 100) / 100;
    return rounded === 0 ? 0 : rounded;
}

/**
 * Pure computation converting pointer coordinates over a card rect into
 * 3D perspective rotation angles and glare hotspot percentages.
 */
export function computeCardTiltMetrics(
    clientX: number,
    clientY: number,
    rect: TiltRectLike,
    maxTiltDeg = 10,
): CardTiltMetrics {
    if (rect.width <= 0 || rect.height <= 0) {
        return {
            normX: 0,
            normY: 0,
            rotateX: 0,
            rotateY: 0,
            glareX: 50,
            glareY: 50,
        };
    }

    const relX = clamp((clientX - rect.left) / rect.width, 0, 1);
    const relY = clamp((clientY - rect.top) / rect.height, 0, 1);
    const normX = relX * 2 - 1;
    const normY = relY * 2 - 1;

    // Moving cursor up (normY < 0) pitches top edge slightly backward (+rotateX);
    // moving cursor right (normX > 0) turns right edge forward (+rotateY).
    const rotateX = roundTo2(-normY * maxTiltDeg);
    const rotateY = roundTo2(normX * maxTiltDeg);
    const glareX = roundTo2(relX * 100);
    const glareY = roundTo2(relY * 100);

    return {
        normX: roundTo2(normX),
        normY: roundTo2(normY),
        rotateX,
        rotateY,
        glareX,
        glareY,
    };
}

function prefersReducedMotion(): boolean {
    try {
        if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
            return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        }
    } catch {
        // Ignore matchMedia absence in headless tests.
    }
    return false;
}

function setCssVar(el: HTMLElement, name: string, value: string): void {
    const styleObj = el.style as unknown as {
        setProperty?: (prop: string, val: string) => void;
        cssText?: string;
    };
    if (styleObj && typeof styleObj.setProperty === 'function') {
        styleObj.setProperty(name, value);
    } else if (styleObj && typeof styleObj.cssText === 'string') {
        const pattern = new RegExp(`${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}:[^;]*;?`, 'g');
        const stripped = styleObj.cssText.replace(pattern, '').trim();
        styleObj.cssText = stripped ? `${stripped} ${name}: ${value};` : `${name}: ${value};`;
    }
}

/**
 * Creates a declarative ambient particle shimmer layer + specular glare foil
 * overlay to be placed inside an active mythical artifact card.
 */
export function buildArtifactShimmerLayers(
    accentColor: string,
    isLegendary: boolean,
    moteCount?: number,
): HTMLElement[] {
    const count = Math.min(
        AMBIENT_MOTE_SEEDS.length,
        Math.max(4, moteCount ?? (isLegendary ? 12 : 7)),
    );
    const motes = AMBIENT_MOTE_SEEDS.slice(0, count).map((seed, idx) =>
        h('span', {
            className: `cdx-particle${idx % 3 === 0 ? ' is-diamond' : ''}`,
            style:
                `left: ${seed.leftPct}%; top: ${seed.topPct}%; ` +
                `--p-size: ${seed.sizePx}px; --p-dur: ${seed.durationSec}s; ` +
                `--p-delay: -${seed.delaySec}s; --p-drift: ${seed.driftX}px; ` +
                `--cdx-accent: ${accentColor};`,
        }),
    );

    const glareLayer = h('div', {
        className: 'cdx-artifact-glare',
        attrs: { 'aria-hidden': 'true' },
    });

    const foilEdge = h('div', {
        className: 'cdx-artifact-foil-sweep',
        attrs: { 'aria-hidden': 'true' },
    });

    const particleLayer = h(
        'div',
        {
            className: `cdx-particle-layer${isLegendary ? ' is-legendary' : ''}`,
            attrs: { 'aria-hidden': 'true', 'data-particle-layer': 'true' },
        },
        ...motes,
    );

    return [glareLayer, foilEdge, particleLayer];
}

export function resetArtifactCardTilt(cardEl: HTMLElement): void {
    cardEl.classList.remove('is-tilting');
    setCssVar(cardEl, '--tilt-rx', '0deg');
    setCssVar(cardEl, '--tilt-ry', '0deg');
    setCssVar(cardEl, '--glare-x', '50%');
    setCssVar(cardEl, '--glare-y', '50%');
    cardEl.setAttribute('data-tilt-rx', '0');
    cardEl.setAttribute('data-tilt-ry', '0');
}

/**
 * Attaches interactive 3D perspective mouse-tilt and dynamic hover particle
 * shimmer to an active mythical artifact card element.
 */
export function attachArtifactTiltEffect(
    cardEl: HTMLElement,
    options: ArtifactTiltOptions = {},
): void {
    const maxTiltDeg = options.maxTiltDeg ?? 10;
    const accentColor = options.accentColor ?? '#f0c96e';
    const emitHoverSparks = options.emitHoverSparks ?? true;
    const sparkIntervalMs = options.sparkIntervalMs ?? 45;
    const maxHoverSparks = options.maxHoverSparks ?? 12;

    cardEl.setAttribute('data-artifact-tilt', 'true');
    resetArtifactCardTilt(cardEl);

    let lastSparkAt = 0;
    let sparkIndex = 0;

    const handleMove = (ev: Event) => {
        if (prefersReducedMotion()) return;
        const mouseEv = ev as MouseEvent;
        if (typeof mouseEv.clientX !== 'number' || typeof mouseEv.clientY !== 'number') return;

        const rect: TiltRectLike =
            typeof cardEl.getBoundingClientRect === 'function'
                ? cardEl.getBoundingClientRect()
                : { left: 0, top: 0, width: 400, height: 180 };

        const metrics = computeCardTiltMetrics(mouseEv.clientX, mouseEv.clientY, rect, maxTiltDeg);

        cardEl.classList.add('is-tilting');
        setCssVar(cardEl, '--tilt-rx', `${metrics.rotateX}deg`);
        setCssVar(cardEl, '--tilt-ry', `${metrics.rotateY}deg`);
        setCssVar(cardEl, '--glare-x', `${metrics.glareX}%`);
        setCssVar(cardEl, '--glare-y', `${metrics.glareY}%`);
        cardEl.setAttribute('data-tilt-rx', String(metrics.rotateX));
        cardEl.setAttribute('data-tilt-ry', String(metrics.rotateY));

        if (!emitHoverSparks) return;

        const now = Date.now();
        if (now - lastSparkAt < sparkIntervalMs) return;
        lastSparkAt = now;

        const layer = cardEl.querySelector('[data-particle-layer="true"]') as HTMLElement | null;
        if (!layer) return;

        const existingSparks = layer.querySelectorAll('.cdx-hover-spark');
        if (existingSparks.length >= maxHoverSparks && existingSparks[0]?.parentElement === layer) {
            layer.removeChild(existingSparks[0]);
        }

        const drift = ((sparkIndex % 5) - 2) * 9;
        const rise = 22 + (sparkIndex % 3) * 10;
        const size = 3 + (sparkIndex % 3);
        sparkIndex++;

        const spark = h('span', {
            className: 'cdx-hover-spark',
            style:
                `left: ${metrics.glareX}%; top: ${metrics.glareY}%; ` +
                `--s-size: ${size}px; --s-drift: ${drift}px; --s-rise: -${rise}px; ` +
                `--cdx-accent: ${accentColor};`,
        });

        layer.appendChild(spark);

        const cleanup = () => {
            if (spark.parentElement === layer) {
                layer.removeChild(spark);
            }
        };
        spark.addEventListener('animationend', cleanup);
        if (typeof setTimeout === 'function') {
            setTimeout(cleanup, 780);
        }
    };

    const handleReset = () => {
        resetArtifactCardTilt(cardEl);
    };

    cardEl.addEventListener('mousemove', handleMove);
    cardEl.addEventListener('mouseleave', handleReset);
    cardEl.addEventListener('blur', handleReset);
}
