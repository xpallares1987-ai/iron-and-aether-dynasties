import type { Game } from '../../Game';
import { COMMANDER_PROFILES } from '../../commander/CommanderManager';
import { CommanderState } from '../../ecs/Components';
import { refreshIcons } from '../IconHelper';

export class CommanderHUD {
    private game: Game;
    private modal: HTMLElement | null;
    private contentBody: HTMLElement | null;
    private modalCloseBtn: HTMLElement | null;
    private toggleBtn: HTMLElement | null;
    private portraitBadge: HTMLElement | null;

    private nameEl: HTMLElement | null;
    private levelEl: HTMLElement | null;
    private avatarEl: HTMLImageElement | null;
    private energyText: HTMLElement | null;
    private energyBar: HTMLElement | null;
    private powersContainer: HTMLElement | null;

    constructor(game: Game) {
        this.game = game;

        this.modal = document.getElementById('commander-modal');
        this.contentBody = document.getElementById('commander-content-body');
        this.modalCloseBtn = document.getElementById('commander-modal-close-btn');
        this.toggleBtn = document.getElementById('commander-toggle-btn');
        this.portraitBadge = document.getElementById('commander-portrait-badge');

        this.nameEl = document.getElementById('commander-hud-name');
        this.levelEl = document.getElementById('commander-hud-level');
        this.avatarEl = document.getElementById('commander-avatar-img') as HTMLImageElement | null;
        this.energyText = document.getElementById('commander-energy-text');
        this.energyBar = document.getElementById('commander-energy-bar');
        this.powersContainer = document.getElementById('commander-powers-container');

        if (this.modalCloseBtn) {
            this.modalCloseBtn.addEventListener('click', () => this.closeModal());
        }
        if (this.toggleBtn) {
            this.toggleBtn.addEventListener('click', () => this.openModal());
        }
        if (this.portraitBadge) {
            this.portraitBadge.addEventListener('click', () => this.openModal());
        }
    }

    public openModal(): void {
        if (!this.modal) return;
        this.game.audio.playUIClick();
        this.modal.classList.remove('hidden');
        this.renderModal();
    }

    public closeModal(): void {
        this.game.audio.playUIClick();
        if (this.modal) this.modal.classList.add('hidden');
    }

    /** Archetype shown by the last renderModal (-1 before the first). */
    private renderedArchetype = -1;

