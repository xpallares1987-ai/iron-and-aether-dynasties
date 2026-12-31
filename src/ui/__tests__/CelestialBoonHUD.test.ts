import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
    CelestialBoonHUD,
    collectCelestialBoonSnapshot,
    formatCountdownClock,
    type CelestialBoonGameAdapter,
} from '../hud/CelestialBoonHUD';
import { CELESTIAL_EVENT_INFO, type CelestialSummary } from '../../celestial/CelestialManager';
import type { BoonSummary } from '../../relics/BoonManager';

class FakeClassList {
    private classes = new Set<string>();
    add(...names: string[]) { names.forEach((n) => this.classes.add(n)); }
    remove(...names: string[]) { names.forEach((n) => this.classes.delete(n)); }
    contains(name: string) { return this.classes.has(name); }
    toggle(name: string, force?: boolean) {
        if (force === undefined) {
            if (this.classes.has(name)) { this.classes.delete(name); return false; }
            this.classes.add(name); return true;
        }
        if (force) this.classes.add(name); else this.classes.delete(name);
        return force;
    }
    setFromString(val: string) {
        this.classes.clear();
        val.split(/\s+/).filter(Boolean).forEach((c) => this.classes.add(c));
    }
    toString() { return Array.from(this.classes).join(' '); }
}

class FakeElement {
    tagName: string;
    id = '';
    title = '';
    type = '';
    role = '';
    disabled = false;
    style: Record<string, string> = {};
    children: FakeElement[] = [];
    parentNode: FakeElement | null = null;
    classList = new FakeClassList();
    attrs: Record<string, string> = {};
    listeners: Record<string, Array<(e: any) => void>> = {};
    private _text = '';

    constructor(tag: string) {
        this.tagName = tag.toUpperCase();
    }

    get className() { return this.classList.toString(); }
    set className(val: string) { this.classList.setFromString(val); }

    get textContent(): string {
        if (this.children.length === 0) return this._text;
        return this._text + this.children.map((c) => c.textContent).join('');
    }
    set textContent(v: string) {
        this._text = v;
        this.children = [];
    }

    setAttribute(k: string, v: string) {
        this.attrs[k] = v;
        if (k === 'id') this.id = v;
        if (k === 'class') this.className = v;
    }
    getAttribute(k: string) { return this.attrs[k] ?? null; }

    appendChild(child: any) {
        if (child && typeof child === 'object') {
            child.parentNode = this;
            this.children.push(child);
        }
        return child;
    }
    removeChild(child: FakeElement) {
        const idx = this.children.indexOf(child);
        if (idx >= 0) {
            this.children.splice(idx, 1);
            child.parentNode = null;
        }
        return child;
    }
    replaceChildren(...nodes: any[]) {
        this.children.forEach((c) => { c.parentNode = null; });
        this.children = [];
        this._text = '';
        for (const n of nodes) {
            if (typeof n === 'string') {
                const t = new FakeElement('#text');
                t.textContent = n;
                this.appendChild(t);
            } else if (n) {
                this.appendChild(n);
            }
        }
    }
    addEventListener(type: string, fn: (e: any) => void) {
        if (!this.listeners[type]) this.listeners[type] = [];
        this.listeners[type].push(fn);
    }
    click() {
        if (this.disabled) return;
        for (const fn of this.listeners.click ?? []) fn({ target: this, preventDefault: () => {} });
    }
    querySelectorAll(_s: string) { return []; }

    findByAttr(key: string, value: string): FakeElement | null {
        if (this.attrs[key] === value) return this;
        for (const c of this.children) {
            const hit = c.findByAttr(key, value);
            if (hit) return hit;
        }
        return null;
    }
}

function makeCelestialSummary(overrides: Partial<CelestialSummary> = {}): CelestialSummary {
    return {
        dayCount: 2,
        timeOfDay: 60,
        phase: 'Day',
        isDay: true,
        season: 'Autumn',
        seasonRemaining: 125,
        isRiverFrozen: false,
        currentEvent: 'None',
        eventRemaining: 0,
        activeEventMeta: CELESTIAL_EVENT_INFO.None,
        upcomingEvent: 'BloodMoon',
        upcomingEventMeta: CELESTIAL_EVENT_INFO.BloodMoon,
        nextOmenIn: 48,
        factionPassive: {
            title: 'Sunlight Discipline',
            detail: '+2 HP/s daylight regen active',
            active: true,
        },
        favor: 260,
        maxFavor: 500,
        omenCooldown: 0,
        boonOfferingCooldown: 0,
        ...overrides,
    };
}

function makeBoonSummary(overrides: Partial<BoonSummary> = {}): BoonSummary {
    return {
        totalStacks: 3,
        uniqueCount: 2,
        synergyTier: 'Ascendant',
        favorRegenPerSec: 1.5,
        rerollsRemaining: 1,
        isDraftOpen: false,
        activeList: [
            { id: 'swift_march', name: 'Swift March', rarity: 'common', icon: 'footprints', stacks: 2, description: '+speed' },
            { id: 'blood_frenzy', name: 'Blood Frenzy', rarity: 'rare', icon: 'swords', stacks: 1, description: '+aspd' },
        ],
        ...overrides,
    };
}

