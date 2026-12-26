import type { Game } from '../../Game';
import { COMMANDER_PROFILES } from '../../commander/CommanderManager';
import { CommanderState } from '../../ecs/Components';
import { refreshIcons } from '../IconHelper';
import { h, lucideIcon } from '../dom';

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

    /** Archetype shown by the last renderModal (-1 before the first). */
    private renderedArchetype = -1;
    /** Signature cache to avoid rebuilding power buttons every frame. */
    private lastPowersSignature = '';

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

    public isOpen(): boolean {
        return !!this.modal && !this.modal.classList.contains('hidden');
    }

    public close(): void {
        this.closeModal();
    }

    public renderModal(): void {
        if (!this.contentBody) return;

        const me = this.game.localPlayerIndex;
        const currentArch = CommanderState.archetype[me];
        this.renderedArchetype = currentArch;
        const lvl = CommanderState.level[me] || 5;
        const m1 = CommanderState.mastery1[me];
        const m2 = CommanderState.mastery2[me];
        const m3 = CommanderState.mastery3[me];

        const archTitle = h(
            'h3',
            { style: 'margin: 0 0 10px 0; font-size: 1.15rem; color: #38bdf8; display: flex; align-items: center; gap: 6px;' },
            lucideIcon('shield-alert'),
            'Choose Active Commander Archetype',
        );

        const archGrid = h(
            'div',
            { style: 'display: grid; grid-template-columns: repeat(2, 1fr); gap: 14px; margin-bottom: 22px;' },
            ...COMMANDER_PROFILES.map((prof) => {
                const isSelected = prof.id === currentArch;
                const actionEl = isSelected
                    ? h(
                          'span',
                          {
                              style: 'background: #0284c7; color: #fff; padding: 3px 8px; border-radius: 4px; font-size: 0.75rem; font-weight: bold;',
                          },
                          'ACTIVE',
                      )
                    : h(
                          'button',
                          {
                              className: 'secondary-btn select-commander-btn',
                              style: 'padding: 4px 10px; font-size: 0.8rem; background: #1e293b; border-color: #38bdf8;',
                              attrs: { 'data-arch': String(prof.id) },
                              onClick: () => {
                                  this.game.audio.playUIClick();
                                  this.game.requestCommanderArchetype(prof.id);
                              },
                          },
                          'Select',
                      );

                return h(
                    'div',
                    {
                        style: `background: rgba(30, 41, 59, 0.85); border: 2px solid ${isSelected ? '#38bdf8' : '#475569'}; border-radius: 8px; padding: 14px; ${isSelected ? 'box-shadow: 0 0 15px rgba(56, 189, 248, 0.35);' : ''}`,
                    },
                    h(
                        'div',
                        { style: 'display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 8px;' },
                        h(
                            'div',
                            { style: 'display: flex; align-items: center; gap: 10px;' },
                            h('img', {
                                src: prof.portrait,
                                alt: prof.name,
                                style: `width: 48px; height: 48px; border-radius: 6px; border: 1.5px solid ${isSelected ? '#38bdf8' : '#64748b'}; object-fit: cover;`,
                            }),
                            h(
                                'div',
                                null,
                                h('h4', { style: 'margin: 0; color: #f8fafc; font-size: 1.1rem;' }, prof.name),
                                h('span', { style: 'font-size: 0.8rem; color: #38bdf8;' }, prof.archetype),
                            ),
                        ),
                        actionEl,
                    ),
                    h('div', { style: 'font-size: 0.8rem; color: #cbd5e1; margin-bottom: 8px;' }, prof.description),
                    h(
                        'div',
                        {
                            style: 'background: rgba(15, 23, 42, 0.75); border: 1px solid #334155; border-radius: 6px; padding: 6px 10px; font-size: 0.75rem; color: #fbbf24; margin-bottom: 8px;',
                        },
                        h('strong', null, `Passive: ${prof.passiveName}`),
                        ` - ${prof.passiveDesc}`,
                    ),
                    h(
                        'div',
                        { style: 'display: grid; grid-template-columns: repeat(4, 1fr); gap: 4px;' },
                        ...prof.powers.map((p) => {
                            const hexColor = '#' + p.color.toString(16).padStart(6, '0');
                            return h(
                                'div',
                                {
                                    style: 'background: rgba(15, 23, 42, 0.9); border: 1px solid #334155; border-radius: 4px; padding: 4px; text-align: center;',
                                    title: p.description,
                                },
                                h('div', { style: 'font-size: 0.7rem; color: #94a3b8; font-weight: bold;' }, `[${p.hotkey}]`),
                                h(
                                    'div',
                                    {
                                        style: `font-size: 0.75rem; color: ${hexColor}; font-weight: bold; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;`,
                                    },
                                    p.name,
                                ),
                                h('div', { style: 'font-size: 0.7rem; color: #38bdf8; font-variant-numeric: tabular-nums;' }, `${p.energyCost}E`),
                            );
                        }),
                    ),
                );
            }),
        );

        const masteryTitle = h(
            'h3',
            { style: 'margin: 0 0 10px 0; font-size: 1.15rem; color: #fbbf24; display: flex; align-items: center; gap: 6px;' },
            lucideIcon('sliders'),
            `Commander Masteries & Customization (Lv ${lvl} Commander)`,
        );

        const makeMasteryColumn = (
            mastery: 1 | 2 | 3,
            label: string,
            labelColor: string,
            valColor: string,
            val: number,
            desc: string,
        ) => {
            const valEl = h(
                'span',
                {
                    id: `mastery${mastery}-val`,
                    style: `color: ${valColor}; font-weight: bold; font-variant-numeric: tabular-nums;`,
                },
                `+${val}%`,
            );
            const slider = h('input', {
                type: 'range',
                id: `mastery${mastery}-slider`,
                min: '0',
                max: '30',
                value: String(val),
                style: 'width: 100%; cursor: pointer;',
            });
            // Dragging only updates the label; the value is sent as one lockstep
            // order when the slider is released.
            slider.oninput = () => {
                valEl.textContent = `+${slider.value}%`;
            };
            slider.onchange = () => {
                this.game.requestCommanderMastery(mastery, parseInt(slider.value, 10));
            };

            return h(
                'div',
                null,
                h(
                    'div',
                    { style: 'display: flex; justify-content: space-between; font-size: 0.85rem; margin-bottom: 6px;' },
                    h('strong', { style: `color: ${labelColor};` }, label),
                    valEl,
                ),
                slider,
                h('span', { style: 'font-size: 0.75rem; color: #94a3b8;' }, desc),
            );
        };

        const masteryPanel = h(
            'div',
            { style: 'background: rgba(15, 23, 42, 0.85); border: 1px solid #334155; border-radius: 8px; padding: 16px;' },
            h(
                'div',
                { style: 'display: grid; grid-template-columns: repeat(3, 1fr); gap: 16px;' },
                makeMasteryColumn(
                    1,
                    'Calldown Potency:',
                    '#f87171',
                    '#fca5a5',
                    m1,
                    'Increases calldown damage, shield duration, and radius.',
                ),
                makeMasteryColumn(
                    2,
                    'Energy Regeneration:',
                    '#38bdf8',
                    '#7dd3fc',
                    m2,
                    'Increases starting energy and passive regeneration rate.',
                ),
                makeMasteryColumn(
                    3,
                    'Macro Acceleration:',
                    '#4ade80',
                    '#86efac',
                    m3,
                    'Boosts unit training and structure building speeds.',
                ),
            ),
        );

        this.contentBody.replaceChildren(archTitle, archGrid, masteryTitle, masteryPanel);
        refreshIcons(this.contentBody);
    }

    public update(): void {
        const cm = this.game.commanderManager;
        if (!cm) return;

        const me = this.game.localPlayerIndex;

        // A new archetype is applied by a lockstep order a few ticks after
        // the click: redraw the open picker once it has landed.
        if (this.modal && !this.modal.classList.contains('hidden') && CommanderState.archetype[me] !== this.renderedArchetype) {
            this.renderModal();
        }

        const prof = cm.getProfile(me);
        const energy = CommanderState.energy[me] || 0;
        const maxEnergy = CommanderState.maxEnergy[me] || 200;

        if (this.nameEl) this.nameEl.textContent = prof.name;
        if (this.levelEl) this.levelEl.textContent = `Lv ${CommanderState.level[me] || 5} • ${prof.archetype}`;
        if (this.avatarEl && this.avatarEl.src !== prof.portrait) this.avatarEl.src = prof.portrait;
        if (this.energyText) this.energyText.textContent = `${Math.floor(energy)} / ${maxEnergy}`;
        if (this.energyBar) this.energyBar.style.width = `${Math.min(100, (energy / maxEnergy) * 100)}%`;

        if (this.powersContainer) {
            const targetingSlot = cm.activeTargetingSlot?.slot ?? 0;
            const sigParts: string[] = [String(prof.id), String(targetingSlot)];
            for (const p of prof.powers) {
                const cd = Math.ceil(Math.max(0, cm.getCd(me, p.slot)));
                const canAfford = energy >= p.energyCost && cd <= 0 ? '1' : '0';
                sigParts.push(`${p.slot}:${canAfford}:${cd}`);
            }
            const sig = sigParts.join('|');
            if (sig === this.lastPowersSignature) return;
            this.lastPowersSignature = sig;

            const nodes = prof.powers.map((p) => {
                const cd = cm.getCd(me, p.slot);
                const isTargeting = targetingSlot === p.slot;
                const canAfford = energy >= p.energyCost && cd <= 0;
                const hexColor = '#' + p.color.toString(16).padStart(6, '0');
                const borderColor = isTargeting ? '#fbbf24' : canAfford ? hexColor : '#475569';

                return h(
                    'div',
                    {
                        className: `commander-power-btn ${isTargeting ? 'targeting' : ''} ${!canAfford ? 'disabled' : ''}`.trim(),
                        attrs: { 'data-slot': String(p.slot) },
                        style: `position: relative; background: #0f172a; border: 1.5px solid ${borderColor}; border-radius: 6px; padding: 4px 8px; cursor: pointer; display: flex; flex-direction: column; align-items: center; min-width: 55px; box-shadow: ${isTargeting ? '0 0 10px #fbbf24' : 'none'};`,
                        title: `${p.name} [${p.hotkey}]: ${p.description} (Cost: ${p.energyCost} Energy)`,
                        onClick: () => {
                            cm.startTargeting(this.game.localPlayerIndex, p.slot);
                        },
                    },
                    h('div', { style: 'font-size: 0.65rem; color: #94a3b8; font-weight: bold;' }, `[${p.hotkey}]`),
                    h(
                        'div',
                        { style: `font-size: 0.75rem; font-weight: bold; color: ${canAfford ? hexColor : '#64748b'}; white-space: nowrap;` },
                        p.name.split(' ')[0],
                    ),
                    h('div', { style: 'font-size: 0.65rem; color: #38bdf8; font-weight: bold; font-variant-numeric: tabular-nums;' }, `${p.energyCost}E`),
                    cd > 0 &&
                        h(
                            'div',
                            {
                                style: 'position: absolute; inset: 0; background: rgba(0,0,0,0.7); border-radius: 4px; display: flex; align-items: center; justify-content: center; color: #f87171; font-weight: bold; font-size: 0.8rem; font-variant-numeric: tabular-nums;',
                            },
                            `${Math.ceil(cd)}s`,
                        ),
                );
            });

            this.powersContainer.replaceChildren(...nodes);
        }
    }
}
