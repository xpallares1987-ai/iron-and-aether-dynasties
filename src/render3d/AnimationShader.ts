import * as THREE from 'three';
import type { Rig, Weapon } from './Models';

/**
 * GPU skeletal-ish animation for instanced low-poly units.
 *
 * Every vertex knows its limb (`aLimb`) and the joint it rotates around (`aPivot`), so a
 * single InstancedMesh per colour can still swing legs, arms and weapons. Per instance the
 * CPU only writes `iAnim` (walk amount, walk phase, attack progress, death time) and a
 * desync seed; all curves live here, in model space (units are ~1 tall, +Z is forward).
 */

/** Shared clock for every animated material. */
export const animUniforms = { uAnimTime: { value: 0 } };

const GLSL_HEADER = /* glsl */ `
attribute float aLimb;
attribute vec3 aPivot;
attribute vec4 iAnim;   // x: walk 0..1, y: walk phase (rad), z: attack progress 0..1 (<0 none), w: seconds dead (<0 alive)
attribute float iSeed;
uniform float uAnimTime;

mat3 animRX(float a) { float c = cos(a), s = sin(a); return mat3(1., 0., 0., 0., c, s, 0., -s, c); }
mat3 animRY(float a) { float c = cos(a), s = sin(a); return mat3(c, 0., -s, 0., 1., 0., s, 0., c); }
mat3 animRZ(float a) { float c = cos(a), s = sin(a); return mat3(c, s, 0., -s, c, 0., 0., 0., 1.); }
float animEase(float t) { t = clamp(t, 0., 1.); return t * t * (3. - 2. * t); }
// Rises 0->1 over [t0,t1], falls back to 0 over [t1,t2].
float animEnv(float a, float t0, float t1, float t2) {
    return a < t1 ? animEase((a - t0) / (t1 - t0)) : 1. - animEase((a - t1) / (t2 - t1));
}

void animRig(out mat3 limbR, out mat3 bodyR, out vec3 bodyT) {
    int L = int(aLimb + 0.5);
    float walk = iAnim.x, ph = iAnim.y, a = iAnim.z, dead = iAnim.w;
    float t = uAnimTime + iSeed * 6.2831;
    bool attacking = a >= 0. && a <= 1.;
    limbR = mat3(1.); bodyR = mat3(1.); bodyT = vec3(0.);
    float sw = sin(ph);
    float fall = dead >= 0. ? animEase(dead / 0.45) : 0.;

#if defined(RIG_BIPED)
    float legs = sw * 0.65 * walk;
    float arm = -legs * 0.6 + sin(t * 1.7) * 0.04;
    float off = legs * 0.45 - sin(t * 1.7) * 0.04;
    float twist = 0., lean = 0., lunge = 0.;
    if (attacking) {
    #if WEAPON == 1
        arm = -2.5 * animEnv(a, 0., .35, .5) - 0.7 * animEnv(a, .35, .5, 1.);
        twist = -0.3 * animEnv(a, 0., .35, .5) + 0.35 * animEnv(a, .35, .5, 1.);
        off = -0.5 * animEnv(a, 0., .3, 1.);
    #elif WEAPON == 2
        arm = -1.5 * animEnv(a, 0., .25, 1.);
        off = -0.6 * animEnv(a, 0., .3, 1.);
        lunge = -0.08 * animEnv(a, 0., .3, .45) + 0.2 * animEnv(a, .3, .45, 1.);
    #elif WEAPON == 3
        off = -1.5 * animEnv(a, 0., .2, 1.);
        arm = -1.5 * animEnv(a, 0., .2, .78);
        twist = -0.25 * animEnv(a, 0., .25, .9);
    #elif WEAPON == 4
        float aim = animEnv(a, 0., .25, 1.);
        float kick = animEnv(a, .45, .5, .8);
        arm = -1.4 * aim + 0.35 * kick;
        off = -1.3 * aim + 0.3 * kick;
        lunge = -0.08 * kick;
    #else
        arm = -2.8 * animEnv(a, 0., .45, .6) - 1.0 * animEnv(a, .45, .6, 1.);
        lean = 0.15 * animEnv(a, .45, .6, 1.);
    #endif
    }
    if (dead >= 0.) { arm = -1.2 * fall; off = -1.0 * fall; legs = 0.3 * fall; }
    if (L == 1) limbR = animRX(legs);
    else if (L == 2) limbR = animRX(dead >= 0. ? -0.2 * fall : -legs);
    else if (L == 3) limbR = animRX(arm);
    else if (L == 4) limbR = animRX(off);
    else if (L == 5) limbR = animRX(sin(t * 1.1) * 0.05 + 0.4 * fall);
    bodyR = animRY(twist) * animRX(lean);
    bodyT = vec3(0., abs(cos(ph)) * 0.045 * walk, lunge);
    if (dead >= 0.) bodyR = animRX(-1.45 * fall);

#elif defined(RIG_MOUNT)
    float legs = sw * 0.55 * walk;
    float arm = sin(t * 1.3) * 0.03;
    float lunge = 0.;
    if (attacking) {
    #if WEAPON == 2
        arm = 0.3 * animEnv(a, 0., .3, 1.);
        lunge = 0.15 * animEnv(a, .25, .4, 1.);
    #else
        arm = -1.3 * animEnv(a, 0., .25, .85);
    #endif
    }
    if (L == 1) limbR = animRX(dead >= 0. ? 0.8 * fall : legs);
    else if (L == 2) limbR = animRX(dead >= 0. ? -0.6 * fall : -legs);
    else if (L == 3) limbR = animRX(arm);
    else if (L == 5) limbR = animRX(sin(2. * ph) * 0.12 * walk + sin(t * 0.9) * 0.04 + 0.5 * fall);
    bodyR = animRX(sin(2. * ph) * 0.035 * walk);
    bodyT = vec3(0., abs(sw) * 0.05 * walk, lunge);
    if (dead >= 0.) bodyR = animRZ(1.45 * fall);

#elif defined(RIG_FLYER)
    float flap = sin(t * 7.) * (dead >= 0. ? 0.1 : 0.55);
    if (L == 3) limbR = animRZ(flap);
    else if (L == 4) limbR = animRZ(-flap);
    if (attacking) bodyR = animRX(0.4 * animEnv(a, 0., .3, 1.));
    if (dead >= 0.) { bodyR = animRZ(dead * 4.) * animRX(0.6); bodyT.y = -dead * dead * 1.5; }

#else // RIG_RIGID
    float kick = attacking ? animEnv(a, 0., .12, 1.) : 0.;
    bodyR = animRX(-0.12 * kick);
    bodyT = vec3(0., abs(sw) * 0.02 * walk, -0.1 * kick);
    if (dead >= 0.) bodyR = animRZ(0.5 * fall) * animRX(-0.3 * fall);
#endif

    // Corpses sink into the ground once they have settled.
    if (dead >= 0.) bodyT.y -= max(0., dead - 0.9) * 0.6;
}

vec3 animPosition(vec3 p) {
    mat3 lr, br; vec3 bt;
    animRig(lr, br, bt);
    if (aLimb > 0.5) p = lr * (p - aPivot) + aPivot;
    return br * p + bt;
}

vec3 animNormal(vec3 n) {
    mat3 lr, br; vec3 bt;
    animRig(lr, br, bt);
    if (aLimb > 0.5) n = lr * n;
    return br * n;
}
`;

