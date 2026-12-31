import {
    ACHIEVEMENT_TIER_LABELS,
    type AchievementDefinition,
    type AchievementTier,
} from '../../achievements/AchievementCatalog';
import { h, lucideIcon } from '../dom';
import { refreshIcons } from '../IconHelper';

export interface AchievementToastHUDOptions {
    mountTo?: HTMLElement | null;
    maxVisible?: number;
    displayDurationMs?: number;
    exitDurationMs?: number;
    onShow?: (achievement: AchievementDefinition) => void;
    onSelect?: (achievement: AchievementDefinition) => void;
    onDismiss?: (achievementId: string) => void;
}

interface ActiveToastEntry {
    achievement: AchievementDefinition;
    el: HTMLElement;
    timerHandle: ReturnType<typeof setTimeout> | null;
    exitHandle: ReturnType<typeof setTimeout> | null;
    startedAt: number;
    remainingMs: number;
    isPaused: boolean;
    isExiting: boolean;
}

const DEFAULT_MAX_VISIBLE = 3;
const DEFAULT_DISPLAY_MS = 5200;
const DEFAULT_EXIT_MS = 240;

/**
 * Floating top-center in-game Achievement Toast Notification Stack.
 *
 * Features:
 * - Bounded concurrent stack (default 3) with automatic FIFO queue overflow
 * - Smooth compositor-only slide/fade transitions (`transform`, `opacity`)
 * - Pause-on-hover auto-dismiss timers with GPU-composited countdown hairline
 * - Clean unboxed metadata (zero pill badges, zero thick left accent bars)
 * - Zero `innerHTML` usage (100% safe DOM construction via `h()` and Lucide)
 */
export class AchievementToastHUD {
    public readonly root: HTMLElement;
    private readonly maxVisible: number;
    private readonly displayDurationMs: number;
    private readonly exitDurationMs: number;
    private readonly onShow?: (achievement: AchievementDefinition) => void;
    private readonly onSelect?: (achievement: AchievementDefinition) => void;
    private readonly onDismiss?: (achievementId: string) => void;

    private readonly activeToasts: ActiveToastEntry[] = [];
    private readonly queue: AchievementDefinition[] = [];
    private visible = true;

    constructor(options: AchievementToastHUDOptions = {}) {
        this.maxVisible = Math.max(1, options.maxVisible ?? DEFAULT_MAX_VISIBLE);
        this.displayDurationMs = Math.max(400, options.displayDurationMs ?? DEFAULT_DISPLAY_MS);
        this.exitDurationMs = Math.max(0, options.exitDurationMs ?? DEFAULT_EXIT_MS);
        this.onShow = options.onShow;
        this.onSelect = options.onSelect;
        this.onDismiss = options.onDismiss;

        this.root = h('div', {
            id: 'achievement-toast-stack',
            className: 'atoast-stack',
            role: 'region',
            attrs: {
                'aria-label': 'Achievement notifications',
                'aria-live': 'polite',
                'aria-relevant': 'additions',
            },
        });

        const host =
            options.mountTo !== undefined
                ? options.mountTo
                : typeof document !== 'undefined'
                    ? document.body
                    : null;
        if (host) {
            host.appendChild(this.root);
        }
    }

    public setVisible(visible: boolean): void {
        if (this.visible === visible) return;
        this.visible = visible;
        this.root.classList.toggle('hidden', !visible);
    }

    public isVisible(): boolean {
        return this.visible;
    }

    public getActiveCount(): number {
        return this.activeToasts.length;
    }

    public getQueuedCount(): number {
        return this.queue.length;
    }

    public getActiveIds(): string[] {
        return this.activeToasts.map((entry) => entry.achievement.id);
    }

    public push(achievement: AchievementDefinition): void {
        // Deduplicate if already visible or waiting in queue
        if (
            this.activeToasts.some((t) => t.achievement.id === achievement.id) ||
            this.queue.some((q) => q.id === achievement.id)
        ) {
            return;
        }

        if (this.activeToasts.length >= this.maxVisible) {
            this.queue.push(achievement);
            return;
        }

        this.mountToast(achievement);
    }

    public dismiss(achievementId: string, immediate = false): boolean {
        const idx = this.activeToasts.findIndex((t) => t.achievement.id === achievementId);
        if (idx === -1) {
            const qIdx = this.queue.findIndex((q) => q.id === achievementId);
            if (qIdx >= 0) {
                this.queue.splice(qIdx, 1);
                return true;
            }
            return false;
        }

        const entry = this.activeToasts[idx];
        if (entry.timerHandle !== null) {
            clearTimeout(entry.timerHandle);
            entry.timerHandle = null;
        }

        if (immediate || this.exitDurationMs === 0) {
            this.finalizeRemoval(entry);
            return true;
        }

        if (entry.isExiting) return true;
        entry.isExiting = true;
        entry.el.classList.add('is-exiting');
        entry.exitHandle = setTimeout(() => {
            this.finalizeRemoval(entry);
        }, this.exitDurationMs);
        return true;
    }

    public clear(): void {
        this.queue.length = 0;
        while (this.activeToasts.length > 0) {
            const entry = this.activeToasts.pop()!;
            if (entry.timerHandle !== null) clearTimeout(entry.timerHandle);
            if (entry.exitHandle !== null) clearTimeout(entry.exitHandle);
            if (entry.el.parentNode) {
                entry.el.parentNode.removeChild(entry.el);
            }
        }
    }

