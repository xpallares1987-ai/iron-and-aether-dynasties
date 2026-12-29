import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
    ObjectiveIntelHUD,
    formatAIIntelSummary,
    formatObjectiveStatusText,
} from '../ObjectiveIntelHUD';
import type { AITacticalTelemetry } from '../../ai/AIDirector';
import type { ObjectiveSiteStatus } from '../../ai/AIObjectiveRaider';

class MockElement {
    public tagName: string;
    public className: string = '';
    public textContent: string = '';
    public title: string = '';
    public type: string = '';
    public style: Record<string, string> = {};
    public dataset: Record<string, string> = {};
    public attributes: Record<string, string> = {};
    public children: MockElement[] = [];
    private listeners: Map<string, Array<(ev: any) => void>> = new Map();

    constructor(tagName: string) {
        this.tagName = tagName.toUpperCase();
    }

    public setAttribute(name: string, value: string): void {
        this.attributes[name] = value;
    }

    public append(...nodes: MockElement[]): void {
        for (const node of nodes) {
            if (node.tagName === '#FRAGMENT') {
                this.children.push(...node.children);
            } else {
                this.children.push(node);
            }
        }
    }

    public appendChild(node: MockElement): MockElement {
        this.append(node);
        return node;
    }

    public replaceChildren(...nodes: MockElement[]): void {
        this.children = [];
        this.append(...nodes);
    }

    public addEventListener(event: string, fn: (ev: any) => void): void {
        const list = this.listeners.get(event) ?? [];
        list.push(fn);
        this.listeners.set(event, list);
    }

    public click(): void {
        const list = this.listeners.get('click') ?? [];
        for (const fn of list) {
            fn({ stopPropagation: () => {} });
        }
    }

    public findAll(predicate: (el: MockElement) => boolean): MockElement[] {
        const out: MockElement[] = [];
        if (predicate(this)) out.push(this);
        for (const child of this.children) {
            out.push(...child.findAll(predicate));
        }
        return out;
    }
}

describe('ObjectiveIntelHUD formatting and click-to-jump behavior', () => {
    const prevDocument = (globalThis as any).document;

    beforeEach(() => {
        (globalThis as any).document = {
            createElement: (tag: string) => new MockElement(tag),
            createDocumentFragment: () => new MockElement('#FRAGMENT'),
        };
    });

    afterEach(() => {
        (globalThis as any).document = prevDocument;
    });

    it('formats objective ownership and live capture progress with clear non-hue labels', () => {
        const allySite: ObjectiveSiteStatus = { index: 0, x: 900, y: 900, controllingFaction: 0, capturingFaction: -1, captureProgress: 0 };
        const enemySite: ObjectiveSiteStatus = { index: 1, x: 2048, y: 1536, controllingFaction: 1, capturingFaction: -1, captureProgress: 0 };
        const contestedSite: ObjectiveSiteStatus = { index: 2, x: 3100, y: 2200, controllingFaction: 0, capturingFaction: 1, captureProgress: 7.5 };

        expect(formatObjectiveStatusText(allySite, 0).label).toBe('Yours');
        expect(formatObjectiveStatusText(enemySite, 0).label).toBe('Enemy');
        expect(formatObjectiveStatusText(contestedSite, 0).label).toBe('Raid 50%');
        expect(formatObjectiveStatusText(contestedSite, 0).stateClass).toBe('obj-state-contested');
    });

    it('formats concise AI tactical intel summaries with counter focus, raids, and hero retreat', () => {
        const telemetry: AITacticalTelemetry = {
            difficulty: 'Hard',
            personalityName: 'Rusher',
            posture: 'Raiding Objective',
            counterFocus: 'Anti-Cavalry',
            counterFocusLabel: 'Countering Cavalry',
            activeObjectiveRaid: {
                active: true,
                siteIndex: 1,
                siteName: 'Supply Depot',
                shortName: 'Depot',
                raiderCount: 4,
                x: 2048,
                y: 1536,
                isDefense: false,
            },
            heroRetreating: true,
            wave: 3,
        };

        const summary = formatAIIntelSummary(telemetry);
        expect(summary).toBe('Hard Rusher · Raiding Depot · Countering Cavalry · Hero Regrouping');
    });

    it('renders clickable objective buttons that invoke onJumpToObjective with exact site coordinates', () => {
        const container = new MockElement('div');
        const jumped: Array<{ idx: number; x: number; y: number }> = [];
        const hud = new ObjectiveIntelHUD(container as any, {
            onJumpToObjective: (idx, x, y) => jumped.push({ idx, x, y }),
        });

        const sites: ObjectiveSiteStatus[] = [
            { index: 0, x: 900, y: 900, controllingFaction: 0, capturingFaction: -1, captureProgress: 0 },
            { index: 1, x: 2048, y: 1536, controllingFaction: -1, capturingFaction: 1, captureProgress: 4.5 },
            { index: 2, x: 3100, y: 2200, controllingFaction: 1, capturingFaction: -1, captureProgress: 0 },
        ];

        hud.render({
            visible: true,
            sites,
            playerFactionId: 0,
            telemetry: {
                difficulty: 'Brutal',
                personalityName: 'Boomer',
                posture: 'Assaulting',
                counterFocus: 'Siege Breaker',
                counterFocusLabel: 'Siege Breaker',
                activeObjectiveRaid: null,
                heroRetreating: false,
                wave: 4,
            },
        });

        expect(container.style.display).toBe('flex');
        const buttons = container.findAll(el => el.tagName === 'BUTTON');
        expect(buttons.length).toBe(3);

        buttons[1].click();
        expect(jumped).toEqual([{ idx: 1, x: 2048, y: 1536 }]);

        const intelEl = container.findAll(el => el.className === 'obj-intel-text')[0];
        expect(intelEl.textContent).toBe('Brutal Boomer · Assaulting · Siege Breaker');

        // Hide when match ends
        hud.render({
            visible: false,
            sites,
            playerFactionId: 0,
            telemetry: {
                difficulty: 'Brutal',
                personalityName: 'Boomer',
                posture: 'Gathering',
                counterFocus: 'Balanced',
                counterFocusLabel: 'Balanced Forces',
                activeObjectiveRaid: null,
                heroRetreating: false,
                wave: 0,
            },
        });
        expect(container.style.display).toBe('none');
    });
});
