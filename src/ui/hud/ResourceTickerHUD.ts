export type ResourceKind = 'gold' | 'wood' | 'stone' | 'food' | 'favor';

export interface ResourceSnapshot {
    gold: number;
    wood: number;
    stone: number;
    food: number;
    favor: number;
    maxFavor: number;
}

export interface ResourceDeltaEvent {
    kind: ResourceKind;
    delta: number;
}

export interface ResourceTickerElements {
    gold: HTMLElement | null;
    wood: HTMLElement | null;
    stone: HTMLElement | null;
    food: HTMLElement | null;
    favor: HTMLElement | null;
}

const RESOURCE_KINDS: readonly ResourceKind[] = ['gold', 'wood', 'stone', 'food', 'favor'];
const COALESCE_WINDOW_MS = 220;
const TOAST_LIFETIME_MS = 1050;
const FLASH_DURATION_MS = 380;
const MAX_TOASTS_PER_RESOURCE = 4;

/**
 * Pure exponential-smoothing step for rolling resource counters.
 * Monotonically eases `displayed` toward `target` and snaps once within 0.45
 * so integer readouts always settle cleanly without hanging 1 short.
 */
export function stepResourceCounter(
    displayed: number,
    target: number,
    dtSec: number,
    speed: number = 11
): number {
    if (!Number.isFinite(displayed)) return target;
    const diff = target - displayed;
    if (Math.abs(diff) < 0.45) return target;
    const clampedDt = Math.max(0.001, Math.min(0.1, dtSec));
    const factor = 1 - Math.exp(-speed * clampedDt);
    const next = displayed + diff * factor;
    if (Math.abs(target - next) < 0.45) return target;
    return next;
}

interface ActiveToast {
    el: HTMLSpanElement;
    sign: 1 | -1;
    amount: number;
    createdAt: number;
    cleanupTimer: number | null;
}

export class ResourceTickerHUD {
    private readonly elements: ResourceTickerElements;
    private readonly containers: Record<ResourceKind, HTMLElement | null>;
    private readonly displayed: Record<ResourceKind, number> = { gold: 0, wood: 0, stone: 0, food: 0, favor: 0 };
    private readonly lastLive: Record<ResourceKind, number> = { gold: 0, wood: 0, stone: 0, food: 0, favor: 0 };
    private readonly lastRenderedText: Record<ResourceKind, string> = { gold: '', wood: '', stone: '', food: '', favor: '' };
    private readonly activeToasts: Record<ResourceKind, ActiveToast[]> = { gold: [], wood: [], stone: [], food: [], favor: [] };
    private readonly flashTimers: Record<ResourceKind, number | null> = { gold: null, wood: null, stone: null, food: null, favor: null };
    private initialized = false;
    private lastTickMs = 0;

    constructor(elements: ResourceTickerElements) {
        this.elements = elements;
        this.containers = {
            gold: elements.gold?.closest('.resource-item') as HTMLElement | null ?? elements.gold?.parentElement ?? null,
            wood: elements.wood?.closest('.resource-item') as HTMLElement | null ?? elements.wood?.parentElement ?? null,
            stone: elements.stone?.closest('.resource-item') as HTMLElement | null ?? elements.stone?.parentElement ?? null,
            food: elements.food?.closest('.resource-item') as HTMLElement | null ?? elements.food?.parentElement ?? null,
            favor: elements.favor?.closest('.resource-item') as HTMLElement | null ?? elements.favor?.parentElement ?? null,
        };
    }

    /** Immediately sets all counters to `snapshot` without spawning delta toasts (used on match start/reset). */
    public snapTo(snapshot: ResourceSnapshot, nowMs: number = 0): void {
        this.clearToasts();
        for (const kind of RESOURCE_KINDS) {
            const val = snapshot[kind];
            this.displayed[kind] = val;
            this.lastLive[kind] = val;
            this.writeDisplayText(kind, val, snapshot.maxFavor);
        }
        this.initialized = true;
        this.lastTickMs = nowMs;
    }

    /** Resets initialization state and clears active floating notifications. */
    public reset(): void {
        this.initialized = false;
        this.lastTickMs = 0;
        this.clearToasts();
    }

    /** Current interpolated value for a resource (exposed for tests and inspections). */
    public getDisplayedValue(kind: ResourceKind): number {
        return this.displayed[kind];
    }

