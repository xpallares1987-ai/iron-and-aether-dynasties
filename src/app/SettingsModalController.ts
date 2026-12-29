import type { Game } from '../Game';
import { isPlainObject, readStoredJson } from '../core/storage';
import { mountKeybindsPanel } from '../ui/Accessibility';

export interface SettingsController {
    openSettings: () => void;
    closeSettings: () => void;
    isShowFps: () => boolean;
}

export function createSettingsModalController(
    game: Game,
    fpsCounter: HTMLElement,
    onUpdateUI: () => void,
): SettingsController {
    const settingsModal = document.getElementById('settings-modal') as HTMLDivElement | null;
    const settingsBtn = document.getElementById('settings-btn');
    const spectatorSettingsBtn = document.getElementById('spectator-settings-btn');
    const pauseSettingsBtn = document.getElementById('pause-settings-btn');
    const settingsCloseBtn = document.getElementById('settings-close-btn');

    const savedSettings = readStoredJson<Record<string, any>>('rts_settings', {}, isPlainObject);
    let showFps: boolean = savedSettings.showFps ?? false;
    let isFullscreen = false;

    function loadSettings() {
        const s = savedSettings;
        game.audio.masterVolume = (s.masterVolume ?? 100) / 100;
        game.audio.musicVolume = (s.musicVolume ?? 100) / 100;
        game.audio.sfxVolume = (s.sfxVolume ?? 100) / 100;
        game.voice.volume = (s.voiceVolume ?? 100) / 100;
        game.voice.enabled = s.voiceEnabled ?? true;
        game.audio.updateMusicVolume();

        const setSlider = (id: string, valId: string, val: number) => {
            const slider = document.getElementById(id) as HTMLInputElement | null;
            const span = document.getElementById(valId);
            if (slider) slider.value = String(val);
            if (span) span.textContent = `${val}%`;
        };
        setSlider('master-volume', 'master-volume-val', s.masterVolume ?? 100);
        setSlider('music-volume', 'music-volume-val', s.musicVolume ?? 100);
        setSlider('sfx-volume', 'sfx-volume-val', s.sfxVolume ?? 100);
        setSlider('voice-volume', 'voice-volume-val', s.voiceVolume ?? 100);

        const voiceToggle = document.getElementById('voice-toggle');
        if (voiceToggle) {
            voiceToggle.textContent = game.voice.enabled ? 'Enabled' : 'Muted';
            voiceToggle.style.backgroundColor = game.voice.enabled ? '#15803d' : '#b91c1c';
        }

        const fpsToggle = document.getElementById('fps-toggle');
        if (fpsToggle) {
            fpsToggle.textContent = showFps ? 'On' : 'Off';
            fpsToggle.style.backgroundColor = showFps ? '#15803d' : '#b91c1c';
        }
        if (showFps) fpsCounter.classList.add('visible');
    }

    function saveSettings() {
        const s = {
            masterVolume: Math.round(game.audio.masterVolume * 100),
            musicVolume: Math.round(game.audio.musicVolume * 100),
            sfxVolume: Math.round(game.audio.sfxVolume * 100),
            voiceVolume: Math.round(game.voice.volume * 100),
            voiceEnabled: game.voice.enabled,
            showFps,
        };
        try {
            localStorage.setItem('rts_settings', JSON.stringify(s));
        } catch {
            // ignore storage errors
        }
    }

    function openSettings() {
        game.audio.playUIClick();
        settingsModal?.classList.remove('hidden');
    }

    function closeSettings() {
        game.audio.playUIClick();
        settingsModal?.classList.add('hidden');
        saveSettings();
    }

    loadSettings();

    if (settingsBtn) settingsBtn.addEventListener('click', openSettings);
    if (spectatorSettingsBtn) spectatorSettingsBtn.addEventListener('click', openSettings);
    if (pauseSettingsBtn) {
        pauseSettingsBtn.addEventListener('click', openSettings);
        pauseSettingsBtn.addEventListener('mouseenter', () => game.audio.playUIHover());
    }
    if (settingsCloseBtn) {
        settingsCloseBtn.addEventListener('click', closeSettings);
        settingsCloseBtn.addEventListener('mouseenter', () => game.audio.playUIHover());
    }

    const keybindsPanelEl = document.getElementById('keybinds-settings-panel');
    if (keybindsPanelEl) {
        mountKeybindsPanel(keybindsPanelEl, game.keybinds, () => game.audio.playUIClick());
    }

    function wireSlider(id: string, valId: string, onChange: (v: number) => void) {
        const slider = document.getElementById(id) as HTMLInputElement | null;
        const valSpan = document.getElementById(valId);
        if (!slider) return;
        slider.addEventListener('input', () => {
            const v = parseInt(slider.value, 10);
            if (valSpan) valSpan.textContent = `${v}%`;
            onChange(v);
        });
    }

    wireSlider('master-volume', 'master-volume-val', (v) => {
        game.audio.masterVolume = v / 100;
        game.audio.updateMusicVolume();
    });
    wireSlider('music-volume', 'music-volume-val', (v) => {
        game.audio.musicVolume = v / 100;
        game.audio.updateMusicVolume();
    });
    wireSlider('sfx-volume', 'sfx-volume-val', (v) => {
        game.audio.sfxVolume = v / 100;
    });
    wireSlider('voice-volume', 'voice-volume-val', (v) => {
        game.voice.volume = v / 100;
    });

    const voiceToggle = document.getElementById('voice-toggle');
    if (voiceToggle) {
        voiceToggle.addEventListener('click', () => {
            game.audio.playUIClick();
            game.voice.enabled = !game.voice.enabled;
            voiceToggle.textContent = game.voice.enabled ? 'Enabled' : 'Muted';
            voiceToggle.style.backgroundColor = game.voice.enabled ? '#15803d' : '#b91c1c';
            saveSettings();
        });
    }

    const fullscreenToggle = document.getElementById('fullscreen-toggle');
    if (fullscreenToggle) {
        fullscreenToggle.addEventListener('click', () => {
            game.audio.playUIClick();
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
            isFullscreen = !!document.fullscreenElement;
            fullscreenToggle.textContent = isFullscreen ? 'On' : 'Off';
            fullscreenToggle.style.backgroundColor = isFullscreen ? '#15803d' : '';
        });
    }

    const render3dToggle = document.getElementById('render3d-toggle');
    if (render3dToggle) {
        const paint3d = (on: boolean) => {
            render3dToggle.textContent = on ? 'On' : 'Off';
            render3dToggle.style.backgroundColor = on ? '#15803d' : '#b91c1c';
        };
        let stored3d = true;
        try { stored3d = localStorage.getItem('iad_render3d') !== '0'; } catch { /* ignore */ }
        paint3d(stored3d);
        render3dToggle.addEventListener('click', () => {
            game.audio.playUIClick();
            const rm = game.renderManager;
            const target = !rm.is3DWanted;
            paint3d(target);
            void rm.set3DEnabled(target).then((active) => paint3d(active));
        });
    }

    const fpsToggle = document.getElementById('fps-toggle');
    if (fpsToggle) {
        fpsToggle.addEventListener('click', () => {
            game.audio.playUIClick();
            showFps = !showFps;
            fpsToggle.textContent = showFps ? 'On' : 'Off';
            fpsToggle.style.backgroundColor = showFps ? '#15803d' : '#b91c1c';
            if (showFps) fpsCounter.classList.add('visible');
            else fpsCounter.classList.remove('visible');
            saveSettings();
        });
    }

    const layerToggleBtn = document.getElementById('layer-toggle-btn');
    if (layerToggleBtn) {
        layerToggleBtn.addEventListener('click', () => {
            game.audio.playUIClick();
            game.toggleViewLayer();
            onUpdateUI();
        });
    }

    return {
        openSettings,
        closeSettings,
        isShowFps: () => showFps,
    };
}
