import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
    ActiveEntities,
    Combat,
    ComponentMask,
    Faction,
    HeroProgression,
    Masks,
    Transform,
    UnitType,
} from '../../ecs/Components';
import {
    SpectatorArmyHUD,
    applySpectatorVisionMode,
    collectSpectatorComparisonSnapshot,
    getSpectatorVisionMode,
    panCameraToWorld,
    type SpectatorGameAdapter,
    type SpectatorVisionMode,
    type WorldPoint,
} from '../hud/SpectatorArmyHUD';

const CREATED_IDS: number[] = [];

function registerEntity(id: number): void {
    CREATED_IDS.push(id);
    ActiveEntities.add(id);
}

function createGameAdapter(overrides: Partial<SpectatorGameAdapter> = {}): SpectatorGameAdapter {
    return {
        gameTime: 95,
        playerFaction: 'Humans',
        aiFaction: 'Orcs',
        resources: 640,
        wood: 320,
        stone: 140,
        food: 90,
        aiResources: 510,
        aiWood: 290,
        aiStone: 110,
        aiFood: 85,
        killsBlue: 11,
        lossesBlue: 4,
        killsRed: 4,
        lossesRed: 11,
        fowEnabled: false,
        fowVisionFaction: 0,
        mapNeedsRedraw: false,
        camera: { x: 0, y: 0, scale: 1 },
        renderManager: { fowUpdateTimer: 0, minimapUpdateTimer: 0 },
        playerAIDirector: { currentWave: 2 },
        aiDirector: { currentWave: 3 },
        getPopulation: (f) => (f === 0 ? 18 : 14),
        getMaxPopulation: () => 50,
        ...overrides,
    };
}

