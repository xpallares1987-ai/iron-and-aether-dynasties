export type BattlefieldAlertCategory = 'attack' | 'unit' | 'building' | 'upgrade' | 'hero';

export interface BattlefieldAlert {
    id: number;
    category: BattlefieldAlertCategory;
    title: string;
    detail: string;
    x: number;
    y: number;
    createdAtSec: number;
    expiresAtSec: number;
    count: number;
    unitKey?: string;
}

export interface PushAlertInput {
    category: BattlefieldAlertCategory;
    title: string;
    detail?: string;
    x: number;
    y: number;
    gameTimeSec: number;
    lifetimeSec?: number;
    /** Optional deduplication key for coalescing rapid repeats (e.g. unit name). */
    unitKey?: string;
}

const DEFAULT_LIFETIMES: Record<BattlefieldAlertCategory, number> = {
    attack: 12,
    building: 9,
    upgrade: 10,
    hero: 10,
    unit: 7,
};

const MAX_ACTIVE_ALERTS = 5;
const ATTACK_THROTTLE_SEC = 4.5;
const ATTACK_MERGE_RADIUS_SQ = 260 * 260;
const UNIT_COALESCE_SEC = 2.5;
const UNIT_COALESCE_RADIUS_SQ = 240 * 240;

export function formatAlertTimestamp(gameTimeSec: number): string {
    const clamped = Math.max(0, Math.floor(gameTimeSec));
    const mins = Math.floor(clamped / 60);
    const secs = clamped % 60;
    return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
}

export class BattlefieldAlertFeed {
    private alerts: BattlefieldAlert[] = [];
    private nextId: number = 1;
    private cycleCursor: number = 0;
    private lastCycleMs: number = 0;
    private version: number = 0;

    public getVersion(): number {
        return this.version;
    }

    public push(input: PushAlertInput): BattlefieldAlert | null {
        const now = Math.max(0, input.gameTimeSec);
        this.prune(now);

        const lifetime = input.lifetimeSec ?? DEFAULT_LIFETIMES[input.category];

        // Throttle / refresh nearby attack alerts so combat does not flood the feed
        if (input.category === 'attack') {
            for (let i = 0; i < this.alerts.length; i++) {
                const existing = this.alerts[i];
                if (existing.category !== 'attack') continue;
                const dx = existing.x - input.x;
                const dy = existing.y - input.y;
                if (dx * dx + dy * dy <= ATTACK_MERGE_RADIUS_SQ && (now - existing.createdAtSec) < ATTACK_THROTTLE_SEC) {
                    existing.expiresAtSec = Math.max(existing.expiresAtSec, now + lifetime);
                    existing.x = input.x;
                    existing.y = input.y;
                    this.version++;
                    return null;
                }
            }
        }

        // Coalesce rapid unit-ready notifications of the same type near the same barracks/base
        if (input.category === 'unit' && input.unitKey) {
            for (let i = 0; i < this.alerts.length; i++) {
                const existing = this.alerts[i];
                if (existing.category !== 'unit' || existing.unitKey !== input.unitKey) continue;
                const dx = existing.x - input.x;
                const dy = existing.y - input.y;
                if (dx * dx + dy * dy <= UNIT_COALESCE_RADIUS_SQ && (now - existing.createdAtSec) <= UNIT_COALESCE_SEC) {
                    existing.count += 1;
                    existing.title = `${existing.count}x ${input.title}`;
                    existing.createdAtSec = now;
                    existing.expiresAtSec = now + lifetime;
                    // Move updated alert to newest slot
                    this.alerts.splice(i, 1);
                    this.alerts.unshift(existing);
                    this.cycleCursor = 0;
                    this.version++;
                    return existing;
                }
            }
        }

        const alert: BattlefieldAlert = {
            id: this.nextId++,
            category: input.category,
            title: input.title,
            detail: input.detail ?? '',
            x: input.x,
            y: input.y,
            createdAtSec: now,
            expiresAtSec: now + lifetime,
            count: 1,
            unitKey: input.unitKey,
        };

        this.alerts.unshift(alert);
        if (this.alerts.length > MAX_ACTIVE_ALERTS) {
            this.alerts.length = MAX_ACTIVE_ALERTS;
        }
        this.cycleCursor = 0;
        this.version++;
        return alert;
    }

    public prune(gameTimeSec: number): boolean {
        const before = this.alerts.length;
        if (before === 0) return false;
        let write = 0;
        for (let i = 0; i < this.alerts.length; i++) {
            if (this.alerts[i].expiresAtSec > gameTimeSec) {
                this.alerts[write++] = this.alerts[i];
            }
        }
        if (write !== before) {
            this.alerts.length = write;
            if (this.cycleCursor >= this.alerts.length) this.cycleCursor = 0;
            this.version++;
            return true;
        }
        return false;
    }

    public getActive(gameTimeSec?: number): readonly BattlefieldAlert[] {
        if (typeof gameTimeSec === 'number') {
            this.prune(gameTimeSec);
        }
        return this.alerts;
    }

    public getLatest(gameTimeSec?: number): BattlefieldAlert | null {
        const list = this.getActive(gameTimeSec);
        return list.length > 0 ? list[0] : null;
    }

    /**
     * Returns the newest alert on the first tap, then cycles through older active alerts
     * when tapped repeatedly within 4 seconds.
     */
    public cycleAlert(gameTimeSec?: number, nowMs: number = performance.now()): BattlefieldAlert | null {
        const list = this.getActive(gameTimeSec);
        if (list.length === 0) {
            this.cycleCursor = 0;
            return null;
        }
        if (nowMs - this.lastCycleMs > 4000) {
            this.cycleCursor = 0;
        }
        const alert = list[this.cycleCursor % list.length];
        this.cycleCursor = (this.cycleCursor + 1) % list.length;
        this.lastCycleMs = nowMs;
        return alert;
    }

    public dismiss(id: number): boolean {
        const idx = this.alerts.findIndex(a => a.id === id);
        if (idx === -1) return false;
        this.alerts.splice(idx, 1);
        if (this.cycleCursor >= this.alerts.length) this.cycleCursor = 0;
        this.version++;
        return true;
    }

    public clear(): void {
        if (this.alerts.length === 0) return;
        this.alerts = [];
        this.cycleCursor = 0;
        this.lastCycleMs = 0;
        this.version++;
    }
}
