import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
    WeatherForecastStripHUD,
    collectWeatherForecastStripSnapshot,
    sampleSelectedUnitTerrain,
    type WeatherStripGameAdapter,
} from '../hud/WeatherForecastStripHUD';
import { WEATHER_INFO, type ForecastTimelineSlot } from '../../weather/WeatherManager';
import { TileType } from '../../map/MapGenerator';
import {
    ActiveEntities,
    ComponentMask,
    Faction,
    GlobalCelestialState,
    Masks,
    Selected,
    Transform,
} from '../../ecs/Components';

function resetTestEntities(): void {
    while (ActiveEntities.count > 0) {
        const id = ActiveEntities.dense[ActiveEntities.count - 1];
        Masks[id] = 0;
        Selected[id] = 0;
        ActiveEntities.remove(id);
    }
    Masks.fill(0);
    Selected.fill(0);
}

class FakeElement {
    public tagName: string;
    public id: string = '';
    public className: string = '';
    public title: string = '';
    public textContent: string = '';
    public children: FakeElement[] = [];
    public attributes: Record<string, string> = {};
    public listeners: Record<string, Array<() => void>> = {};
    public style: Record<string, string> = { cssText: '' };
    public parent: FakeElement | null = null;

    constructor(tag: string) {
        this.tagName = tag.toUpperCase();
    }

    public classList = {
        add: (...cls: string[]) => {
            const set = new Set(this.className.split(/\s+/).filter(Boolean));
            for (const c of cls) set.add(c);
            this.className = Array.from(set).join(' ');
        },
        remove: (...cls: string[]) => {
            const set = new Set(this.className.split(/\s+/).filter(Boolean));
            for (const c of cls) set.delete(c);
            this.className = Array.from(set).join(' ');
        },
        toggle: (cls: string, force?: boolean) => {
            const has = this.classList.contains(cls);
            const next = force === undefined ? !has : force;
            if (next) this.classList.add(cls);
            else this.classList.remove(cls);
            return next;
        },
        contains: (cls: string) => this.className.split(/\s+/).includes(cls),
    };

    public appendChild(child: FakeElement | { nodeValue?: string }): any {
        if (child instanceof FakeElement) {
            child.parent = this;
            this.children.push(child);
        } else if (child && typeof child.nodeValue === 'string') {
            this.textContent += child.nodeValue;
        }
        return child;
    }

    public replaceChildren(...nodes: any[]): void {
        this.children = [];
        this.textContent = '';
        for (const n of nodes) {
            if (typeof n === 'string') this.textContent += n;
            else this.appendChild(n);
        }
    }

    public setAttribute(k: string, v: string): void {
        this.attributes[k] = v;
        if (k === 'style') this.style.cssText = v;
    }

    public addEventListener(ev: string, fn: () => void): void {
        if (!this.listeners[ev]) this.listeners[ev] = [];
        this.listeners[ev].push(fn);
    }

    public click(): void {
        for (const fn of this.listeners['click'] || []) fn();
    }

    public remove(): void {
        if (this.parent) {
            this.parent.children = this.parent.children.filter((c) => c !== this);
            this.parent = null;
        }
    }

    public collectText(): string {
        return [this.textContent, ...this.children.map((c) => c.collectText())].filter(Boolean).join(' ');
    }

    public findByClass(cls: string): FakeElement[] {
        const out: FakeElement[] = [];
        if (this.classList.contains(cls)) out.push(this);
        for (const c of this.children) out.push(...c.findByClass(cls));
        return out;
    }
}

describe('WeatherForecastStripHUD', () => {
    const origDocument = (globalThis as any).document;

    beforeEach(() => {
        resetTestEntities();
        GlobalCelestialState.isDay = true;
        GlobalCelestialState.timeOfDay = 55;
        GlobalCelestialState.dayCount = 2;
        GlobalCelestialState.currentSeason = 'Winter';
        GlobalCelestialState.currentEvent = 'None';

        const fakeBody = new FakeElement('body');
        (globalThis as any).document = {
            body: fakeBody,
            createElement: (tag: string) => new FakeElement(tag),
            createTextNode: (text: string) => ({ nodeValue: text }),
        };
    });

    afterEach(() => {
        (globalThis as any).document = origDocument;
    });

    function makeAdapter(overrides?: Partial<WeatherStripGameAdapter>): WeatherStripGameAdapter {
        const timeline: [ForecastTimelineSlot, ForecastTimelineSlot, ForecastTimelineSlot] = [
            { slot: 'now', weather: 'Blizzard', info: WEATHER_INFO.Blizzard, etaSecs: 0, durationSecs: 12, progressPct: 80 },
            { slot: 'next', weather: 'Clear', info: WEATHER_INFO.Clear, etaSecs: 12, durationSecs: 85, progressPct: 0 },
            { slot: 'outlook', weather: 'Sandstorm', info: WEATHER_INFO.Sandstorm, etaSecs: 97, durationSecs: 70, progressPct: 0 },
        ];
        const grid: TileType[][] = Array.from({ length: 10 }, () => Array.from({ length: 10 }, () => TileType.Water));

        return {
            playerFaction: 'Humans',
            localPlayerIndex: 0,
            cols: 10,
            rows: 10,
            darkness: 0.2,
            mapManager: {
                grid,
                isWaterFrozen: true,
                getElevationAt: () => 0,
            },
            weatherManager: {
                currentWeather: 'Blizzard',
                durationRemaining: 12,
                weatherTimer: 60,
                isThawWarning: true,
                getForecastTimeline: () => timeline,
            },
            ...overrides,
        };
    }

    it('renders 3-front forecast timeline, thaw alert state, and selected unit footing chip', () => {
        const unit = 1;
        ActiveEntities.add(unit);
        Masks[unit] = ComponentMask.Transform | ComponentMask.Faction;
        Faction[unit] = 0;
        Selected[unit] = 1;
        Transform.x[unit] = 60;
        Transform.y[unit] = 60;

        const adapter = makeAdapter();
        const terrain = sampleSelectedUnitTerrain(adapter);
        expect(terrain?.name).toBe('Frozen Ice Bridge');

        let almanacOpened = 0;
        const container = new FakeElement('div') as unknown as HTMLElement;
        const hud = new WeatherForecastStripHUD({
            container,
            onOpenAlmanac: () => { almanacOpened++; },
        });

        hud.setVisible(true);
        const snap = collectWeatherForecastStripSnapshot(adapter);
        hud.update(snap);

        const root = hud.rootEl as unknown as FakeElement;
        expect(root.classList.contains('hidden')).toBe(false);
        expect(root.classList.contains('is-thaw-warning')).toBe(true);

        const fullText = root.collectText();
        expect(fullText).toContain('Day 2');
        expect(fullText).toContain('Winter');
        expect(fullText).toContain('Blizzard');
        expect(fullText).toContain('Clear');
        expect(fullText).toContain('Sandstorm');
        expect(fullText).toContain('Footing');
        expect(fullText).toContain('Ice');

        // Clicking timeline opens Climate Almanac
        const timelineBtn = root.findByClass('wf-timeline-btn')[0];
        expect(timelineBtn).toBeDefined();
        timelineBtn.click();
        expect(almanacOpened).toBe(1);

        // Collapse toggle hides details and flips button label
        const collapseBtn = root.findByClass('wf-collapse-btn')[0];
        collapseBtn.click();
        expect(hud.getCollapsed()).toBe(true);
        expect(collapseBtn.textContent).toBe('Mods');
        collapseBtn.click();
        expect(hud.getCollapsed()).toBe(false);
        expect(collapseBtn.textContent).toBe('Hide');
    });
});
