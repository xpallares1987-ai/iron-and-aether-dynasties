import type { Game } from '../../Game';
import { ComponentMask, Transform, Render, Faction, UnitType, Combat, DynasticAgeState } from '../../ecs/Components';
import { refreshIcons } from '../IconHelper';
import { h, lucideIcon } from '../dom';

export class DynasticAgeModal {
    private game: Game;
    private modal: HTMLElement | null;
    private contentBody: HTMLElement | null;
    private closeBtn: HTMLElement | null;
    private ageBadge: HTMLElement | null;
    private ageUpBtn: HTMLElement | null;
    private ageText: HTMLElement | null;
    private victoryCountdownBanner: HTMLElement | null;
    private victoryCountdownTitle: HTMLElement | null;
    private victoryCountdownTimer: HTMLElement | null;

    constructor(game: Game) {
        this.game = game;

        this.modal = document.getElementById('age-up-modal');
        this.contentBody = document.getElementById('age-up-content-body');
        this.closeBtn = document.getElementById('age-up-modal-close-btn');
        this.ageBadge = document.getElementById('dynastic-age-badge');
        this.ageUpBtn = document.getElementById('dynastic-age-up-btn');
        this.ageText = document.getElementById('dynastic-age-text');
        this.victoryCountdownBanner = document.getElementById('victory-countdown-banner');
        this.victoryCountdownTitle = document.getElementById('victory-countdown-title');
        this.victoryCountdownTimer = document.getElementById('victory-countdown-timer');

        if (this.closeBtn) {
            this.closeBtn.addEventListener('click', () => this.close());
        }
        if (this.ageBadge) {
            this.ageBadge.addEventListener('click', () => this.open());
        }
        if (this.ageUpBtn) {
            this.ageUpBtn.addEventListener('click', () => this.open());
        }
    }

    public open(): void {
        if (!this.modal) return;
        this.game.audio.playUIClick();
        this.modal.classList.remove('hidden');
        this.render();
    }

    public close(): void {
        this.game.audio.playUIClick();
        if (this.modal) this.modal.classList.add('hidden');
    }

    public isOpen(): boolean {
        return !!this.modal && !this.modal.classList.contains('hidden');
    }