    public renderModal(): void {
        if (!this.contentBody) return;

        const currentArch = CommanderState.archetype[0];
        this.renderedArchetype = currentArch;
        const lvl = CommanderState.level[0] || 5;
        const m1 = CommanderState.mastery1[0];
        const m2 = CommanderState.mastery2[0];
        const m3 = CommanderState.mastery3[0];

        let html = `
            <!-- Commander Selection Cards -->
            <h3 style="margin: 0 0 10px 0; font-size: 1.15rem; color: #38bdf8; display: flex; align-items: center; gap: 6px;">
                <i data-lucide="shield-alert"></i> Choose Active Commander Archetype
            </h3>
            <div style="display: grid; grid-template-columns: repeat(2, 1fr); gap: 14px; margin-bottom: 22px;">
                ${COMMANDER_PROFILES.map((prof) => {
                    const isSelected = prof.id === currentArch;
                    return `
                        <div style="background: rgba(30, 41, 59, 0.85); border: 2px solid ${isSelected ? '#38bdf8' : '#475569'}; border-radius: 8px; padding: 14px; ${isSelected ? 'box-shadow: 0 0 15px rgba(56, 189, 248, 0.35);' : ''}">
                            <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 8px;">
                                <div style="display: flex; align-items: center; gap: 10px;">
                                    <img src="${prof.portrait}" style="width: 48px; height: 48px; border-radius: 6px; border: 1.5px solid ${isSelected ? '#38bdf8' : '#64748b'}; object-fit: cover;" />
                                    <div>
                                        <h4 style="margin: 0; color: #f8fafc; font-size: 1.1rem;">${prof.name}</h4>
                                        <span style="font-size: 0.8rem; color: #38bdf8;">${prof.archetype}</span>
                                    </div>
                                </div>
                                ${isSelected ? '<span style="background: #0284c7; color: #fff; padding: 3px 8px; border-radius: 4px; font-size: 0.75rem; font-weight: bold;">ACTIVE</span>' : `
                                    <button class="secondary-btn select-commander-btn" data-arch="${prof.id}" style="padding: 4px 10px; font-size: 0.8rem; background: #1e293b; border-color: #38bdf8;">Select</button>
                                `}
                            </div>
                            <div style="font-size: 0.8rem; color: #cbd5e1; margin-bottom: 8px;">${prof.description}</div>
                            <div style="background: rgba(15, 23, 42, 0.75); border: 1px solid #334155; border-radius: 6px; padding: 6px 10px; font-size: 0.75rem; color: #fbbf24; margin-bottom: 8px;">
                                <strong>⚡ Passive: ${prof.passiveName}</strong> - ${prof.passiveDesc}
                            </div>
                            <!-- 4 Calldowns List -->
                            <div style="display: grid; grid-template-columns: repeat(4, 1fr); gap: 4px;">
                                ${prof.powers.map(p => `
                                    <div style="background: rgba(15, 23, 42, 0.9); border: 1px solid #334155; border-radius: 4px; padding: 4px; text-align: center;" title="${p.description}">
                                        <div style="font-size: 0.7rem; color: #94a3b8; font-weight: bold;">[${p.hotkey}]</div>
                                        <div style="font-size: 0.75rem; color: ${'#' + p.color.toString(16).padStart(6, '0')}; font-weight: bold; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${p.name}</div>
                                        <div style="font-size: 0.7rem; color: #38bdf8;">${p.energyCost}⚡</div>
                                    </div>
                                `).join('')}
                            </div>
                        </div>
                    `;
                }).join('')}
            </div>

            <!-- Mastery Customization Sliders (Levels 1-15) -->
            <h3 style="margin: 0 0 10px 0; font-size: 1.15rem; color: #fbbf24; display: flex; align-items: center; gap: 6px;">
                <i data-lucide="sliders"></i> Commander Masteries & Customization (Lv ${lvl} Commander)
            </h3>
            <div style="background: rgba(15, 23, 42, 0.85); border: 1px solid #334155; border-radius: 8px; padding: 16px;">
                <div style="display: grid; grid-template-columns: repeat(3, 1fr); gap: 16px;">
                    <div>
                        <div style="display: flex; justify-content: space-between; font-size: 0.85rem; margin-bottom: 6px;">
                            <strong style="color: #f87171;">💥 Calldown Potency:</strong>
                            <span id="mastery1-val" style="color: #fca5a5; font-weight: bold;">+${m1}%</span>
                        </div>
                        <input type="range" id="mastery1-slider" min="0" max="30" value="${m1}" style="width: 100%; cursor: pointer;" />
                        <span style="font-size: 0.75rem; color: #94a3b8;">Increases calldown damage, shield duration, and radius.</span>
                    </div>
                    <div>
                        <div style="display: flex; justify-content: space-between; font-size: 0.85rem; margin-bottom: 6px;">
                            <strong style="color: #38bdf8;">⚡ Energy Regeneration:</strong>
                            <span id="mastery2-val" style="color: #7dd3fc; font-weight: bold;">+${m2}%</span>
                        </div>
                        <input type="range" id="mastery2-slider" min="0" max="30" value="${m2}" style="width: 100%; cursor: pointer;" />
                        <span style="font-size: 0.75rem; color: #94a3b8;">Increases starting energy and passive regeneration rate.</span>
                    </div>
                    <div>
                        <div style="display: flex; justify-content: space-between; font-size: 0.85rem; margin-bottom: 6px;">
                            <strong style="color: #4ade80;">🏗️ Macro Acceleration:</strong>
                            <span id="mastery3-val" style="color: #86efac; font-weight: bold;">+${m3}%</span>
                        </div>
                        <input type="range" id="mastery3-slider" min="0" max="30" value="${m3}" style="width: 100%; cursor: pointer;" />
                        <span style="font-size: 0.75rem; color: #94a3b8;">Boosts unit training and structure building speeds.</span>
                    </div>
                </div>
            </div>
        `;

        this.contentBody.innerHTML = html;

        this.contentBody.querySelectorAll('.select-commander-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                const arch = parseInt(btn.getAttribute('data-arch')!);
                this.game.audio.playUIClick();
                this.game.requestCommanderArchetype(arch);
            });
        });

        const s1 = this.contentBody.querySelector('#mastery1-slider') as HTMLInputElement;
        const s2 = this.contentBody.querySelector('#mastery2-slider') as HTMLInputElement;
        const s3 = this.contentBody.querySelector('#mastery3-slider') as HTMLInputElement;

        // Dragging only updates the label; the value is sent as one lockstep
        // order when the slider is released.
        const bindMastery = (slider: HTMLInputElement | null, mastery: 1 | 2 | 3) => {
            if (!slider) return;
            slider.oninput = () => {
                const v = this.contentBody?.querySelector(`#mastery${mastery}-val`);
                if (v) v.textContent = `+${slider.value}%`;
            };
            slider.onchange = () => this.game.requestCommanderMastery(mastery, parseInt(slider.value));
        };
        bindMastery(s1, 1);
        bindMastery(s2, 2);
        bindMastery(s3, 3);

        refreshIcons(this.contentBody);
    }

    public update(): void {
        const cm = this.game.commanderManager;
        if (!cm) return;

        // A new archetype is applied by a lockstep order a few ticks after
        // the click: redraw the open picker once it has landed.
        if (this.modal && !this.modal.classList.contains('hidden') && CommanderState.archetype[0] !== this.renderedArchetype) {
            this.renderModal();
        }

        const prof = cm.getProfile(0);
        const energy = CommanderState.energy[0] || 0;
        const maxEnergy = CommanderState.maxEnergy[0] || 200;

        if (this.nameEl) this.nameEl.textContent = prof.name;
        if (this.levelEl) this.levelEl.textContent = `Lv ${CommanderState.level[0] || 5} • ${prof.archetype}`;
        if (this.avatarEl && this.avatarEl.src !== prof.portrait) this.avatarEl.src = prof.portrait;
        if (this.energyText) this.energyText.textContent = `${Math.floor(energy)} / ${maxEnergy}`;
        if (this.energyBar) this.energyBar.style.width = `${Math.min(100, (energy / maxEnergy) * 100)}%`;

        if (this.powersContainer) {
            const targetingSlot = cm.activeTargetingSlot?.slot;
            const html = prof.powers.map(p => {
                const cd = cm.getCd(0, p.slot);
                const isTargeting = targetingSlot === p.slot;
                const canAfford = energy >= p.energyCost && cd <= 0;

                return `
                    <div class="commander-power-btn ${isTargeting ? 'targeting' : ''} ${!canAfford ? 'disabled' : ''}" data-slot="${p.slot}" style="position: relative; background: #0f172a; border: 1.5px solid ${isTargeting ? '#fbbf24' : (canAfford ? '#' + p.color.toString(16).padStart(6, '0') : '#475569')}; border-radius: 6px; padding: 4px 8px; cursor: pointer; display: flex; flex-direction: column; align-items: center; min-width: 55px; box-shadow: ${isTargeting ? '0 0 10px #fbbf24' : 'none'};" title="${p.name} [${p.hotkey}]: ${p.description} (Cost: ${p.energyCost} Energy)">
                        <div style="font-size: 0.65rem; color: #94a3b8; font-weight: bold;">[${p.hotkey}]</div>
                        <div style="font-size: 0.75rem; font-weight: bold; color: ${canAfford ? '#' + p.color.toString(16).padStart(6, '0') : '#64748b'}; white-space: nowrap;">${p.name.split(' ')[0]}</div>
                        <div style="font-size: 0.65rem; color: #38bdf8; font-weight: bold;">${p.energyCost}⚡</div>
                        ${cd > 0 ? `
                            <div style="position: absolute; inset: 0; background: rgba(0,0,0,0.7); border-radius: 4px; display: flex; align-items: center; justify-content: center; color: #f87171; font-weight: bold; font-size: 0.8rem;">
                                ${Math.ceil(cd)}s
                            </div>
                        ` : ''}
                    </div>
                `;
            }).join('');

            if (this.powersContainer.innerHTML !== html) {
                this.powersContainer.innerHTML = html;
                this.powersContainer.querySelectorAll('.commander-power-btn').forEach(btn => {
                    btn.addEventListener('click', () => {
                        const slot = parseInt(btn.getAttribute('data-slot')!) as 1 | 2 | 3 | 4;
                        cm.startTargeting(this.game.localPlayerIndex, slot);
                    });
                });
            }
        }
    }
}
