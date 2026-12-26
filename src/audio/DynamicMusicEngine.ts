import { cosmeticRandom } from '../core/DeterministicRandom';
import { zzfxX } from './zzfx';
import type { Game } from '../Game';
import { Masks, ComponentMask, Combat, Transform, ActiveEntities, DynasticAgeState, SuperweaponState, WorldBossState } from '../ecs/Components';

export type MusicIntensityLevel = 'Calm' | 'Skirmish' | 'War' | 'Crisis';

export interface FactionTheme {
    name: string;
    tempo: number; // BPM
    rootMidi: number; // Root note MIDI number
    scale: number[]; // Scale intervals (semitones from root)
    chords: number[][]; // 4-chord progression (intervals from root)
    bassProgression: number[]; // 4-bar root notes
    leadWave: OscillatorType;
    padWave: OscillatorType;
    bassWave: OscillatorType;
    filterBaseCutoff: number; // Hz
    filterCrisisCutoff: number; // Hz
}

const FACTION_THEMES: Record<string, FactionTheme> = {
    'Humans': {
        name: 'Noble Vanguard',
        tempo: 112,
        rootMidi: 50, // D3
        scale: [0, 2, 3, 5, 7, 9, 10], // D Dorian (D, E, F, G, A, B, C)
        chords: [
            [0, 3, 7, 10],   // Dm7
            [5, 9, 12, 16],  // G7
            [10, 14, 17, 21],// Cmaj7
            [7, 10, 14, 17]  // Am7
        ],
        bassProgression: [0, 5, 10, 7], // D -> G -> C -> A
        leadWave: 'sawtooth',
        padWave: 'triangle',
        bassWave: 'triangle',
        filterBaseCutoff: 650,
        filterCrisisCutoff: 2400
    },
    'Orcs': {
        name: 'Blood & Thunder',
        tempo: 122,
        rootMidi: 40, // E2
        scale: [0, 1, 3, 5, 7, 8, 10], // E Phrygian (E, F, G, A, B, C, D)
        chords: [
            [0, 3, 7],       // Em
            [1, 5, 8],       // F
            [10, 14, 17],    // Dm
            [0, 3, 7]        // Em
        ],
        bassProgression: [0, 1, 10, 0], // E -> F -> D -> E
        leadWave: 'square',
        padWave: 'sawtooth',
        bassWave: 'sawtooth',
        filterBaseCutoff: 500,
        filterCrisisCutoff: 2800
    },
    'Undead': {
        name: 'Crypt Dirge',
        tempo: 96,
        rootMidi: 48, // C3
        scale: [0, 2, 3, 5, 7, 8, 11], // C Harmonic Minor
        chords: [
            [0, 3, 7],       // Cm
            [8, 12, 15],     // Ab
            [5, 8, 12],      // Fm
            [7, 11, 14]      // G
        ],
        bassProgression: [0, 8, 5, 7], // C -> Ab -> F -> G
        leadWave: 'sine',
        padWave: 'triangle',
        bassWave: 'triangle',
        filterBaseCutoff: 400,
        filterCrisisCutoff: 1800
    },
    'NightElves': {
        name: 'Moonlit Sanctuary',
        tempo: 104,
        rootMidi: 53, // F3
        scale: [0, 2, 4, 7, 9], // F Pentatonic / Lydian
        chords: [
            [0, 4, 7, 11],   // Fmaj7
            [2, 5, 9, 12],   // Gm7
            [4, 7, 11, 14],  // Am7
            [5, 9, 12, 16]   // Bbmaj7
        ],
        bassProgression: [0, 2, 4, 5], // F -> G -> A -> Bb
        leadWave: 'triangle',
        padWave: 'sine',
        bassWave: 'sine',
        filterBaseCutoff: 800,
        filterCrisisCutoff: 2200
    }
};

export class DynamicMusicEngine {
    private game: Game;
    private ctx: AudioContext;

