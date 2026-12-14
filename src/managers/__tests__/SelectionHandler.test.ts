import { afterEach, describe, expect, it, vi } from 'vitest';
import { SelectionHandler } from '../SelectionHandler';
import { ComponentMask, Faction, Masks, Selected, Transform, UnitType } from '../../ecs/Components';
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
}

function makeHandler(localPlayerIndex: number) {
    vi.stubGlobal('window', { innerWidth: 800, innerHeight: 600 });
    const game = {
        localPlayerIndex,
        camera: { x: 0, y: 0, scale: 1 },
        activeCameraRig: { yaw: 0, tilt: 1 },
        selectionBox: { active: true, startX: 0, startY: 0, endX: 200, endY: 200 },
        worldToScreen: (x: number, y: number) => ({ x, y }),
        voice: { onUnitSelected: vi.fn() },
        audio: { playUnitSelectSound: vi.fn() },
    };
    return new SelectionHandler(game as unknown as Game);
}

afterEach(() => {
    for (const id of [HOST_UNIT, GUEST_UNIT, GUEST_PEER]) {
        Masks[id] = 0; Faction[id] = 0; UnitType[id] = 0; Selected[id] = 0;
    }
    vi.unstubAllGlobals();
});

describe('SelectionHandler local player', () => {
    it('box-selects the guest\'s own units, not the host\'s', () => {
        place(HOST_UNIT, 0, 0, 50, 50);
        place(GUEST_UNIT, 1, 0, 60, 60);
        makeHandler(1).selectUnitsInBox(false);
        expect(Selected[GUEST_UNIT]).toBe(1);
        expect(Selected[HOST_UNIT]).toBe(0);
    });

    it('box-selects faction 0 in solo / as host', () => {
        place(HOST_UNIT, 0, 0, 50, 50);
        place(GUEST_UNIT, 1, 0, 60, 60);
        makeHandler(0).selectUnitsInBox(false);
        expect(Selected[HOST_UNIT]).toBe(1);
        expect(Selected[GUEST_UNIT]).toBe(0);
    });

    it('double-click type selection uses the guest faction', () => {
        place(HOST_UNIT, 0, 2, 100, 100);
        place(GUEST_UNIT, 1, 2, 105, 100);
        place(GUEST_PEER, 1, 2, 150, 100);
        makeHandler(1).selectUnitsByTypeOnScreen(105, 100, false);
        expect(Selected[GUEST_UNIT]).toBe(1);
        expect(Selected[GUEST_PEER]).toBe(1);
        expect(Selected[HOST_UNIT]).toBe(0);
    });
});
