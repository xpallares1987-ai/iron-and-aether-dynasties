import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
    BattlefieldAlertFeed,
    formatAlertTimestamp,
    getAlertCategoryColor,
    getAlertCategoryTag,
} from '../../core/BattlefieldAlerts';
import { KeybindManager } from '../../core/KeybindConfig';
import { ControlGroupHandler } from '../../managers/ControlGroupHandler';
import {
    ActiveEntities,
    CarryAmount,
    Combat,
    ComponentMask,
    ConstructionProgress,
    Faction,
    GarrisonedIn,
    Masks,
    Patrol,
    Selected,
    Squad,
    Transform,
    UnitType,
    Velocity,
    WorkerState,
} from '../../ecs/Components';
import { MacroHUD, collectLocalProductionEntries, formatTrainableUnitLabel } from '../MacroHUD';
import { MINIMAP_FILTER_OPTIONS, TacticalMinimapBar, type MinimapFilterMode } from '../TacticalMinimapBar';

const CREATED_IDS: number[] = [];

function registerEntity(id: number): void {
    CREATED_IDS.push(id);
    ActiveEntities.add(id);
}

describe('BattlefieldAlertFeed', () => {
    it('pushes, throttles nearby attack alerts, coalesces unit alerts, prunes expired entries, and cycles alerts', () => {
        const feed = new BattlefieldAlertFeed();

        const a1 = feed.push({
            category: 'attack',
            title: 'Forces Under Attack',
            detail: 'West flank',
            x: 100,
            y: 200,
            gameTimeSec: 10,
        });
        expect(a1).not.toBeNull();

        // Nearby attack within throttle window is merged rather than duplicated
        const a1Dup = feed.push({
            category: 'attack',
            title: 'Forces Under Attack',
            x: 140,
            y: 220,
            gameTimeSec: 12,
        });
        expect(a1Dup).toBeNull();
        expect(feed.getActive(12)).toHaveLength(1);

        // Rapid same-unit training coalesces cleanly
        feed.push({
            category: 'unit',
            title: 'Fighter Ready',
            x: 400,
            y: 400,
            gameTimeSec: 13,
            unitKey: 'Fighter',
        });
        const coalesced = feed.push({
            category: 'unit',
            title: 'Fighter Ready',
            x: 410,
            y: 410,
            gameTimeSec: 14,
            unitKey: 'Fighter',
        });
        expect(coalesced?.title).toBe('2x Fighter Ready');
        expect(feed.getActive(14)).toHaveLength(2);

        // Cycle jumps to newest first, then older alert on repeated taps
        const firstJump = feed.cycleAlert(14, 1000);
        const secondJump = feed.cycleAlert(14, 1500);
        expect(firstJump?.category).toBe('unit');
        expect(secondJump?.category).toBe('attack');

        // After expiry, alerts prune cleanly
        expect(feed.getActive(40)).toHaveLength(0);
        expect(formatAlertTimestamp(125)).toBe('2:05');
    });

    it('tracks repeat counts on throttled attack and economy alerts and supports objective category', () => {
        const feed = new BattlefieldAlertFeed();

        const atk = feed.push({
            category: 'attack',
            title: 'Forces Under Attack',
            x: 300,
            y: 300,
            gameTimeSec: 20,
        });
        expect(atk?.count).toBe(1);
        expect(feed.push({ category: 'attack', title: 'Forces Under Attack', x: 320, y: 310, gameTimeSec: 21 })).toBeNull();
        expect(feed.push({ category: 'attack', title: 'Forces Under Attack', x: 310, y: 305, gameTimeSec: 22 })).toBeNull();

        const eco = feed.push({
            category: 'economy',
            title: 'Resource Reserve Alert',
            detail: 'Gold Mine running low (20%)',
            x: 500,
            y: 500,
            gameTimeSec: 22,
        });
        expect(eco?.category).toBe('economy');
        expect(feed.push({
            category: 'economy',
            title: 'Resource Reserve Alert',
            detail: 'Gold Mine depleted',
            x: 510,
            y: 505,
            gameTimeSec: 23,
        })).toBeNull();

        const obj = feed.push({
            category: 'objective',
            title: 'Aether Shrine Secured',
            detail: '+15% Favor & Vision',
            x: 800,
            y: 800,
            gameTimeSec: 24,
        });
        expect(obj?.category).toBe('objective');

        const active = feed.getActive(24);
        expect(active).toHaveLength(3);
        expect(active[0].category).toBe('objective');
        expect(active[1].count).toBe(2);
        expect(active[1].detail).toBe('Gold Mine depleted');
        expect(active[2].count).toBe(3);
    });
});