    // Master nodes
    private masterGain: GainNode | null = null;
    private masterFilter: BiquadFilterNode | null = null;

    // Stem Gain nodes
    private stemCalmGain: GainNode | null = null;
    private stemSkirmishGain: GainNode | null = null;
    private stemWarGain: GainNode | null = null;
    private stemCrisisGain: GainNode | null = null;

    // State
    public isRunning: boolean = false;
    public isMuted: boolean = false;
    public combatIntensity: number = 0; // 0.0 to 1.0
    public currentIntensityLevel: MusicIntensityLevel = 'Calm';
    public currentFaction: string = 'Humans';

    // Sequencer clock
    private schedulerTimer: number | null = null;
    private nextNoteTime: number = 0;
    private currentStep: number = 0; // 0 to 63 (4 bars of 16th notes)
    private lookaheadMs: number = 30; // Check interval
    private scheduleAheadTime: number = 0.12; // 120ms schedule window

    // Pre-allocated white noise buffer for synthesized drums
    private noiseBuffer: AudioBuffer | null = null;

    constructor(game: Game) {
        this.game = game;
        this.ctx = zzfxX;
        this.initNoiseBuffer();
    }

    private initNoiseBuffer() {
        if (!this.ctx) return;
        const bufferSize = this.ctx.sampleRate * 2; // 2 seconds of white noise
        const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
        const output = buffer.getChannelData(0);
        for (let i = 0; i < bufferSize; i++) {
            output[i] = cosmeticRandom() * 2 - 1;
        }
        this.noiseBuffer = buffer;
    }

    private teardownAudioGraph() {
        if (this.schedulerTimer !== null) {
            clearInterval(this.schedulerTimer);
            this.schedulerTimer = null;
        }
        const stems = [this.stemCalmGain, this.stemSkirmishGain, this.stemWarGain, this.stemCrisisGain];
        for (const stem of stems) {
            if (stem) {
                try { stem.disconnect(); } catch (_) {}
            }
        }
        this.stemCalmGain = null;
        this.stemSkirmishGain = null;
        this.stemWarGain = null;
        this.stemCrisisGain = null;

        if (this.masterFilter) {
            try { this.masterFilter.disconnect(); } catch (_) {}
            this.masterFilter = null;
        }
        if (this.masterGain) {
            try {
                this.masterGain.gain.setValueAtTime(0, this.ctx.currentTime);
                this.masterGain.disconnect();
            } catch (_) {}
            this.masterGain = null;
        }
    }

    public start() {
        if (this.isRunning) return;

        try {
            // Ensure no leftover nodes from a previous partial start remain connected
            this.teardownAudioGraph();

            if (this.ctx.state === 'suspended') {
                this.ctx.resume();
            }

            // 1. Build Audio Graph
            this.masterFilter = this.ctx.createBiquadFilter();
            this.masterFilter.type = 'lowpass';
            this.masterFilter.frequency.setValueAtTime(800, this.ctx.currentTime);
            this.masterFilter.Q.setValueAtTime(1.5, this.ctx.currentTime);

            this.masterGain = this.ctx.createGain();
            this.updateVolume();

            this.masterFilter.connect(this.masterGain);
            this.masterGain.connect(this.ctx.destination);

            // 2. Build 4 Stem Gains
            this.stemCalmGain = this.ctx.createGain();
            this.stemSkirmishGain = this.ctx.createGain();
            this.stemWarGain = this.ctx.createGain();
            this.stemCrisisGain = this.ctx.createGain();

            this.stemCalmGain.gain.setValueAtTime(1.0, this.ctx.currentTime);
            this.stemSkirmishGain.gain.setValueAtTime(0.0, this.ctx.currentTime);
            this.stemWarGain.gain.setValueAtTime(0.0, this.ctx.currentTime);
            this.stemCrisisGain.gain.setValueAtTime(0.0, this.ctx.currentTime);

            this.stemCalmGain.connect(this.masterFilter);
            this.stemSkirmishGain.connect(this.masterFilter);
            this.stemWarGain.connect(this.masterFilter);
            this.stemCrisisGain.connect(this.masterFilter);

            // 3. Start Clock
            this.isRunning = true;
            this.nextNoteTime = this.ctx.currentTime + 0.1;
            this.currentStep = 0;

            this.schedulerTimer = window.setInterval(() => {
                this.scheduler();
            }, this.lookaheadMs);

        } catch (e) {
            this.teardownAudioGraph();
            this.isRunning = false;
            console.warn('[DynamicMusicEngine] Could not start WebAudio engine:', e);
        }
    }

