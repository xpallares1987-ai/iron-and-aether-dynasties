import type { CommandDef } from '../../core/Types';
import type { TooltipUI } from '../modals/TooltipUI';

export class CommandCardUI {
    private container: HTMLElement | null;
    private tooltipUI: TooltipUI;
    private playClickSound: () => void;
    private playHoverSound: () => void;
    private refreshIconsFn: (el?: HTMLElement) => void;
    private lastCommandState: string = '';

    constructor(
        tooltipUI: TooltipUI,
        playClickSound: () => void,
        playHoverSound: () => void,
        refreshIcons: (el?: HTMLElement) => void
    ) {
        this.container = document.getElementById('command-card');
        this.tooltipUI = tooltipUI;
        this.playClickSound = playClickSound;
        this.playHoverSound = playHoverSound;
        this.refreshIconsFn = refreshIcons;
    }

    public update(commands: (CommandDef | null)[]) {
        if (!this.container) return;

        const stateStr = JSON.stringify(
            commands.map(c => (c ? { l: c.label, i: c.icon, a: c.isActive, h: c.hotkey, ac: c.autoCastActive } : null))
        );
        if (stateStr === this.lastCommandState) return;
        this.lastCommandState = stateStr;

        this.container.innerHTML = '';

        const totalSlots = Math.max(9, commands.length);
        for (let i = 0; i < totalSlots; i++) {
            const cmd = commands[i];
            if (!cmd && i >= 9) continue;

            const slot = document.createElement('div');
            slot.className = 'cmd-slot';

            if (cmd) {
                const btn = document.createElement('button');
                btn.className =
                    'cmd-btn' +
                    (cmd.isActive ? ' active' : '') +
                    (cmd.disabled ? ' disabled' : '') +
                    (cmd.autoCastActive ? ' autocast-active' : '');

                if (cmd.disabled) btn.disabled = true;

                btn.innerHTML = `
                    <div class="hotkey-badge">${cmd.hotkey || ''}</div>
                    ${cmd.isAutoCast ? `<div class="autocast-badge">${cmd.autoCastActive ? 'AUTO' : 'OFF'}</div>` : ''}
                    <i data-lucide="${cmd.icon}"></i>
                    <span>${cmd.label}</span>
                `;

                if (!cmd.disabled) {
                    btn.onclick = () => {
                        this.playClickSound();
                        cmd.onClick();
                    };

                    if (cmd.onRightClick) {
                        btn.oncontextmenu = (e) => {
                            e.preventDefault();
                            cmd.onRightClick!();
                        };
                    }
                }

                if (cmd.tooltip) {
                    btn.onmouseenter = () => {
                        this.playHoverSound();
                        this.tooltipUI.show(cmd);
                    };
                    btn.onmouseleave = () => {
                        this.tooltipUI.hide();
                    };
                } else {
                    btn.onmouseenter = () => this.playHoverSound();
                }

                slot.appendChild(btn);
            }

            this.container.appendChild(slot);
        }

        this.refreshIconsFn(this.container);
    }
}