    public render(): void {
        if (!this.contentBody) return;

        const dm = this.game.dynasticManager;
        const me = this.game.localPlayerIndex;
        const currentAge = DynasticAgeState.currentAge[me] || 1;
        const targetAge = currentAge + 1;
        const pFaction = this.game.localFaction || 'Humans';

        if (currentAge >= 4) {
            const wonderCost = dm.getWonderCost();
            const canAffordWonder = dm.canAffordWonder(me);

            const constructBtn = h('button', {
                id: 'construct-wonder-btn',
                className: 'secondary-btn',
                disabled: !canAffordWonder,
                style: `padding: 8px 24px; font-size: 1rem; background: ${canAffordWonder ? '#d97706' : '#334155'}; border-color: ${canAffordWonder ? '#f59e0b' : '#64748b'}; color: #fff; cursor: ${canAffordWonder ? 'pointer' : 'not-allowed'};`,
                onClick: () => {
                    if (!canAffordWonder) return;
                    if (!this.game.spendFor(me, { gold: wonderCost.gold, wood: wonderCost.wood, stone: wonderCost.stone })) return;
                    this.game.audio.playSpatial('build', this.game.camera.x, this.game.camera.y, 0, 0);

                    const basePos = me === 0 ? this.game.mapManager.playerBase : this.game.mapManager.enemyBase;
                    const wid = this.game.ecs.createEntity(
                        ComponentMask.Transform | ComponentMask.Render | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType
                    );
                    if (wid !== -1) {
                        Transform.x[wid] = basePos.x + (me === 0 ? 120 : -120);
                        Transform.y[wid] = basePos.y;
                        Faction[wid] = me;
                        Render.radius[wid] = 45;
                        Render.color[wid] = 0xf59e0b;
                        UnitType[wid] = 194;
                        Combat.hp[wid] = 6000;
                        Combat.maxHp[wid] = 6000;
                        DynasticAgeState.wonderEntityId[me] = wid;
                    }

                    this.close();
                },
            }, canAffordWonder ? '🏛️ Construct Wonder of the World' : '⚠️ Insufficient Resources for Wonder');

            const header = h('div', { style: 'text-align: center; margin-bottom: 20px;' },
                h('h3', { style: 'margin: 0; color: #fbbf24; font-size: 1.3rem;' }, 'Imperial Age IV Milestone Reached'),
                h('p', { style: 'color: #94a3b8; font-size: 0.85rem;' }, 'Construct your Civilization\'s Monumental Wonder of the World to initiate the 10-Minute Wonder Victory Countdown.'),
            );

            const card = h('div', {
                style: 'background: rgba(30, 41, 59, 0.85); border: 2px solid #f59e0b; border-radius: 8px; padding: 18px; max-width: 600px; margin: 0 auto; box-shadow: 0 0 20px rgba(245, 158, 11, 0.3);',
            },
                h('div', { style: 'display: flex; align-items: center; gap: 12px; margin-bottom: 12px;' },
                    lucideIcon('crown', 'color: #f59e0b; width: 36px; height: 36px;'),
                    h('div', null,
                        h('h4', { style: 'margin: 0; color: #f8fafc; font-size: 1.2rem;' }, 'Monumental Wonder of the World'),
                        h('span', { style: 'font-size: 0.8rem; color: #f59e0b; font-weight: bold;' }, 'World Wonder Victory Condition'),
                    ),
                ),
                h('p', { style: 'color: #cbd5e1; font-size: 0.85rem; margin-bottom: 12px;' },
                    'Completing this colossal architectural marvel will initiate a 10-minute global defense timer. Defend it from all enemy assaults to achieve absolute victory.',
                ),
                h('div', {
                    style: 'background: rgba(15, 23, 42, 0.7); border: 1px solid #475569; border-radius: 6px; padding: 10px; margin-bottom: 15px; font-size: 0.85rem; color: #f8fafc; display: flex; justify-content: space-around;',
                },
                    h('span', null, `🪙 ${wonderCost.gold} Gold`),
                    h('span', null, `🌲 ${wonderCost.wood} Wood`),
                    h('span', null, `⛰️ ${wonderCost.stone} Stone`),
                ),
                h('div', { style: 'text-align: center;' }, constructBtn),
            );

            this.contentBody.replaceChildren(header, card);
            refreshIcons(this.contentBody);
            return;
        }

        const choices = dm.getLandmarkChoicesForFaction(pFaction, targetAge);
        const cost = dm.getAgeUpCost(targetAge);
        const canAfford = dm.canAffordAgeUp(me, targetAge);

        const header = h('div', { style: 'text-align: center; margin-bottom: 20px;' },
            h('h3', { style: 'margin: 0; color: #fbbf24; font-size: 1.3rem;' }, `Transition: ${dm.getAgeName(currentAge)} ➔ ${dm.getAgeName(targetAge)}`),
            h('p', { style: 'color: #94a3b8; font-size: 0.85rem;' }, 'Select 1 Asymmetrical Landmark to construct. Each Landmark provides unique global empire bonuses.'),
            h('div', {
                style: 'display: inline-flex; gap: 15px; background: rgba(15, 23, 42, 0.8); border: 1px solid #475569; border-radius: 6px; padding: 6px 16px; margin-top: 6px; font-size: 0.85rem; color: #f8fafc;',
            },
                h('span', null, '🌾 Cost: ', h('strong', null, `${cost.food} Food`)),
                h('span', null, '🪙 Cost: ', h('strong', null, `${cost.gold} Gold`)),
            ),
        );

        const grid = h('div', { style: 'display: grid; grid-template-columns: repeat(2, 1fr); gap: 18px; margin-bottom: 20px;' },
            ...choices.map(c => {
                const hex = '#' + c.color.toString(16).padStart(6, '0');
                const btn = h('button', {
                    className: 'secondary-btn construct-landmark-btn',
                    disabled: !canAfford,
                    attrs: { 'data-type': String(c.unitType) },
                    style: `width: 100%; padding: 8px 12px; font-size: 0.9rem; background: ${canAfford ? '#0284c7' : '#334155'}; border-color: ${canAfford ? '#38bdf8' : '#64748b'}; color: #fff; cursor: ${canAfford ? 'pointer' : 'not-allowed'};`,
                    onClick: () => {
                        if (!canAfford) return;
                        if (!this.game.spendFor(me, { food: cost.food, gold: cost.gold })) return;
                        this.game.audio.playUIClick();

                        const basePos = me === 0 ? this.game.mapManager.playerBase : this.game.mapManager.enemyBase;
                        const lid = this.game.ecs.createEntity(
                            ComponentMask.Transform | ComponentMask.Render | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType
                        );
                        if (lid !== -1) {
                            Transform.x[lid] = basePos.x + (targetAge === 2 ? -90 : (targetAge === 3 ? 90 : 0));
                            Transform.y[lid] = basePos.y + (targetAge === 4 ? 90 : -70);
                            Faction[lid] = me;
                            Render.radius[lid] = 30;
                            Render.color[lid] = 0xfbbf24;
                            UnitType[lid] = c.unitType;
                            Combat.hp[lid] = 2500;
                            Combat.maxHp[lid] = 2500;
                        }

                        dm.completeAgeUp(me, targetAge, c.unitType);
                        this.close();
                    },
                }, canAfford ? '🏗️ Construct & Advance Age' : `⚠️ Need ${cost.food} Food / ${cost.gold} Gold`);

                return h('div', {
                    style: `background: rgba(30, 41, 59, 0.85); border: 2px solid ${hex}; border-radius: 8px; padding: 18px; display: flex; flex-direction: column; justify-content: space-between; box-shadow: 0 0 15px rgba(251, 191, 36, 0.15);`,
                },
                    h('div', null,
                        h('div', { style: 'display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 8px;' },
                            h('div', null,
                                h('h4', { style: 'margin: 0; color: #f8fafc; font-size: 1.15rem;' }, c.name),
                                h('span', { style: `font-size: 0.75rem; background: #1e293b; color: ${hex}; border: 1px solid ${hex}; padding: 2px 6px; border-radius: 4px; font-weight: bold;` }, c.focus),
                            ),
                        ),
                        h('p', { style: 'color: #cbd5e1; font-size: 0.85rem; margin-bottom: 12px; line-height: 1.4;' }, c.description),
                        h('div', { style: 'background: rgba(15, 23, 42, 0.8); border: 1px solid #334155; border-radius: 6px; padding: 8px 12px; font-size: 0.8rem; color: #fbbf24; margin-bottom: 14px;' },
                            h('strong', null, '⚡ Landmark Perk: '),
                            c.perkSummary,
                        ),
                    ),
                    btn,
                );
            }),
        );

        this.contentBody.replaceChildren(header, grid);
        refreshIcons(this.contentBody);
    }