    public stop() {
        if (!this.isRunning && !this.masterGain && !this.masterFilter) return;
        this.teardownAudioGraph();
        this.isRunning = false;
    }

    public toggleMute(): boolean {
        this.isMuted = !this.isMuted;
        this.updateVolume();
        return this.isMuted;
    }

    public updateVolume() {
        if (!this.masterGain) return;
        const vol = this.isMuted ? 0 : (this.game.audio.masterVolume * this.game.audio.musicVolume * 0.18);
        this.masterGain.gain.setTargetAtTime(vol, this.ctx.currentTime, 0.05);
    }

    private midiToFreq(midi: number): number {
        return 440 * Math.pow(2, (midi - 69) / 12);
    }

    // ==========================================
    // 🎼 SCHEDULER & PROCEDURAL COMPOSER
    // ==========================================
    private scheduler() {
        if (!this.isRunning || !this.ctx) return;

        const theme = FACTION_THEMES[this.currentFaction] || FACTION_THEMES['Humans'];
        const stepDuration = (60 / theme.tempo) / 4; // 16th note in seconds

        while (this.nextNoteTime < this.ctx.currentTime + this.scheduleAheadTime) {
            this.scheduleStep(this.currentStep, this.nextNoteTime, theme, stepDuration);
            this.nextNoteTime += stepDuration;
            this.currentStep = (this.currentStep + 1) % 64; // 64 sixteenth notes = 4 bars
        }
    }

