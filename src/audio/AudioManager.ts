import { zzfx, zzfxX } from './zzfx';
import { DynamicMusicEngine, type MusicIntensityLevel } from './DynamicMusicEngine';
import type { Game } from '../Game';
import { VoiceLimiter, pitchJitter, spatialGain, zzfxDuration } from './VoiceLimiter';
import {
    ProceduralAudioSynth,
    SYNTH_DURATIONS,
    classifyUnitAttackSound,
    computeStereoPan,
    type ConstructionSoundStyle,
    type ProceduralSoundEffect,
} from './ProceduralAudioSynth';

export type SoundType = 
    | 'hit' | 'shoot' | 'die' | 'build' | 'mine' | 'deposit' | 'alert' | 'heal' 
    | 'select_human' | 'select_orc' | 'select_undead' | 'select_nightelf'
    | 'spell_lightning' | 'spell_fire' | 'spell_frost' | 'spell_holy' | 'spell_necro' | 'spell_nature'
    | 'siren_red_alert' | 'ion_cannon_beam' | 'iron_curtain_activate' | 'chronosphere_warp' | 'void_rift_singularity'
    | 'spire_fire' | 'spire_frost' | 'spire_shock' | 'spire_earth' | 'spire_inferno' | 'spire_blizzard'
    | 'spire_tesla' | 'spire_volcano' | 'spire_cryo_venom' | 'spire_plasma' | 'spire_singularity'
    | 'morale_rally_horn' | 'morale_war_roar' | 'morale_shield_wall' | 'morale_routing'
    | 'age_up_fanfare' | 'wonder_under_attack';

export class AudioManager {
    public masterVolume: number = 1;
    public musicVolume: number = 1;
    public sfxVolume: number = 1;

    private readonly voices = new VoiceLimiter(12, 3, 0.08);
    private readonly listener = { x: 0, y: 0, scale: 1, viewW: 1920, viewH: 1080, set: false };
    public readonly synth = new ProceduralAudioSynth(() => zzfxX);
    
