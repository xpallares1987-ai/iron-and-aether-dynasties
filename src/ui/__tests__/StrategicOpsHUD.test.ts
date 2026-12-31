import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
    StrategicOpsHUD,
    collectStrategicOpsSnapshot,
    formatCountdown,
    type StrategicOpsGameAdapter,
} from '../hud/StrategicOpsHUD';
import type { PowerGridSummary } from '../../power/PowerManager';
import type { RadarNetworkSummary } from '../../radar/RadarManager';
import { SUPERWEAPON_DATABASE } from '../../superweapons/SuperweaponManager';

class FakeElement {
    public tagName: string;
    public id: string = '';
    public className: string = '';
    public title: string = '';
    public textContent: string = '';
    public disabled: boolean = false;
    public children: FakeElement[] = [];
    public attributes: Record<string, string> = {};
    public listeners: Record<string, Array<(ev?: any) => void>> = {};
    public style: Record<string, string> = { cssText: '' };
    public parentNode: FakeElement | null = null;

    constructor(tag: string) {
        this.tagName = tag.toUpperCase();
    }

    public classList = {
        add: (...cls: string[]) => {
            const set = new Set(this.className.split(/\s+/).filter(Boolean));
            for (const c of cls) set.add(c);
            this.className = Array.from(set).join(' ');
        },
        remove: (...cls: string[]) => {
            const set = new Set(this.className.split(/\s+/).filter(Boolean));
            for (const c of cls) set.delete(c);
            this.className = Array.from(set).join(' ');
        },
        toggle: (cls: string, force?: boolean) => {
            const has = this.classList.contains(cls);
            const next = force !== undefined ? force : !has;
            if (next) this.classList.add(cls);
            else this.classList.remove(cls);
            return next;
        },
        contains: (cls: string) => this.className.split(/\s+/).includes(cls),
    };

    public appendChild(child: FakeElement | { nodeValue?: string }): any {
        if (child instanceof FakeElement) {
            child.parentNode = this;
            this.children.push(child);
        } else if (child && typeof child.nodeValue === 'string') {
            this.textContent += child.nodeValue;
        }
        return child;
    }

    public removeChild(child: FakeElement): FakeElement {
        this.children = this.children.filter((c) => c !== child);
        child.parentNode = null;
        return child;
    }

    public replaceChildren(...nodes: any[]): void {
        this.children = [];
        this.textContent = '';
        for (const n of nodes) this.appendChild(n);
    }

    public setAttribute(k: string, v: string): void {
        this.attributes[k] = v;
    }

    public getAttribute(k: string): string | null {
        return this.attributes[k] ?? null;
    }

    public addEventListener(evt: string, fn: (ev?: any) => void): void {
        if (!this.listeners[evt]) this.listeners[evt] = [];
        this.listeners[evt].push(fn);
    }

    public querySelectorAll(_selector: string): FakeElement[] {
        return [];
    }

    public click(): void {
        if (this.disabled) return;
        for (const fn of this.listeners['click'] || []) {
            fn({ stopPropagation: () => {}, preventDefault: () => {} });
        }
    }
}

function collectText(el: FakeElement): string {
    return [el.textContent, ...el.children.map((c) => collectText(c))].filter(Boolean).join(' ');
}

function findByAttr(el: FakeElement, key: string, val: string): FakeElement | null {
    if (el.getAttribute(key) === val) return el;
    for (const child of el.children) {
        const hit = findByAttr(child, key, val);
        if (hit) return hit;
    }
    return null;
}

function makeAdapter(overrides?: {
    gold?: number;
    power?: Partial<PowerGridSummary>;
    ownSw?: ReturnType<NonNullable<StrategicOpsGameAdapter['superweaponManager']>['getSuperweaponSummary']>;
    enemySw?: ReturnType<NonNullable<StrategicOpsGameAdapter['superweaponManager']>['getSuperweaponSummary']>;
    activeTargetingFaction?: number;
    radar?: Partial<RadarNetworkSummary>;
}): StrategicOpsGameAdapter {
    const power: PowerGridSummary = {
        production: 120,
        consumption: 80,
        net: 40,
        status: 'Normal',
        deficitRatio: 0,
        batteryCharge: 75,
        maxBatteryCapacity: 100,
        batteryDischargeRate: 0,
        overdriveRemaining: 0,
        overdriveCooldown: 0,
        disabledGenerators: 0,
        ...overrides?.power,
    };

    const radar: RadarNetworkSummary = {
        radarCount: 2,
        jammerCount: 1,
        isOffline: false,
        isFlickering: false,
        activeBlips: 4,
        cloakedContacts: 0,
        readyRadarId: 10,
        bestSatelliteCooldown: 0,
        activeScanRemaining: 0,
        ...overrides?.radar,
    };

    return {
        localPlayerIndex: 0,
        resources: overrides?.gold ?? 250,
        powerManager: {
            OVERDRIVE_COST_GOLD: 75,
            getPowerSummary: () => power,
        },
        superweaponManager: {
            activeTargetingFaction: overrides?.activeTargetingFaction ?? -1,
            getSuperweaponSummary: (faction: number) =>
                faction === 0 ? (overrides?.ownSw ?? null) : (overrides?.enemySw ?? null),
        },
        radarManager: {
            getRadarSummary: () => radar,
        },
    };
}