    private scheduleStep(step: number, time: number, theme: FactionTheme, stepDuration: number) {
        const barIndex = Math.floor(step / 16); // 0, 1, 2, 3
        const stepInBar = step % 16; // 0 to 15
        const currentChord = theme.chords[barIndex] || theme.chords[0];
        const bassRoot = theme.rootMidi + (theme.bassProgression[barIndex] || 0);

        // ----------------------------------------------------
        // STEM 0: CALM (Pads & Gentle Plucked Arpeggios)
        // ----------------------------------------------------
        // Chord Pad: trigger on beat 0 of each bar with long slow sustain
        if (stepInBar === 0 && this.stemCalmGain) {
            for (let c = 0; c < currentChord.length; c++) {
                const noteMidi = theme.rootMidi + 12 + currentChord[c];
                this.synthPad(this.midiToFreq(noteMidi), time, stepDuration * 16, theme.padWave, this.stemCalmGain);
            }
        }

        // Ambient Acoustic Pluck: played every 4 steps (quarter note) or dotted pattern
        if (stepInBar % 4 === 0 && this.stemCalmGain) {
            const arpIndex = (stepInBar / 4) % currentChord.length;
            const noteMidi = theme.rootMidi + 24 + currentChord[arpIndex];
            this.synthPluck(this.midiToFreq(noteMidi), time, stepDuration * 2.5, theme.leadWave, this.stemCalmGain, 0.06);
        }

        // ----------------------------------------------------
        // STEM 1: SKIRMISH (Pulsing Bass & Marching Cadence)
        // ----------------------------------------------------
        // Bassline: 8th note groove on steps 0, 2, 4, 6, 8, 10, 12, 14
        if (stepInBar % 2 === 0 && this.stemSkirmishGain) {
            const octaveOffset = (stepInBar === 6 || stepInBar === 14) ? 12 : 0;
            this.synthBass(this.midiToFreq(bassRoot + octaveOffset), time, stepDuration * 1.5, theme.bassWave, this.stemSkirmishGain);
        }

        // Skirmish Percussion:
        if (this.stemSkirmishGain) {
            // Soft Kick on beat 1 and 3 (step 0 and 8)
            if (stepInBar === 0 || stepInBar === 8) {
                this.synthDrumKick(time, this.stemSkirmishGain, 90, 35, 0.08, 0.12);
            }
            // Snare / Rimshot on beat 2 and 4 (step 4 and 12)
            if (stepInBar === 4 || stepInBar === 12) {
                this.synthDrumSnare(time, this.stemSkirmishGain, 0.07);
            }
            // Hi-Hat / Shaker on alternating 8th notes
            if (stepInBar % 2 === 1) {
                this.synthDrumHiHat(time, this.stemSkirmishGain, 0.03);
            }
        }

        // ----------------------------------------------------
        // STEM 2: EPIC WAR CLASH (War Taikos, Brass Stabs, Fast Arps)
        // ----------------------------------------------------
        if (this.stemWarGain) {
            // Driving 16th-note arpeggiator
            const arpNote = currentChord[stepInBar % currentChord.length];
            const octave = (stepInBar % 8 < 4) ? 24 : 36;
            this.synthLeadArp(this.midiToFreq(theme.rootMidi + octave + arpNote), time, stepDuration * 0.8, theme.leadWave, this.stemWarGain);

            // Powerful Brass Stabs on steps 0, 6, 10, 12
            if (stepInBar === 0 || stepInBar === 6 || stepInBar === 10 || stepInBar === 12) {
                for (let c = 0; c < 3; c++) {
                    const brassMidi = theme.rootMidi + 12 + currentChord[c];
                    this.synthBrassStab(this.midiToFreq(brassMidi), time, stepDuration * 2.0, this.stemWarGain);
                }
            }

            // Heavy Cinematic Taiko War Drums (Syncopated pulse)
            if (stepInBar === 0 || stepInBar === 3 || stepInBar === 6 || stepInBar === 8 || stepInBar === 11 || stepInBar === 14) {
                this.synthDrumKick(time, this.stemWarGain, 160, 28, 0.16, 0.25); // Thundering low taiko
            }
            if (stepInBar === 4 || stepInBar === 12) {
                this.synthDrumSnare(time, this.stemWarGain, 0.14); // Heavy battle snare
            }
        }

        // ----------------------------------------------------
        // STEM 3: CRISIS / CLIMAX (Superweapons, Bosses, Wonder Defense)
        // ----------------------------------------------------
        if (this.stemCrisisGain) {
            // Rapid double-time percussion roll on steps 12, 13, 14, 15 of every bar
            if (stepInBar >= 12) {
                this.synthDrumSnare(time, this.stemCrisisGain, 0.08);
            }
            // Urgent high-octave siren motif
            if (stepInBar === 0 || stepInBar === 8) {
                const sirenMidi = theme.rootMidi + 36;
                this.synthSirenLead(this.midiToFreq(sirenMidi), time, stepDuration * 7.5, this.stemCrisisGain);
            }
        }
    }

    // ==========================================
    // 🎹 REAL-TIME INSTRUMENT SYNTHESIS (Zero-GC)
    // ==========================================