    // zzfx params for different sounds
    private readonly sounds: Record<SoundType, number[]> = {
        'hit': [1.5, .05, 150, .02, .02, .05, 1, 1.5, 0, 0, 0, 0, 0, 0, 0, 0, 0, .5, 0, .05], // sword clang / hit
        'shoot': [1, .05, 300, .01, .01, .05, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, .1], // arrow loose
        'die': [1.2, .1, 100, .05, .1, .2, 2, 2.5, 0, 0, 0, 0, 0, 0, 0, 0, 0, .7, 0, 0], // death groan/crumble
        'build': [1.5, .05, 400, .05, .1, .1, 0, .5, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0], // wood/stone hit
        'mine': [1, .05, 600, .01, .05, .01, 1, .5, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0], // clink
        'deposit': [1.5, .05, 800, .02, .1, .1, 0, .1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0], // coin chime
        'alert': [2, .05, 200, .1, .5, .1, 1, 3, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0], // system alert / horn
        'heal': [1.5, .1, 500, .05, .2, .2, 2, .5, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0], // magic chime
        
        // Faction Selection Sounds
        'select_human': [1.5, 0, 150, .05, .2, .1, 2, 0, 0, 0, 0, 0, .1, 0, 0, .5, 0, .8, 0, .2],
        'select_orc': [1.8, 0, 75, .08, .25, .15, 3, 2, 0, 0, 0, 0, .05, 0, 0, .6, 0, .6, 0, .3],
        'select_undead': [1.5, 0, 80, .1, .3, .2, 4, 3, 0, 0, 0, 0, 0, 0, 0, 0, 0, .9, 0, .5],
        'select_nightelf': [1.3, 0, 320, .04, .25, .18, 1, 0.5, 0, 0, 0, 0, .15, 0, 0, .3, 0, .9, 0, .1],

        // Hero Ability Acoustics
        'spell_lightning': [2.0, .05, 450, .02, .15, .35, 4, 4.2, -5, 10, 0, 0, 0, 0.5, 0, 0.8, 0, 0.8, 0.05, 0.1],
        'spell_fire': [2.2, .1, 95, .04, .3, .4, 3, 2.8, 0, 0, 0, 0, 0, 1.2, 0, 0.7, 0, 0.6, 0.1, 0.05],
        'spell_frost': [1.8, .05, 620, .08, .35, .25, 2, 1.2, 0, 0, 0, 0, 0.2, 0.3, 0, 0.4, 0, 0.95, 0.05, 0],
        'spell_holy': [2.0, .05, 380, .1, .4, .45, 1, 0.8, 0, 0, 0, 0, 0.3, 0.2, 0, 0.2, 0, 0.9, 0.1, 0],
        'spell_necro': [1.9, .1, 70, .08, .3, .35, 4, 3.5, -2, 0, 0, 0, 0, 0.8, 0, 0.9, 0, 0.75, 0.08, 0.1],
        'spell_nature': [1.8, .08, 220, .06, .28, .3, 2, 1.8, 0, 0, 0, 0, 0.1, 0.4, 0, 0.5, 0, 0.8, 0.05, 0.05],

        // Command & Conquer Superweapon Synthetics
        'siren_red_alert': [2.5, 0.1, 800, 0.4, 0.6, 0.4, 1, 1.5, 0, 0, 0, 0, 0.1, 0, 0, 0, 0, 0.9, 0.1, 0.2],
        'ion_cannon_beam': [3.0, 0.05, 120, 0.1, 0.8, 1.2, 3, 3.5, 0, 0, 0, 0, 0.2, 2.5, 0, 0.9, 0.1, 0.7, 0.1, 0.1],
        'iron_curtain_activate': [2.2, 0.1, 240, 0.05, 0.5, 0.6, 1, 0.8, 0, 0, 0, 0, 0.3, 0.5, 0, 0.4, 0, 0.85, 0.1, 0.05],
        'chronosphere_warp': [2.0, 0.08, 650, 0.02, 0.4, 0.7, 2, 2.2, 0, 0, 0, 0, 0.4, 0.6, 0, 0.5, 0, 0.9, 0.1, 0.1],
        'void_rift_singularity': [2.8, 0.1, 55, 0.15, 0.7, 1.1, 4, 4.0, -10, 0, 0, 0, 0.1, 1.8, 0, 0.85, 0.15, 0.6, 0.2, 0.15],

        // Iron & Aether Elemental & Fusion Spire Synthetics
        'spire_fire': [1.8, 0.05, 280, 0.02, 0.15, 0.25, 3, 1.8, 0, 0, 0, 0, 0, 0.8, 0, 0.6, 0, 0.7, 0.05, 0.05],
        'spire_frost': [1.6, 0.05, 550, 0.04, 0.2, 0.3, 2, 1.2, 0, 0, 0, 0, 0.1, 0.3, 0, 0.3, 0, 0.9, 0.05, 0],
        'spire_shock': [1.9, 0.03, 480, 0.02, 0.12, 0.28, 4, 3.5, -3, 8, 0, 0, 0, 0.5, 0, 0.7, 0, 0.75, 0.05, 0.08],
        'spire_earth': [2.0, 0.08, 140, 0.05, 0.25, 0.35, 1, 1.5, 0, 0, 0, 0, 0.1, 1.0, 0, 0.5, 0, 0.8, 0.08, 0.04],
        'spire_inferno': [2.2, 0.08, 110, 0.05, 0.35, 0.45, 3, 2.5, 0, 0, 0, 0, 0, 1.5, 0, 0.7, 0, 0.65, 0.1, 0.05],
        'spire_blizzard': [1.9, 0.05, 750, 0.08, 0.4, 0.3, 2, 1.0, 0, 0, 0, 0, 0.3, 0.2, 0, 0.3, 0, 0.95, 0.05, 0],
        'spire_tesla': [2.1, 0.04, 520, 0.02, 0.2, 0.35, 4, 4.5, -4, 15, 0, 0, 0, 0.7, 0, 0.85, 0, 0.8, 0.05, 0.1],
        'spire_volcano': [2.4, 0.1, 80, 0.1, 0.45, 0.6, 3, 3.0, 0, 0, 0, 0, 0.1, 2.0, 0, 0.75, 0.1, 0.6, 0.15, 0.08],
        'spire_cryo_venom': [1.8, 0.08, 380, 0.06, 0.3, 0.4, 2, 1.5, 0, 0, 0, 0, 0.2, 0.6, 0, 0.6, 0, 0.8, 0.08, 0.05],
        'spire_plasma': [2.0, 0.04, 600, 0.02, 0.25, 0.3, 1, 2.0, 0, 0, 0, 0, 0.15, 0.8, 0, 0.5, 0, 0.85, 0.05, 0.05],
        'spire_singularity': [2.5, 0.1, 60, 0.12, 0.5, 0.9, 4, 3.8, -8, 0, 0, 0, 0.2, 1.4, 0, 0.8, 0.1, 0.7, 0.15, 0.1],

        // Total War Morale & Tactical Formations
        'morale_rally_horn': [2.5, 0.1, 260, 0.15, 0.5, 0.8, 1, 0.5, 0, 0, 0, 0, 0.25, 0, 0, 0.1, 0, 0.95, 0.15, 0],
        'morale_war_roar': [2.4, 0.12, 90, 0.1, 0.4, 0.6, 3, 2.5, 0, 0, 0, 0, 0, 1.2, 0, 0.65, 0, 0.7, 0.1, 0.1],
        'morale_shield_wall': [2.0, 0.05, 200, 0.03, 0.2, 0.3, 1, 1.2, 0, 0, 0, 0, 0.1, 0.8, 0, 0.4, 0, 0.8, 0.05, 0.02],
        'morale_routing': [1.8, 0.08, 180, 0.1, 0.3, 0.4, 2, 1.5, -2, 0, 0, 0, 0, 0.5, 0, 0.5, 0, 0.7, 0.1, 0],

        // Age of Empires Dynastic Fanfare & Wonder Acoustics
        'age_up_fanfare': [2.2, 0.1, 440, 0.2, 0.6, 0.9, 1, 0.4, 0, 0, 0, 0, 0.3, 0, 0, 0.1, 0, 0.98, 0.2, 0],
        'wonder_under_attack': [2.5, 0.08, 350, 0.15, 0.5, 0.5, 1, 2.0, 0, 0, 0, 0, 0.15, 0, 0, 0.2, 0, 0.9, 0.1, 0.1]
    };

