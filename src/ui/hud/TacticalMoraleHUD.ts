import type { Game } from '../../Game';
import {
    ActiveEntities,
    ComponentMask,
    Faction,
    Masks,
    MoraleState,
    OfficerCooldowns,
    Selected,
    UnitType,
} from '../../ecs/Components';
import { isStaticStructure } from '../../ecs/structureTypes';
import { getFormationInfo } from '../../morale/Formations';

export class TacticalMoraleHUD {
    private game: Game;
    private activeFormationName: HTMLElement | null;
    private activeFormationBuff: HTMLElement | null;
    private formationButtons: HTMLButtonElement[];
    private rallyHornBtn: HTMLButtonElement | null;
    private fearRoarBtn: HTMLButtonElement | null;
    private holdLineBtn: HTMLButtonElement | null;
    private lastFormationShown: number = -1;

    constructor(game: Game) {
        this.game = game;

        this.activeFormationName = document.getElementById('active-formation-name');
        this.activeFormationBuff = document.getElementById('active-formation-buff');
        this.formationButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('.formation-btn'));
        this.rallyHornBtn = document.getElementById('rally-horn-btn') as HTMLButtonElement | null;
        this.fearRoarBtn = document.getElementById('fear-roar-btn') as HTMLButtonElement | null;
        this.holdLineBtn = document.getElementById('hold-line-btn') as HTMLButtonElement | null;

        this.formationButtons.forEach((btn) => {
            btn.addEventListener('click', () => {
                const formType = parseInt(btn.getAttribute('data-form') || '0', 10);
                this.game.requestFormation(formType);
                this.applyFormationDisplay(formType);
            });
        });

        this.applyFormationDisplay(0);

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

    private applyFormationDisplay(formType: number): void {
        if (this.lastFormationShown === formType) return;
        this.lastFormationShown = formType;

        const info = getFormationInfo(formType);
        for (const btn of this.formationButtons) {
            const btnForm = parseInt(btn.getAttribute('data-form') || '0', 10);
            const active = btnForm === info.id;
            btn.classList.toggle('active', active);
            btn.style.borderColor = active ? '#38bdf8' : '#475569';
            btn.style.color = active ? '#f8fafc' : '#cbd5e1';
            btn.style.background = active ? 'rgba(56, 189, 248, 0.2)' : '#1e293b';
            btn.setAttribute('aria-pressed', active ? 'true' : 'false');
        }
        if (this.activeFormationName) {
            this.activeFormationName.textContent = info.name;
        }
        if (this.activeFormationBuff) {
            this.activeFormationBuff.textContent = info.buffSummary;
        }
    }

    public update(): void {
        const me = this.game.localPlayerIndex;

        // Sync displayed formation with the dominant formation of selected mobile units
        let dominantForm = -1;
        const activeCount = ActiveEntities.count;
        const dense = ActiveEntities.dense;
        const counts = [0, 0, 0, 0, 0, 0];
        let best = 0;
        for (let k = 0; k < activeCount; k++) {
            const i = dense[k];
            if (Selected[i] !== 1) continue;
            if ((Masks[i] & ComponentMask.Faction) === 0 || Faction[i] !== me) continue;
            const u = UnitType[i];
            if (isStaticStructure(u) || u === 4 || u === 5 || u === 7 || u === 9 || u === 10 || u === 11) continue;
            const f = MoraleState.formationType[i];
            if (f >= 0 && f < 6) {
                counts[f]++;
                if (counts[f] > best) {
                    best = counts[f];
                    dominantForm = f;
                }
            }
        }
        if (dominantForm !== -1) {
            this.applyFormationDisplay(dominantForm);
        }

        if (this.rallyHornBtn) {
            const cd = OfficerCooldowns.rallyHornCd[me];
            if (cd > 0) {
                this.rallyHornBtn.disabled = true;
                this.rallyHornBtn.textContent = `[V] Rally ${Math.ceil(cd)}s`;
                this.rallyHornBtn.style.opacity = '0.6';
            } else {
                this.rallyHornBtn.disabled = false;
                this.rallyHornBtn.textContent = '[V] Rally';
                this.rallyHornBtn.style.opacity = '1';
            }
        }

        if (this.fearRoarBtn) {
            const cd = OfficerCooldowns.fearRoarCd[me];
            if (cd > 0) {
                this.fearRoarBtn.disabled = true;
                this.fearRoarBtn.textContent = `[B] Roar ${Math.ceil(cd)}s`;
                this.fearRoarBtn.style.opacity = '0.6';
            } else {
                this.fearRoarBtn.disabled = false;
                this.fearRoarBtn.textContent = '[B] Roar';
                this.fearRoarBtn.style.opacity = '1';
            }
        }

        if (this.holdLineBtn) {
            const cd = OfficerCooldowns.holdLineCd[me];
            if (cd > 0) {
                this.holdLineBtn.disabled = true;
                this.holdLineBtn.textContent = `[H] Hold ${Math.ceil(cd)}s`;
                this.holdLineBtn.style.opacity = '0.6';
            } else {
                this.holdLineBtn.disabled = false;
                this.holdLineBtn.textContent = '[H] Hold';
                this.holdLineBtn.style.opacity = '1';
            }
        }
    }
}
