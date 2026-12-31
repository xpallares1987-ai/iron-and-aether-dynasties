import type { Game } from '../../Game';
import { CastleLifeState } from '../../ecs/Components';

export class CastleLifeModal {
    private game: Game;
    private badge: HTMLElement | null;
    private popIcon: HTMLElement | null;
    private popText: HTMLElement | null;
    private modal: HTMLElement | null;
    private closeBtn: HTMLElement | null;
    private modalPopScore: HTMLElement | null;
    private popBreakdownRations: HTMLElement | null;
    private popBreakdownDiversity: HTMLElement | null;
    private popBreakdownAle: HTMLElement | null;
    private popBreakdownTaxes: HTMLElement | null;
    private popEffectsText: HTMLElement | null;
    private stockBread: HTMLElement | null;
    private stockApples: HTMLElement | null;
    private stockMeat: HTMLElement | null;
    private stockAle: HTMLElement | null;
    private stockPitch: HTMLElement | null;
    private rationSlider: HTMLInputElement | null;
    private rationLevelLabel: HTMLElement | null;
    private taxSlider: HTMLInputElement | null;
    private taxRateLabel: HTMLElement | null;
    private aleSlider: HTMLInputElement | null;
    private aleLevelLabel: HTMLElement | null;

    private onUpdateCallback?: () => void;

    constructor(game: Game, onUpdateCallback?: () => void) {
        this.game = game;
        this.onUpdateCallback = onUpdateCallback;

        this.badge = document.getElementById('castle-life-badge');
        this.popIcon = document.getElementById('castle-pop-icon');
        this.popText = document.getElementById('castle-pop-text');
        this.modal = document.getElementById('castle-life-modal');
        this.closeBtn = document.getElementById('castle-life-close-btn');
        this.modalPopScore = document.getElementById('modal-pop-score');
        this.popBreakdownRations = document.getElementById('pop-breakdown-rations');
        this.popBreakdownDiversity = document.getElementById('pop-breakdown-diversity');
        this.popBreakdownAle = document.getElementById('pop-breakdown-ale');
        this.popBreakdownTaxes = document.getElementById('pop-breakdown-taxes');
        this.popEffectsText = document.getElementById('pop-effects-text');
        this.stockBread = document.getElementById('stock-bread');
        this.stockApples = document.getElementById('stock-apples');
        this.stockMeat = document.getElementById('stock-meat');
        this.stockAle = document.getElementById('stock-ale');
        this.stockPitch = document.getElementById('stock-pitch');
        this.rationSlider = document.getElementById('ration-slider') as HTMLInputElement | null;
        this.rationLevelLabel = document.getElementById('ration-level-label');
        this.taxSlider = document.getElementById('tax-slider') as HTMLInputElement | null;
        this.taxRateLabel = document.getElementById('tax-rate-label');
        this.aleSlider = document.getElementById('ale-slider') as HTMLInputElement | null;
        this.aleLevelLabel = document.getElementById('ale-level-label');

        if (this.badge) {
            this.badge.addEventListener('click', () => {
                this.game.audio.playUIClick();
                if (this.modal) {
                    this.modal.classList.toggle('hidden');
                    this.renderModal();
                }
            });
        }

        if (this.closeBtn) {
            this.closeBtn.addEventListener('click', () => {
                this.close();
            });
        }

        if (this.rationSlider) {
            this.rationSlider.addEventListener('input', (e) => {
                const val = parseInt((e.target as HTMLInputElement).value);
                if (typeof this.game.requestUiAction === 'function') {
                    this.game.requestUiAction('setCastleRations', { value: val });
                } else {
                    this.game.castleManager.setRationLevel(this.game.localPlayerIndex, val);
                }
                this.renderModal();
                if (this.onUpdateCallback) this.onUpdateCallback();
            });
        }

        if (this.taxSlider) {
            this.taxSlider.addEventListener('input', (e) => {
                const val = parseInt((e.target as HTMLInputElement).value);
                if (typeof this.game.requestUiAction === 'function') {
                    this.game.requestUiAction('setCastleTaxRate', { value: val });
                } else {
                    this.game.castleManager.setTaxRate(this.game.localPlayerIndex, val);
                }
                this.renderModal();
                if (this.onUpdateCallback) this.onUpdateCallback();
            });
        }

        if (this.aleSlider) {
            this.aleSlider.addEventListener('input', (e) => {
                const val = parseInt((e.target as HTMLInputElement).value);
                if (typeof this.game.requestUiAction === 'function') {
                    this.game.requestUiAction('setCastleAle', { value: val });
                } else {
                    this.game.castleManager.setAleConsumption(this.game.localPlayerIndex, val);
                }
                this.renderModal();
                if (this.onUpdateCallback) this.onUpdateCallback();
            });
        }
    }

    public open(): void {
        if (!this.modal) return;
        this.game.audio?.playUIClick?.();
        this.modal.classList.remove('hidden');
        this.renderModal();
    }

    public close(): void {
        if (!this.modal) return;
        this.game.audio.playUIClick();
        this.modal.classList.add('hidden');
    }

    public isOpen(): boolean {
        return !!this.modal && !this.modal.classList.contains('hidden');
    }

