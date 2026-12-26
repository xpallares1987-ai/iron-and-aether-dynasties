import { cosmeticRandom } from '../core/DeterministicRandom';

export type AttackSoundStyle =
    | 'melee_blade'
    | 'melee_heavy'
    | 'ranged_bow'
    | 'ranged_magic'
    | 'ranged_siege';

export type ConstructionSoundStyle =
    | 'build_click_select'
    | 'build_click_place'
    | 'build_click_invalid'
    | 'build_hammer'
    | 'build_complete';

export type ProceduralSoundEffect = AttackSoundStyle | ConstructionSoundStyle;

export interface SynthPlayOptions {
    /** Linear output gain 0..1 (already multiplied by master * sfx * spatial). */
    gain: number;
    /** Stereo pan in [-1, 1]; 0 = centered. */
    pan?: number;
    /** Pitch multiplier (e.g. 0.92..1.08 for organic variation). */
    pitch?: number;
}

/** Voice durations (seconds) used by VoiceLimiter to budget simultaneous Web Audio nodes. */
export const SYNTH_DURATIONS: Record<ProceduralSoundEffect, number> = {
    melee_blade: 0.16,
    melee_heavy: 0.24,
    ranged_bow: 0.14,
    ranged_magic: 0.28,
    ranged_siege: 0.38,
    build_click_select: 0.07,
    build_click_place: 0.15,
    build_click_invalid: 0.14,
    build_hammer: 0.15,
    build_complete: 0.42,
};

/** Heavy melee unit types (rams, siege towers, juggernauts, golems, giants, titans, trolls). */
const HEAVY_MELEE_TYPES = new Set<number>([
    20, 26, 27, 43, 87, 90, 91, 92, 128, 132, 133, 135, 144, 155,
]);

/** Arcane / caster ranged unit types (mages, necromancers, magic towers, drakes, heroes, wraiths). */
const MAGIC_RANGED_TYPES = new Set<number>([
    19, 23, 25, 28, 34, 37, 54, 63, 64, 67, 78, 79, 86, 100, 122, 124, 125, 126, 127, 131, 134, 137, 138, 156, 157,
]);

/** Artillery / gunpowder / siege ranged unit types (catapults, cannon towers, warships, mortars, flak, rocketeers). */
const SIEGE_RANGED_TYPES = new Set<number>([
    13, 22, 44, 47, 48, 56, 58, 59, 65, 140, 141, 153, 160, 230, 231, 232,
]);

/**
 * Maps an attacking unit's ECS `UnitType`, combat mode (melee vs ranged), and explosive flag
 * to the appropriate procedural synthesizer voice.
 */
export function classifyUnitAttackSound(
    unitType: number,
    isMelee: boolean,
    isExplosive: boolean = false,
): AttackSoundStyle {
    if (isMelee) {
        return HEAVY_MELEE_TYPES.has(unitType) ? 'melee_heavy' : 'melee_blade';
    }
    if (MAGIC_RANGED_TYPES.has(unitType)) {
        return 'ranged_magic';
    }
    if (isExplosive || SIEGE_RANGED_TYPES.has(unitType)) {
        return 'ranged_siege';
    }
    return 'ranged_bow';
}

/**
 * Computes stereo pan in [-0.85, 0.85] from world X offset relative to the camera viewport.
 */
export function computeStereoPan(dx: number, scale: number, viewW: number): number {
    const halfViewWorld = Math.max(240, (viewW / Math.max(0.05, scale)) * 0.5);
    const raw = dx / halfViewWorld;
    return Math.max(-0.85, Math.min(0.85, raw));
}

/**
 * Procedural Web Audio API synthesizer for unit combat attacks and building construction clicks.
 * Synthesizes multi-layered oscillators, FM metallic transients, filtered noise bursts, and
 * stereo-panned envelopes with zero external audio asset dependencies.
 */
export class ProceduralAudioSynth {
    private readonly getContext: () => AudioContext | null;
    private readonly noiseBuffers = new WeakMap<AudioContext, AudioBuffer>();

    constructor(contextProvider?: () => AudioContext | null) {
        this.getContext = contextProvider ?? (() => null);
    }

