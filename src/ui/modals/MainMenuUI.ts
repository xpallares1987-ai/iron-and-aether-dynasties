import type { Game } from '../../Game';

export interface MainMenuCallbacks {
    onOpenEditor?: () => void;
    onOpenMultiplayer?: () => void;
    onOpenReplays?: () => void;
    onOpenWorldConquest?: () => void;
    onOpenScenario?: (scenarioId: string) => void;
}

export class MainMenuUI {
    private game: Game;
    private menuEl: HTMLElement | null;
    private factionToggleBtn: HTMLElement | null;
    private fowToggleBtn: HTMLElement | null;

    private openEditorBtn: HTMLElement | null;
    private openMultiplayerBtn: HTMLElement | null;
    private openReplaysBtn: HTMLElement | null;
    private openWorldConquestBtn: HTMLElement | null;
    private openSiegeBtn: HTMLElement | null;
    private openArchipelagoBtn: HTMLElement | null;

    constructor(game: Game, callbacks: MainMenuCallbacks = {}) {
        this.game = game;

        this.menuEl = document.getElementById('main-menu');
        this.factionToggleBtn = document.getElementById('faction-toggle-btn');
        this.fowToggleBtn = document.getElementById('fow-toggle-btn');

        this.openEditorBtn = document.getElementById('open-map-editor-btn');
        this.openMultiplayerBtn = document.getElementById('open-multiplayer-btn');
        this.openReplaysBtn = document.getElementById('open-replays-btn');
        this.openWorldConquestBtn = document.getElementById('open-world-conquest-btn');
        this.openSiegeBtn = document.getElementById('open-siege-btn');
        this.openArchipelagoBtn = document.getElementById('open-archipelago-btn');

        this.initControls(callbacks);
    }

    private initControls(callbacks: MainMenuCallbacks): void {
        if (this.factionToggleBtn) {
            this.factionToggleBtn.addEventListener('click', () => {
                this.game.audio.playUIClick();
                if (this.game.playerFaction === 'Humans') {
                    this.game.playerFaction = 'Orcs';
                    this.factionToggleBtn!.textContent = 'Orcs';
                    this.factionToggleBtn!.style.backgroundColor = '#b91c1c';
                    if (this.menuEl) this.menuEl.style.borderColor = '#b91c1c';
                } else if (this.game.playerFaction === 'Orcs') {
                    this.game.playerFaction = 'Undead';
                    this.factionToggleBtn!.textContent = 'Undead';
                    this.factionToggleBtn!.style.backgroundColor = '#7e22ce';
                    if (this.menuEl) this.menuEl.style.borderColor = '#7e22ce';
                } else if (this.game.playerFaction === 'Undead') {
                    this.game.playerFaction = 'NightElves';
                    this.factionToggleBtn!.textContent = 'Verdant Wardens';
                    this.factionToggleBtn!.style.backgroundColor = '#15803d';
                    if (this.menuEl) this.menuEl.style.borderColor = '#15803d';
                } else {
                    this.game.playerFaction = 'Humans';
                    this.factionToggleBtn!.textContent = 'Humans';
                    this.factionToggleBtn!.style.backgroundColor = '';
                    if (this.menuEl) this.menuEl.style.borderColor = '#3b82f6';
                }
            });
        }

        if (this.fowToggleBtn) {
            this.fowToggleBtn.style.backgroundColor = '#15803d'; // Default green
            this.fowToggleBtn.addEventListener('click', () => {
                this.game.audio.playUIClick();
                this.game.fowEnabled = !this.game.fowEnabled;
                if (this.game.fowEnabled) {
                    this.fowToggleBtn!.textContent = 'Enabled';
                    this.fowToggleBtn!.style.backgroundColor = '#15803d';
                } else {
                    this.fowToggleBtn!.textContent = 'Disabled';
                    this.fowToggleBtn!.style.backgroundColor = '#b91c1c';
                }
            });
        }

        if (this.openEditorBtn && callbacks.onOpenEditor) {
            this.openEditorBtn.addEventListener('click', () => {
                this.game.audio.playUIClick();
                this.hide();
                callbacks.onOpenEditor!();
            });
        }

        if (this.openMultiplayerBtn && callbacks.onOpenMultiplayer) {
            this.openMultiplayerBtn.addEventListener('click', () => {
                this.game.audio.playUIClick();
                this.hide();
                callbacks.onOpenMultiplayer!();
            });
        }

        if (this.openReplaysBtn && callbacks.onOpenReplays) {
            this.openReplaysBtn.addEventListener('click', () => {
                this.game.audio.playUIClick();
                this.hide();
                callbacks.onOpenReplays!();
            });
        }

        if (this.openWorldConquestBtn && callbacks.onOpenWorldConquest) {
            this.openWorldConquestBtn.addEventListener('click', () => {
                this.game.audio.playUIClick();
                this.hide();
                callbacks.onOpenWorldConquest!();
            });
        }

        if (this.openSiegeBtn && callbacks.onOpenScenario) {
            this.openSiegeBtn.addEventListener('click', () => {
                this.game.audio.playUIClick();
                callbacks.onOpenScenario!('siege_citadel');
            });
        }

        if (this.openArchipelagoBtn && callbacks.onOpenScenario) {
            this.openArchipelagoBtn.addEventListener('click', () => {
                this.game.audio.playUIClick();
                callbacks.onOpenScenario!('archipelago_sirens');
            });
        }
    }

    public show(): void {
        if (this.menuEl) this.menuEl.classList.remove('hidden');
    }

    public hide(): void {
        if (this.menuEl) this.menuEl.classList.add('hidden');
    }

    public isVisible(): boolean {
        return !!this.menuEl && !this.menuEl.classList.contains('hidden');
    }
}