    public renderModal(): void {
        if (!this.modal || this.modal.classList.contains('hidden')) return;
        const me = this.game.localPlayerIndex;
        const impact = this.game.castleManager.getPopularityImpact(me);
        const stock = CastleLifeState.foodStock[me] ?? CastleLifeState.foodStock[0];
        const pop = impact.total;

        if (this.modalPopScore) this.modalPopScore.textContent = `${pop} / 100`;
        if (this.popBreakdownRations) {
            this.popBreakdownRations.textContent = (impact.rations >= 0 ? '+' : '') + impact.rations;
            this.popBreakdownRations.style.color = impact.rations >= 0 ? '#4ade80' : '#ef4444';
        }
        if (this.popBreakdownDiversity) {
            this.popBreakdownDiversity.textContent = (impact.diversity >= 0 ? '+' : '') + impact.diversity;
            this.popBreakdownDiversity.style.color = impact.diversity >= 0 ? '#4ade80' : '#ef4444';
        }
        if (this.popBreakdownAle) {
            this.popBreakdownAle.textContent = (impact.ale >= 0 ? '+' : '') + impact.ale;
            this.popBreakdownAle.style.color = impact.ale >= 0 ? '#4ade80' : '#ef4444';
        }
        if (this.popBreakdownTaxes) {
            this.popBreakdownTaxes.textContent = (impact.taxes >= 0 ? '+' : '') + impact.taxes;
            this.popBreakdownTaxes.style.color = impact.taxes >= 0 ? '#4ade80' : '#ef4444';
        }
        if (this.popEffectsText) {
            const setEffect = (prefix: string, body: string) => {
                const strong = document.createElement('strong');
                strong.textContent = 'Current Effects:';
                this.popEffectsText!.replaceChildren(
                    document.createTextNode(`${prefix} `),
                    strong,
                    document.createTextNode(` ${body}`),
                );
            };
            if (pop >= 80) setEffect('✨', 'Thriving Realm (+25% Economy Speed, Rapid Peasant Influx, +10% Morale).');
            else if (pop >= 50) setEffect('✨', 'Stable Realm (+0% Economy Speed, Normal Migration).');
            else if (pop >= 35) setEffect('⚠️', 'Grumbling Realm (-15% Economy Speed, Migration Halted).');
            else setEffect('🔥', 'Peasant Revolts! Workers Deserting the Castle!');
        }

        if (this.stockBread) this.stockBread.textContent = Math.floor(stock.bread).toString();
        if (this.stockApples) this.stockApples.textContent = Math.floor(stock.apples).toString();
        if (this.stockMeat) this.stockMeat.textContent = Math.floor(stock.meat).toString();
        if (this.stockAle) this.stockAle.textContent = Math.floor(stock.ale).toString();
        if (this.stockPitch) this.stockPitch.textContent = Math.floor(stock.pitch).toString();

        const rNames = ['No Rations (-16 Pop)', 'Half Rations (-8 Pop)', 'Normal Rations (+0 Pop)', 'Double Rations (+8 Pop)', 'Triple Rations (+16 Pop)'];
        if (this.rationLevelLabel) this.rationLevelLabel.textContent = rNames[CastleLifeState.rationLevel[me]] || 'Normal';

        const tVal = CastleLifeState.taxRate[me];
        const tNames: Record<number, string> = {
            '-4': 'Generous Bribes (+12 Pop, -30g/m)',
            '-2': 'Small Handouts (+6 Pop, -15g/m)',
            '0': 'No Taxes (0g/min)',
            '2': 'Moderate Taxes (-6 Pop, +25g/m)',
            '4': 'High Taxes (-12 Pop, +45g/m)',
            '6': 'Cruel Taxes (-18 Pop, +70g/m)',
            '8': 'Extortion (-24 Pop, +90g/m)'
        };
        if (this.taxRateLabel) this.taxRateLabel.textContent = tNames[tVal] || `${tVal > 0 ? '+' : ''}${tVal * 10}g Taxes`;

        const aNames = ['No Ale (+0 Pop)', 'Small (+4 Pop)', 'Generous (+8 Pop)', 'Drunken Feasts (+16 Pop)'];
        if (this.aleLevelLabel) this.aleLevelLabel.textContent = aNames[CastleLifeState.aleConsumption[me]] || 'Small';

        if (this.rationSlider && parseInt(this.rationSlider.value) !== CastleLifeState.rationLevel[me]) {
            this.rationSlider.value = CastleLifeState.rationLevel[me].toString();
        }
        if (this.taxSlider && parseInt(this.taxSlider.value) !== CastleLifeState.taxRate[me]) {
            this.taxSlider.value = CastleLifeState.taxRate[me].toString();
        }
        if (this.aleSlider && parseInt(this.aleSlider.value) !== CastleLifeState.aleConsumption[me]) {
            this.aleSlider.value = CastleLifeState.aleConsumption[me].toString();
        }
    }

    public update(): void {
        const pop = CastleLifeState.popularity[this.game.localPlayerIndex] ?? 75;
        if (this.popText) this.popText.textContent = `${pop}% Pop`;
        if (this.popIcon) {
            if (pop >= 80) this.popIcon.textContent = '😊';
            else if (pop >= 50) this.popIcon.textContent = '😐';
            else this.popIcon.textContent = '😡';
        }
        if (this.badge) {
            if (pop >= 80) {
                this.badge.style.borderColor = '#22c55e';
                if (this.popText) this.popText.style.color = '#4ade80';
            } else if (pop >= 50) {
                this.badge.style.borderColor = '#eab308';
                if (this.popText) this.popText.style.color = '#facc15';
            } else {
                this.badge.style.borderColor = '#dc2626';
                if (this.popText) this.popText.style.color = '#ef4444';
            }
        }
        this.renderModal();
    }
}
