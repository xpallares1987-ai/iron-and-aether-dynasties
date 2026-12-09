import type { Game } from '../../Game';
import { formatTime, unitTypeNames, UNIT_COLORS } from '../UIConstants';

export class SpectatorDashboardUI {
    private game: Game;

    // Containers
    private topBar: HTMLElement | null;
    private dashboard: HTMLElement | null;

    // Top Bar Elements
    private blueName: HTMLElement | null;
    private redName: HTMLElement | null;
    private timeDisplay: HTMLElement | null;
    private dayIcon: HTMLElement | null;
    private nightIcon: HTMLElement | null;
    private dayNightText: HTMLElement | null;
    private dayNightProgress: HTMLElement | null;
    private pauseBtn: HTMLElement | null;
    private speedBtn: HTMLElement | null;
    private settingsBtn: HTMLElement | null;
    private menuBtn: HTMLElement | null;

    // Blue Elements
    private blueTitle: HTMLElement | null;
    private blueWave: HTMLElement | null;
    private blueSupply: HTMLElement | null;
    private blueGold: HTMLElement | null;
    private blueWood: HTMLElement | null;
    private blueStone: HTMLElement | null;
    private blueFood: HTMLElement | null;
    private blueKills: HTMLElement | null;
    private blueLosses: HTMLElement | null;
    private blueArmyBar: HTMLElement | null;
    private bluePills: HTMLElement | null;

    // Red Elements
    private redTitle: HTMLElement | null;
    private redWave: HTMLElement | null;
    private redSupply: HTMLElement | null;
    private redGold: HTMLElement | null;
    private redWood: HTMLElement | null;
    private redStone: HTMLElement | null;
    private redFood: HTMLElement | null;
    private redKills: HTMLElement | null;
    private redLosses: HTMLElement | null;
    private redArmyBar: HTMLElement | null;
    private redPills: HTMLElement | null;

    private speeds = [1, 2, 4, 0.5];
    private speedLabels = ['1x', '2x', '4x', '0.5x'];
    private currentSpeedIdx = 0;

    constructor(game: Game, onToggleMenu?: () => void, onToggleSettings?: () => void) {
        this.game = game;

        this.topBar = document.getElementById('spectator-top-bar');
        this.dashboard = document.getElementById('spectator-dashboard');

        this.blueName = document.getElementById('spectator-blue-name');
        this.redName = document.getElementById('spectator-red-name');
        this.timeDisplay = document.getElementById('spectator-time-display');
        this.dayIcon = document.getElementById('spectator-day-icon');
        this.nightIcon = document.getElementById('spectator-night-icon');
        this.dayNightText = document.getElementById('spectator-day-night-text');
        this.dayNightProgress = document.getElementById('spectator-day-night-progress');
        this.pauseBtn = document.getElementById('spectator-pause-btn');
        this.speedBtn = document.getElementById('spectator-speed-btn');
        this.settingsBtn = document.getElementById('spectator-settings-btn');
        this.menuBtn = document.getElementById('spectator-menu-btn');

        this.blueTitle = document.getElementById('spec-blue-title');
        this.blueWave = document.getElementById('spec-blue-wave');
        this.blueSupply = document.getElementById('spec-blue-supply');
        this.blueGold = document.getElementById('spec-blue-gold');
        this.blueWood = document.getElementById('spec-blue-wood');
        this.blueStone = document.getElementById('spec-blue-stone');
        this.blueFood = document.getElementById('spec-blue-food');
        this.blueKills = document.getElementById('spec-blue-kills');
        this.blueLosses = document.getElementById('spec-blue-losses');
        this.blueArmyBar = document.getElementById('spec-blue-army-bar');
        this.bluePills = document.getElementById('spec-blue-pills');

        this.redTitle = document.getElementById('spec-red-title');
        this.redWave = document.getElementById('spec-red-wave');
        this.redSupply = document.getElementById('spec-red-supply');
        this.redGold = document.getElementById('spec-red-gold');
        this.redWood = document.getElementById('spec-red-wood');
        this.redStone = document.getElementById('spec-red-stone');
        this.redFood = document.getElementById('spec-red-food');
        this.redKills = document.getElementById('spec-red-kills');
        this.redLosses = document.getElementById('spec-red-losses');
        this.redArmyBar = document.getElementById('spec-red-army-bar');
        this.redPills = document.getElementById('spec-red-pills');

        this.initEventListeners(onToggleMenu, onToggleSettings);
    }

    private initEventListeners(onToggleMenu?: () => void, onToggleSettings?: () => void): void {
        if (this.menuBtn && onToggleMenu) {
            this.menuBtn.addEventListener('click', onToggleMenu);
        }
        if (this.settingsBtn && onToggleSettings) {
            this.settingsBtn.addEventListener('click', onToggleSettings);
        }

        if (this.speedBtn) {
            this.speedBtn.addEventListener('click', () => {
                this.currentSpeedIdx = (this.currentSpeedIdx + 1) % this.speeds.length;
                this.game.gameSpeed = this.speeds[this.currentSpeedIdx];
                if (this.speedBtn) {
                    this.speedBtn.textContent = this.speedLabels[this.currentSpeedIdx];
                }
            });
        }

        if (this.pauseBtn) {
            this.pauseBtn.addEventListener('click', () => {
                this.game.isPaused = !this.game.isPaused;
                if (this.pauseBtn) {
                    this.pauseBtn.innerHTML = this.game.isPaused ? '▶️ Resume' : '⏸️ Pause';
                }
            });
        }
    }

