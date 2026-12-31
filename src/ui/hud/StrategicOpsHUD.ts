import type { PowerGridSummary } from '../../power/PowerManager';
import type { RadarNetworkSummary } from '../../radar/RadarManager';
import type { SuperweaponDef } from '../../superweapons/SuperweaponManager';
import { h, lucideIcon } from '../dom';
import { refreshIcons } from '../IconHelper';

export interface StrategicSuperweaponEntry {
    entityId: number;
    unitType: number;
    name: string;
    strikeName: string;
    colorHex: string;
    chargeRemaining: number;
    maxChargeTime: number;
    chargePct: number;
    isReady: boolean;
    isUnderConstruction: boolean;
    isFrozenByPower: boolean;
    isAcceleratedByOverdrive: boolean;
    x: number;
    y: number;
}

export interface StrategicOpsGameAdapter {
    localPlayerIndex?: number;
    resources: number;
    aiResources?: number;
    powerManager?: {
        OVERDRIVE_COST_GOLD?: number;
        getPowerSummary(faction: number): PowerGridSummary;
    };
    superweaponManager?: {
        activeTargetingFaction?: number;
        getSuperweaponSummary(faction: number): {
            entityId: number;
            unitType: number;
            def: SuperweaponDef | null;
            chargeRemaining: number;
            maxChargeTime: number;
            chargePct: number;
            isReady: boolean;
            isUnderConstruction: boolean;
            isFrozenByPower: boolean;
            isAcceleratedByOverdrive: boolean;
            x: number;
            y: number;
        } | null;
    };
    radarManager?: {
        getRadarSummary(faction: number): RadarNetworkSummary;
    };
}

export interface StrategicOpsSnapshot {
    localPlayer: number;
    gold: number;
    overdriveCostGold: number;
    power: PowerGridSummary;
    canActivateOverdrive: boolean;
    ownSuperweapon: StrategicSuperweaponEntry | null;
    enemySuperweapon: StrategicSuperweaponEntry | null;
    isTargetingOwnSuperweapon: boolean;
    radar: RadarNetworkSummary;
    canTriggerSatelliteSweep: boolean;
}

export interface StrategicOpsHUDCallbacks {
    onActivateOverdrive?: () => void;
    onToggleSuperweaponTargeting?: () => void;
    onTriggerSatelliteSweep?: () => void;
    onFocusPosition?: (x: number, y: number) => void;
}

export interface StrategicOpsHUDOptions {
    mountTo?: HTMLElement | null;
}

function toHexColor(num: number | undefined, fallback: string): string {
    if (typeof num !== 'number' || Number.isNaN(num)) return fallback;
    return `#${(num & 0xffffff).toString(16).padStart(6, '0')}`;
}

