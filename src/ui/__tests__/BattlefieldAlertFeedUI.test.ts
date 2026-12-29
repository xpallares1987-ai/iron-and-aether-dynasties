import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
    BattlefieldAlertFeed,
    computeCenteredCameraPosition,
    getAlertRemainingFraction,
    getBattlefieldSectorLabel,
    matchesAlertFeedFilter,
    type BattlefieldAlert,
} from '../../core/BattlefieldAlerts';
import { BattlefieldAlertFeedUI } from '../BattlefieldAlertFeedUI';
import { GroundOrderPingStore } from '../../render/GroundOrderPings';

interface MockNode {
    tagName: string;
    className: string;
    textContent: string;
    title: string;
    type: string;
    dataset: Record<string, string>;
    style: Record<string, string>;
    attrs: Record<string, string>;
    children: MockNode[];
    listeners: Record<string, Array<(ev: any) => void>>;
    classList: {
        contains: (cls: string) => boolean;
        toggle: (cls: string, force?: boolean) => void;
    };
    setAttribute: (k: string, v: string) => void;
    getAttribute: (k: string) => string | undefined;
    appendChild: (child: any) => any;
    append: (...nodes: any[]) => void;
    replaceChildren: (...nodes: any[]) => void;
    addEventListener: (type: string, fn: (ev: any) => void) => void;
    click: () => void;
}

function createMockNode(tag: string): MockNode {
    const classes = new Set<string>();
    const node: MockNode = {
        tagName: tag.toUpperCase(),
        get className() {
            return Array.from(classes).join(' ');
        },
        set className(val: string) {
            classes.clear();
            for (const c of val.split(/\s+/).filter(Boolean)) classes.add(c);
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
            contains: (cls: string) => classes.has(cls),
            toggle: (cls: string, force?: boolean) => {
                const add = force !== undefined ? force : !classes.has(cls);
                if (add) classes.add(cls);
                else classes.delete(cls);
            },
        },
        setAttribute(k: string, v: string) {
            node.attrs[k] = v;
            if (k.startsWith('data-')) {
                const camel = k.slice(5).replace(/-([a-z])/g, (_, ch) => ch.toUpperCase());
                node.dataset[camel] = v;
            }
        },
        getAttribute(k: string) {
            return node.attrs[k];
        },
        appendChild(child: any) {
            if (child && child.__isFragment) {
                node.children.push(...child.children);
            } else if (child) {
                node.children.push(child);
            }
            return child;
        },
        append(...nodes: any[]) {
            for (const n of nodes) node.appendChild(n);
        },
        replaceChildren(...nodes: any[]) {
            node.children = [];
            for (const n of nodes) node.appendChild(n);
        },
        addEventListener(type: string, fn: (ev: any) => void) {
            if (!node.listeners[type]) node.listeners[type] = [];
            node.listeners[type].push(fn);
        },
        click() {
            for (const fn of node.listeners.click ?? []) {
                fn({ stopPropagation: () => {}, preventDefault: () => {} });
            }
        },
    };
    return node;
}

function queryAll(root: MockNode, pred: (n: MockNode) => boolean): MockNode[] {
    const out: MockNode[] = [];
    const visit = (n: MockNode) => {
        if (!n || n.tagName === '#TEXT') return;
        if (pred(n)) out.push(n);
        for (const c of n.children ?? []) {
            if (typeof c === 'object' && c) visit(c);
        }
    };
    visit(root);
    return out;
}

