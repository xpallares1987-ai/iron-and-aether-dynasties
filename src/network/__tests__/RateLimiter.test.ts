import { describe, expect, it } from 'vitest';
import { MAX_PACKET_BYTES, PacketRateLimiter, estimatePacketBytes } from '../RateLimiter';

function makeLimiter() {
    let nowMs = 0;
    const limiter = new PacketRateLimiter(
        {
            CHAT_MESSAGE: { capacity: 3, refillPerSecond: 1 },
            MAP_DATA_TRANSFER: { capacity: 2, refillPerSecond: 0.2 },
        },
        { capacity: 2, refillPerSecond: 1 },
        () => nowMs,
    );
    return { limiter, advance: (ms: number) => { nowMs += ms; } };
}

describe('PacketRateLimiter', () => {
    it('allows the burst capacity, then drops excess', () => {
        const { limiter } = makeLimiter();
        expect(limiter.tryAcquire('CHAT_MESSAGE')).toBe(true);
        expect(limiter.tryAcquire('CHAT_MESSAGE')).toBe(true);
        expect(limiter.tryAcquire('CHAT_MESSAGE')).toBe(true);
        expect(limiter.tryAcquire('CHAT_MESSAGE')).toBe(false);
    });

    it('refills over time at the sustained rate', () => {
        const { limiter, advance } = makeLimiter();
        for (let i = 0; i < 3; i++) limiter.tryAcquire('CHAT_MESSAGE');
        expect(limiter.tryAcquire('CHAT_MESSAGE')).toBe(false);
        advance(1000); // +1 token
        expect(limiter.tryAcquire('CHAT_MESSAGE')).toBe(true);
        expect(limiter.tryAcquire('CHAT_MESSAGE')).toBe(false);
        advance(10_000); // refills but never above capacity
        expect(limiter.tryAcquire('CHAT_MESSAGE')).toBe(true);
        expect(limiter.tryAcquire('CHAT_MESSAGE')).toBe(true);
        expect(limiter.tryAcquire('CHAT_MESSAGE')).toBe(true);
        expect(limiter.tryAcquire('CHAT_MESSAGE')).toBe(false);
    });

    it('keeps buckets isolated per packet type', () => {
        const { limiter } = makeLimiter();
        for (let i = 0; i < 3; i++) limiter.tryAcquire('CHAT_MESSAGE');
        expect(limiter.tryAcquire('CHAT_MESSAGE')).toBe(false);
        expect(limiter.tryAcquire('MAP_DATA_TRANSFER')).toBe(true);
    });

    it('large-payload types get a strict quota', () => {
        const { limiter, advance } = makeLimiter();
        expect(limiter.tryAcquire('MAP_DATA_TRANSFER')).toBe(true);
        expect(limiter.tryAcquire('MAP_DATA_TRANSFER')).toBe(true);
        expect(limiter.tryAcquire('MAP_DATA_TRANSFER')).toBe(false);
        advance(1000); // only 0.2 tokens refilled
        expect(limiter.tryAcquire('MAP_DATA_TRANSFER')).toBe(false);
        advance(4000); // 1 full token
        expect(limiter.tryAcquire('MAP_DATA_TRANSFER')).toBe(true);
    });

    it('unknown types share one fallback bucket', () => {
        const { limiter } = makeLimiter();
        expect(limiter.tryAcquire('EVAL')).toBe(true);
        expect(limiter.tryAcquire('DELETE_ALL')).toBe(true);
        expect(limiter.tryAcquire('SOMETHING_ELSE')).toBe(false);
    });

    it('reset restores full quota', () => {
        const { limiter } = makeLimiter();
        for (let i = 0; i < 3; i++) limiter.tryAcquire('CHAT_MESSAGE');
        expect(limiter.tryAcquire('CHAT_MESSAGE')).toBe(false);
        limiter.reset();
        expect(limiter.tryAcquire('CHAT_MESSAGE')).toBe(true);
    });
});

describe('PacketRateLimiter byte budget', () => {
    function makeByteLimiter() {
        let nowMs = 0;
        const limiter = new PacketRateLimiter(
            {
                PING: { capacity: 100, refillPerSecond: 100 },
                LOCKSTEP_TURN: { capacity: 100, refillPerSecond: 100 },
                LOBBY_STATE: { capacity: 100, refillPerSecond: 100 },
                MAP_DATA_TRANSFER: { capacity: 100, refillPerSecond: 100 },
            },
            { capacity: 100, refillPerSecond: 100 },
            () => nowMs,
            {
                bulk: { capacityBytes: 1000, refillBytesPerSecond: 100 },
                lockstep: { capacityBytes: 500, refillBytesPerSecond: 50 },
                other: { capacityBytes: 100, refillBytesPerSecond: 10 },
            },
        );
        return { limiter, advance: (ms: number) => { nowMs += ms; } };
    }

    it('estimates serialised size and stops counting past the cap', () => {
        expect(estimatePacketBytes({ type: 'PING', timestamp: 123 })).toBeLessThan(64);
        expect(estimatePacketBytes({ pad: 'x'.repeat(10_000) }, 1000)).toBeGreaterThan(1000);
        const cyclic: Record<string, unknown> = { type: 'PING' };
        cyclic.self = cyclic;
        expect(estimatePacketBytes(cyclic)).toBeLessThan(64);
    });

    it('drops padded small packets once the other-class budget is spent, then refills', () => {
        const { limiter, advance } = makeByteLimiter();
        expect(limiter.tryAcquire('PING', 60)).toBe(true);
        expect(limiter.tryAcquire('PING', 60)).toBe(false); // 40 of 100 left
        expect(limiter.tryAcquire('PING', 40)).toBe(true);
        advance(1000); // +10 bytes
        expect(limiter.tryAcquire('PING', 11)).toBe(false);
        expect(limiter.tryAcquire('PING', 10)).toBe(true);
    });

    it('keeps bulk, lockstep and other byte budgets isolated', () => {
        const { limiter } = makeByteLimiter();
        expect(limiter.tryAcquire('LOBBY_STATE', 1000)).toBe(true);
        expect(limiter.tryAcquire('MAP_DATA_TRANSFER', 1)).toBe(false); // same bulk budget
        expect(limiter.tryAcquire('LOCKSTEP_TURN', 500)).toBe(true); // turns unaffected
        expect(limiter.tryAcquire('PING', 100)).toBe(true);
    });

    it('rejects a single packet over the hard ceiling even with a full budget', () => {
        const { limiter } = makeByteLimiter();
        expect(limiter.tryAcquire('MAP_DATA_TRANSFER', MAX_PACKET_BYTES + 1)).toBe(false);
    });

    it('reset restores the byte budgets', () => {
        const { limiter } = makeByteLimiter();
        expect(limiter.tryAcquire('PING', 100)).toBe(true);
        expect(limiter.tryAcquire('PING', 1)).toBe(false);
        limiter.reset();
        expect(limiter.tryAcquire('PING', 100)).toBe(true);
    });
});
