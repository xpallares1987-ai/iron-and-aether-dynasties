import {
    formatAlertTimestamp,
    getAlertCategoryTag,
    getAlertRemainingFraction,
    matchesAlertFeedFilter,
    type AlertFeedFilter,
    type BattlefieldAlert,
} from '../core/BattlefieldAlerts';

export interface BattlefieldAlertFeedCallbacks {
    onJumpToAlert: (alert: BattlefieldAlert) => void;
    onJumpLatest: () => void;
    onDismissAlert: (alertId: number) => void;
    onClearAll: () => void;
}

export interface AlertFeedRenderState {
    alerts: readonly BattlefieldAlert[];
    version: number;
    gameTimeSec: number;
    hotkeyLabel: string;
    visible: boolean;
}

const FILTER_TABS: readonly { id: AlertFeedFilter; label: string; title: string }[] = [
    { id: 'all', label: 'All', title: 'Show all active battlefield alerts' },
    { id: 'combat', label: 'Combat', title: 'Enemy attacks, hero crises, and contested objectives' },
    { id: 'tactical', label: 'Ops', title: 'Economy reserves, production, buildings, and upgrades' },
];

/**
 * Click-to-jump Battlefield Alert Feed UI component.
 *
 * Displays live enemy attacks and critical tactical events with:
 * - Instant click-to-jump camera centering with visual focus confirmation
 * - Category quick-filters (All / Combat / Ops) and critical threat counter
 * - One-click Jump Latest (mirrored to hotkey), Clear All, and Collapse toggle
 * - Smooth in-place GPU-composited expiry hairline bars without DOM thrashing
 * - Zero `innerHTML` usage (100% safe DOM node construction)
 */
export class BattlefieldAlertFeedUI {
    private readonly container: HTMLElement | null;
    private readonly callbacks: BattlefieldAlertFeedCallbacks;

    private activeFilter: AlertFeedFilter = 'all';
    private collapsed: boolean = false;
    private lastFocusedAlertId: number = -1;
    private lastRenderSig: string = '';
    private lastState: AlertFeedRenderState | null = null;
    private progressFills: Map<number, HTMLElement> = new Map();

    constructor(container: HTMLElement | null, callbacks: BattlefieldAlertFeedCallbacks) {
        this.container = container;
        this.callbacks = callbacks;
        if (this.container) {
            this.container.setAttribute('role', 'region');
            this.container.setAttribute('aria-label', 'Battlefield alerts');
        }
    }

    public getFilter(): AlertFeedFilter {
        return this.activeFilter;
    }

    public setFilter(filter: AlertFeedFilter): void {
        if (this.activeFilter === filter) return;
        this.activeFilter = filter;
        this.lastRenderSig = '';
        if (this.lastState) this.render(this.lastState);
    }

    public isCollapsed(): boolean {
        return this.collapsed;
    }

    public setCollapsed(collapsed: boolean): void {
        if (this.collapsed === collapsed) return;
        this.collapsed = collapsed;
        this.lastRenderSig = '';
        if (this.lastState) this.render(this.lastState);
    }

    public getLastFocusedAlertId(): number {
        return this.lastFocusedAlertId;
    }

    public render(state: AlertFeedRenderState): void {
        this.lastState = state;
        if (!this.container) return;

        if (!state.visible || state.alerts.length === 0) {
            this.container.style.display = 'none';
            if (this.lastRenderSig !== '') {
                this.container.replaceChildren();
                this.progressFills.clear();
                this.lastRenderSig = '';
            }
            return;
        }

        this.container.style.display = 'flex';
        const filtered = this.activeFilter === 'all'
            ? state.alerts
            : state.alerts.filter(a => matchesAlertFeedFilter(a, this.activeFilter));

        const criticalCount = state.alerts.reduce(
            (acc, a) => acc + (a.priority === 'critical' ? 1 : 0),
            0
        );

        const sig = [
            state.version,
            state.hotkeyLabel,
            state.alerts.length,
            filtered.length,
            criticalCount,
            this.activeFilter,
            this.collapsed ? '1' : '0',
            this.lastFocusedAlertId,
        ].join('|');

        if (sig === this.lastRenderSig) {
            // Fast path: update expiry hairlines in place without rebuilding DOM nodes
            this.updateProgressBars(filtered, state.gameTimeSec);
            return;
        }
        this.lastRenderSig = sig;
        this.progressFills.clear();

        const frag = document.createDocumentFragment();
        frag.appendChild(this.createHeader(state.alerts.length, criticalCount, state.hotkeyLabel));

        if (!this.collapsed) {
            if (filtered.length === 0) {
                frag.appendChild(this.createEmptyFilterRow());
            } else {
                for (let i = 0; i < filtered.length; i++) {
                    frag.appendChild(
                        this.createAlertRow(
                            filtered[i],
                            i === 0 ? state.hotkeyLabel : null,
                            state.gameTimeSec
                        )
                    );
                }
            }
        }

        this.container.replaceChildren(frag);
    }

