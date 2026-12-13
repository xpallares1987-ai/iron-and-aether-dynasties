import { describe, it, expect } from 'vitest';
import { restoreFreshState } from '../freshState';

class Counter {
    public count = 0;
    public items: number[] = [];
    public handle?: { name: string };
    public onTick = () => this.count;
    public readonly owner: string;
    constructor(owner: string) { this.owner = owner; this.items.push(1); }
    public bump() { this.count++; this.items.push(this.count); }
}

describe('restoreFreshState', () => {
    it('returns the instance to its constructed state without changing identity', () => {
        const c = new Counter('game');
        const tick = c.onTick;
        c.bump(); c.bump();
        const same = restoreFreshState(c, new Counter('game'));
        expect(same).toBe(c);
        expect(c.count).toBe(0);
        expect(c.items).toEqual([1]);
        // Arrow properties stay bound to the original instance.
        expect(c.onTick).toBe(tick);
        c.bump();
        expect(c.onTick()).toBe(1);
    });

    it('keeps the fields listed in keep', () => {
        const c = new Counter('game');
        c.handle = { name: 'sprite' };
        c.count = 9;
        restoreFreshState(c, new Counter('game'), ['handle']);
        expect(c.handle).toEqual({ name: 'sprite' });
        expect(c.count).toBe(0);
    });
});
