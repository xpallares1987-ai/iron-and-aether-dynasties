/**
 * Per-packet-type token-bucket rate limiting for the PeerJS data channel,
 * plus a byte budget per traffic class (see PACKET_BYTE_LIMITS).
 *
 * The remote peer is untrusted and PacketGuard legitimately admits large
 * payloads (512 KB thumbnails, 512x512 maps), so shape validation alone does
 * not stop a peer from flooding the tab with maximum-size packets. Each known
 * packet type gets its own bucket sized for legitimate traffic; unknown types
 * share one fallback bucket so inventing type names cannot mint fresh quota
 * (or unbounded bucket state). Excess packets are dropped before parsing.
 */
export interface RateLimit {
    /** Burst allowance: maximum tokens the bucket can hold. */
    capacity: number;
    /** Sustained rate: tokens refilled per second. */
    refillPerSecond: number;
}

/**
 * Legitimate rates: PING/PONG every 2 s, one LOCKSTEP_TURN per 50 ms turn
 * (20/s), lobby/chat traffic a few per second at most, and map transfers are
 * rare and huge. Sustained total across all types stays under ~50 packets/s.
 */
export const PACKET_RATE_LIMITS: Readonly<Record<string, RateLimit>> = {
    PING: { capacity: 5, refillPerSecond: 2 },
    PONG: { capacity: 5, refillPerSecond: 2 },
    LOCKSTEP_TURN: { capacity: 60, refillPerSecond: 30 },
    CHAT_MESSAGE: { capacity: 5, refillPerSecond: 1 },
    TACTICAL_PING: { capacity: 10, refillPerSecond: 2 },
    SLOT_UPDATE: { capacity: 10, refillPerSecond: 2 },
    LOBBY_STATE: { capacity: 10, refillPerSecond: 2 },
    MAP_DATA_TRANSFER: { capacity: 2, refillPerSecond: 0.2 },
    GAME_START: { capacity: 2, refillPerSecond: 0.05 },
    DESYNC_DETECTED: { capacity: 5, refillPerSecond: 1 },
    PLAYER_PAUSE: { capacity: 5, refillPerSecond: 1 },
};

export const UNKNOWN_PACKET_RATE_LIMIT: RateLimit = { capacity: 20, refillPerSecond: 5 };

/**
 * Hard ceiling for one packet, whatever its type. The largest legitimate
 * packet is a maximum-size custom map (512x512 tile grid, 512 KB thumbnail,
 * 7 object lists of 4096 entries) inside MAP_DATA_TRANSFER, LOBBY_STATE or
 * GAME_START: roughly 3 MB serialised. Anything past 4 MiB is padding --
 * PacketGuard checks known fields only, so extra properties would otherwise
 * let a peer attach megabytes to even a PING.
 */
export const MAX_PACKET_BYTES = 4 * 1024 * 1024;

export interface ByteRateLimit {
    /** Burst allowance in estimated serialised bytes. */
    capacityBytes: number;
    /** Sustained budget: estimated bytes refilled per second. */
    refillBytesPerSecond: number;
}

/**
 * Byte budgets by traffic class, on top of the per-type packet quotas.
 * Packet quotas alone let LOBBY_STATE carry a full map at 2/s and a
 * LOCKSTEP_TURN carry 256 commands x 512 ids at 30/s.
 *
 * - bulk (lobby/map/start): a map change legitimately sends the map twice
 *   back to back (LOBBY_STATE, then MAP_DATA_TRANSFER), so the burst holds
 *   two maximum maps; the refill caps a flooding host at 1 MiB/s.
 * - lockstep: an honest turn is a few commands (a 512-unit order is ~3 KB
 *   serialised) at 20 turns/s, far under 128 KiB/s sustained. Kept apart
 *   from bulk so lobby traffic can never starve turns and stall a match.
 * - other (ping/chat/slot/pause/unknown): guard-capped at a few hundred
 *   bytes each, so 64 KiB of burst is already generous.
 */
export const PACKET_BYTE_LIMITS: Readonly<Record<'bulk' | 'lockstep' | 'other', ByteRateLimit>> = {
    bulk: { capacityBytes: 8 * 1024 * 1024, refillBytesPerSecond: 1024 * 1024 },
    lockstep: { capacityBytes: 256 * 1024, refillBytesPerSecond: 128 * 1024 },
    other: { capacityBytes: 64 * 1024, refillBytesPerSecond: 32 * 1024 },
};

const BULK_PACKET_TYPES: ReadonlySet<string> = new Set(['LOBBY_STATE', 'MAP_DATA_TRANSFER', 'GAME_START']);

function byteClassOf(packetType: string): 'bulk' | 'lockstep' | 'other' {
    if (BULK_PACKET_TYPES.has(packetType)) return 'bulk';
    if (packetType === 'LOCKSTEP_TURN') return 'lockstep';
    return 'other';
}

/** Estimated serialised size of a primitive, or null for containers. */
function primitiveBytes(value: unknown): number | null {
    if (typeof value === 'string') return value.length + 2;
    if (typeof value === 'number') return String(value).length;
    if (typeof value === 'boolean') return value ? 4 : 5;
    if (value === null || value === undefined) return 4;
    if (typeof value !== 'object') return 4;
    return null;
}

