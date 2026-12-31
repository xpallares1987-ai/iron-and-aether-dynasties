import type { CodexFactionId } from '../codex/CodexCatalog';

let sharedCodexAudioContext: AudioContext | null = null;

function getDefaultAudioContext(): AudioContext | null {
    if (sharedCodexAudioContext) return sharedCodexAudioContext;
    if (typeof window === 'undefined') return null;
    const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    try {
        sharedCodexAudioContext = new AudioCtx();
        return sharedCodexAudioContext;
    } catch {
        return null;
    }
}

export const CODEX_AUDIO_MUTED_KEY = 'rts_codex_audio_muted';

export type CodexPageTurnVariant = 'forward' | 'back' | 'subtab';

export type CodexVoiceCueCategory =
    | 'faction'
    | 'unit'
    | 'artifact'
    | 'artifact_legendary'
    | 'artifact_sealed'
    | 'bookmarks'
    | 'lore_reveal';

export interface CodexAudioVolumeSource {
    masterVolume?: number;
    sfxVolume?: number;
    musicVolume?: number;
}

export interface CodexAudioEngineOptions {
    volumeSource?: () => CodexAudioVolumeSource;
    contextProvider?: () => AudioContext | null;
    speechProvider?: () => SpeechSynthesis | null;
}

export interface CodexVoiceCueEvent {
    phrase: string;
    category: CodexVoiceCueCategory;
    factionId?: CodexFactionId | 'Neutral';
}

interface AmbientNodes {
    masterGain: GainNode;
    filter: BiquadFilterNode;
    lfo: OscillatorNode;
    lfoGain: GainNode;
    oscillators: OscillatorNode[];
    chimeTimer: ReturnType<typeof setInterval> | null;
}

// D Dorian mystical harp / library chime notes (Hz)
const LIBRARY_CHIME_NOTES = [293.66, 329.63, 349.23, 440.0, 493.88, 523.25, 587.33, 659.25];

function readMutedPreference(): boolean {
    try {
        if (typeof localStorage === 'undefined') return false;
        return localStorage.getItem(CODEX_AUDIO_MUTED_KEY) === 'true';
    } catch {
        return false;
    }
}

function writeMutedPreference(muted: boolean): void {
    try {
        if (typeof localStorage === 'undefined') return;
        localStorage.setItem(CODEX_AUDIO_MUTED_KEY, muted ? 'true' : 'false');
    } catch {
        // Ignore storage errors in restricted environments.
    }
}

/**
 * Formats a concise, evocative archivist spoken cue for a Codex entry.
 */
export function buildCodexVoicePhrase(
    title: string,
    category: CodexVoiceCueCategory,
): string {
    const clean = title.trim();
    switch (category) {
        case 'faction':
            return clean ? `Chronicle of ${clean}.` : 'Faction chronicle.';
        case 'unit':
            return clean ? `Dossier: ${clean}.` : 'Unit dossier.';
        case 'artifact_legendary':
            return clean ? `Legendary relic: ${clean}.` : 'Legendary relic.';
        case 'artifact':
            return clean ? `Relic archive: ${clean}.` : 'Mythical relic.';
        case 'artifact_sealed':
            return 'A sealed relic awaits discovery.';
        case 'bookmarks':
            return 'Saved archives.';
        case 'lore_reveal':
            return clean ? clean : 'Unveiling ancient lore.';
    }
}

/**
 * Returns faction-tailored pitch and speaking rate for Web Speech archivist cues.
 */
export function getCodexVoiceProfile(
    category: CodexVoiceCueCategory,
    factionId?: CodexFactionId | 'Neutral',
): { pitch: number; rate: number } {
    if (category === 'artifact_sealed') {
        return { pitch: 0.78, rate: 0.9 };
    }
    if (category === 'artifact_legendary') {
        return { pitch: 0.92, rate: 0.94 };
    }
    switch (factionId) {
        case 'Undead':
            return { pitch: 0.76, rate: 0.88 };
        case 'Orcs':
            return { pitch: 0.72, rate: 0.92 };
        case 'NightElves':
            return { pitch: 1.12, rate: 0.98 };
        case 'Humans':
        default:
            return { pitch: 0.96, rate: 0.98 };
    }
}

