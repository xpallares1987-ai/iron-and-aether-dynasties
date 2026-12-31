import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { ACHIEVEMENT_CATALOG, ACHIEVEMENT_BY_ID } from '../AchievementCatalog';
import {
    AchievementManager,
    ACHIEVEMENTS_STORAGE_KEY,
    collectAchievementMetrics,
} from '../AchievementManager';
import { AchievementToastHUD } from '../../ui/hud/AchievementToastHUD';
import { ALL_ICONS } from '../../ui/IconHelper';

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
    addEventListener(type: string, fn: (e: any) => void) {
        if (!this.listeners[type]) this.listeners[type] = [];
        this.listeners[type].push(fn);
    }
    dispatch(type: string) {
        for (const fn of this.listeners[type] ?? []) fn({ target: this, preventDefault: () => {} });
    }
    click() {
        this.dispatch('click');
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

function makeFakeDocument() {
    const body = new FakeElement('body');
    return {
        body,
        doc: {
            body,
            createElement: (tag: string) => new FakeElement(tag),
            createTextNode: (text: string) => {
                const el = new FakeElement('#text');
                el.textContent = text;
                return el;
            },
        },
    };
}

function makeFakeStorage() {
    const store = new Map<string, string>();
    return {
        getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
        setItem: (k: string, v: string) => { store.set(k, String(v)); },
        removeItem: (k: string) => { store.delete(k); },
        clear: () => { store.clear(); },
    };
}

function kebabToPascal(name: string): string {
    return name
        .split('-')
        .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
        .join('');
}

describe('In-Game Achievement Toast Notification System', () => {
    const origDocument = globalThis.document;
    const origStorage = globalThis.localStorage;

    beforeEach(() => {
        vi.useFakeTimers();
        (globalThis as any).localStorage = makeFakeStorage();
    });

    afterEach(() => {
        vi.useRealTimers();
        (globalThis as any).document = origDocument;
        (globalThis as any).localStorage = origStorage;
    });

    it('registers every achievement icon in IconHelper ALL_ICONS to prevent missing-icon warnings', () => {
        const iconKeys = new Set(Object.keys(ALL_ICONS));
        for (const def of ACHIEVEMENT_CATALOG) {
            const pascal = kebabToPascal(def.icon);
            expect(iconKeys.has(pascal), `Missing icon "${def.icon}" (${pascal}) in ALL_ICONS`).toBe(true);
        }
    });

    it('triggers milestones at 100 kills and 1,000 gold without duplicate firing', () => {
        const mgr = new AchievementManager({ persist: true });
        const emitted: string[] = [];
        mgr.onUnlock((def) => emitted.push(def.id));

        // Below 100 kills and 1,000 gold: only First Blood + Battle Hardened unlock
        const early = mgr.evaluate({
            killsBlue: 30,
            resources: 500,
            gameTime: 65,
        });
        expect(early.map((a) => a.id)).toEqual(['first_blood', 'battle_hardened']);
        expect(mgr.isUnlocked('centurion')).toBe(false);
        expect(mgr.isUnlocked('royal_treasury')).toBe(false);

        // Reaching 100 kills and 1,000 gold unlocks Centurion and Royal Treasury
        const milestones = mgr.evaluate({
            killsBlue: 100,
            resources: 1000,
            gameTime: 240,
        });
        expect(milestones.map((a) => a.id)).toEqual(['centurion', 'royal_treasury']);
        expect(mgr.isUnlocked('centurion')).toBe(true);
        expect(mgr.isUnlocked('royal_treasury')).toBe(true);
        expect(emitted).toEqual(['first_blood', 'battle_hardened', 'centurion', 'royal_treasury']);

        // Re-evaluating at same or higher values does not re-trigger unlocked milestones
        const repeat = mgr.evaluate({
            killsBlue: 125,
            resources: 1200,
            gameTime: 280,
        });
        expect(repeat).toHaveLength(0);

        // Reloading from localStorage preserves unlocked state
        const reloaded = new AchievementManager({ persist: true });
        expect(reloaded.isUnlocked('centurion')).toBe(true);
        expect(reloaded.isUnlocked('royal_treasury')).toBe(true);
        expect(reloaded.getProgress().unlocked).toBe(4);
    });

    it('reads local player 2 stats and multi-domain manager metrics accurately', () => {
        const metrics = collectAchievementMetrics({
            localPlayerIndex: 1,
            killsBlue: 5,
            killsRed: 112,
            resources: 100,
            aiResources: 1450,
            aiWood: 1050,
            aiStone: 820,
            favor: 350,
            gameTime: 410,
            ageManager: { getCurrentAge: () => 3 },
            tradeManager: { getActiveRouteCount: () => 3 },
            navalManager: { getNavalSummary: () => ({ totalShips: 6 }) },
            combatManager: {
                getAerialSummary: () => ({ skyCitadelCount: 1 }),
                getCovertOpsSummary: () => ({ infiltratorCount: 2, saboteurCount: 1 }),
            },
            castleManager: { getStrongholdSummary: () => ({ popularity: 94 }) },
            boonManager: { getBoonSummary: () => ({ totalStacks: 3 }) },
        });

        expect(metrics.kills).toBe(112);
        expect(metrics.gold).toBe(1450);

        const mgr = new AchievementManager({ persist: false });
        const unlocked = mgr.evaluateMetrics(metrics).map((a) => a.id);
        expect(unlocked).toContain('centurion');
        expect(unlocked).toContain('royal_treasury');
        expect(unlocked).toContain('timber_baron');
        expect(unlocked).toContain('master_mason');
        expect(unlocked).toContain('merchant_prince');
        expect(unlocked).toContain('imperial_ascension');
        expect(unlocked).toContain('armada_commander');
        expect(unlocked).toContain('sky_sovereign');
        expect(unlocked).toContain('shadow_broker');
        expect(unlocked).toContain('beloved_sovereign');
        expect(unlocked).toContain('chosen_of_the_stars');
        expect(unlocked).toContain('relic_conduit');
    });

    it('recovers cleanly from corrupt localStorage data and supports resetProgress', () => {
        localStorage.setItem(ACHIEVEMENTS_STORAGE_KEY, '{broken_json');
        const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const mgr = new AchievementManager({ persist: true });
        expect(mgr.getProgress().unlocked).toBe(0);
        warnSpy.mockRestore();

        mgr.unlock('centurion', 180);
        expect(mgr.isUnlocked('centurion')).toBe(true);
        mgr.resetProgress();
        expect(mgr.isUnlocked('centurion')).toBe(false);
        expect(localStorage.getItem(ACHIEVEMENTS_STORAGE_KEY)).toBeNull();
    });

    it('AchievementToastHUD queues overflow, pauses on hover, supports click-to-dismiss, and auto-expires', () => {
        const { doc, body } = makeFakeDocument();
        (globalThis as any).document = doc;

        const shown: string[] = [];
        const dismissed: string[] = [];
        const hud = new AchievementToastHUD({
            mountTo: body as unknown as HTMLElement,
            maxVisible: 2,
            displayDurationMs: 3000,
            exitDurationMs: 200,
            onShow: (a) => shown.push(a.id),
            onDismiss: (id) => dismissed.push(id),
        });

        const firstBlood = ACHIEVEMENT_BY_ID.get('first_blood')!;
        const centurion = ACHIEVEMENT_BY_ID.get('centurion')!;
        const royalTreasury = ACHIEVEMENT_BY_ID.get('royal_treasury')!;

        hud.push(firstBlood);
        hud.push(centurion);
        hud.push(royalTreasury); // queued because maxVisible is 2

        expect(hud.getActiveIds()).toEqual(['first_blood', 'centurion']);
        expect(hud.getQueuedCount()).toBe(1);
        expect(shown).toEqual(['first_blood', 'centurion']);

        const root = hud.root as unknown as FakeElement;
        const centurionCard = root.findByAttr('data-atoast-id', 'centurion')!;
        expect(centurionCard.textContent).toContain('Centurion');
        expect(centurionCard.textContent).toContain('100 Kills');

        // Hover centurion to pause its auto-dismiss timer
        centurionCard.dispatch('mouseenter');
        expect(centurionCard.classList.contains('is-paused')).toBe(true);

        // Dismiss first_blood via close button -> promotes queued royal_treasury after exit
        root.findByAttr('data-atoast-dismiss', 'first_blood')!.click();
        vi.advanceTimersByTime(200);
        expect(dismissed).toContain('first_blood');
        expect(hud.getActiveIds()).toEqual(['centurion', 'royal_treasury']);
        expect(hud.getQueuedCount()).toBe(0);

        // Advance past displayDurationMs: centurion stays visible because hovered, royal_treasury auto-dismisses
        vi.advanceTimersByTime(3250);
        expect(hud.getActiveIds()).toEqual(['centurion']);

        // Unhover centurion -> resumes countdown and dismisses
        centurionCard.dispatch('mouseleave');
        expect(centurionCard.classList.contains('is-paused')).toBe(false);
        vi.advanceTimersByTime(3300);
        expect(hud.getActiveCount()).toBe(0);

        hud.destroy();
    });
});
