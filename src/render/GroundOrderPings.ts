/**
 * Battlefield Ground Order Pings & Tactical Rally/Waypoint Visual Helpers.
 *
 * Pure data + geometry helpers rendered by RenderSystem on the selection overlay
 * layer so every local right-click move, attack-move, patrol, gather, and rally
 * command emits crisp, high-readability ground feedback without polluting ECS.
 */

export type OrderPingKind = 'move' | 'attackMove' | 'patrol' | 'rally' | 'gather';

export interface GroundOrderPing {
    x: number;
    y: number;
    kind: OrderPingKind;
    age: number;
    duration: number;
}

export interface OrderPingPalette {
    primary: number;
    accent: number;
    duration: number;
    maxRadius: number;
}

export type RallyTargetKind = 'gold' | 'wood' | 'stone' | 'ground';

export interface PathChevron {
    x: number;
    y: number;
    angle: number;
}

const MAX_ACTIVE_PINGS = 24;

export function getOrderPingPalette(kind: OrderPingKind): OrderPingPalette {
    switch (kind) {
        case 'attackMove':
            return { primary: 0xf43f5e, accent: 0xfecdd3, duration: 0.58, maxRadius: 28 };
        case 'patrol':
            return { primary: 0x22d3ee, accent: 0xcffafe, duration: 0.62, maxRadius: 26 };
        case 'rally':
            return { primary: 0xf59e0b, accent: 0xfef3c7, duration: 0.72, maxRadius: 30 };
        case 'gather':
            return { primary: 0xfacc15, accent: 0x4ade80, duration: 0.56, maxRadius: 25 };
        case 'move':
        default:
            return { primary: 0x22c55e, accent: 0xbbf7d0, duration: 0.52, maxRadius: 24 };
    }
}

export function getRallyVisualStyle(targetKind: RallyTargetKind): { lineColor: number; flagColor: number; strokeColor: number } {
    switch (targetKind) {
        case 'gold':
            return { lineColor: 0xfacc15, flagColor: 0xeab308, strokeColor: 0x713f12 };
        case 'wood':
            return { lineColor: 0x4ade80, flagColor: 0x22c55e, strokeColor: 0x14532d };
        case 'stone':
            return { lineColor: 0x93c5fd, flagColor: 0x60a5fa, strokeColor: 0x1e3a8a };
        case 'ground':
        default:
            return { lineColor: 0xf59e0b, flagColor: 0xf59e0b, strokeColor: 0x78350f };
    }
}

export function classifyRallyTarget(
    x: number,
    y: number,
    resourceNodes?: ReadonlyArray<{ x: number; y: number }>,
    treeNodes?: ReadonlyArray<{ x: number; y: number }>,
    stoneNodes?: ReadonlyArray<{ x: number; y: number }>,
    threshold: number = 42,
): RallyTargetKind {
    const threshSq = threshold * threshold;
    if (resourceNodes) {
        for (let i = 0; i < resourceNodes.length; i++) {
            const dx = resourceNodes[i].x - x;
            const dy = resourceNodes[i].y - y;
            if (dx * dx + dy * dy <= threshSq) return 'gold';
        }
    }
    if (treeNodes) {
        for (let i = 0; i < treeNodes.length; i++) {
            const dx = treeNodes[i].x - x;
            const dy = treeNodes[i].y - y;
            if (dx * dx + dy * dy <= threshSq) return 'wood';
        }
    }
    if (stoneNodes) {
        for (let i = 0; i < stoneNodes.length; i++) {
            const dx = stoneNodes[i].x - x;
            const dy = stoneNodes[i].y - y;
            if (dx * dx + dy * dy <= threshSq) return 'stone';
        }
    }
    return 'ground';
}

export function computePathChevrons(
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    spacing: number = 56,
    phaseOffset: number = 0,
): PathChevron[] {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const dist = Math.hypot(dx, dy);
    if (dist < 28 || spacing <= 0) return [];
    const ux = dx / dist;
    const uy = dy / dist;
    const angle = Math.atan2(dy, dx);
    const wrappedOffset = ((phaseOffset % spacing) + spacing) % spacing;
    const result: PathChevron[] = [];
    for (let d = Math.max(18, wrappedOffset); d <= dist - 16; d += spacing) {
        result.push({
            x: x1 + ux * d,
            y: y1 + uy * d,
            angle,
        });
    }
    return result;
}

export class GroundOrderPingStore {
    private pings: GroundOrderPing[] = [];

    public spawn(x: number, y: number, kind: OrderPingKind): void {
        if (!Number.isFinite(x) || !Number.isFinite(y)) return;
        const palette = getOrderPingPalette(kind);
        if (this.pings.length >= MAX_ACTIVE_PINGS) {
            this.pings.shift();
        }
        this.pings.push({ x, y, kind, age: 0, duration: palette.duration });
    }

    public update(dt: number): void {
        if (this.pings.length === 0 || !Number.isFinite(dt) || dt <= 0) return;
        let write = 0;
        for (let i = 0; i < this.pings.length; i++) {
            const p = this.pings[i];
            p.age += dt;
            if (p.age < p.duration) {
                this.pings[write++] = p;
            }
        }
        this.pings.length = write;
    }

    public reset(): void {
        this.pings.length = 0;
    }

    public getActive(): readonly GroundOrderPing[] {
        return this.pings;
    }
}