/**
 * Estimates the serialised size of a received packet without serialising it
 * (JSON.stringify of a maximum map would itself be the CPU cost we are
 * budgeting). Walks the already-deserialised value iteratively and stops as
 * soon as the estimate passes `cap`, so a padded packet is rejected after
 * counting cap bytes, not its full size. Shared/cyclic references (which a
 * deserialised packet cannot contain) are counted once.
 */
export function estimatePacketBytes(data: unknown, cap: number = MAX_PACKET_BYTES): number {
    let total = 0;
    const seen = new Set<object>();
    const stack: unknown[] = [data];
    while (stack.length > 0) {
        const value = stack.pop();
        const primitive = primitiveBytes(value);
        if (primitive !== null) {
            total += primitive;
        } else {
            const container = value as object;
            if (seen.has(container)) {
                total += 4;
            } else {
                seen.add(container);
                if (Array.isArray(container)) {
                    total += 2 + container.length;
                    for (const item of container) {
                        const itemBytes = primitiveBytes(item);
                        if (itemBytes !== null) total += itemBytes;
                        else stack.push(item);
                    }
                } else {
                    total += 2;
                    for (const [key, entry] of Object.entries(container)) {
                        total += key.length + 3;
                        const entryBytes = primitiveBytes(entry);
                        if (entryBytes !== null) total += entryBytes;
                        else stack.push(entry);
                    }
                }
            }
        }
        if (total > cap) return total;
    }
    return total;
}

const UNKNOWN_BUCKET_KEY = '__unknown__';

interface Bucket {
    tokens: number;
    lastRefillMs: number;
}

export class PacketRateLimiter {
    private readonly buckets = new Map<string, Bucket>();
    private readonly byteBuckets = new Map<string, Bucket>();
    private readonly limits: Readonly<Record<string, RateLimit>>;
    private readonly fallback: RateLimit;
    private readonly byteLimits: Readonly<Record<'bulk' | 'lockstep' | 'other', ByteRateLimit>>;
    private readonly now: () => number;

    constructor(
        limits: Readonly<Record<string, RateLimit>> = PACKET_RATE_LIMITS,
        fallback: RateLimit = UNKNOWN_PACKET_RATE_LIMIT,
        now: () => number = () => Date.now(),
        byteLimits: Readonly<Record<'bulk' | 'lockstep' | 'other', ByteRateLimit>> = PACKET_BYTE_LIMITS,
    ) {
        this.limits = limits;
        this.fallback = fallback;
        this.now = now;
        this.byteLimits = byteLimits;
    }

    /**
     * Consumes one token for the packet type and, when `bytes` is given, that
     * many estimated bytes from the packet's traffic-class budget. Returns
     * false when the peer is over either quota (or the packet alone exceeds
     * MAX_PACKET_BYTES) and the packet must be dropped without further
     * processing. A byte rejection still consumes the packet token, so
     * probing with oversized packets stays packet-rate-limited too.
     */
    public tryAcquire(packetType: string, bytes: number = 0): boolean {
        const known = Object.prototype.hasOwnProperty.call(this.limits, packetType);
        const key = known ? packetType : UNKNOWN_BUCKET_KEY;
        const limit = known ? this.limits[packetType] : this.fallback;
        const nowMs = this.now();

        let bucket = this.buckets.get(key);
        if (!bucket) {
            bucket = { tokens: limit.capacity, lastRefillMs: nowMs };
            this.buckets.set(key, bucket);
        } else {
            const elapsedSeconds = Math.max(0, nowMs - bucket.lastRefillMs) / 1000;
            bucket.tokens = Math.min(limit.capacity, bucket.tokens + elapsedSeconds * limit.refillPerSecond);
            bucket.lastRefillMs = nowMs;
        }

        if (bucket.tokens < 1) return false;
        bucket.tokens -= 1;

        if (bytes <= 0) return true;
        if (bytes > MAX_PACKET_BYTES) return false;
        const byteClass = byteClassOf(packetType);
        const byteLimit = this.byteLimits[byteClass];
        let byteBucket = this.byteBuckets.get(byteClass);
        if (!byteBucket) {
            byteBucket = { tokens: byteLimit.capacityBytes, lastRefillMs: nowMs };
            this.byteBuckets.set(byteClass, byteBucket);
        } else {
            const elapsedSeconds = Math.max(0, nowMs - byteBucket.lastRefillMs) / 1000;
            byteBucket.tokens = Math.min(
                byteLimit.capacityBytes,
                byteBucket.tokens + elapsedSeconds * byteLimit.refillBytesPerSecond,
            );
            byteBucket.lastRefillMs = nowMs;
        }
        if (byteBucket.tokens < bytes) return false;
        byteBucket.tokens -= bytes;
        return true;
    }

    /** Forgets all buckets (e.g. on disconnect, so a fresh peer starts clean). */
    public reset(): void {
        this.buckets.clear();
        this.byteBuckets.clear();
    }
}