    public destroy(): void {
        this.clear();
        if (this.root.parentNode) {
            this.root.parentNode.removeChild(this.root);
        }
    }

    private mountToast(achievement: AchievementDefinition): void {
        const tierLabel = ACHIEVEMENT_TIER_LABELS[achievement.tier];
        const tierClass = getTierClass(achievement.tier);

        const dismissBtn = h(
            'button',
            {
                type: 'button',
                className: 'atoast-close',
                title: 'Dismiss notification',
                attrs: {
                    'data-atoast-dismiss': achievement.id,
                    'aria-label': `Dismiss ${achievement.title} achievement notification`,
                },
                onClick: (ev: MouseEvent) => {
                    ev?.stopPropagation?.();
                    this.dismiss(achievement.id);
                },
            },
            lucideIcon('x'),
        );

        const progressBar = h('div', {
            className: 'atoast-progress',
            style: `--atoast-duration: ${this.displayDurationMs}ms;`,
            attrs: { 'aria-hidden': 'true' },
        });

        const isInteractive = Boolean(this.onSelect);
        const card = h(
            'article',
            {
                className: `atoast-card ${tierClass}${isInteractive ? ' is-clickable' : ''}`,
                role: 'status',
                title: isInteractive ? 'Click to view in Hall of Valor' : undefined,
                attrs: {
                    'data-atoast-id': achievement.id,
                    'data-atoast-tier': achievement.tier,
                    'aria-atomic': 'true',
                },
                onClick: isInteractive
                    ? () => {
                          this.onSelect?.(achievement);
                          this.dismiss(achievement.id);
                      }
                    : undefined,
            },
            h(
                'div',
                { className: 'atoast-crest', attrs: { 'aria-hidden': 'true' } },
                lucideIcon(achievement.icon),
            ),
            h(
                'div',
                { className: 'atoast-copy' },
                h(
                    'div',
                    { className: 'atoast-meta' },
                    h('span', { className: 'atoast-kicker' }, 'Achievement Unlocked'),
                    h('span', { className: 'atoast-sep', attrs: { 'aria-hidden': 'true' } }, '·'),
                    h('span', { className: 'atoast-tier-text' }, tierLabel),
                    h('span', { className: 'atoast-sep', attrs: { 'aria-hidden': 'true' } }, '·'),
                    h('span', { className: 'atoast-milestone' }, achievement.milestoneLabel),
                ),
                h('h4', { className: 'atoast-title' }, achievement.title),
                h('p', { className: 'atoast-desc' }, achievement.description),
            ),
            dismissBtn,
            progressBar,
        );

        const entry: ActiveToastEntry = {
            achievement,
            el: card,
            timerHandle: null,
            exitHandle: null,
            startedAt: Date.now(),
            remainingMs: this.displayDurationMs,
            isPaused: false,
            isExiting: false,
        };

        card.addEventListener('mouseenter', () => this.pauseEntry(entry));
        card.addEventListener('mouseleave', () => this.resumeEntry(entry));

        this.activeToasts.push(entry);
        this.root.appendChild(card);

        try {
            if (typeof document !== 'undefined' && typeof card.querySelectorAll === 'function') {
                refreshIcons(card);
            }
        } catch {
            // Headless DOM test mock without full SVG support
        }

        this.scheduleDismiss(entry);
        this.onShow?.(achievement);
    }

    private scheduleDismiss(entry: ActiveToastEntry): void {
        if (entry.isExiting) return;
        if (entry.timerHandle !== null) {
            clearTimeout(entry.timerHandle);
        }
        entry.startedAt = Date.now();
        entry.timerHandle = setTimeout(() => {
            entry.timerHandle = null;
            this.dismiss(entry.achievement.id);
        }, entry.remainingMs);
    }

    private pauseEntry(entry: ActiveToastEntry): void {
        if (entry.isPaused || entry.isExiting) return;
        entry.isPaused = true;
        entry.el.classList.add('is-paused');
        const elapsed = Date.now() - entry.startedAt;
        entry.remainingMs = Math.max(400, entry.remainingMs - elapsed);
        if (entry.timerHandle !== null) {
            clearTimeout(entry.timerHandle);
            entry.timerHandle = null;
        }
    }

    private resumeEntry(entry: ActiveToastEntry): void {
        if (!entry.isPaused || entry.isExiting) return;
        entry.isPaused = false;
        entry.el.classList.remove('is-paused');
        this.scheduleDismiss(entry);
    }

    private finalizeRemoval(entry: ActiveToastEntry): void {
        if (entry.timerHandle !== null) {
            clearTimeout(entry.timerHandle);
            entry.timerHandle = null;
        }
        if (entry.exitHandle !== null) {
            clearTimeout(entry.exitHandle);
            entry.exitHandle = null;
        }
        const idx = this.activeToasts.indexOf(entry);
        if (idx >= 0) {
            this.activeToasts.splice(idx, 1);
        }
        if (entry.el.parentNode) {
            entry.el.parentNode.removeChild(entry.el);
        }
        this.onDismiss?.(entry.achievement.id);
        this.pumpQueue();
    }

    private pumpQueue(): void {
        while (this.activeToasts.length < this.maxVisible && this.queue.length > 0) {
            const next = this.queue.shift()!;
            this.mountToast(next);
        }
    }
}

function getTierClass(tier: AchievementTier): string {
    switch (tier) {
        case 'bronze':
            return 'is-bronze';
        case 'silver':
            return 'is-silver';
        case 'mythic':
            return 'is-mythic';
        case 'gold':
        default:
            return 'is-gold';
    }
}
