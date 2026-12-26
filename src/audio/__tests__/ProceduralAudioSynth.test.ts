import { describe, it, expect, vi } from 'vitest';
import {
    ProceduralAudioSynth,
    SYNTH_DURATIONS,
    classifyUnitAttackSound,
    computeStereoPan,
    type ProceduralSoundEffect,
} from '../ProceduralAudioSynth';

function createMockAudioParam() {
    const expValues: number[] = [];
    return {
        expValues,
        setValueAtTime: vi.fn(),
        linearRampToValueAtTime: vi.fn(),
        exponentialRampToValueAtTime: vi.fn((val: number) => {
            expValues.push(val);
        }),
    };
}

function createFakeAudioContext(state: AudioContextState = 'running') {
    const oscillators: Array<{ type: OscillatorType; start: ReturnType<typeof vi.fn>; stop: ReturnType<typeof vi.fn>; frequency: ReturnType<typeof createMockAudioParam> }> = [];
    const bufferSources: Array<{ buffer: unknown; start: ReturnType<typeof vi.fn>; stop: ReturnType<typeof vi.fn> }> = [];
    const filters: Array<{ type: BiquadFilterType; frequency: ReturnType<typeof createMockAudioParam>; Q: ReturnType<typeof createMockAudioParam> }> = [];
    const gains: Array<{ gain: ReturnType<typeof createMockAudioParam> }> = [];
    const panners: Array<{ pan: ReturnType<typeof createMockAudioParam> }> = [];
    const resume = vi.fn().mockResolvedValue(undefined);
    const createBuffer = vi.fn((_ch: number, len: number, sr: number) => {
        const data = new Float32Array(len);
        return {
            length: len,
            sampleRate: sr,
            getChannelData: () => data,
        };
    });

    const ctx = {
        state,
        currentTime: 10.0,
        sampleRate: 44100,
        destination: {},
        resume,
        createBuffer,
        createOscillator: vi.fn(() => {
            const node = {
                type: 'sine' as OscillatorType,
                frequency: createMockAudioParam(),
                connect: vi.fn(),
                start: vi.fn(),
                stop: vi.fn(),
            };
            oscillators.push(node);
            return node;
        }),
        createBufferSource: vi.fn(() => {
            const node = {
                buffer: null as unknown,
                connect: vi.fn(),
                start: vi.fn(),
                stop: vi.fn(),
            };
            bufferSources.push(node);
            return node;
        }),
        createBiquadFilter: vi.fn(() => {
            const node = {
                type: 'lowpass' as BiquadFilterType,
                frequency: createMockAudioParam(),
                Q: createMockAudioParam(),
                connect: vi.fn(),
            };
            filters.push(node);
            return node;
        }),
        createGain: vi.fn(() => {
            const node = {
                gain: createMockAudioParam(),
                connect: vi.fn(),
            };
            gains.push(node);
            return node;
        }),
        createStereoPanner: vi.fn(() => {
            const node = {
                pan: createMockAudioParam(),
                connect: vi.fn(),
            };
            panners.push(node);
            return node;
        }),
    };

    return {
        ctx: ctx as unknown as AudioContext,
        oscillators,
        bufferSources,
        filters,
        gains,
        panners,
        resume,
        createBuffer,
    };
}

describe('ProceduralAudioSynth helpers', () => {
    it('classifies unit attacks into blade, heavy, bow, magic, and siege families', () => {
        expect(classifyUnitAttackSound(0, true, false)).toBe('melee_blade');   // Fighter
        expect(classifyUnitAttackSound(8, true, false)).toBe('melee_blade');   // Cavalry
        expect(classifyUnitAttackSound(26, true, false)).toBe('melee_heavy');  // Battering Ram
        expect(classifyUnitAttackSound(92, true, false)).toBe('melee_heavy');  // Mountain Titan
        expect(classifyUnitAttackSound(2, false, false)).toBe('ranged_bow');   // Archer
        expect(classifyUnitAttackSound(45, false, false)).toBe('ranged_bow');  // Guard Tower
        expect(classifyUnitAttackSound(28, false, true)).toBe('ranged_magic'); // Mage Fireball
        expect(classifyUnitAttackSound(19, false, false)).toBe('ranged_magic');// Necromancer
        expect(classifyUnitAttackSound(13, false, true)).toBe('ranged_siege'); // Catapult
        expect(classifyUnitAttackSound(47, false, true)).toBe('ranged_siege'); // Battleship
        expect(classifyUnitAttackSound(999, false, true)).toBe('ranged_siege');// Generic explosive
    });

    it('computes clamped stereo pan relative to camera viewport width and zoom', () => {
        expect(computeStereoPan(0, 1, 1920)).toBe(0);
        expect(computeStereoPan(-480, 1, 1920)).toBeCloseTo(-0.5);
        expect(computeStereoPan(480, 1, 1920)).toBeCloseTo(0.5);
        expect(computeStereoPan(5000, 1, 1920)).toBe(0.85);
        expect(computeStereoPan(-5000, 1, 1920)).toBe(-0.85);
    });
});

describe('ProceduralAudioSynth Web Audio synthesis', () => {
    const allEffects: ProceduralSoundEffect[] = [
        'melee_blade',
        'melee_heavy',
        'ranged_bow',
        'ranged_magic',
        'ranged_siege',
        'build_click_select',
        'build_click_place',
        'build_click_invalid',
        'build_hammer',
        'build_complete',
    ];

    it('synthesizes every unit attack and building construction voice with valid positive envelopes and stereo panning', () => {
        const fake = createFakeAudioContext('suspended');
        const synth = new ProceduralAudioSynth(() => fake.ctx);

        for (const effect of allEffects) {
            expect(SYNTH_DURATIONS[effect]).toBeGreaterThan(0);
            const played = synth.play(effect, { gain: 0.8, pan: 0.35, pitch: 1.04 });
            expect(played).toBe(true);
        }

        // Suspended context resumed, noise buffer allocated once and reused across all voices
        expect(fake.resume).toHaveBeenCalled();
        expect(fake.createBuffer).toHaveBeenCalledTimes(1);
        expect(fake.oscillators.length).toBeGreaterThanOrEqual(allEffects.length * 2);
        expect(fake.bufferSources.length).toBeGreaterThanOrEqual(7);
        expect(fake.panners.length).toBe(allEffects.length);

        // Every started oscillator and buffer source is cleanly stopped
        for (const osc of fake.oscillators) {
            expect(osc.start).toHaveBeenCalledTimes(1);
            expect(osc.stop).toHaveBeenCalledTimes(1);
            for (const v of osc.frequency.expValues) expect(v).toBeGreaterThan(0);
        }
        for (const src of fake.bufferSources) {
            expect(src.start).toHaveBeenCalledTimes(1);
            expect(src.stop).toHaveBeenCalledTimes(1);
        }
        // Web Audio forbids 0 in exponentialRampToValueAtTime
        for (const g of fake.gains) {
            for (const v of g.gain.expValues) expect(v).toBeGreaterThan(0);
        }
    });

    it('skips synthesis gracefully when muted or AudioContext is unavailable', () => {
        const fake = createFakeAudioContext('running');
        const synth = new ProceduralAudioSynth(() => fake.ctx);
        expect(synth.play('build_click_place', { gain: 0 })).toBe(false);
        expect(fake.oscillators.length).toBe(0);

        const headless = new ProceduralAudioSynth(() => null);
        expect(headless.play('melee_blade', { gain: 1 })).toBe(false);
    });
});
