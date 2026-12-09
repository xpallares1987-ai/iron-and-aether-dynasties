import type { Game } from '../../Game';

export class SettingsModal {
    private game: Game;
    private modal: HTMLElement | null;
    private settingsBtn: HTMLElement | null;
    private pauseSettingsBtn: HTMLElement | null;
    private spectatorSettingsBtn: HTMLElement | null;
    private closeBtn: HTMLElement | null;
    private fpsCounter: HTMLElement | null;

    public showFps: boolean = false;
    private isFullscreen: boolean = false;

    constructor(game: Game, fpsCounter?: HTMLElement) {
        this.game = game;
        this.fpsCounter = fpsCounter || document.getElementById('fps-counter');
        this.modal = document.getElementById('settings-modal');
        this.settingsBtn = document.getElementById('settings-btn');
        this.pauseSettingsBtn = document.getElementById('pause-settings-btn');
        this.spectatorSettingsBtn = document.getElementById('spectator-settings-btn');
        this.closeBtn = document.getElementById('settings-close-btn');

        this.init();
    }

    private init(): void {
        const savedSettings = JSON.parse(localStorage.getItem('rts_settings') || '{}');
        this.showFps = savedSettings.showFps ?? false;

        this.loadSettings(savedSettings);

        if (this.settingsBtn) {
            this.settingsBtn.addEventListener('click', () => this.open());
        }
        if (this.spectatorSettingsBtn) {
            this.spectatorSettingsBtn.addEventListener('click', () => this.open());
        }
        if (this.pauseSettingsBtn) {
            this.pauseSettingsBtn.addEventListener('click', () => this.open());
            this.pauseSettingsBtn.addEventListener('mouseenter', () => this.game.audio.playUIHover());
        }
        if (this.closeBtn) {
            this.closeBtn.addEventListener('click', () => this.close());
            this.closeBtn.addEventListener('mouseenter', () => this.game.audio.playUIHover());
        }

        this.initSliders();
        this.initToggles();
    }

    private loadSettings(s: any): void {
        this.game.audio.masterVolume = (s.masterVolume ?? 100) / 100;
        this.game.audio.musicVolume = (s.musicVolume ?? 100) / 100;
        this.game.audio.sfxVolume = (s.sfxVolume ?? 100) / 100;
        this.game.voice.volume = (s.voiceVolume ?? 100) / 100;
        this.game.voice.enabled = s.voiceEnabled ?? true;
        this.game.audio.updateMusicVolume();

        const setVal = (id: string, v: number) => {
            const el = document.getElementById(id) as HTMLInputElement | null;
            if (el) el.value = String(v);
        };
        const setText = (id: string, text: string) => {
            const el = document.getElementById(id);
            if (el) el.textContent = text;
        };

        setVal('master-volume', s.masterVolume ?? 100);
        setVal('music-volume', s.musicVolume ?? 100);
        setVal('sfx-volume', s.sfxVolume ?? 100);
        setVal('voice-volume', s.voiceVolume ?? 100);

        setText('master-volume-val', `${s.masterVolume ?? 100}%`);
        setText('music-volume-val', `${s.musicVolume ?? 100}%`);
        setText('sfx-volume-val', `${s.sfxVolume ?? 100}%`);
        setText('voice-volume-val', `${s.voiceVolume ?? 100}%`);

        const voiceToggle = document.getElementById('voice-toggle');
        if (voiceToggle) {
            voiceToggle.textContent = this.game.voice.enabled ? 'Enabled' : 'Muted';
            voiceToggle.style.backgroundColor = this.game.voice.enabled ? '#15803d' : '#b91c1c';
        }

        const fpsToggle = document.getElementById('fps-toggle');
        if (fpsToggle) {
            fpsToggle.textContent = this.showFps ? 'On' : 'Off';
            fpsToggle.style.backgroundColor = this.showFps ? '#15803d' : '#b91c1c';
            if (this.showFps && this.fpsCounter) this.fpsCounter.classList.add('visible');
        }
    }

