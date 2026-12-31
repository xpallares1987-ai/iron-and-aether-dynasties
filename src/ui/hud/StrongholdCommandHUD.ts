import type { StrongholdSummary } from '../../castle/CastleManager';
import { h, lucideIcon } from '../dom';
import { refreshIcons } from '../IconHelper';

export interface StrongholdCommandGameAdapter {
    localPlayerIndex?: number;
    resources: number;
    aiResources?: number;
    castleManager?: {
        FEAST_COST_GOLD?: number;
        getStrongholdSummary(faction: number): StrongholdSummary;
    };
}

export interface StrongholdCommandSnapshot {
    localPlayer: number;
    gold: number;
    feastCostGold: number;
    summary: StrongholdSummary;
    canHostFeast: boolean;
    canStepRationsDown: boolean;
    canStepRationsUp: boolean;
    canStepTaxesDown: boolean;
    canStepTaxesUp: boolean;
    canToggleLockdown: boolean;
    canIgnitePitch: boolean;
}

export interface StrongholdCommandHUDCallbacks {
    onOpenCastleModal?: () => void;
    onSetRationLevel?: (level: number) => void;
    onSetTaxRate?: (rate: number) => void;
    onHostRoyalFeast?: () => void;
    onToggleLockdown?: (lock: boolean) => void;
    onIgnitePitch?: () => void;
    onFocusPosition?: (x: number, y: number) => void;
}

export interface StrongholdCommandHUDOptions {
    mountTo?: HTMLElement | null;
}

const RATION_LABELS = ['None', 'Half', 'Normal', 'Double', 'Feast'] as const;
const TAX_STEPS = [-4, -2, 0, 2, 4, 6, 8] as const;

export function formatTaxLabel(taxRate: number): string {
    if (taxRate <= -4) return 'Bribe++';
    if (taxRate === -2) return 'Bribe';
    if (taxRate === 0) return '0% Tax';
    if (taxRate === 2) return 'Low';
    if (taxRate === 4) return 'High';
    if (taxRate === 6) return 'Cruel';
    return 'Extort';
}

export function nextTaxStep(current: number, delta: -1 | 1): number {
    let idx = TAX_STEPS.findIndex((v) => v >= current);
    if (idx === -1) idx = TAX_STEPS.length - 1;
    const nextIdx = Math.max(0, Math.min(TAX_STEPS.length - 1, idx + delta));
    return TAX_STEPS[nextIdx];
}

export function collectStrongholdCommandSnapshot(
    game: StrongholdCommandGameAdapter,
): StrongholdCommandSnapshot {
    const localPlayer = game.localPlayerIndex ?? 0;
    const gold = localPlayer === 0 ? (game.resources ?? 0) : (game.aiResources ?? game.resources ?? 0);
    const feastCostGold = game.castleManager?.FEAST_COST_GOLD ?? 60;

    const summary: StrongholdSummary = game.castleManager?.getStrongholdSummary(localPlayer) ?? {
        popularity: 75,
        tier: 'Stable',
        economySpeedMultiplier: 1.0,
        moraleBonusPct: 0,
        breakdown: { base: 50, rations: 0, diversity: 14, ale: 4, taxes: 0, feast: 0, total: 75 },
        rationLevel: 2,
        taxRate: 0,
        aleConsumption: 1,
        stock: { bread: 20, apples: 10, meat: 10, ale: 10, pitch: 15, totalFood: 40, foodVarietyCount: 4 },
        feastRemaining: 0,
        feastCooldown: 0,
        wallCount: 0,
        damagedWalls: 0,
        gateCount: 0,
        barredGates: 0,
        drawbridgeCount: 0,
        raisedDrawbridges: 0,
        mountedArchers: 0,
        oilPotCount: 0,
        readyOilPots: 0,
        pitchTrapCount: 0,
        activeInfernos: 0,
        isLockdownActive: false,
        siegeAlertActive: false,
        firstDamagedFortPos: null,
    };

    const canHostFeast =
        summary.feastRemaining <= 0 &&
        summary.feastCooldown <= 0 &&
        gold >= feastCostGold;

    return {
        localPlayer,
        gold,
        feastCostGold,
        summary,
        canHostFeast,
        canStepRationsDown: summary.rationLevel > 0,
        canStepRationsUp: summary.rationLevel < 4,
        canStepTaxesDown: summary.taxRate > TAX_STEPS[0],
        canStepTaxesUp: summary.taxRate < TAX_STEPS[TAX_STEPS.length - 1],
        canToggleLockdown: summary.gateCount + summary.drawbridgeCount > 0,
        canIgnitePitch: summary.pitchTrapCount > 0,
    };
}