    /** Kept for callers; voice budgeting is time-based (see VoiceLimiter). */
    public updateFrame(_dt: number) { /* no-op */ }

    /** Listener = camera centre in world units, refreshed every frame by the game loop. */
    public setListener(x: number, y: number, scale: number, viewW: number, viewH: number) {
        this.listener.x = x; this.listener.y = y; this.listener.scale = scale;
        this.listener.viewW = viewW; this.listener.viewH = viewH; this.listener.set = true;
    }

    private computeSpatialMix(x: number, y: number, cameraX: number, cameraY: number): { gain: number; pan: number } {
        const L = this.listener;
        if (x === 0 && y === 0 && cameraX === 0 && cameraY === 0) {
            return { gain: this.masterVolume * this.sfxVolume, pan: 0 };
        }
        const dx = L.set ? x - L.x : x - cameraX;
        const dy = L.set ? y - L.y : y - cameraY;
        const scale = L.set ? L.scale : 1;
        const viewW = L.set ? L.viewW : 1920;
        const viewH = L.set ? L.viewH : 1080;
        const gain = spatialGain(dx, dy, scale, viewW, viewH) * this.masterVolume * this.sfxVolume;
        const pan = computeStereoPan(dx, scale, viewW);
        return { gain, pan };
    }

    public playProcedural(
        effect: ProceduralSoundEffect,
        x: number = 0,
        y: number = 0,
        cameraX: number = 0,
        cameraY: number = 0,
        pitchSpread: number = 0.08,
    ): boolean {
        const { gain: baseGain, pan } = this.computeSpatialMix(x, y, cameraX, cameraY);
        if (baseGain < 0.01) return false;

        const now = performance.now() / 1000;
        const duration = SYNTH_DURATIONS[effect] ?? 0.15;
        if (!this.voices.tryAcquire(effect, now, duration)) return false;

        const gain = baseGain * Math.max(0.5, 1 - this.voices.active(now) * 0.04);
        const pitch = pitchSpread > 0 ? pitchJitter(pitchSpread) : 1;
        return this.synth.play(effect, { gain, pan, pitch });
    }

    public playUnitAttack(
        unitType: number,
        isMelee: boolean,
        isExplosive: boolean,
        x: number,
        y: number,
        cameraX: number = 0,
        cameraY: number = 0,
    ): void {
        const style = classifyUnitAttackSound(unitType, isMelee, isExplosive);
        this.playProcedural(style, x, y, cameraX, cameraY, 0.09);
    }

