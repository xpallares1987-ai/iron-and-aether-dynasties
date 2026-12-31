import type { Game } from '../Game';
import { ActiveEntities, Combat, ComponentMask, Faction, Masks, Selected } from '../ecs/Components';
import { ITEM_DATABASE, RECIPES } from '../items/ItemDatabase';
import { h, lucideIcon } from '../ui/dom';
import { refreshIcons } from '../ui/IconHelper';

export function createRecipeBookController(game: Game, bindDomListeners: boolean = true) {
    const recipeBookModal = document.getElementById('recipe-book-modal') as HTMLElement | null;
    const recipeBookList = document.getElementById('recipe-book-list') as HTMLElement | null;
    const recipeBookBtn = document.getElementById('recipe-book-btn') as HTMLElement | null;
    const recipeModalCloseBtn = document.getElementById('recipe-modal-close-btn') as HTMLElement | null;
    const recipeModalDoneBtn = document.getElementById('recipe-modal-done-btn') as HTMLElement | null;

    function openRecipeBookModal() {
        if (!recipeBookModal || !recipeBookList) return;
        game.audio.playUIClick();
        recipeBookModal.classList.remove('hidden');

        let activeHeroId = -1;
        const activeCount = ActiveEntities.count;
        const activeDense = ActiveEntities.dense;
        for (let k = 0; k < activeCount; k++) {
            const i = activeDense[k];
            if ((Masks[i] & ComponentMask.Selected) !== 0 && Selected[i] === 1 && Faction[i] === game.localPlayerIndex && game.heroManager.isHero(i)) {
                activeHeroId = i;
                break;
            }
        }
        if (activeHeroId === -1) {
            for (let k = 0; k < activeCount; k++) {
                const i = activeDense[k];
                if (Faction[i] === game.localPlayerIndex && game.heroManager.isHero(i) && Combat.hp[i] > 0) {
                    activeHeroId = i;
                    break;
                }
            }
        }

        const heroInv = activeHeroId !== -1 ? game.heroManager.getInventory(activeHeroId) : [];
        const heroItemIds = heroInv.filter(Boolean).map((s) => s!.itemId);

        const recipeCards: HTMLElement[] = [];
        for (const rec of RECIPES) {
            const targetDef = ITEM_DATABASE[rec.resultId];
            if (!targetDef) continue;

            const hasAllIngredients = rec.ingredients.every((reqId: string) => heroItemIds.includes(reqId));
            const targetHex = `#${targetDef.color.toString(16).padStart(6, '0')}`;

            const ingChildren: HTMLElement[] = [
                h('span', { style: 'font-size: 0.8rem; color: #fbbf24; font-weight: bold;' }, 'Ingredients:'),
            ];
            rec.ingredients.forEach((reqId: string, idx: number) => {
                if (idx > 0) {
                    ingChildren.push(h('span', { style: 'color:#9ca3af; font-size:0.8rem;' }, '+'));
                }
                const ingDef = ITEM_DATABASE[reqId];
                const hasIng = heroItemIds.includes(reqId);
                ingChildren.push(
                    h('div', {
                        style: `display: flex; align-items: center; gap: 4px; background: ${hasIng ? 'rgba(16,185,129,0.2)' : 'rgba(239,68,68,0.1)'}; border: 1px solid ${hasIng ? '#10b981' : '#ef4444'}; padding: 3px 8px; border-radius: 4px; font-size: 0.75rem; color: ${hasIng ? '#34d399' : '#fca5a5'};`,
                    },
                        lucideIcon(ingDef?.icon || 'sparkles', 'width: 14px; height: 14px;'),
                        h('span', null, ingDef?.name || reqId),
                        hasIng ? ' OK' : ' Missing',
                    ),
                );
            });

            recipeCards.push(
                h('div', {
                    style: `background: rgba(0,0,0,0.5); border: 1px solid ${hasAllIngredients ? '#fbbf24' : 'rgba(255,255,255,0.1)'}; border-radius: 8px; padding: 14px; display: flex; flex-direction: column; gap: 10px;`,
                },
                    h('div', { style: 'display: flex; justify-content: space-between; align-items: flex-start;' },
                        h('div', { style: 'display: flex; align-items: center; gap: 10px;' },
                            h('div', { style: `width: 38px; height: 38px; background: rgba(0,0,0,0.6); border: 2px solid ${targetHex}; border-radius: 6px; display: flex; align-items: center; justify-content: center;` },
                                lucideIcon(targetDef.icon, `color: ${targetHex}; width: 22px; height: 22px;`),
                            ),
                            h('div', null,
                                h('div', { style: 'font-weight: bold; font-size: 1.1rem; color: #f3f4f6;' }, targetDef.name),
                                h('div', { style: 'font-size: 0.8rem; color: #9ca3af;' }, targetDef.description),
                            ),
                        ),
                        hasAllIngredients
                            ? h('span', { style: 'background: #10b981; color: #fff; font-size: 0.75rem; font-weight: bold; padding: 3px 8px; border-radius: 4px;' }, 'READY')
                            : h('span', { style: 'background: #4b5563; color: #d1d5db; font-size: 0.75rem; padding: 3px 8px; border-radius: 4px;' }, 'LOCKED'),
                    ),
                    h('div', { style: 'display: flex; align-items: center; gap: 8px; flex-wrap: wrap; background: rgba(0,0,0,0.3); padding: 8px 12px; border-radius: 6px;' }, ...ingChildren),
                    hasAllIngredients && activeHeroId !== -1
                        ? h('div', { style: 'display: flex; justify-content: flex-end;' },
                            h('button', {
                                className: 'primary-btn synthesize-btn',
                                style: 'background: #f59e0b; padding: 6px 16px; font-size: 0.85rem; font-weight: bold;',
                                onClick: () => {
                                    game.audio.playUIClick();
                                    game.heroManager.checkAndPerformSynthesis(activeHeroId);
                                    openRecipeBookModal();
                                },
                            }, 'Auto-Synthesize Now'),
                        )
                        : null,
                ),
            );
        }

        recipeBookList.replaceChildren(...recipeCards);
        refreshIcons(recipeBookModal);
    }

    if (bindDomListeners) {
        if (recipeBookBtn) recipeBookBtn.addEventListener('click', openRecipeBookModal);
        if (recipeModalCloseBtn) {
            recipeModalCloseBtn.addEventListener('click', () => {
                game.audio.playUIClick();
                recipeBookModal?.classList.add('hidden');
            });
        }
        if (recipeModalDoneBtn) {
            recipeModalDoneBtn.addEventListener('click', () => {
                game.audio.playUIClick();
                recipeBookModal?.classList.add('hidden');
            });
        }
    }

    return { openRecipeBookModal };
}
