import { afterEach, describe, expect, it, vi } from 'vitest';
import { SelectionHandler, cycleSubgroup, resolveActiveSubgroup } from '../SelectionHandler';
import { ActiveEntities, ComponentMask, Faction, Masks, Selected, Transform, UnitType } from '../../ecs/Components';
import type { Game } from '../../Game';

const HOST_UNIT = 30;
const GUEST_UNIT = 31;
const GUEST_PEER = 32;

function place(id: number, faction: number, type: number, x: number, y: number) {
    Masks[id] = ComponentMask.Transform | ComponentMask.Selected | ComponentMask.Faction | ComponentMask.UnitType;
    Faction[id] = faction;
    UnitType[id] = type;
    Transform.x[id] = x;
    Transform.y[id] = y;
    Selected[id] = 0;
    ActiveEntities.add(id);
}

function makeHandler(localPlayerIndex: number) {
    vi.stubGlobal('window', { innerWidth: 800, innerHeight: 600 });
    const game = {
        localPlayerIndex,
        activeSubgroupType: null as number | null,
        camera: { x: 0, y: 0, scale: 1 },
        activeCameraRig: { yaw: 0, tilt: 1 },
        selectionBox: { active: true, startX: 0, startY: 0, endX: 200, endY: 200 },
        worldToScreen: (x: number, y: number) => ({ x, y }),
        voice: { onUnitSelected: vi.fn() },
        audio: { playUnitSelectSound: vi.fn() },
    };
    return { handler: new SelectionHandler(game as unknown as Game), game };
}

afterEach(() => {
    for (const id of [HOST_UNIT, GUEST_UNIT, GUEST_PEER]) {
        ActiveEntities.remove(id);
        Masks[id] = 0; Faction[id] = 0; UnitType[id] = 0; Selected[id] = 0;
    }
    vi.unstubAllGlobals();
});

describe('SelectionHandler local player', () => {
    it('box-selects the guest\'s own units, not the host\'s', () => {
        place(HOST_UNIT, 0, 0, 50, 50);
        place(GUEST_UNIT, 1, 0, 60, 60);
        makeHandler(1).handler.selectUnitsInBox(false);
        expect(Selected[GUEST_UNIT]).toBe(1);
        expect(Selected[HOST_UNIT]).toBe(0);
    });

    it('box-selects faction 0 in solo / as host', () => {
        place(HOST_UNIT, 0, 0, 50, 50);
        place(GUEST_UNIT, 1, 0, 60, 60);
        makeHandler(0).handler.selectUnitsInBox(false);
        expect(Selected[HOST_UNIT]).toBe(1);
        expect(Selected[GUEST_UNIT]).toBe(0);
    });

    it('double-click type selection uses the guest faction', () => {
        place(HOST_UNIT, 0, 2, 100, 100);
        place(GUEST_UNIT, 1, 2, 105, 100);
        place(GUEST_PEER, 1, 2, 150, 100);
        makeHandler(1).handler.selectUnitsByTypeOnScreen(105, 100, false);
        expect(Selected[GUEST_UNIT]).toBe(1);
        expect(Selected[GUEST_PEER]).toBe(1);
        expect(Selected[HOST_UNIT]).toBe(0);
    });

    it('clears activeSubgroupType when clearing selection', () => {
        const { handler, game } = makeHandler(0);
        game.activeSubgroupType = 2;
        handler.clearSelection();
        expect(game.activeSubgroupType).toBeNull();
    });
});

describe('Sub-selection cycling (Tab / Shift+Tab)', () => {
    it('defaults to the most abundant unit type, tie-broken by lowest id', () => {
        expect(resolveActiveSubgroup([2, 0, 2, 6], null)).toBe(2);
        expect(resolveActiveSubgroup([6, 2, 0], null)).toBe(0);
        expect(resolveActiveSubgroup([], null)).toBeNull();
    });

    it('keeps the current subgroup while it remains in the selection, and falls back when lost', () => {
        expect(resolveActiveSubgroup([0, 2, 6], 6)).toBe(6);
        expect(resolveActiveSubgroup([0, 2, 2], 6)).toBe(2);
    });

    it('cycles forward with Tab and wraps across all unique types without mutating selection', () => {
        const selection = [6, 0, 2, 2];
        const first = resolveActiveSubgroup(selection, null); // 2 (most abundant)
        expect(first).toBe(2);
        const second = cycleSubgroup(selection, first, false); // sorted unique [0, 2, 6] -> 6
        expect(second).toBe(6);
        const third = cycleSubgroup(selection, second, false); // wraps -> 0
        expect(third).toBe(0);
        const fourth = cycleSubgroup(selection, third, false); // -> 2
        expect(fourth).toBe(2);
        expect(selection).toEqual([6, 0, 2, 2]);
    });

    it('cycles backward with Shift+Tab and wraps cleanly', () => {
        const selection = [6, 0, 2];
        expect(cycleSubgroup(selection, 0, true)).toBe(6);
        expect(cycleSubgroup(selection, 6, true)).toBe(2);
        expect(cycleSubgroup(selection, 2, true)).toBe(0);
    });
});