export function formatCountdown(seconds: number): string {
    const safe = Math.max(0, Math.ceil(seconds));
    const mins = Math.floor(safe / 60);
    const secs = safe % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function mapSuperweaponEntry(
    raw: ReturnType<NonNullable<StrategicOpsGameAdapter['superweaponManager']>['getSuperweaponSummary']>,
): StrategicSuperweaponEntry | null {
    if (!raw) return null;
    return {
        entityId: raw.entityId,
        unitType: raw.unitType,
        name: raw.def?.name ?? 'Superweapon Silo',
        strikeName: raw.def?.strikeName ?? 'Orbital Strike',
        colorHex: toHexColor(raw.def?.color, '#38bdf8'),
        chargeRemaining: raw.chargeRemaining,
        maxChargeTime: raw.maxChargeTime,
        chargePct: raw.chargePct,
        isReady: raw.isReady,
        isUnderConstruction: raw.isUnderConstruction,
        isFrozenByPower: raw.isFrozenByPower,
        isAcceleratedByOverdrive: raw.isAcceleratedByOverdrive,
        x: raw.x,
        y: raw.y,
    };
}

export function collectStrategicOpsSnapshot(game: StrategicOpsGameAdapter): StrategicOpsSnapshot {
    const localPlayer = game.localPlayerIndex ?? 0;
    const enemyPlayer = localPlayer === 0 ? 1 : 0;
    const gold = localPlayer === 0 ? (game.resources ?? 0) : (game.aiResources ?? game.resources ?? 0);
    const overdriveCostGold = game.powerManager?.OVERDRIVE_COST_GOLD ?? 75;

    const power: PowerGridSummary = game.powerManager?.getPowerSummary(localPlayer) ?? {
        production: 0,
        consumption: 0,
        net: 0,
        status: 'Normal',
        deficitRatio: 0,
        batteryCharge: 0,
        maxBatteryCapacity: 0,
        batteryDischargeRate: 0,
        overdriveRemaining: 0,
        overdriveCooldown: 0,
        disabledGenerators: 0,
    };

    const canActivateOverdrive =
        power.overdriveRemaining <= 0 &&
        power.overdriveCooldown <= 0 &&
        gold >= overdriveCostGold;

    const ownSuperweapon = mapSuperweaponEntry(
        game.superweaponManager?.getSuperweaponSummary(localPlayer) ?? null,
    );
    const enemySuperweapon = mapSuperweaponEntry(
        game.superweaponManager?.getSuperweaponSummary(enemyPlayer) ?? null,
    );
    const isTargetingOwnSuperweapon =
        (game.superweaponManager?.activeTargetingFaction ?? -1) === localPlayer;

    const radar: RadarNetworkSummary = game.radarManager?.getRadarSummary(localPlayer) ?? {
        radarCount: 0,
        jammerCount: 0,
        isOffline: false,
        isFlickering: false,
        activeBlips: 0,
        cloakedContacts: 0,
        readyRadarId: -1,
        bestSatelliteCooldown: 0,
        activeScanRemaining: 0,
    };

    const canTriggerSatelliteSweep =
        radar.radarCount > 0 &&
        !radar.isOffline &&
        radar.readyRadarId !== -1 &&
        radar.bestSatelliteCooldown <= 0;

    return {
        localPlayer,
        gold,
        overdriveCostGold,
        power,
        canActivateOverdrive,
        ownSuperweapon,
        enemySuperweapon,
        isTargetingOwnSuperweapon,
        radar,
        canTriggerSatelliteSweep,
    };
}

function buildSignature(snap: StrategicOpsSnapshot, compact: boolean): string {
    const p = snap.power;
    const own = snap.ownSuperweapon;
    const foe = snap.enemySuperweapon;
    const r = snap.radar;
    return [
        compact ? '1' : '0',
        p.status,
        Math.round(p.production),
        Math.round(p.consumption),
        Math.round(p.batteryCharge),
        Math.round(p.maxBatteryCapacity),
        p.batteryDischargeRate > 0 ? '1' : '0',
        Math.ceil(p.overdriveRemaining),
        Math.ceil(p.overdriveCooldown),
        p.disabledGenerators,
        snap.canActivateOverdrive ? '1' : '0',
        own ? `${own.entityId}:${Math.ceil(own.chargeRemaining)}:${Math.round(own.chargePct)}:${own.isReady ? 1 : 0}:${own.isUnderConstruction ? 1 : 0}:${own.isFrozenByPower ? 1 : 0}:${own.isAcceleratedByOverdrive ? 1 : 0}` : '-',
        foe ? `${foe.entityId}:${Math.ceil(foe.chargeRemaining)}:${Math.round(foe.chargePct)}:${foe.isReady ? 1 : 0}:${foe.isUnderConstruction ? 1 : 0}` : '-',
        snap.isTargetingOwnSuperweapon ? '1' : '0',
        r.radarCount,
        r.jammerCount,
        r.isOffline ? '1' : '0',
        r.isFlickering ? '1' : '0',
        r.activeBlips,
        r.cloakedContacts,
        Math.ceil(r.bestSatelliteCooldown),
        Math.ceil(r.activeScanRemaining),
        snap.canTriggerSatelliteSweep ? '1' : '0',
    ].join('|');
}

export class StrategicOpsHUD {
    public readonly root: HTMLElement;
    private readonly callbacks: StrategicOpsHUDCallbacks;
    private isCompact = false;
    private visible = false;
    private lastSignature = '';
    private lastSnapshot: StrategicOpsSnapshot | null = null;

    constructor(callbacks: StrategicOpsHUDCallbacks = {}, options: StrategicOpsHUDOptions = {}) {
        this.callbacks = callbacks;
        this.root = h('aside', {
            id: 'strategic-ops-hud',
            className: 'sops-root hidden',
            role: 'region',
            attrs: { 'aria-label': 'Strategic Operations Command' },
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

    public update(game: StrategicOpsGameAdapter): StrategicOpsSnapshot {
        const snap = collectStrategicOpsSnapshot(game);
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

    private render(snap: StrategicOpsSnapshot): void {
        this.root.classList.toggle('is-compact', this.isCompact);
        this.root.classList.toggle('is-alert', snap.power.status === 'Blackout' || Boolean(snap.enemySuperweapon?.isReady));

        const nodes: HTMLElement[] = [this.buildPowerHeader(snap)];

        if (!this.isCompact) {
            nodes.push(this.buildPowerMetrics(snap));

            if (snap.ownSuperweapon || snap.enemySuperweapon) {
                nodes.push(this.buildSuperweaponsSection(snap));
            }

            nodes.push(this.buildRadarSection(snap));
        }

        this.root.replaceChildren(...nodes);
        refreshIcons(this.root);
    }

    private buildPowerHeader(snap: StrategicOpsSnapshot): HTMLElement {
        const p = snap.power;
        const isOverdrive = p.overdriveRemaining > 0;
        const statusLabel = isOverdrive
            ? 'OVERDRIVE'
            : p.status === 'Blackout'
                ? 'BLACKOUT'
                : p.status === 'Brownout'
                    ? 'BROWNOUT'
                    : 'GRID ONLINE';
        const statusClass = isOverdrive
            ? 'is-overdrive'
            : p.status === 'Blackout'
                ? 'is-blackout'
                : p.status === 'Brownout'
                    ? 'is-brownout'
                    : 'is-normal';

        const netSign = p.net >= 0 ? '+' : '';
        const mwSummary = `${Math.round(p.production)}/${Math.round(p.consumption)} MW`;

        const compactBadges: HTMLElement[] = [];
        if (this.isCompact) {
            if (snap.ownSuperweapon) {
                compactBadges.push(
                    h(
                        'span',
                        { className: `sops-mini-tag ${snap.ownSuperweapon.isReady ? 'is-ready' : ''}` },
                        snap.ownSuperweapon.isReady ? 'SILO READY' : formatCountdown(snap.ownSuperweapon.chargeRemaining),
                    ),
                );
            }
            if (snap.radar.cloakedContacts > 0) {
                compactBadges.push(h('span', { className: 'sops-mini-tag is-danger' }, `SPY x${snap.radar.cloakedContacts}`));
            }
        }

        return h(
            'div',
            { className: 'sops-header' },
            h(
                'div',
                { className: 'sops-title-group' },
                h(
                    'span',
                    { className: `sops-status-badge ${statusClass}`, attrs: { 'data-sops-power-status': statusLabel } },
                    lucideIcon('zap', 'width: 11px; height: 11px;'),
                    statusLabel,
                ),
                h(
                    'span',
                    { className: `sops-mw-readout ${p.net < 0 ? 'is-deficit' : ''}` },
                    `${mwSummary} (${netSign}${Math.round(p.net)})`,
                ),
            ),
            h(
                'div',
                { className: 'sops-header-actions' },
                ...compactBadges,
                h(
                    'button',
                    {
                        type: 'button',
                        className: 'sops-collapse-btn',
                        title: this.isCompact ? 'Expand Strategic Ops HUD' : 'Collapse Strategic Ops HUD',
                        attrs: { 'data-sops-action': 'toggle-collapse' },
                        onClick: () => this.setCompact(!this.isCompact),
                    },
                    lucideIcon(this.isCompact ? 'chevron-down' : 'chevron-up', 'width: 12px; height: 12px;'),
                ),
            ),
        );
    }

    private buildPowerMetrics(snap: StrategicOpsSnapshot): HTMLElement {
        const p = snap.power;
        const maxRef = Math.max(1, p.production, p.consumption);
        const loadPct = Math.min(100, Math.round((p.consumption / maxRef) * 100));
        const fillClass = p.overdriveRemaining > 0
            ? 'is-overdrive'
            : p.status === 'Blackout'
                ? 'is-blackout'
                : p.status === 'Brownout'
                    ? 'is-brownout'
                    : 'is-normal';

        let overdriveLabel = `OVERDRIVE ${snap.overdriveCostGold}g`;
        let overdriveClass = 'sops-action-btn is-overdrive';
        if (p.overdriveRemaining > 0) {
            overdriveLabel = `SURGE ${Math.ceil(p.overdriveRemaining)}s`;
            overdriveClass += ' is-active';
        } else if (p.overdriveCooldown > 0) {
            overdriveLabel = `CD ${Math.ceil(p.overdriveCooldown)}s`;
        }

        const rows: HTMLElement[] = [
            h(
                'div',
                { className: 'sops-power-bar-row' },
                h(
                    'div',
                    { className: 'sops-bar-track', title: `Power Load: ${Math.round(p.consumption)} / ${Math.round(p.production)} MW` },
                    h('div', { className: `sops-bar-fill ${fillClass}`, style: `width: ${loadPct}%;` }),
                ),
                h(
                    'button',
                    {
                        type: 'button',
                        className: overdriveClass,
                        disabled: !snap.canActivateOverdrive,
                        title: `Emergency Power Overdrive (${snap.overdriveCostGold}g): +45 MW, +15% prod speed, +25% superweapon charge for 15s`,
                        attrs: { 'data-sops-action': 'power-overdrive' },
                        onClick: () => this.callbacks.onActivateOverdrive?.(),
                    },
                    lucideIcon('flame', 'width: 11px; height: 11px;'),
                    overdriveLabel,
                ),
            ),
        ];

        if (p.maxBatteryCapacity > 0) {
            const batPct = Math.max(0, Math.min(100, Math.round((p.batteryCharge / p.maxBatteryCapacity) * 100)));
            const isDraining = p.batteryDischargeRate > 0;
            rows.push(
                h(
                    'div',
                    { className: `sops-battery-row ${isDraining ? 'is-draining' : ''}` },
                    h(
                        'span',
                        { className: 'sops-battery-label' },
                        lucideIcon('battery-charging', 'width: 11px; height: 11px;'),
                        isDraining ? `CAPACITOR DRAIN (${batPct}%)` : `BATTERY BANK ${batPct}%`,
                    ),
                    h(
                        'div',
                        { className: 'sops-battery-track' },
                        h('div', { className: 'sops-battery-fill', style: `width: ${batPct}%;` }),
                    ),
                ),
            );
        }

        if (p.disabledGenerators > 0) {
            rows.push(
                h(
                    'div',
                    { className: 'sops-warning-strip' },
                    lucideIcon('alert-triangle', 'width: 11px; height: 11px;'),
                    `${p.disabledGenerators} Generator${p.disabledGenerators > 1 ? 's' : ''} Offline (EMP / Sabotage)`,
                ),
            );
        }

        return h('div', { className: 'sops-section sops-power-section' }, ...rows);
    }

    private buildSuperweaponsSection(snap: StrategicOpsSnapshot): HTMLElement {
        const cards: HTMLElement[] = [];

        if (snap.ownSuperweapon) {
            const sw = snap.ownSuperweapon;
            const statusText = snap.isTargetingOwnSuperweapon
                ? 'ARMED'
                : sw.isUnderConstruction
                    ? 'BUILDING'
                    : sw.isReady
                        ? 'READY'
                        : sw.isFrozenByPower
                            ? 'FROZEN'
                            : sw.isAcceleratedByOverdrive
                                ? '+25% SURGE'
                                : formatCountdown(sw.chargeRemaining);

            const statusCls = snap.isTargetingOwnSuperweapon
                ? 'is-armed'
                : sw.isReady
                    ? 'is-ready'
                    : sw.isFrozenByPower
                        ? 'is-frozen'
                        : sw.isAcceleratedByOverdrive
                            ? 'is-overdrive'
                            : '';

            cards.push(
                h(
                    'div',
                    { className: `sops-sw-card is-own ${sw.isReady ? 'is-ready' : ''} ${snap.isTargetingOwnSuperweapon ? 'is-targeting' : ''}` },
                    h(
                        'div',
                        { className: 'sops-sw-head' },
                        h(
                            'button',
                            {
                                type: 'button',
                                className: 'sops-sw-focus-btn',
                                title: `Focus ${sw.name}`,
                                attrs: { 'data-sops-action': 'focus-own-silo' },
                                onClick: () => this.callbacks.onFocusPosition?.(sw.x, sw.y),
                            },
                            lucideIcon('crosshair', 'width: 11px; height: 11px;'),
                            h('span', { className: 'sops-sw-name' }, sw.name),
                        ),
                        h('span', { className: `sops-sw-timer ${statusCls}` }, statusText),
                    ),
                    h(
                        'div',
                        { className: 'sops-sw-bar-row' },
                        h(
                            'div',
                            { className: 'sops-bar-track' },
                            h('div', {
                                className: `sops-bar-fill ${sw.isFrozenByPower ? 'is-blackout' : sw.isReady ? 'is-ready' : 'is-overdrive'}`,
                                style: `width: ${Math.round(sw.chargePct)}%; background-color: ${sw.isFrozenByPower ? '' : sw.colorHex};`,
                            }),
                        ),
                        h(
                            'button',
                            {
                                type: 'button',
                                className: `sops-action-btn ${snap.isTargetingOwnSuperweapon ? 'is-cancel' : 'is-strike'}`,
                                disabled: !sw.isReady || sw.isUnderConstruction,
                                title: snap.isTargetingOwnSuperweapon ? 'Cancel strike targeting' : `Arm ${sw.strikeName}`,
                                attrs: { 'data-sops-action': 'arm-superweapon' },
                                onClick: () => this.callbacks.onToggleSuperweaponTargeting?.(),
                            },
                            lucideIcon(snap.isTargetingOwnSuperweapon ? 'x' : 'radiation', 'width: 11px; height: 11px;'),
                            snap.isTargetingOwnSuperweapon ? 'CANCEL' : 'ARM STRIKE',
                        ),
                    ),
                ),
            );
        }

        if (snap.enemySuperweapon) {
            const foe = snap.enemySuperweapon;
            const foeText = foe.isUnderConstruction
                ? 'BUILDING'
                : foe.isReady
                    ? 'ARMED!'
                    : formatCountdown(foe.chargeRemaining);

            cards.push(
                h(
                    'div',
                    { className: `sops-sw-card is-enemy ${foe.isReady ? 'is-ready' : ''}` },
                    h(
                        'div',
                        { className: 'sops-sw-head' },
                        h(
                            'button',
                            {
                                type: 'button',
                                className: 'sops-sw-focus-btn',
                                title: `Locate enemy ${foe.name}`,
                                attrs: { 'data-sops-action': 'focus-enemy-silo' },
                                onClick: () => this.callbacks.onFocusPosition?.(foe.x, foe.y),
                            },
                            lucideIcon('skull', 'width: 11px; height: 11px;'),
                            h('span', { className: 'sops-sw-name' }, `RIVAL: ${foe.name}`),
                        ),
                        h('span', { className: `sops-sw-timer is-enemy ${foe.isReady ? 'is-armed' : ''}` }, foeText),
                    ),
                    h(
                        'div',
                        { className: 'sops-bar-track' },
                        h('div', {
                            className: 'sops-bar-fill is-blackout',
                            style: `width: ${Math.round(foe.chargePct)}%;`,
                        }),
                    ),
                ),
            );
        }

        return h('div', { className: 'sops-section sops-sw-section' }, ...cards);
    }

    private buildRadarSection(snap: StrategicOpsSnapshot): HTMLElement {
        const r = snap.radar;
        const netLabel = r.radarCount === 0
            ? 'NO RADAR'
            : r.isOffline
                ? 'OFFLINE'
                : r.isFlickering
                    ? 'FLICKER'
                    : 'RADAR ACTIVE';
        const netClass = r.radarCount === 0
            ? 'is-muted'
            : r.isOffline
                ? 'is-blackout'
                : r.isFlickering
                    ? 'is-brownout'
                    : 'is-normal';

        let sweepLabel = 'SAT SWEEP';
        if (r.activeScanRemaining > 0) {
            sweepLabel = `SCAN ${Math.ceil(r.activeScanRemaining)}s`;
        } else if (r.isOffline) {
            sweepLabel = 'OFFLINE';
        } else if (r.radarCount === 0) {
            sweepLabel = 'NO ARRAY';
        } else if (r.bestSatelliteCooldown > 0) {
            sweepLabel = `CD ${Math.ceil(r.bestSatelliteCooldown)}s`;
        }

        return h(
            'div',
            { className: 'sops-section sops-radar-section' },
            h(
                'div',
                { className: 'sops-radar-row' },
                h(
                    'div',
                    { className: 'sops-radar-meta' },
                    h(
                        'span',
                        { className: `sops-status-badge ${netClass}`, attrs: { 'data-sops-radar-status': netLabel } },
                        lucideIcon('radar', 'width: 11px; height: 11px;'),
                        netLabel,
                    ),
                    h('span', { className: 'sops-ew-chip', title: 'Operational Radar Towers' }, `R:${r.radarCount}`),
                    h('span', { className: 'sops-ew-chip', title: 'Active Jammer Units' }, `J:${r.jammerCount}`),
                    h('span', { className: 'sops-ew-chip', title: 'Tracked Hostile Blips' }, `B:${r.activeBlips}`),
                    r.cloakedContacts > 0
                        ? h(
                            'span',
                            { className: 'sops-ew-chip is-danger', attrs: { 'data-sops-infiltrator-alert': 'true' } },
                            `INFILTRATOR x${r.cloakedContacts}`,
                        )
                        : null,
                ),
                h(
                    'button',
                    {
                        type: 'button',
                        className: `sops-action-btn is-radar ${r.activeScanRemaining > 0 ? 'is-active' : ''}`,
                        disabled: !snap.canTriggerSatelliteSweep,
                        title: 'Trigger Omni-Satellite Sweep (reveals 500px radius & cloaked infiltrators for 12s)',
                        attrs: { 'data-sops-action': 'satellite-sweep' },
                        onClick: () => this.callbacks.onTriggerSatelliteSweep?.(),
                    },
                    lucideIcon('satellite', 'width: 11px; height: 11px;'),
                    sweepLabel,
                ),
            ),
        );
    }
}