    public update(): void {
        const dm = this.game.dynasticManager;
        if (!dm) return;

        const me = this.game.localPlayerIndex;
        const curAge = DynasticAgeState.currentAge[me] || 1;
        if (this.ageText) {
            this.ageText.textContent = curAge === 1 ? 'Age I' : (curAge === 2 ? 'Age II' : (curAge === 3 ? 'Age III' : 'Age IV'));
        }

        if (this.ageUpBtn) {
            if (curAge < 4) {
                this.ageUpBtn.style.display = 'inline-block';
                this.ageUpBtn.textContent = `⬆️ Age ${curAge + 1}`;
            } else {
                this.ageUpBtn.style.display = 'inline-block';
                this.ageUpBtn.textContent = '🏛️ Wonder';
            }
        }

        if (this.victoryCountdownBanner && this.victoryCountdownTitle && this.victoryCountdownTimer) {
            let activeTimer = 0;
            let timerTitle = '';

            for (let f = 0; f < 4; f++) {
                if (DynasticAgeState.wonderVictoryTimer[f] > 0) {
                    activeTimer = DynasticAgeState.wonderVictoryTimer[f];
                    timerTitle = f === me ? '🏛️ MONUMENTAL WONDER DEFENSE' : `🏛️ FACTION ${f} WONDER VICTORY`;
                    break;
                }
                if (DynasticAgeState.sacredSiteVictoryTimer[f] > 0) {
                    activeTimer = DynasticAgeState.sacredSiteVictoryTimer[f];
                    timerTitle = f === me ? '🚩 HOLY SACRED SITES DOMINANCE' : `🚩 FACTION ${f} SACRED DOMINANCE`;
                    break;
                }
            }

            if (activeTimer > 0) {
                this.victoryCountdownBanner.classList.remove('hidden');
                this.victoryCountdownTitle.textContent = timerTitle;
                const mins = Math.floor(activeTimer / 60);
                const secs = Math.floor(activeTimer % 60);
                this.victoryCountdownTimer.textContent = `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
            } else {
                this.victoryCountdownBanner.classList.add('hidden');
            }
        }
    }
}
