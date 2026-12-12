import { describe, expect, it } from 'vitest';
import { PacketRateLimiter } from '../RateLimiter';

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