    public playConstructionClick(
        kind: ConstructionSoundStyle,
        x: number = 0,
        y: number = 0,
        cameraX: number = 0,
        cameraY: number = 0,
    ): void {
        const spread = kind === 'build_complete' ? 0.02 : (kind === 'build_click_invalid' ? 0.03 : 0.07);
        this.playProcedural(kind, x, y, cameraX, cameraY, spread);
    }

    public playSpatial(type: SoundType, x: number, y: number, cameraX: number, cameraY: number) {
        if (type === 'hit') {
            this.playProcedural('melee_blade', x, y, cameraX, cameraY, 0.09);
            return;
        }
        if (type === 'shoot') {
            this.playProcedural('ranged_bow', x, y, cameraX, cameraY, 0.09);
            return;
        }
        if (type === 'build') {
            this.playProcedural('build_click_place', x, y, cameraX, cameraY, 0.07);
            return;
        }

        const soundDef = this.sounds[type];
        if (!soundDef) return;

        const { gain: baseGain } = this.computeSpatialMix(x, y, cameraX, cameraY);
        if (baseGain < 0.01) return; // Too far to hear

        const now = performance.now() / 1000;
        if (!this.voices.tryAcquire(type, now, zzfxDuration(soundDef))) return;

        // Soften the mix as more voices overlap to prevent clipping.
        const gain = baseGain * Math.max(0.5, 1 - this.voices.active(now) * 0.04);

        const params = [...soundDef];
        params[0] *= gain;
        params[2] *= pitchJitter(0.08);

        // Resume AudioContext if suspended (browser policy)
        if (zzfxX.state === 'suspended') {
            zzfxX.resume();
        }

        zzfx(...params);
    }

    public playHeroSpellSound(abilityName: string, x: number, y: number, cameraX: number, cameraY: number) {
        let soundType: SoundType = 'spell_holy';
        switch (abilityName) {
            case 'ChainLightning':
            case 'FeralSpirit':
                soundType = 'spell_lightning';
                break;
            case 'Fireball':
            case 'Meteor':
            case 'MeteorSwarm':
                soundType = 'spell_fire';
                break;
            case 'Blizzard':
            case 'FrostNova':
            case 'FrostArmor':
                soundType = 'spell_frost';
                break;
            case 'Smite':
            case 'Heal':
            case 'BattleCry':
            case 'Reinforce':
            case 'Resurrection':
            case 'MassTeleport':
                soundType = 'spell_holy';
                break;
            case 'DeathCoil':
            case 'AnimateDead':
            case 'DeathPact':
            case 'DeathAndDecay':
            case 'DarkRitual':
                soundType = 'spell_necro';
                break;
            case 'Overgrowth':
            case 'EntanglingRoots':
            case 'Earthquake':
            case 'Starfall':
                soundType = 'spell_nature';
                break;
        }
        this.playSpatial(soundType, x, y, cameraX, cameraY);
    }

    public playUnitSelectSound(faction: number, x: number, y: number, cameraX: number, cameraY: number) {
        const types: SoundType[] = ['select_human', 'select_orc', 'select_undead', 'select_nightelf'];
        const type = types[faction] || 'select_human';
        this.playSpatial(type, x, y, cameraX, cameraY);
    }

    public playSuperweaponSound(type: 'siren' | 'ion_cannon' | 'iron_curtain' | 'chronosphere' | 'void_rift', x: number, y: number, cameraX: number = 0, cameraY: number = 0) {
        const map: Record<string, SoundType> = {
            'siren': 'siren_red_alert',
            'ion_cannon': 'ion_cannon_beam',
            'iron_curtain': 'iron_curtain_activate',
            'chronosphere': 'chronosphere_warp',
            'void_rift': 'void_rift_singularity'
        };
        const sType = map[type] || 'alert';
        this.playSpatial(sType, x, y, cameraX, cameraY);
    }

    public playSpireSound(unitType: number, x: number, y: number, cameraX: number = 0, cameraY: number = 0) {
        const spireMap: Record<number, SoundType> = {
            200: 'spire_fire',
            201: 'spire_frost',
            202: 'spire_shock',
            203: 'spire_earth',
            204: 'spire_inferno',
            205: 'spire_blizzard',
            206: 'spire_tesla',
            207: 'spire_volcano',
            208: 'spire_cryo_venom',
            209: 'spire_plasma',
            210: 'spire_singularity'
        };
        const sType = spireMap[unitType] || 'shoot';
        this.playSpatial(sType, x, y, cameraX, cameraY);
    }

