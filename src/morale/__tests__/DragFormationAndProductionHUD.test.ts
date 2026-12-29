import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
    DRAG_FORMATION_THRESHOLD_PX,
    computeDragFormationPreview,
    detectDominantFormation,
    getFormationPreviewColor,
    type DragFormationState,
} from '../DragFormation';
import {
    ProductionQueueHUD,
    collectIdleProducerBuildings,
    collectLocalProductionEntries,
} from '../../ui/hud/ProductionQueueHUD';
import {
    ActiveEntities,
    Combat,
    ComponentMask,
    ConstructionProgress,
    Faction,
    Masks,
    Transform,
    UnitType,
} from '../../ecs/Components';
import { isNetworkCommand } from '../../network/PacketGuard';

interface MockElement {
    tagName: string;
    className: string;
    textContent: string;
    title: string;
    type: string;
    src: string;
    alt: string;
    tabIndex: number;
    dataset: Record<string, string>;
    style: Record<string, string>;
    attrs: Record<string, string>;
    children: MockElement[];
    listeners: Record<string, Array<(ev: any) => void>>;
    setAttribute: (k: string, v: string) => void;
    appendChild: (child: any) => any;
    append: (...nodes: any[]) => void;
    replaceChildren: (...nodes: any[]) => void;
    addEventListener: (type: string, fn: (ev: any) => void) => void;
    dispatch: (type: string, ev?: any) => void;
}

