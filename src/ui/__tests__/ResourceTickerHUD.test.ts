import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
    ResourceTickerHUD,
    stepResourceCounter,
    type ResourceSnapshot,
} from '../hud/ResourceTickerHUD';

class FakeClassList {
    private readonly set = new Set<string>();
    add(...tokens: string[]) {
        for (const t of tokens) if (t) this.set.add(t);
    }
    remove(...tokens: string[]) {
        for (const t of tokens) this.set.delete(t);
    }
    contains(token: string): boolean {
        return this.set.has(token);
    }
    setFromString(className: string) {
        this.set.clear();
        for (const t of className.split(/\s+/)) if (t) this.set.add(t);
    }
}

class FakeElement {
    public id = '';
    public textContent = '';
    public parentNode: FakeElement | null = null;
    public parentElement: FakeElement | null = null;
    public children: FakeElement[] = [];
    public readonly classList = new FakeClassList();
    public readonly style = {
        props: new Map<string, string>(),
        setProperty(name: string, value: string) {
            this.props.set(name, value);
        },
    };
    private _className = '';
    get className(): string {
        return this._className;
    }
    set className(val: string) {
        this._className = val;
        this.classList.setFromString(val);
    }
    appendChild(child: FakeElement): FakeElement {
        child.parentNode = this;
        child.parentElement = this;
        this.children.push(child);
        return child;
    }
    removeChild(child: FakeElement): FakeElement {
        const idx = this.children.indexOf(child);
        if (idx >= 0) this.children.splice(idx, 1);
        child.parentNode = null;
        child.parentElement = null;
        return child;
    }
    closest(selector: string): FakeElement | null {
        const cls = selector.startsWith('.') ? selector.slice(1) : selector;
        let cur: FakeElement | null = this;
        while (cur) {
            if (cur.classList.contains(cls)) return cur;
            cur = cur.parentElement;
        }
        return null;
    }
    addEventListener(): void {
        // Animation events are covered via timeout fallback in unit tests.
    }
    findToasts(extraClass?: string): FakeElement[] {
        return this.children.filter(
            (c) =>
                c.classList.contains('res-float-toast') &&
                (!extraClass || c.classList.contains(extraClass))
        );
    }
}

function makeResourceDOM() {
    const makeItem = (id: string) => {
        const wrapper = new FakeElement();
        wrapper.className = 'resource-item';
        const span = new FakeElement();
        span.id = id;
        span.textContent = '0';
        wrapper.appendChild(span);
        return { wrapper, span };
    };
    return {
        gold: makeItem('resource-count'),
        wood: makeItem('wood-count'),
        stone: makeItem('stone-count'),
        food: makeItem('food-count'),
        favor: makeItem('favor-count'),
    };
}

const BASE_SNAPSHOT: ResourceSnapshot = {
    gold: 250,
    wood: 100,
    stone: 50,
    food: 300,
    favor: 50,
    maxFavor: 500,
};

describe('stepResourceCounter', () => {
    it('smoothly eases upward toward target without overshooting and snaps cleanly', () => {
        let current = 100;
        const target = 200;
        for (let f = 0; f < 5; f++) {
            const next = stepResourceCounter(current, target, 1 / 60);
            expect(next).toBeGreaterThan(current);
            expect(next).toBeLessThanOrEqual(target);
            current = next;
        }
        expect(current).toBeLessThan(target);
        for (let f = 0; f < 80; f++) {
            current = stepResourceCounter(current, target, 1 / 60);
        }
        expect(current).toBe(target);
    });

    it('smoothly eases downward on spends and converges to exact target', () => {
        let current = 300;
        const target = 180;
        const first = stepResourceCounter(current, target, 1 / 60);
        expect(first).toBeLessThan(current);
        expect(first).toBeGreaterThan(target);
        for (let f = 0; f < 100; f++) {
            current = stepResourceCounter(current, target, 1 / 60);
        }
        expect(current).toBe(target);
    });
});

