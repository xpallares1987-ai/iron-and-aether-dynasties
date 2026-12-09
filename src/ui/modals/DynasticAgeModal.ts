import type { Game } from '../../Game';
import { ComponentMask, Transform, Render, Faction, UnitType, Combat, DynasticAgeState } from '../../ecs/Components';
import { refreshIcons } from '../IconHelper';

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

    public render(): void {
        if (!this.contentBody) return;

        const dm = this.game.dynasticManager;
        const currentAge = DynasticAgeState.currentAge[0] || 1;
        const targetAge = currentAge + 1;
        const pFaction = this.game.playerFaction || 'Humans';

        if (currentAge >= 4) {
            const wonderCost = dm.getWonderCost();
            const canAffordWonder = dm.canAffordWonder(0);

            this.contentBody.innerHTML = `
                <div style="text-align: center; margin-bottom: 20px;">
                    <h3 style="margin: 0; color: #fbbf24; font-size: 1.3rem;">Imperial Age IV Milestone Reached</h3>
                    <p style="color: #94a3b8; font-size: 0.85rem;">Construct your Civilization's Monumental Wonder of the World to initiate the 10-Minute Wonder Victory Countdown.</p>
                </div>
                <div style="background: rgba(30, 41, 59, 0.85); border: 2px solid #f59e0b; border-radius: 8px; padding: 18px; max-width: 600px; margin: 0 auto; box-shadow: 0 0 20px rgba(245, 158, 11, 0.3);">
                    <div style="display: flex; align-items: center; gap: 12px; margin-bottom: 12px;">
                        <i data-lucide="crown" style="color: #f59e0b; width: 36px; height: 36px;"></i>
                        <div>
                            <h4 style="margin: 0; color: #f8fafc; font-size: 1.2rem;">Monumental Wonder of the World</h4>
                            <span style="font-size: 0.8rem; color: #f59e0b; font-weight: bold;">World Wonder Victory Condition</span>
                        </div>
                    </div>
                    <p style="color: #cbd5e1; font-size: 0.85rem; margin-bottom: 12px;">
                        Completing this colossal architectural marvel will initiate a 10-minute global defense timer. Defend it from all enemy assaults to achieve absolute victory.
                    </p>
                    <div style="background: rgba(15, 23, 42, 0.7); border: 1px solid #475569; border-radius: 6px; padding: 10px; margin-bottom: 15px; font-size: 0.85rem; color: #f8fafc; display: flex; justify-content: space-around;">
                        <span>🪙 ${wonderCost.gold} Gold</span>
                        <span>🌲 ${wonderCost.wood} Wood</span>
                        <span>⛰️ ${wonderCost.stone} Stone</span>
                    </div>
                    <div style="text-align: center;">
                        <button id="construct-wonder-btn" class="secondary-btn" style="padding: 8px 24px; font-size: 1rem; background: ${canAffordWonder ? '#d97706' : '#334155'}; border-color: ${canAffordWonder ? '#f59e0b' : '#64748b'}; color: #fff; cursor: ${canAffordWonder ? 'pointer' : 'not-allowed'};" ${!canAffordWonder ? 'disabled' : ''}>
                            ${canAffordWonder ? '🏛️ Construct Wonder of the World' : '⚠️ Insufficient Resources for Wonder'}
                        </button>
                    </div>
                </div>
            `;

            const wonderBtn = this.contentBody.querySelector('#construct-wonder-btn');
            if (wonderBtn && canAffordWonder) {
                wonderBtn.addEventListener('click', () => {
                    this.game.resources -= wonderCost.gold;
                    this.game.wood -= wonderCost.wood;
                    this.game.stone -= wonderCost.stone;
                    this.game.audio.playSpatial('build', this.game.camera.x, this.game.camera.y, 0, 0);

                    const wid = this.game.ecs.createEntity(
                        ComponentMask.Transform | ComponentMask.Render | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType
                    );
                    if (wid !== -1) {
                        Transform.x[wid] = this.game.mapManager.playerBase.x + 120;
                        Transform.y[wid] = this.game.mapManager.playerBase.y;
                        Faction[wid] = 0;
                        Render.radius[wid] = 45;
                        Render.color[wid] = 0xf59e0b;
                        UnitType[wid] = 194;
                        Combat.hp[wid] = 6000;
                        Combat.maxHp[wid] = 6000;
                        DynasticAgeState.wonderEntityId[0] = wid;
                    }

                    this.close();
                });
            }

            refreshIcons(this.contentBody);
            return;
        }

        const choices = dm.getLandmarkChoicesForFaction(pFaction, targetAge);
        const cost = dm.getAgeUpCost(targetAge);
        const canAfford = dm.canAffordAgeUp(0, targetAge);

        let html = `
            <div style="text-align: center; margin-bottom: 20px;">
                <h3 style="margin: 0; color: #fbbf24; font-size: 1.3rem;">Transition: ${dm.getAgeName(currentAge)} ➔ ${dm.getAgeName(targetAge)}</h3>
                <p style="color: #94a3b8; font-size: 0.85rem;">Select 1 Asymmetrical Landmark to construct. Each Landmark provides unique global empire bonuses.</p>
                <div style="display: inline-flex; gap: 15px; background: rgba(15, 23, 42, 0.8); border: 1px solid #475569; border-radius: 6px; padding: 6px 16px; margin-top: 6px; font-size: 0.85rem; color: #f8fafc;">
                    <span>🌾 Cost: <strong>${cost.food} Food</strong></span>
                    <span>🪙 Cost: <strong>${cost.gold} Gold</strong></span>
                </div>
            </div>

            <div style="display: grid; grid-template-columns: repeat(2, 1fr); gap: 18px; margin-bottom: 20px;">
                ${choices.map(c => `
                    <div style="background: rgba(30, 41, 59, 0.85); border: 2px solid ${'#' + c.color.toString(16).padStart(6, '0')}; border-radius: 8px; padding: 18px; display: flex; flex-direction: column; justify-content: space-between; box-shadow: 0 0 15px rgba(251, 191, 36, 0.15);">
                        <div>
                            <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 8px;">
                                <div>
                                    <h4 style="margin: 0; color: #f8fafc; font-size: 1.15rem;">${c.name}</h4>
                                    <span style="font-size: 0.75rem; background: #1e293b; color: ${'#' + c.color.toString(16).padStart(6, '0')}; border: 1px solid ${'#' + c.color.toString(16).padStart(6, '0')}; padding: 2px 6px; border-radius: 4px; font-weight: bold;">
                                        ${c.focus}
                                    </span>
                                </div>
                            </div>
                            <p style="color: #cbd5e1; font-size: 0.85rem; margin-bottom: 12px; line-height: 1.4;">${c.description}</p>
                            <div style="background: rgba(15, 23, 42, 0.8); border: 1px solid #334155; border-radius: 6px; padding: 8px 12px; font-size: 0.8rem; color: #fbbf24; margin-bottom: 14px;">
                                <strong>⚡ Landmark Perk:</strong> ${c.perkSummary}
                            </div>
                        </div>
                        <button class="secondary-btn construct-landmark-btn" data-type="${c.unitType}" style="width: 100%; padding: 8px 12px; font-size: 0.9rem; background: ${canAfford ? '#0284c7' : '#334155'}; border-color: ${canAfford ? '#38bdf8' : '#64748b'}; color: #fff; cursor: ${canAfford ? 'pointer' : 'not-allowed'};" ${!canAfford ? 'disabled' : ''}>
                            ${canAfford ? '🏗️ Construct & Advance Age' : '⚠️ Need ' + cost.food + ' Food / ' + cost.gold + ' Gold'}
                        </button>
                    </div>
                `).join('')}
            </div>
        `;

        this.contentBody.innerHTML = html;

        this.contentBody.querySelectorAll('.construct-landmark-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                if (!canAfford) return;
                const lType = parseInt(btn.getAttribute('data-type')!);
                this.game.food -= cost.food;
                this.game.resources -= cost.gold;
                this.game.audio.playUIClick();

                const lid = this.game.ecs.createEntity(
                    ComponentMask.Transform | ComponentMask.Render | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType
                );
                if (lid !== -1) {
                    Transform.x[lid] = this.game.mapManager.playerBase.x + (targetAge === 2 ? -90 : (targetAge === 3 ? 90 : 0));
                    Transform.y[lid] = this.game.mapManager.playerBase.y + (targetAge === 4 ? 90 : -70);
                    Faction[lid] = 0;
                    Render.radius[lid] = 30;
                    Render.color[lid] = 0xfbbf24;
                    UnitType[lid] = lType;
                    Combat.hp[lid] = 2500;
                    Combat.maxHp[lid] = 2500;
                }

                dm.completeAgeUp(0, targetAge, lType);
                this.close();
            });
        });

        refreshIcons(this.contentBody);
    }

    public update(): void {
        const dm = this.game.dynasticManager;
        if (!dm) return;

        const curAge = DynasticAgeState.currentAge[0] || 1;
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
                    timerTitle = f === 0 ? '🏛️ MONUMENTAL WONDER DEFENSE' : `🏛️ FACTION ${f} WONDER VICTORY`;
                    break;
                }
                if (DynasticAgeState.sacredSiteVictoryTimer[f] > 0) {
                    activeTimer = DynasticAgeState.sacredSiteVictoryTimer[f];
                    timerTitle = f === 0 ? '🚩 HOLY SACRED SITES DOMINANCE' : `🚩 FACTION ${f} SACRED DOMINANCE`;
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