describe('CelestialBoonHUD', () => {
    const origDocument = globalThis.document;
    let fakeBody: FakeElement;

    beforeEach(() => {
        fakeBody = new FakeElement('body');
        (globalThis as any).document = {
            body: fakeBody,
            createElement: (tag: string) => new FakeElement(tag),
            createTextNode: (text: string) => {
                const el = new FakeElement('#text');
                el.textContent = text;
                return el;
            },
        };
    });

    afterEach(() => {
        (globalThis as any).document = origDocument;
    });

    it('formats countdown clocks cleanly for seconds and minutes', () => {
        expect(formatCountdownClock(0)).toBe('0s');
        expect(formatCountdownClock(42.2)).toBe('43s');
        expect(formatCountdownClock(125)).toBe('2:05');
    });

    it('computes accurate miracle availability flags from Favor, cooldowns, active omens, and targeting mode', () => {
        const readyAdapter: CelestialBoonGameAdapter = {
            localPlayerIndex: 0,
            interactionMode: 'Select',
            celestialManager: { getCelestialSummary: () => makeCelestialSummary({ favor: 260 }) },
            boonManager: { getBoonSummary: () => makeBoonSummary() },
        };
        const readySnap = collectCelestialBoonSnapshot(readyAdapter);
        expect(readySnap.canCastBlessing).toBe(true);
        expect(readySnap.canArmWrath).toBe(true);
        expect(readySnap.canInvokeOmen).toBe(true);
        expect(readySnap.canInvokeBoonOffering).toBe(true);
        expect(readySnap.isWrathArmed).toBe(false);

        const constrainedAdapter: CelestialBoonGameAdapter = {
            localPlayerIndex: 0,
            interactionMode: 'InvokeCelestialWrath',
            celestialManager: {
                getCelestialSummary: () => makeCelestialSummary({
                    favor: 80,
                    currentEvent: 'BloodMoon',
                    eventRemaining: 24,
                    activeEventMeta: CELESTIAL_EVENT_INFO.BloodMoon,
                }),
            },
            boonManager: { getBoonSummary: () => makeBoonSummary({ isDraftOpen: true }) },
        };
        const constrainedSnap = collectCelestialBoonSnapshot(constrainedAdapter);
        expect(constrainedSnap.canCastBlessing).toBe(false);
        expect(constrainedSnap.isWrathArmed).toBe(true);
        expect(constrainedSnap.canArmWrath).toBe(true); // armed -> can cancel even below 250
        expect(constrainedSnap.canInvokeOmen).toBe(false);
        expect(constrainedSnap.canInvokeBoonOffering).toBe(true); // open draft can be resumed
    });

    it('renders omen timers, boon synergy, miracle callbacks, open-draft resume, and compact collapse cleanly', () => {
        const onInvokeBlessing = vi.fn();
        const onToggleWrathTargeting = vi.fn();
        const onInvokeAstralOmen = vi.fn();
        const onInvokeBoonOffering = vi.fn();
        const onOpenBoonDraft = vi.fn();

        const hud = new CelestialBoonHUD(
            {
                onInvokeBlessing,
                onToggleWrathTargeting,
                onInvokeAstralOmen,
                onInvokeBoonOffering,
                onOpenBoonDraft,
            },
            { mountTo: fakeBody as unknown as HTMLElement },
        );
        hud.setVisible(true);
        expect(hud.isVisible()).toBe(true);

        hud.update({
            localPlayerIndex: 0,
            interactionMode: 'Select',
            celestialManager: { getCelestialSummary: () => makeCelestialSummary() },
            boonManager: { getBoonSummary: () => makeBoonSummary() },
        });

        const root = hud.root as unknown as FakeElement;
        expect(root.textContent).toContain('Day 2 · Day');
        expect(root.textContent).toContain('Autumn 2:05');
        expect(root.textContent).toContain('Favor 260/500');
        expect(root.textContent).toContain('Next Omen: Blood Moon in 48s');
        expect(root.textContent).toContain('Boons: 3 · Ascendant · +1.5 Favor/s');
        expect(root.textContent).toContain('Swift March x2');

        root.findByAttr('data-cbh-action', 'invoke-blessing')?.click();
        expect(onInvokeBlessing).toHaveBeenCalledTimes(1);

        root.findByAttr('data-cbh-action', 'toggle-wrath')?.click();
        expect(onToggleWrathTargeting).toHaveBeenCalledTimes(1);

        root.findByAttr('data-cbh-action', 'invoke-omen')?.click();
        expect(onInvokeAstralOmen).toHaveBeenCalledTimes(1);

        root.findByAttr('data-cbh-action', 'invoke-boon')?.click();
        expect(onInvokeBoonOffering).toHaveBeenCalledTimes(1);
        expect(onOpenBoonDraft).not.toHaveBeenCalled();

        // Switch to live Blood Moon + armed Wrath + open Boon Draft
        hud.update({
            localPlayerIndex: 0,
            interactionMode: 'InvokeCelestialWrath',
            celestialManager: {
                getCelestialSummary: () => makeCelestialSummary({
                    currentEvent: 'BloodMoon',
                    eventRemaining: 19,
                    activeEventMeta: CELESTIAL_EVENT_INFO.BloodMoon,
                }),
            },
            boonManager: { getBoonSummary: () => makeBoonSummary({ isDraftOpen: true }) },
        });
        expect(root.classList.contains('is-omen-active')).toBe(true);
        expect(root.classList.contains('is-blood-moon')).toBe(true);
        expect(root.textContent).toContain('Cancel Wrath');
        expect(root.textContent).toContain('Open Draft');

        root.findByAttr('data-cbh-action', 'invoke-boon')?.click();
        expect(onOpenBoonDraft).toHaveBeenCalledTimes(1);

        // Collapse to compact header-only mode
        root.findByAttr('data-cbh-action', 'toggle-collapse')?.click();
        expect(root.classList.contains('is-compact')).toBe(true);
        expect(root.findByAttr('data-cbh-action', 'invoke-blessing')).toBeNull();
        expect(root.findByAttr('data-cbh-favor', '260')).not.toBeNull();

        hud.destroy();
        expect(fakeBody.children.length).toBe(0);
    });
});
