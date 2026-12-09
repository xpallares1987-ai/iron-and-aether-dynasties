import type { CommandDef } from '../core/Types';

export class HotkeyManager {
    private static readonly HOTKEY_MAP: Record<string, number> = {
        'KeyQ': 0, 'KeyW': 1, 'KeyE': 2,
        'KeyA': 3, 'KeyS': 4, 'KeyD': 5,
        'KeyZ': 6, 'KeyX': 7, 'KeyC': 8
    };

    private getCurrentCommands: () => (CommandDef | null)[];
    private onToggleHeroSheet: () => void;
    private onToggleObjectives: () => void;

    constructor(
        getCurrentCommands: () => (CommandDef | null)[],
        onToggleHeroSheet: () => void,
        onToggleObjectives: () => void
    ) {
        this.getCurrentCommands = getCurrentCommands;
        this.onToggleHeroSheet = onToggleHeroSheet;
        this.onToggleObjectives = onToggleObjectives;

        this.initListeners();
    }

    private initListeners() {
        window.addEventListener('keydown', (e) => {
            const currentCommands = this.getCurrentCommands();

            if (e.key.toLowerCase() === 'a') {
                const cmd = currentCommands[4];
                if (cmd && cmd.hotkey === 'A') cmd.onClick();
                else {
                    const cmdA = currentCommands.find(c => c && c.hotkey === 'A');
                    if (cmdA) cmdA.onClick();
                }
            }
            if (e.key.toLowerCase() === 'h') {
                const cmd = currentCommands.find(c => c && c.hotkey === 'H');
                if (cmd) cmd.onClick();
            }
            if (e.key.toLowerCase() === 'f') {
                const cmd = currentCommands[8];
                if (cmd && cmd.hotkey === 'F') cmd.onClick();
            }
            if (e.key.toLowerCase() === 'p') {
                const cmd = currentCommands.find(c => c && c.hotkey === 'P');
                if (cmd) cmd.onClick();
            }
            if (e.key.toLowerCase() === 'c' || e.key.toLowerCase() === 'n') {
                this.onToggleHeroSheet();
            }
            if (e.key.toLowerCase() === 'o') {
                this.onToggleObjectives();
            }

            if (e.repeat) return;
            const slotIdx = HotkeyManager.HOTKEY_MAP[e.code];
            if (slotIdx !== undefined) {
                const cmd = currentCommands[slotIdx];
                if (cmd && cmd.onClick && !cmd.disabled) {
                    cmd.onClick();
                }
            } else {
                const k = e.key.toUpperCase();
                const cmd = currentCommands.find(c => c && c.hotkey === k && !c.disabled);
                if (cmd && cmd.onClick) {
                    cmd.onClick();
                }
            }
        });
    }
}