describe('KeybindManager jumpToAlert', () => {
    it('defaults jumpToAlert to Backspace and matches keyboard events', () => {
        const kb = new KeybindManager(null);
        expect(kb.getCode('jumpToAlert')).toBe('Backspace');
        expect(kb.getLabel('jumpToAlert')).toBe('Backspace');
        expect(kb.matches('jumpToAlert', { code: 'Backspace', key: 'Backspace' })).toBe(true);
        expect(kb.matches('jumpToAlert', { code: '', key: 'Backspace' })).toBe(true);
    });
});

describe('Worker Resource Split & Global Production Collector', () => {
    beforeEach(() => {
        Masks.fill(0);
        Faction.fill(0);
        UnitType.fill(0);
        Combat.hp.fill(0);
        Selected.fill(0);
        WorkerState.fill(0);
        CarryAmount.fill(0);
        GarrisonedIn.fill(-1);
        Patrol.active.fill(0);
        Squad.fill(-1);
        Velocity.x.fill(0);
        Velocity.y.fill(0);
        ConstructionProgress.fill(0);
    });

    afterEach(() => {
        for (const id of CREATED_IDS) {
            ActiveEntities.remove(id);
        }
        CREATED_IDS.length = 0;
    });

    it('buckets local workers accurately into gold, wood, stone, build, and idle and cycles roles', () => {
        const panned: { x: number; y: number }[] = [];
        const gameStub = {
            localPlayerIndex: 0,
            mapManager: { resourceNodes: [{ x: 100, y: 100 }] },
            panCameraToWorld: (x: number, y: number) => panned.push({ x, y }),
        } as any;
        const handler = new ControlGroupHandler(gameStub);

        const spawnWorker = (id: number, ws: number, x: number, y: number, garrisoned = -1) => {
            registerEntity(id);
            Masks[id] = ComponentMask.Transform | ComponentMask.Faction | ComponentMask.Combat | ComponentMask.Selected;
            Faction[id] = 0;
            UnitType[id] = 1;
            Combat.hp[id] = 50;
            WorkerState[id] = ws;
            Transform.x[id] = x;
            Transform.y[id] = y;
            GarrisonedIn[id] = garrisoned;
        };

        spawnWorker(10, 0, 105, 100); // Standing at gold node -> gold
        spawnWorker(11, 1, 200, 100); // Returning gold -> gold
        spawnWorker(12, 2, 300, 100); // Harvesting wood -> wood
        spawnWorker(13, 4, 400, 100); // Quarrying stone -> stone
        spawnWorker(14, 6, 500, 100); // Building -> build
        spawnWorker(15, 0, 700, 700); // Far from node, zero speed -> idle

        const buckets = handler.getWorkerRoleBuckets();
        expect(buckets.gold).toEqual([10, 11]);
        expect(buckets.wood).toEqual([12]);
        expect(buckets.stone).toEqual([13]);
        expect(buckets.build).toEqual([14]);
        expect(buckets.idle).toEqual([15]);

        const focused = handler.cycleWorkerRole('wood', false);
        expect(focused).toBe(12);
        expect(Selected[12]).toBe(1);
        expect(panned[panned.length - 1]).toEqual({ x: 300, y: 100 });
    });

    it('collects local production entries sorted by soonest completion and excludes enemy/under-construction buildings', () => {
        const registerBuilding = (id: number, faction: number, type: number, x: number, y: number, underConst = 0) => {
            registerEntity(id);
            Masks[id] = ComponentMask.Transform | ComponentMask.Faction | ComponentMask.Combat;
            Faction[id] = faction;
            UnitType[id] = type;
            Combat.hp[id] = 500;
            Transform.x[id] = x;
            Transform.y[id] = y;
            ConstructionProgress[id] = underConst;
        };

        registerBuilding(20, 0, 7, 300, 400, 0);   // Local Barracks
        registerBuilding(21, 0, 5, 120, 140, 0);   // Local Base
        registerBuilding(22, 1, 7, 900, 900, 0);   // Enemy Barracks
        registerBuilding(23, 0, 7, 350, 450, 40);  // Unfinished local Barracks

        const queues = new Map<number, any[]>([
            [20, [
                { unitName: 'Fighter', progress: 2, trainTime: 10, faction: 0 },
                { unitName: 'Archer', progress: 0, trainTime: 8, faction: 0 },
            ]],
            [21, [{ unitName: 'TownHallTier2', progress: 8, trainTime: 10, faction: 0 }]],
            [22, [{ unitName: 'Fighter', progress: 5, trainTime: 10, faction: 1 }]],
            [23, [{ unitName: 'Fighter', progress: 1, trainTime: 10, faction: 0 }]],
        ]);

        const entries = collectLocalProductionEntries({
            localPlayerIndex: 0,
            productionQueues: queues,
        } as any);

        expect(entries).toHaveLength(2);
        expect(entries[0].buildingId).toBe(21); // 2s remaining comes before 8s remaining
        expect(entries[0].displayUnitName).toBe('Keep (Tier 2)');
        expect(entries[0].progressPct).toBe(80);
        expect(entries[1].buildingId).toBe(20);
        expect(entries[1].queuedCount).toBe(2);
        expect(formatTrainableUnitLabel('BatteringRam')).toBe('Battering Ram');
    });
});