function createMockElement(tag: string): MockElement {
    const el: MockElement = {
        tagName: tag.toUpperCase(),
        className: '',
        textContent: '',
        title: '',
        type: '',
        src: '',
        alt: '',
        tabIndex: 0,
        dataset: {},
        style: {},
        attrs: {},
        children: [],
        listeners: {},
        setAttribute(k: string, v: string) {
            el.attrs[k] = v;
        },
        appendChild(child: any) {
            if (child && child.__isFragment) el.children.push(...child.children);
            else if (child) el.children.push(child);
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
        dispatch(type: string, ev: any = {}) {
            const eventObj = {
                stopped: false,
                defaultPrevented: false,
                stopPropagation() {
                    this.stopped = true;
                },
                preventDefault() {
                    this.defaultPrevented = true;
                },
                ...ev,
            };
            for (const fn of el.listeners[type] ?? []) fn(eventObj);
        },
    };
    return el;
}

function findAll(root: MockElement, pred: (e: MockElement) => boolean): MockElement[] {
    const out: MockElement[] = [];
    const visit = (node: MockElement) => {
        if (!node) return;
        if (pred(node)) out.push(node);
        for (const child of node.children ?? []) {
            if (typeof child === 'object' && child) visit(child);
        }
    };
    visit(root);
    return out;
}

describe('DragFormation tactical orientation & ghost slot previews', () => {
    it('activates only above DRAG_FORMATION_THRESHOLD_PX and computes rotated slots', () => {
        const baseState: DragFormationState = {
            active: true,
            anchorX: 400,
            anchorY: 300,
            currentX: 410,
            currentY: 305,
            queue: false,
            isAttackMove: false,
            entityIds: [1, 2, 3, 4],
        };

        const shortDrag = computeDragFormationPreview(baseState, () => 0, () => 0);
        expect(shortDrag.dragDistance).toBeLessThan(DRAG_FORMATION_THRESHOLD_PX);
        expect(shortDrag.isDragged).toBe(false);
        expect(shortDrag.slots).toHaveLength(0);

        const eastDrag = computeDragFormationPreview(
            { ...baseState, currentX: 520, currentY: 300 },
            () => 0,
            () => 0,
        );
        expect(eastDrag.isDragged).toBe(true);
        expect(eastDrag.facingAngle).toBeCloseTo(0, 5);
        expect(eastDrag.slots).toHaveLength(4);
        expect(eastDrag.formationName).toBe('Standard Line');

        const southDrag = computeDragFormationPreview(
            { ...baseState, currentX: 400, currentY: 420 },
            () => 0,
            () => 0,
        );
        expect(southDrag.facingAngle).toBeCloseTo(Math.PI / 2, 5);
        // Rotating a Line formation by 90° spreads units along X instead of Y
        const eastYSpan = Math.max(...eastDrag.slots.map((s) => s.y)) - Math.min(...eastDrag.slots.map((s) => s.y));
        const southXSpan = Math.max(...southDrag.slots.map((s) => s.x)) - Math.min(...southDrag.slots.map((s) => s.x));
        expect(eastYSpan).toBeGreaterThan(20);
        expect(southXSpan).toBeGreaterThan(20);
    });

    it('detects dominant formation, switches preview tint for attack-move, and passes PacketGuard with facingAngle', () => {
        const formationByUnit: Record<number, number> = { 1: 3, 2: 3, 3: 1 };
        expect(detectDominantFormation([1, 2, 3], (id) => formationByUnit[id] ?? 0)).toBe(3);
        expect(getFormationPreviewColor(3)).toBe(0x22d3ee);

        const attackPreview = computeDragFormationPreview(
            {
                active: true,
                anchorX: 100,
                anchorY: 100,
                currentX: 200,
                currentY: 100,
                queue: false,
                isAttackMove: true,
                entityIds: [1, 2, 3],
            },
            (id) => formationByUnit[id] ?? 0,
            () => 0,
        );
        expect(attackPreview.formationColor).toBe(0xf43f5e);
        expect(attackPreview.dominantFormation).toBe(3);

        // Lockstep NetworkCommand accepts optional facingAngle cleanly
        expect(
            isNetworkCommand({
                type: 'MOVE',
                playerIndex: 0,
                entityIds: [1, 2, 3],
                targetX: 100,
                targetY: 100,
                facingAngle: 1.57,
                timestamp: 1000,
            }),
        ).toBe(true);
        expect(
            isNetworkCommand({
                type: 'MOVE',
                playerIndex: 0,
                entityIds: [1],
                targetX: 100,
                targetY: 100,
                facingAngle: 'invalid',
                timestamp: 1000,
            }),
        ).toBe(false);
    });
});

describe('ProductionQueueHUD & Idle Producer Discovery', () => {
    const prevDocument = (globalThis as any).document;
    const createdIds: number[] = [];

    const registerBuilding = (id: number, faction: number, type: number, x: number, y: number, underConst = 0) => {
        createdIds.push(id);
        ActiveEntities.add(id);
        Masks[id] = ComponentMask.Transform | ComponentMask.Faction | ComponentMask.Combat;
        Faction[id] = faction;
        UnitType[id] = type;
        Combat.hp[id] = 600;
        Transform.x[id] = x;
        Transform.y[id] = y;
        ConstructionProgress[id] = underConst;
    };

    beforeEach(() => {
        Masks.fill(0);
        Faction.fill(0);
        UnitType.fill(0);
        Combat.hp.fill(0);
        ConstructionProgress.fill(0);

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
        };
    });

    afterEach(() => {
        for (const id of createdIds) ActiveEntities.remove(id);
        createdIds.length = 0;
        (globalThis as any).document = prevDocument;
    });

    it('renders multi-building queues, queue pips, × cancel, right-click cancel, and IDLE producer cycling', () => {
        registerBuilding(30, 0, 7, 240, 320, 0); // Active Barracks
        registerBuilding(31, 0, 5, 120, 140, 0); // Idle Base
        registerBuilding(32, 0, 7, 460, 510, 0); // Idle Barracks
        registerBuilding(33, 0, 7, 500, 520, 35); // Under construction (excluded)
        registerBuilding(34, 1, 7, 900, 900, 0); // Enemy Barracks (excluded)

        const queues = new Map<number, any[]>([
            [
                30,
                [
                    { unitName: 'Fighter', progress: 4, trainTime: 10, faction: 0 },
                    { unitName: 'Archer', progress: 0, trainTime: 8, faction: 0 },
                    { unitName: 'Knight', progress: 0, trainTime: 14, faction: 0 },
                ],
            ],
        ]);

        const source = { localPlayerIndex: 0, productionQueues: queues };
        const entries = collectLocalProductionEntries(source);
        const idle = collectIdleProducerBuildings(source);

        expect(entries).toHaveLength(1);
        expect(entries[0].queuedCount).toBe(3);
        expect(idle.map((b) => b.buildingId)).toEqual([31, 32]);

        const focused: Array<{ id: number; x: number; y: number }> = [];
        const cancelled: Array<{ id: number; slot: number }> = [];
        const root = createMockElement('div');
        const hud = new ProductionQueueHUD(root as any, {
            onFocusBuilding: (id, x, y) => focused.push({ id, x, y }),
            onCancelSlot: (id, slot) => cancelled.push({ id, slot }),
        });

        hud.render(entries, idle);
        expect(root.style.display).toBe('flex');

        // Multi-slot queue pips rendered
        const pips = findAll(root, (e) => e.className === 'prod-card-pips');
        expect(pips).toHaveLength(1);
        expect(pips[0].children).toHaveLength(3);

        // Clicking × cancel button fires onCancelSlot without focusing building
        const cancelBtn = findAll(root, (e) => e.className === 'prod-card-cancel')[0];
        cancelBtn.dispatch('click');
        expect(cancelled).toEqual([{ id: 30, slot: 0 }]);
        expect(focused).toHaveLength(0);

        // Right-clicking card fires onCancelSlot
        const card = findAll(root, (e) => e.className === 'prod-card')[0];
        card.dispatch('contextmenu');
        expect(cancelled).toHaveLength(2);

        // Left-clicking card focuses the building
        card.dispatch('click');
        expect(focused[0]).toEqual({ id: 30, x: 240, y: 320 });

        // Clicking IDLE button cycles through idle buildings (31 -> 32 -> 31)
        const idleBtn = findAll(root, (e) => e.className === 'prod-idle-btn')[0];
        expect(idleBtn.textContent).toBe('IDLE 2');
        idleBtn.dispatch('click');
        idleBtn.dispatch('click');
        idleBtn.dispatch('click');
        expect(focused.slice(1).map((f) => f.id)).toEqual([31, 32, 31]);

        // Hide clears root and hides container
        hud.hide();
        expect(root.style.display).toBe('none');
        expect(root.children).toHaveLength(0);
    });
});