    // Warm Ambient Pad
    private synthPad(freq: number, time: number, duration: number, wave: OscillatorType, output: GainNode) {
        try {
            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();
            const filter = this.ctx.createBiquadFilter();

            osc.type = wave;
            osc.frequency.setValueAtTime(freq, time);

            filter.type = 'lowpass';
            filter.frequency.setValueAtTime(550, time);

            // Soft swell envelope: 0.8s attack, smooth release
            const attack = 0.8;
            gain.gain.setValueAtTime(0.0001, time);
            gain.gain.exponentialRampToValueAtTime(0.04, time + attack);
            gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);

            osc.connect(filter);
            filter.connect(gain);
            gain.connect(output);

            osc.start(time);
            osc.stop(time + duration);
        } catch (_) {}
    }

    // Delicate Plucked Melody (Harp / Koto / Flute)
    private synthPluck(freq: number, time: number, duration: number, wave: OscillatorType, output: GainNode, vol: number = 0.08) {
        try {
            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();
            const filter = this.ctx.createBiquadFilter();

            osc.type = wave;
            osc.frequency.setValueAtTime(freq, time);

            filter.type = 'bandpass';
            filter.frequency.setValueAtTime(freq * 1.5, time);
            filter.Q.setValueAtTime(2.0, time);

            gain.gain.setValueAtTime(vol, time);
            gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);

            osc.connect(filter);
            filter.connect(gain);
            gain.connect(output);

            osc.start(time);
            osc.stop(time + duration);
        } catch (_) {}
    }

    // Punchy Synthesized Bass
    private synthBass(freq: number, time: number, duration: number, wave: OscillatorType, output: GainNode) {
        try {
            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();
            const filter = this.ctx.createBiquadFilter();

            osc.type = wave;
            osc.frequency.setValueAtTime(freq, time);

            filter.type = 'lowpass';
            filter.frequency.setValueAtTime(320, time);

            gain.gain.setValueAtTime(0.08, time);
            gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);

            osc.connect(filter);
            filter.connect(gain);
            gain.connect(output);

            osc.start(time);
            osc.stop(time + duration);
        } catch (_) {}
    }

    // High-Tempo 16th Arpeggiator Lead
    private synthLeadArp(freq: number, time: number, duration: number, wave: OscillatorType, output: GainNode) {
        try {
            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();

            osc.type = wave;
            osc.frequency.setValueAtTime(freq, time);

            gain.gain.setValueAtTime(0.035, time);
            gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);

            osc.connect(gain);
            gain.connect(output);

            osc.start(time);
            osc.stop(time + duration);
        } catch (_) {}
    }

    // Heroic Brass Power Stab
    private synthBrassStab(freq: number, time: number, duration: number, output: GainNode) {
        try {
            const osc1 = this.ctx.createOscillator();
            const osc2 = this.ctx.createOscillator();
            const gain = this.ctx.createGain();
            const filter = this.ctx.createBiquadFilter();

            osc1.type = 'sawtooth';
            osc2.type = 'sawtooth';
            osc1.frequency.setValueAtTime(freq, time);
            osc2.frequency.setValueAtTime(freq * 1.008, time); // Subtle detune

            filter.type = 'lowpass';
            filter.frequency.setValueAtTime(1400, time);
            filter.frequency.exponentialRampToValueAtTime(450, time + duration);

            gain.gain.setValueAtTime(0.04, time);
            gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);

            osc1.connect(filter);
            osc2.connect(filter);
            filter.connect(gain);
            gain.connect(output);

            osc1.start(time);
            osc2.start(time);
            osc1.stop(time + duration);
            osc2.stop(time + duration);
        } catch (_) {}
    }

    // High-Tension Siren / Riser Lead
    private synthSirenLead(freq: number, time: number, duration: number, output: GainNode) {
        try {
            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();

            osc.type = 'sawtooth';
            osc.frequency.setValueAtTime(freq, time);
            osc.frequency.linearRampToValueAtTime(freq * 1.5, time + duration);

            gain.gain.setValueAtTime(0.03, time);
            gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);

            osc.connect(gain);
            gain.connect(output);

            osc.start(time);
            osc.stop(time + duration);
        } catch (_) {}
    }

    // Synthesized Drum: Kick / Taiko
    private synthDrumKick(time: number, output: GainNode, startFreq: number, endFreq: number, decay: number, vol: number) {
        try {
            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();

            osc.type = 'sine';
            osc.frequency.setValueAtTime(startFreq, time);
            osc.frequency.exponentialRampToValueAtTime(endFreq, time + decay);

            gain.gain.setValueAtTime(vol, time);
            gain.gain.exponentialRampToValueAtTime(0.0001, time + decay);

            osc.connect(gain);
            gain.connect(output);

            osc.start(time);
            osc.stop(time + decay);
        } catch (_) {}
    }

    // Synthesized Drum: Snare / Clap (White Noise Burst + Tone)
    private synthDrumSnare(time: number, output: GainNode, vol: number) {
        if (!this.noiseBuffer) return;
        try {
            const noise = this.ctx.createBufferSource();
            noise.buffer = this.noiseBuffer;

            const filter = this.ctx.createBiquadFilter();
            filter.type = 'bandpass';
            filter.frequency.setValueAtTime(1400, time);
            filter.Q.setValueAtTime(1.8, time);

            const gain = this.ctx.createGain();
            const decay = 0.14;
            gain.gain.setValueAtTime(vol, time);
            gain.gain.exponentialRampToValueAtTime(0.0001, time + decay);

            noise.connect(filter);
            filter.connect(gain);
            gain.connect(output);

            noise.start(time);
            noise.stop(time + decay);
        } catch (_) {}
    }

    // Synthesized Drum: Hi-Hat / Cymbal
    private synthDrumHiHat(time: number, output: GainNode, vol: number) {
        if (!this.noiseBuffer) return;
        try {
            const noise = this.ctx.createBufferSource();
            noise.buffer = this.noiseBuffer;

            const filter = this.ctx.createBiquadFilter();
            filter.type = 'highpass';
            filter.frequency.setValueAtTime(6500, time);

            const gain = this.ctx.createGain();
            const decay = 0.04;
            gain.gain.setValueAtTime(vol, time);
            gain.gain.exponentialRampToValueAtTime(0.0001, time + decay);

            noise.connect(filter);
            filter.connect(gain);
            gain.connect(output);

            noise.start(time);
            noise.stop(time + decay);
        } catch (_) {}
    }

    // ==========================================
    // ⚔️ DYNAMIC COMBAT INTENSITY CALCULATOR
    // ==========================================
    public update(dt: number, game: Game) {
        if (!this.isRunning || !this.ctx) return;

        // 1. Sync Faction
        if (game.localFaction && game.localFaction !== this.currentFaction) {
            this.currentFaction = game.localFaction;
        }

        // 2. Measure local on-screen combat intensity
        const camScale = game.camera.scale || 1.0;
        const vLeft = (-game.camera.x) / camScale;
        const vTop = (-game.camera.y) / camScale;
        const vRight = vLeft + window.innerWidth / camScale;
        const vBottom = vTop + window.innerHeight / camScale;

        let activeAttackersInView = 0;
        let activeCombatants = 0;

        const count = ActiveEntities.count;
        const dense = ActiveEntities.dense;

        for (let k = 0; k < count; k++) {
            const i = dense[k];
            if ((Masks[i] & ComponentMask.Transform) === 0 || (Masks[i] & ComponentMask.Combat) === 0) continue;
            if (Combat.hp[i] <= 0) continue;

            const x = Transform.x[i];
            const y = Transform.y[i];

            // Check if entity is inside or near camera view
            if (x >= vLeft - 100 && x <= vRight + 100 && y >= vTop - 100 && y <= vBottom + 100) {
                if (Combat.attackCooldown[i] > 0) {
                    activeAttackersInView++;
                }
                activeCombatants++;
            }
        }

        // Calculate raw intensity (0.0 to 1.0)
        let rawIntensity = 0.0;
        if (activeAttackersInView >= 8) rawIntensity = 0.85;
        else if (activeAttackersInView >= 4) rawIntensity = 0.65;
        else if (activeAttackersInView >= 2) rawIntensity = 0.45;
        else if (activeCombatants >= 6) rawIntensity = 0.35;
        else if (activeAttackersInView >= 1) rawIntensity = 0.25;

        // Check High-Stakes Modifiers (Crisis Boosters)
        let isCrisis = false;
        // Wonder Victory Countdown active?
        for (let f = 0; f < 4; f++) {
            if (DynasticAgeState.wonderVictoryTimer[f] > 0 && DynasticAgeState.wonderVictoryTimer[f] < 120) {
                isCrisis = true;
                break;
            }
            if (DynasticAgeState.sacredSiteVictoryTimer[f] > 0 && DynasticAgeState.sacredSiteVictoryTimer[f] < 60) {
                isCrisis = true;
                break;
            }
        }
        // Superweapon countdown active (< 30s remaining) or ready?
        for (let f = 0; f < 4; f++) {
            if (SuperweaponState.structureEntityId[f] !== -1 && (SuperweaponState.chargeTimer[f] > 270 || SuperweaponState.isReady[f] === 1)) {
                isCrisis = true;
                break;
            }
        }
        // World Boss engaged and low health?
        for (let k = 0; k < count; k++) {
            const e = dense[k];
            if (WorldBossState.isWorldBoss[e] === 1 && Combat.hp[e] > 0) {
                if (Combat.hp[e] < Combat.maxHp[e] * 0.5) {
                    isCrisis = true;
                }
                break;
            }
        }

        if (isCrisis) {
            rawIntensity = Math.max(rawIntensity, 0.95);
        }

        // 3. Smooth intensity transitions (Fast attack, gentle decay)
        const attackSpeed = 1.8;
        const decaySpeed = 0.25;
        if (rawIntensity > this.combatIntensity) {
            this.combatIntensity = Math.min(1.0, this.combatIntensity + (rawIntensity - this.combatIntensity) * attackSpeed * dt);
        } else {
            this.combatIntensity = Math.max(0.0, this.combatIntensity - (this.combatIntensity - rawIntensity) * decaySpeed * dt);
        }

        // 4. Update Stem Gains with continuous crossfading
        const intensity = this.combatIntensity;
        const targetCalm = Math.max(0, 1.0 - intensity * 1.8);
        const targetSkirmish = Math.min(1.0, Math.max(0, (intensity - 0.15) * 2.5)) * Math.max(0, 1.0 - (intensity - 0.6) * 2.5);
        const targetWar = Math.min(1.0, Math.max(0, (intensity - 0.45) * 2.5));
        const targetCrisis = Math.min(1.0, Math.max(0, (intensity - 0.8) * 5.0));

        const now = this.ctx.currentTime;
        if (this.stemCalmGain) this.stemCalmGain.gain.setTargetAtTime(targetCalm, now, 0.25);
        if (this.stemSkirmishGain) this.stemSkirmishGain.gain.setTargetAtTime(targetSkirmish, now, 0.25);
        if (this.stemWarGain) this.stemWarGain.gain.setTargetAtTime(targetWar, now, 0.25);
        if (this.stemCrisisGain) this.stemCrisisGain.gain.setTargetAtTime(targetCrisis, now, 0.25);

        // 5. Dynamic Master Filter Opening
        const theme = FACTION_THEMES[this.currentFaction] || FACTION_THEMES['Humans'];
        if (this.masterFilter) {
            const targetFilterFreq = theme.filterBaseCutoff + (theme.filterCrisisCutoff - theme.filterBaseCutoff) * Math.pow(intensity, 1.5);
            this.masterFilter.frequency.setTargetAtTime(targetFilterFreq, now, 0.3);
        }

        // 6. Update current intensity level enum
        if (intensity >= 0.85) this.currentIntensityLevel = 'Crisis';
        else if (intensity >= 0.55) this.currentIntensityLevel = 'War';
        else if (intensity >= 0.22) this.currentIntensityLevel = 'Skirmish';
        else this.currentIntensityLevel = 'Calm';
    }
}