interface MockElement {
    tagName: string;
    id: string;
    className: string;
    textContent: string;
    title: string;
    type: string;
    dataset: Record<string, string>;
    style: Record<string, string>;
    attrs: Record<string, string>;
    children: MockElement[];
    listeners: Record<string, Array<(ev: any) => void>>;
    classList: {
        toggle: (cls: string, force?: boolean) => void;
        contains: (cls: string) => boolean;
    };
    setAttribute: (k: string, v: string) => void;
    getAttribute: (k: string) => string | undefined;
    appendChild: (child: any) => any;
    append: (...nodes: any[]) => void;
    replaceChildren: (...nodes: any[]) => void;
    addEventListener: (type: string, fn: (ev: any) => void) => void;
    click: () => void;
}

function createMockElement(tag: string): MockElement {
    const classes = new Set<string>();
    const syncClasses = (raw: string) => {
        classes.clear();
        for (const c of raw.split(/\s+/).filter(Boolean)) classes.add(c);
    };
    const el: MockElement = {
        tagName: tag.toUpperCase(),
        id: '',
        _className: '',
        get className() {
            return Array.from(classes).join(' ');
        },
        set className(val: string) {
            syncClasses(val);
        },
        textContent: '',
        title: '',
        type: '',
        dataset: {},
        style: {},
        attrs: {},
        children: [],
        listeners: {},
        classList: {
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
            if (child && child.__isFragment) {
                el.children.push(...child.children);
            } else if (child) {
                el.children.push(child);
            }
            return child;
        },
        append(...nodes: any[]) {
            for (const n of nodes) el.appendChild(n);
        },
        replaceChildren(...nodes: any[]) {
            el.children = [];
            for (const n of nodes) el.appendChild(n);
        },
        addEventListener(type: string, fn: (ev: any) => void) {
            if (!el.listeners[type]) el.listeners[type] = [];
            el.listeners[type].push(fn);
        },
        click() {
            for (const fn of el.listeners.click ?? []) {
                fn({ stopPropagation: () => {}, preventDefault: () => {}, shiftKey: false });
            }
        },
    } as any;
    return el;
}

function findAll(root: MockElement, pred: (e: MockElement) => boolean): MockElement[] {
    const out: MockElement[] = [];
    const visit = (node: MockElement) => {
        if (!node || node.tagName === '#TEXT') return;
        if (pred(node)) out.push(node);
        for (const child of node.children ?? []) {
            if (typeof child === 'object' && child) visit(child);
        }
    };
    visit(root);
    return out;
}

function textOf(node: MockElement): string {
    if (!node) return '';
    if (node.textContent) return node.textContent;
    return (node.children ?? []).map(c => textOf(c)).join('');
}