interface MockDomElement {
    tagName: string;
    id: string;
    className: string;
    textContent: string;
    title: string;
    type: string;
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

describe('SpectatorArmyHUD snapshot, vision modes & camera helpers', () => {
    beforeEach(() => {
        Masks.fill(0);
        Faction.fill(0);
        UnitType.fill(0);
        Combat.hp.fill(0);
        Combat.maxHp.fill(0);
        Combat.damage.fill(0);
        HeroProgression.level.fill(0);
        Transform.x.fill(0);
        Transform.y.fill(0);
    });

    afterEach(() => {
        for (const id of CREATED_IDS) {
            ActiveEntities.remove(id);
        }
        CREATED_IDS.length = 0;
    });

    it('aggregates live ECS workers, combat units, buildings, hero status, army power share, and battle midpoint', () => {
        const spawn = (
            id: number,
            faction: 0 | 1,
            unitType: number,
            x: number,
            y: number,
            hp: number,
            maxHp: number,
            damage: number,
            heroLevel = 0,
        ) => {
            registerEntity(id);
            Masks[id] = ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Transform | ComponentMask.Combat;
            Faction[id] = faction;
            UnitType[id] = unitType;
            Transform.x[id] = x;
            Transform.y[id] = y;
            Combat.hp[id] = hp;
            Combat.maxHp[id] = maxHp;
            Combat.damage[id] = damage;
            if (heroLevel > 0) HeroProgression.level[id] = heroLevel;
        };

        // Blue: Town Hall (type 5), 2 Workers (type 1), 1 Fighter (type 2), 1 Hero (type 15)
        spawn(101, 0, 5, 200, 200, 1200, 1200, 0);
        spawn(102, 0, 1, 220, 220, 60, 60, 5);
        spawn(103, 0, 1, 240, 210, 60, 60, 5);
        spawn(104, 0, 2, 600, 500, 140, 140, 18);
        spawn(105, 0, 15, 620, 520, 300, 400, 32, 4);

        // Red: Town Hall (type 5), 1 Barracks (type 7), 1 Worker (type 1), 1 Fighter (type 2)
        spawn(201, 1, 5, 1600, 1500, 1200, 1200, 0);
        spawn(202, 1, 7, 1500, 1450, 700, 700, 0);
        spawn(203, 1, 1, 1580, 1490, 60, 60, 5);
        spawn(204, 1, 2, 700, 520, 120, 120, 15);

        const game = createGameAdapter();
        const snap = collectSpectatorComparisonSnapshot(game);

        expect(snap.visionMode).toBe('god');
        expect(snap.blue.buildings).toBe(1);
        expect(snap.blue.workers).toBe(2);
        expect(snap.blue.combatUnits).toBe(2);
        expect(snap.blue.basePos).toEqual({ x: 200, y: 200 });
        expect(snap.blue.hero).toEqual({ entityId: 105, level: 4, hpPct: 75, x: 620, y: 520 });

        expect(snap.red.buildings).toBe(2);
        expect(snap.red.workers).toBe(1);
        expect(snap.red.combatUnits).toBe(1);
        expect(snap.red.basePos).toEqual({ x: 1600, y: 1500 });
        expect(snap.red.hero).toBeNull();

        expect(snap.blue.armyValue).toBeGreaterThan(snap.red.armyValue);
        expect(snap.powerShareBluePct).toBeGreaterThan(50);
        // Closest opposing combat units are Blue Hero (620,520) and Red Fighter (700,520) -> midpoint (660,520)
        expect(snap.battlePos).toEqual({ x: 660, y: 520 });
    });

    it('applies spectator vision modes and pans camera coordinates accurately', () => {
        const game = createGameAdapter();

        applySpectatorVisionMode(game, 'p1');
        expect(game.fowEnabled).toBe(true);
        expect(game.fowVisionFaction).toBe(0);
        expect(getSpectatorVisionMode(game)).toBe('p1');
        expect(game.mapNeedsRedraw).toBe(true);

        applySpectatorVisionMode(game, 'p2');
        expect(game.fowEnabled).toBe(true);
        expect(game.fowVisionFaction).toBe(1);
        expect(getSpectatorVisionMode(game)).toBe('p2');

        applySpectatorVisionMode(game, 'god');
        expect(game.fowEnabled).toBe(false);
        expect(getSpectatorVisionMode(game)).toBe('god');

        game.camera.scale = 2;
        panCameraToWorld(game, 300, 400, 1000, 600);
        expect(game.camera.x).toBe(-300 * 2 + 500);
        expect(game.camera.y).toBe(-400 * 2 + 300);
    });
});

describe('SpectatorArmyHUD DOM interactions', () => {
    const prevDocument = (globalThis as any).document;

    beforeEach(() => {
        (globalThis as any).document = {
            body: createMockElement('body'),
            createElement: (tag: string) => createMockElement(tag),
            createTextNode: (text: string) => ({ tagName: '#TEXT', textContent: text, children: [] }),
        };
    });

    afterEach(() => {
        (globalThis as any).document = prevDocument;
    });

    it('renders comparison metrics, handles vision toggles, camera jumps, and collapse toggle', () => {
        const visionChanges: SpectatorVisionMode[] = [];
        const jumps: Array<{ pt: WorldPoint; label: string }> = [];
        const host = createMockElement('div');

        const hud = new SpectatorArmyHUD({
            container: host as any,
            placement: 'spectator',
            onVisionChange: (m) => visionChanges.push(m),
            onJumpCamera: (pt, label) => jumps.push({ pt, label }),
        });

        hud.setVisible(true);
        const root = hud.rootEl as unknown as MockDomElement;
        expect(root.classList.contains('hidden')).toBe(false);
        expect(root.classList.contains('placement-spectator')).toBe(true);

        const snap = collectSpectatorComparisonSnapshot(createGameAdapter());
        snap.blue.basePos = { x: 150, y: 180 };
        snap.red.basePos = { x: 1450, y: 1320 };
        snap.battlePos = { x: 800, y: 750 };
        snap.blue.armyValue = 600;
        snap.red.armyValue = 400;
        snap.powerShareBluePct = 60;
        hud.update(snap);

        // Verify power bar & 8 metric cells rendered
        const cells = findAll(root, (e) => e.classList.contains('spec-hud-metric-cell'));
        expect(cells).toHaveLength(8);
        expect(textOf(root)).toContain('BLUE 60%');
        expect(textOf(root)).toContain('40% RED');

        // Vision switch click triggers callback & updates active state
        const p2Btn = findAll(root, (e) => e.dataset.vision === 'p2')[0];
        p2Btn.click();
        expect(visionChanges).toEqual(['p2']);
        expect(p2Btn.classList.contains('active')).toBe(true);

        // Camera jump click fires with target world point
        const jumpBtns = findAll(root, (e) => e.classList.contains('spec-hud-jump-btn'));
        const frontlineBtn = jumpBtns.find((b) => textOf(b) === 'Frontline');
        expect(frontlineBtn).toBeDefined();
        frontlineBtn!.click();
        expect(jumps).toEqual([{ pt: { x: 800, y: 750 }, label: 'Frontline' }]);

        // Collapse toggle hides stats body
        const toggleBtn = findAll(root, (e) => e.classList.contains('spec-hud-toggle-btn'))[0];
        toggleBtn.click();
        expect(hud.getCollapsed()).toBe(true);
        expect(toggleBtn.textContent).toBe('Show Stats');

        hud.setPlacement('replay');
        expect(root.classList.contains('placement-replay')).toBe(true);
        hud.destroy();
        expect(host.children).toHaveLength(0);
    });
});
