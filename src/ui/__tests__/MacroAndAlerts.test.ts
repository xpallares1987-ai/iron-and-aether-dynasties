import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { BattlefieldAlertFeed, formatAlertTimestamp } from '../../core/BattlefieldAlerts';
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
import { collectLocalProductionEntries, formatTrainableUnitLabel } from '../MacroHUD';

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
