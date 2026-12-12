import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { AnimationState, GHOST_LIFETIME, MAX_GHOSTS, STRIDE_SIZES, type AnimSample } from '../AnimationState';
import { ANIMATION_GLSL, animUniforms, createAnimatedDepthMaterial, patchAnimatedMaterial } from '../AnimationShader';
import { Weapon } from '../Models';

const DT = 1 / 60;
const s = (): AnimSample => ({ walk: 0, phase: 0, attack: -1 });

function frame(st: AnimationState, i: number, x: number, cd: number, dead: (i: number) => boolean = () => false, size = 20) {
    st.begin(DT);
    const out = st.update(i, 0, x, 0, size, cd, DT, s());
    st.snapshot(i, 0, 0, size, 0xff0000);
    st.end(dead);
    return out;
}

describe('AnimationState', () => {
    it('advances walk phase by distance travelled, not by time', () => {
        const st = new AnimationState(16);
        frame(st, 1, 0, 0);
        const p0 = frame(st, 1, 0, 0).phase;
        const size = 20;
        const step = size * STRIDE_SIZES / 4; // a quarter gait cycle
        const p1 = frame(st, 1, step, 0).phase;
        expect(p1 - p0).toBeCloseTo(Math.PI / 2, 4);
        // Standing still keeps the phase frozen.
        expect(frame(st, 1, step, 0).phase).toBeCloseTo(p1, 6);
    });

    it('ramps walk amount up while moving and down when stopped', () => {
        const st = new AnimationState(16);
        let x = 0;
        frame(st, 2, x, 0);
        let w = 0;
        for (let f = 0; f < 30; f++) { x += 2; w = frame(st, 2, x, 0).walk; }
        expect(w).toBeGreaterThan(0.8);
        for (let f = 0; f < 30; f++) w = frame(st, 2, x, 0).walk;
        expect(w).toBeLessThan(0.05);
    });

    it('detects an attack when the cooldown jumps up and plays it once', () => {
        const st = new AnimationState(16);
        const hits: number[] = [];
        st.onAttack = (e) => hits.push(e);
        frame(st, 3, 0, 0);
        expect(frame(st, 3, 0, 0).attack).toBe(-1);
        const a0 = frame(st, 3, 0, 1.0).attack;
        expect(a0).toBe(0);
        expect(hits).toEqual([3]);
        let a = a0, cd = 1.0;
        for (let f = 0; f < 10; f++) { cd -= DT; a = frame(st, 3, 0, cd).attack; }
        expect(a).toBeGreaterThan(0);
        expect(a).toBeLessThan(1);
        for (let f = 0; f < 60; f++) { cd -= DT; a = frame(st, 3, 0, cd).attack; }
        expect(a).toBe(-1);
        expect(hits).toEqual([3]);
    });

    it('does not report an attack for a cooldown already running on first sight', () => {
        const st = new AnimationState(16);
        expect(frame(st, 4, 0, 0.9).attack).toBe(-1);
    });

    it('spawns a ghost only for entities that vanish dead, and expires it', () => {
        const st = new AnimationState(16);
        st.begin(DT);
        st.update(5, 0, 10, 0, 20, 0, DT, s()); st.snapshot(5, 0, 0, 20, 0xff0000);
        st.update(6, 0, 20, 0, 20, 0, DT, s()); st.snapshot(6, 0, 0, 20, 0x00ff00);
        st.end(() => false);
        // Entity 5 dies, entity 6 just stops being drawn (fog, garrison...).
        st.begin(DT);
        st.end((i) => i === 5);
        expect(st.ghosts.length).toBe(1);
        expect(st.ghosts[0].x).toBe(10);
        expect(st.ghosts[0].color).toBe(0xff0000);
        const frames = Math.ceil(GHOST_LIFETIME / DT) + 1;
        for (let f = 0; f < frames; f++) { st.begin(DT); st.end(() => true); }
        expect(st.ghosts.length).toBe(0);
    });

    it('caps live ghosts and recycles the oldest', () => {
        const n = MAX_GHOSTS + 10;
        const st = new AnimationState(n + 1);
        st.begin(DT);
        for (let i = 0; i < n; i++) { st.update(i, 0, i, 0, 10, 0, DT, s()); st.snapshot(i, 0, 0, 10, 0); }
        st.end(() => false);
        st.begin(DT);
        st.end(() => true);
        expect(st.ghosts.length).toBe(MAX_GHOSTS);
    });

    it('resets state when an id is reused by another archetype', () => {
        const st = new AnimationState(16);
        st.begin(DT); st.update(7, 0, 0, 0, 20, 0, DT, s()); st.end(() => false);
        st.begin(DT); st.update(7, 0, 0, 0, 20, 0, DT, s()); st.end(() => false);
        st.begin(DT);
        const out = st.update(7, 1, 0, 0, 20, 1.0, DT, s());
        expect(out.attack).toBe(-1);
    });
});

describe('AnimationShader', () => {
    type Shader = { uniforms: Record<string, unknown>; vertexShader: string; fragmentShader: string };
    const vs = '#include <common>\nvoid main(){\n#include <beginnormal_vertex>\n#include <begin_vertex>\n}';

    function compile(mat: THREE.Material): Shader {
        const shader: Shader = { uniforms: {}, vertexShader: vs, fragmentShader: '' };
        (mat.onBeforeCompile as unknown as (s: Shader) => void)(shader);
        return shader;
    }

    it('injects attributes, rig helpers and transforms into the vertex shader', () => {
        const mat = patchAnimatedMaterial(new THREE.MeshLambertMaterial(), 'biped', Weapon.Sword);
        const sh = compile(mat);
        expect(sh.vertexShader).toContain('attribute vec4 iAnim;');
        expect(sh.vertexShader).toContain('transformed = animPosition(transformed);');
        expect(sh.vertexShader).toContain('objectNormal = animNormal(objectNormal);');
        expect(sh.uniforms.uAnimTime).toBe(animUniforms.uAnimTime);
        const defines = (mat as unknown as { defines: Record<string, string> }).defines;
        expect(defines.RIG_BIPED).toBe('');
        expect(defines.WEAPON).toBe(String(Weapon.Sword));
        expect(mat.customProgramCacheKey()).toBe(`iad-anim-biped-${Weapon.Sword}`);
    });

    it('leaves static materials untouched', () => {
        const mat = new THREE.MeshLambertMaterial();
        const before = mat.onBeforeCompile;
        patchAnimatedMaterial(mat, 'static', Weapon.None);
        expect(mat.onBeforeCompile).toBe(before);
    });

    it('builds a shadow depth material that deforms the same way', () => {
        const depth = createAnimatedDepthMaterial('mount', Weapon.Spear);
        expect(depth).toBeInstanceOf(THREE.MeshDepthMaterial);
        expect(compile(depth).vertexShader).toContain('animPosition');
        expect(depth.customProgramCacheKey()).toBe(`iad-anim-mount-${Weapon.Spear}`);
    });

    it('covers every rig and weapon branch in the GLSL', () => {
        for (const d of ['RIG_BIPED', 'RIG_MOUNT', 'RIG_FLYER']) expect(ANIMATION_GLSL).toContain(d);
        for (let w = 1; w <= 4; w++) expect(ANIMATION_GLSL).toContain(`WEAPON == ${w}`);
    });
});
