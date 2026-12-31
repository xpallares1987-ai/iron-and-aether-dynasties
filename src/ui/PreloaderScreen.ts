import { h } from './dom';

export interface PreloaderProgressUpdate {
    percent: number;
    stageLabel: string;
    detail?: string;
}

export interface Renderer3DPreloaderOptions {
    doc?: Document;
    mountTo?: HTMLElement | null;
    onFallback2D?: () => void;
}

function clampPercent(value: number): number {
    if (!Number.isFinite(value)) return 0;
    return Math.max(0, Math.min(100, Math.round(value)));
}

/**
 * Controls the first-paint `#boot-preloader` overlay embedded in `index.html`,
 * updating progress during parallel asset initialization and dismissing cleanly
 * once the main menu is ready.
 */
export class BootPreloaderController {
    private readonly overlayEl: HTMLElement | null;
    private readonly barFillEl: HTMLElement | null;
    private readonly percentEl: HTMLElement | null;
    private readonly stageEl: HTMLElement | null;
    private readonly detailEl: HTMLElement | null;
    private dismissed = false;

    constructor(doc?: Document) {
        const d = doc ?? (typeof document !== 'undefined' ? document : null);
        this.overlayEl = d?.getElementById('boot-preloader') ?? null;
        this.barFillEl = d?.getElementById('boot-preloader-bar-fill') ?? null;
        this.percentEl = d?.getElementById('boot-preloader-percent') ?? null;
        this.stageEl = d?.getElementById('boot-preloader-stage') ?? null;
        this.detailEl = d?.getElementById('boot-preloader-detail') ?? null;
    }

    public update(progress: PreloaderProgressUpdate): void {
        if (this.dismissed || !this.overlayEl) return;
        const pct = clampPercent(progress.percent);
        if (this.barFillEl) {
            this.barFillEl.style.transform = `scaleX(${(pct / 100).toFixed(4)})`;
        }
        if (this.percentEl) {
            this.percentEl.textContent = `${pct}%`;
        }
        if (this.stageEl) {
            this.stageEl.textContent = progress.stageLabel;
        }
        if (this.detailEl && progress.detail !== undefined) {
            this.detailEl.textContent = progress.detail;
        }
        this.overlayEl.setAttribute('aria-valuenow', String(pct));
    }

    public dismiss(): void {
        if (this.dismissed || !this.overlayEl) return;
        this.dismissed = true;
        this.update({ percent: 100, stageLabel: 'Ready' });
        this.overlayEl.classList.add('preloader-exiting');
        const el = this.overlayEl;
        setTimeout(() => {
            el.classList.add('hidden');
            el.classList.remove('preloader-exiting');
        }, 180);
    }

    public isDismissed(): boolean {
        return this.dismissed;
    }
}

/**
 * On-demand overlay displayed while the lazy 3D graphics bundle (`vendor-three` + `Renderer3D`)
 * downloads, probes GPU texture compression, and builds base LOD 0 meshes.
 * Avoids `backdrop-filter` over WebGL and provides an immediate "Continue in 2D" escape hatch.
 */
export class Renderer3DPreloaderOverlay {
    private readonly doc: Document | null;
    private readonly mountTarget: HTMLElement | null;
    private overlayEl: HTMLElement | null = null;
    private barFillEl: HTMLElement | null = null;
    private percentEl: HTMLElement | null = null;
    private stageEl: HTMLElement | null = null;
    private detailEl: HTMLElement | null = null;
    private fallbackBtn: HTMLButtonElement | null = null;
    private hideTimer: ReturnType<typeof setTimeout> | null = null;
    private visible = false;
    private onFallback2D: (() => void) | null = null;

    constructor(options: Renderer3DPreloaderOptions = {}) {
        this.doc = options.doc ?? (typeof document !== 'undefined' ? document : null);
        this.mountTarget = options.mountTo ?? this.doc?.body ?? null;
        this.onFallback2D = options.onFallback2D ?? null;
    }

    public setFallbackHandler(handler: (() => void) | null): void {
        this.onFallback2D = handler;
    }

    public isVisible(): boolean {
        return this.visible;
    }