function buildSignature(snap: StrongholdCommandSnapshot, compact: boolean): string {
    const s = snap.summary;
    return [
        compact ? '1' : '0',
        s.popularity,
        s.tier,
        Math.round(s.economySpeedMultiplier * 100),
        s.moraleBonusPct,
        s.rationLevel,
        s.taxRate,
        s.aleConsumption,
        s.stock.bread,
        s.stock.apples,
        s.stock.meat,
        s.stock.ale,
        s.stock.pitch,
        Math.ceil(s.feastRemaining),
        Math.ceil(s.feastCooldown),
        snap.canHostFeast ? '1' : '0',
        s.wallCount,
        s.damagedWalls,
        s.gateCount,
        s.barredGates,
        s.drawbridgeCount,
        s.raisedDrawbridges,
        s.mountedArchers,
        s.oilPotCount,
        s.readyOilPots,
        s.pitchTrapCount,
        s.activeInfernos,
        s.isLockdownActive ? '1' : '0',
    ].join('|');
}

export class StrongholdCommandHUD {
    public readonly root: HTMLElement;
    private readonly callbacks: StrongholdCommandHUDCallbacks;
    private isCompact = false;
    private visible = false;
    private lastSignature = '';
    private lastSnapshot: StrongholdCommandSnapshot | null = null;

