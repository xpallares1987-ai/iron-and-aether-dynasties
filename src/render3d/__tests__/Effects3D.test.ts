import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import {
    Effects3D, ParticleKind, ParticleRing, ProjectileShape, ProjectileTracker,
    isProjectileType, kindFromColor, projectileShape, KIND_PRESETS,
} from '../Effects3D';

describe('ParticleRing', () => {
    it('starts with every slot dead', () => {
        const ring = new ParticleRing(8);
        for (let i = 0; i < 8; i++) expect(ring.alive(i, 0)).toBe(false);
        expect(ring.takeDirty()).toBeNull();
    });

    it('writes slots in order and reports the dirty range once', () => {
        const ring = new ParticleRing(8);
        ring.emit(ParticleKind.Spark, 1, 2, 3, 0, 0, 0, 0xff0000, 4, 1, 10);
        ring.emit(ParticleKind.Spark, 1, 2, 3, 0, 0, 0, 0xff0000, 4, 1, 10);
        expect(ring.head).toBe(2);
        expect(ring.takeDirty()).toEqual({ start: 0, count: 2 });
        expect(ring.takeDirty()).toBeNull();
        ring.emit(ParticleKind.Dust, 0, 0, 0, 0, 0, 0, 0, 1, 1, 10);
        expect(ring.takeDirty()).toEqual({ start: 2, count: 1 });
    });

    it('wraps around and overwrites the oldest slot', () => {
        const ring = new ParticleRing(4);
        for (let n = 0; n < 6; n++) ring.emit(ParticleKind.Smoke, n, 0, 0, 0, 0, 0, 0, 1, 1, 0);
        expect(ring.head).toBe(2);
        expect(ring.emitted).toBe(6);
        // Slot 0 now holds the 5th particle (x = 4).
        expect(ring.p0[0]).toBe(4);
        // More than a full ring since the last upload: upload everything.
        expect(ring.takeDirty()).toEqual({ start: 0, count: 4 });
    });

    it('stores colour, kind and preset physics', () => {
        const ring = new ParticleRing(2);
        ring.emit(ParticleKind.Fire, 0, 0, 0, 0, 0, 0, 0xff8000, 6, 0.5, 0);
        expect(ring.col[0]).toBeCloseTo(1);
        expect(ring.col[1]).toBeCloseTo(128 / 255);
        expect(ring.col[2]).toBe(0);
        expect(ring.col[3]).toBe(ParticleKind.Fire);
        expect(ring.prm[0]).toBe(6);
        expect(ring.prm[1]).toBe(KIND_PRESETS[ParticleKind.Fire].gravity);
    });

    it('lives exactly for its lifetime', () => {
        const ring = new ParticleRing(2);
        ring.emit(ParticleKind.Spark, 0, 0, 0, 0, 0, 0, 0, 1, 0.5, 2);
        expect(ring.alive(0, 1.9)).toBe(false);
        expect(ring.alive(0, 2.0)).toBe(true);
        expect(ring.alive(0, 2.49)).toBe(true);
        expect(ring.alive(0, 2.5)).toBe(false);
    });

    it('integrates drag and gravity like the shader', () => {
        const ring = new ParticleRing(1);
        ring.emit(ParticleKind.Spark, 0, 50, 0, 100, 0, 0, 0, 1, 2, 0);
        const p = ring.positionAt(0, 0.5, { x: 0, h: 0, y: 0 });
        const d = KIND_PRESETS[ParticleKind.Spark].drag;
        expect(p.x).toBeCloseTo(100 * (1 - Math.exp(-d * 0.5)) / d, 4);
        // Sparks fall; heavier than linear drift, never below ground.
        expect(p.h).toBeLessThan(50);
        expect(ring.positionAt(0, 1.9, { x: 0, h: 0, y: 0 }).h).toBe(0);
    });
});