    private initSliders(): void {
        const wireSlider = (id: string, valId: string, onChange: (v: number) => void) => {
            const slider = document.getElementById(id) as HTMLInputElement | null;
            const valSpan = document.getElementById(valId);
            if (!slider) return;
            slider.addEventListener('input', () => {
                const v = parseInt(slider.value);
                if (valSpan) valSpan.textContent = `${v}%`;
                onChange(v);
            });
        };

        wireSlider('master-volume', 'master-volume-val', (v) => {
            this.game.audio.masterVolume = v / 100;
            this.game.audio.updateMusicVolume();
        });
        wireSlider('music-volume', 'music-volume-val', (v) => {
            this.game.audio.musicVolume = v / 100;
            this.game.audio.updateMusicVolume();
        });
        wireSlider('sfx-volume', 'sfx-volume-val', (v) => {
            this.game.audio.sfxVolume = v / 100;
        });
        wireSlider('voice-volume', 'voice-volume-val', (v) => {
            this.game.voice.volume = v / 100;
        });
    }

    private initToggles(): void {
        const voiceToggle = document.getElementById('voice-toggle');
        if (voiceToggle) {
            voiceToggle.addEventListener('click', () => {
                this.game.audio.playUIClick();
                this.game.voice.enabled = !this.game.voice.enabled;
                voiceToggle.textContent = this.game.voice.enabled ? 'Enabled' : 'Muted';
                voiceToggle.style.backgroundColor = this.game.voice.enabled ? '#15803d' : '#b91c1c';
                this.saveSettings();
            });
        }

        const fullscreenToggle = document.getElementById('fullscreen-toggle');
        if (fullscreenToggle) {
            fullscreenToggle.addEventListener('click', () => {
                this.game.audio.playUIClick();
                if (!document.fullscreenElement) {
                    document.documentElement.requestFullscreen();
                    fullscreenToggle.textContent = 'On';
                    fullscreenToggle.style.backgroundColor = '#15803d';
                } else {
                    document.exitFullscreen();
                    fullscreenToggle.textContent = 'Off';
                    fullscreenToggle.style.backgroundColor = '';
                }
            });
            document.addEventListener('fullscreenchange', () => {
                this.isFullscreen = !!document.fullscreenElement;
                fullscreenToggle.textContent = this.isFullscreen ? 'On' : 'Off';
                fullscreenToggle.style.backgroundColor = this.isFullscreen ? '#15803d' : '';
            });
        }

        const fpsToggle = document.getElementById('fps-toggle');
        if (fpsToggle) {
            fpsToggle.addEventListener('click', () => {
                this.game.audio.playUIClick();
                this.showFps = !this.showFps;
                fpsToggle.textContent = this.showFps ? 'On' : 'Off';
                fpsToggle.style.backgroundColor = this.showFps ? '#15803d' : '#b91c1c';
                if (this.showFps) {
                    this.fpsCounter?.classList.add('visible');
                } else {
                    this.fpsCounter?.classList.remove('visible');
                }
                this.saveSettings();
            });
        }
    }

    public open(): void {
        this.game.audio.playUIClick();
        if (this.modal) this.modal.classList.remove('hidden');
    }

    public close(): void {
        this.game.audio.playUIClick();
        if (this.modal) this.modal.classList.add('hidden');
        this.saveSettings();
    }

    public saveSettings(): void {
        const s = {
            masterVolume: Math.round(this.game.audio.masterVolume * 100),
            musicVolume: Math.round(this.game.audio.musicVolume * 100),
            sfxVolume: Math.round(this.game.audio.sfxVolume * 100),
            voiceVolume: Math.round(this.game.voice.volume * 100),
            voiceEnabled: this.game.voice.enabled,
            showFps: this.showFps,
        };
        localStorage.setItem('rts_settings', JSON.stringify(s));
    }
}
