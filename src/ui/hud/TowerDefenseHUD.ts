import type { Game } from '../../Game';
import { TD_WAVES } from '../../td/TowerDefenseManager';
import { TowerDefenseState } from '../../ecs/Components';

export class TowerDefenseHUD {
    private game: Game;
    private tdArcadeTopbar: HTMLElement | null;
    private tdWaveNum: HTMLElement | null;
    private tdLivesNum: HTMLElement | null;
    private tdTimerNum: HTMLElement | null;
    private tdNextType: HTMLElement | null;
    private tdSendEarlyBtn: HTMLElement | null;

    constructor(game: Game) {
        this.game = game;

        this.tdArcadeTopbar = document.getElementById('td-arcade-topbar');
        this.tdWaveNum = document.getElementById('td-wave-num');
        this.tdLivesNum = document.getElementById('td-lives-num');
        this.tdTimerNum = document.getElementById('td-timer-num');
        this.tdNextType = document.getElementById('td-next-type');
        this.tdSendEarlyBtn = document.getElementById('td-send-early-btn');

        if (this.tdSendEarlyBtn) {
            this.tdSendEarlyBtn.addEventListener('click', () => {
                this.game.tdManager.sendNextWaveEarly();
            });
        }
    }

    public update(): void {
        if (!this.tdArcadeTopbar) return;

        if (TowerDefenseState.isTDMode) {
            this.tdArcadeTopbar.classList.remove('hidden');
            if (this.tdWaveNum) this.tdWaveNum.textContent = `${TowerDefenseState.currentWave}/${TowerDefenseState.maxWaves}`;
            if (this.tdLivesNum) this.tdLivesNum.textContent = `${TowerDefenseState.lives}/${TowerDefenseState.maxLives}`;
            if (this.tdTimerNum) this.tdTimerNum.textContent = `${Math.ceil(TowerDefenseState.waveTimer)}s`;

            if (this.tdNextType) {
                const nextIdx = TowerDefenseState.currentWave;
                if (nextIdx < TD_WAVES.length) {
                    const nw = TD_WAVES[nextIdx];
                    this.tdNextType.textContent = nw.name;
                } else {
                    this.tdNextType.textContent = 'Final Victory!';
                }
            }
        } else {
            this.tdArcadeTopbar.classList.add('hidden');
        }
    }
}
