import { afterEach, describe, expect, it, vi } from 'vitest';
import { ControlGroupHandler } from '../ControlGroupHandler';
import {
    ActiveEntities,
    Combat,
    ComponentMask,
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
import type { Game } from '../../Game';

const CREATED_IDS: number[] = [];

function spawnTestUnit(
    id: number,
    opts: {
        faction?: number;
        type?: number;
        x?: number;
        y?: number;
        hp?: number;
        selected?: number;
        workerState?: number;
        vx?: number;
        vy?: number;
        patrol?: number;
        squad?: number;
        garrisonedIn?: number;
    } = {},
) {
    CREATED_IDS.push(id);
    Masks[id] =
        ComponentMask.Transform |
        ComponentMask.Combat |
        ComponentMask.Selected |
        ComponentMask.Faction |
        ComponentMask.UnitType |
        ComponentMask.Velocity;
    Faction[id] = opts.faction ?? 0;
    UnitType[id] = opts.type ?? 0;
    Transform.x[id] = opts.x ?? 100;
    Transform.y[id] = opts.y ?? 100;
    Combat.hp[id] = opts.hp ?? 100;
    Combat.maxHp[id] = 100;
    Selected[id] = opts.selected ?? 0;
    WorkerState[id] = opts.workerState ?? 0;
    Velocity.x[id] = opts.vx ?? 0;
    Velocity.y[id] = opts.vy ?? 0;
    Patrol.active[id] = opts.patrol ?? 0;
    Squad[id] = opts.squad ?? -1;
    GarrisonedIn[id] = opts.garrisonedIn ?? -1;
    ActiveEntities.add(id);
}

function makeHandler(localPlayerIndex = 0) {
    const panCameraToWorld = vi.fn();
    const game = {
        localPlayerIndex,
        panCameraToWorld,
        requestUngarrisonSelected: vi.fn(),
    };
    return { handler: new ControlGroupHandler(game as unknown as Game), panCameraToWorld };
}

afterEach(() => {
    for (const id of CREATED_IDS) {
        ActiveEntities.remove(id);
        Masks[id] = 0;
        Faction[id] = 0;
        UnitType[id] = 0;
        Transform.x[id] = 0;
        Transform.y[id] = 0;
        Combat.hp[id] = 0;
        Selected[id] = 0;
        WorkerState[id] = 0;
        Velocity.x[id] = 0;
        Velocity.y[id] = 0;
        Patrol.active[id] = 0;
        Squad[id] = -1;
        GarrisonedIn[id] = -1;
    }
    CREATED_IDS.length = 0;
});

describe('ControlGroupHandler', () => {
    it('assigns local selected units, filters dead/enemy members, and supports Shift+select', () => {
        spawnTestUnit(60, { faction: 0, type: 0, x: 100, y: 200, selected: 1 });
        spawnTestUnit(61, { faction: 0, type: 2, x: 300, y: 400, selected: 1 });
        spawnTestUnit(62, { faction: 1, type: 0, x: 500, y: 500, selected: 1 });
        spawnTestUnit(63, { faction: 0, type: 0, x: 150, y: 150, selected: 0 });

        const { handler } = makeHandler(0);
        handler.assignControlGroup(1);
        expect(handler.getAliveMembers(1)).toEqual([60, 61]);

        // Kill unit 61 — getAliveMembers should drop it and selectControlGroup should not re-select it
        Combat.hp[61] = 0;
        Selected[61] = 0;
        expect(handler.getAliveMembers(1)).toEqual([60]);

        // Select unit 63, then Shift+select group 1 to union them
        Selected[60] = 0;
        Selected[63] = 1;
        handler.selectControlGroup(1, true, 1000);
        expect(Selected[63]).toBe(1);
        expect(Selected[60]).toBe(1);
        expect(Selected[61]).toBe(0);
    });

    it('centers the camera on the group centroid on double-tap within 350ms', () => {
        spawnTestUnit(70, { faction: 0, type: 0, x: 200, y: 100, selected: 1 });
        spawnTestUnit(71, { faction: 0, type: 0, x: 400, y: 300, selected: 1 });

        const { handler, panCameraToWorld } = makeHandler(0);
        handler.assignControlGroup(2);

        handler.selectControlGroup(2, false, 1000);
        expect(panCameraToWorld).not.toHaveBeenCalled();

        // Second tap 200ms later triggers camera center on (300, 200)
        handler.selectControlGroup(2, false, 1200);
        expect(panCameraToWorld).toHaveBeenCalledTimes(1);
        expect(panCameraToWorld).toHaveBeenCalledWith(300, 200);

        // Tap much later (>350ms) should not pan
        handler.selectControlGroup(2, false, 2000);
        expect(panCameraToWorld).toHaveBeenCalledTimes(1);
    });

    it('finds idle workers, excludes busy/moving/garrisoned workers, and cycles with camera pan', () => {
        spawnTestUnit(80, { faction: 0, type: 1, x: 120, y: 240, workerState: 0 }); // idle
        spawnTestUnit(81, { faction: 0, type: 1, x: 480, y: 360, workerState: 0 }); // idle
        spawnTestUnit(82, { faction: 0, type: 1, x: 500, y: 500, workerState: 2 }); // harvesting
        spawnTestUnit(83, { faction: 0, type: 1, x: 600, y: 600, vx: 30, vy: 0 });  // moving
        spawnTestUnit(84, { faction: 0, type: 1, x: 700, y: 700, garrisonedIn: 5 }); // garrisoned
        spawnTestUnit(85, { faction: 1, type: 1, x: 800, y: 800, workerState: 0 }); // enemy

        const { handler, panCameraToWorld } = makeHandler(0);
        expect(handler.getIdleWorkers()).toEqual([80, 81]);

        const first = handler.cycleIdleWorker(false);
        expect(first).toBe(80);
        expect(Selected[80]).toBe(1);
        expect(Selected[81]).toBe(0);
        expect(panCameraToWorld).toHaveBeenLastCalledWith(120, 240);

        const second = handler.cycleIdleWorker(false);
        expect(second).toBe(81);
        expect(Selected[80]).toBe(0);
        expect(Selected[81]).toBe(1);
        expect(panCameraToWorld).toHaveBeenLastCalledWith(480, 360);

        // Wraps back to 80
        const third = handler.cycleIdleWorker(false);
        expect(third).toBe(80);
    });

    it('selects idle combat units while ignoring workers, buildings, and patrolling units', () => {
        spawnTestUnit(90, { faction: 0, type: 0, x: 100, y: 100 }); // idle fighter
        spawnTestUnit(91, { faction: 0, type: 2, x: 300, y: 500 }); // idle archer
        spawnTestUnit(92, { faction: 0, type: 1, x: 200, y: 200 }); // worker (excluded)
        spawnTestUnit(93, { faction: 0, type: 5, x: 400, y: 400 }); // town hall building (excluded)
        spawnTestUnit(94, { faction: 0, type: 0, x: 500, y: 500, patrol: 1 }); // patrolling (excluded)

        const { handler, panCameraToWorld } = makeHandler(0);
        expect(handler.getIdleCombatUnits()).toEqual([90, 91]);

        const count = handler.selectIdleArmy(false);
        expect(count).toBe(2);
        expect(Selected[90]).toBe(1);
        expect(Selected[91]).toBe(1);
        expect(Selected[92]).toBe(0);
        expect(Selected[93]).toBe(0);
        expect(Selected[94]).toBe(0);
        expect(panCameraToWorld).toHaveBeenCalledWith(200, 300);
    });
});
