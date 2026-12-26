import { KEYBIND_DEFINITIONS, type KeybindAction, type KeybindManager, formatKeyCode } from '../core/KeybindConfig';

const FOCUSABLE_SELECTOR = [
    'a[href]',
    'button:not([disabled])',
    'input:not([disabled]):not([type="hidden"])',
    'select:not([disabled])',
    'textarea:not([disabled])',
    '[tabindex]:not([tabindex="-1"])',
].join(', ');

function isVisibleElement(el: HTMLElement): boolean {
    if (el.classList.contains('hidden')) return false;
    if (el.style.display === 'none' || el.style.visibility === 'hidden') return false;
    return true;
}

export function getFocusableElements(container: HTMLElement): HTMLElement[] {
    const nodes = container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR);
    const visible: HTMLElement[] = [];
    for (let i = 0; i < nodes.length; i++) {
        const el = nodes[i];
        if (isVisibleElement(el) && el.offsetParent !== null) {
            visible.push(el);
        }
    }
    // Fallback for jsdom/headless tests where offsetParent is null on attached elements
    if (visible.length === 0 && nodes.length > 0) {
        for (let i = 0; i < nodes.length; i++) {
            const el = nodes[i];
            if (isVisibleElement(el)) visible.push(el);
        }
    }
    return visible;
}

/**
 * Traps Tab/Shift+Tab focus inside the currently open modal dialog and restores
 * focus to the previously active element once the modal closes.
 */
export class ModalFocusTrap {
    private activeModal: HTMLElement | null = null;
    private returnFocusTo: HTMLElement | null = null;
    private boundKeyDown: ((e: KeyboardEvent) => void) | null = null;

    public activate(modal: HTMLElement, trigger?: HTMLElement | null): void {
        if (this.activeModal === modal) return;
        this.deactivate(false);

        this.activeModal = modal;
        this.returnFocusTo = trigger ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);

        if (!modal.hasAttribute('role')) modal.setAttribute('role', 'dialog');
        modal.setAttribute('aria-modal', 'true');

        const focusables = getFocusableElements(modal);
        if (focusables.length > 0) {
            focusables[0].focus();
        } else {
            if (!modal.hasAttribute('tabindex')) modal.setAttribute('tabindex', '-1');
            modal.focus();
        }

        this.boundKeyDown = (e: KeyboardEvent) => {
            if (e.key !== 'Tab' || !this.activeModal) return;
            const items = getFocusableElements(this.activeModal);
            if (items.length === 0) {
                e.preventDefault();
                return;
            }
            const first = items[0];
            const last = items[items.length - 1];
            const current = document.activeElement as HTMLElement | null;

            if (e.shiftKey) {
                if (!current || current === first || !this.activeModal.contains(current)) {
                    e.preventDefault();
                    last.focus();
                }
            } else {
                if (!current || current === last || !this.activeModal.contains(current)) {
                    e.preventDefault();
                    first.focus();
                }
            }
        };

        document.addEventListener('keydown', this.boundKeyDown, true);
    }

    public deactivate(restoreFocus: boolean = true): void {
        if (this.boundKeyDown) {
            document.removeEventListener('keydown', this.boundKeyDown, true);
            this.boundKeyDown = null;
        }
        const prev = this.returnFocusTo;
        this.activeModal = null;
        this.returnFocusTo = null;

        if (restoreFocus && prev && typeof prev.focus === 'function' && document.contains(prev)) {
            prev.focus();
        }
    }

    public get currentModal(): HTMLElement | null {
        return this.activeModal;
    }
}

/**
 * Watches a set of `.overlay` modal containers so opening or closing any modal
 * (via `.hidden` class toggling) automatically engages or releases the focus trap.
 */
export function attachModalFocusObservers(
    modals: readonly (HTMLElement | null)[],
    trap: ModalFocusTrap
): () => void {
    const valid = modals.filter((m): m is HTMLElement => m !== null);
    for (const modal of valid) {
        if (!modal.hasAttribute('role')) modal.setAttribute('role', 'dialog');
        modal.setAttribute('aria-modal', 'true');
    }

    if (typeof MutationObserver === 'undefined') {
        return () => trap.deactivate(false);
    }

    const observer = new MutationObserver((mutations) => {
        for (const mutation of mutations) {
            const target = mutation.target as HTMLElement;
            const isHidden = target.classList.contains('hidden') || target.style.display === 'none';
            if (!isHidden) {
                trap.activate(target);
            } else if (trap.currentModal === target) {
                // Find another still-open modal or restore focus
                const nextOpen = valid.find(m => !m.classList.contains('hidden') && m.style.display !== 'none');
                if (nextOpen) {
                    trap.activate(nextOpen);
                } else {
                    trap.deactivate(true);
                }
            }
        }
    });

    for (const modal of valid) {
        observer.observe(modal, { attributes: true, attributeFilter: ['class', 'style'] });
    }

    return () => {
        observer.disconnect();
        trap.deactivate(false);
    };
}

/**
 * Ensures icon-only buttons carry accessible `aria-label` attributes derived from
 * their `title` attribute when no explicit text label is present.
 */
export function applyIconButtonAriaLabels(root: ParentNode = document): number {
    let updated = 0;
    const buttons = root.querySelectorAll<HTMLButtonElement>('button');
    for (let i = 0; i < buttons.length; i++) {
        const btn = buttons[i];
        if (btn.hasAttribute('aria-label')) continue;
        const text = (btn.textContent ?? '').trim();
        const title = btn.getAttribute('title');
        if (!text && title) {
            btn.setAttribute('aria-label', title);
            updated++;
        }
    }
    return updated;
}