    public playMoraleSound(type: 'rally_horn' | 'war_roar' | 'shield_wall' | 'routing', x: number, y: number, cameraX: number = 0, cameraY: number = 0) {
        const mType: SoundType = type === 'rally_horn' ? 'morale_rally_horn' : (type === 'war_roar' ? 'morale_war_roar' : (type === 'shield_wall' ? 'morale_shield_wall' : 'morale_routing'));
        this.playSpatial(mType, x, y, cameraX, cameraY);
    }

    public playAgeUpFanfare() {
        if (zzfxX.state === 'suspended') zzfxX.resume();
        const soundDef = this.sounds['age_up_fanfare'];
        if (soundDef) {
            const params = [...soundDef];
            params[0] *= this.masterVolume * this.sfxVolume;
            zzfx(...params);
        }
    }

    public playAchievementChime(tier: 'bronze' | 'silver' | 'gold' | 'mythic' = 'gold') {
        const vol = this.masterVolume * this.sfxVolume;
        if (vol < 0.01) return;
        try {
            if (zzfxX.state === 'suspended') zzfxX.resume();
            const baseFreq = tier === 'mythic' ? 587 : tier === 'gold' ? 523 : tier === 'silver' ? 466 : 440;
            // Two-note rising crystalline chord for crisp milestone feedback
            zzfx(0.75 * vol, 0.02, baseFreq, 0.02, 0.14, 0.22, 0, 0.4, 0, 0, 0, 0, 0.05, 0, 0, 0, 0, 0.9, 0.04, 0);
            setTimeout(() => {
                try {
                    const topFreq = Math.round(baseFreq * 1.5);
                    zzfx(0.85 * vol, 0.02, topFreq, 0.02, 0.22, 0.34, 0, 0.35, 0, 0, 0, 0, 0.08, 0, 0, 0, 0, 0.92, 0.06, 0);
                } catch {
                    // Ignore audio failure in headless environments
                }
            }, 95);
        } catch {
            // Ignore audio failure in headless environments
        }
    }
    
    public playUIClick() {
        if (zzfxX.state === 'suspended') zzfxX.resume();
        zzfx(1 * this.masterVolume * this.sfxVolume, 0.05, 800, 0, 0.05, 0, 0, 0.1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0);
    }
    
    public playUIHover() {
        if (zzfxX.state === 'suspended') zzfxX.resume();
        zzfx(0.2 * this.masterVolume * this.sfxVolume, 0.01, 1200, 0, 0.02, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0);
    }

    // --- Dynamic Procedural Multi-Layer Music Engine ---
    public game?: Game;
    public musicEngine?: DynamicMusicEngine;

    constructor(game?: Game) {
        if (game) this.init(game);
    }

    public init(game: Game) {
        this.game = game;
        this.musicEngine = new DynamicMusicEngine(game);
    }

    public updateMusicVolume() {
        if (this.musicEngine) {
            this.musicEngine.updateVolume();
        }
    }

    public setCombatIntensity(_inCombat: boolean) {
        // Maintained for backward compatibility; DynamicMusicEngine automatically computes continuous intensity
    }

    public updateMusic(dt: number) {
        if (this.game && !this.musicEngine) {
            this.init(this.game);
        }
        if (this.musicEngine) {
            this.musicEngine.update(dt, this.game!);
        }
    }

    public startAmbientMusic() {
        if (this.game && !this.musicEngine) {
            this.init(this.game);
        }
        if (this.musicEngine && !this.musicEngine.isRunning) {
            this.musicEngine.start();
        }
    }

    public toggleMusicMute(): boolean {
        if (this.musicEngine) {
            return this.musicEngine.toggleMute();
        }
        return false;
    }

    public get combatIntensity(): number {
        return this.musicEngine ? this.musicEngine.combatIntensity : 0;
    }

    public get currentIntensityLevel(): MusicIntensityLevel {
        return this.musicEngine ? this.musicEngine.currentIntensityLevel : 'Calm';
    }

    public get isMusicMuted(): boolean {
        return this.musicEngine ? this.musicEngine.isMuted : false;
    }
}