/**
 * Procedural Web Audio & Archivist Voice Soundscape Engine for the Codex & Lore Library.
 * Synthesizes:
 * - Warm candlelit fantasy library ambient drone + periodic crystalline harp chimes
 * - Leather tome open/close foley and realistic filtered parchment page-turn sweeps
 * - Formant-filtered whisper/archivist breath cues layered with optional Web Speech narration
 * - Legendary/sealed relic chimes, bookmark wax-seal cues, and animated lore reveal swells
 */
export class CodexAudioEngine {
    private readonly getVolumes: () => CodexAudioVolumeSource;
    private readonly getContext: () => AudioContext | null;
    private readonly getSpeech: () => SpeechSynthesis | null;
    private readonly noiseBuffers = new WeakMap<AudioContext, AudioBuffer>();

    private muted: boolean;
    private ambientNodes: AmbientNodes | null = null;
    private ambientActive = false;
    private chimeStep = 0;
    private lastVoiceCueAt = 0;

    /** Observable state for diagnostics and unit tests */
    public lastVoiceCue: CodexVoiceCueEvent | null = null;
    public pageTurnCount = 0;
    public artifactChimeCount = 0;
    public bookmarkCueCount = 0;

    constructor(options: CodexAudioEngineOptions = {}) {
        this.getVolumes = options.volumeSource ?? (() => ({ masterVolume: 1, sfxVolume: 1, musicVolume: 1 }));
        this.getContext = options.contextProvider ?? getDefaultAudioContext;
        this.getSpeech =
            options.speechProvider ??
            (() => (typeof window !== 'undefined' && 'speechSynthesis' in window ? window.speechSynthesis : null));
        this.muted = readMutedPreference();
    }

    public isMuted(): boolean {
        return this.muted;
    }

    public isAmbientActive(): boolean {
        return this.ambientActive;
    }

    public setMuted(muted: boolean): void {
        this.muted = muted;
        writeMutedPreference(muted);
        if (muted) {
            this.cancelSpeech();
            this.stopAmbient();
        }
    }

    public toggleMute(restartAmbientIfOpen = false): boolean {
        const nextMuted = !this.muted;
        this.setMuted(nextMuted);
        if (!nextMuted && restartAmbientIfOpen) {
            this.startAmbient();
            this.playPageTurn('subtab');
        }
        return this.muted;
    }

    private resolveSfxGain(): number {
        if (this.muted) return 0;
        const v = this.getVolumes();
        const master = typeof v.masterVolume === 'number' ? v.masterVolume : 1;
        const sfx = typeof v.sfxVolume === 'number' ? v.sfxVolume : 1;
        return Math.max(0, Math.min(1, master * sfx));
    }

    private resolveAmbientGain(): number {
        if (this.muted) return 0;
        const v = this.getVolumes();
        const master = typeof v.masterVolume === 'number' ? v.masterVolume : 1;
        const music = typeof v.musicVolume === 'number' ? v.musicVolume : 1;
        return Math.max(0, Math.min(1, master * music));
    }