    public play(effect: ProceduralSoundEffect, options: SynthPlayOptions): boolean {
        const gain = Math.max(0, Math.min(1.5, options.gain));
        if (gain < 0.005) return false;

        const ctx = this.getContext();
        if (!ctx) return false;

        if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
            try {
                void ctx.resume();
            } catch {
                // Ignore autoplay-policy rejection before user gesture
            }
        }

        const now = ctx.currentTime;
        const pitch = Math.max(0.5, Math.min(2.0, options.pitch ?? 1.0));
        const pan = Math.max(-0.9, Math.min(0.9, options.pan ?? 0));

        // Master output bus for this voice (Gain -> optional StereoPanner -> destination)
        const voiceOut = ctx.createGain();
        voiceOut.gain.setValueAtTime(gain * 0.42, now);

        if (pan !== 0 && typeof ctx.createStereoPanner === 'function') {
            const panner = ctx.createStereoPanner();
            panner.pan.setValueAtTime(pan, now);
            voiceOut.connect(panner);
            panner.connect(ctx.destination);
        } else {
            voiceOut.connect(ctx.destination);
        }

        switch (effect) {
            case 'melee_blade':
                this.synthMeleeBlade(ctx, voiceOut, now, pitch);
                break;
            case 'melee_heavy':
                this.synthMeleeHeavy(ctx, voiceOut, now, pitch);
                break;
            case 'ranged_bow':
                this.synthRangedBow(ctx, voiceOut, now, pitch);
                break;
            case 'ranged_magic':
                this.synthRangedMagic(ctx, voiceOut, now, pitch);
                break;
            case 'ranged_siege':
                this.synthRangedSiege(ctx, voiceOut, now, pitch);
                break;
            case 'build_click_select':
                this.synthBuildClickSelect(ctx, voiceOut, now, pitch);
                break;
            case 'build_click_place':
                this.synthBuildClickPlace(ctx, voiceOut, now, pitch);
                break;
            case 'build_click_invalid':
                this.synthBuildClickInvalid(ctx, voiceOut, now, pitch);
                break;
            case 'build_hammer':
                this.synthBuildHammer(ctx, voiceOut, now, pitch);
                break;
            case 'build_complete':
                this.synthBuildComplete(ctx, voiceOut, now, pitch);
                break;
        }
        return true;
    }

    private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
        let buffer = this.noiseBuffers.get(ctx);
        if (buffer) return buffer;

        const sampleRate = ctx.sampleRate || 44100;
        const length = Math.max(1024, Math.floor(sampleRate * 0.8));
        buffer = ctx.createBuffer(1, length, sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < length; i++) {
            data[i] = cosmeticRandom() * 2 - 1;
        }
        this.noiseBuffers.set(ctx, buffer);
        return buffer;
    }

    private triggerTone(
        ctx: AudioContext,
        dest: AudioNode,
        type: OscillatorType,
        startFreq: number,
        endFreq: number,
        startTime: number,
        duration: number,
        peakGain: number,
        attack: number = 0.004,
    ): void {
        const osc = ctx.createOscillator();
        const env = ctx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(Math.max(20, startFreq), startTime);
        if (endFreq !== startFreq) {
            osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), startTime + duration);
        }

        const safePeak = Math.max(0.001, peakGain);
        env.gain.setValueAtTime(0.0001, startTime);
        env.gain.linearRampToValueAtTime(safePeak, startTime + Math.min(attack, duration * 0.4));
        env.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

        osc.connect(env);
        env.connect(dest);
        osc.start(startTime);
        osc.stop(startTime + duration + 0.01);
    }

    private triggerNoise(
        ctx: AudioContext,
        dest: AudioNode,
        filterType: BiquadFilterType,
        startFreq: number,
        endFreq: number,
        q: number,
        startTime: number,
        duration: number,
        peakGain: number,
        attack: number = 0.003,
    ): void {
        const src = ctx.createBufferSource();
        src.buffer = this.getNoiseBuffer(ctx);

        const filter = ctx.createBiquadFilter();
        filter.type = filterType;
        filter.Q.setValueAtTime(q, startTime);
        filter.frequency.setValueAtTime(Math.max(40, startFreq), startTime);
        if (endFreq !== startFreq) {
            filter.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), startTime + duration);
        }

        const env = ctx.createGain();
        const safePeak = Math.max(0.001, peakGain);
        env.gain.setValueAtTime(0.0001, startTime);
        env.gain.linearRampToValueAtTime(safePeak, startTime + Math.min(attack, duration * 0.35));
        env.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

        src.connect(filter);
        filter.connect(env);
        env.connect(dest);
        src.start(startTime);
        src.stop(startTime + duration + 0.015);
    }

    /** Steel blade slash & clash: crisp metallic ring + resonant scrape + tight body thump. */
    private synthMeleeBlade(ctx: AudioContext, dest: AudioNode, now: number, pitch: number): void {
        // High-Q metallic noise scrape
        this.triggerNoise(ctx, dest, 'bandpass', 3100 * pitch, 1450 * pitch, 3.2, now, 0.095, 0.72, 0.002);
        // Dual inharmonic metallic partials (sword/armor clash)
        this.triggerTone(ctx, dest, 'triangle', 1020 * pitch, 640 * pitch, now, 0.11, 0.34, 0.002);
        this.triggerTone(ctx, dest, 'sine', 1690 * pitch, 1180 * pitch, now, 0.085, 0.24, 0.002);
        // Crisp impact body thump
        this.triggerTone(ctx, dest, 'sine', 165 * pitch, 56 * pitch, now, 0.075, 0.55, 0.003);
    }

    /** Heavy bludgeon / battering ram / golem slam: deep sub drop + low-mid crunch. */
    private synthMeleeHeavy(ctx: AudioContext, dest: AudioNode, now: number, pitch: number): void {
        // Sub-bass impact drop
        this.triggerTone(ctx, dest, 'sine', 135 * pitch, 36 * pitch, now, 0.20, 0.92, 0.004);
        // Resonant timber/iron mid-body crack
        this.triggerTone(ctx, dest, 'triangle', 290 * pitch, 95 * pitch, now, 0.12, 0.42, 0.003);
        // Filtered crunch noise burst
        this.triggerNoise(ctx, dest, 'lowpass', 950 * pitch, 160 * pitch, 1.4, now, 0.18, 0.75, 0.003);
    }

    /** Bowstring release + feathered arrow whoosh. */
    private synthRangedBow(ctx: AudioContext, dest: AudioNode, now: number, pitch: number): void {
        // Taut string twang
        this.triggerTone(ctx, dest, 'triangle', 265 * pitch, 145 * pitch, now, 0.085, 0.48, 0.002);
        this.triggerTone(ctx, dest, 'sine', 530 * pitch, 290 * pitch, now, 0.055, 0.18, 0.002);
        // Airy high-bandpass arrow whoosh
        this.triggerNoise(ctx, dest, 'bandpass', 2200 * pitch, 4200 * pitch, 2.0, now + 0.01, 0.105, 0.52, 0.012);
    }

    /** Arcane / elemental bolt cast: harmonic shimmer sweep + crystalline sparkle. */
    private synthRangedMagic(ctx: AudioContext, dest: AudioNode, now: number, pitch: number): void {
        // Rising harmonic pair (perfect fifth shimmer)
        this.triggerTone(ctx, dest, 'sine', 440 * pitch, 720 * pitch, now, 0.19, 0.36, 0.014);
        this.triggerTone(ctx, dest, 'triangle', 660 * pitch, 1080 * pitch, now + 0.015, 0.21, 0.26, 0.018);
        // High crystalline noise tail
        this.triggerNoise(ctx, dest, 'bandpass', 3600 * pitch, 1800 * pitch, 4.5, now, 0.22, 0.32, 0.015);
    }

    /** Siege catapult / cannon / broadside discharge: sharp crack + sub-bass boom + powder roar. */
    private synthRangedSiege(ctx: AudioContext, dest: AudioNode, now: number, pitch: number): void {
        // Initial breach crack
        this.triggerNoise(ctx, dest, 'bandpass', 1500 * pitch, 420 * pitch, 1.2, now, 0.08, 0.85, 0.002);
        // Deep cannon thump
        this.triggerTone(ctx, dest, 'sine', 118 * pitch, 28 * pitch, now, 0.28, 0.95, 0.004);
        // Rolling low-passed explosion tail
        this.triggerNoise(ctx, dest, 'lowpass', 720 * pitch, 90 * pitch, 0.9, now + 0.008, 0.34, 0.82, 0.008);
    }

    /** Drafting click when arming a building construction blueprint button. */
    private synthBuildClickSelect(ctx: AudioContext, dest: AudioNode, now: number, pitch: number): void {
        // Crisp wooden/mechanical drafting detent tick
        this.triggerTone(ctx, dest, 'triangle', 1240 * pitch, 620 * pitch, now, 0.042, 0.42, 0.0015);
        this.triggerTone(ctx, dest, 'sine', 620 * pitch, 420 * pitch, now + 0.012, 0.045, 0.26, 0.002);
        this.triggerNoise(ctx, dest, 'highpass', 2400 * pitch, 1800 * pitch, 1.0, now, 0.022, 0.24, 0.001);
    }

    /** Tactile construction click when placing a structure foundation on the map. */
    private synthBuildClickPlace(ctx: AudioContext, dest: AudioNode, now: number, pitch: number): void {
        // Crisp mechanical lock-in click (wood/stone peg)
        this.triggerTone(ctx, dest, 'triangle', 920 * pitch, 370 * pitch, now, 0.038, 0.56, 0.0015);
        // Solid foundation settle thud slightly offset by 18ms for two-stage tactile feel
        this.triggerTone(ctx, dest, 'sine', 195 * pitch, 78 * pitch, now + 0.018, 0.115, 0.78, 0.003);
        // Masonry / gravel contact click
        this.triggerNoise(ctx, dest, 'bandpass', 1750 * pitch, 820 * pitch, 2.2, now, 0.055, 0.46, 0.002);
    }

    /** Muted double low-wood knock when a building placement click is blocked or unaffordable. */
    private synthBuildClickInvalid(ctx: AudioContext, dest: AudioNode, now: number, pitch: number): void {
        this.triggerTone(ctx, dest, 'triangle', 240 * pitch, 190 * pitch, now, 0.05, 0.48, 0.002);
        this.triggerTone(ctx, dest, 'triangle', 175 * pitch, 130 * pitch, now + 0.062, 0.068, 0.52, 0.002);
    }

    /** Worker construction hammer strike / masonry tap during building or repair. */
    private synthBuildHammer(ctx: AudioContext, dest: AudioNode, now: number, pitch: number): void {
        // Sharp hammer head contact transient
        this.triggerTone(ctx, dest, 'triangle', 1180 * pitch, 490 * pitch, now, 0.048, 0.45, 0.0015);
        // Resonant hollow timber / stone body
        this.triggerTone(ctx, dest, 'sine', 275 * pitch, 138 * pitch, now, 0.095, 0.58, 0.002);
        // Crisp impact dust/chip burst
        this.triggerNoise(ctx, dest, 'bandpass', 2100 * pitch, 1100 * pitch, 2.4, now, 0.045, 0.36, 0.0015);
    }

    /** Construction finished: solid masonry settle + warm medieval fifth/octave chime. */
    private synthBuildComplete(ctx: AudioContext, dest: AudioNode, now: number, pitch: number): void {
        // Foundation settle
        this.triggerTone(ctx, dest, 'sine', 165 * pitch, 68 * pitch, now, 0.14, 0.62, 0.004);
        // Staggered medieval triad chime (A4 -> E5 -> A5)
        this.triggerTone(ctx, dest, 'triangle', 440 * pitch, 440 * pitch, now + 0.02, 0.22, 0.34, 0.008);
        this.triggerTone(ctx, dest, 'triangle', 659.25 * pitch, 659.25 * pitch, now + 0.075, 0.24, 0.32, 0.008);
        this.triggerTone(ctx, dest, 'sine', 880 * pitch, 880 * pitch, now + 0.13, 0.28, 0.36, 0.01);
    }
}