describe('BattlefieldAlertFeedUI component', () => {
    const prevDocument = (globalThis as any).document;

    beforeEach(() => {
        (globalThis as any).document = {
            createElement: (tag: string) => createMockNode(tag),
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
        };
    });

    afterEach(() => {
        (globalThis as any).document = prevDocument;
    });

    it('computes compass sector labels, remaining lifetime fractions, and category filters accurately', () => {
        expect(getBattlefieldSectorLabel(150, 120, 2000, 2000)).toBe('North-West Flank');
        expect(getBattlefieldSectorLabel(1000, 1000, 2000, 2000)).toBe('Center');
        expect(getBattlefieldSectorLabel(1850, 1750, 2000, 2000)).toBe('South-East Flank');
        expect(getBattlefieldSectorLabel(1000, 100, 2000, 2000)).toBe('North Flank');

        const feed = new BattlefieldAlertFeed();
        const atk = feed.push({ category: 'attack', title: 'Base Under Attack!', x: 200, y: 200, gameTimeSec: 10, lifetimeSec: 10 })!;
        const eco = feed.push({ category: 'economy', title: 'Gold Mine Low', x: 500, y: 500, gameTimeSec: 10, lifetimeSec: 10 })!;

        expect(getAlertRemainingFraction(atk, 10)).toBeCloseTo(1, 3);
        expect(getAlertRemainingFraction(atk, 15)).toBeCloseTo(0.5, 3);
        expect(getAlertRemainingFraction(atk, 25)).toBe(0);

        expect(matchesAlertFeedFilter(atk, 'combat')).toBe(true);
        expect(matchesAlertFeedFilter(atk, 'tactical')).toBe(false);
        expect(matchesAlertFeedFilter(eco, 'tactical')).toBe(true);
        expect(matchesAlertFeedFilter(eco, 'combat')).toBe(false);
    });

    it('handles click-to-jump centering, category filtering, collapse/expand, and in-place expiry progress updates', () => {
        const feed = new BattlefieldAlertFeed();
        feed.push({
            category: 'attack',
            title: 'Base Under Attack!',
            detail: 'Main Base · Click to jump',
            x: 320,
            y: 440,
            gameTimeSec: 40,
            lifetimeSec: 10,
        });
        feed.push({
            category: 'economy',
            title: 'Gold Mine Low',
            detail: '20% remaining',
            x: 920,
            y: 610,
            gameTimeSec: 41,
            lifetimeSec: 10,
        });

        const jumped: BattlefieldAlert[] = [];
        const dismissed: number[] = [];
        let jumpedLatest = 0;
        let cleared = 0;

        const container = createMockNode('div');
        const ui = new BattlefieldAlertFeedUI(container as any, {
            onJumpToAlert: (a) => jumped.push(a),
            onJumpLatest: () => { jumpedLatest++; },
            onDismissAlert: (id) => {
                dismissed.push(id);
                feed.dismiss(id);
            },
            onClearAll: () => {
                cleared++;
                feed.clear();
            },
        });

        const renderAt = (t: number) => {
            ui.render({
                alerts: feed.getActive(t),
                version: feed.getVersion(),
                gameTimeSec: t,
                hotkeyLabel: 'Backspace',
                visible: true,
            });
        };

        renderAt(42);

        // Header shows critical threat count & both alerts visible in 'all' filter
        const critBadge = queryAll(container, n => n.classList.contains('bf-alert-critical-count'));
        expect(critBadge).toHaveLength(1);
        expect(critBadge[0].textContent).toBe('1 CRIT');

        let rows = queryAll(container, n => n.classList.contains('bf-alert-item'));
        expect(rows).toHaveLength(2);

        // Fast-path progress update at t=45 updates scaleX in-place without rebuilding rows
        const fillBefore = queryAll(container, n => n.classList.contains('bf-alert-progress-fill'))[1];
        renderAt(45);
        expect(fillBefore.style.transform).toBe('scaleX(0.500)');

        // Click the enemy attack row -> instantly fires onJumpToAlert and marks row focused
        const attackRow = queryAll(container, n => n.dataset.category === 'attack')[0];
        const attackBtn = queryAll(attackRow, n => n.classList.contains('bf-alert-btn'))[0];
        attackBtn.click();

        expect(jumped).toHaveLength(1);
        expect(jumped[0].x).toBe(320);
        expect(jumped[0].y).toBe(440);
        expect(ui.getLastFocusedAlertId()).toBe(jumped[0].id);
        expect(queryAll(container, n => n.classList.contains('is-focused'))).toHaveLength(1);

        // Filter to Combat -> only attack alert remains visible
        const combatTab = queryAll(container, n => n.dataset.alertFilter === 'combat')[0];
        combatTab.click();
        rows = queryAll(container, n => n.classList.contains('bf-alert-item'));
        expect(rows).toHaveLength(1);
        expect(rows[0].dataset.category).toBe('attack');

        // Collapse feed -> hides alert rows & tabs while preserving header Jump button
        const collapseBtn = queryAll(container, n => n.dataset.action === 'toggle-collapse')[0];
        collapseBtn.click();
        expect(ui.isCollapsed()).toBe(true);
        expect(queryAll(container, n => n.classList.contains('bf-alert-item'))).toHaveLength(0);

        const jumpBtn = queryAll(container, n => n.dataset.action === 'jump-latest')[0];
        jumpBtn.click();
        expect(jumpedLatest).toBe(1);

        // Expand and dismiss individual alert, then Clear All
        queryAll(container, n => n.dataset.action === 'toggle-collapse')[0].click();
        queryAll(container, n => n.classList.contains('bf-alert-dismiss'))[0].click();
        expect(dismissed).toHaveLength(1);

        queryAll(container, n => n.dataset.action === 'clear-all')[0].click();
        expect(cleared).toBe(1);
    });

    it('centers camera coordinates accurately with map bounds clamping and spawns a ground spotlight ping', () => {
        const centered = computeCenteredCameraPosition(400, 600, 1.5, 1000, 800, 2000, 2000);
        // (-400 * 1.5 + 500 = -100, -600 * 1.5 + 400 = -500)
        expect(centered).toEqual({
            x: -100,
            y: -500,
            clampedWorldX: 400,
            clampedWorldY: 600,
        });

        // Out-of-bounds alert coordinates clamp cleanly to map boundaries [0..2000]
        const clamped = computeCenteredCameraPosition(9999, -500, 1.5, 1000, 800, 2000, 2000);
        expect(clamped).toEqual({
            x: -2000 * 1.5 + 500,
            y: 400,
            clampedWorldX: 2000,
            clampedWorldY: 0,
        });

        const pings = new GroundOrderPingStore();
        pings.spawn(centered.clampedWorldX, centered.clampedWorldY, 'attackMove');
        expect(pings.getActive()).toHaveLength(1);
        expect(pings.getActive()[0]).toMatchObject({ x: 400, y: 600, kind: 'attackMove' });
    });
});
