import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { workerSystem } from '../systems/WorkerSystem';
import {
    ActiveEntities, Masks, ComponentMask, Transform, UnitType, Faction, Combat, WorkerState, WorkerTargetEntity,
    ConstructionProgress, ConstructionTime, ConstructionAutoBuild, GarrisonedIn, Selected, Render,
} from '../Components';
import { resetEntityColumns } from '../componentColumns';
import { beginConstruction } from '../../economy/Construction';

/** Callable, infinitely chainable stub so unrelated ctx services are harmless no-ops. */
function stub(): any {
    const fn = () => stub();
    return new Proxy(fn, { get: (_t, p) => (p === Symbol.toPrimitive ? () => 0 : stub()) });
}

function makeCtx(dt: number): any {
    const known: Record<string, unknown> = {
        dt, playerFaction: 'Humans', aiFaction: 'Orcs',
        resourceNodes: [], treeNodes: [], stoneNodes: [],
    };
    return new Proxy(known, { get: (t, p: string) => (p in t ? t[p] : stub()) });
}

const SITE = 9100;
const WORKERS = [9101, 9102, 9103];

function registerActive(id: number): void {
    if (ActiveEntities.indices[id] === -1) {
        const idx = ActiveEntities.count++;
        ActiveEntities.dense[idx] = id;
        ActiveEntities.indices[id] = idx;
    }
}

function clearActive(): void {
    for (const id of [SITE, ...WORKERS]) {
        ActiveEntities.indices[id] = -1;
    }
    ActiveEntities.count = 0;
}

function spawnSite(seconds: number, autoBuild = false): void {
    Masks[SITE] = ComponentMask.Transform | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType;
    registerActive(SITE);
    Transform.x[SITE] = 500; Transform.y[SITE] = 500;
    UnitType[SITE] = 7; Faction[SITE] = 0; Render.radius[SITE] = 25;
    Combat.maxHp[SITE] = 1000; Combat.hp[SITE] = 1000;
    beginConstruction(SITE, seconds, autoBuild);
}

function spawnWorker(id: number, x: number): void {
    Masks[id] = ComponentMask.Transform | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType;
    registerActive(id);
    Transform.x[id] = x; Transform.y[id] = 500;
    UnitType[id] = 1; Faction[id] = 0; Combat.hp[id] = 50; Selected[id] = 1;
    WorkerState[id] = 6; WorkerTargetEntity[id] = SITE;
}

describe('progressive construction', () => {
    beforeAll(() => {
        (globalThis as any).window ??= { innerWidth: 800, innerHeight: 600 };
    });
    beforeEach(() => { clearActive(); [SITE, ...WORKERS].forEach(resetEntityColumns); });
    afterEach(() => { clearActive(); [SITE, ...WORKERS].forEach(id => { Masks[id] = 0; resetEntityColumns(id); }); });

    it('a worker-race site is placed half-built with matching hit points', () => {
        spawnSite(100);
        expect(ConstructionProgress[SITE]).toBe(50);
        expect(ConstructionTime[SITE]).toBe(100);
        expect(Combat.hp[SITE]).toBe(500);
    });

    it('a worker-race site does not progress without builders inside', () => {
        spawnSite(100);
        workerSystem(makeCtx(1));
        expect(ConstructionProgress[SITE]).toBe(50);
    });

    it('a worker in range moves inside, is deselected, and builds', () => {
        spawnSite(100);
        spawnWorker(WORKERS[0], 540);
        workerSystem(makeCtx(1));
        expect(GarrisonedIn[WORKERS[0]]).toBe(SITE);
        expect(Selected[WORKERS[0]]).toBe(0);
        expect(ConstructionProgress[SITE]).toBeCloseTo(51, 4);
        expect(Combat.hp[SITE]).toBeCloseTo(510, 3);
    });

    it('a worker out of range is not housed and does not build yet', () => {
        spawnSite(100);
        spawnWorker(WORKERS[0], 700);
        workerSystem(makeCtx(1));
        expect(GarrisonedIn[WORKERS[0]]).toBe(-1);
        expect(ConstructionProgress[SITE]).toBe(50);
    });

    it('three builders build faster than one', () => {
        spawnSite(100);
        WORKERS.forEach(w => spawnWorker(w, 520));
        workerSystem(makeCtx(1));
        expect(ConstructionProgress[SITE]).toBeCloseTo(50 + 2.44, 3);
    });

    it('on completion the site is finished and its builders come out idle', () => {
        spawnSite(10);
        WORKERS.forEach(w => spawnWorker(w, 520));
        for (let t = 0; t < 10; t++) workerSystem(makeCtx(1));
        expect(ConstructionProgress[SITE]).toBe(0);
        expect(Combat.hp[SITE]).toBeCloseTo(1000, 3);
        for (const w of WORKERS) {
            expect(GarrisonedIn[w]).toBe(-1);
            expect(WorkerState[w]).toBe(0);
            expect(WorkerTargetEntity[w]).toBe(-1);
            expect(Math.hypot(Transform.x[w] - 500, Transform.y[w] - 500)).toBeGreaterThan(30);
        }
    });

    it('a housed builder is released when its site is destroyed', () => {
        spawnSite(100);
        spawnWorker(WORKERS[0], 520);
        workerSystem(makeCtx(1));
        Masks[SITE] = 0; // destroyed
        workerSystem(makeCtx(1));
        expect(GarrisonedIn[WORKERS[0]]).toBe(-1);
        expect(WorkerState[WORKERS[0]]).toBe(0);
    });

    it('an auto-building site (AI, Undead, Night Elves) rises from its foundation alone', () => {
        spawnSite(100, true);
        expect(ConstructionProgress[SITE]).toBe(1);
        expect(ConstructionAutoBuild[SITE]).toBe(1);
        workerSystem(makeCtx(1));
        expect(ConstructionProgress[SITE]).toBeCloseTo(2, 4);
    });
});