describe('StrategicOpsHUD', () => {
    let origDocument: any;
    let host: FakeElement;

    beforeEach(() => {
        origDocument = (globalThis as any).document;
        host = new FakeElement('div');
        (globalThis as any).document = {
            body: host,
            createElement: (tag: string) => new FakeElement(tag),
            createTextNode: (text: string) => ({ nodeValue: text }),
        };
    });

    afterEach(() => {
        (globalThis as any).document = origDocument;
    });

    it('formats countdowns cleanly into MM:SS', () => {
        expect(formatCountdown(0)).toBe('00:00');
        expect(formatCountdown(65)).toBe('01:05');
        expect(formatCountdown(299.1)).toBe('05:00');
    });

    it('collects accurate strategic snapshot across Power, Superweapon, and Radar state', () => {
        const adapter = makeAdapter({
            gold: 60,
            power: { status: 'Brownout', production: 60, consumption: 85, net: -25 },
            ownSw: {
                entityId: 42,
                unitType: 222,
                def: SUPERWEAPON_DATABASE[222],
                chargeRemaining: 0,
                maxChargeTime: 300,
                chargePct: 100,
                isReady: true,
                isUnderConstruction: false,
                isFrozenByPower: false,
                isAcceleratedByOverdrive: false,
                x: 300,
                y: 450,
            },
            radar: { cloakedContacts: 2 },
        });

        const snap = collectStrategicOpsSnapshot(adapter);
        expect(snap.canActivateOverdrive).toBe(false); // gold 60 < 75
        expect(snap.ownSuperweapon?.name).toBe('Orbital Ion Cannon Silo');
        expect(snap.ownSuperweapon?.isReady).toBe(true);
        expect(snap.canTriggerSatelliteSweep).toBe(true);
        expect(snap.radar.cloakedContacts).toBe(2);
    });

    it('renders Power Overdrive, Superweapon Arm/Cancel, Rival Threat, Cloaked Infiltrator & Satellite Sweep callbacks', () => {
        const onActivateOverdrive = vi.fn();
        const onToggleSuperweaponTargeting = vi.fn();
        const onTriggerSatelliteSweep = vi.fn();
        const onFocusPosition = vi.fn();

        const hud = new StrategicOpsHUD(
            {
                onActivateOverdrive,
                onToggleSuperweaponTargeting,
                onTriggerSatelliteSweep,
                onFocusPosition,
            },
            { mountTo: host as unknown as HTMLElement },
        );

        hud.setVisible(true);
        expect(hud.isVisible()).toBe(true);

        const adapter = makeAdapter({
            gold: 300,
            power: { disabledGenerators: 1, batteryDischargeRate: 12 },
            ownSw: {
                entityId: 100,
                unitType: 222,
                def: SUPERWEAPON_DATABASE[222],
                chargeRemaining: 0,
                maxChargeTime: 300,
                chargePct: 100,
                isReady: true,
                isUnderConstruction: false,
                isFrozenByPower: false,
                isAcceleratedByOverdrive: false,
                x: 220,
                y: 330,
            },
            enemySw: {
                entityId: 101,
                unitType: 225,
                def: SUPERWEAPON_DATABASE[225],
                chargeRemaining: 45,
                maxChargeTime: 300,
                chargePct: 85,
                isReady: false,
                isUnderConstruction: false,
                isFrozenByPower: false,
                isAcceleratedByOverdrive: false,
                x: 1640,
                y: 1120,
            },
            radar: { cloakedContacts: 1 },
        });

        hud.update(adapter);
        const root = hud.root as unknown as FakeElement;
        const text = collectText(root);

        expect(text).toContain('GRID ONLINE');
        expect(text).toContain('CAPACITOR DRAIN');
        expect(text).toContain('1 Generator Offline');
        expect(text).toContain('Orbital Ion Cannon Silo');
        expect(text).toContain('RIVAL: Void Rift Obliterator');
        expect(text).toContain('00:45');
        expect(text).toContain('INFILTRATOR x1');

        findByAttr(root, 'data-sops-action', 'power-overdrive')?.click();
        expect(onActivateOverdrive).toHaveBeenCalledTimes(1);

        findByAttr(root, 'data-sops-action', 'arm-superweapon')?.click();
        expect(onToggleSuperweaponTargeting).toHaveBeenCalledTimes(1);

        findByAttr(root, 'data-sops-action', 'satellite-sweep')?.click();
        expect(onTriggerSatelliteSweep).toHaveBeenCalledTimes(1);

        findByAttr(root, 'data-sops-action', 'focus-own-silo')?.click();
        expect(onFocusPosition).toHaveBeenCalledWith(220, 330);

        findByAttr(root, 'data-sops-action', 'focus-enemy-silo')?.click();
        expect(onFocusPosition).toHaveBeenCalledWith(1640, 1120);

        // Toggle targeting state shows CANCEL button
        hud.update(makeAdapter({
            ownSw: {
                entityId: 100,
                unitType: 222,
                def: SUPERWEAPON_DATABASE[222],
                chargeRemaining: 0,
                maxChargeTime: 300,
                chargePct: 100,
                isReady: true,
                isUnderConstruction: false,
                isFrozenByPower: false,
                isAcceleratedByOverdrive: false,
                x: 220,
                y: 330,
            },
            activeTargetingFaction: 0,
        }));
        expect(collectText(root)).toContain('CANCEL');

        // Toggle compact collapse mode
        findByAttr(root, 'data-sops-action', 'toggle-collapse')?.click();
        expect(root.classList.contains('is-compact')).toBe(true);
        expect(findByAttr(root, 'data-sops-action', 'power-overdrive')).toBeNull();

        hud.destroy();
        expect(host.children.length).toBe(0);
    });
});
