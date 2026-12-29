import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
    AITournamentManager,
    type TournamentMatchId,
} from '../AITournamentManager';
import { AITournamentModal } from '../AITournamentModal';

class MemoryStorage implements Storage {
    private map = new Map<string, string>();
    get length(): number {
        return this.map.size;
    }
    clear(): void {
        this.map.clear();
    }
    getItem(key: string): string | null {
        return this.map.has(key) ? this.map.get(key)! : null;
    }
    key(index: number): string | null {
        return Array.from(this.map.keys())[index] ?? null;
    }
    removeItem(key: string): void {
        this.map.delete(key);
    }
    setItem(key: string, value: string): void {
        this.map.set(key, value);
    }
}

interface MockDomElement {
    tagName: string;
    id: string;
    className: string;
    textContent: string;
    title: string;
    type: string;
    value: string;
    disabled: boolean;
    dataset: Record<string, string>;
    style: Record<string, string>;
    attrs: Record<string, string>;
    children: MockDomElement[];
    parent: MockDomElement | null;
    listeners: Record<string, Array<(ev: any) => void>>;
    classList: {
        add: (...cls: string[]) => void;
        remove: (...cls: string[]) => void;
        toggle: (cls: string, force?: boolean) => void;
        contains: (cls: string) => boolean;
    };
    setAttribute: (k: string, v: string) => void;
    getAttribute: (k: string) => string | undefined;
    appendChild: (child: any) => any;
    replaceChildren: (...nodes: any[]) => void;
    remove: () => void;
    addEventListener: (type: string, fn: (ev: any) => void) => void;
    click: () => void;
}

function createMockElement(tag: string): MockDomElement {
    const classes = new Set<string>();
    const syncClasses = (raw: string) => {
        classes.clear();
        for (const c of raw.split(/\s+/).filter(Boolean)) classes.add(c);
    };
    const el: MockDomElement = {
        tagName: tag.toUpperCase(),
        id: '',
        get className() {
            return Array.from(classes).join(' ');
        },
        set className(val: string) {
            syncClasses(val);
        },
        textContent: '',
        title: '',
        type: '',
        value: '',
        disabled: false,
        dataset: {},
        style: {},
        attrs: {},
        children: [],
        parent: null,
        listeners: {},
        classList: {
            add(...cls: string[]) {
                for (const c of cls) classes.add(c);
            },
            remove(...cls: string[]) {
                for (const c of cls) classes.delete(c);
            },
            toggle(cls: string, force?: boolean) {
                const shouldHave = force !== undefined ? force : !classes.has(cls);
                if (shouldHave) classes.add(cls);
                else classes.delete(cls);
            },
            contains(cls: string) {
                return classes.has(cls);
            },
        },
        setAttribute(k: string, v: string) {
            el.attrs[k] = v;
            if (k.startsWith('data-')) {
                const camel = k.slice(5).replace(/-([a-z])/g, (_, ch) => ch.toUpperCase());
                el.dataset[camel] = v;
            }
        },
        getAttribute(k: string) {
            return el.attrs[k];
        },
        appendChild(child: any) {
            if (child) {
                child.parent = el;
                el.children.push(child);
            }
            return child;
        },
        replaceChildren(...nodes: any[]) {
            for (const c of el.children) c.parent = null;
            el.children = [];
            for (const n of nodes) el.appendChild(n);
        },
        remove() {
            if (el.parent) {
                el.parent.children = el.parent.children.filter((c) => c !== el);
                el.parent = null;
            }
        },
        addEventListener(type: string, fn: (ev: any) => void) {
            if (!el.listeners[type]) el.listeners[type] = [];
            el.listeners[type].push(fn);
        },
        click() {
            for (const fn of el.listeners.click ?? []) {
                fn({ currentTarget: el, stopPropagation: () => {}, preventDefault: () => {} });
            }
        },
    };
    return el;
}

function findAll(root: MockDomElement, pred: (e: MockDomElement) => boolean): MockDomElement[] {
    const out: MockDomElement[] = [];
    const walk = (node: MockDomElement) => {
        if (!node || node.tagName === '#TEXT') return;
        if (pred(node)) out.push(node);
        for (const c of node.children) walk(c);
    };
    walk(root);
    return out;
}

function textOf(node: MockDomElement): string {
    if (!node) return '';
    if (node.textContent) return node.textContent;
    return node.children.map((c) => textOf(c)).join('');
}