describe('ResourceTickerHUD', () => {
    const prevDocument = globalThis.document;

    beforeEach(() => {
        vi.useFakeTimers();
        (globalThis as unknown as { document: { createElement: () => FakeElement } }).document = {
            createElement: () => new FakeElement(),
        };
    });

    afterEach(() => {
        vi.useRealTimers();
        if (prevDocument === undefined) {
            delete (globalThis as unknown as { document?: unknown }).document;
        } else {
            globalThis.document = prevDocument;
        }
    });

    it('snaps to initial values without spawning floating delta notifications', () => {
        const dom = makeResourceDOM();
        const hud = new ResourceTickerHUD({
            gold: dom.gold.span as unknown as HTMLElement,
            wood: dom.wood.span as unknown as HTMLElement,
            stone: dom.stone.span as unknown as HTMLElement,
            food: dom.food.span as unknown as HTMLElement,
            favor: dom.favor.span as unknown as HTMLElement,
        });

        hud.snapTo(BASE_SNAPSHOT, 1000);

        expect(dom.gold.span.textContent).toBe('250');
        expect(dom.wood.span.textContent).toBe('100');
        expect(dom.stone.span.textContent).toBe('50');
        expect(dom.food.span.textContent).toBe('300');
        expect(dom.favor.span.textContent).toBe('50/500');
        expect(dom.gold.wrapper.findToasts()).toHaveLength(0);
    });

    it('animates count-up on resource gain and spawns color-coded floating toast', () => {
        const dom = makeResourceDOM();
        const hud = new ResourceTickerHUD({
            gold: dom.gold.span as unknown as HTMLElement,
            wood: dom.wood.span as unknown as HTMLElement,
            stone: dom.stone.span as unknown as HTMLElement,
            food: dom.food.span as unknown as HTMLElement,
            favor: dom.favor.span as unknown as HTMLElement,
        });
        hud.snapTo(BASE_SNAPSHOT, 1000);

        const afterDeposit: ResourceSnapshot = { ...BASE_SNAPSHOT, gold: 350, wood: 140 };
        hud.tick(1016, afterDeposit, [
            { kind: 'gold', delta: 100 },
            { kind: 'wood', delta: 40 },
        ]);

        const midGold = Number(dom.gold.span.textContent);
        expect(midGold).toBeGreaterThan(250);
        expect(midGold).toBeLessThan(350);

        const goldToasts = dom.gold.wrapper.findToasts();
        expect(goldToasts).toHaveLength(1);
        expect(goldToasts[0].textContent).toBe('+100');
        expect(goldToasts[0].classList.contains('is-gain')).toBe(true);
        expect(goldToasts[0].classList.contains('res-kind-gold')).toBe(true);
        expect(dom.gold.wrapper.classList.contains('res-gain-flash')).toBe(true);

        const woodToasts = dom.wood.wrapper.findToasts();
        expect(woodToasts).toHaveLength(1);
        expect(woodToasts[0].textContent).toBe('+40');

        let now = 1016;
        for (let i = 0; i < 60; i++) {
            now += 16;
            hud.tick(now, afterDeposit, []);
        }
        expect(dom.gold.span.textContent).toBe('350');
        expect(dom.wood.span.textContent).toBe('140');

        vi.advanceTimersByTime(1200);
        expect(dom.gold.wrapper.findToasts()).toHaveLength(0);
        expect(dom.wood.wrapper.findToasts()).toHaveLength(0);
    });

    it('coalesces rapid same-sign gains and shows separate spend badges on count-down', () => {
        const dom = makeResourceDOM();
        const hud = new ResourceTickerHUD({
            gold: dom.gold.span as unknown as HTMLElement,
            wood: dom.wood.span as unknown as HTMLElement,
            stone: dom.stone.span as unknown as HTMLElement,
            food: dom.food.span as unknown as HTMLElement,
            favor: dom.favor.span as unknown as HTMLElement,
        });
        hud.snapTo(BASE_SNAPSHOT, 1000);

        // Two rapid worker gold deposits within 100ms coalesce into +20
        hud.tick(1050, { ...BASE_SNAPSHOT, gold: 260 }, [{ kind: 'gold', delta: 10 }]);
        hud.tick(1120, { ...BASE_SNAPSHOT, gold: 270 }, [{ kind: 'gold', delta: 10 }]);

        const gainToasts = dom.gold.wrapper.findToasts('is-gain');
        expect(gainToasts).toHaveLength(1);
        expect(gainToasts[0].textContent).toBe('+20');

        // Spend immediately spawns a distinct red spend badge
        hud.tick(1180, { ...BASE_SNAPSHOT, gold: 170 }, [{ kind: 'gold', delta: -100 }]);
        const spendToasts = dom.gold.wrapper.findToasts('is-spend');
        expect(spendToasts).toHaveLength(1);
        expect(spendToasts[0].textContent).toBe('-100');
        expect(dom.gold.wrapper.classList.contains('res-spend-flash')).toBe(true);
    });

    it('suppresses tiny passive trickle toasts while detecting large direct mutations', () => {
        const dom = makeResourceDOM();
        const hud = new ResourceTickerHUD({
            gold: dom.gold.span as unknown as HTMLElement,
            wood: dom.wood.span as unknown as HTMLElement,
            stone: dom.stone.span as unknown as HTMLElement,
            food: dom.food.span as unknown as HTMLElement,
            favor: dom.favor.span as unknown as HTMLElement,
        });
        hud.snapTo(BASE_SNAPSHOT, 1000);

        // Small continuous Town Hall passive trickle (~0.05 per frame) should not spam toasts
        let liveGold = 250;
        let now = 1000;
        for (let i = 0; i < 30; i++) {
            now += 16;
            liveGold += 0.05;
            hud.tick(now, { ...BASE_SNAPSHOT, gold: liveGold }, []);
        }
        expect(dom.gold.wrapper.findToasts()).toHaveLength(0);

        // Direct boss bounty mutation (+600) without explicit event is still detected & toasted
        liveGold += 600;
        hud.tick(now + 16, { ...BASE_SNAPSHOT, gold: liveGold }, []);
        const bountyToasts = dom.gold.wrapper.findToasts('is-gain');
        expect(bountyToasts).toHaveLength(1);
        expect(bountyToasts[0].textContent).toBe('+600');
    });
});
