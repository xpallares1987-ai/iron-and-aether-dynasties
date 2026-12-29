import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
    extractReplayHighlights,
    findAdjacentHighlight,
    formatHighlightTimestamp,
} from '../ReplayHighlights';
import { ReplayViewer } from '../ReplayViewer';
import type { ReplayData } from '../ReplayTypes';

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
    querySelector: (selector: string) => MockDomElement | null;
    querySelectorAll: (selector: string) => MockDomElement[];
    click: () => void;
    trigger: (type: string) => void;
}

function createMockElement(tag: string): MockDomElement {
    const classes = new Set<string>();
    const syncClasses = (raw: string) => {
        classes.clear();
        for (const c of raw.split(/\s+/).filter(Boolean)) classes.add(c);
    };

    const matchesSelector = (node: MockDomElement, selector: string): boolean => {
        if (selector.startsWith('#')) return node.id === selector.slice(1);
        if (selector.startsWith('.')) return node.classList.contains(selector.slice(1));
        return node.tagName.toLowerCase() === selector.toLowerCase();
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
        querySelector(selector: string) {
            const all = el.querySelectorAll(selector);
            return all[0] ?? null;
        },
        querySelectorAll(selector: string) {
            const out: MockDomElement[] = [];
            const walk = (node: MockDomElement) => {
                for (const child of node.children) {
                    if (!child || child.tagName === '#TEXT') continue;
                    if (matchesSelector(child, selector)) out.push(child);
                    walk(child);
                }
            };
            walk(el);
            return out;
        },
        click() {
            el.trigger('click');
        },
        trigger(type: string) {
            for (const fn of el.listeners[type] ?? []) {
                fn({
                    currentTarget: el,
                    target: el,
                    stopPropagation: () => {},
                    preventDefault: () => {},
                });
            }
        },
    };
    return el;
}

function makeBaseReplay(overrides: Partial<ReplayData> = {}): ReplayData {
    return {
        version: 3,
        id: 'rep_test_1',
        title: 'Test Battle',
        dateRecorded: Date.now(),
        mapName: 'Skirmish Valley',
        mapSize: { cols: 64, rows: 64 },
        isCustomMap: false,
        durationSecs: 200,
        randomSeed: 4242,
        players: [
            { name: 'Blue', faction: 'Humans', heroType: 15, heroName: 'Paladin', color: '#60a5fa', isHost: true },
            { name: 'Red', faction: 'Orcs', heroType: 15, heroName: 'Warlord', color: '#f87171', isHost: false },
        ],
        turns: [],
        chatLog: [],
        stats: [],
        combatEvents: [],
        movementSnapshots: [],
        ...overrides,
    };
}

describe('ReplayHighlights extraction & stepping', () => {
    it('extracts hero kills, buildings, objectives, morale routs, and 6s kill-burst clusters sorted chronologically', () => {
        const replay = makeBaseReplay({
            durationSecs: 240,
            combatEvents: [
                { timestampMs: 25000, turn: 100, kind: 'kill', faction: 0, x: 200, y: 300, summary: 'Kill 1' },
                { timestampMs: 27000, turn: 108, kind: 'kill', faction: 1, x: 230, y: 310, summary: 'Kill 2' },
                { timestampMs: 29500, turn: 118, kind: 'kill', faction: 0, x: 260, y: 320, summary: 'Kill 3' },
                { timestampMs: 70000, turn: 280, kind: 'objective', faction: 0, x: 500, y: 500, summary: 'Shrine Captured' },
                { timestampMs: 110000, turn: 440, kind: 'building_destroyed', faction: 1, x: 900, y: 400, summary: 'Barracks Razed' },
                { timestampMs: 150000, turn: 600, kind: 'morale_rout', faction: 1, x: 850, y: 420, summary: 'Orcs Routed' },
                { timestampMs: 195000, turn: 780, kind: 'hero_slain', faction: 1, x: 980, y: 600, summary: 'Warlord Fallen' },
            ],
        });

        const markers = extractReplayHighlights(replay);
        expect(markers).toHaveLength(5);
        expect(markers.map((m) => m.category)).toEqual([
            'battle',
            'objective',
            'building',
            'morale',
            'hero',
        ]);
        expect(markers[0].summary).toContain('3 casualties');
        expect(markers[0].x).toBeCloseTo(230, 1);
        expect(markers[4].summary).toBe('Warlord Fallen');
        expect(markers[4].pct).toBeCloseTo((195000 / 240000) * 100, 1);
        expect(formatHighlightTimestamp(195000)).toBe('03:15');
    });

    it('prefers higher-priority highlights when two events collide within the minimum gap', () => {
        const replay = makeBaseReplay({
            durationSecs: 100,
            combatEvents: [
                { timestampMs: 50000, turn: 200, kind: 'morale_rout', faction: 1, x: 100, y: 100, summary: 'Rout' },
                { timestampMs: 51000, turn: 204, kind: 'hero_slain', faction: 1, x: 120, y: 120, summary: 'Hero Down' },
            ],
        });

        const markers = extractReplayHighlights(replay);
        expect(markers).toHaveLength(1);
        expect(markers[0].category).toBe('hero');
        expect(markers[0].summary).toBe('Hero Down');
    });

    it('falls back to stats army-value drops for older replays without combatEvents', () => {
        const replay = makeBaseReplay({
            durationSecs: 120,
            combatEvents: [],
            stats: [
                { timestampMs: 10000, p1GoldHarvested: 100, p2GoldHarvested: 100, p1ArmyValue: 400, p2ArmyValue: 400, p1APM: 30, p2APM: 30 },
                { timestampMs: 40000, p1GoldHarvested: 200, p2GoldHarvested: 220, p1ArmyValue: 380, p2ArmyValue: 200, p1APM: 35, p2APM: 32 },
                { timestampMs: 90000, p1GoldHarvested: 350, p2GoldHarvested: 360, p1ArmyValue: 180, p2ArmyValue: 190, p1APM: 40, p2APM: 38 },
            ],
        });

        const markers = extractReplayHighlights(replay);
        expect(markers).toHaveLength(2);
        expect(markers[0].category).toBe('battle');
        expect(markers[0].summary).toContain('Red');
        expect(markers[1].summary).toContain('Blue');
    });

    it('steps forward and backward cleanly with lead-in hysteresis', () => {
        const replay = makeBaseReplay({
            durationSecs: 200,
            combatEvents: [
                { timestampMs: 30000, turn: 120, kind: 'objective', faction: 0, x: 100, y: 100, summary: 'First' },
                { timestampMs: 90000, turn: 360, kind: 'building_destroyed', faction: 1, x: 300, y: 300, summary: 'Second' },
                { timestampMs: 150000, turn: 600, kind: 'hero_slain', faction: 1, x: 500, y: 500, summary: 'Third' },
            ],
        });
        const markers = extractReplayHighlights(replay);

        // Starting at 0ms -> next is First (30s)
        expect(findAdjacentHighlight(markers, 0, 'next')?.summary).toBe('First');
        // After jumping to First with 2.5s lead-in (27.5s) -> next skips First and goes to Second (90s)
        expect(findAdjacentHighlight(markers, 27500, 'next')?.summary).toBe('Second');
        // At 95s -> prev jumps to First (30s) rather than Second (90s) if within 3s, or Second if > 3s past
        expect(findAdjacentHighlight(markers, 95000, 'prev')?.summary).toBe('Second');
        expect(findAdjacentHighlight(markers, 91000, 'prev')?.summary).toBe('First');
        expect(findAdjacentHighlight(markers, 2000, 'prev')).toBeNull();
    });
});

