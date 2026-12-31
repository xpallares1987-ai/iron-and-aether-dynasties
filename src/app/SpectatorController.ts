import type { Game } from '../Game';
import { h } from '../ui/dom';
import type {
    SpectatorArmyHUD,
    SpectatorVisionMode,
} from '../ui/hud/SpectatorArmyHUD';
import { formatMatchTime, UNIT_COLORS, unitTypeNames } from './UnitDisplayCatalog';

type SpectatorHudModule = typeof import('../ui/hud/SpectatorArmyHUD');

/**
 * Coordinates all AI-vs-AI Spectator HUD panels: top bar, bottom faction cards,
 * vision switcher, camera jumps, and live army comparison overlay.
 */
export class SpectatorController {
    private readonly game: Game;
    public comparisonHud: SpectatorArmyHUD | null = null;
    private hudModule: SpectatorHudModule | null = null;
    private hudLoadPromise: Promise<void> | null = null;
    private desiredComparisonVisible: boolean = false;

    private readonly spectatorTopBar = document.getElementById('spectator-top-bar') as HTMLElement | null;
    private readonly spectatorDashboard = document.getElementById('spectator-dashboard') as HTMLElement | null;
    private readonly spectatorBlueName = document.getElementById('spectator-blue-name');
    private readonly spectatorRedName = document.getElementById('spectator-red-name');
    private readonly spectatorTimeDisplay = document.getElementById('spectator-time-display');
    private readonly spectatorDayIcon = document.getElementById('spectator-day-icon') as HTMLElement | null;
    private readonly spectatorNightIcon = document.getElementById('spectator-night-icon') as HTMLElement | null;
    private readonly spectatorDayNightText = document.getElementById('spectator-day-night-text');
    private readonly spectatorDayNightProgress = document.getElementById('spectator-day-night-progress') as HTMLElement | null;

    private readonly specBlueTitle = document.getElementById('spec-blue-title');
    private readonly specBlueWave = document.getElementById('spec-blue-wave');
    private readonly specBlueSupply = document.getElementById('spec-blue-supply');
    private readonly specBlueGold = document.getElementById('spec-blue-gold');
    private readonly specBlueWood = document.getElementById('spec-blue-wood');
    private readonly specBlueStone = document.getElementById('spec-blue-stone');
    private readonly specBlueFood = document.getElementById('spec-blue-food');
    private readonly specBlueKills = document.getElementById('spec-blue-kills');
    private readonly specBlueLosses = document.getElementById('spec-blue-losses');
    private readonly specBlueArmyBar = document.getElementById('spec-blue-army-bar');
    private readonly specBluePills = document.getElementById('spec-blue-pills');

    private readonly specRedTitle = document.getElementById('spec-red-title');
    private readonly specRedWave = document.getElementById('spec-red-wave');
    private readonly specRedSupply = document.getElementById('spec-red-supply');
    private readonly specRedGold = document.getElementById('spec-red-gold');
    private readonly specRedWood = document.getElementById('spec-red-wood');
    private readonly specRedStone = document.getElementById('spec-red-stone');
    private readonly specRedFood = document.getElementById('spec-red-food');
    private readonly specRedKills = document.getElementById('spec-red-kills');
    private readonly specRedLosses = document.getElementById('spec-red-losses');
    private readonly specRedArmyBar = document.getElementById('spec-red-army-bar');
    private readonly specRedPills = document.getElementById('spec-red-pills');

    constructor(game: Game) {
        this.game = game;
    }

    private ensureComparisonHudLoaded(): void {
        if (this.comparisonHud || this.hudLoadPromise) return;
        this.hudLoadPromise = import('../ui/hud/SpectatorArmyHUD')
            .then((mod) => {
                this.hudModule = mod;
                this.comparisonHud = new mod.SpectatorArmyHUD({
                    placement: 'spectator',
                    onVisionChange: (mode: SpectatorVisionMode) => {
                        this.game.audio.playUIClick();
                        mod.applySpectatorVisionMode(this.game, mode);
                    },
                    onJumpCamera: (pt) => {
                        this.game.audio.playUIClick();
                        mod.panCameraToWorld(this.game, pt.x, pt.y);
                    },
                });
                const show = this.desiredComparisonVisible && !this.game.replayViewer?.isActive;
                this.comparisonHud.setVisible(show);
                if (show) {
                    this.comparisonHud.update(mod.collectSpectatorComparisonSnapshot(this.game));
                }
            })
            .catch((err) => {
                this.hudLoadPromise = null;
                console.error('[SpectatorController] Failed to load SpectatorArmyHUD:', err);
            });
    }

    public setVisible(visible: boolean): void {
        if (visible) {
            this.spectatorTopBar?.classList.remove('hidden');
            this.spectatorDashboard?.classList.remove('hidden');
            // Avoid double overlay when ReplayViewer's own comparisonHud is active
            this.desiredComparisonVisible = !this.game.replayViewer?.isActive;
            if (this.desiredComparisonVisible) {
                if (this.comparisonHud) {
                    this.comparisonHud.setVisible(true);
                } else {
                    this.ensureComparisonHudLoaded();
                }
            } else {
                this.comparisonHud?.setVisible(false);
            }
        } else {
            this.desiredComparisonVisible = false;
            this.spectatorTopBar?.classList.add('hidden');
            this.spectatorDashboard?.classList.add('hidden');
            this.comparisonHud?.setVisible(false);
        }
    }