    public setVisible(visible: boolean): void {
        if (this.topBar) {
            this.topBar.style.display = visible ? 'flex' : 'none';
        }
        if (this.dashboard) {
            this.dashboard.style.display = visible ? 'flex' : 'none';
        }
    }

    public update(isNight: boolean, progress: number): void {
        if (this.timeDisplay) this.timeDisplay.textContent = formatTime(this.game.gameTime);
        if (this.blueName) this.blueName.textContent = `BLUE: ${this.game.playerFaction}`;
        if (this.redName) this.redName.textContent = `RED: ${this.game.aiFaction}`;

        if (this.dayNightText && this.dayIcon && this.nightIcon && this.dayNightProgress) {
            if (isNight) {
                if (this.dayNightText.textContent !== 'Night') {
                    this.dayNightText.textContent = 'Night';
                    this.dayIcon.style.display = 'none';
                    this.nightIcon.style.display = 'inline-block';
                    this.dayNightProgress.style.background = '#8b5cf6';
                }
            } else {
                if (this.dayNightText.textContent !== 'Day') {
                    this.dayNightText.textContent = 'Day';
                    this.dayIcon.style.display = 'inline-block';
                    this.nightIcon.style.display = 'none';
                    this.dayNightProgress.style.background = '#f59e0b';
                }
            }
            this.dayNightProgress.style.width = `${progress}%`;
        }

        // Blue Faction
        if (this.blueTitle) this.blueTitle.textContent = `Blue (${this.game.playerFaction})`;
        if (this.blueWave) this.blueWave.textContent = `Wave ${this.game.playerAIDirector?.currentWave ?? 1}`;
        if (this.blueSupply) this.blueSupply.textContent = `Supply: ${this.game.getPopulation(0)}/50`;
        if (this.blueGold) this.blueGold.textContent = Math.floor(this.game.resources).toString();
        if (this.blueWood) this.blueWood.textContent = Math.floor(this.game.wood).toString();
        if (this.blueStone) this.blueStone.textContent = Math.floor(this.game.stone).toString();
        if (this.blueFood) this.blueFood.textContent = Math.floor(this.game.food).toString();
        if (this.blueKills) this.blueKills.textContent = `⚔️ Kills: ${this.game.killsBlue}`;
        if (this.blueLosses) this.blueLosses.textContent = `💀 Losses: ${this.game.lossesBlue}`;

        // Red Faction
        if (this.redTitle) this.redTitle.textContent = `Red (${this.game.aiFaction})`;
        if (this.redWave) this.redWave.textContent = `Wave ${this.game.aiDirector.currentWave}`;
        if (this.redSupply) this.redSupply.textContent = `Supply: ${this.game.getPopulation(1)}/50`;
        if (this.redGold) this.redGold.textContent = Math.floor(this.game.aiResources).toString();
        if (this.redWood) this.redWood.textContent = Math.floor(this.game.aiWood).toString();
        if (this.redStone) this.redStone.textContent = Math.floor(this.game.aiStone).toString();
        if (this.redFood) this.redFood.textContent = Math.floor(this.game.aiFood).toString();
        if (this.redKills) this.redKills.textContent = `⚔️ Kills: ${this.game.killsRed}`;
        if (this.redLosses) this.redLosses.textContent = `💀 Losses: ${this.game.lossesRed}`;

        // Army breakdowns
        if (this.blueArmyBar && this.bluePills) {
            const blueBreakdown = this.game.getFactionUnitBreakdown(0);
            this.renderSpectatorArmy(this.blueArmyBar, this.bluePills, blueBreakdown);
        }
        if (this.redArmyBar && this.redPills) {
            const redBreakdown = this.game.getFactionUnitBreakdown(1);
            this.renderSpectatorArmy(this.redArmyBar, this.redPills, redBreakdown);
        }
    }

    private renderSpectatorArmy(barEl: HTMLElement, pillsEl: HTMLElement, breakdown: { counts: Record<number, number>, total: number }): void {
        if (breakdown.total === 0) {
            barEl.innerHTML = '<div style="width: 100%; height: 100%; background: #374151;"></div>';
            pillsEl.innerHTML = '<span style="font-size: 0.75rem; color: #9ca3af;">No units</span>';
            return;
        }

        let barHtml = '';
        let pillsHtml = '';

        for (const [uTypeStr, count] of Object.entries(breakdown.counts)) {
            const uType = parseInt(uTypeStr);
            const name = unitTypeNames[uType] || `Unit #${uType}`;
            const pct = (count / breakdown.total) * 100;
            const color = UNIT_COLORS[uType] || '#9ca3af';

            barHtml += `<div class="spec-bar-seg" style="width: ${pct}%; background-color: ${color};" title="${name}: ${count}"></div>`;
            pillsHtml += `<span class="spec-unit-pill" style="border-left: 3px solid ${color};">${count}x ${name}</span>`;
        }

        barEl.innerHTML = barHtml;
        pillsEl.innerHTML = pillsHtml;
    }
}
