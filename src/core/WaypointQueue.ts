/**
 * Deterministic per-match waypoint queue and production-building rally point store.
 *
 * Stored in plain Maps keyed by ECS entity index so it stays zero-overhead when
 * idle, resets cleanly on new matches, and cleans up entries immediately when
 * an entity dies or is destroyed.
 */

export type WaypointKind = 'move' | 'attackMove' | 'patrol';

export interface QueuedWaypoint {
    kind: WaypointKind;
    x: number;
    y: number;
}

export interface RallyPoint {
    x: number;
    y: number;
}

export const MAX_WAYPOINTS_PER_ENTITY = 16;

export class WaypointManager {
    private activeOrders = new Map<number, QueuedWaypoint>();
    private queues = new Map<number, QueuedWaypoint[]>();
    private rallyPoints = new Map<number, RallyPoint>();

    public reset(): void {
        this.activeOrders.clear();
        this.queues.clear();
        this.rallyPoints.clear();
    }

    public onEntityDestroyed(entityId: number): void {
        this.activeOrders.delete(entityId);
        this.queues.delete(entityId);
        this.rallyPoints.delete(entityId);
    }

    public setActiveOrder(entityId: number, kind: WaypointKind, x: number, y: number): void {
        this.activeOrders.set(entityId, { kind, x, y });
    }

    public getActiveOrder(entityId: number): QueuedWaypoint | undefined {
        return this.activeOrders.get(entityId);
    }

    public clearActiveOrder(entityId: number): void {
        this.activeOrders.delete(entityId);
    }

    public enqueue(entityId: number, waypoint: QueuedWaypoint): boolean {
        let q = this.queues.get(entityId);
        if (!q) {
            q = [];
            this.queues.set(entityId, q);
        }
        if (q.length >= MAX_WAYPOINTS_PER_ENTITY) return false;
        q.push({ kind: waypoint.kind, x: waypoint.x, y: waypoint.y });
        return true;
    }

    public peek(entityId: number): QueuedWaypoint | undefined {
        const q = this.queues.get(entityId);
        return q && q.length > 0 ? q[0] : undefined;
    }

    public shift(entityId: number): QueuedWaypoint | undefined {
        const q = this.queues.get(entityId);
        if (!q || q.length === 0) return undefined;
        const next = q.shift()!;
        if (q.length === 0) this.queues.delete(entityId);
        return next;
    }

    public getQueue(entityId: number): readonly QueuedWaypoint[] {
        return this.queues.get(entityId) ?? EMPTY_QUEUE;
    }

    public hasQueued(entityId: number): boolean {
        const q = this.queues.get(entityId);
        return !!q && q.length > 0;
    }

    public clearQueue(entityId: number): void {
        this.queues.delete(entityId);
    }

    public clearEntityOrders(entityId: number): void {
        this.activeOrders.delete(entityId);
        this.queues.delete(entityId);
    }

    public setRallyPoint(buildingId: number, x: number, y: number): void {
        this.rallyPoints.set(buildingId, { x, y });
    }

    public getRallyPoint(buildingId: number): RallyPoint | undefined {
        return this.rallyPoints.get(buildingId);
    }

    public clearRallyPoint(buildingId: number): void {
        this.rallyPoints.delete(buildingId);
    }

    public getAllRallyPoints(): ReadonlyMap<number, RallyPoint> {
        return this.rallyPoints;
    }
}

const EMPTY_QUEUE: readonly QueuedWaypoint[] = Object.freeze([]);