    /**
     * Advances counter animations by one frame and emits floating delta badges
     * for discrete gains/spends (explicit events + direct-mutation fallback while
     * suppressing continuous small passive trickle).
     */
    public tick(
        nowMs: number,
        snapshot: ResourceSnapshot,
        explicitEvents: readonly ResourceDeltaEvent[] = []
    ): void {
        if (!this.initialized) {
            this.snapTo(snapshot, nowMs);
            return;
        }

        const dtSec = this.lastTickMs > 0 ? Math.max(0.001, Math.min(0.1, (nowMs - this.lastTickMs) / 1000)) : 1 / 60;
        this.lastTickMs = nowMs;

        const explicitSum: Record<ResourceKind, number> = { gold: 0, wood: 0, stone: 0, food: 0, favor: 0 };
        const gainBucket: Record<ResourceKind, number> = { gold: 0, wood: 0, stone: 0, food: 0, favor: 0 };
        const spendBucket: Record<ResourceKind, number> = { gold: 0, wood: 0, stone: 0, food: 0, favor: 0 };

        for (let i = 0; i < explicitEvents.length; i++) {
            const ev = explicitEvents[i];
            if (!ev || !Number.isFinite(ev.delta) || ev.delta === 0) continue;
            explicitSum[ev.kind] += ev.delta;
            if (ev.delta > 0) gainBucket[ev.kind] += ev.delta;
            else spendBucket[ev.kind] += ev.delta;
        }

        for (const kind of RESOURCE_KINDS) {
            const live = snapshot[kind];
            const prevLive = this.lastLive[kind];
            const rawDiff = live - prevLive;
            const unexplained = rawDiff - explicitSum[kind];
            this.lastLive[kind] = live;

            // Detect direct resource mutations (e.g. boss bounties, creep camps, runeforge spends)
            // while ignoring sub-2.0 positive passive Town Hall / Dynastic trickle ticks.
            if (unexplained >= 2.0) {
                gainBucket[kind] += unexplained;
            } else if (unexplained <= -1.0) {
                spendBucket[kind] += unexplained;
            }

            const gainRounded = Math.round(gainBucket[kind]);
            const spendRounded = Math.round(spendBucket[kind]);
            if (gainRounded >= 1) {
                this.spawnToast(kind, gainRounded, nowMs);
                this.triggerFlash(kind, 'gain');
            }
            if (spendRounded <= -1) {
                this.spawnToast(kind, spendRounded, nowMs);
                this.triggerFlash(kind, 'spend');
            }

            this.displayed[kind] = stepResourceCounter(this.displayed[kind], live, dtSec);
            this.writeDisplayText(kind, this.displayed[kind], snapshot.maxFavor);
        }
    }

    private writeDisplayText(kind: ResourceKind, value: number, maxFavor: number): void {
        const el = this.elements[kind];
        if (!el) return;
        const clamped = Math.max(0, Math.floor(value + 0.0001));
        const formatted = kind === 'favor' ? `${clamped}/${maxFavor}` : clamped.toString();
        if (this.lastRenderedText[kind] !== formatted) {
            this.lastRenderedText[kind] = formatted;
            el.textContent = formatted;
        }
    }

    private triggerFlash(kind: ResourceKind, mode: 'gain' | 'spend'): void {
        const container = this.containers[kind];
        if (!container) return;
        const addCls = mode === 'gain' ? 'res-gain-flash' : 'res-spend-flash';
        const remCls = mode === 'gain' ? 'res-spend-flash' : 'res-gain-flash';
        container.classList.remove(remCls, addCls);
        // Trigger restart safely without forcing synchronous style flush when unavailable
        container.classList.add(addCls);
        if (this.flashTimers[kind] !== null) {
            globalThis.clearTimeout(this.flashTimers[kind]!);
        }
        this.flashTimers[kind] = globalThis.setTimeout(() => {
            container.classList.remove(addCls);
            this.flashTimers[kind] = null;
        }, FLASH_DURATION_MS) as unknown as number;
    }

    private spawnToast(kind: ResourceKind, delta: number, nowMs: number): void {
        const container = this.containers[kind];
        if (!container || typeof document === 'undefined') return;
        const sign: 1 | -1 = delta > 0 ? 1 : -1;
        const list = this.activeToasts[kind];

        // Coalesce rapid same-sign deltas on the same resource within COALESCE_WINDOW_MS
        for (let i = list.length - 1; i >= 0; i--) {
            const existing = list[i];
            if (existing.sign === sign && nowMs - existing.createdAt <= COALESCE_WINDOW_MS) {
                existing.amount += delta;
                existing.createdAt = nowMs;
                existing.el.textContent = formatDeltaText(existing.amount);
                return;
            }
        }

        // Enforce per-resource cap so bursts never crowd the HUD
        while (list.length >= MAX_TOASTS_PER_RESOURCE) {
            const oldest = list.shift();
            if (oldest) this.disposeToast(oldest);
        }

        const span = document.createElement('span');
        span.className = `res-float-toast res-kind-${kind} ${sign > 0 ? 'is-gain' : 'is-spend'}`;
        // Slight horizontal stagger when multiple badges overlap on the same pill
        const laneOffset = (list.length % 3) * 10 - 10;
        if (laneOffset !== 0) {
            span.style.setProperty('--res-toast-x', `${laneOffset}px`);
        }
        span.textContent = formatDeltaText(delta);
        container.appendChild(span);

        const entry: ActiveToast = {
            el: span,
            sign,
            amount: delta,
            createdAt: nowMs,
            cleanupTimer: null,
        };
        list.push(entry);

        const removeSelf = () => {
            const idx = list.indexOf(entry);
            if (idx >= 0) list.splice(idx, 1);
            this.disposeToast(entry);
        };
        span.addEventListener('animationend', removeSelf, { once: true });
        entry.cleanupTimer = globalThis.setTimeout(removeSelf, TOAST_LIFETIME_MS) as unknown as number;
    }

    private disposeToast(entry: ActiveToast): void {
        if (entry.cleanupTimer !== null) {
            globalThis.clearTimeout(entry.cleanupTimer);
            entry.cleanupTimer = null;
        }
        if (entry.el.parentNode) {
            entry.el.parentNode.removeChild(entry.el);
        }
    }

    private clearToasts(): void {
        for (const kind of RESOURCE_KINDS) {
            const list = this.activeToasts[kind];
            while (list.length > 0) {
                const entry = list.pop();
                if (entry) this.disposeToast(entry);
            }
            if (this.flashTimers[kind] !== null) {
                globalThis.clearTimeout(this.flashTimers[kind]!);
                this.flashTimers[kind] = null;
            }
            const container = this.containers[kind];
            if (container) {
                container.classList.remove('res-gain-flash', 'res-spend-flash');
            }
        }
    }
}

function formatDeltaText(delta: number): string {
    const rounded = Math.round(delta);
    return rounded > 0 ? `+${rounded}` : `${rounded}`;
}
