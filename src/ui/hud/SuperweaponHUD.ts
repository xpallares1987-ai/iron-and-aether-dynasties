import type { Game } from '../../Game';
import { SUPERWEAPON_DATABASE } from '../../superweapons/SuperweaponManager';
import { SuperweaponState } from '../../ecs/Components';

export class SuperweaponHUD {
    private game: Game;
    private superweaponTopbarWidget: HTMLElement | null;
    private superweaponHudTitle: HTMLElement | null;
    private superweaponHudTimer: HTMLElement | null;
    private superweaponLaunchBtn: HTMLButtonElement | null;

    constructor(game: Game) {
        this.game = game;

        this.superweaponTopbarWidget = document.getElementById('superweapon-topbar-widget');
        this.superweaponHudTitle = document.getElementById('superweapon-hud-title');
        this.superweaponHudTimer = document.getElementById('superweapon-hud-timer');
        this.superweaponLaunchBtn = document.getElementById('superweapon-launch-btn') as HTMLButtonElement | null;

        if (this.superweaponLaunchBtn) {
            this.superweaponLaunchBtn.addEventListener('click', () => {
                this.game.superweaponManager.startTargeting(0);
            });
        }
    }

    public update(): void {
        if (!this.superweaponTopbarWidget) return;

        const sid = SuperweaponState.structureEntityId[0];
        if (sid !== -1) {
            this.superweaponTopbarWidget.classList.remove('hidden');
            const sType = SuperweaponState.superweaponType[0];
            const def = SUPERWEAPON_DATABASE[sType];

            if (this.superweaponHudTitle && def) {
                this.superweaponHudTitle.textContent = `☢️ ${def.name.toUpperCase()}`;
            }

            if (SuperweaponState.isReady[0] === 1) {
                if (this.superweaponHudTimer) this.superweaponHudTimer.textContent = 'READY TO LAUNCH!';
                if (this.superweaponLaunchBtn) {
                    this.superweaponLaunchBtn.disabled = false;
                    this.superweaponLaunchBtn.style.background = '#dc2626';
                    this.superweaponLaunchBtn.style.borderColor = '#f87171';
                    this.superweaponLaunchBtn.style.cursor = 'pointer';
                }
            } else {
                const timer = SuperweaponState.chargeTimer[0];
                const mins = Math.floor(timer / 60);
                const secs = Math.floor(timer % 60);
                if (this.superweaponHudTimer) {
                    this.superweaponHudTimer.textContent = `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
                }
                if (this.superweaponLaunchBtn) {
                    this.superweaponLaunchBtn.disabled = true;
                    this.superweaponLaunchBtn.style.background = '#450a0a';
                    this.superweaponLaunchBtn.style.borderColor = '#7f1d1d';
                    this.superweaponLaunchBtn.style.cursor = 'not-allowed';
                }
            }
        } else {
            this.superweaponTopbarWidget.classList.add('hidden');
        }
    }
}
