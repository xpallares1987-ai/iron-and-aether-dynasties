import type { Game } from '../../Game';
import { Masks, ComponentMask, Selected, Faction, Combat, MAX_ENTITIES } from '../../ecs/Components';
import { ITEM_DATABASE, RECIPES } from '../../items/ItemDatabase';
import { refreshIcons } from '../IconHelper';

export class RecipeBookModal {
    private game: Game;
    private modal: HTMLElement | null;
    private list: HTMLElement | null;
    private triggerBtn: HTMLElement | null;
    private closeBtn: HTMLElement | null;
    private doneBtn: HTMLElement | null;

    constructor(game: Game) {
        this.game = game;
        this.modal = document.getElementById('recipe-book-modal');
        this.list = document.getElementById('recipe-book-list');
        this.triggerBtn = document.getElementById('recipe-book-btn');
        this.closeBtn = document.getElementById('recipe-modal-close-btn');
        this.doneBtn = document.getElementById('recipe-modal-done-btn');

        if (this.triggerBtn) {
            this.triggerBtn.addEventListener('click', () => this.open());
        }
        if (this.closeBtn) {
            this.closeBtn.addEventListener('click', () => this.close());
        }
        if (this.doneBtn) {
            this.doneBtn.addEventListener('click', () => this.close());
        }
    }

    public open(): void {
        if (!this.modal || !this.list) return;
        this.game.audio.playUIClick();
        this.modal.classList.remove('hidden');
        this.render();
    }

    public close(): void {
        if (!this.modal) return;
        this.game.audio.playUIClick();
        this.modal.classList.add('hidden');
    }

    public isOpen(): boolean {
        return !!this.modal && !this.modal.classList.contains('hidden');
    }

    public render(): void {
        if (!this.modal || !this.list) return;

        // Find selected hero or primary player hero
        let activeHeroId = -1;
        for (let i = 0; i < MAX_ENTITIES; i++) {
            if ((Masks[i] & ComponentMask.Selected) !== 0 && Selected[i] === 1 && Faction[i] === 0 && this.game.heroManager.isHero(i)) {
                activeHeroId = i;
                break;
            }
        }
        if (activeHeroId === -1) {
            for (let i = 0; i < MAX_ENTITIES; i++) {
                if (Faction[i] === 0 && this.game.heroManager.isHero(i) && Combat.hp[i] > 0) {
                    activeHeroId = i;
                    break;
                }
            }
        }

        const heroInv = activeHeroId !== -1 ? this.game.heroManager.getInventory(activeHeroId) : [];
        const heroItemIds = heroInv.filter(Boolean).map(s => s!.itemId);

        let html = '';
        for (const rec of RECIPES) {
            const targetDef = ITEM_DATABASE[rec.resultId];
            if (!targetDef) continue;

            const hasAllIngredients = rec.ingredients.every((reqId: string) => heroItemIds.includes(reqId));

            html += `
            <div style="background: rgba(0,0,0,0.5); border: 1px solid ${hasAllIngredients ? '#fbbf24' : 'rgba(255,255,255,0.1)'}; border-radius: 8px; padding: 14px; display: flex; flex-direction: column; gap: 10px;">
                <div style="display: flex; justify-content: space-between; align-items: flex-start;">
                    <div style="display: flex; align-items: center; gap: 10px;">
                        <div style="width: 38px; height: 38px; background: rgba(0,0,0,0.6); border: 2px solid #${targetDef.color.toString(16).padStart(6, '0')}; border-radius: 6px; display: flex; align-items: center; justify-content: center;">
                            <i data-lucide="${targetDef.icon}" style="color: #${targetDef.color.toString(16).padStart(6, '0')}; width: 22px; height: 22px;"></i>
                        </div>
                        <div>
                            <div style="font-weight: bold; font-size: 1.1rem; color: #f3f4f6;">${targetDef.name}</div>
                            <div style="font-size: 0.8rem; color: #9ca3af;">${targetDef.description}</div>
                        </div>
                    </div>
                    ${hasAllIngredients ? '<span style="background: #10b981; color: #fff; font-size: 0.75rem; font-weight: bold; padding: 3px 8px; border-radius: 4px;">READY TO CRAFT</span>' : '<span style="background: #4b5563; color: #d1d5db; font-size: 0.75rem; padding: 3px 8px; border-radius: 4px;">COMPONENTS NEEDED</span>'}
                </div>

                <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap; background: rgba(0,0,0,0.3); padding: 8px 12px; border-radius: 6px;">
                    <span style="font-size: 0.8rem; color: #fbbf24; font-weight: bold;">Ingredients:</span>
                    ${rec.ingredients.map((reqId: string) => {
                        const ingDef = ITEM_DATABASE[reqId];
                        const hasIng = heroItemIds.includes(reqId);
                        return `
                            <div style="display: flex; align-items: center; gap: 4px; background: ${hasIng ? 'rgba(16,185,129,0.2)' : 'rgba(239,68,68,0.1)'}; border: 1px solid ${hasIng ? '#10b981' : '#ef4444'}; padding: 3px 8px; border-radius: 4px; font-size: 0.75rem; color: ${hasIng ? '#34d399' : '#fca5a5'};">
                                <i data-lucide="${ingDef?.icon || 'sparkles'}" style="width: 14px; height: 14px;"></i>
                                <span>${ingDef?.name || reqId}</span>
                                ${hasIng ? '✓' : '✕'}
                            </div>
                        `;
                    }).join('<span style="color:#9ca3af; font-size:0.8rem;">+</span>')}
                </div>

                ${hasAllIngredients && activeHeroId !== -1 ? `
                    <div style="display: flex; justify-content: flex-end;">
                        <button class="primary-btn synthesize-btn" data-result="${rec.resultId}" data-hero="${activeHeroId}" style="background: #f59e0b; padding: 6px 16px; font-size: 0.85rem; font-weight: bold;">
                            Auto-Synthesize Now
                        </button>
                    </div>
                ` : ''}
            </div>
            `;
        }

        this.list.innerHTML = html;
        this.list.querySelectorAll('.synthesize-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                const hId = parseInt(btn.getAttribute('data-hero')!);
                this.game.audio.playUIClick();
                this.game.heroManager.checkAndPerformSynthesis(hId);
                this.open();
            });
        });

        if (this.modal) refreshIcons(this.modal);
    }
}