    constructor(callbacks: StrongholdCommandHUDCallbacks = {}, options: StrongholdCommandHUDOptions = {}) {
        this.callbacks = callbacks;
        this.root = h('aside', {
            id: 'stronghold-command-hud',
            className: 'shc-root hidden',
            role: 'region',
            attrs: { 'aria-label': 'Stronghold Command Strip' },
        });

        const host = options.mountTo !== undefined
            ? options.mountTo
            : (typeof document !== 'undefined' ? document.body : null);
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

    public setCompact(compact: boolean): void {
        if (this.isCompact === compact) return;
        this.isCompact = compact;
        this.root.classList.toggle('is-compact', compact);
        this.lastSignature = '';
        if (this.lastSnapshot) {
            this.render(this.lastSnapshot);
        }
    }

    public update(game: StrongholdCommandGameAdapter): StrongholdCommandSnapshot {
        const snap = collectStrongholdCommandSnapshot(game);
        this.lastSnapshot = snap;
        const sig = buildSignature(snap, this.isCompact);
        if (sig !== this.lastSignature) {
            this.lastSignature = sig;
            this.render(snap);
        }
        return snap;
    }

    public destroy(): void {
        if (this.root.parentNode) {
            this.root.parentNode.removeChild(this.root);
        }
    }

    private render(snap: StrongholdCommandSnapshot): void {
        const s = snap.summary;
        this.root.classList.toggle('is-compact', this.isCompact);
        this.root.classList.toggle('is-siege', s.siegeAlertActive || s.tier === 'Revolting');

        const nodes: HTMLElement[] = [this.buildHeader(snap)];

        if (!this.isCompact) {
            nodes.push(this.buildEconomyControls(snap));
            nodes.push(this.buildSiegeReadiness(snap));
        }

        this.root.replaceChildren(...nodes);
        refreshIcons(this.root);
    }

    private buildHeader(snap: StrongholdCommandSnapshot): HTMLElement {
        const s = snap.summary;
        const tierClass =
            s.tier === 'Thriving'
                ? 'is-thriving'
                : s.tier === 'Stable'
                    ? 'is-stable'
                    : s.tier === 'Restless'
                        ? 'is-restless'
                        : 'is-revolting';

        const ecoPct = Math.round((s.economySpeedMultiplier - 1) * 100);
        const ecoLabel = `${ecoPct >= 0 ? '+' : ''}${ecoPct}% ECO`;

        return h(
            'div',
            { className: 'shc-header' },
            h(
                'div',
                { className: 'shc-title-group' },
                h(
                    'span',
                    {
                        className: `shc-pop-badge ${tierClass}`,
                        attrs: { 'data-shc-tier': s.tier },
                    },
                    lucideIcon('castle', 'width: 11px; height: 11px;'),
                    `${s.tier.toUpperCase()} ${s.popularity}%`,
                ),
                h(
                    'span',
                    { className: `shc-eco-pill ${ecoPct > 0 ? 'is-pos' : ecoPct < 0 ? 'is-neg' : ''}` },
                    s.feastRemaining > 0 ? `FEAST ${Math.ceil(s.feastRemaining)}s` : ecoLabel,
                ),
            ),
            h(
                'div',
                { className: 'shc-header-actions' },
                h(
                    'button',
                    {
                        type: 'button',
                        className: 'shc-icon-btn',
                        title: 'Open Castle Life & Granary Ledger',
                        attrs: { 'data-shc-action': 'open-castle-modal' },
                        onClick: () => this.callbacks.onOpenCastleModal?.(),
                    },
                    lucideIcon('scroll-text', 'width: 11px; height: 11px;'),
                    'LEDGER',
                ),
                h(
                    'button',
                    {
                        type: 'button',
                        className: 'shc-collapse-btn',
                        title: this.isCompact ? 'Expand Stronghold Command Strip' : 'Collapse Stronghold Command Strip',
                        attrs: { 'data-shc-action': 'toggle-collapse' },
                        onClick: () => this.setCompact(!this.isCompact),
                    },
                    lucideIcon(this.isCompact ? 'chevron-up' : 'chevron-down', 'width: 12px; height: 12px;'),
                ),
            ),
        );
    }

    private buildEconomyControls(snap: StrongholdCommandSnapshot): HTMLElement {
        const s = snap.summary;
        const rationLabel = RATION_LABELS[s.rationLevel] ?? 'Normal';
        const taxLabel = formatTaxLabel(s.taxRate);

        let feastLabel = `FEAST ${snap.feastCostGold}g`;
        let feastClass = 'shc-action-btn is-feast';
        if (s.feastRemaining > 0) {
            feastLabel = `FEAST ${Math.ceil(s.feastRemaining)}s`;
            feastClass += ' is-active';
        } else if (s.feastCooldown > 0) {
            feastLabel = `CD ${Math.ceil(s.feastCooldown)}s`;
        }

        return h(
            'div',
            { className: 'shc-section shc-econ-section' },
            h(
                'div',
                { className: 'shc-steppers-row' },
                h(
                    'div',
                    { className: 'shc-stepper' },
                    h('span', { className: 'shc-stepper-lbl' }, 'Rations'),
                    h(
                        'button',
                        {
                            type: 'button',
                            className: 'shc-step-btn',
                            disabled: !snap.canStepRationsDown,
                            attrs: { 'data-shc-action': 'rations-down' },
                            onClick: () => this.callbacks.onSetRationLevel?.(Math.max(0, s.rationLevel - 1)),
                        },
                        '−',
                    ),
                    h('span', { className: 'shc-step-val', attrs: { 'data-shc-rations': rationLabel } }, rationLabel),
                    h(
                        'button',
                        {
                            type: 'button',
                            className: 'shc-step-btn',
                            disabled: !snap.canStepRationsUp,
                            attrs: { 'data-shc-action': 'rations-up' },
                            onClick: () => this.callbacks.onSetRationLevel?.(Math.min(4, s.rationLevel + 1)),
                        },
                        '+',
                    ),
                ),
                h(
                    'div',
                    { className: 'shc-stepper' },
                    h('span', { className: 'shc-stepper-lbl' }, 'Tax'),
                    h(
                        'button',
                        {
                            type: 'button',
                            className: 'shc-step-btn',
                            disabled: !snap.canStepTaxesDown,
                            attrs: { 'data-shc-action': 'tax-down' },
                            onClick: () => this.callbacks.onSetTaxRate?.(nextTaxStep(s.taxRate, -1)),
                        },
                        '−',
                    ),
                    h('span', { className: 'shc-step-val', attrs: { 'data-shc-tax': taxLabel } }, taxLabel),
                    h(
                        'button',
                        {
                            type: 'button',
                            className: 'shc-step-btn',
                            disabled: !snap.canStepTaxesUp,
                            attrs: { 'data-shc-action': 'tax-up' },
                            onClick: () => this.callbacks.onSetTaxRate?.(nextTaxStep(s.taxRate, 1)),
                        },
                        '+',
                    ),
                ),
            ),
            h(
                'div',
                { className: 'shc-granary-row' },
                h(
                    'div',
                    { className: 'shc-stock-chips' },
                    h('span', { className: 'shc-chip', title: 'Granary Food Reserves (Bread / Apples / Meat)' }, `Food:${s.stock.totalFood}`),
                    h('span', { className: 'shc-chip', title: 'Food Variety Bonus Tiers (0-4)' }, `Var:${s.stock.foodVarietyCount}/4`),
                    h('span', { className: 'shc-chip', title: 'Ale Stockpile' }, `Ale:${s.stock.ale}`),
                    h('span', { className: 'shc-chip is-pitch', title: 'Pitch Reserves for Boiling Oil & Traps' }, `Pitch:${s.stock.pitch}`),
                ),
                h(
                    'button',
                    {
                        type: 'button',
                        className: feastClass,
                        disabled: !snap.canHostFeast,
                        title: `Declare Royal Feast (${snap.feastCostGold}g): +20 Popularity & +15% Morale for 20s`,
                        attrs: { 'data-shc-action': 'host-feast' },
                        onClick: () => this.callbacks.onHostRoyalFeast?.(),
                    },
                    lucideIcon('flame', 'width: 11px; height: 11px;'),
                    feastLabel,
                ),
            ),
        );
    }

    private buildSiegeReadiness(snap: StrongholdCommandSnapshot): HTMLElement {
        const s = snap.summary;
        const lockdownNext = !s.isLockdownActive;

        return h(
            'div',
            { className: 'shc-section shc-siege-section' },
            h(
                'div',
                { className: 'shc-siege-row' },
                h(
                    'div',
                    { className: 'shc-stock-chips' },
                    h('span', { className: 'shc-chip', title: 'Stone Walls' }, `W:${s.wallCount}`),
                    h('span', { className: 'shc-chip', title: 'Gates & Drawbridges' }, `G:${s.gateCount + s.drawbridgeCount}`),
                    h('span', { className: 'shc-chip', title: 'Parapet-Mounted Archers (+50% Range)' }, `P:${s.mountedArchers}`),
                    h('span', { className: 'shc-chip', title: 'Ready Boiling Oil Pots' }, `Oil:${s.readyOilPots}/${s.oilPotCount}`),
                    s.damagedWalls > 0 && s.firstDamagedFortPos
                        ? h(
                            'button',
                            {
                                type: 'button',
                                className: 'shc-breach-btn',
                                title: 'Pan camera to damaged fortification',
                                attrs: { 'data-shc-action': 'focus-breach' },
                                onClick: () => {
                                    if (s.firstDamagedFortPos) {
                                        this.callbacks.onFocusPosition?.(s.firstDamagedFortPos.x, s.firstDamagedFortPos.y);
                                    }
                                },
                            },
                            `BREACH x${s.damagedWalls}`,
                        )
                        : null,
                ),
                h(
                    'div',
                    { className: 'shc-siege-actions' },
                    h(
                        'button',
                        {
                            type: 'button',
                            className: `shc-action-btn ${s.isLockdownActive ? 'is-open-gates' : 'is-lockdown'}`,
                            disabled: !snap.canToggleLockdown,
                            title: s.isLockdownActive ? 'Open all gates & lower drawbridges' : 'Bar all gates (+50% armor) & raise drawbridges',
                            attrs: { 'data-shc-action': 'toggle-lockdown' },
                            onClick: () => this.callbacks.onToggleLockdown?.(lockdownNext),
                        },
                        lucideIcon(s.isLockdownActive ? 'lock-open' : 'shield-alert', 'width: 11px; height: 11px;'),
                        s.isLockdownActive ? 'OPEN' : 'LOCKDOWN',
                    ),
                    h(
                        'button',
                        {
                            type: 'button',
                            className: `shc-action-btn is-pitch-fire ${s.activeInfernos > 0 ? 'is-active' : ''}`,
                            disabled: !snap.canIgnitePitch,
                            title: `Ignite all ${s.pitchTrapCount} armed Pitch Traps`,
                            attrs: { 'data-shc-action': 'ignite-pitch' },
                            onClick: () => this.callbacks.onIgnitePitch?.(),
                        },
                        lucideIcon('flame', 'width: 11px; height: 11px;'),
                        s.activeInfernos > 0 ? `FIRE (${s.activeInfernos})` : `PITCH (${s.pitchTrapCount})`,
                    ),
                ),
            ),
        );
    }
}