describe('ReplayViewer Theater highlights, vision switcher, and comparison HUD integration', () => {
    const prevDocument = (globalThis as any).document;
    let body: MockDomElement;

    beforeEach(() => {
        body = createMockElement('body');
        (globalThis as any).document = {
            body,
            createElement: (tag: string) => createMockElement(tag),
            createTextNode: (text: string) => ({ tagName: '#TEXT', textContent: text, children: [] }),
            getElementById: () => null,
        };
    });

    afterEach(() => {
        (globalThis as any).document = prevDocument;
    });

    it('renders clickable highlight pins, steps highlights, syncs vision modes, and cleans up on stopPlayback', () => {
        const panned: Array<{ x: number; y: number }> = [];
        const started: any[] = [];
        const gameStub: any = {
            gameTime: 0,
            gameSpeed: 1,
            isPaused: false,
            isGameOver: false,
            isMultiplayer: false,
            playerFaction: 'Humans',
            aiFaction: 'Orcs',
            aiDifficulty: 'Medium',
            resources: 500,
            wood: 250,
            stone: 100,
            food: 80,
            aiResources: 480,
            aiWood: 220,
            aiStone: 90,
            aiFood: 75,
            killsBlue: 6,
            lossesBlue: 2,
            killsRed: 2,
            lossesRed: 6,
            fowEnabled: false,
            fowVisionFaction: 0,
            mapNeedsRedraw: false,
            camera: { x: 0, y: 0, scale: 1 },
            renderManager: { fowUpdateTimer: 0, minimapUpdateTimer: 0 },
            getPopulation: () => 12,
            getMaxPopulation: () => 40,
            panCameraToWorld: (x: number, y: number) => panned.push({ x, y }),
            startGame: (payload: any, opts: any) => started.push({ payload, opts }),
        };

        const viewer = new ReplayViewer(gameStub, { onExitReplay: () => {} });
        const replay = makeBaseReplay({
            durationSecs: 180,
            combatEvents: [
                { timestampMs: 40000, turn: 160, kind: 'objective', faction: 0, x: 420, y: 510, summary: 'Central Shrine' },
                { timestampMs: 120000, turn: 480, kind: 'hero_slain', faction: 1, x: 880, y: 640, summary: 'Enemy Hero Slain' },
            ],
        });

        viewer.startPlayback(replay);

        expect(started).toHaveLength(1);
        expect(viewer.highlights).toHaveLength(2);
        const rail = body.querySelector('#rep-highlight-rail');
        expect(rail?.querySelectorAll('.replay-hl-pin')).toHaveLength(2);

        // Step forward to first highlight -> seeks & pans camera
        const first = viewer.stepHighlight('next');
        expect(first?.summary).toBe('Central Shrine');
        expect(panned[panned.length - 1]).toEqual({ x: 420, y: 510 });

        // Switch vision mode via viewer API -> updates game FOW + synced dropdown + HUD button
        viewer.setVisionMode('p2');
        expect(gameStub.fowEnabled).toBe(true);
        expect(gameStub.fowVisionFaction).toBe(1);
        const visSelect = body.querySelector('#rep-vision-select');
        expect(visSelect?.value).toBe('p2');

        // Toggle comparison HUD off & on
        const hudEl = body.querySelector('.spec-army-hud');
        expect(hudEl?.classList.contains('hidden')).toBe(false);
        viewer.toggleComparisonHUD(false);
        expect(hudEl?.classList.contains('hidden')).toBe(true);
        viewer.toggleComparisonHUD(true);
        expect(hudEl?.classList.contains('hidden')).toBe(false);

        // Stop playback clears highlights and hides comparison HUD
        viewer.stopPlayback();
        expect(viewer.isActive).toBe(false);
        expect(viewer.highlights).toHaveLength(0);
        expect(rail?.children).toHaveLength(0);
        expect(hudEl?.classList.contains('hidden')).toBe(true);
    });
});
