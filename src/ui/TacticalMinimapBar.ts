import { h } from './dom';

export type MinimapFilterMode = 'all' | 'military' | 'economy' | 'objectives' | 'elevation';

export interface TacticalMinimapBarCallbacks {
    onFilterChange: (mode: MinimapFilterMode) => void;
    onTogglePingMode: () => boolean;
    onQuickSave: () => void;
}

export interface MinimapFilterOption {
    mode: MinimapFilterMode;
    label: string;
    title: string;
    legend: string;
}

export const MINIMAP_FILTER_OPTIONS: readonly MinimapFilterOption[] = [
    {
        mode: 'all',
        label: 'All',
        title: 'All units, resources, and objectives (Alt+M to cycle)',
        legend: '',
    },
    {
        mode: 'military',
        label: 'Mil',
        title: 'Armies, heroes, and combat hotspots (Alt+M to cycle)',
        legend: 'Armies · Hero Rings',
    },
    {
        mode: 'economy',
        label: 'Eco',
        title: 'Resource nodes, depletion status, and workers (Alt+M to cycle)',
        legend: 'Gold · Wood · Stone · Low',
    },
    {
        mode: 'objectives',
        label: 'Obj',
        title: 'Shrines, depots, relic towers, and capture progress (Alt+M to cycle)',
        legend: 'Shrines · Depots · Relics',
    },
    {
        mode: 'elevation',
        label: 'Elev',
        title: 'High-ground ridges and river ford chokepoints (Alt+M to cycle)',
        legend: 'High Ground · River Fords',
    },
];

/**
 * Compact tactical minimap filter, contextual legend, and ping control dock
 * anchored directly above the bottom-left Pixi minimap (192x192 at x=4, bottom=4).
 */
export class TacticalMinimapBar {
    private root: HTMLDivElement;
    private activeMode: MinimapFilterMode = 'all';
    private pingArmed: boolean = false;
    private callbacks: TacticalMinimapBarCallbacks;

    constructor(callbacks: TacticalMinimapBarCallbacks, container: HTMLElement | null = document.body) {
        this.callbacks = callbacks;
        this.root = h('div', {
            id: 'tactical-minimap-bar',
            className: 'tactical-minimap-dock hidden',
            attrs: { role: 'toolbar', 'aria-label': 'Tactical minimap controls' },
        });
        this.render();
        container?.appendChild(this.root);
    }

    public getElement(): HTMLDivElement {
        return this.root;
    }

    public setVisible(visible: boolean): void {
        this.root.classList.toggle('hidden', !visible);
    }

    public setMode(mode: MinimapFilterMode): void {
        if (this.activeMode === mode) return;
        this.activeMode = mode;
        this.render();
    }

    public getMode(): MinimapFilterMode {
        return this.activeMode;
    }

    public cycleFilter(step: number = 1): MinimapFilterMode {
        const idx = MINIMAP_FILTER_OPTIONS.findIndex(o => o.mode === this.activeMode);
        const len = MINIMAP_FILTER_OPTIONS.length;
        const nextIdx = (((idx === -1 ? 0 : idx) + step) % len + len) % len;
        const nextMode = MINIMAP_FILTER_OPTIONS[nextIdx].mode;
        this.activeMode = nextMode;
        this.callbacks.onFilterChange(nextMode);
        this.render();
        return nextMode;
    }

    public setPingArmed(armed: boolean): void {
        if (this.pingArmed === armed) return;
        this.pingArmed = armed;
        this.render();
    }

    public isPingArmed(): boolean {
        return this.pingArmed;
    }

    private render(): void {
        const children: HTMLElement[] = [];

        const activeOpt = MINIMAP_FILTER_OPTIONS.find(o => o.mode === this.activeMode);
        if (this.pingArmed) {
            const banner = h(
                'div',
                { className: 'tm-status-strip is-ping-armed' },
                h('span', { className: 'tm-status-tag' }, 'PING'),
                h('span', { className: 'tm-status-copy' }, 'Click minimap (G cancel)')
            );
            children.push(banner);
        } else if (activeOpt && activeOpt.legend) {
            const legend = h(
                'div',
                { className: `tm-status-strip tm-mode-${activeOpt.mode}` },
                h('span', { className: 'tm-status-tag' }, activeOpt.label.toUpperCase()),
                h('span', { className: 'tm-status-copy' }, activeOpt.legend)
            );
            children.push(legend);
        }

        const filterRow = h('div', { className: 'tm-filter-row' });
        for (const opt of MINIMAP_FILTER_OPTIONS) {
            const active = this.activeMode === opt.mode;
            const btn = h('button', {
                type: 'button',
                className: active ? 'tm-filter-btn is-active' : 'tm-filter-btn',
                title: opt.title,
                attrs: {
                    'aria-pressed': active ? 'true' : 'false',
                    'data-filter': opt.mode,
                },
            }, opt.label);
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                this.activeMode = opt.mode;
                this.callbacks.onFilterChange(opt.mode);
                this.render();
            });
            filterRow.appendChild(btn);
        }

        const actionRow = h('div', { className: 'tm-action-row' });
        const pingBtn = h('button', {
            type: 'button',
            className: this.pingArmed ? 'tm-action-btn tm-ping-btn is-armed' : 'tm-action-btn tm-ping-btn',
            title: 'Tactical Map Ping (G): Click minimap to spotlight a location',
            attrs: {
                'aria-pressed': this.pingArmed ? 'true' : 'false',
                'data-action': 'ping',
            },
        }, this.pingArmed ? 'Ping On' : 'Ping (G)');
        pingBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            this.pingArmed = this.callbacks.onTogglePingMode();
            this.render();
        });

        const saveBtn = h('button', {
            type: 'button',
            className: 'tm-action-btn tm-save-btn',
            title: 'Quicksave Battle (F5)',
            attrs: { 'data-action': 'save' },
        }, 'Save (F5)');
        saveBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            this.callbacks.onQuickSave();
        });

        actionRow.append(pingBtn, saveBtn);
        children.push(filterRow, actionRow);
        this.root.replaceChildren(...children);
    }
}