    public show(initial: PreloaderProgressUpdate = {
        percent: 10,
        stageLabel: 'Downloading 3D graphics module',
        detail: 'Deferred bundle · Progressive texture streaming',
    }): void {
        if (!this.doc || !this.mountTarget) return;
        if (this.hideTimer !== null) {
            clearTimeout(this.hideTimer);
            this.hideTimer = null;
        }
        this.ensureMounted();
        this.visible = true;
        this.overlayEl!.classList.remove('hidden', 'preloader-exiting');
        this.update(initial);
    }

    public update(progress: PreloaderProgressUpdate): void {
        if (!this.overlayEl) return;
        const pct = clampPercent(progress.percent);
        if (this.barFillEl) {
            this.barFillEl.style.transform = `scaleX(${(pct / 100).toFixed(4)})`;
        }
        if (this.percentEl) {
            this.percentEl.textContent = `${pct}%`;
        }
        if (this.stageEl) {
            this.stageEl.textContent = progress.stageLabel;
        }
        if (this.detailEl && progress.detail !== undefined) {
            this.detailEl.textContent = progress.detail;
        }
        this.overlayEl.setAttribute('aria-valuenow', String(pct));
    }

    public hide(immediate: boolean = false): void {
        if (!this.overlayEl) {
            this.visible = false;
            return;
        }
        if (this.hideTimer !== null) {
            clearTimeout(this.hideTimer);
            this.hideTimer = null;
        }
        this.visible = false;
        if (immediate) {
            this.overlayEl.classList.add('hidden');
            this.overlayEl.classList.remove('preloader-exiting');
            return;
        }
        this.overlayEl.classList.add('preloader-exiting');
        const el = this.overlayEl;
        this.hideTimer = setTimeout(() => {
            this.hideTimer = null;
            el.classList.add('hidden');
            el.classList.remove('preloader-exiting');
        }, 180);
    }

    public destroy(): void {
        if (this.hideTimer !== null) {
            clearTimeout(this.hideTimer);
            this.hideTimer = null;
        }
        this.overlayEl?.remove();
        this.overlayEl = null;
        this.barFillEl = null;
        this.percentEl = null;
        this.stageEl = null;
        this.detailEl = null;
        this.fallbackBtn = null;
        this.visible = false;
    }

    private ensureMounted(): void {
        if (this.overlayEl || !this.doc || !this.mountTarget) return;

        const barFill = h('div', { className: 'iad-preloader-bar-fill' });
        const percentEl = h('span', { className: 'iad-preloader-percent' }, '0%');
        const stageEl = h('span', { className: 'iad-preloader-stage' }, 'Downloading 3D graphics module');
        const detailEl = h('div', { className: 'iad-preloader-meta' }, 'Deferred bundle · Progressive texture streaming');
        const fallbackBtn = h('button', {
            type: 'button',
            className: 'secondary-btn iad-preloader-fallback-btn',
            onClick: () => {
                this.hide(true);
                this.onFallback2D?.();
            },
        }, 'Continue in 2D');

        const card = h('div', { className: 'iad-preloader-card' },
            h('div', { className: 'iad-preloader-kicker' }, 'Iron & Aether · 3D Battlefield Engine'),
            h('h2', { className: 'iad-preloader-title' }, 'Preparing 3D Renderer'),
            h('div', { className: 'iad-preloader-progress-row' }, stageEl, percentEl),
            h('div', { className: 'iad-preloader-track' }, barFill),
            detailEl,
            h('div', { className: 'iad-preloader-actions' }, fallbackBtn),
        );

        const overlay = h('div', {
            id: 'renderer3d-preloader',
            className: 'iad-preloader-overlay iad-preloader-3d hidden',
            role: 'progressbar',
            'aria-label': 'Preparing 3D Renderer',
            'aria-valuemin': '0',
            'aria-valuemax': '100',
            'aria-valuenow': '0',
        }, card);

        this.overlayEl = overlay;
        this.barFillEl = barFill;
        this.percentEl = percentEl;
        this.stageEl = stageEl;
        this.detailEl = detailEl;
        this.fallbackBtn = fallbackBtn;
        this.mountTarget.appendChild(overlay);
    }
}