const RIG_DEFINE: Record<Exclude<Rig, 'static'>, string> = {
    biped: 'RIG_BIPED',
    mount: 'RIG_MOUNT',
    flyer: 'RIG_FLYER',
    rigid: 'RIG_RIGID',
};

/** Inject the animation into a built-in material's vertex shader. No-op for static rigs. */
export function patchAnimatedMaterial<M extends THREE.Material>(mat: M, rig: Rig, weapon: Weapon): M {
    if (rig === 'static') return mat;
    const defines = ((mat as unknown as { defines?: Record<string, string> }).defines ??= {});
    defines[RIG_DEFINE[rig]] = '';
    defines.WEAPON = String(weapon);
    mat.onBeforeCompile = (shader) => {
        shader.uniforms.uAnimTime = animUniforms.uAnimTime;
        shader.vertexShader = shader.vertexShader
            .replace('#include <common>', '#include <common>\n' + GLSL_HEADER)
            .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nobjectNormal = animNormal(objectNormal);')
            .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed = animPosition(transformed);');
    };
    mat.customProgramCacheKey = () => `iad-anim-${rig}-${weapon}`;
    return mat;
}

/** Depth material for shadow maps that deforms exactly like the visible mesh. */
export function createAnimatedDepthMaterial(rig: Rig, weapon: Weapon): THREE.MeshDepthMaterial {
    return patchAnimatedMaterial(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }), rig, weapon);
}

/** Exposed for tests: the GLSL injected into every animated material. */
export const ANIMATION_GLSL = GLSL_HEADER;
