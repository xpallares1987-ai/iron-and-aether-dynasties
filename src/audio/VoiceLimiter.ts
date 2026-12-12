import { simulationRandom } from '../core/DeterministicRandom';
/**
 * Voice budget for spatial SFX. Large battles fire hundreds of identical
 * events per second; without a cap zzfx stacks them into clipping noise.
 *
 * - at most `maxVoices` sounds playing at once (estimated from zzfx envelope)
 * - at most `perTypeMax` starts of the same sound within `perTypeWindow` seconds
 */
export class VoiceLimiter {
    private voiceEnds: number[] = [];
    private recent = new Map<string, number[]>();
    readonly maxVoices: number;
    readonly perTypeMax: number;
    readonly perTypeWindow: number;

    constructor(maxVoices = 12, perTypeMax = 3, perTypeWindow = 0.08) {
        this.maxVoices = maxVoices;
        this.perTypeMax = perTypeMax;
        this.perTypeWindow = perTypeWindow;
    }

    /** Active voices at `now` (seconds). */
    active(now: number): number {
        this.prune(now);
        return this.voiceEnds.length;
    }

    /** Reserve a voice for `type` lasting `duration` seconds; false if over budget. */
    tryAcquire(type: string, now: number, duration: number): boolean {
        this.prune(now);
        if (this.voiceEnds.length >= this.maxVoices) return false;
        let starts = this.recent.get(type);
        if (!starts) { starts = []; this.recent.set(type, starts); }
        const cutoff = now - this.perTypeWindow;
        let n = 0;
        for (const t of starts) if (t > cutoff) starts[n++] = t;
        starts.length = n;
        if (n >= this.perTypeMax) return false;
        starts.push(now);
        this.voiceEnds.push(now + Math.max(0.03, duration));
        return true;
    }

    reset() {
        this.voiceEnds.length = 0;
        this.recent.clear();
    }

    private prune(now: number) {
        let n = 0;
        for (const end of this.voiceEnds) if (end > now) this.voiceEnds[n++] = end;
        this.voiceEnds.length = n;
    }
}

/** Approximate audible length of a zzfx parameter list (delay excluded). */
export function zzfxDuration(params: readonly number[]): number {
    const attack = params[3] ?? 0, sustain = params[4] ?? 0, release = params[5] ?? 0;
    return attack + sustain + release;
}

/**
 * Gain 0..1 for a sound at world offset (dx, dy) from the listener.
 * The hearing radius follows what is on screen (zooming out hears further),
 * while zooming out also lowers the overall level so a wide battle doesn't roar.
 */
export function spatialGain(dx: number, dy: number, scale: number, viewW: number, viewH: number): number {
    const s = Math.max(0.05, scale);
    const halfDiag = Math.hypot(viewW, viewH) / 2 / s;
    const maxDist = Math.max(600, halfDiag * 1.25);
    const d = Math.hypot(dx, dy);
    if (d >= maxDist) return 0;
    const falloff = 1 - d / maxDist;
    const zoom = Math.min(1, Math.max(0.5, 0.5 + 0.5 * s));
    return falloff * falloff * zoom;
}

/** Random pitch multiplier in [1 - spread, 1 + spread]. */
export function pitchJitter(spread = 0.08, rnd: () => number = simulationRandom): number {
    return 1 + (rnd() * 2 - 1) * spread;
}