/**
 * Builds the interactive Keybindings editor purely with safe DOM APIs (zero innerHTML).
 * Clicking any keybind button enters capture mode; Escape cancels capture without closing Settings.
 */
export function mountKeybindsPanel(
    container: HTMLElement,
    keybinds: KeybindManager,
    onFeedback?: () => void
): () => void {
    let capturingAction: KeybindAction | null = null;
    let statusMessage = '';

    const handleCaptureKeyDown = (e: KeyboardEvent) => {
        if (!capturingAction) return;
        e.preventDefault();
        e.stopImmediatePropagation();

        if (e.key === 'Escape') {
            capturingAction = null;
            keybinds.isCapturing = false;
            statusMessage = 'Rebind cancelled.';
            render();
            return;
        }
        if (e.key === 'Control' || e.key === 'Shift' || e.key === 'Alt' || e.key === 'Meta') {
            return; // Wait for the non-modifier key
        }

        const code = e.code || e.key;
        if (code === 'Tab') {
            statusMessage = 'Tab is reserved for unit sub-selection and navigation.';
            capturingAction = null;
            keybinds.isCapturing = false;
            render();
            return;
        }

        const swapped = keybinds.setBinding(capturingAction, code);
        const def = KEYBIND_DEFINITIONS.find(d => d.action === capturingAction);
        if (swapped) {
            const swappedDef = KEYBIND_DEFINITIONS.find(d => d.action === swapped);
            statusMessage = `Bound ${def?.label ?? capturingAction} to ${formatKeyCode(code)} (swapped with ${swappedDef?.label ?? swapped}).`;
        } else {
            statusMessage = `Bound ${def?.label ?? capturingAction} to ${formatKeyCode(code)}.`;
        }
        capturingAction = null;
        keybinds.isCapturing = false;
        onFeedback?.();
        render();
    };

    const render = () => {
        container.replaceChildren();

        const header = document.createElement('div');
        header.style.display = 'flex';
        header.style.justifyContent = 'space-between';
        header.style.alignItems = 'center';
        header.style.marginTop = '10px';
        header.style.paddingTop = '12px';
        header.style.borderTop = '1px solid rgba(148, 163, 184, 0.3)';

        const heading = document.createElement('h3');
        heading.textContent = 'Keybindings';
        heading.style.margin = '0';
        heading.style.fontSize = '1.05rem';
        heading.style.color = '#fbbf24';
        heading.style.letterSpacing = '0.04em';

        const resetBtn = document.createElement('button');
        resetBtn.type = 'button';
        resetBtn.className = 'secondary-btn';
        resetBtn.textContent = 'Reset Defaults';
        resetBtn.setAttribute('aria-label', 'Reset all keybindings to defaults');
        resetBtn.style.padding = '4px 10px';
        resetBtn.style.fontSize = '0.78rem';
        resetBtn.addEventListener('click', () => {
            capturingAction = null;
            keybinds.isCapturing = false;
            keybinds.resetDefaults();
            statusMessage = 'Keybindings restored to defaults.';
            onFeedback?.();
            render();
        });

        header.appendChild(heading);
        header.appendChild(resetBtn);
        container.appendChild(header);

        const status = document.createElement('div');
        status.setAttribute('role', 'status');
        status.setAttribute('aria-live', 'polite');
        status.style.fontSize = '0.78rem';
        status.style.minHeight = '18px';
        status.style.color = capturingAction ? '#38bdf8' : '#94a3b8';
        status.style.margin = '4px 0 8px 0';
        status.textContent = capturingAction
            ? 'Press any key to assign (Esc to cancel)...'
            : (statusMessage || 'Click any shortcut below to customize.');
        container.appendChild(status);

        const list = document.createElement('div');
        list.style.display = 'flex';
        list.style.flexDirection = 'column';
        list.style.gap = '6px';
        list.style.maxHeight = '210px';
        list.style.overflowY = 'auto';
        list.style.paddingRight = '4px';

        for (const def of KEYBIND_DEFINITIONS) {
            const row = document.createElement('div');
            row.className = 'settings-row';
            row.style.gap = '8px';

            const label = document.createElement('span');
            label.textContent = def.label;
            label.style.fontSize = '0.85rem';
            label.style.color = '#e2e8f0';

            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'secondary-btn';
            btn.dataset.keybindAction = def.action;
            const isActive = capturingAction === def.action;
            const currentLabel = keybinds.getLabel(def.action);
            btn.textContent = isActive ? 'Press key...' : currentLabel;
            btn.setAttribute('aria-label', `Rebind ${def.label}, currently ${currentLabel}`);
            btn.style.minWidth = '88px';
            btn.style.padding = '4px 10px';
            btn.style.fontSize = '0.82rem';
            btn.style.fontFamily = 'monospace';
            if (isActive) {
                btn.style.borderColor = '#38bdf8';
                btn.style.backgroundColor = 'rgba(14, 165, 233, 0.25)';
            }

            btn.addEventListener('click', () => {
                capturingAction = isActive ? null : def.action;
                keybinds.isCapturing = capturingAction !== null;
                onFeedback?.();
                render();
            });

            row.appendChild(label);
            row.appendChild(btn);
            list.appendChild(row);
        }

        container.appendChild(list);
    };

    window.addEventListener('keydown', handleCaptureKeyDown, true);
    const unsub = keybinds.onChange(() => render());
    render();

    return () => {
        window.removeEventListener('keydown', handleCaptureKeyDown, true);
        unsub();
        keybinds.isCapturing = false;
    };
}
