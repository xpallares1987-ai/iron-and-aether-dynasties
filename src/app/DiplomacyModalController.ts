import type { Game } from '../Game';
import { CityStates, MajorDiplomacy } from '../ecs/Components';
import { h, lucideIcon } from '../ui/dom';
import { refreshIcons } from '../ui/IconHelper';

export function createDiplomacyModalController(
    game: Game,
    onUpdateUI: () => void,
    bindDomListeners: boolean = true,
) {
    const diplomacyModal = document.getElementById('diplomacy-modal') as HTMLElement | null;
    const diplomacyContentBody = document.getElementById('diplomacy-content-body') as HTMLElement | null;
    const diplomacyToggleBtn = document.getElementById('diplomacy-toggle-btn');
    const diplomacyModalCloseBtn = document.getElementById('diplomacy-modal-close-btn');

    function renderDiplomacyUI() {
        if (!diplomacyContentBody) return;

        const rel = MajorDiplomacy.aiRelation;
        const relColor = rel >= 50 ? '#10b981' : (rel >= 0 ? '#38bdf8' : (rel >= -40 ? '#f59e0b' : '#ef4444'));
        const relStatus = rel >= 50 ? 'Allied Pact' : (rel >= 0 ? 'Peaceful / Neutral' : (rel >= -40 ? 'Tense Rivalry' : 'Bitter Total War'));
        const napSecs = Math.ceil(MajorDiplomacy.napTimer);
        const demanded = MajorDiplomacy.tributeDemanded;
        const demandSecs = Math.ceil(MajorDiplomacy.tributeDemandTimer);

        const dipAction = (
            name: Parameters<typeof game.requestUiAction>[0],
            args: Parameters<typeof game.requestUiAction>[1] = {},
        ) => {
            game.audio.playUIClick();
            game.requestUiAction(name, args);
            setTimeout(() => {
                renderDiplomacyUI();
                onUpdateUI();
            }, 300);
        };

        const majorCard = h('div', {
            style: 'background: rgba(15, 23, 42, 0.7); border: 1px solid #334155; border-radius: 8px; padding: 16px; margin-bottom: 18px;',
        },
            h('div', { style: 'display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px;' },
                h('div', null,
                    h('h3', { style: 'margin: 0; font-size: 1.15rem; color: #f8fafc;' },
                        'Enemy Faction: ',
                        h('span', { style: 'color: #ef4444;' }, game.aiFaction),
                    ),
                    h('div', { style: `font-size: 0.85rem; color: ${relColor}; font-weight: bold; margin-top: 2px;` },
                        `Diplomatic State: ${relStatus} (${rel > 0 ? '+' : ''}${rel}/100)`,
                    ),
                ),
                h('div', { style: 'text-align: right;' },
                    napSecs > 0
                        ? h('span', { style: 'background: #10b981; color: #fff; font-size: 0.8rem; font-weight: bold; padding: 4px 10px; border-radius: 4px; display: inline-flex; align-items: center; gap: 4px;' },
                            lucideIcon('shield'),
                            ` Non-Aggression Pact (${napSecs}s)`,
                        )
                        : h('span', { style: 'background: #ef4444; color: #fff; font-size: 0.8rem; font-weight: bold; padding: 4px 10px; border-radius: 4px;' },
                            'State of Hostilities',
                        ),
                ),
            ),
            demanded > 0
                ? h('div', { style: 'background: rgba(220, 38, 38, 0.25); border: 1px solid #ef4444; border-radius: 6px; padding: 10px 14px; margin-bottom: 14px; display: flex; justify-content: space-between; align-items: center;' },
                    h('div', null,
                        h('strong', { style: 'color: #fca5a5;' }, 'ENEMY TRIBUTE DEMAND'),
                        h('div', { style: 'font-size: 0.85rem; color: #fecaca;' }, `Enemy demands ${demanded} Gold or launches an all-out offensive in ${demandSecs}s.`),
                    ),
                    h('div', { style: 'display: flex; gap: 8px;' },
                        h('button', {
                            className: 'primary-btn dip-pay-extortion',
                            style: 'background: #f59e0b; padding: 6px 12px; font-size: 0.8rem; font-weight: bold;',
                            onClick: () => dipAction('payExtortionTribute'),
                        }, `Pay ${demanded}g (60s Truce)`),
                        h('button', {
                            className: 'secondary-btn dip-reject-extortion',
                            style: 'background: #991b1b; padding: 6px 12px; font-size: 0.8rem; font-weight: bold;',
                            onClick: () => dipAction('rejectExtortionTribute'),
                        }, 'Reject (War)'),
                    ),
                )
                : null,
            h('div', { style: 'display: flex; gap: 10px; flex-wrap: wrap;' },
                napSecs <= 0
                    ? h('button', {
                        className: 'primary-btn dip-propose-nap',
                        style: 'background: #0284c7; padding: 7px 14px; font-size: 0.85rem; font-weight: bold; display: flex; align-items: center; gap: 6px;',
                        onClick: () => dipAction('proposeNonAggressionPact'),
                    }, lucideIcon('shield'), ' Propose Non-Aggression Pact [100g] (120s)')
                    : h('button', {
                        className: 'secondary-btn dip-break-nap',
                        style: 'background: #b91c1c; padding: 7px 14px; font-size: 0.85rem; font-weight: bold; display: flex; align-items: center; gap: 6px;',
                        onClick: () => dipAction('breakNonAggressionPact'),
                    }, lucideIcon('shield-alert'), ' Break Treaty & Attack'),
                h('button', {
                    className: 'secondary-btn dip-send-gift',
                    style: 'background: #15803d; padding: 7px 14px; font-size: 0.85rem; font-weight: bold; display: flex; align-items: center; gap: 6px;',
                    onClick: () => dipAction('sendDiplomaticGift'),
                }, lucideIcon('coins'), ' Send 100g Diplomatic Gift (+20 Favor)'),
            ),
        );

        const perkMap: Record<string, { title: string; desc: string }> = {
            centaur: { title: 'Plains Strider', desc: '+15% Army Movement Speed' },
            goblin: { title: 'Trade Monopoly', desc: '+25g/min trickle & 20% market/mercenary discount' },
            troll: { title: 'Glacial Ward', desc: '+20% Frost resistance & slowing frost aura defense' },
        };

        const csCards: HTMLElement[] = [];
        for (const cs of CityStates) {
            if (cs.isRazed) continue;
            const me = game.localPlayerIndex;
            const isSuzerain = cs.suzerain === me;
            const suzTitle = isSuzerain ? 'YOU (Suzerain)' : (cs.suzerain === 1 - me ? 'ENEMY' : 'Autonomous');
            const perk = perkMap[cs.type] || { title: 'Autonomous', desc: 'Resource trade shipments' };

            csCards.push(
                h('div', { style: `background: rgba(30, 41, 59, 0.7); border: 1px solid ${isSuzerain ? '#3b82f6' : '#475569'}; border-radius: 8px; padding: 14px;` },
                    h('div', { style: 'display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 8px;' },
                        h('h4', { style: 'margin: 0; font-size: 0.95rem; color: #f8fafc;' }, cs.name),
                        h('span', { style: `font-size: 0.75rem; font-weight: bold; color: ${isSuzerain ? '#60a5fa' : '#94a3b8'};` }, suzTitle),
                    ),
                    h('div', { style: 'margin-bottom: 8px; font-size: 0.8rem; color: #94a3b8;' },
                        h('strong', null, 'Perk: '),
                        h('span', { style: 'color: #fbbf24;' }, perk.title),
                        ` (${perk.desc})`,
                    ),
                    h('div', { style: 'margin-bottom: 10px;' },
                        h('div', { style: 'display: flex; justify-content: space-between; font-size: 0.75rem; color: #cbd5e1; margin-bottom: 3px;' },
                            h('span', null, 'Player Influence: ', h('strong', { style: 'color: #60a5fa;' }, `${cs.playerInfluence}/100`)),
                            h('span', null, 'AI: ', h('strong', { style: 'color: #f87171;' }, `${cs.aiInfluence}/100`)),
                        ),
                        h('div', { style: 'height: 6px; background: #334155; border-radius: 3px; overflow: hidden; display: flex;' },
                            h('div', { style: `width: ${cs.playerInfluence}%; background: #3b82f6;` }),
                            h('div', { style: `width: ${cs.aiInfluence}%; background: #ef4444;` }),
                        ),
                    ),
                    h('div', { style: 'display: flex; gap: 6px;' },
                        h('button', {
                            className: 'primary-btn dip-tribute-gold',
                            style: 'padding: 5px 8px; font-size: 0.75rem; font-weight: bold; flex: 1;',
                            onClick: () => dipAction('cityStateGoldTribute', { actor: cs.id }),
                        }, 'Gift 100g (+25)'),
                        h('button', {
                            className: 'secondary-btn dip-tribute-mat',
                            style: 'padding: 5px 8px; font-size: 0.75rem; font-weight: bold; flex: 1;',
                            onClick: () => dipAction('cityStateMaterialTribute', { actor: cs.id }),
                        }, 'Gift Mats (+25)'),
                    ),
                ),
            );
        }

        diplomacyContentBody.replaceChildren(
            majorCard,
            h('h3', { style: 'margin: 0 0 10px 0; font-size: 1.15rem; color: #fbbf24; display: flex; align-items: center; gap: 6px;' },
                lucideIcon('crown'),
                ' Minor Neutral City-States & Fealty',
            ),
            h('div', { style: 'display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 12px;' }, ...csCards),
        );

        refreshIcons(diplomacyContentBody);
    }

    function openDiplomacyModal() {
        if (!diplomacyModal) return;
        game.audio.playUIClick();
        diplomacyModal.classList.remove('hidden');
        renderDiplomacyUI();
    }

    if (bindDomListeners) {
        if (diplomacyToggleBtn) diplomacyToggleBtn.addEventListener('click', openDiplomacyModal);
        if (diplomacyModalCloseBtn) {
            diplomacyModalCloseBtn.addEventListener('click', () => {
                game.audio.playUIClick();
                diplomacyModal?.classList.add('hidden');
            });
        }
    }

    return { openDiplomacyModal, renderDiplomacyUI };
}
