import { describe, it, expect } from 'vitest';
import { VoiceLimiter, pitchJitter, spatialGain, zzfxDuration } from '../VoiceLimiter';

describe('VoiceLimiter', () => {
    it('allows at most 3 starts of one type per 80 ms', () => {
        const v = new VoiceLimiter(12, 3, 0.08);
        expect(v.tryAcquire('hit', 0, 0.01)).toBe(true);
        expect(v.tryAcquire('hit', 0.01, 0.01)).toBe(true);
        expect(v.tryAcquire('hit', 0.02, 0.01)).toBe(true);
        expect(v.tryAcquire('hit', 0.03, 0.01)).toBe(false);
        expect(v.tryAcquire('shoot', 0.03, 0.01)).toBe(true); // other types unaffected
        expect(v.tryAcquire('hit', 0.081, 0.01)).toBe(true);  // first start left the window
    });

    it('caps simultaneous voices globally and frees them when they end', () => {
        const v = new VoiceLimiter(12, 3, 0.08);
        let ok = 0;
        for (let n = 0; n < 20; n++) if (v.tryAcquire(`t${n}`, 0, 0.5)) ok++;
        expect(ok).toBe(12);
        expect(v.active(0.1)).toBe(12);
        expect(v.tryAcquire('late', 0.2, 0.5)).toBe(false);
        expect(v.active(0.6)).toBe(0);
        expect(v.tryAcquire('late', 0.6, 0.5)).toBe(true);
    });

    it('reset clears all voices', () => {
        const v = new VoiceLimiter(2, 1, 1);
        v.tryAcquire('a', 0, 5); v.tryAcquire('b', 0, 5);
        v.reset();
        expect(v.active(0)).toBe(0);
        expect(v.tryAcquire('a', 0, 5)).toBe(true);
    });
});

describe('spatial helpers', () => {
    it('fades with distance and is silent past the hearing radius', () => {
        const near = spatialGain(0, 0, 1, 1920, 1080);
        const mid = spatialGain(500, 0, 1, 1920, 1080);
        expect(near).toBeCloseTo(1);
        expect(mid).toBeGreaterThan(0);
        expect(mid).toBeLessThan(near);
        expect(spatialGain(5000, 0, 1, 1920, 1080)).toBe(0);
    });

    it('zooming out hears further but quieter', () => {
        const zoomedIn = spatialGain(0, 0, 1, 1920, 1080);
        const zoomedOut = spatialGain(0, 0, 0.4, 1920, 1080);
        expect(zoomedOut).toBeLessThan(zoomedIn);
        expect(spatialGain(2000, 0, 1, 1920, 1080)).toBe(0);
        expect(spatialGain(2000, 0, 0.4, 1920, 1080)).toBeGreaterThan(0);
    });

    it('pitch jitter stays within ±8 %', () => {
        expect(pitchJitter(0.08, () => 0)).toBeCloseTo(0.92);
        expect(pitchJitter(0.08, () => 1)).toBeCloseTo(1.08);
        expect(pitchJitter(0.08, () => 0.5)).toBeCloseTo(1);
    });

    it('estimates zzfx envelope length', () => {
        expect(zzfxDuration([1, .05, 150, .02, .02, .05])).toBeCloseTo(0.09);
    });
});
