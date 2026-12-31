/**
 * Shared headless DOM and Web Storage test harness for Vitest suites.
 * Eliminates copy-pasted FakeClassList / FakeElement / makeFakeDocument / makeFakeStorage
 * boilerplate across UI, HUD, and modal unit tests.
 */

export class FakeClassList {
    private classes = new Set<string>();

    public add(...names: string[]): void {
        names.forEach((n) => this.classes.add(n));
    }

    public remove(...names: string[]): void {
        names.forEach((n) => this.classes.delete(n));
    }

    public contains(name: string): boolean {
        return this.classes.has(name);
    }

    public toggle(name: string, force?: boolean): boolean {
        if (force === undefined) {
            if (this.classes.has(name)) {
                this.classes.delete(name);
                return false;
            }
            this.classes.add(name);
            return true;
        }
        if (force) this.classes.add(name);
        else this.classes.delete(name);
        return force;
    }

    public setFromString(val: string): void {
        this.classes.clear();
        val.split(/\s+/).filter(Boolean).forEach((c) => this.classes.add(c));
    }

    public toString(): string {
        return Array.from(this.classes).join(' ');
    }
}

export class FakeElement {
    public tagName: string;
    public id = '';
    public title = '';
    public type = '';
    public role = '';
    public value = '';
    public disabled = false;
    public style: Record<string, string> = {};
    public children: FakeElement[] = [];
    public parentNode: FakeElement | null = null;
    public classList = new FakeClassList();
    public attrs: Record<string, string> = {};
    public listeners: Record<string, Array<(e: any) => void>> = {};
    private _text = '';

    constructor(tag: string, id = '') {
        this.tagName = tag.toUpperCase();
        this.id = id;
    }

    get className(): string {
        return this.classList.toString();
    }

    set className(val: string) {
        this.classList.setFromString(val);
    }

    get textContent(): string {
        if (this.children.length === 0) return this._text;
        return this._text + this.children.map((c) => c.textContent).join('');
    }

    set textContent(v: string) {
        this._text = v;
        this.children = [];
    }

    public setAttribute(k: string, v: string): void {
        this.attrs[k] = v;
        if (k === 'id') this.id = v;
        if (k === 'class') this.className = v;
    }

    public getAttribute(k: string): string | null {
        return this.attrs[k] ?? null;
    }

    public removeAttribute(k: string): void {
        delete this.attrs[k];
    }

    public appendChild<T>(child: T): T {
        if (child && typeof child === 'object') {
            (child as unknown as FakeElement).parentNode = this;
            this.children.push(child as unknown as FakeElement);
        }
        return child;
    }

    public removeChild(child: FakeElement): FakeElement {
        const idx = this.children.indexOf(child);
        if (idx >= 0) {
            this.children.splice(idx, 1);
            child.parentNode = null;
        }
        return child;
    }

    public remove(): void {
        if (this.parentNode) {
            this.parentNode.removeChild(this);
        }
    }

    public replaceChildren(...nodes: unknown[]): void {
        this.children.forEach((c) => {
            c.parentNode = null;
        });
        this.children = [];
        this._text = '';
        for (const n of nodes) {
            if (typeof n === 'string') {
                const t = new FakeElement('#text');
                t.textContent = n;
                this.appendChild(t);
            } else if (n) {
                this.appendChild(n);
            }
        }
    }

    public addEventListener(type: string, fn: (e: any) => void): void {
        if (!this.listeners[type]) this.listeners[type] = [];
        this.listeners[type].push(fn);
    }

    public removeEventListener(type: string, fn: (e: any) => void): void {
        if (!this.listeners[type]) return;
        this.listeners[type] = this.listeners[type].filter((f) => f !== fn);
    }

    public dispatch(type: string, extra: Record<string, unknown> = {}): void {
        for (const fn of this.listeners[type] ?? []) {
            fn({ target: this, preventDefault: () => {}, stopPropagation: () => {}, ...extra });
        }
    }

    public click(): void {
        if (this.disabled) return;
        this.dispatch('click');
    }

    public focus(): void {
        // No-op in headless tests
    }

    public querySelectorAll(_s: string): FakeElement[] {
        return [];
    }

    public querySelector(_s: string): FakeElement | null {
        return null;
    }

    public findByAttr(key: string, value: string): FakeElement | null {
        if (this.attrs[key] === value) return this;
        for (const c of this.children) {
            const hit = c.findByAttr(key, value);
            if (hit) return hit;
        }
        return null;
    }

    public findAllByAttr(key: string): FakeElement[] {
        const out: FakeElement[] = [];
        if (key in this.attrs) out.push(this);
        for (const c of this.children) {
            out.push(...c.findAllByAttr(key));
        }
        return out;
    }

    public findById(id: string): FakeElement | null {
        if (this.id === id) return this;
        for (const c of this.children) {
            const hit = c.findById(id);
            if (hit) return hit;
        }
        return null;
    }
}

export function createFakeDocument(ids: string[] = []) {
    const body = new FakeElement('body');
    const byId = new Map<string, FakeElement>();
    for (const id of ids) {
        const el = new FakeElement(id.endsWith('-btn') ? 'button' : 'div', id);
        byId.set(id, el);
    }
    const doc = {
        body,
        getElementById: (id: string) => byId.get(id) ?? body.findById(id),
        createElement: (tag: string) => new FakeElement(tag),
        createTextNode: (text: string) => {
            const el = new FakeElement('#text');
            el.textContent = text;
            return el;
        },
        querySelectorAll: () => [],
    };
    return { doc, body, byId };
}

export function createFakeStorage() {
    const store = new Map<string, string>();
    return {
        getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
        setItem: (k: string, v: string) => {
            store.set(k, String(v));
        },
        removeItem: (k: string) => {
            store.delete(k);
        },
        clear: () => {
            store.clear();
        },
    };
}