    public destroy(): void {
        if (this.container) {
            this.container.replaceChildren();
            this.container.style.display = 'none';
        }
        this.progressFills.clear();
        this.lastRenderSig = '';
        this.lastState = null;
    }

    private updateProgressBars(alerts: readonly BattlefieldAlert[], gameTimeSec: number): void {
        for (let i = 0; i < alerts.length; i++) {
            const alert = alerts[i];
            const fill = this.progressFills.get(alert.id);
            if (!fill) continue;
            const frac = getAlertRemainingFraction(alert, gameTimeSec);
            fill.style.transform = `scaleX(${frac.toFixed(3)})`;
        }
    }

    private createHeader(totalCount: number, criticalCount: number, hotkeyLabel: string): HTMLElement {
        const header = document.createElement('div');
        header.className = criticalCount > 0 ? 'bf-alert-header has-critical' : 'bf-alert-header';

        const topRow = document.createElement('div');
        topRow.className = 'bf-alert-header-top';

        const titleGroup = document.createElement('div');
        titleGroup.className = 'bf-alert-heading-group';

        const titleWrap = document.createElement('span');
        titleWrap.className = 'bf-alert-heading';
        titleWrap.textContent = `ALERTS · ${totalCount}`;
        titleGroup.appendChild(titleWrap);

        if (criticalCount > 0) {
            const critBadge = document.createElement('span');
            critBadge.className = 'bf-alert-critical-count';
            critBadge.textContent = `${criticalCount} CRIT`;
            critBadge.title = `${criticalCount} critical threat alert${criticalCount === 1 ? '' : 's'} active`;
            titleGroup.appendChild(critBadge);
        }

        const actions = document.createElement('div');
        actions.className = 'bf-alert-header-actions';

        const jumpBtn = document.createElement('button');
        jumpBtn.type = 'button';
        jumpBtn.className = 'bf-alert-header-btn bf-alert-jump-btn';
        jumpBtn.dataset.action = 'jump-latest';
        jumpBtn.title = `Jump camera to latest alert (${hotkeyLabel})`;
        jumpBtn.textContent = `Jump (${hotkeyLabel})`;
        jumpBtn.addEventListener('click', (ev) => {
            ev.stopPropagation();
            this.callbacks.onJumpLatest();
        });

        const clearBtn = document.createElement('button');
        clearBtn.type = 'button';
        clearBtn.className = 'bf-alert-header-btn bf-alert-clear-btn';
        clearBtn.dataset.action = 'clear-all';
        clearBtn.title = 'Dismiss all active alerts';
        clearBtn.textContent = 'Clear';
        clearBtn.addEventListener('click', (ev) => {
            ev.stopPropagation();
            this.lastFocusedAlertId = -1;
            this.callbacks.onClearAll();
        });

        const collapseBtn = document.createElement('button');
        collapseBtn.type = 'button';
        collapseBtn.className = 'bf-alert-header-btn bf-alert-collapse-btn';
        collapseBtn.dataset.action = 'toggle-collapse';
        collapseBtn.title = this.collapsed ? 'Expand alert feed' : 'Collapse alert feed';
        collapseBtn.setAttribute('aria-expanded', this.collapsed ? 'false' : 'true');
        collapseBtn.textContent = this.collapsed ? '+' : '−';
        collapseBtn.addEventListener('click', (ev) => {
            ev.stopPropagation();
            this.setCollapsed(!this.collapsed);
        });

        actions.append(jumpBtn, clearBtn, collapseBtn);
        topRow.append(titleGroup, actions);
        header.appendChild(topRow);

        if (!this.collapsed) {
            const filterRow = document.createElement('div');
            filterRow.className = 'bf-alert-filters';
            filterRow.setAttribute('role', 'tablist');
            filterRow.setAttribute('aria-label', 'Filter alerts by category');

            for (const tab of FILTER_TABS) {
                const isActive = this.activeFilter === tab.id;
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.className = isActive ? 'bf-alert-filter-btn is-active' : 'bf-alert-filter-btn';
                btn.dataset.alertFilter = tab.id;
                btn.title = tab.title;
                btn.setAttribute('role', 'tab');
                btn.setAttribute('aria-selected', isActive ? 'true' : 'false');
                btn.textContent = tab.label;
                btn.addEventListener('click', (ev) => {
                    ev.stopPropagation();
                    this.setFilter(tab.id);
                });
                filterRow.appendChild(btn);
            }
            header.appendChild(filterRow);
        }

        return header;
    }