describe('TacticalMinimapBar & MacroHUD jumpable alert feed DOM interactions', () => {
    const prevDocument = (globalThis as any).document;

    beforeEach(() => {
        (globalThis as any).document = {
            createElement: (tag: string) => createMockElement(tag),
            createDocumentFragment: () => {
                const frag: any = {
                    __isFragment: true,
                    children: [] as any[],
                    appendChild(c: any) {
                        frag.children.push(c);
                        return c;
                    },
                };
                return frag;
            },
            createTextNode: (text: string) => ({ tagName: '#TEXT', textContent: text, children: [] }),
            getElementById: () => null,
            body: createMockElement('body'),
        };
    });

    afterEach(() => {
        (globalThis as any).document = prevDocument;
    });

    it('cycles tactical minimap filters, displays contextual legend, and toggles ping armed banner', () => {
        const appliedFilters: MinimapFilterMode[] = [];
        let pingArmed = false;
        let quickSaves = 0;

        const host = createMockElement('div');
        const bar = new TacticalMinimapBar(
            {
                onFilterChange: (mode) => appliedFilters.push(mode),
                onTogglePingMode: () => {
                    pingArmed = !pingArmed;
                    return pingArmed;
                },
                onQuickSave: () => {
                    quickSaves++;
                },
            },
            host as any
        );

        const root = bar.getElement() as unknown as MockElement;
        expect(bar.getMode()).toBe('all');
        expect(findAll(root, e => e.classList.contains('tm-status-strip'))).toHaveLength(0);

        // Cycle through every filter mode and verify legend updates
        expect(bar.cycleFilter()).toBe('military');
        expect(appliedFilters[0]).toBe('military');
        let strips = findAll(root, e => e.classList.contains('tm-status-strip'));
        expect(strips).toHaveLength(1);
        expect(textOf(strips[0])).toContain('Armies');

        // Click Economy button directly
        const ecoBtn = findAll(root, e => e.dataset.filter === 'economy')[0];
        ecoBtn.click();
        expect(bar.getMode()).toBe('economy');
        strips = findAll(root, e => e.classList.contains('tm-status-strip'));
        expect(textOf(strips[0])).toContain('Gold');

        // Arm Ping mode and verify armed banner overrides legend
        const pingBtn = findAll(root, e => e.dataset.action === 'ping')[0];
        pingBtn.click();
        expect(bar.isPingArmed()).toBe(true);
        strips = findAll(root, e => e.classList.contains('is-ping-armed'));
        expect(strips).toHaveLength(1);

        // Click QuickSave
        const saveBtn = findAll(root, e => e.dataset.action === 'save')[0];
        saveBtn.click();
        expect(quickSaves).toBe(1);
        expect(MINIMAP_FILTER_OPTIONS).toHaveLength(5);
    });

    it('renders jumpable alert feed with header Jump/Clear, category tags, coalesced counts, and category-colored jumps', () => {
        const feed = new BattlefieldAlertFeed();
        feed.push({
            category: 'attack',
            title: 'Forces Under Attack',
            detail: 'West ridge',
            x: 150,
            y: 250,
            gameTimeSec: 30,
        });
        // Trigger throttled repeat to increment count -> ×2
        feed.push({
            category: 'attack',
            title: 'Forces Under Attack',
            x: 160,
            y: 260,
            gameTimeSec: 31,
        });
        feed.push({
            category: 'economy',
            title: 'Resource Reserve Alert',
            detail: 'Gold Mine running low (20%)',
            x: 620,
            y: 410,
            gameTimeSec: 32,
        });

        const focused: Array<{ x: number; y: number; category?: string }> = [];
        let jumpedLatest = 0;

        const alertFeedEl = createMockElement('div');
        const gameStub = {
            isPlaying: true,
            isAIVsAI: false,
            localPlayerIndex: 0,
            gameTime: 32,
            alerts: feed,
            keybinds: new KeybindManager(null),
            productionQueues: new Map(),
            inputManager: {
                getWorkerRoleBuckets: () => ({ gold: [], wood: [], stone: [], build: [], idle: [] }),
                cycleWorkerRole: () => {},
            },
            focusAlertLocation: (x: number, y: number, category?: string) => focused.push({ x, y, category }),
            jumpToLatestAlert: () => {
                jumpedLatest++;
                return true;
            },
        } as any;

        const hud = new MacroHUD(gameStub, {
            workerSplitEl: null,
            prodBarEl: null,
            alertFeedEl: alertFeedEl as any,
        });
        hud.update();

        expect(alertFeedEl.style.display).toBe('flex');
        const rows = findAll(alertFeedEl, e => e.classList.contains('bf-alert-item'));
        expect(rows).toHaveLength(2);

        // Verify explicit non-hue-only category tags & repeat counter
        const tags = findAll(alertFeedEl, e => e.classList.contains('bf-alert-tag')).map(e => e.textContent);
        expect(tags).toEqual([getAlertCategoryTag('economy'), getAlertCategoryTag('attack')]);
        expect(getAlertCategoryColor('economy')).toBe(0xf59e0b);
        expect(getAlertCategoryColor('objective')).toBe(0x38bdf8);

        const titles = findAll(alertFeedEl, e => e.classList.contains('bf-alert-title')).map(e => e.textContent);
        expect(titles[1]).toContain('×2');

        // Clicking an alert row focuses its world coordinates with its category
        const bodyBtns = findAll(alertFeedEl, e => e.classList.contains('bf-alert-btn'));
        bodyBtns[0].click();
        expect(focused[0]).toEqual({ x: 620, y: 410, category: 'economy' });

        // Clicking header Jump button triggers jumpToLatestAlert()
        const jumpBtn = findAll(alertFeedEl, e => e.dataset.action === 'jump-latest')[0];
        jumpBtn.click();
        expect(jumpedLatest).toBe(1);

        // Clicking header Clear button clears all alerts and hides feed
        const clearBtn = findAll(alertFeedEl, e => e.dataset.action === 'clear-all')[0];
        clearBtn.click();
        expect(feed.getActive(32)).toHaveLength(0);
        expect(alertFeedEl.style.display).toBe('none');
    });
});
