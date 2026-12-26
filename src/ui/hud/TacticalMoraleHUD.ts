import type { Game } from '../../Game';
import { OfficerCooldowns } from '../../ecs/Components';

export class TacticalMoraleHUD {
    private game: Game;
    private activeFormationName: HTMLElement | null;
    private rallyHornBtn: HTMLButtonElement | null;
    private fearRoarBtn: HTMLButtonElement | null;
    private holdLineBtn: HTMLButtonElement | null;

    constructor(game: Game) {
        this.game = game;

        this.activeFormationName = document.getElementById('active-formation-name');
        this.rallyHornBtn = document.getElementById('rally-horn-btn') as HTMLButtonElement | null;
        this.fearRoarBtn = document.getElementById('fear-roar-btn') as HTMLButtonElement | null;
        this.holdLineBtn = document.getElementById('hold-line-btn') as HTMLButtonElement | null;

        document.querySelectorAll('.formation-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                const formType = parseInt(btn.getAttribute('data-form')!);
                this.game.requestFormation(formType);
                document.querySelectorAll('.formation-btn').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                if (this.activeFormationName) {
                    const formNames = ['Standard', 'Wedge', 'Shield Wall', 'Phalanx', 'Skirmish', 'Square'];
                    this.activeFormationName.textContent = formNames[formType] || 'Standard';
                }
            });
        });

        if (this.rallyHornBtn) {
            this.rallyHornBtn.addEventListener('click', () => {
                this.game.requestOfficerAbility('rallyHorn');
            });
        }
        if (this.fearRoarBtn) {
            this.fearRoarBtn.addEventListener('click', () => {
                this.game.requestOfficerAbility('fearRoar');
            });
        }
        if (this.holdLineBtn) {
            this.holdLineBtn.addEventListener('click', () => {
                this.game.requestOfficerAbility('holdLine');
            });
        }
    }

    public update(): void {
        const me = this.game.localPlayerIndex;
        if (this.rallyHornBtn) {
            const cd = OfficerCooldowns.rallyHornCd[me];
            if (cd > 0) {
                this.rallyHornBtn.disabled = true;
                this.rallyHornBtn.textContent = `[V] 🎺 ${Math.ceil(cd)}s`;
                this.rallyHornBtn.style.opacity = '0.6';
            } else {
                this.rallyHornBtn.disabled = false;
                this.rallyHornBtn.textContent = '[V] 🎺 Rally';
                this.rallyHornBtn.style.opacity = '1';
            }
        }

        if (this.fearRoarBtn) {
            const cd = OfficerCooldowns.fearRoarCd[me];
            if (cd > 0) {
                this.fearRoarBtn.disabled = true;
                this.fearRoarBtn.textContent = `[B] 😱 ${Math.ceil(cd)}s`;
                this.fearRoarBtn.style.opacity = '0.6';
            } else {
                this.fearRoarBtn.disabled = false;
                this.fearRoarBtn.textContent = '[B] 😱 Roar';
                this.fearRoarBtn.style.opacity = '1';
            }
        }

        if (this.holdLineBtn) {
            const cd = OfficerCooldowns.holdLineCd[me];
            if (cd > 0) {
                this.holdLineBtn.disabled = true;
                this.holdLineBtn.textContent = `[H] 🛡️ ${Math.ceil(cd)}s`;
                this.holdLineBtn.style.opacity = '0.6';
            } else {
                this.holdLineBtn.disabled = false;
                this.holdLineBtn.textContent = '[H] 🛡️ Hold';
                this.holdLineBtn.style.opacity = '1';
            }
        }
    }
}