describe('kindFromColor', () => {
    it('maps legacy 2D colours to 3D particle kinds', () => {
        expect(kindFromColor(0xffaa00, 0)).toBe(ParticleKind.Fire);      // explosive trail
        expect(kindFromColor(0xf97316, 0)).toBe(ParticleKind.Fire);
        expect(kindFromColor(0xaaaaaa, -20)).toBe(ParticleKind.Smoke);   // grey drifting up
        expect(kindFromColor(0xaaaaaa, 10)).toBe(ParticleKind.Dust);
        expect(kindFromColor(0x8b5cf6, 0)).toBe(ParticleKind.Magic);     // purple
        expect(kindFromColor(0x38bdf8, 0)).toBe(ParticleKind.Magic);     // blue
        expect(kindFromColor(0x22c55e, 0)).toBe(ParticleKind.Magic);     // healing green glows
        expect(kindFromColor(0xff3366, 0)).toBe(ParticleKind.Spark);     // blood-red
    });
});

describe('projectiles', () => {
    it('recognises the projectile unit types', () => {
        expect(isProjectileType(3)).toBe(true);
        expect(isProjectileType(14)).toBe(true);
        expect(isProjectileType(55)).toBe(true);
        expect(isProjectileType(1)).toBe(false);
    });

    it('picks a mesh from unit type and damage type', () => {
        expect(projectileShape(3, 1)).toBe(ProjectileShape.Arrow);
        expect(projectileShape(3, 0)).toBe(ProjectileShape.Arrow);
        expect(projectileShape(3, 2)).toBe(ProjectileShape.Orb);
        expect(projectileShape(3, 3)).toBe(ProjectileShape.Ball);
        expect(projectileShape(14, 1)).toBe(ProjectileShape.Ball);
        expect(projectileShape(55, 3)).toBe(ProjectileShape.Ball);
    });

    it('reports an impact once when a projectile disappears', () => {
        const t = new ProjectileTracker(16);
        const hits: number[][] = [];
        const onImpact = (x: number, h: number, y: number, s: number) => hits.push([x, h, y, s]);

        t.begin(); t.see(3, 10, 5, 20, ProjectileShape.Arrow); t.see(4, 0, 0, 0, ProjectileShape.Ball); t.end(onImpact);
        expect(hits).toHaveLength(0);

        t.begin(); t.see(4, 1, 1, 1, ProjectileShape.Ball); t.end(onImpact);
        expect(hits).toEqual([[10, 5, 20, ProjectileShape.Arrow]]);

        t.begin(); t.end(onImpact);
        expect(hits).toHaveLength(2);
        expect(hits[1]).toEqual([1, 1, 1, ProjectileShape.Ball]);

        t.begin(); t.end(onImpact);
        expect(hits).toHaveLength(2);
    });
});

describe('Effects3D', () => {
    it('lifts 2D particles to height while keeping their screen position', () => {
        const fx = new Effects3D(new THREE.Scene(), 64, 0.8);
        fx.begin(0.016, 800, 600, 1);
        fx.emitFrom2D(100, 200, 0xaaaaaa, 2, 1, 0, -30);
        const ring = fx.alpha.ring; // smoke is alpha-blended
        const x = ring.p0[0], h = ring.p0[1], z = ring.p0[2];
        expect(x).toBe(100);
        // Oblique projection: screen y = z - k*h must equal the 2D y.
        expect(z - 0.8 * h).toBeCloseTo(200);
        // Upward 2D drift becomes real vertical rise.
        expect(ring.vel[1]).toBeCloseTo(30 / 0.8);
        expect(ring.vel[2]).toBe(0);
        fx.dispose();
    });

    it('routes additive kinds to the additive layer and bursts on impact', () => {
        const fx = new Effects3D(new THREE.Scene(), 64, 0.8);
        fx.begin(0.016, 800, 600, 1);
        fx.projectile(7, 14, 3, 50, 20, 60, 100, 0, 0, 0);
        fx.end();
        const before = fx.additive.ring.emitted;
        fx.begin(0.016, 800, 600, 1);
        fx.end(); // projectile gone -> explosion
        expect(fx.additive.ring.emitted).toBeGreaterThan(before + 10);
        expect(fx.alpha.ring.emitted).toBeGreaterThan(0); // smoke and dust
        fx.dispose();
    });
});