describe('AITournamentManager bracket progression, live matches, quick sim & persistence', () => {
    const prevStorage = (globalThis as any).localStorage;

    beforeEach(() => {
        (globalThis as any).localStorage = new MemoryStorage();
    });

    afterEach(() => {
        (globalThis as any).localStorage = prevStorage;
    });

    it('seeds a 4-faction bracket, builds AI-vs-AI live ScenarioConfig, advances winners, and crowns a champion', () => {
        const mgr = new AITournamentManager({
            difficulty: 'Brutal',
            mapId: 'skirmish_1v1',
            aiPersonality: 'rusher',
            seed: 1337,
            shuffle: false,
        });

        const initial = mgr.getState();
        expect(initial.matches.sf1.blueFaction).toBe('Humans');
        expect(initial.matches.sf1.redFaction).toBe('Orcs');
        expect(initial.matches.sf2.blueFaction).toBe('Undead');
        expect(initial.matches.sf2.redFaction).toBe('NightElves');
        expect(initial.matches.final.status).toBe('pending');

        // Prepare live match for SF1
        const scenario = mgr.prepareLiveMatch('sf1');
        expect(scenario).not.toBeNull();
        expect(scenario!.aiVsAI).toBe(true);
        expect(scenario!.fowEnabled).toBe(false);
        expect(scenario!.playerFaction).toBe('Humans');
        expect(scenario!.aiFaction).toBe('Orcs');
        expect(scenario!.aiDifficulty).toBe('Brutal');
        expect(mgr.getActiveMatch()?.id).toBe('sf1');

        // Resolve SF1 live game over (losingFaction = 1 -> Red lost -> Humans won)
        const sf1Done = mgr.resolveActiveMatchFromGameOver(1, 310, 42, 29);
        expect(sf1Done?.winnerFaction).toBe('Humans');
        expect(mgr.getState().matches.final.blueFaction).toBe('Humans');
        expect(mgr.getState().matches.final.status).toBe('pending');

        // Quick-sim SF2
        const sf2Done = mgr.quickSimulateMatch('sf2');
        expect(sf2Done?.status).toBe('completed');
        expect(sf2Done?.winnerFaction).not.toBeNull();
        expect(mgr.getState().matches.final.redFaction).toBe(sf2Done!.winnerFaction);
        expect(mgr.getState().matches.final.status).toBe('ready');

        // Resolve Grand Final and verify champion + all-time titles persisted
        const finalWinner = mgr.getState().matches.final.redFaction!;
        mgr.recordMatchResult('final', finalWinner, {
            durationSecs: 425,
            blueKills: 50,
            redKills: 61,
            method: 'live',
        });

        expect(mgr.getState().championFaction).toBe(finalWinner);
        expect(mgr.getState().championshipsWon[finalWinner]).toBe(1);

        // Reload from localStorage -> state and championship history survive round-trip
        const reloaded = new AITournamentManager();
        expect(reloaded.getState().championFaction).toBe(finalWinner);
        expect(reloaded.getState().championshipsWon[finalWinner]).toBe(1);
    });

    it('produces deterministic seeded shuffles and quick-sim results', () => {
        const a = new AITournamentManager({ difficulty: 'Hard', mapId: 'ai_spectator', aiPersonality: 'balanced', seed: 9999, shuffle: true });
        const b = new AITournamentManager({ difficulty: 'Hard', mapId: 'ai_spectator', aiPersonality: 'balanced', seed: 9999, shuffle: true });

        expect(a.getState().matches.sf1.blueFaction).toBe(b.getState().matches.sf1.blueFaction);
        expect(a.getState().matches.sf2.redFaction).toBe(b.getState().matches.sf2.redFaction);

        const simA = a.quickSimulateMatch('sf1');
        const simB = b.quickSimulateMatch('sf1');
        expect(simA?.winnerFaction).toBe(simB?.winnerFaction);
        expect(simA?.summary).toEqual(simB?.summary);
    });
});

describe('AITournamentModal UI interactions', () => {
    const prevDocument = (globalThis as any).document;
    const prevStorage = (globalThis as any).localStorage;

    beforeEach(() => {
        (globalThis as any).localStorage = new MemoryStorage();
        (globalThis as any).document = {
            body: createMockElement('body'),
            createElement: (tag: string) => createMockElement(tag),
            createTextNode: (text: string) => ({ tagName: '#TEXT', textContent: text, children: [] }),
        };
    });

    afterEach(() => {
        (globalThis as any).document = prevDocument;
        (globalThis as any).localStorage = prevStorage;
    });

    it('renders all 3 bracket matches, quick-sims semifinals to unlock the final, and dispatches Watch Live', () => {
        const mgr = new AITournamentManager({
            difficulty: 'Hard',
            mapId: 'ai_spectator',
            aiPersonality: 'balanced',
            seed: 777,
            shuffle: false,
        });
        const watched: TournamentMatchId[] = [];
        const host = createMockElement('div');
        const modal = new AITournamentModal(
            mgr,
            { onWatchLiveMatch: (id) => watched.push(id) },
            host as any,
        );

        modal.open();
        expect(modal.isOpen()).toBe(true);
        const root = modal.overlayEl as unknown as MockDomElement;
        expect(root.classList.contains('hidden')).toBe(false);
        expect(findAll(root, (e) => e.classList.contains('trn-match-card'))).toHaveLength(3);
        expect(textOf(root)).toContain('AI vs AI Championship Bracket');

        // Quick-sim SF1 & SF2 via modal buttons -> Grand Final becomes playable
        const simSf1 = findAll(root, (e) => e.dataset.matchSim === 'sf1')[0];
        simSf1.click();
        expect(textOf(root)).toContain('Semifinal 1:');
        const simSf2 = findAll(root, (e) => e.dataset.matchSim === 'sf2')[0];
        simSf2.click();

        expect(mgr.getState().matches.final.status).toBe('ready');

        // Click Watch Live on Grand Final -> closes modal and invokes callback
        const watchFinal = findAll(root, (e) => e.dataset.matchWatch === 'final')[0];
        expect(watchFinal).toBeDefined();
        watchFinal.click();
        expect(watched).toEqual(['final']);
        expect(modal.isOpen()).toBe(false);

        modal.destroy();
    });
});