    private createEmptyFilterRow(): HTMLElement {
        const empty = document.createElement('div');
        empty.className = 'bf-alert-empty';
        empty.textContent = `No ${this.activeFilter} alerts active`;
        return empty;
    }

    private createAlertRow(
        alert: BattlefieldAlert,
        hotkeyBadge: string | null,
        gameTimeSec: number
    ): HTMLElement {
        const row = document.createElement('div');
        const classes = ['bf-alert-item', `bf-alert-${alert.category}`];
        if (alert.priority === 'critical') classes.push('is-critical');
        if (alert.id === this.lastFocusedAlertId) classes.push('is-focused');
        row.className = classes.join(' ');
        row.dataset.alertId = String(alert.id);
        row.dataset.category = alert.category;
        row.dataset.priority = alert.priority;

        const bodyBtn = document.createElement('button');
        bodyBtn.type = 'button';
        bodyBtn.className = 'bf-alert-btn';
        bodyBtn.title = `Click to center camera on ${alert.title}`;
        bodyBtn.setAttribute('aria-label', `Jump camera to ${alert.title}${alert.detail ? `: ${alert.detail}` : ''}`);

        const tag = document.createElement('span');
        tag.className = 'bf-alert-tag';
        tag.textContent = getAlertCategoryTag(alert.category);

        const textWrap = document.createElement('div');
        textWrap.className = 'bf-alert-text';

        const top = document.createElement('div');
        top.className = 'bf-alert-top';

        const title = document.createElement('span');
        title.className = 'bf-alert-title';
        const showRepeatCount = alert.count > 1 && !alert.title.startsWith(`${alert.count}x `);
        title.textContent = showRepeatCount ? `${alert.title} ×${alert.count}` : alert.title;

        const time = document.createElement('span');
        time.className = 'bf-alert-time';
        time.textContent = formatAlertTimestamp(alert.createdAtSec);

        top.append(title, time);
        textWrap.appendChild(top);

        if (alert.detail || hotkeyBadge) {
            const sub = document.createElement('div');
            sub.className = 'bf-alert-sub';
            const detailSpan = document.createElement('span');
            detailSpan.className = 'bf-alert-detail';
            detailSpan.textContent = alert.detail;
            sub.appendChild(detailSpan);

            if (hotkeyBadge) {
                const kbd = document.createElement('span');
                kbd.className = 'bf-alert-kbd';
                kbd.textContent = hotkeyBadge;
                sub.appendChild(kbd);
            }
            textWrap.appendChild(sub);
        }

        bodyBtn.append(tag, textWrap);
        bodyBtn.addEventListener('click', () => {
            this.lastFocusedAlertId = alert.id;
            this.callbacks.onJumpToAlert(alert);
            this.lastRenderSig = '';
            if (this.lastState) this.render(this.lastState);
        });

        const closeBtn = document.createElement('button');
        closeBtn.type = 'button';
        closeBtn.className = 'bf-alert-dismiss';
        closeBtn.textContent = '×';
        closeBtn.title = 'Dismiss alert';
        closeBtn.setAttribute('aria-label', `Dismiss ${alert.title}`);
        closeBtn.addEventListener('click', (ev) => {
            ev.stopPropagation();
            if (this.lastFocusedAlertId === alert.id) {
                this.lastFocusedAlertId = -1;
            }
            this.callbacks.onDismissAlert(alert.id);
        });

        // Live GPU-composited expiry hairline along the bottom edge
        const progressTrack = document.createElement('div');
        progressTrack.className = 'bf-alert-progress';
        progressTrack.setAttribute('aria-hidden', 'true');
        const progressFill = document.createElement('div');
        progressFill.className = 'bf-alert-progress-fill';
        const frac = getAlertRemainingFraction(alert, gameTimeSec);
        progressFill.style.transform = `scaleX(${frac.toFixed(3)})`;
        progressTrack.appendChild(progressFill);
        this.progressFills.set(alert.id, progressFill);

        row.append(bodyBtn, closeBtn, progressTrack);
        return row;
    }
}
