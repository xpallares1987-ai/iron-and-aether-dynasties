/**
 * Per-packet-type token-bucket rate limiting for the PeerJS data channel.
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

const UNKNOWN_BUCKET_KEY = '__unknown__';

interface Bucket {
    tokens: number;
    lastRefillMs: number;
}

export class PacketRateLimiter {
    private readonly buckets = new Map<string, Bucket>();
    private readonly limits: Readonly<Record<string, RateLimit>>;
    private readonly fallback: RateLimit;
    private readonly now: () => number;

    constructor(
        limits: Readonly<Record<string, RateLimit>> = PACKET_RATE_LIMITS,
        fallback: RateLimit = UNKNOWN_PACKET_RATE_LIMIT,
        now: () => number = () => Date.now(),
    ) {
        this.limits = limits;
        this.fallback = fallback;
        this.now = now;
    }

    /**
     * Consumes one token for the packet type. Returns false when the peer is
     * over quota and the packet must be dropped without further processing.
     */
    public tryAcquire(packetType: string): boolean {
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
        return true;
    }

    /** Forgets all buckets (e.g. on disconnect, so a fresh peer starts clean). */
    public reset(): void {
        this.buckets.clear();
    }
}