    private acquireContext(): AudioContext | null {
        try {
            const ctx = this.getContext();
            if (!ctx || typeof ctx.createGain !== 'function') return null;
            if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
                void ctx.resume().catch(() => {});
            }
            return ctx;
        } catch {
            return null;
        }
    }

    private getNoiseBuffer(ctx: AudioContext): AudioBuffer | null {
        const cached = this.noiseBuffers.get(ctx);
        if (cached) return cached;
        if (typeof ctx.createBuffer !== 'function') return null;
        const sampleRate = ctx.sampleRate || 44100;
        const length = Math.floor(sampleRate * 1.2);
        const buffer = ctx.createBuffer(1, length, sampleRate);
        const data = buffer.getChannelData(0);
        // Slightly pink-weighted noise for warm parchment texture
        let b0 = 0;
        let b1 = 0;
        for (let i = 0; i < length; i++) {
            const white = Math.random() * 2 - 1;
            b0 = 0.96 * b0 + white * 0.08;
            b1 = 0.72 * b1 + white * 0.25;
            data[i] = Math.max(-1, Math.min(1, b0 + b1 + white * 0.35));
        }
        this.noiseBuffers.set(ctx, buffer);
        return buffer;
    }

    // ==========================================
    // 1. FANTASY LIBRARY AMBIENT SOUNDSCAPE
    // ==========================================

    public startAmbient(): void {
        if (this.muted) {
            this.ambientActive = false;
            return;
        }
        if (this.ambientActive) return;
        this.ambientActive = true;

        const gainScale = this.resolveAmbientGain();
        if (gainScale < 0.01) return;

        const ctx = this.acquireContext();
        if (!ctx) return;

        try {
            const now = ctx.currentTime;
            const masterGain = ctx.createGain();
            masterGain.gain.setValueAtTime(0.0001, now);
            masterGain.gain.linearRampToValueAtTime(0.055 * gainScale, now + 0.85);
            masterGain.connect(ctx.destination);

            const filter = ctx.createBiquadFilter();
            filter.type = 'lowpass';
            filter.frequency.setValueAtTime(360, now);
            filter.Q.setValueAtTime(1.2, now);
            filter.connect(masterGain);

            // Slow breathing LFO on the filter cutoff for organic candlelit warmth
            const lfo = ctx.createOscillator();
            lfo.type = 'sine';
            lfo.frequency.setValueAtTime(0.14, now);
            const lfoGain = ctx.createGain();
            lfoGain.gain.setValueAtTime(120, now);
            lfo.connect(lfoGain);
            lfoGain.connect(filter.frequency);
            lfo.start(now);

            // Mystical D Dorian open-fifth arcane drone (D2, A2, E3)
            const freqs: Array<{ freq: number; wave: OscillatorType; detune: number; amp: number }> = [
                { freq: 73.42, wave: 'sine', detune: -3, amp: 0.55 },
                { freq: 110.0, wave: 'triangle', detune: 4, amp: 0.28 },
                { freq: 164.81, wave: 'sine', detune: -2, amp: 0.17 },
            ];

            const oscillators: OscillatorNode[] = [];
            for (const voice of freqs) {
                const osc = ctx.createOscillator();
                osc.type = voice.wave;
                osc.frequency.setValueAtTime(voice.freq, now);
                osc.detune.setValueAtTime(voice.detune, now);

                const vGain = ctx.createGain();
                vGain.gain.setValueAtTime(voice.amp, now);
                osc.connect(vGain);
                vGain.connect(filter);
                osc.start(now);
                oscillators.push(osc);
            }

            const chimeTimer = setInterval(() => {
                if (!this.ambientActive || this.muted) return;
                this.playAmbientLibraryPluck();
            }, 4200);

            this.ambientNodes = {
                masterGain,
                filter,
                lfo,
                lfoGain,
                oscillators,
                chimeTimer,
            };
        } catch {
            // Keep ambientActive flag cleanly tracked even if Web Audio nodes fail.
        }
    }

    public stopAmbient(): void {
        this.ambientActive = false;
        const nodes = this.ambientNodes;
        this.ambientNodes = null;
        if (!nodes) return;

        if (nodes.chimeTimer !== null) {
            clearInterval(nodes.chimeTimer);
        }

        try {
            const ctx = this.getContext();
            const now = ctx ? ctx.currentTime : 0;
            if (ctx) {
                nodes.masterGain.gain.cancelScheduledValues(now);
                nodes.masterGain.gain.setValueAtTime(Math.max(0.0001, nodes.masterGain.gain.value), now);
                nodes.masterGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.32);
            }
            const stopAt = now + 0.35;
            for (const osc of nodes.oscillators) {
                try {
                    osc.stop(stopAt);
                } catch {
                    // Already stopped
                }
            }
            try {
                nodes.lfo.stop(stopAt);
            } catch {
                // Already stopped
            }
        } catch {
            // Ignore audio teardown issues.
        }
    }

    private playAmbientLibraryPluck(): void {
        const gainScale = this.resolveAmbientGain();
        if (gainScale < 0.01) return;
        const ctx = this.acquireContext();
        if (!ctx) return;

        try {
            const now = ctx.currentTime;
            const noteIdx = (this.chimeStep * 3 + 1) % LIBRARY_CHIME_NOTES.length;
            const secondIdx = (noteIdx + 2) % LIBRARY_CHIME_NOTES.length;
            this.chimeStep++;

            const notes = [LIBRARY_CHIME_NOTES[noteIdx], LIBRARY_CHIME_NOTES[secondIdx]];
            notes.forEach((freq, i) => {
                const start = now + i * 0.22;
                const osc = ctx.createOscillator();
                osc.type = 'sine';
                osc.frequency.setValueAtTime(freq, start);

                const harmonic = ctx.createOscillator();
                harmonic.type = 'triangle';
                harmonic.frequency.setValueAtTime(freq * 2, start);

                const env = ctx.createGain();
                env.gain.setValueAtTime(0.0001, start);
                env.gain.linearRampToValueAtTime(0.022 * gainScale, start + 0.03);
                env.gain.exponentialRampToValueAtTime(0.0001, start + 1.6);

                const hGain = ctx.createGain();
                hGain.gain.setValueAtTime(0.18, start);

                const outNode = this.connectOptionalPan(ctx, env, (i === 0 ? -0.35 : 0.35));
                osc.connect(env);
                harmonic.connect(hGain);
                hGain.connect(env);
                outNode.connect(ctx.destination);

                osc.start(start);
                harmonic.start(start);
                osc.stop(start + 1.65);
                harmonic.stop(start + 1.65);
            });
        } catch {
            // Ignore intermittent Web Audio scheduling failures.
        }
    }

    // ==========================================
    // 2. TOME FOLEY & PARCHMENT PAGE-TURNING CUES
    // ==========================================

    public playBookOpen(): void {
        const gain = this.resolveSfxGain();
        if (gain < 0.01) return;
        const ctx = this.acquireContext();
        if (!ctx) return;

        try {
            const now = ctx.currentTime;
            // Warm leather cover thump
            const thump = ctx.createOscillator();
            thump.type = 'sine';
            thump.frequency.setValueAtTime(108, now);
            thump.frequency.exponentialRampToValueAtTime(44, now + 0.16);
            const tEnv = ctx.createGain();
            tEnv.gain.setValueAtTime(0.0001, now);
            tEnv.gain.linearRampToValueAtTime(0.16 * gain, now + 0.015);
            tEnv.gain.exponentialRampToValueAtTime(0.0001, now + 0.2);
            thump.connect(tEnv);
            tEnv.connect(ctx.destination);
            thump.start(now);
            thump.stop(now + 0.22);

            // Opening parchment rush
            this.scheduleParchmentSweep(ctx, now + 0.04, 0.26, 950, 2600, 0.12 * gain, -0.2, 0.2);

            // Rising D-A-D arcane library greeting chord
            const chord = [293.66, 440.0, 587.33];
            chord.forEach((freq, idx) => {
                const t0 = now + 0.07 + idx * 0.065;
                const osc = ctx.createOscillator();
                osc.type = 'sine';
                osc.frequency.setValueAtTime(freq, t0);
                const env = ctx.createGain();
                env.gain.setValueAtTime(0.0001, t0);
                env.gain.linearRampToValueAtTime(0.05 * gain, t0 + 0.03);
                env.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.65);
                osc.connect(env);
                env.connect(ctx.destination);
                osc.start(t0);
                osc.stop(t0 + 0.7);
            });
        } catch {
            // Ignore Web Audio errors.
        }
    }

    public playBookClose(): void {
        this.cancelSpeech();
        const gain = this.resolveSfxGain();
        if (gain < 0.01) return;
        const ctx = this.acquireContext();
        if (!ctx) return;

        try {
            const now = ctx.currentTime;
            this.scheduleParchmentSweep(ctx, now, 0.14, 2100, 720, 0.09 * gain, 0.15, -0.15);

            const thud = ctx.createOscillator();
            thud.type = 'triangle';
            thud.frequency.setValueAtTime(120, now + 0.06);
            thud.frequency.exponentialRampToValueAtTime(48, now + 0.22);
            const env = ctx.createGain();
            env.gain.setValueAtTime(0.0001, now + 0.06);
            env.gain.linearRampToValueAtTime(0.18 * gain, now + 0.075);
            env.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);
            thud.connect(env);
            env.connect(ctx.destination);
            thud.start(now + 0.06);
            thud.stop(now + 0.26);
        } catch {
            // Ignore Web Audio errors.
        }
    }

    public playPageTurn(variant: CodexPageTurnVariant = 'forward'): void {
        if (this.muted) return;
        this.pageTurnCount++;

        const gain = this.resolveSfxGain();
        if (gain < 0.01) return;
        const ctx = this.acquireContext();
        if (!ctx) return;

        try {
            const now = ctx.currentTime;
            if (variant === 'subtab') {
                // Lighter, crisp vellum leaf flip
                this.scheduleParchmentSweep(ctx, now, 0.14, 1500, 3100, 0.09 * gain, -0.15, 0.15);
            } else if (variant === 'back') {
                this.scheduleParchmentSweep(ctx, now, 0.2, 2600, 1100, 0.12 * gain, 0.28, -0.28);
            } else {
                // Rich two-stage heavy folio page turn (lift + settle)
                this.scheduleParchmentSweep(ctx, now, 0.12, 1100, 2900, 0.11 * gain, -0.28, 0.05);
                this.scheduleParchmentSweep(ctx, now + 0.09, 0.14, 2400, 950, 0.085 * gain, 0.05, 0.28);
            }
        } catch {
            // Ignore Web Audio errors.
        }
    }

    private scheduleParchmentSweep(
        ctx: AudioContext,
        startTime: number,
        duration: number,
        startFreq: number,
        endFreq: number,
        peakGain: number,
        startPan: number,
        endPan: number,
    ): void {
        const buffer = this.getNoiseBuffer(ctx);
        if (!buffer) return;

        const src = ctx.createBufferSource();
        src.buffer = buffer;
        src.playbackRate.setValueAtTime(0.92 + Math.random() * 0.16, startTime);

        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.Q.setValueAtTime(1.8, startTime);
        bp.frequency.setValueAtTime(startFreq, startTime);
        bp.frequency.exponentialRampToValueAtTime(Math.max(200, endFreq), startTime + duration);

        const env = ctx.createGain();
        env.gain.setValueAtTime(0.0001, startTime);
        env.gain.linearRampToValueAtTime(peakGain, startTime + duration * 0.35);
        env.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

        src.connect(bp);
        bp.connect(env);

        if (typeof ctx.createStereoPanner === 'function') {
            const panner = ctx.createStereoPanner();
            panner.pan.setValueAtTime(startPan, startTime);
            panner.pan.linearRampToValueAtTime(endPan, startTime + duration);
            env.connect(panner);
            panner.connect(ctx.destination);
        } else {
            env.connect(ctx.destination);
        }

        src.start(startTime, Math.random() * 0.4, duration + 0.03);
    }

    // ==========================================
    // 3. VOICE PAGE-TURNING & WHISPER CUES
    // ==========================================

    public playVoicePageCue(
        title: string,
        category: CodexVoiceCueCategory,
        factionId?: CodexFactionId | 'Neutral',
    ): void {
        if (this.muted) return;

        const phrase = buildCodexVoicePhrase(title, category);
        this.lastVoiceCue = { phrase, category, factionId };

        // Layer 1: Atmospheric formant-filtered archivist whisper breath (always available via Web Audio)
        this.playFormantWhisperCue(category, factionId);

        // Layer 2: Subtle spoken archivist cue via Web Speech API (throttled & auto-cancelled)
        const now = Date.now();
        if (now - this.lastVoiceCueAt < 260) return;
        this.lastVoiceCueAt = now;

        const speech = this.getSpeech();
        if (!speech || typeof SpeechSynthesisUtterance === 'undefined') return;

        const gain = this.resolveSfxGain();
        if (gain < 0.01) return;

        try {
            speech.cancel();
            const utterance = new SpeechSynthesisUtterance(phrase);
            const profile = getCodexVoiceProfile(category, factionId);
            utterance.pitch = profile.pitch;
            utterance.rate = profile.rate;
            utterance.volume = Math.min(0.68, 0.55 * gain);

            const voices = typeof speech.getVoices === 'function' ? speech.getVoices() : [];
            const preferred =
                voices.find((v) => v.lang.startsWith('en') && /uk|gb|daniel|arthur|serena|martha/i.test(v.name)) ||
                voices.find((v) => v.lang.startsWith('en')) ||
                voices[0];
            if (preferred) {
                utterance.voice = preferred;
            }
            speech.speak(utterance);
        } catch {
            // Ignore speech synthesis restrictions in headless/autoplay-blocked contexts.
        }
    }

    public cancelSpeech(): void {
        try {
            const speech = this.getSpeech();
            if (speech && typeof speech.cancel === 'function') {
                speech.cancel();
            }
        } catch {
            // Ignore speech cancellation errors.
        }
    }

    private playFormantWhisperCue(
        category: CodexVoiceCueCategory,
        factionId?: CodexFactionId | 'Neutral',
    ): void {
        const gain = this.resolveSfxGain();
        if (gain < 0.01) return;
        const ctx = this.acquireContext();
        if (!ctx) return;

        const buffer = this.getNoiseBuffer(ctx);
        if (!buffer) return;

        try {
            const now = ctx.currentTime + 0.05;
            const duration = 0.34;
            const src = ctx.createBufferSource();
            src.buffer = buffer;

            // Dual vocal formant filters ("ah / eh" whispered archivist resonance)
            const f1Start = factionId === 'Undead' || category === 'artifact_sealed' ? 380 : 520;
            const f2Start = factionId === 'NightElves' || category === 'artifact_legendary' ? 1950 : 1580;

            const f1 = ctx.createBiquadFilter();
            f1.type = 'bandpass';
            f1.Q.setValueAtTime(5.5, now);
            f1.frequency.setValueAtTime(f1Start, now);
            f1.frequency.linearRampToValueAtTime(f1Start * 1.18, now + duration);

            const f2 = ctx.createBiquadFilter();
            f2.type = 'bandpass';
            f2.Q.setValueAtTime(6.5, now);
            f2.frequency.setValueAtTime(f2Start, now);
            f2.frequency.linearRampToValueAtTime(f2Start * 0.88, now + duration);

            const env = ctx.createGain();
            env.gain.setValueAtTime(0.0001, now);
            env.gain.linearRampToValueAtTime(0.055 * gain, now + 0.09);
            env.gain.exponentialRampToValueAtTime(0.0001, now + duration);

            src.connect(f1);
            src.connect(f2);
            f1.connect(env);
            f2.connect(env);
            env.connect(ctx.destination);

            src.start(now, Math.random() * 0.3, duration + 0.04);
        } catch {
            // Ignore audio errors.
        }
    }

    // ==========================================
    // 4. RELIC CHIMES, BOOKMARKS & LORE REVEAL
    // ==========================================

    public playArtifactChime(isLegendary: boolean, discovered: boolean): void {
        if (this.muted) return;
        this.artifactChimeCount++;

        const gain = this.resolveSfxGain();
        if (gain < 0.01) return;
        const ctx = this.acquireContext();
        if (!ctx) return;

        try {
            const now = ctx.currentTime;
            if (!discovered) {
                // Sealed relic: muted ancient stone seal resonance
                const osc = ctx.createOscillator();
                osc.type = 'triangle';
                osc.frequency.setValueAtTime(165, now);
                osc.frequency.exponentialRampToValueAtTime(112, now + 0.28);
                const env = ctx.createGain();
                env.gain.setValueAtTime(0.0001, now);
                env.gain.linearRampToValueAtTime(0.08 * gain, now + 0.02);
                env.gain.exponentialRampToValueAtTime(0.0001, now + 0.32);
                osc.connect(env);
                env.connect(ctx.destination);
                osc.start(now);
                osc.stop(now + 0.35);
                return;
            }

            const notes = isLegendary
                ? [587.33, 739.99, 880.0, 1174.66] // D5 - F#5 - A5 - D6 radiant shimmer
                : [440.0, 659.25]; // A4 - E5 warm chime

            notes.forEach((freq, idx) => {
                const start = now + idx * 0.055;
                const osc = ctx.createOscillator();
                osc.type = 'sine';
                osc.frequency.setValueAtTime(freq, start);

                const overtone = ctx.createOscillator();
                overtone.type = 'triangle';
                overtone.frequency.setValueAtTime(freq * 2.005, start);

                const oGain = ctx.createGain();
                oGain.gain.setValueAtTime(0.22, start);

                const env = ctx.createGain();
                env.gain.setValueAtTime(0.0001, start);
                env.gain.linearRampToValueAtTime((isLegendary ? 0.075 : 0.06) * gain, start + 0.015);
                env.gain.exponentialRampToValueAtTime(0.0001, start + (isLegendary ? 0.85 : 0.5));

                const pan = notes.length > 2 ? (idx - 1.5) * 0.22 : 0;
                const out = this.connectOptionalPan(ctx, env, pan);
                osc.connect(env);
                overtone.connect(oGain);
                oGain.connect(env);
                out.connect(ctx.destination);

                osc.start(start);
                overtone.start(start);
                osc.stop(start + 0.9);
                overtone.stop(start + 0.9);
            });
        } catch {
            // Ignore Web Audio errors.
        }
    }

    public playBookmarkCue(saved: boolean): void {
        if (this.muted) return;
        this.bookmarkCueCount++;

        const gain = this.resolveSfxGain();
        if (gain < 0.01) return;
        const ctx = this.acquireContext();
        if (!ctx) return;

        try {
            const now = ctx.currentTime;
            const pair = saved ? [659.25, 987.77] : [783.99, 587.33];
            pair.forEach((freq, idx) => {
                const t0 = now + idx * 0.055;
                const osc = ctx.createOscillator();
                osc.type = 'sine';
                osc.frequency.setValueAtTime(freq, t0);
                const env = ctx.createGain();
                env.gain.setValueAtTime(0.0001, t0);
                env.gain.linearRampToValueAtTime(0.07 * gain, t0 + 0.01);
                env.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.24);
                osc.connect(env);
                env.connect(ctx.destination);
                osc.start(t0);
                osc.stop(t0 + 0.26);
            });
        } catch {
            // Ignore Web Audio errors.
        }
    }

    public playLoreRevealCue(): void {
        if (this.muted) return;
        const gain = this.resolveSfxGain();
        if (gain < 0.01) return;
        const ctx = this.acquireContext();
        if (!ctx) return;

        try {
            const now = ctx.currentTime;
            this.scheduleParchmentSweep(ctx, now, 0.24, 900, 2500, 0.08 * gain, -0.22, 0.22);
            const swellNotes = [293.66, 349.23, 440.0, 587.33];
            swellNotes.forEach((freq, idx) => {
                const t0 = now + 0.04 + idx * 0.075;
                const osc = ctx.createOscillator();
                osc.type = 'sine';
                osc.frequency.setValueAtTime(freq, t0);
                const env = ctx.createGain();
                env.gain.setValueAtTime(0.0001, t0);
                env.gain.linearRampToValueAtTime(0.048 * gain, t0 + 0.04);
                env.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.72);
                osc.connect(env);
                env.connect(ctx.destination);
                osc.start(t0);
                osc.stop(t0 + 0.76);
            });
        } catch {
            // Ignore Web Audio errors.
        }
    }

    public destroy(): void {
        this.cancelSpeech();
        this.stopAmbient();
    }

    private connectOptionalPan(ctx: AudioContext, source: AudioNode, pan: number): AudioNode {
        if (typeof ctx.createStereoPanner === 'function') {
            const panner = ctx.createStereoPanner();
            panner.pan.setValueAtTime(Math.max(-1, Math.min(1, pan)), ctx.currentTime);
            source.connect(panner);
            return panner;
        }
        return source;
    }
}