    public update(isNight: boolean, progress: number): void {
        if (this.spectatorTimeDisplay) this.spectatorTimeDisplay.textContent = formatMatchTime(this.game.gameTime);
        if (this.spectatorBlueName) this.spectatorBlueName.textContent = `BLUE: ${this.game.playerFaction}`;
        if (this.spectatorRedName) this.spectatorRedName.textContent = `RED: ${this.game.aiFaction}`;

        if (isNight) {
            if (this.spectatorDayNightText && this.spectatorDayNightText.textContent !== 'Night') {
                this.spectatorDayNightText.textContent = 'Night';
                if (this.spectatorDayIcon) this.spectatorDayIcon.style.display = 'none';
                if (this.spectatorNightIcon) this.spectatorNightIcon.style.display = 'inline-block';
                if (this.spectatorDayNightProgress) this.spectatorDayNightProgress.style.background = '#8b5cf6';
            }
        } else if (this.spectatorDayNightText && this.spectatorDayNightText.textContent !== 'Day') {
            this.spectatorDayNightText.textContent = 'Day';
            if (this.spectatorDayIcon) this.spectatorDayIcon.style.display = 'inline-block';
            if (this.spectatorNightIcon) this.spectatorNightIcon.style.display = 'none';
            if (this.spectatorDayNightProgress) this.spectatorDayNightProgress.style.background = '#f59e0b';
        }
        if (this.spectatorDayNightProgress) this.spectatorDayNightProgress.style.width = `${progress}%`;

        // Blue Faction Card
        if (this.specBlueTitle) this.specBlueTitle.textContent = `Blue (${this.game.playerFaction})`;
        if (this.specBlueWave) this.specBlueWave.textContent = `Wave ${this.game.playerAIDirector?.currentWave ?? 1}`;
        if (this.specBlueSupply) this.specBlueSupply.textContent = `Supply: ${this.game.getPopulation(0)}/${this.game.getMaxPopulation(0)}`;
        if (this.specBlueGold) this.specBlueGold.textContent = Math.floor(this.game.resources).toString();
        if (this.specBlueWood) this.specBlueWood.textContent = Math.floor(this.game.wood).toString();
        if (this.specBlueStone) this.specBlueStone.textContent = Math.floor(this.game.stone).toString();
        if (this.specBlueFood) this.specBlueFood.textContent = Math.floor(this.game.food).toString();
        if (this.specBlueKills) this.specBlueKills.textContent = `Kills: ${this.game.killsBlue}`;
        if (this.specBlueLosses) this.specBlueLosses.textContent = `Losses: ${this.game.lossesBlue}`;

        // Red Faction Card
        if (this.specRedTitle) this.specRedTitle.textContent = `Red (${this.game.aiFaction})`;
        if (this.specRedWave) this.specRedWave.textContent = `Wave ${this.game.aiDirector.currentWave}`;
        if (this.specRedSupply) this.specRedSupply.textContent = `Supply: ${this.game.getPopulation(1)}/${this.game.getMaxPopulation(1)}`;
        if (this.specRedGold) this.specRedGold.textContent = Math.floor(this.game.aiResources).toString();
        if (this.specRedWood) this.specRedWood.textContent = Math.floor(this.game.aiWood).toString();
        if (this.specRedStone) this.specRedStone.textContent = Math.floor(this.game.aiStone).toString();
        if (this.specRedFood) this.specRedFood.textContent = Math.floor(this.game.aiFood).toString();
        if (this.specRedKills) this.specRedKills.textContent = `Kills: ${this.game.killsRed}`;
        if (this.specRedLosses) this.specRedLosses.textContent = `Losses: ${this.game.lossesRed}`;

        if (this.specBlueArmyBar && this.specBluePills) {
            this.renderArmyBreakdown(this.specBlueArmyBar, this.specBluePills, this.game.getFactionUnitBreakdown(0));
        }
        if (this.specRedArmyBar && this.specRedPills) {
            this.renderArmyBreakdown(this.specRedArmyBar, this.specRedPills, this.game.getFactionUnitBreakdown(1));
        }

        if (!this.game.replayViewer?.isActive) {
            this.desiredComparisonVisible = true;
            if (this.comparisonHud && this.hudModule) {
                this.comparisonHud.setVisible(true);
                this.comparisonHud.update(this.hudModule.collectSpectatorComparisonSnapshot(this.game));
            } else {
                this.ensureComparisonHudLoaded();
            }
        } else {
            this.desiredComparisonVisible = false;
            this.comparisonHud?.setVisible(false);
        }
    }

    private renderArmyBreakdown(
        barEl: HTMLElement,
        pillsEl: HTMLElement,
        breakdown: { counts: Record<number, number>; total: number },
    ): void {
        if (breakdown.total === 0) {
            barEl.replaceChildren(h('div', { style: 'width: 100%; height: 100%; background: #374151;' }));
            pillsEl.replaceChildren(h('span', { style: 'font-size: 0.75rem; color: #9ca3af;' }, 'No units'));
            return;
        }

        const barSegs: HTMLElement[] = [];
        const pillEls: HTMLElement[] = [];

        for (const [uTypeStr, count] of Object.entries(breakdown.counts)) {
            const uType = parseInt(uTypeStr, 10);
            const name = unitTypeNames[uType] || `Unit #${uType}`;
            const pct = (count / breakdown.total) * 100;
            const color = UNIT_COLORS[uType] || '#9ca3af';

            barSegs.push(h('div', {
                className: 'spec-bar-seg',
                style: `width: ${pct}%; background-color: ${color};`,
                title: `${name}: ${count}`,
            }));
            pillEls.push(h('span', {
                className: 'spec-unit-pill',
                style: `border-color: ${color};`,
            }, `${count}x ${name}`));
        }

        barEl.replaceChildren(...barSegs);
        pillsEl.replaceChildren(...pillEls);
    }
}
